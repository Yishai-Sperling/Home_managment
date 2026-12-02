-- 0015_issues_upgrades.sql — מריצים אחרי 0014. בלי עריכה ובטוח להרצה חוזרת.
-- 1. issues.archived_at: מחיקה רכה של תקלות (ארכיון עם שחזור).
-- 2. issue_comments: הערות על תקלה (הרשאות לפי בית, realtime).
-- 3. announcements.updated_by: מי ערך מודעה/אירוע (לשימוש ה-Webhook של UPDATE).
-- 4. Webhooks חדשים ל-notify-house: הערה חדשה, שינוי תאריך אירוע, ומחיקת מודעה/שריון (לביטול תזכורות).
--    כתובת/כותרות/סוד מועתקים מהטריגר הקיים notify_house_webhook שעל shopping_items (כמו ב-0011).

-- ───────── 1. ארכיון תקלות ─────────
alter table public.issues add column if not exists archived_at timestamptz;

-- ───────── 2. הערות על תקלה ─────────
create table if not exists public.issue_comments (
  id         uuid primary key default gen_random_uuid(),
  issue_id   uuid not null references public.issues (id) on delete cascade,
  house_id   uuid not null references public.houses (id) on delete cascade,
  author_id  uuid not null default auth.uid() references auth.users (id) on delete cascade,
  body       text not null check (char_length(btrim(body)) between 1 and 1000),
  created_at timestamptz not null default now()
);
create index if not exists issue_comments_issue_idx on public.issue_comments (issue_id, created_at);
create index if not exists issue_comments_house_idx on public.issue_comments (house_id);

alter table public.issue_comments enable row level security;

drop policy if exists issue_comments_select on public.issue_comments;
create policy issue_comments_select on public.issue_comments for select to authenticated
  using (public.is_house_member(house_id));

drop policy if exists issue_comments_insert on public.issue_comments;
create policy issue_comments_insert on public.issue_comments for insert to authenticated
  with check (
    public.is_house_member(house_id)
    and author_id = (select auth.uid())
    and exists (select 1 from public.issues i where i.id = issue_id and i.house_id = issue_comments.house_id)
  );

drop policy if exists issue_comments_delete on public.issue_comments;
create policy issue_comments_delete on public.issue_comments for delete to authenticated
  using (public.is_house_admin(house_id) or author_id = (select auth.uid()));

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (
       select 1 from pg_publication_tables
       where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'issue_comments'
     ) then
    alter publication supabase_realtime add table public.issue_comments;
  end if;
end $$;

-- ───────── 3. announcements.updated_by ─────────
alter table public.announcements add column if not exists updated_by uuid;

create or replace function public.announcements_set_updated_by()
returns trigger
language plpgsql
as $$
begin
  new.updated_by := auth.uid();
  return new;
end;
$$;
drop trigger if exists announcements_set_updated_by on public.announcements;
create trigger announcements_set_updated_by before update on public.announcements
  for each row execute function public.announcements_set_updated_by();

-- ───────── 4. Webhooks ─────────
do $$
declare
  v_fn   regproc;
  v_args text[];
  v_raw  text;
  v_list text;
begin
  if not exists (select 1 from pg_namespace where nspname = 'supabase_functions') then
    raise notice 'supabase_functions schema not found; skipping (create the webhooks from the dashboard).';
    return;
  end if;

  select t.tgfoid::regproc, encode(t.tgargs, 'escape')
    into v_fn, v_raw
  from pg_trigger t
  where t.tgrelid = 'public.shopping_items'::regclass
    and t.tgname = 'notify_house_webhook' and not t.tgisinternal;

  if v_fn is null then
    raise notice 'notify_house_webhook not found on public.shopping_items; skipping.';
    return;
  end if;

  v_raw := regexp_replace(v_raw, '\\000$', '');
  v_args := string_to_array(v_raw, '\000');
  v_args := array(select replace(x, '\\', '\') from unnest(v_args) x);
  select string_agg(quote_literal(x), ', ') into v_list from unnest(v_args) x;

  -- הערה חדשה על תקלה
  execute 'drop trigger if exists notify_house_webhook on public.issue_comments';
  execute format(
    'create trigger notify_house_webhook after insert on public.issue_comments
       for each row execute function %s(%s)', v_fn, v_list);

  -- שינוי תאריך אירוע במודעה
  execute 'drop trigger if exists notify_house_webhook_update on public.announcements';
  execute format(
    'create trigger notify_house_webhook_update after update on public.announcements
       for each row
       when (old.event_date is distinct from new.event_date)
       execute function %s(%s)', v_fn, v_list);

  -- מחיקת מודעה / שריון: ה-Webhook שולח הודעה שקטה לביטול התזכורות המתוזמנות בטלפונים
  execute 'drop trigger if exists notify_house_webhook_delete on public.announcements';
  execute format(
    'create trigger notify_house_webhook_delete after delete on public.announcements
       for each row execute function %s(%s)', v_fn, v_list);

  execute 'drop trigger if exists notify_house_webhook_delete on public.car_reservations';
  execute format(
    'create trigger notify_house_webhook_delete after delete on public.car_reservations
       for each row execute function %s(%s)', v_fn, v_list);
end $$;

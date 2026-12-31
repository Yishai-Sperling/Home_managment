-- 0021_shopping_bought_notify.sql — התראת "נקנה" למי שהוסיף את הפריט. מריצים אחרי 0017. בטוח להרצה חוזרת.
--  (א) עמודות: bought_by (מי סימן "נקנה"), bought_at (מתי), bought_notified_at (מתי נשלחה ההתראה).
--      נקבעות רק בטריגר, לפי auth.uid() של מי שסימן. לקוח לא יכול לזייף אותן.
--  (ב) claim_bought_notification(house, added_by, bought_by, since): נקראת מ-notify-house (service_role בלבד)
--      דקה אחרי סימון "נקנה" (since = bought_at של הסימון) או אחרי ביטול סימון (since = זמן הביטול).
--      מחזירה את כל הפריטים של אותו מבקש שאותו קונה סימן ועוד לא דווחו, ומסמנת אותם כמדווחים, כך שכמה
--      פריטים שנקנו ביחד יוצאים בהתראה אחת. אם נקנה פריט נוסף אחרי since — מחזירה כלום (ההתראה תצא
--      מהקריאה שלו). ביטול של הפריט האחרון לא משאיר את הקודמים בלי התראה. אין התראה כשהמבקש הוא הקונה.

alter table public.shopping_items
  add column if not exists bought_by uuid references auth.users (id) on delete set null,
  add column if not exists bought_at timestamptz,
  add column if not exists bought_notified_at timestamptz;

create or replace function public.shopping_items_set_bought()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
begin
  if tg_op = 'INSERT' then
    if new.status = 'bought' then
      new.bought_by := v_uid;
      new.bought_at := now();
    else
      new.bought_by := null;
      new.bought_at := null;
    end if;
    new.bought_notified_at := null;
    return new;
  end if;

  if new.status is distinct from old.status then
    if new.status = 'bought' then
      new.bought_by := v_uid;
      new.bought_at := now();
    else
      new.bought_by := null;
      new.bought_at := null;
    end if;
    new.bought_notified_at := null;
  elsif v_uid is not null then
    -- משתמש מחובר לא משנה את העמודות האלה ישירות; רק השרת (service_role) מסמן שההתראה נשלחה
    new.bought_by := old.bought_by;
    new.bought_at := old.bought_at;
    new.bought_notified_at := old.bought_notified_at;
  end if;
  return new;
end $$;

drop trigger if exists shopping_items_set_bought on public.shopping_items;
create trigger shopping_items_set_bought before insert or update on public.shopping_items
  for each row execute function public.shopping_items_set_bought();

create index if not exists shopping_items_bought_pending_idx
  on public.shopping_items (house_id, added_by, bought_by)
  where status = 'bought' and bought_notified_at is null;

create or replace function public.claim_bought_notification(
  p_house uuid, p_added_by uuid, p_bought_by uuid, p_since timestamptz,
  p_window interval default interval '15 minutes')
returns table (items text[])
language plpgsql
security definer
set search_path = public
as $$
begin
  if p_house is null or p_added_by is null or p_bought_by is null or p_added_by = p_bought_by then
    return;
  end if;

  -- קריאות מקבילות לאותו מבקש+קונה ממתינות זו לזו, כדי שרק אחת תשלח
  perform pg_advisory_xact_lock(hashtextextended(p_house::text || p_added_by::text || p_bought_by::text, 21));

  -- נקנה בינתיים עוד פריט באותה קבוצה: ההתראה תצא מהקריאה שלו
  if exists (
    select 1 from public.shopping_items s
     where s.house_id = p_house and s.added_by = p_added_by and s.bought_by = p_bought_by
       and s.status = 'bought' and s.bought_notified_at is null and s.bought_at > p_since
  ) then
    return;
  end if;

  return query
  with claimed as (
    update public.shopping_items s
       set bought_notified_at = now()
     where s.house_id = p_house and s.added_by = p_added_by and s.bought_by = p_bought_by
       and s.status = 'bought' and s.bought_notified_at is null
       and s.bought_at > now() - p_window
    returning s.name, s.quantity, s.bought_at, s.id
  )
  select array_agg(case when nullif(btrim(c.quantity), '') is null then c.name
                        else c.name || ' (' || btrim(c.quantity) || ')' end
                   order by c.bought_at, c.id)
    from claimed c
  having count(*) > 0;
end $$;

revoke all on function public.claim_bought_notification(uuid, uuid, uuid, timestamptz, interval) from public;
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    execute 'revoke all on function public.claim_bought_notification(uuid, uuid, uuid, timestamptz, interval) from anon, authenticated';
    execute 'grant execute on function public.claim_bought_notification(uuid, uuid, uuid, timestamptz, interval) to service_role';
  end if;
end $$;

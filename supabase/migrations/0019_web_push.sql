-- 0019_web_push.sql — מריצים אחרי 0018. בלי עריכה. בטוח להרצה חוזרת.
-- התראות באתר (Web Push), בעיקר לאייפון. לא נוגע ב-push_tokens ובהתראות של אנדרואיד.

-- מנוי דפדפן: מכשיר אחד = endpoint אחד. רק כתובות של שירותי ההתראות של הדפדפנים,
-- כדי שהפונקציה לא תשלח בקשות לכתובת שרירותית.
create table if not exists public.web_push_subscriptions (
  endpoint    text primary key,
  user_id     uuid not null references auth.users(id) on delete cascade,
  p256dh      text not null check (length(p256dh) between 80 and 100),
  auth        text not null check (length(auth) between 20 and 30),
  updated_at  timestamptz not null default now(),
  constraint web_push_endpoint_allowed check (
    length(endpoint) <= 2000
    and endpoint ~ '^https://([a-z0-9-]+\.)*(push\.apple\.com|fcm\.googleapis\.com|push\.services\.mozilla\.com|notify\.windows\.com)/'
  )
);

create index if not exists web_push_subscriptions_user_idx on public.web_push_subscriptions (user_id);

alter table public.web_push_subscriptions enable row level security;

revoke all on public.web_push_subscriptions from anon, authenticated;
grant select, delete on public.web_push_subscriptions to authenticated;
grant all on public.web_push_subscriptions to service_role;

drop policy if exists web_push_select_own on public.web_push_subscriptions;
create policy web_push_select_own on public.web_push_subscriptions for select to authenticated
  using (user_id = (select auth.uid()));

drop policy if exists web_push_delete_own on public.web_push_subscriptions;
create policy web_push_delete_own on public.web_push_subscriptions for delete to authenticated
  using (user_id = (select auth.uid()));

-- שמירה דרך פונקציה: כשמשתמש אחר מתחבר באותו מכשיר, המנוי עובר אליו (RLS רגיל היה חוסם את העדכון).
create or replace function public.save_web_push_subscription(p_endpoint text, p_p256dh text, p_auth text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then raise exception 'not_authenticated'; end if;
  insert into public.web_push_subscriptions (endpoint, user_id, p256dh, auth, updated_at)
  values (p_endpoint, auth.uid(), p_p256dh, p_auth, now())
  on conflict (endpoint) do update
    set user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth, updated_at = now();
end $$;

revoke all on function public.save_web_push_subscription(text, text, text) from public, anon;
grant execute on function public.save_web_push_subscription(text, text, text) to authenticated;

-- מפתחות החתימה של השרת (VAPID). notify-house יוצרת אותם פעם אחת ושומרת כאן.
-- אין policy ואין הרשאות למשתמשים: רק service_role קורא. לא למחוק את השורה, אחרת כל המנויים יפסיקו לעבוד.
create table if not exists public.web_push_keys (
  id           boolean primary key default true check (id),
  public_key   text not null,
  private_jwk  jsonb not null,
  created_at   timestamptz not null default now()
);

alter table public.web_push_keys enable row level security;
revoke all on public.web_push_keys from anon, authenticated;
grant select, insert on public.web_push_keys to service_role;

notify pgrst, 'reload schema';

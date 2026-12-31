-- בדיקות ל-0021_shopping_bought_notify.sql. סדר הרצה: supabase_shim.sql, webhook_stub.sql, 0001-0021. הרצה:
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/tests/bought_notify.sql
-- "ALL BOUGHT NOTIFY TESTS PASSED" = הצלחה. רץ בטרנזקציה ונגמר ב-ROLLBACK.
begin;

-- הרצה חוזרת של המיגרציה לא נכשלת ולא מכפילה טריגר
\i supabase/migrations/0021_shopping_bought_notify.sql
do $$ begin
  assert (select count(*) from pg_trigger where tgrelid = 'public.shopping_items'::regclass
          and tgname = 'shopping_items_set_bought') = 1, 'one trigger';
  assert not has_function_privilege('authenticated', 'public.claim_bought_notification(uuid, uuid, uuid, timestamptz, interval)', 'execute'),
    'authenticated cannot claim';
  assert has_function_privilege('service_role', 'public.claim_bought_notification(uuid, uuid, uuid, timestamptz, interval)', 'execute'),
    'service_role can claim';
end $$;

insert into auth.users (id, email, raw_user_meta_data) values
  ('bbbbbbbb-0000-0000-0000-000000000001', 'son@example.com', '{"full_name":"Son"}'),
  ('bbbbbbbb-0000-0000-0000-000000000002', 'dad@example.com', '{"full_name":"Dad"}'),
  ('bbbbbbbb-0000-0000-0000-000000000003', 'mom@example.com', '{"full_name":"Mom"}');
insert into public.houses (id, name, join_code, admin_email, created_by) values
  ('bbbbbbbb-1111-0000-0000-000000000001', 'H', 'BOUGT1', 'son@example.com', 'bbbbbbbb-0000-0000-0000-000000000001');
insert into public.house_members (house_id, user_id, role) values
  ('bbbbbbbb-1111-0000-0000-000000000001', 'bbbbbbbb-0000-0000-0000-000000000001', 'admin'),
  ('bbbbbbbb-1111-0000-0000-000000000001', 'bbbbbbbb-0000-0000-0000-000000000002', 'member'),
  ('bbbbbbbb-1111-0000-0000-000000000001', 'bbbbbbbb-0000-0000-0000-000000000003', 'member')
on conflict do nothing;

set local role authenticated;
-- הבן מוסיף 4 פריטים, האבא פריט אחד
select set_config('request.jwt.claims', '{"sub":"bbbbbbbb-0000-0000-0000-000000000001","role":"authenticated"}', true);
insert into public.shopping_items (id, house_id, name, quantity) values
  ('bbbbbbbb-2222-0000-0000-000000000001', 'bbbbbbbb-1111-0000-0000-000000000001', 'חלב', '2'),
  ('bbbbbbbb-2222-0000-0000-000000000002', 'bbbbbbbb-1111-0000-0000-000000000001', 'לחם', null),
  ('bbbbbbbb-2222-0000-0000-000000000003', 'bbbbbbbb-1111-0000-0000-000000000001', 'ביצים', ' '),
  ('bbbbbbbb-2222-0000-0000-000000000004', 'bbbbbbbb-1111-0000-0000-000000000001', 'סבון', null);
-- ניסיון לזייף קונה בהוספה: מתאפס
insert into public.shopping_items (id, house_id, name, bought_by, bought_notified_at) values
  ('bbbbbbbb-2222-0000-0000-000000000009', 'bbbbbbbb-1111-0000-0000-000000000001', 'זיוף',
   'bbbbbbbb-0000-0000-0000-000000000002', now());
select set_config('request.jwt.claims', '{"sub":"bbbbbbbb-0000-0000-0000-000000000002","role":"authenticated"}', true);
insert into public.shopping_items (id, house_id, name) values
  ('bbbbbbbb-2222-0000-0000-000000000005', 'bbbbbbbb-1111-0000-0000-000000000001', 'קפה');

-- האבא קונה: 3 פריטים של הבן ואת הפריט שלו
update public.shopping_items set status = 'bought'
 where id in ('bbbbbbbb-2222-0000-0000-000000000001', 'bbbbbbbb-2222-0000-0000-000000000002',
              'bbbbbbbb-2222-0000-0000-000000000003', 'bbbbbbbb-2222-0000-0000-000000000005');
-- האמא קונה את הסבון של הבן
select set_config('request.jwt.claims', '{"sub":"bbbbbbbb-0000-0000-0000-000000000003","role":"authenticated"}', true);
update public.shopping_items set status = 'bought' where id = 'bbbbbbbb-2222-0000-0000-000000000004';
-- האמא מנסה לזייף את הקונה/הסימון בלי לשנות סטטוס: לא משתנה
update public.shopping_items set bought_by = 'bbbbbbbb-0000-0000-0000-000000000003', bought_notified_at = now()
 where id = 'bbbbbbbb-2222-0000-0000-000000000001';
reset role;

do $$
declare r record;
begin
  select * into r from public.shopping_items where id = 'bbbbbbbb-2222-0000-0000-000000000009';
  assert r.bought_by is null and r.bought_notified_at is null, 'insert cannot forge';
  select * into r from public.shopping_items where id = 'bbbbbbbb-2222-0000-0000-000000000001';
  assert r.bought_by = 'bbbbbbbb-0000-0000-0000-000000000002', 'dad recorded as buyer';
  assert r.bought_at is not null and r.bought_notified_at is null, 'bought_at set, not notified';
  select * into r from public.shopping_items where id = 'bbbbbbbb-2222-0000-0000-000000000004';
  assert r.bought_by = 'bbbbbbbb-0000-0000-0000-000000000003', 'mom recorded as buyer';
  select * into r from public.shopping_items where id = 'bbbbbbbb-2222-0000-0000-000000000005';
  assert r.bought_by = r.added_by, 'dad bought his own';
end $$;

-- כל הקניות קרו באותה טרנזקציה (אותו now()); מפרידים זמנים כדי לבדוק את הסדר
-- השרת: בלי משתמש מחובר
select set_config('request.jwt.claims', '', true);
update public.shopping_items set bought_at = now() - interval '30 seconds' where id = 'bbbbbbbb-2222-0000-0000-000000000001';
update public.shopping_items set bought_at = now() - interval '20 seconds' where id = 'bbbbbbbb-2222-0000-0000-000000000002';
update public.shopping_items set bought_at = now() - interval '10 seconds' where id = 'bbbbbbbb-2222-0000-0000-000000000003';

do $$
declare r record; n int;
begin
  -- המבקש קנה בעצמו: אין התראה
  select count(*) into n from public.claim_bought_notification('bbbbbbbb-1111-0000-0000-000000000001', 'bbbbbbbb-0000-0000-0000-000000000002', 'bbbbbbbb-0000-0000-0000-000000000002', now() - interval '1 hour');
  assert n = 0, 'no notification for own purchase';
  -- הקריאה של הפריט הראשון: נקנו אחריו עוד פריטים, מחכה לאחרון
  select count(*) into n from public.claim_bought_notification('bbbbbbbb-1111-0000-0000-000000000001', 'bbbbbbbb-0000-0000-0000-000000000001', 'bbbbbbbb-0000-0000-0000-000000000002', now() - interval '30 seconds');
  assert n = 0, 'older purchase defers to newest';
  -- הקריאה של הפריט האחרון: התראה אחת עם שלושת הפריטים, לפי סדר הקנייה
  select * into r from public.claim_bought_notification('bbbbbbbb-1111-0000-0000-000000000001', 'bbbbbbbb-0000-0000-0000-000000000001', 'bbbbbbbb-0000-0000-0000-000000000002', now() - interval '10 seconds');
  assert r.items = array['חלב (2)', 'לחם', 'ביצים'], 'batched items: ' || r.items::text;
  -- קריאה נוספת לא שולחת שוב
  select count(*) into n from public.claim_bought_notification('bbbbbbbb-1111-0000-0000-000000000001', 'bbbbbbbb-0000-0000-0000-000000000001', 'bbbbbbbb-0000-0000-0000-000000000002', now() - interval '10 seconds');
  assert n = 0, 'claimed once';
  -- קונה אחר (האמא) = התראה נפרדת
  select * into r from public.claim_bought_notification('bbbbbbbb-1111-0000-0000-000000000001', 'bbbbbbbb-0000-0000-0000-000000000001', 'bbbbbbbb-0000-0000-0000-000000000003', now());
  assert r.items = array['סבון'], 'mom separate: ' || r.items::text;
end $$;

-- ביטול "נקנה" מנקה את פרטי הקנייה
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"bbbbbbbb-0000-0000-0000-000000000002","role":"authenticated"}', true);
update public.shopping_items set status = 'pending' where id = 'bbbbbbbb-2222-0000-0000-000000000001';
reset role;
do $$
declare r record;
begin
  select * into r from public.shopping_items where id = 'bbbbbbbb-2222-0000-0000-000000000001';
  assert r.bought_by is null and r.bought_at is null and r.bought_notified_at is null, 'undo clears';
end $$;

-- האבא קונה שוב חלב ואחריו לחם, ואז מבטל את הלחם (האחרון): החלב עדיין מדווח
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"bbbbbbbb-0000-0000-0000-000000000002","role":"authenticated"}', true);
update public.shopping_items set status = 'pending' where id = 'bbbbbbbb-2222-0000-0000-000000000002';
update public.shopping_items set status = 'bought' where id in ('bbbbbbbb-2222-0000-0000-000000000001', 'bbbbbbbb-2222-0000-0000-000000000002');
reset role;
select set_config('request.jwt.claims', '', true);
update public.shopping_items set bought_at = now() - interval '40 seconds' where id = 'bbbbbbbb-2222-0000-0000-000000000001';
update public.shopping_items set bought_at = now() - interval '30 seconds' where id = 'bbbbbbbb-2222-0000-0000-000000000002';
do $$
declare n int;
begin
  -- הקריאה של החלב רואה את הלחם ומחכה לו
  select count(*) into n from public.claim_bought_notification('bbbbbbbb-1111-0000-0000-000000000001', 'bbbbbbbb-0000-0000-0000-000000000001', 'bbbbbbbb-0000-0000-0000-000000000002', now() - interval '40 seconds');
  assert n = 0, 'milk defers to bread';
end $$;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"bbbbbbbb-0000-0000-0000-000000000002","role":"authenticated"}', true);
update public.shopping_items set status = 'pending' where id = 'bbbbbbbb-2222-0000-0000-000000000002';
reset role;
do $$
declare r record; n int;
begin
  -- הקריאה של הלחם: לא קורה כלום (העדכון שלו בוטל, והשרת לא מתזמן אותה לפריט שבוטל)
  -- הקריאה שמתוזמנת מהביטול (since = זמן הביטול) שולחת את החלב
  select * into r from public.claim_bought_notification('bbbbbbbb-1111-0000-0000-000000000001', 'bbbbbbbb-0000-0000-0000-000000000001', 'bbbbbbbb-0000-0000-0000-000000000002', now() - interval '5 seconds');
  assert r.items = array['חלב (2)'], 'undo of last still notifies earlier: ' || coalesce(r.items::text, 'null');
end $$;

-- פריט שנקנה מזמן (מחוץ לחלון) לא נכלל
select set_config('request.jwt.claims', '', true);
update public.shopping_items set bought_notified_at = null, bought_at = now() - interval '2 hours'
 where id = 'bbbbbbbb-2222-0000-0000-000000000003';
do $$
declare n int;
begin
  select count(*) into n from public.claim_bought_notification('bbbbbbbb-1111-0000-0000-000000000001', 'bbbbbbbb-0000-0000-0000-000000000001', 'bbbbbbbb-0000-0000-0000-000000000002', now() - interval '3 hours');
  assert n = 0, 'stale item skipped';
end $$;

-- עדכון שם/כמות לא משנה את פרטי הקנייה; הטריגר של הווידג'ט עדיין רץ על שינוי סטטוס
do $$ begin
  assert (select count(*) from supabase_functions.calls where tbl = 'shopping_items' and op = 'UPDATE') >= 6,
    'widget webhook still fires on status change';
end $$;

select 'ALL BOUGHT NOTIFY TESTS PASSED' as result;
rollback;

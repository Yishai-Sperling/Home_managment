-- 0020: זיהוי "בבית" לפי הרשת של הבית (וויי-פיי), גם כשהמיקום בטלפון כבוי.
-- הטלפון לא יודע מה כתובת האינטרנט שלו, אבל השרת רואה אותה בכל בקשה. כשטלפון מחובר לוויי-פיי
-- ומדידת מיקום טרייה אומרת שהוא בבית, הכתובת נשמרת כ"רשת הבית" (כגיבוב בלבד, לא הכתובת עצמה).
-- אחר כך, טלפון שמחובר לוויי-פיי ומגיע מאותה כתובת נחשב בבית. כתובת שלא נראתה 60 יום נמחקת.
-- בטוח להרצה חוזרת.

create table if not exists public.house_networks (
  house_id uuid not null references public.houses(id) on delete cascade,
  ip_hash text not null,
  last_seen_at timestamptz not null default now(),
  primary key (house_id, ip_hash)
);

-- אין גישה ישירה לטבלה: רק דרך הפונקציה למטה
alter table public.house_networks enable row level security;
revoke all on table public.house_networks from public, anon, authenticated;

create or replace function public.wifi_home_check(p_house uuid, p_learn boolean default false)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_headers json := nullif(current_setting('request.headers', true), '')::json;
  v_ip text;
  v_hash text;
  v_found boolean;
begin
  if v_uid is null then
    raise exception 'not_authenticated' using errcode = 'P0001';
  end if;
  if not exists (select 1 from public.house_members where house_id = p_house and user_id = v_uid) then
    raise exception 'not_member' using errcode = 'P0001';
  end if;

  -- הכתובת הראשונה ב-x-forwarded-for היא של הלקוח
  v_ip := nullif(trim(split_part(coalesce(v_headers ->> 'x-forwarded-for', v_headers ->> 'x-real-ip', ''), ',', 1)), '');
  if v_ip is null then
    return false;
  end if;
  v_hash := encode(pg_catalog.sha256(convert_to(p_house::text || ':' || v_ip, 'UTF8')), 'hex');

  if p_learn then
    insert into public.house_networks (house_id, ip_hash, last_seen_at)
    values (p_house, v_hash, now())
    on conflict (house_id, ip_hash) do update set last_seen_at = excluded.last_seen_at;
    delete from public.house_networks where house_id = p_house and last_seen_at < now() - interval '60 days';
    return true;
  end if;

  update public.house_networks
     set last_seen_at = now()
   where house_id = p_house and ip_hash = v_hash and last_seen_at > now() - interval '60 days'
  returning true into v_found;
  return coalesce(v_found, false);
end;
$$;

revoke all on function public.wifi_home_check(uuid, boolean) from public, anon;
grant execute on function public.wifi_home_check(uuid, boolean) to authenticated, service_role;

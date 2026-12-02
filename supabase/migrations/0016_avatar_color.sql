-- 0016_avatar_color.sql — צבע האווטאר של כל דייר (אופציונלי, hex בצורת #RRGGBB), נבחר בהגדרות ללא קשר למברשת השיניים.
-- הפרופיל כבר נקרא על ידי חברי אותו בית (profiles_select) ונערך רק על ידי הבעלים (profiles_update_own).
-- מי שלא בחר מקבל באפליקציה צבע אוטומטי שאף דייר בבית לא בחר. בטוח להרצה חוזרת.

alter table public.profiles
  add column if not exists avatar_color text;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'profiles_avatar_color_check') then
    alter table public.profiles
      add constraint profiles_avatar_color_check
      check (avatar_color is null or avatar_color ~ '^#[0-9A-Fa-f]{6}$');
  end if;
end $$;

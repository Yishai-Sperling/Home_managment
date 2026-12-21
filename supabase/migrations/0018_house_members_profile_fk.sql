-- 0018_house_members_profile_fk.sql — מריצים אחרי 0017. בלי עריכה. בטוח להרצה חוזרת.
-- קשר ישיר בין house_members ל-profiles, כדי שהווידג'ט "מי בבית" יוכל לקרוא דיירים ושמות בשאילתה אחת (join).
-- אין שינוי בנתונים ובהרשאות (RLS). לכל משתמש יש פרופיל (נוצר בטריגר), ומחיקה כבר מתגלגלת מ-auth.users.

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'house_members_user_profile_fkey' and conrelid = 'public.house_members'::regclass
  ) then
    alter table public.house_members
      add constraint house_members_user_profile_fkey
      foreign key (user_id) references public.profiles (id) on delete cascade;
  end if;
end $$;

notify pgrst, 'reload schema';

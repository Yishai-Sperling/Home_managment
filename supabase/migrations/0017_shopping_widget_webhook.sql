-- 0017_shopping_widget_webhook.sql — מריצים אחרי 0005/0008. בלי עריכה.
-- טריגר AFTER UPDATE/DELETE על public.shopping_items שקורא ל-notify-house, כדי שהווידג'ט של הקניות
-- יתרענן גם כשפריט סומן "נקנה", נערך או נמחק (עד היום רק הוספה הפעילה את הפונקציה).
-- כתובת/כותרות/סוד מועתקים מהטריגר הקיים notify_house_webhook (כמו ב-0013). בטוח להרצה חוזרת.

do $$
declare
  v_fn   regproc;
  v_args text[];
  v_raw  text;
  v_list text;
begin
  if not exists (select 1 from pg_namespace where nspname = 'supabase_functions') then
    raise notice 'supabase_functions schema not found; skipping (create the webhook from the dashboard).';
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

  execute 'drop trigger if exists notify_house_webhook_widget_upd on public.shopping_items';
  execute format(
    'create trigger notify_house_webhook_widget_upd after update on public.shopping_items
       for each row
       when (old.status is distinct from new.status or old.name is distinct from new.name or old.quantity is distinct from new.quantity)
       execute function %s(%s)', v_fn, v_list);

  execute 'drop trigger if exists notify_house_webhook_widget_del on public.shopping_items';
  execute format(
    'create trigger notify_house_webhook_widget_del after delete on public.shopping_items
       for each row
       execute function %s(%s)', v_fn, v_list);
end $$;

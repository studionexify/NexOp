-- Shop logins (applied to the live project on 2026-12-03 as shop_logins, shop_log_id, shop_portal_biz; this file is their final state).
-- A shop owner signs in and sees only their own shop, through shop_portal(). They read no records directly.
alter table public.members add column if not exists shop_id text;
alter table public.members drop constraint members_role_check;
alter table public.members add constraint members_role_check check (role in ('owner','partner','manager','operator','accountant','ca','shop'));
alter table public.members add constraint members_shop_has_id check (role <> 'shop' or shop_id is not null);

create or replace function public.can_read_kind(k text) returns boolean language sql stable set search_path to '' as $f$
  select case
    when (select public.my_role()) is null then false
    when (select public.my_role()) = 'shop' then false
    when (select public.my_role()) in ('owner','partner') then true
    when k in ('money','statement','accounts','opening','loans','assets','goals','mauny-cats') then (select public.my_role()) = 'accountant'
    when (select public.my_role()) = 'ca' then k in ('invoices','invoiceDrafts','bills','expenses','gstFiled','business','hsn','users','migrations')
    else true end
$f$;
create or replace function public.can_write_kind(k text) returns boolean language sql stable set search_path to '' as $f$
  select case
    when (select public.my_role()) is null then false
    when (select public.my_role()) = 'shop' then false
    when (select public.my_role()) in ('owner','partner') then true
    when k in ('users','business','session','loginAttempts','migrations') then false
    when k in ('money','statement','accounts','opening','loans','assets','goals','bills','mauny-cats','invoices') then (select public.my_role()) = 'accountant'
    when k = 'gstFiled' then (select public.my_role()) in ('accountant','ca')
    when k = 'invoiceDrafts' then false
    else (select public.my_role()) <> 'ca' end
$f$;

drop policy "members: org read" on public.members;
create policy "members: org read" on public.members for select to authenticated
  using (org = (select public.my_org()) and ((select public.my_role()) is distinct from 'shop' or user_id = (select auth.uid())));
drop policy "history: org read" on public.record_history;
create policy "history: org read" on public.record_history for select to authenticated
  using (org = (select public.my_org()) and (select public.my_role()) is distinct from 'shop');
drop policy "nexder previews: read" on storage.objects;
create policy "nexder previews: read" on storage.objects for select to authenticated
  using (bucket_id = 'nexder-previews' and (storage.foldername(name))[1] = (select public.my_org()) and (select public.my_role()) not in ('ca','shop'));

-- What the shop sees: its own shop record (minus our private notes), our name/GSTIN/address, its own price for designs it has held, its activity log. No cost, no other shop's price.
create or replace function public.shop_portal() returns jsonb language plpgsql stable security definer set search_path to '' as $f$
declare m record; s jsonb; b jsonb;
begin
  select org, shop_id into m from public.members where user_id = auth.uid() and active and role = 'shop';
  if m.shop_id is null then raise exception 'Not a shop login'; end if;
  select data into s from public.records where org = m.org and kind = 'retailShops' and id = m.shop_id and not deleted;
  if s is null then return null; end if;
  select data into b from public.records where org = m.org and kind = 'business' and id = '_' and not deleted;
  return jsonb_build_object(
    'shop', s - 'notes',
    'biz', jsonb_build_object('name', b->'name', 'gstin', b->'gstin', 'address', b->'address'),
    'products', (select coalesce(jsonb_agg(jsonb_build_object('id', r.id, 'name', r.data->>'name', 'photo', r.data->'photo', 'hsn', r.data->'hsn', 'mrp', coalesce(r.data->'px'->m.shop_id, r.data->'mrp'))), '[]'::jsonb)
      from public.records r where r.org = m.org and r.kind = 'retailProducts' and not r.deleted
        and ((s->'shelf') ? r.id or exists (select 1 from jsonb_array_elements(coalesce(s->'visits','[]')) v, jsonb_array_elements(coalesce(v->'rows','[]')) x where x->>'p' = r.id))),
    'log', (select coalesce(jsonb_agg(r.data order by r.data->>'at' desc), '[]'::jsonb) from public.records r where r.org = m.org and r.kind = 'retailLog' and r.data->>'shop' = m.shop_id and not r.deleted));
end $f$;

-- The shop's only write: an entry in its activity log (opened, count OK, problem + note).
create or replace function public.shop_log(ev text, visit text default null, note text default null) returns void language plpgsql volatile security definer set search_path to '' as $f$
declare m record; nid text := gen_random_uuid()::text;
begin
  select org, shop_id, username into m from public.members where user_id = auth.uid() and active and role = 'shop';
  if m.shop_id is null then raise exception 'Not a shop login'; end if;
  if ev not in ('opened','ok','problem') then raise exception 'Unknown event'; end if;
  insert into public.records (org, kind, id, data, deleted)
  values (m.org, 'retailLog', nid,
    jsonb_strip_nulls(jsonb_build_object('id', nid, 'shop', m.shop_id, 'ev', ev, 'visit', visit, 'note', left(note, 500), 'by', m.username, 'at', to_char(now() at time zone 'Asia/Kolkata', 'YYYY-MM-DD HH24:MI'))), false);
end $f$;
revoke all on function public.shop_portal() from public, anon;
revoke all on function public.shop_log(text, text, text) from public, anon;
grant execute on function public.shop_portal() to authenticated;
grant execute on function public.shop_log(text, text, text) to authenticated;

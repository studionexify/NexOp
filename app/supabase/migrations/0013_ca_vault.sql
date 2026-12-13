-- CA vault ('caDocs'): document records for the CA / GST. Read by owner, partner, accountant and CA; written by the same
-- (the CA may file papers too). Everything else is unchanged from 0005.
create or replace function public.can_read_kind(k text) returns boolean
language sql stable set search_path = '' as $$
  select case
    when (select public.my_role()) is null then false
    when (select public.my_role()) in ('owner','partner') then true
    when k in ('money','statement','accounts','opening','loans','assets','goals','mauny-cats') then (select public.my_role()) = 'accountant'
    when k = 'caDocs' then (select public.my_role()) in ('accountant','ca')
    when (select public.my_role()) = 'ca' then k in ('invoices','invoiceDrafts','bills','expenses','gstFiled','business','hsn','users','migrations','media')
    else true end
$$;

create or replace function public.can_write_kind(k text) returns boolean
language sql stable set search_path = '' as $$
  select case
    when (select public.my_role()) is null then false
    when (select public.my_role()) in ('owner','partner') then true
    when k in ('users','business','session','loginAttempts','migrations') then false
    when k in ('money','statement','accounts','opening','loans','assets','goals','bills','mauny-cats','invoices') then (select public.my_role()) = 'accountant'
    when k in ('gstFiled','caDocs') then (select public.my_role()) in ('accountant','ca')
    when k = 'invoiceDrafts' then false
    else (select public.my_role()) <> 'ca' end
$$;

-- External storefront project only. Abort if the prototype ever received data.
do $$
begin
  if to_regclass('public.bag_payments') is not null then
    lock table public.bag_payments in access exclusive mode;
    if exists (select 1 from public.bag_payments) then
      raise exception 'Bag payments exist. Review before retiring the prototype.';
    end if;
  end if;

  if to_regclass('public.bag_payment_accounts') is not null then
    lock table public.bag_payment_accounts in access exclusive mode;
    if exists (select 1 from public.bag_payment_accounts) then
      raise exception 'Bag payment accounts exist. Review before retiring the prototype.';
    end if;
  end if;

  drop function if exists public.simple_record_payment(jsonb, jsonb);
  drop function if exists public.simple_begin_payment_sync(uuid);
  drop function if exists public.simple_finish_payment_sync(uuid);
  drop function if exists public.simple_payment_receipt(uuid);
  drop table if exists public.bag_payments;
  drop table if exists public.bag_payment_accounts;
end
$$;

-- Refunds and chargebacks take back what was bought.
--
-- Stripe reports refunds and disputes by payment intent, so each purchase now
-- stores it. revoke_purchase marks the purchase revoked (Case Files stop being
-- owned) and removes the lifelines it added, without going below zero.

alter table public.purchases
  add column payment_intent text,
  add column revoked_at timestamptz;

create index purchases_payment_intent on public.purchases (payment_intent);

drop function public.record_purchase(uuid, text, text, integer, integer);

create function public.record_purchase(
  p_player uuid, p_payment_id text, p_product text, p_amount_cents integer, p_lifelines integer,
  p_payment_intent text default null)
returns boolean
language plpgsql
set search_path = ''
as $$
declare
  inserted integer;
begin
  insert into public.purchases (player_id, stripe_id, product, amount_cents, lifelines_added, payment_intent)
  values (p_player, p_payment_id, p_product, p_amount_cents, p_lifelines, p_payment_intent)
  on conflict (stripe_id) do nothing;
  get diagnostics inserted = row_count;
  if inserted = 1 and p_lifelines > 0 then
    update public.players set lifeline_balance = lifeline_balance + p_lifelines where id = p_player;
  end if;
  return inserted = 1;
end;
$$;

-- Returns how many purchases were revoked (0 if already revoked or unknown).
create function public.revoke_purchase(p_payment_intent text)
returns integer
language plpgsql
set search_path = ''
as $$
declare
  r record;
  n integer := 0;
begin
  for r in
    update public.purchases
    set revoked_at = now()
    where payment_intent = p_payment_intent and revoked_at is null
    returning player_id, lifelines_added
  loop
    n := n + 1;
    if r.lifelines_added > 0 then
      update public.players
      set lifeline_balance = greatest(0, lifeline_balance - r.lifelines_added)
      where id = r.player_id;
    end if;
  end loop;
  return n;
end;
$$;

revoke execute on function public.record_purchase(uuid, text, text, integer, integer, text) from public, anon, authenticated;
revoke execute on function public.revoke_purchase(text) from public, anon, authenticated;
grant execute on function public.record_purchase(uuid, text, text, integer, integer, text) to service_role;
grant execute on function public.revoke_purchase(text) to service_role;

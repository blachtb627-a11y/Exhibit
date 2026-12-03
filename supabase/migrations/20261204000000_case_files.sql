-- Case Files: a one-time purchase unlocks a pack of cases played outside the
-- daily schedule. Those plays are stored with is_archive = true, one per
-- player per case, and never count toward daily stats or streaks.

create unique index plays_one_archive on public.plays (player_id, case_id) where is_archive;

-- Same as before, but archive plays now also skip cases the account already has.
create or replace function public.merge_players(p_from uuid, p_to uuid)
returns integer
language plpgsql
set search_path = ''
as $$
declare
  moved integer;
begin
  if p_from = p_to then
    return 0;
  end if;
  update public.plays f
  set player_id = p_to
  where f.player_id = p_from
    and not exists (
      select 1 from public.plays t
      where t.player_id = p_to and t.case_id = f.case_id and t.is_archive = f.is_archive);
  get diagnostics moved = row_count;
  return moved;
end;
$$;

-- Records a paid purchase once per payment (the Stripe webhook and the return
-- page can both report the same payment) and adds any lifelines atomically.
create function public.record_purchase(
  p_player uuid, p_payment_id text, p_product text, p_amount_cents integer, p_lifelines integer)
returns boolean
language plpgsql
set search_path = ''
as $$
declare
  inserted integer;
begin
  insert into public.purchases (player_id, stripe_id, product, amount_cents, lifelines_added)
  values (p_player, p_payment_id, p_product, p_amount_cents, p_lifelines)
  on conflict (stripe_id) do nothing;
  get diagnostics inserted = row_count;
  if inserted = 1 and p_lifelines > 0 then
    update public.players set lifeline_balance = lifeline_balance + p_lifelines where id = p_player;
  end if;
  return inserted = 1;
end;
$$;

revoke execute on function public.merge_players(uuid, uuid) from public, anon, authenticated;
revoke execute on function public.record_purchase(uuid, text, text, integer, integer) from public, anon, authenticated;
grant execute on function public.merge_players(uuid, uuid) to service_role;
grant execute on function public.record_purchase(uuid, text, text, integer, integer) to service_role;

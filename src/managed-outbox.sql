-- Apply as the database owner in the Supabase SQL Editor.
begin;

create schema if not exists signal_delivery;
revoke all on schema signal_delivery from public, anon, authenticated, service_role;

create table if not exists signal_delivery.outbox (
  source text not null,
  event_id text not null,
  payload_sha256 text not null,
  payload jsonb not null,
  state text not null check (state in ('queued', 'processing', 'sent', 'retry_scheduled', 'ambiguous', 'dead_lettered')),
  attempt_count integer not null default 0 check (attempt_count >= 0),
  first_seen_at bigint not null,
  updated_at bigint not null,
  next_attempt_at bigint,
  lease_token uuid,
  lease_until bigint,
  send_started boolean not null default false,
  message_id text,
  last_error text,
  primary key (source, event_id)
);

create table if not exists signal_delivery.collisions (
  source text not null,
  event_id text not null,
  existing_sha256 text not null,
  incoming_sha256 text not null,
  incoming_payload jsonb not null,
  detected_at bigint not null,
  primary key (source, event_id, incoming_sha256)
);

create index if not exists signal_outbox_due on signal_delivery.outbox (first_seen_at, source, event_id)
  where state in ('queued', 'retry_scheduled');
create index if not exists signal_outbox_lease on signal_delivery.outbox (lease_until) where state = 'processing';

create or replace function public.signal_outbox_accept(
  p_source text, p_event_id text, p_hash text, p_payload jsonb, p_now bigint
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  saved signal_delivery.outbox%rowtype;
  collision signal_delivery.collisions%rowtype;
begin
  insert into signal_delivery.outbox (source, event_id, payload_sha256, payload, state, first_seen_at, updated_at)
  values (p_source, p_event_id, p_hash, p_payload, 'queued', p_now, p_now)
  on conflict (source, event_id) do nothing returning * into saved;
  if found then
    return jsonb_build_object('kind', 'inserted', 'record', to_jsonb(saved));
  end if;

  select * into strict saved from signal_delivery.outbox
  where source = p_source and event_id = p_event_id for update;
  if saved.payload_sha256 = p_hash then
    return jsonb_build_object('kind', 'duplicate', 'record', to_jsonb(saved));
  end if;

  insert into signal_delivery.collisions (source, event_id, existing_sha256, incoming_sha256, incoming_payload, detected_at)
  values (p_source, p_event_id, saved.payload_sha256, p_hash, p_payload, p_now)
  on conflict (source, event_id, incoming_sha256) do nothing;
  select * into strict collision from signal_delivery.collisions
  where source = p_source and event_id = p_event_id and incoming_sha256 = p_hash;
  return jsonb_build_object('kind', 'collision_quarantined', 'record', to_jsonb(saved),
    'quarantine', jsonb_build_object('existingPayloadSha256', collision.existing_sha256,
      'incomingPayloadSha256', collision.incoming_sha256, 'detectedAt', collision.detected_at));
end;
$$;

create or replace function public.signal_outbox_claim(
  p_now bigint, p_lease_until bigint, p_lease_token uuid, p_max_attempts integer
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  saved signal_delivery.outbox%rowtype;
begin
  with expired as (
    select source, event_id from signal_delivery.outbox
    where state = 'processing' and lease_until <= p_now
    order by lease_until, source, event_id
    limit 100 for update skip locked
  )
  update signal_delivery.outbox as event set
    state = case when send_started then 'ambiguous'
      when attempt_count >= p_max_attempts then 'dead_lettered' else 'queued' end,
    last_error = case when send_started then 'worker lease expired after request start; outcome unknown'
      when attempt_count >= p_max_attempts then 'retry limit exhausted during claim recovery' else null end,
    lease_token = null, lease_until = null, send_started = false, next_attempt_at = null, updated_at = p_now
  from expired where (event.source, event.event_id) = (expired.source, expired.event_id);

  select * into saved from signal_delivery.outbox
  where state in ('queued', 'retry_scheduled') and attempt_count < p_max_attempts
    and (next_attempt_at is null or next_attempt_at <= p_now)
  order by first_seen_at, source, event_id
  limit 1 for update skip locked;
  if not found then return null; end if;

  update signal_delivery.outbox
  set state = 'processing', attempt_count = attempt_count + 1, updated_at = p_now,
    lease_token = p_lease_token, lease_until = p_lease_until, send_started = false
  where source = saved.source and event_id = saved.event_id returning * into strict saved;
  return to_jsonb(saved);
end;
$$;

create or replace function public.signal_outbox_start(
  p_source text, p_event_id text, p_token uuid, p_now bigint
) returns boolean language plpgsql security definer set search_path = '' as $$
begin
  update signal_delivery.outbox set send_started = true, updated_at = p_now
  where source = p_source and event_id = p_event_id and state = 'processing'
    and not send_started and lease_token = p_token and updated_at <= p_now and lease_until > p_now;
  return found;
end;
$$;

create or replace function public.signal_outbox_finish(
  p_source text, p_event_id text, p_token uuid, p_now bigint,
  p_state text, p_retry_at bigint, p_message_id text, p_last_error text
) returns boolean language plpgsql security definer set search_path = '' as $$
begin
  if p_state not in ('sent', 'retry_scheduled', 'ambiguous', 'dead_lettered') then
    raise exception 'Invalid outbox decision';
  end if;
  update signal_delivery.outbox
  set state = p_state, updated_at = p_now, next_attempt_at = p_retry_at,
    lease_token = null, lease_until = null, send_started = false,
    message_id = p_message_id, last_error = p_last_error
  where source = p_source and event_id = p_event_id and state = 'processing'
    and send_started and lease_token = p_token and updated_at <= p_now and lease_until > p_now;
  return found;
end;
$$;

revoke all on function public.signal_outbox_accept(text, text, text, jsonb, bigint) from public, anon, authenticated, service_role;
revoke all on function public.signal_outbox_claim(bigint, bigint, uuid, integer) from public, anon, authenticated, service_role;
revoke all on function public.signal_outbox_start(text, text, uuid, bigint) from public, anon, authenticated, service_role;
revoke all on function public.signal_outbox_finish(text, text, uuid, bigint, text, bigint, text, text) from public, anon, authenticated, service_role;
grant execute on function public.signal_outbox_accept(text, text, text, jsonb, bigint) to service_role;
grant execute on function public.signal_outbox_claim(bigint, bigint, uuid, integer) to service_role;
grant execute on function public.signal_outbox_start(text, text, uuid, bigint) to service_role;
grant execute on function public.signal_outbox_finish(text, text, uuid, bigint, text, bigint, text, text) to service_role;

notify pgrst, 'reload schema';
commit;

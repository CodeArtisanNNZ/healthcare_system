begin;

-- Outbox contains no phone, message text, appointment purpose, or clinical data.
-- A queued job can be attempted once. Ambiguous sends are never retried.
create table public.applink_sms_outbox (
  id uuid primary key default gen_random_uuid(),
  appointment_id uuid not null references public.appointment_requests(id) on delete cascade,
  kind text not null check (kind in ('appointment_confirmation','appointment_status_update','appointment_reminder')),
  target_status text not null check (target_status in ('Requested','Confirmed','Reviewing','Declined','Cancelled','Completed')),
  scheduled_for timestamptz not null,
  expires_at timestamptz not null check (expires_at > scheduled_for),
  opted_in_at timestamptz not null,
  dedup_key text not null unique,
  state text not null default 'queued' check (state in ('queued','sending','accepted','rejected','unknown','skipped')),
  attempt_token uuid,
  attempted_at timestamptz,
  provider_request_id text check (length(provider_request_id) between 1 and 120),
  provider_message_id text check (length(provider_message_id) between 1 and 120),
  provider_code text check (provider_code ~ '^[A-Z0-9_]{1,24}$'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index applink_sms_due_idx on public.applink_sms_outbox(scheduled_for,id) where state='queued';
create index applink_sms_attempt_idx on public.applink_sms_outbox(attempted_at) where attempted_at is not null;
create index applink_sms_appointment_idx on public.applink_sms_outbox(appointment_id);
alter table public.applink_sms_outbox enable row level security;
revoke all on public.applink_sms_outbox from public,anon,authenticated;
grant select,insert,update on public.applink_sms_outbox to service_role;

create function public.applink_queue_appointment_sms(p_appointment uuid,p_kind text,p_status text default null)
returns text language plpgsql security invoker set search_path='' as $$
declare
  appointment public.appointment_requests%rowtype;
  consent timestamptz;
  planned_at timestamptz;
  cutoff timestamptz;
  event_key text;
  inserted_id uuid;
begin
  select * into appointment from public.appointment_requests where id=p_appointment;
  if not found then return 'not_eligible'; end if;
  select m.sms_consent_at into consent
  from public.applink_memberships m join public.profiles p on p.id=m.user_id
  where m.user_id=appointment.patient_id and p.role='patient' and p.status='Active'
    and m.phase='linked' and m.status='REGISTERED' and m.verified_at is not null
    and m.provider_subscriber_id is not null and m.sms_consent_at is not null
    and (m.expires_at is null or m.expires_at>now());
  if consent is null then return 'not_eligible'; end if;
  case p_kind
    when 'appointment_confirmation' then
      if appointment.status<>'Confirmed' or appointment.confirmed_time is null or appointment.confirmed_time<=now() then return 'not_eligible'; end if;
      planned_at=now(); cutoff=least(now()+interval '6 hours',appointment.confirmed_time);
      event_key=extract(epoch from appointment.confirmed_time)::text;
    when 'appointment_reminder' then
      if appointment.status<>'Confirmed' or appointment.confirmed_time is null or appointment.confirmed_time<=now()+interval '1 hour' then return 'not_eligible'; end if;
      planned_at=greatest(now(),appointment.confirmed_time-interval '24 hours');
      cutoff=least(appointment.confirmed_time-interval '30 minutes',planned_at+interval '12 hours');
      event_key=extract(epoch from appointment.confirmed_time)::text;
    when 'appointment_status_update' then
      if p_status not in ('Requested','Reviewing','Declined','Cancelled','Completed') or p_status is distinct from appointment.status then return 'not_eligible'; end if;
      planned_at=now(); cutoff=now()+interval '6 hours'; event_key=appointment.status;
    else return 'not_eligible';
  end case;
  insert into public.applink_sms_outbox(appointment_id,kind,target_status,scheduled_for,expires_at,opted_in_at,dedup_key)
  values(p_appointment,p_kind,appointment.status,planned_at,cutoff,consent,p_appointment::text||':'||p_kind||':'||event_key)
  on conflict(dedup_key) do nothing returning id into inserted_id;
  return case when inserted_id is null then 'duplicate' else 'queued' end;
end $$;

create function public.applink_claim_appointment_sms()
returns table(job_id uuid,user_id uuid,token uuid,kind text)
language plpgsql security invoker set search_path='' as $$
begin
  -- A crashed worker may already have sent; never retry it.
  update public.applink_sms_outbox set state='unknown',updated_at=now()
   where state='sending' and attempted_at<now()-interval '5 minutes';
  update public.applink_sms_outbox set state='skipped',updated_at=now()
   where state='queued' and expires_at<=now();

  -- Serialize claims for inexpensive conservative safety caps. The lock
  -- covers only this short DB transaction, never provider network I/O.
  perform pg_advisory_xact_lock(hashtextextended('hcc-bd-sms-claim',0));
  if (select count(*) from public.applink_sms_outbox where attempted_at>now()-interval '1 day')>=60
    then return; end if;

  return query
  with candidate as (
    select q.id,a.patient_id
     from public.applink_sms_outbox q join public.appointment_requests a on a.id=q.appointment_id
    where q.state='queued' and q.scheduled_for<=now() and q.expires_at>now()
      and (select count(*) from public.applink_sms_outbox sent
        join public.appointment_requests prior on prior.id=sent.appointment_id
        where prior.patient_id=a.patient_id and sent.attempted_at>now()-interval '1 day')<4
    order by q.scheduled_for,q.id
    limit 1 for update of q skip locked
  )
  update public.applink_sms_outbox q
     set state='sending',attempt_token=gen_random_uuid(),attempted_at=now(),updated_at=now()
    from candidate c where q.id=c.id
  returning q.id,c.patient_id,q.attempt_token,q.kind;
end $$;

-- This check runs after an authenticated refresh and immediately before SMS I/O.
-- Recheck status, appointment revision, and current opt-in, not the queued snapshot alone.
create function public.applink_authorize_appointment_sms(p_job uuid,p_token uuid)
returns table(phone text,provider_subscriber_id text)
language sql security invoker set search_path='' as $$
  select m.phone,m.provider_subscriber_id
  from public.applink_sms_outbox q
  join public.appointment_requests a on a.id=q.appointment_id
  join public.applink_memberships m on m.user_id=a.patient_id
  join public.profiles p on p.id=m.user_id
  where q.id=p_job and q.attempt_token=p_token and q.state='sending' and q.expires_at>now()
    and q.target_status=a.status and p.role='patient' and p.status='Active'
    and m.phase='linked' and m.status='REGISTERED' and m.verified_at is not null
    and m.provider_subscriber_id is not null and m.sms_consent_at=q.opted_in_at
    and m.status_checked_at>now()-interval '30 seconds'
    and (m.expires_at is null or m.expires_at>now())
    and (q.kind='appointment_status_update' or (
       a.confirmed_time>now()
       and q.dedup_key=a.id::text||':'||q.kind||':'||extract(epoch from a.confirmed_time)::text
    ));
$$;

create function public.applink_finish_appointment_sms(
  p_job uuid,p_token uuid,p_state text,p_provider_code text,p_request_id text,p_message_id text
)
returns boolean language plpgsql security invoker set search_path='' as $$
begin
  if p_state is null or p_state not in ('accepted','rejected','unknown','skipped')
     or (p_state='accepted' and (p_request_id is null or p_message_id is null))
     or (p_state<>'accepted' and (p_request_id is not null or p_message_id is not null)) then return false; end if;
  update public.applink_sms_outbox set state=p_state,provider_code=p_provider_code,
     provider_request_id=p_request_id,provider_message_id=p_message_id,updated_at=now()
   where id=p_job and attempt_token=p_token and state='sending';
  return found;
end $$;

revoke all on function public.applink_queue_appointment_sms(uuid,text,text) from public,anon,authenticated;
revoke all on function public.applink_claim_appointment_sms() from public,anon,authenticated;
revoke all on function public.applink_authorize_appointment_sms(uuid,uuid) from public,anon,authenticated;
revoke all on function public.applink_finish_appointment_sms(uuid,uuid,text,text,text,text) from public,anon,authenticated;
grant execute on function public.applink_queue_appointment_sms(uuid,text,text) to service_role;
grant execute on function public.applink_claim_appointment_sms() to service_role;
grant execute on function public.applink_authorize_appointment_sms(uuid,uuid) to service_role;
grant execute on function public.applink_finish_appointment_sms(uuid,uuid,text,text,text,text) to service_role;

commit;

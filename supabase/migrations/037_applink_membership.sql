begin;
create table public.applink_memberships (
 user_id uuid primary key references public.profiles(id) on delete cascade,
 subscriber_id text not null unique check (subscriber_id ~ '^tel:8801[0-9]{9}$'),
 phase text not null default 'requesting' check (phase in ('requesting','challenged','verifying','linked')),
 reference_no text, challenge_until timestamptz not null default now(),
 verified_at timestamptz, consent_at timestamptz not null default now(),
 tariff text not null, status text not null default 'INITIAL',
 checked_at timestamptz, last_requested_at timestamptz not null default now()
);
alter table public.applink_memberships enable row level security;
revoke all on public.applink_memberships from anon,authenticated;
grant all on public.applink_memberships to service_role;
create function public.reserve_applink(p_user uuid,p_subscriber text,p_tariff text)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
 perform pg_advisory_xact_lock(hashtextextended('applink-reservation',0));
 if not exists(select 1 from public.profiles where id=p_user and role='patient' and status='Active') then return false; end if;
 if exists(select 1 from public.applink_memberships where user_id=p_user and (last_requested_at > now()-interval '60 seconds' or (phase='verifying' and challenge_until>now()) or (phase='linked' and status<>'UNREGISTERED') or (verified_at is not null and subscriber_id<>p_subscriber))) then return false; end if;
 delete from public.applink_memberships where verified_at is null and challenge_until<now() and subscriber_id=p_subscriber and user_id<>p_user;
 if exists(select 1 from public.applink_memberships where subscriber_id=p_subscriber and user_id<>p_user) then return false; end if;
 insert into public.applink_memberships(user_id,subscriber_id,tariff,challenge_until) values(p_user,p_subscriber,p_tariff,now()+interval '5 minutes')
 on conflict(user_id) do update set subscriber_id=excluded.subscriber_id, tariff=excluded.tariff, phase='requesting', reference_no=null, challenge_until=excluded.challenge_until,last_requested_at=now(),consent_at=now(),checked_at=null,status='INITIAL';
 return true;
end $$;
revoke all on function public.reserve_applink(uuid,text,text) from public,anon,authenticated;
grant execute on function public.reserve_applink(uuid,text,text) to service_role;
create function public.has_applink_membership() returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.applink_memberships m join public.profiles p on p.id=m.user_id where m.user_id=(select auth.uid()) and p.role='patient' and p.status='Active' and m.phase='linked' and m.verified_at is not null and m.status='REGISTERED' and m.checked_at>now()-interval '2 minutes');
$$;
revoke all on function public.has_applink_membership() from public,anon;
grant execute on function public.has_applink_membership() to authenticated;
create policy membership_record_insert on public.health_records as restrictive for insert to authenticated with check(public.has_applink_membership());
create policy membership_appointment_insert on public.appointment_requests as restrictive for insert to authenticated with check(public.has_applink_membership());
create policy membership_caregiver_insert on public.caregiver_requests as restrictive for insert to authenticated with check(public.has_applink_membership());
create policy membership_storage_insert on storage.objects as restrictive for insert to authenticated with check(bucket_id <> 'health-records' or public.has_applink_membership());
create table public.lab_booking_requests (
 id uuid primary key default gen_random_uuid(),
 patient_id uuid not null references public.profiles(id) on delete cascade,
 lab_test_id uuid not null references public.lab_tests(id),
 preferred_date date not null,
 status text not null default 'Requested' check(status in ('Requested','Confirmed','Declined','Cancelled')),
 created_at timestamptz not null default now()
);
alter table public.lab_booking_requests enable row level security;
revoke all on public.lab_booking_requests from anon,authenticated;
grant select,insert on public.lab_booking_requests to authenticated;
grant update(status) on public.lab_booking_requests to authenticated;
grant all on public.lab_booking_requests to service_role;
create policy lab_request_read on public.lab_booking_requests for select to authenticated using(patient_id=(select auth.uid()) or public.is_admin());
create policy lab_request_insert on public.lab_booking_requests for insert to authenticated with check(patient_id=(select auth.uid()) and status='Requested' and public.has_applink_membership() and preferred_date>=current_date and exists(select 1 from public.lab_tests t where t.id=lab_test_id and t.status='Active'));
create policy lab_request_admin on public.lab_booking_requests for update to authenticated using(public.is_admin()) with check(public.is_admin());
create policy lab_request_cancel on public.lab_booking_requests for update to authenticated using(patient_id=(select auth.uid()) and status='Requested') with check(patient_id=(select auth.uid()) and status='Cancelled');
commit;

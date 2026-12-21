import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";

const user = "00000000-0000-4000-8000-000000000001";
const second = "00000000-0000-4000-8000-000000000002";
const admin = "00000000-0000-4000-8000-000000000003";
const lab = "00000000-0000-4000-8000-000000000004";
const phone = "tel:8801700000000";
const psql = readFileSync("supabase/migrations/20261221120000_applink_membership.sql", "utf8");

test("SQL migration: reservation deduplication, callback revocation, private writes, lab and admin RLS", async () => {
  const db = new PGlite();
  try {
    await db.exec(`
      create role anon;
      create role authenticated;
      create role service_role bypassrls;
      create schema auth;
      create schema storage;
      grant usage on schema auth,storage to authenticated;
      create function auth.uid() returns uuid language sql stable
      as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
      create function public.is_admin() returns boolean language sql stable
      as $$select auth.uid()='00000000-0000-4000-8000-000000000003'::uuid$$;
      create table public.profiles(id uuid primary key, role text, status text);
      create table public.patient_health_details(user_id uuid);
      create table public.health_records(user_id uuid);
      create table public.appointment_requests(patient_id uuid);
      create table public.appointment_request_candidates(request_id uuid);
      create table public.appointment_request_events(request_id uuid);
      create table public.caregiver_requests(patient_id uuid);
      create table public.assistant_messages(user_id uuid);
      create table public.clinical_episodes(user_id uuid);
      create table public.clinical_episode_evidence(episode_id uuid);
      create table public.lab_tests(id uuid primary key, status text);
      create table storage.objects(bucket_id text);
      insert into public.profiles values ('${user}','patient','Active'),('${second}','patient','Active'),('${admin}','admin','Active');
      insert into public.lab_tests values ('${lab}','Active');
      grant select on public.lab_tests to authenticated;
      alter table public.health_records enable row level security;
      grant select,insert on public.health_records to authenticated;
      create policy owner on public.health_records for all to authenticated using (user_id=auth.uid()) with check (user_id=auth.uid());
      alter table public.appointment_requests enable row level security;
      grant select,insert on public.appointment_requests to authenticated;
      create policy reader on public.appointment_requests for select to authenticated using (patient_id=auth.uid());
      create policy owner on public.appointment_requests for insert to authenticated with check (patient_id=auth.uid());
    `);
    await db.exec(psql);
    const get = async (sql:string, args?:unknown[]) => (await db.query<Record<string,unknown>>(sql,args)).rows[0];
    const reserve = (account:string, number:string) =>
      get("select public.applink_reserve_otp($1,$2,'BDT TEST / daily',false) as ok", [account,number]);
    const actAs = async (uid:string) => {
      await db.exec("reset role; set role authenticated;");
      await db.query("select set_config('request.jwt.claim.sub',$1,false)",[uid]);
    };
    assert.equal((await reserve(user,phone)).ok,true);
    assert.equal((await reserve(user,phone)).ok,false);
    assert.equal((await reserve(second,phone)).ok,false);
    assert.equal((await reserve(admin,"tel:8801800000000")).ok,false);

    await actAs(user);
    await assert.rejects(db.query("select * from public.applink_memberships"));
    await assert.rejects(db.query("select public.applink_reserve_otp($1,$2,'BLINDED',false)",[user,phone]));
    await assert.rejects(db.query("select public.applink_admin_snapshot()"));
    await assert.rejects(db.query("insert into public.health_records values($1)",[user]));
    await assert.rejects(db.query("insert into public.appointment_requests values($1)",[user]));
    await assert.rejects(db.query("insert into public.lab_booking_requests(patient_id,lab_test_id,preferred_date) values($1,$2,current_date)",[user,lab]));
    await db.exec("reset role");
    await db.query("update public.applink_memberships set phase='linked',status='TRIAL',verified_at=now(),status_checked_at=now(),provider_subscriber_id=phone where user_id=$1",[user]);

    await actAs(user);
    assert.equal((await get("select public.has_applink_membership() as ok")).ok,false);
    await db.exec("reset role");
    await db.query("update public.applink_memberships set status='REGISTERED',status_checked_at=now()-interval '35 seconds' where user_id=$1",[user]);
    await actAs(user);
    assert.equal((await get("select public.has_applink_membership() as ok")).ok,false);
    await db.exec("reset role");
    await db.query("update public.applink_memberships set status_checked_at=now() where user_id=$1",[user]);
    await actAs(user);
    assert.equal((await get("select public.has_applink_membership() as ok")).ok,true);
    await db.query("insert into public.health_records values($1)",[user]);
    await db.query("insert into public.appointment_requests values($1)",[user]);
    assert.equal((await get("select count(*)::int as n from public.health_records")).n,1);
    assert.equal((await get("select count(*)::int as n from public.appointment_requests")).n,1);
    await assert.rejects(db.query("insert into public.health_records values($1)",[second]));
    await db.query("insert into public.lab_booking_requests(patient_id,lab_test_id,preferred_date) values($1,$2,current_date)",[user,lab]);
    await assert.rejects(db.query("insert into public.lab_booking_requests(patient_id,lab_test_id,preferred_date) values($1,$2,current_date)",[user,lab]));
    await assert.rejects(db.query("update public.lab_booking_requests set status='Confirmed' where patient_id=$1",[user]));
    await db.query("update public.lab_booking_requests set status='Cancelled' where patient_id=$1",[user]);
    await db.exec("reset role");

    const result = await get("select public.applink_store_callback($1,$2) as outcome",["a".repeat(64),phone]);
    assert.equal(result.outcome,"received");
    assert.equal((await get("select public.applink_store_callback($1,$2) as outcome",["a".repeat(64),phone])).outcome,"duplicate");
    await actAs(user);
    assert.equal((await get("select public.has_applink_membership() as ok")).ok,false);
    await assert.rejects(db.query("insert into public.health_records values($1)",[user]));
    assert.equal((await get("select count(*)::int as n from public.health_records")).n,0);
    assert.equal((await get("select count(*)::int as n from public.appointment_requests")).n,0);
    await db.exec("reset role; set role anon;");
    await assert.rejects(db.query("select * from public.health_records"));
    await assert.rejects(db.query("select * from public.appointment_requests"));
    await db.exec("reset role;");
    assert.equal((await get("select count(*)::int as n from public.health_records")).n,1);
    await actAs(admin);
    const snapshot = (await get("select public.applink_admin_snapshot() as snapshot")).snapshot;
    assert.match(JSON.stringify(snapshot),/subscription_callback/);
    assert.doesNotMatch(JSON.stringify(snapshot),/8801700000000/);
  } finally { await db.close(); }
});

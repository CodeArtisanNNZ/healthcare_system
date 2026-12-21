import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";

const patient = "11111111-1111-4111-8111-111111111111";
const appointment = "33333333-3333-4333-8333-333333333333";

test("SMS outbox enforces role isolation, durable dedup and one-way outcomes", async () => {
  const db = new PGlite();
  try {
    await db.exec(`
      create role anon;
      create role authenticated;
      create role service_role bypassrls;
      create table public.profiles(id uuid primary key,role text,status text);
      create table public.appointment_requests(id uuid primary key,patient_id uuid references public.profiles(id),
        status text,confirmed_time timestamptz);
      create table public.applink_memberships(user_id uuid primary key references public.profiles(id),
        phone text,provider_subscriber_id text,phase text,status text,verified_at timestamptz,
        status_checked_at timestamptz,sms_consent_at timestamptz,expires_at timestamptz);
      grant select on public.profiles,public.appointment_requests,public.applink_memberships to service_role;
      insert into public.profiles values('${patient}','patient','Active');
      insert into public.applink_memberships values('${patient}','tel:8801700000000','tel:synthetic-masked-id',
        'linked','REGISTERED',now(),now(),now(),null);
      insert into public.appointment_requests values('${appointment}','${patient}','Confirmed',now()+interval '25 hours');
    `);
    await db.exec(await readFile(new URL("../supabase/migrations/20261221121000_applink_sms_outbox.sql", import.meta.url), "utf8"));
    assert.equal((await db.query<{ allowed: boolean }>(
      "select has_function_privilege('authenticated','public.applink_claim_appointment_sms()','execute') as allowed"
    )).rows[0].allowed, false);
    assert.equal((await db.query<{ allowed: boolean }>(
      "select has_table_privilege('anon','public.applink_sms_outbox','select') as allowed"
    )).rows[0].allowed, false);
    await db.exec("set role service_role;");
    function queue(kind: string, status: string | null = null) {
      return db.query<{ result: string }>("select public.applink_queue_appointment_sms($1,$2,$3) as result", [appointment,kind,status]);
    }
    assert.equal((await queue("appointment_confirmation")).rows[0].result, "queued");
    assert.equal((await queue("appointment_confirmation")).rows[0].result, "duplicate");
    assert.equal((await queue("appointment_reminder")).rows[0].result, "queued");
    assert.equal((await queue("appointment_status_update","Cancelled")).rows[0].result, "not_eligible");
    const first = (await db.query<{ job_id: string; token: string; kind: string }>(
      "select * from public.applink_claim_appointment_sms()"
    )).rows[0];
    assert.equal(first.kind, "appointment_confirmation");
    const identity = [first.job_id,first.token];
    assert.equal((await db.query("select * from public.applink_claim_appointment_sms()")).rows.length, 0);
    assert.equal((await db.query("select * from public.applink_authorize_appointment_sms($1,$2)", identity)).rows.length, 1);
    await db.exec("reset role; update public.applink_memberships set sms_consent_at=null; set role service_role;");
    assert.equal((await db.query("select * from public.applink_authorize_appointment_sms($1,$2)", identity)).rows.length, 0);
    assert.equal((await queue("appointment_confirmation")).rows[0].result, "not_eligible");
    const finish = "select public.applink_finish_appointment_sms($1,$2,$3,$4,$5,$6) as closed";
    assert.equal((await db.query<{ closed: boolean }>(finish,[...identity,"accepted","S1000",null,null])).rows[0].closed, false);
    assert.equal((await db.query<{ closed: boolean }>(finish,[...identity,"skipped","NOT_ELIGIBLE",null,null])).rows[0].closed, true);
    assert.equal((await db.query<{ closed: boolean }>(finish,[...identity,"accepted","S1000","request","message"])).rows[0].closed, false);
    assert.equal((await db.query<{ state: string }>("select state from public.applink_sms_outbox where id=$1",[first.job_id])).rows[0].state,"skipped");
  } finally {
    await db.close();
  }
});

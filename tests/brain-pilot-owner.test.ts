import { test } from "node:test";
import assert from "node:assert/strict";
import { isOwnerBrainPilotIdentity } from "../src/lib/brain-pilot-identity";

const owner = "owner@example.invalid";
const profile = { id:"test-id", role:"patient", status:"Active" };
const verified = { id:"test-id", email:owner, email_confirmed_at:"2026-01-01T00:00:00Z" };

test("only the exact confirmed Supabase Auth owner on an active patient profile is allowed", () => {
  assert.equal(isOwnerBrainPilotIdentity(profile, verified, owner), true);
  assert.equal(isOwnerBrainPilotIdentity(profile, {...verified,email:" OWNER@EXAMPLE.INVALID "}, owner), true);
});
test("fails closed for another email, a forged profile email, mismatched auth ID, or unconfirmed email", () => {
  assert.equal(isOwnerBrainPilotIdentity({...profile,email:owner} as typeof profile, {...verified,email:"other@example.invalid"},owner),false);
  assert.equal(isOwnerBrainPilotIdentity(profile,{...verified,id:"other-id"},owner),false);
  assert.equal(isOwnerBrainPilotIdentity(profile,{...verified,email_confirmed_at:null},owner),false);
  assert.equal(isOwnerBrainPilotIdentity(profile,{...verified,email:"owner+extra@example.invalid"},owner),false);
});
test("fails closed for non-patient, inactive, missing identities, and missing owner config", () => {
  for(const p of [null,{...profile,role:"admin"},{...profile,role:"doctor"},{...profile,status:"Inactive"}]) {
    assert.equal(isOwnerBrainPilotIdentity(p,verified,owner),false);
  }
  assert.equal(isOwnerBrainPilotIdentity(profile,null,owner),false);
  assert.equal(isOwnerBrainPilotIdentity(profile,verified,undefined),false);
  assert.equal(isOwnerBrainPilotIdentity(profile,verified," "),false);
});

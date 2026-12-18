// Node 24+. Exercise the real server actions with isolated boundary doubles.
import { registerHooks } from "node:module";
import assert from "node:assert/strict";
Object.assign(process.env, {
  APPLINK_APP_ID: "offline",
  APPLINK_PASSWORD: "fixture",
  APPLINK_BILLING_ENABLED: "true",
  APPLINK_BILLING_CYCLE: "monthly",
  APPLINK_TARIFF_BDT: "70",
});
let row,
  calls = [],
  status = "REGISTERED",
  extra = {},
  offline = false;
globalThis.fixtureDB = {
  rpc(name, args) {
    assert.equal(name, "reserve_applink");
    row = {
      user_id: args.p_user,
      subscriber_id: args.p_subscriber,
      tariff: args.p_tariff,
      phase: "requesting",
    };
    return { data: true };
  },
  from(table) {
    assert.equal(table, "applink_memberships");
    let match = !!row,
      patch;
    return {
      select() {
        return this;
      },
      update(fields) {
        patch = fields;
        return this;
      },
      eq(k, v) {
        match &&= row[k] === v;
        return this;
      },
      gt(k, v) {
        match &&= row[k] > v;
        return this;
      },
      maybeSingle() {
        if (match && patch) Object.assign(row, patch);
        return { data: match ? { ...row } : null };
      },
      then(resolve) {
        resolve(this.maybeSingle());
      },
    };
  },
};
const mocks = {
  "server-only": "export {}",
  "@/lib/supabase/admin": "export const adminClient=()=>globalThis.fixtureDB",
  "@/lib/auth": 'export const requireUser=async()=>({id:"patient"})',
  "next/cache": "export const revalidatePath=()=>{}",
};
registerHooks({
  resolve(name, ctx, next) {
    if (name === "@/lib/applink")
      return {
        shortCircuit: true,
        url: new URL("../src/lib/applink.ts", import.meta.url).href,
      };
    if (Object.hasOwn(mocks, name))
      return {
        shortCircuit: true,
        url: "data:text/javascript," + encodeURIComponent(mocks[name]),
      };
    return next(name, ctx);
  },
});
globalThis.fetch = async (url, init) => {
  assert.equal(new URL(url).origin, "https://api.applink.com.bd");
  const path = new URL(url).pathname,
    body = JSON.parse(init.body);
  calls.push(path);
  assert.equal(body.password, "fixture");
  if (offline) throw Error("offline");
  const subscriberId = "tel:8801000000000";
  const ok = { statusCode: "S1000" };
  switch (path) {
    case "/otp/request":
      assert.equal(body.subscriberId, subscriberId);
      return Response.json({ ...ok, referenceNo: "test-ref" });
    case "/otp/verify":
      assert.equal(body.referenceNo, "test-ref");
      assert.equal(body.otp, "123456");
      return Response.json({ ...ok, subscriberId });
    case "/subscription/getSubscriberChargingInfo":
      assert.deepEqual(body.subscriberIds, [subscriberId]);
      return Response.json({
        ...ok,
        destinationResponses: [
          { subscriberId, subscriptionStatus: status, ...extra },
        ],
      });
    case "/subscription/send":
      assert.equal(body.action, "0");
      assert.equal(body.subscriberId, subscriberId);
      status = "UNREGISTERED";
      return Response.json({ ...ok, subscriptionStatus: status });
    default:
      throw Error("Unexpected request");
  }
};
const actions = await import("../src/app/membership/actions.ts");
const api = await import("../src/lib/applink.ts");
const run = (fn, fields) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(fields)) f.set(k, v);
  return fn({}, f);
};
const input = { phone: "01000000000", tariff: api.tariff() };
assert.ok((await run(actions.requestMembership, input)).error);
assert.ok(
  (
    await run(actions.requestMembership, {
      ...input,
      consent: "yes",
      tariff: "old",
    })
  ).error,
);
assert.equal(calls.length, 0);
console.log("PASS   Missing consent and stale price blocked");
assert.ok(
  (await run(actions.requestMembership, { ...input, consent: "yes" })).success,
);
assert.equal(row.phase, "challenged");
assert.equal(await api.canBook("patient"), false);
console.log("PASS   /otp/request   CHALLENGED   Booking locked");
assert.ok((await run(actions.verifyMembership, { otp: "123456" })).success);
assert.equal(row.status, "REGISTERED");
assert.equal(await api.canBook("patient"), true);
assert.ok((await run(actions.verifyMembership, { otp: "123456" })).error);
assert.equal(calls.filter((p) => p === "/otp/verify").length, 1);
console.log("PASS   /otp/verify   Code accepted once");
console.log("PASS   REGISTERED   Booking allowed");
for (const fields of [
  { statusCode: "E1000" },
  { subscriberId: "other" },
  { subscriptionStatus: "PENDING" },
]) {
  extra = fields;
  assert.equal(await api.canBook("patient"), false);
}
extra = { statusCode: "S1000" };
assert.equal(await api.canBook("patient"), true);
offline = true;
assert.equal(await api.canBook("patient"), false);
assert.equal(row.checked_at, null);
offline = false;
console.log("PASS   Error, mismatch, pending and outage blocked");
assert.ok((await run(actions.cancelMembership, { confirm: "yes" })).success);
assert.equal(await api.canBook("patient"), false);
assert.equal(row.status, "UNREGISTERED");
console.log("PASS   UNREGISTERED   Booking locked");

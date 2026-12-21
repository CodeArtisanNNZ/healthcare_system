import assert from "node:assert/strict";
import { test } from "node:test";
import {
  appointmentSmsKinds, appointmentSmsPayload, attemptAppointmentSms, parseAppointmentSmsOutcome,
  type AppointmentSmsWorker, type SmsJob,
} from "../src/lib/applink/sms-protocol";

const phone = "tel:8801700000000";
const masked = "tel:synthetic-masked-id";
const reply = {
  statusCode: "S1000", requestId: "provider-request",
  destinationResponses: [{ address: "tel:+8801700000000", messageId: "provider-msg", statusCode: "S1000" }],
};
const job: SmsJob = { job_id: "local-job", user_id: "local-user", token: "local-token", kind: "appointment_status_update" };

test("SMS templates use no health or appointment details and address one verified recipient", () => {
  for (const kind of appointmentSmsKinds) {
    const wire = appointmentSmsPayload(kind, { phone, provider_subscriber_id: phone });
    assert.deepEqual(wire?.payload.destinationAddresses, ["tel:+8801700000000"]);
    assert.equal(wire?.payload.deliveryStatusRequest, "0");
    assert.equal(wire?.payload.encoding, "0");
    assert.match(wire?.payload.message ?? "", /^.{1,160}$/);
    assert.doesNotMatch(wire?.payload.message ?? "", /patient|diagnosis|doctor|appointment|clinic|[0-9]/i);
  }
  assert.equal(appointmentSmsPayload(job.kind, { phone, provider_subscriber_id: masked })?.payload.destinationAddresses[0], masked);
  assert.equal(appointmentSmsPayload(job.kind, { phone, provider_subscriber_id: "tel:all" }), null);
  assert.equal(appointmentSmsPayload(job.kind, { phone, provider_subscriber_id: "tel:8801700000001" }), null);
});

test("positive send requires exact recipient, body code and both IDs; accepted is not delivered", () => {
  assert.deepEqual(parseAppointmentSmsOutcome(reply, phone), {
    state: "accepted", code: "S1000", requestId: "provider-request", messageId: "provider-msg",
  });
  assert.equal(parseAppointmentSmsOutcome(reply, masked).state, "unknown");
  assert.equal(parseAppointmentSmsOutcome({ ...reply, requestId: undefined }, phone).state, "unknown");
  assert.equal(parseAppointmentSmsOutcome({ ...reply, destinationResponses: [...reply.destinationResponses, {}] }, phone).state, "unknown");
  assert.equal(parseAppointmentSmsOutcome({ statusCode: "E1343" }, phone).state, "rejected");
  assert.equal(parseAppointmentSmsOutcome({ statusCode: "E1308" }, phone).state, "rejected");
  assert.equal(parseAppointmentSmsOutcome({ statusCode: "E1603" }, phone).state, "unknown");
  assert.equal(parseAppointmentSmsOutcome({ statusCode: "P1003" }, phone).state, "unknown");
  assert.equal(parseAppointmentSmsOutcome({ ...reply, statusCode: "E1341" }, phone).state, "unknown");
});

test("worker declines stale membership, withdrawn consent, or disallowed test numbers and never retries ambiguity", async () => {
  let attempts = 0;
  const worker: AppointmentSmsWorker = {
    refresh: async () => true,
    authorize: async () => ({ phone, provider_subscriber_id: phone }),
    allowed: () => true,
    send: async () => { attempts++; throw new Error("private transport details"); },
  };
  for (const invalid of [
    { refresh: async () => false },
    { authorize: async () => null },
    { allowed: () => false },
  ]) assert.equal((await attemptAppointmentSms(job, { ...worker, ...invalid })).state, "skipped");
  assert.equal(attempts, 0);
  assert.deepEqual(await attemptAppointmentSms(job, worker), { state: "unknown", code: "TRANSPORT_UNCERTAIN" });
  assert.equal(attempts, 1);
});

import assert from "node:assert/strict";
import test from "node:test";
import { requestSchema } from "../src/features/assistant/contracts";
import { hasEmergencySignals } from "../src/features/assistant/emergency-signals";

test("assistant contract preserves existing defaults", () => {
  const input = requestSchema.parse({ message: "Fever" });
  assert.equal(input.category, "doctor");
  assert.equal(input.location, "");
  assert.deepEqual(input.history, []);
});

test("assistant contract rejects invalid requests", () => {
  assert.equal(requestSchema.safeParse({ message: "" }).success, false);
  assert.equal(requestSchema.safeParse({ message: "Fever", unknown: true }).success, false);
  assert.equal(requestSchema.safeParse({ message: "Fever", conversationId: "not-a-uuid" }).success, false);
});

test("emergency recognition remains independent of the HTTP adapter", () => {
  assert.equal(hasEmergencySignals("I can't breathe"), true);
  assert.equal(hasEmergencySignals("শ্বাস নিতে পারছি না"), true);
  assert.equal(hasEmergencySignals("hotat tibro matha betha"), true);
  assert.equal(hasEmergencySignals("mild headache"), false);
});

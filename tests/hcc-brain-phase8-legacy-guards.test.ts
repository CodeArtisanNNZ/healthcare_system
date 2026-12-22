import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { isAppointmentDateAllowed, minimumAppointmentDate } from "../src/lib/appointment-date";

test("appointment minimum tracks Bangladesh date across UTC midnight and month/year rollover", () => {
  assert.equal(minimumAppointmentDate(new Date("2026-12-31T17:59:00Z")), "2027-01-01");
  assert.equal(minimumAppointmentDate(new Date("2026-12-31T18:00:00Z")), "2027-01-02");
  assert.equal(minimumAppointmentDate(new Date("2028-02-28T18:00:00Z")), "2028-03-01");
});
test("invalid and past appointment dates rejected; future remains valid", () => {
  const now = new Date("2026-12-22T18:05:00Z");
  for (const date of ["2026-12-20","2026-12-23","2026-02-30","not-a-date"]) assert.equal(isAppointmentDateAllowed(date, now), false);
  for (const date of ["2026-12-24","2027-01-01"]) assert.equal(isAppointmentDateAllowed(date, now), true);
});
test("legacy entry points retain early authorization/date guard before service action", async () => {
  const medicine = await readFile(new URL("../src/app/api/medicines/search/route.ts", import.meta.url), "utf8");
  assert.ok(medicine.includes("await currentUser()") && medicine.indexOf('user.status !== "Active"') < medicine.indexOf("await searchMedicineList("));
  const actions = await readFile(new URL("../src/app/actions.ts", import.meta.url), "utf8");
  const start = actions.indexOf("export async function requestAppointment(");
  const end = actions.indexOf("export async function reviewAppointment(", start);
  const request = actions.slice(start, end);
  assert.ok(request.indexOf("isAppointmentDateAllowed(input.preferred_date)") < request.indexOf("await supabase()"));
  assert.ok(request.indexOf("isAppointmentDateAllowed(input.preferred_date)") < request.indexOf('.from("appointment_requests").insert('));
});

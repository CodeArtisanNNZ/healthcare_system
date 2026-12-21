import { NextResponse } from "next/server";
import { appointmentSmsEnabled, dispatchNextAppointmentSms } from "@/lib/applink/sms-outbox";
import { canDrainSms } from "@/lib/applink/worker-auth";

export const runtime = "nodejs";
const reply = (status: number, result: string) =>
  NextResponse.json({ result }, { status, headers: { "Cache-Control": "no-store" } });

export async function POST(request: Request) {
  const enabled = process.env.APPLINK_SMS_WORKER_ENABLED === "true" && appointmentSmsEnabled();
  if (!enabled) return reply(404, "unavailable");
  if (!canDrainSms(request, process.env.APPLINK_SMS_WORKER_TOKEN, enabled))
    return reply(401, "unauthorized");
  // One claimed job per invocation. The outbox enforces dedup, the current
  // booking status, eligibility, recent provider check, consent and daily caps.
  const result = await dispatchNextAppointmentSms();
  return reply(result === "unavailable" ? 503 : 200, result);
}

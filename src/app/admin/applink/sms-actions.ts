"use server";

import { requireUser } from "@/lib/auth";
import { dispatchNextAppointmentSms } from "@/lib/applink/sms-outbox";

/**
 * Server action for an explicitly requested one-item SMS dispatch. No scheduled
 * runner and no UI button is installed by this file. Never bind to public views.
 */
export async function dispatchAppointmentSms() {
  await requireUser("admin");
  return dispatchNextAppointmentSms();
}

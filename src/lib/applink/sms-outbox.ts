import "server-only";
import { adminClient } from "@/lib/supabase/admin";
import { allowedNumber, billingConfig } from "./config";
import {
  appointmentSmsKinds, attemptAppointmentSms, type AppointmentSmsKind,
  type AppointmentSmsStatus, type SmsJob,
} from "./sms-protocol";
import { isCheckedActive, refreshMembership } from "./service";
import { provider } from "./provider";

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const updateStatuses = ["Requested", "Reviewing", "Declined", "Cancelled", "Completed"];
export type SmsQueueResult = "queued" | "duplicate" | "not_eligible" | "disabled" | "unavailable";

export function appointmentSmsEnabled() {
  return process.env.APPLINK_SMS_ENABLED === "true"
    && process.env.APPLINK_SMS_APPROVED === "true"
    && !!billingConfig();
}

/** Only call after an authenticated server action persists the appointment change. */
export async function queueAppointmentSms(input: {
  appointmentId: string;
  kind: AppointmentSmsKind;
  targetStatus?: AppointmentSmsStatus;
}): Promise<SmsQueueResult> {
  if (!appointmentSmsEnabled()) return "disabled";
  if (!uuid.test(input.appointmentId) || !appointmentSmsKinds.includes(input.kind)
    || (input.kind === "appointment_status_update" && !updateStatuses.includes(input.targetStatus ?? "")))
    return "not_eligible";
  try {
    const { data, error } = await adminClient().rpc("applink_queue_appointment_sms", {
      p_appointment: input.appointmentId,
      p_kind: input.kind,
      p_status: input.targetStatus ?? null,
    });
    if (error || (data !== "queued" && data !== "duplicate" && data !== "not_eligible")) return "unavailable";
    return data;
  } catch {
    // Notifications are secondary to the booking. Never expose Supabase errors or PHI.
    return "unavailable";
  }
}

export type SmsDispatchResult = "disabled" | "idle" | "accepted" | "rejected" | "unknown" | "skipped" | "unavailable";

/** Trusted server workers/admin actions only. At most one provider attempt per job. */
export async function dispatchNextAppointmentSms(): Promise<SmsDispatchResult> {
  if (!appointmentSmsEnabled()) return "disabled";
  try {
    const db = adminClient();
    const { data, error } = await db.rpc("applink_claim_appointment_sms");
    if (error || !Array.isArray(data)) return "unavailable";
    if (!data.length) return "idle";
    const job = data[0] as SmsJob;
    if (data.length !== 1 || !uuid.test(job.job_id) || !uuid.test(job.token) || !uuid.test(job.user_id)
      || !appointmentSmsKinds.includes(job.kind)) return "unavailable";
    const outcome = await attemptAppointmentSms(job, {
      async refresh(userId) {
        const member = await refreshMembership(userId, true);
        return !!member && isCheckedActive(member);
      },
      async authorize(job) {
        const { data, error } = await db.rpc("applink_authorize_appointment_sms", {
          p_job: job.job_id, p_token: job.token,
        });
        if (error || !Array.isArray(data) || data.length !== 1) return null;
        const binding = data[0];
        return typeof binding.phone === "string" && typeof binding.provider_subscriber_id === "string" ? binding : null;
      },
      allowed: (phone) => appointmentSmsEnabled() && allowedNumber(phone),
      send: (payload) => provider("/sms/send", payload),
    });
    const result = await db.rpc("applink_finish_appointment_sms", {
      p_job: job.job_id, p_token: job.token, p_state: outcome.state, p_provider_code: outcome.code,
      p_request_id: outcome.requestId ?? null, p_message_id: outcome.messageId ?? null,
    });
    // A failed write after sending is ambiguous. The claim is never requeued.
    return result.error || result.data !== true
      ? (outcome.state === "skipped" ? "unavailable" : "unknown") : outcome.state;
  } catch {
    return "unavailable";
  }
}

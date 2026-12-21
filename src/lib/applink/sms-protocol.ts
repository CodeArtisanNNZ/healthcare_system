import { code, normalizePhone, providerId, record, smsAcceptance } from "./protocol";

const accountUpdate = "There is an update in your account. Sign in to review it.";
const accountReminder = "This is a reminder to check your account. Sign in to review it.";
export const appointmentSmsKinds = [
  "appointment_confirmation", "appointment_status_update", "appointment_reminder",
] as const;
export type AppointmentSmsKind = (typeof appointmentSmsKinds)[number];
export type AppointmentSmsStatus = "Requested" | "Reviewing" | "Declined" | "Cancelled" | "Completed";
export type SmsJob = { job_id: string; user_id: string; token: string; kind: AppointmentSmsKind };
type Recipient = { phone: string; provider_subscriber_id: string };
type SendPayload = {
  destinationAddresses: [string];
  message: string;
  encoding: "0";
  deliveryStatusRequest: "0";
};
export type SmsOutcome =
  | { state: "accepted"; code: "S1000"; requestId: string; messageId: string }
  | { state: "unknown" | "rejected" | "skipped"; code: string; requestId?: never; messageId?: never };

export function appointmentSmsPayload(kind: AppointmentSmsKind, binding: Recipient): {
  payload: SendPayload; expectedRecipient: string;
} | null {
  if (!appointmentSmsKinds.includes(kind) || normalizePhone(binding.phone) !== binding.phone) return null;
  const expectedRecipient = providerId(binding.provider_subscriber_id);
  if (!expectedRecipient || expectedRecipient !== binding.provider_subscriber_id) return null;
  const plain = normalizePhone(expectedRecipient);
  if (plain && plain !== binding.phone) return null;
  // AppLink documents tel:+E.164 for SMS, tel:E.164 for OTP/subscription.
  // An opaque verified provider identifier stays byte-for-byte unchanged.
  return {
    expectedRecipient,
    payload: {
      destinationAddresses: [plain ? "tel:+" + plain.slice(4) : expectedRecipient],
      message: kind === "appointment_reminder" ? accountReminder : accountUpdate,
      encoding: "0",
      deliveryStatusRequest: "0",
    },
  };
}

const definiteRejections = new Set([
  "E1303", "E1308", "E1309", "E1311", "E1312", "E1313", "E1315", "E1317", "E1318",
  "E1319", "E1325", "E1331", "E1334", "E1335", "E1341", "E1342", "E1343",
]);

export function parseAppointmentSmsOutcome(value: unknown, expected: string): SmsOutcome {
  // Neither a 2xx status nor an outer S1000 constitutes success/delivery.
  const body = record(value);
  const entries = Array.isArray(body?.destinationResponses) ? body.destinationResponses : [];
  const accepted = entries.length === 1 ? smsAcceptance(body, expected) : null;
  if (accepted) return { state: "accepted", code: "S1000", ...accepted };
  const outerCode = code(body?.statusCode);
  // An inconsistent response which claims any accepted destination is ambiguous.
  if (entries.some(e => record(e)?.statusCode === "S1000")) return { state: "unknown", code: "BAD_RESPONSE" };
  const rejection = outerCode === "S1000" && entries.length === 1 && providerId(record(entries[0])?.address) === expected
    ? code(record(entries[0])?.statusCode) : outerCode;
  if (definiteRejections.has(rejection)) return { state: "rejected", code: rejection };
  return { state: "unknown", code: rejection === "S1000" ? "BAD_RESPONSE" : rejection };
}

export type AppointmentSmsWorker = {
  refresh: (userId: string) => Promise<boolean>;
  authorize: (job: SmsJob) => Promise<Recipient | null>;
  allowed: (phone: string) => boolean;
  send: (payload: SendPayload) => Promise<unknown>;
};

export async function attemptAppointmentSms(job: SmsJob, worker: AppointmentSmsWorker): Promise<SmsOutcome> {
  let sending = false;
  try {
    if (!(await worker.refresh(job.user_id))) return { state: "skipped", code: "NOT_ELIGIBLE" };
    const binding = await worker.authorize(job);
    const request = binding && worker.allowed(binding.phone) ? appointmentSmsPayload(job.kind, binding) : null;
    if (!request) return { state: "skipped", code: "NOT_ELIGIBLE" };
    sending = true;
    return parseAppointmentSmsOutcome(await worker.send(request.payload), request.expectedRecipient);
  } catch {
    // AppLink has no documented SMS idempotency key: never retry after I/O starts.
    return sending ? { state: "unknown", code: "TRANSPORT_UNCERTAIN" } : { state: "skipped", code: "PRECHECK_FAILED" };
  }
}

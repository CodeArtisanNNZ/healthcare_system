/** Pure, offline-testable AppLink wire contract. No credentials or provider I/O. */
export const approvedAppName = "HCC_BD";
export const providerOrigin = "https://api.applink.com.bd";
export const providerStatuses = [
  "INITIAL", "REG_PENDING", "TRIAL", "REGISTERED", "UNREGISTERED", "TEMPORARY_BLOCKED",
] as const;
export type ProviderStatus = (typeof providerStatuses)[number];
export type Status = ProviderStatus | "UNKNOWN";
export const phases = [
  "requesting", "challenged", "verifying", "linked", "uncertain", "cancelling", "cancelled", "failed", "expired",
] as const;
export type Phase = (typeof phases)[number];
export const smsStatuses = [
  "DELIVERED", "EXPIRED", "DELETED", "UNDELIVERABLE", "ACCEPTED", "UNKNOWN", "REJECTED",
] as const;
export type SmsStatus = (typeof smsStatuses)[number];
export const terminalSms = new Set<SmsStatus>(["DELIVERED", "EXPIRED", "DELETED", "UNDELIVERABLE", "REJECTED"]);

export const record = (value: unknown): Record<string, unknown> | null =>
  !!value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : null;

export function normalizePhone(value: string): string | null {
  const input = value.trim().replace(/[\s-]+/g, "").replace(/^tel:/, "").replace(/^\+/, "");
  const local = input.replace(/^880/, "0");
  return /^01[3-9]\d{8}$/.test(local) ? "tel:88" + local : null;
}

export function providerId(value: unknown): string | null {
  if (typeof value !== "string" || value.length > 160) return null;
  if (/^tel:\+?\d+$/.test(value)) return normalizePhone(value);
  return /^tel:[A-Za-z0-9_./+=%-]{3,150}$/.test(value) &&
    !/^tel:(all|any)$/i.test(value) ? value : null;
}

export function verifiedProviderId(value: unknown, requestedNumber: string): string | null {
  const parsed = providerId(value);
  if (!parsed) return null;
  if (normalizePhone(parsed)) return normalizePhone(parsed) === requestedNumber ? parsed : null;
  // On masked applications OTP verify is the only authenticated binding of
  // a challenge to an opaque subscriber ID; never accept one from the browser.
  return parsed;
}

export function status(value: unknown): Status {
  return providerStatuses.includes(value as ProviderStatus) ? value as ProviderStatus : "UNKNOWN";
}

export function code(value: unknown): string {
  return typeof value === "string" && /^[SEP][0-9]{4}$/.test(value) ? value : "BAD_RESPONSE";
}

export function chargingStatus(value: unknown, expectedId: string): Status {
  const body = record(value);
  if (body?.statusCode !== "S1000" || !Array.isArray(body.destinationResponses)) return "UNKNOWN";
  const matches = body.destinationResponses.map(record).filter(row => providerId(row?.subscriberId) === expectedId);
  if (matches.length !== 1) return "UNKNOWN";
  const row = matches[0];
  if (!row || (row.statusCode !== undefined && row.statusCode !== "S1000")) return "UNKNOWN";
  return status(row.subscriptionStatus);
}

export const validReference = (value: unknown): value is string =>
  typeof value === "string" && /^[A-Za-z0-9._:-]{1,120}$/.test(value);
export const validOtp = (value: string) => /^\d{4,8}$/.test(value);
export const provenActive = (phase: Phase, current: Status) => phase === "linked" && current === "REGISTERED";
export const confirmedCancellation = (response: unknown) => {
  const row = record(response);
  return row?.statusCode === "S1000" && row.subscriptionStatus === "UNREGISTERED";
};

export function smsAcceptance(value: unknown, recipient: string) {
  const body = record(value);
  if (body?.statusCode !== "S1000" || !validReference(body.requestId) || !Array.isArray(body.destinationResponses))
    return null;
  const entries = body.destinationResponses.map(record).filter(row => providerId(row?.address) === recipient);
  if (entries.length !== 1) return null;
  const row = entries[0];
  return row?.statusCode === "S1000" && validReference(row.messageId)
    ? { requestId: body.requestId, messageId: row.messageId }
    : null;
}

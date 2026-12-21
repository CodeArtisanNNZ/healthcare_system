import "server-only";
import { approvedAppName, normalizePhone } from "./protocol";

export function billingConfig() {
  const { APPLINK_APP_ID: appId, APPLINK_PASSWORD: password } = process.env;
  const expectedId = process.env.APPLINK_EXPECTED_APP_ID;
  const amount = process.env.APPLINK_TARIFF_BDT;
  const cycle = process.env.APPLINK_BILLING_CYCLE;
  const mode = process.env.APPLINK_MODE;
  if (
    process.env.APPLINK_BILLING_ENABLED !== "true" ||
    process.env.APPLINK_APP_NAME !== approvedAppName ||
    appId !== "APP_019329" || appId !== expectedId ||
    typeof password !== "string" || password.length < 12 ||
    !amount || !/^1(?:\.0{1,2})?$/.test(amount) || cycle !== "daily" ||
    (mode !== "staging" && mode !== "production") ||
    (mode === "production" && process.env.VERCEL_ENV && process.env.VERCEL_ENV !== "production")
  ) return null;

  const staged = (process.env.APPLINK_STAGING_NUMBERS || "").split(",").map(normalizePhone).filter(Boolean);
  if (mode === "staging" && !staged.length) return null;
  return { appId, password, mode, staged, tariff: { amount, cycle, label: `BDT ${amount} / ${cycle}` } };
}

export function allowedNumber(phone: string) {
  const config = billingConfig();
  return !!config && (config.mode === "production" || config.staged.includes(phone));
}

// Enrollment is independently gated; a later OTP permission change must not block cancellation or status checks.
export function otpEnrollmentApproved() {
  return process.env.APPLINK_OTP_APPROVED === "true";
}

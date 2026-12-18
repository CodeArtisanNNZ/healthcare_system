import "server-only";
import { adminClient } from "@/lib/supabase/admin";
import { timingSafeEqual } from "node:crypto";

export function tariff() {
  const price = process.env.APPLINK_TARIFF_BDT;
  const cycle = process.env.APPLINK_BILLING_CYCLE;
  if (
    !price ||
    !/^\d+(\.\d{1,2})?$/.test(price) ||
    Number(price) <= 0 ||
    !cycle ||
    !["daily", "weekly", "monthly", "yearly"].includes(cycle)
  )
    return null;
  return `BDT ${price} / ${cycle}`;
}
export function billingReady() {
  return (
    process.env.APPLINK_BILLING_ENABLED === "true" &&
    !!process.env.APPLINK_APP_ID &&
    !!process.env.APPLINK_PASSWORD &&
    !!tariff()
  );
}
export function subscriberId(input: string) {
  const n = input
    .trim()
    .replace(/[\s+-]/g, "")
    .replace(/^880/, "0");
  if (!/^01\d{9}$/.test(n))
    throw new Error("Enter a valid Bangladeshi mobile number.");
  return "tel:88" + n;
}
export async function provider(
  path:
    | "/otp/request"
    | "/otp/verify"
    | "/subscription/send"
    | "/subscription/getSubscriberChargingInfo",
  body: Record<string, unknown>,
) {
  if (!billingReady()) throw new Error("Membership billing is not configured.");
  const response = await fetch("https://api.applink.com.bd" + path, {
    method: "POST",
    headers: { "Content-Type": "application/json;charset=utf-8" },
    body: JSON.stringify({
      ...body,
      applicationId: process.env.APPLINK_APP_ID,
      password: process.env.APPLINK_PASSWORD,
    }),
    cache: "no-store",
    signal: AbortSignal.timeout(12000),
    redirect: "error",
  });
  if (!response.ok) throw new Error("AppLink is temporarily unavailable.");
  return await response.json();
}
export async function membership(userId: string) {
  const { data, error } = await adminClient()
    .from("applink_memberships")
    .select(
      "subscriber_id,phase,reference_no,challenge_until,tariff,verified_at,status,checked_at",
    )
    .eq("user_id", userId)
    .maybeSingle();
  if (error) throw new Error("Membership is temporarily unavailable.");
  return data;
}
export async function refreshMembership(userId: string): Promise<boolean> {
  if (!billingReady()) return false;
  const m = await membership(userId);
  if (!m || m.phase !== "linked" || !m.verified_at) return false;
  const db = adminClient();
  // Only a direct authenticated provider query can grant access. Never trust the browser or a callback status alone.
  const started = new Date().toISOString();
  const { error: clearError } = await db
    .from("applink_memberships")
    .update({ checked_at: null, status: "UNKNOWN" })
    .eq("user_id", userId)
    .eq("phase", "linked");
  if (clearError) return false;
  const result = await provider("/subscription/getSubscriberChargingInfo", {
    subscriberIds: [m.subscriber_id],
  });
  const entry = Array.isArray(result.destinationResponses)
    ? result.destinationResponses.find(
        (x: Record<string, unknown>) => x?.subscriberId === m.subscriber_id,
      )
    : null;
  if (
    result.statusCode !== "S1000" ||
    !entry ||
    (entry.statusCode !== undefined && entry.statusCode !== "S1000")
  )
    return false;
  const status = String(entry.subscriptionStatus || "UNKNOWN");
  const { data, error } = await db
    .from("applink_memberships")
    .update({ status, checked_at: started })
    .eq("user_id", userId)
    .eq("subscriber_id", m.subscriber_id)
    .eq("phase", "linked")
    .select("status")
    .maybeSingle();
  return !error && data?.status === "REGISTERED";
}
export async function canBook(userId: string) {
  try {
    return await refreshMembership(userId);
  } catch {
    return false;
  }
}
export function callbackAuthorized(body: Record<string, unknown>) {
  const expected = process.env.APPLINK_PASSWORD;
  if (
    !billingReady() ||
    !expected ||
    body.applicationId !== process.env.APPLINK_APP_ID ||
    typeof body.password !== "string"
  )
    return false;
  const a = Buffer.from(expected),
    b = Buffer.from(body.password);
  return a.length === b.length && timingSafeEqual(a, b);
}

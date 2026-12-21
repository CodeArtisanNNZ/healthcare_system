import "server-only";
import { adminClient } from "@/lib/supabase/admin";
import { allowedNumber, billingConfig } from "./config";
import { chargingStatus, code, provenActive, type Phase, type Status } from "./protocol";
import { provider } from "./provider";

export type Membership = {
  user_id: string;
  phone: string;
  provider_subscriber_id: string | null;
  phase: Phase;
  status: Status;
  otp_reference: string | null;
  otp_expires_at: string | null;
  otp_attempts: number;
  consent_at: string;
  tariff: string;
  verified_at: string | null;
  activated_at: string | null;
  expires_at: string | null;
  status_checked_at: string | null;
  last_sync_at: string | null;
  version: number;
  sms_consent_at: string | null;
};

export async function getMembership(userId: string): Promise<Membership | null> {
  const { data, error } = await adminClient().from("applink_memberships").select("*").eq("user_id", userId).maybeSingle();
  if (error) throw new Error("Membership storage unavailable");
  return data as Membership | null;
}

export async function event(userId: string | null, kind: string, outcome: string, providerCode: string | null = null) {
  const { error } = await adminClient().from("applink_events").insert({
    user_id: userId, kind, outcome, provider_code: providerCode,
  });
  if (error) throw new Error("Membership audit storage unavailable");
}

export async function transition(m: Membership, values: Partial<Membership>) {
  const { data, error } = await adminClient()
    .from("applink_memberships")
    .update({ ...values, version: m.version + 1 })
    .eq("user_id", m.user_id)
    .eq("version", m.version)
    .eq("phase", m.phase)
    .select("*").maybeSingle();
  if (error) throw new Error("Membership change unavailable");
  return data as Membership | null;
}

export const isCheckedActive = (m: Membership) =>
  provenActive(m.phase, m.status) && !!m.verified_at && !!m.status_checked_at &&
  Date.now() - Date.parse(m.status_checked_at) < 30_000 &&
  (!m.expires_at || Date.parse(m.expires_at) > Date.now());

export async function refreshMembership(userId: string, force = false): Promise<Membership | null> {
  const m = await getMembership(userId);
  if (!m?.verified_at || !m.provider_subscriber_id || !billingConfig() || !allowedNumber(m.phone) ||
      (m.phase !== "linked" && m.phase !== "cancelling")) return null;
  if (!force && isCheckedActive(m)) return m;

  // Only a successful authenticated status read grants access. Claim a
  // version before I/O so a racing cancellation/callback cannot resurrect it.
  const probe = await transition(m, { status: "UNKNOWN", status_checked_at: null });
  if (!probe) return null;
  try {
    const body = await provider("/subscription/getSubscriberChargingInfo", { subscriberIds: [m.provider_subscriber_id] });
    const current = chargingStatus(body, m.provider_subscriber_id);
    const now = new Date().toISOString();
    const result = await transition(probe, {
      status: current,
      status_checked_at: now,
      ...(current !== "UNKNOWN" ? { last_sync_at: now } : {}),
      ...(current === "UNREGISTERED" ? { phase: "cancelled", expires_at: now } : {}),
      ...(probe.phase === "linked" && current === "REGISTERED" && !probe.activated_at ? { activated_at: now } : {}),
    });
    if (current === "UNKNOWN") await event(userId, "status_check", "unconfirmed", code(body.statusCode));
    return result;
  } catch {
    await event(userId, "status_check", "transport_error").catch(() => {});
    return null;
  }
}

export async function checkMembership(userId: string): Promise<boolean> {
  if (!billingConfig()) return false;
  try {
    const m = await refreshMembership(userId);
    return !!m && isCheckedActive(m);
  } catch {
    return false;
  }
}

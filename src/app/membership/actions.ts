"use server";

import { revalidatePath } from "next/cache";
import { requireUser } from "@/lib/auth";
import { adminClient } from "@/lib/supabase/admin";
import type { ActionState } from "@/lib/form-state";
import { allowedNumber, billingConfig, otpEnrollmentApproved } from "@/lib/applink/config";
import {
  code, confirmedCancellation, normalizePhone, status, validOtp, validReference,
  verifiedProviderId,
} from "@/lib/applink/protocol";
import { provider } from "@/lib/applink/provider";
import { event, getMembership, isCheckedActive, refreshMembership, transition } from "@/lib/applink/service";

const consented = (form: FormData, tariff: string) => form.get("consent") === "yes" && form.get("tariff") === tariff;
const updated = () => revalidatePath("/membership");
const disabled = { error: "AppLink billing is not enabled. No charge was attempted." };
const unavailable = { error: "AppLink could not confirm this request. Check your status before retrying or contact support." };

export async function requestMembership(_: ActionState, form: FormData): Promise<ActionState> {
  const user = await requireUser("patient");
  const config = billingConfig();
  if (!config) return disabled;
  if (!otpEnrollmentApproved()) return { error: "AppLink OTP subscription is not yet enabled. No charge was attempted." };
  if (!consented(form, config.tariff.label)) return { error: "Review and accept the current recurring subscription rate." };
  const input = form.get("phone");
  const phone = typeof input === "string" && input.length <= 30 ? normalizePhone(input) : null;
  if (!phone || !allowedNumber(phone)) return { error: "This Bangladeshi number cannot be used for the current AppLink mode." };
  try {
    const { data: reserved, error } = await adminClient().rpc("applink_reserve_otp", {
      p_user: user.id, p_phone: phone, p_tariff: config.tariff.label, p_sms: form.get("smsConsent") === "bdt2-per-sms",
    });
    if (error || !reserved) return { error: "An existing request, membership or number restriction prevents a new code. Check status before trying again." };
    const m = await getMembership(user.id);
    if (!m || m.phone !== phone || m.phase !== "requesting") return unavailable;

    // A lost response can still mean AppLink handled the request. No implicit retry.
    let body;
    try { body = await provider("/otp/request", { subscriberId: phone }); }
    catch {
      await event(user.id, "otp_request", "transport_error").catch(() => {});
      updated();
      return { error: "Code delivery could not be confirmed. Do not request another code until the five-minute window ends." };
    }
    const providerCode = code(body.statusCode);
    if (providerCode !== "S1000" || !validReference(body.referenceNo)) {
      const rejected = providerCode.startsWith("E") && providerCode !== "E1603" && providerCode !== "E1601";
      if (rejected) await transition(m, { phase: "failed", otp_reference: null });
      await event(user.id, "otp_request", rejected ? "rejected" : "unconfirmed", providerCode);
      updated();
      return { error: rejected ? "AppLink did not accept the code request." : "Code delivery was not confirmed; wait for the current window to expire." };
    }
    // AppLink's five minutes starts at issue; use the more conservative
    // existing reservation time, not a fresh five minutes after transport.
    if (!(await transition(m, { phase: "challenged", otp_reference: body.referenceNo }))) return unavailable;
    await event(user.id, "otp_request", "accepted", providerCode);
    updated();
    return { success: "AppLink accepted the code request. If it arrives, enter the code before it expires. Entering it with consent authorizes recurring billing." };
  } catch {
    return unavailable;
  }
}

export async function verifyMembership(_: ActionState, form: FormData): Promise<ActionState> {
  const user = await requireUser("patient");
  const config = billingConfig();
  if (!config) return disabled;
  if (!otpEnrollmentApproved()) return { error: "AppLink OTP subscription is not yet enabled. No charge was attempted." };
  if (!consented(form, config.tariff.label)) return { error: "Confirm that you accept the current recurring charge before entering the code." };
  const input = form.get("otp");
  const otp = typeof input === "string" ? input.trim() : "";
  if (!validOtp(otp)) return { error: "Enter the code sent by AppLink." };
  let claim = null;
  try {
    const m = await getMembership(user.id);
    if (!m || m.phase !== "challenged" || !m.otp_reference || !m.otp_expires_at ||
        Date.parse(m.otp_expires_at) <= Date.now() || m.otp_attempts >= 3 ||
        !allowedNumber(m.phone) || m.tariff !== config.tariff.label)
      return { error: "There is no usable current verification code. Check your membership status." };
    claim = await transition(m, { phase: "verifying", otp_attempts: m.otp_attempts + 1, consent_at: new Date().toISOString() });
    if (!claim) return { error: "Verification is already in progress. Check status before repeating payment." };
    await event(user.id, "otp_verify", "consent_recorded");

    // This is the activation operation. Never call subscription/send action=1.
    const body = await provider("/otp/verify", { referenceNo: m.otp_reference, otp });
    const providerCode = code(body.statusCode);
    if (providerCode === "E1850") {
      const exhausted = claim.otp_attempts >= 3 || Date.parse(m.otp_expires_at) <= Date.now();
      await transition(claim, exhausted ? { phase: "expired", otp_reference: null } : { phase: "challenged" });
      await event(user.id, "otp_verify", "invalid_otp", providerCode);
      updated();
      return { error: exhausted ? "This verification challenge has ended." : "The code did not match. Try again with the same valid code." };
    }
    if (providerCode === "E1851" || providerCode === "E1855") {
      await transition(claim, { phase: "expired", otp_reference: null });
      await event(user.id, "otp_verify", "expired", providerCode);
      updated();
      return { error: "The verification code is no longer valid." };
    }
    const subscriber = providerCode === "S1000" ? verifiedProviderId(body.subscriberId, m.phone) : null;
    if (!subscriber || status(body.subscriptionStatus) === "UNKNOWN") {
      await transition(claim, { phase: "uncertain", status: "UNKNOWN", otp_reference: null });
      await event(user.id, "otp_verify", "unconfirmed", providerCode);
      updated();
      return unavailable;
    }
    const saved = await transition(claim, {
      phase: "linked",
      verified_at: new Date().toISOString(),
      provider_subscriber_id: subscriber,
      otp_reference: null, otp_expires_at: null, status_checked_at: null,
      status: "UNKNOWN", activated_at: null, expires_at: null,
    });
    if (!saved) return unavailable;
    await event(user.id, "otp_verify", "verified", providerCode);
    const checked = await refreshMembership(user.id, true);
    updated();
    return checked && isCheckedActive(checked)
      ? { success: "AppLink confirmed your membership is active." }
      : { success: "Your code was verified. An active membership is not yet confirmed; check status before retrying." };
  } catch {
    if (claim) await transition(claim, { phase: "uncertain", status: "UNKNOWN", otp_reference: null }).catch(() => {});
    await event(user.id, "otp_verify", "unconfirmed").catch(() => {});
    updated();
    return unavailable;
  }
}

export async function refreshSubscription(_: ActionState, _form: FormData): Promise<ActionState> {
  const user = await requireUser("patient");
  if (!billingConfig()) return disabled;
  try {
    const membership = await refreshMembership(user.id, true);
    updated();
    if (membership?.phase === "cancelled" && membership.status === "UNREGISTERED")
      return { success: "AppLink confirms there is no active subscription for this membership." };
    if (membership && isCheckedActive(membership)) return { success: "AppLink confirmed your membership is active." };
    if (membership && membership.status !== "UNKNOWN") return { error: "AppLink does not currently confirm active access." };
    return unavailable;
  } catch { return unavailable; }
}

export async function cancelMembership(_: ActionState, form: FormData): Promise<ActionState> {
  const user = await requireUser("patient");
  if (!billingConfig()) return disabled;
  if (form.get("confirm") !== "yes") return { error: "Confirm that you want to stop recurring billing." };
  try {
    const m = await getMembership(user.id);
    if (m?.phase === "cancelled" && m.status === "UNREGISTERED")
      return { success: "AppLink previously confirmed this subscription is cancelled." };
    if (!m?.verified_at || !m.provider_subscriber_id || !allowedNumber(m.phone) || m.phase !== "linked")
      return { error: "No cancellable linked subscription, or cancellation is already pending. Check status or contact support." };
    const claim = await transition(m, { phase: "cancelling", status: "UNKNOWN", status_checked_at: null });
    if (!claim) return unavailable;
    await event(user.id, "cancellation", "requested");
    const body = await provider("/subscription/send", { subscriberId: m.provider_subscriber_id, action: "0" });
    if (!confirmedCancellation(body)) {
      await event(user.id, "cancellation", "unconfirmed", code(body.statusCode));
      updated();
      return { error: "Cancellation is not confirmed. Check status or contact support; we will not resend it automatically." };
    }
    const now = new Date().toISOString();
    if (!await transition(claim, { phase: "cancelled", status: "UNREGISTERED", status_checked_at: now, last_sync_at: now, expires_at: now }))
      return unavailable;
    await event(user.id, "cancellation", "confirmed", "S1000");
    updated();
    return { success: "AppLink confirmed cancellation. Your existing records were not deleted." };
  } catch {
    await event(user.id, "cancellation", "unconfirmed").catch(() => {});
    updated();
    return { error: "Cancellation was not confirmed. Check status or contact support before trying again." };
  }
}

export async function saveSmsConsent(_: ActionState, form: FormData): Promise<ActionState> {
  const user = await requireUser("patient");
  const accepted = form.get("smsConsent");
  if (accepted !== "bdt2-per-sms" && accepted !== "no") return { error: "Select an SMS preference." };
  try {
    const m = await getMembership(user.id);
    if (!m?.verified_at || !m.provider_subscriber_id) return { error: "Verify your number first." };
    if (accepted === "bdt2-per-sms" && m.phase !== "linked") return { error: "Link your membership before enabling SMS." };
    // Don't change lifecycle version: this preference is independent from an
    // in-flight status probe. The SMS worker re-checks immediately before send.
    const { data, error } = await adminClient().from("applink_memberships")
      .update({ sms_consent_at: accepted === "bdt2-per-sms" ? new Date().toISOString() : null })
      .eq("user_id", user.id).eq("provider_subscriber_id", m.provider_subscriber_id)
      .eq("phase", m.phase).select("user_id").maybeSingle();
    if (error || !data) return unavailable;
    await event(user.id, "sms_consent", accepted === "bdt2-per-sms" ? "opted_in" : "opted_out");
    updated();
    return { success: accepted === "bdt2-per-sms" ? "SMS preference saved. Delivery depends on provider activation." : "Your optional SMS preference is off." };
  } catch { return unavailable; }
}

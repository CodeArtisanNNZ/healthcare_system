"use server";
import { requireUser } from "@/lib/auth";
import { adminClient } from "@/lib/supabase/admin";
import {
  billingReady,
  tariff,
  subscriberId,
  provider,
  membership,
  canBook,
} from "@/lib/applink";
import { revalidatePath } from "next/cache";
import type { ActionState } from "@/lib/form-state";

export async function requestMembership(
  _: ActionState,
  form: FormData,
): Promise<ActionState> {
  const user = await requireUser("patient");
  const price = tariff();
  if (!billingReady() || !price)
    return { error: "Subscription activation is not available yet." };
  if (form.get("consent") !== "yes" || form.get("tariff") !== price)
    return {
      error: "Review and accept the current recurring subscription price.",
    };
  try {
    const existing = await membership(user.id);
    if (existing?.phase === "linked") {
      if (await canBook(user.id))
        return { success: "Your membership is already active." };
      const current = await membership(user.id);
      if (current?.status !== "UNREGISTERED")
        return {
          error:
            "Existing subscription status is pending or unavailable. Refresh or contact support rather than activating again.",
        };
    }
    const number = subscriberId(String(form.get("phone") || ""));
    const db = adminClient();
    const { data, error } = await db.rpc("reserve_applink", {
      p_user: user.id,
      p_subscriber: number,
      p_tariff: price,
    });
    if (error || !data)
      return {
        error:
          "Please wait before retrying or contact support if this number is linked to another account.",
      };
    const result = await provider("/otp/request", { subscriberId: number });
    if (result.statusCode !== "S1000" || typeof result.referenceNo !== "string")
      return {
        error: "AppLink could not send the verification code. Try again later.",
      };
    const { error: save } = await db
      .from("applink_memberships")
      .update({
        reference_no: result.referenceNo,
        phase: "challenged",
        challenge_until: new Date(Date.now() + 300000).toISOString(),
      })
      .eq("user_id", user.id)
      .eq("subscriber_id", number)
      .eq("phase", "requesting");
    if (save) return { error: "Could not save the verification request." };
    revalidatePath("/membership");
    return {
      success:
        "Verification code sent. Enter it below to activate recurring billing.",
    };
  } catch {
    return {
      error:
        "Unable to request verification. Check the number and try again later.",
    };
  }
}
export async function verifyMembership(
  _: ActionState,
  form: FormData,
): Promise<ActionState> {
  const user = await requireUser("patient");
  if (!billingReady()) return { error: "Billing is unavailable." };
  const otp = String(form.get("otp") || "").trim();
  if (!/^\d{4,8}$/.test(otp))
    return { error: "Enter the code sent to your mobile." };
  try {
    const db = adminClient(),
      m = await membership(user.id);
    if (
      !m ||
      m.phase !== "challenged" ||
      m.tariff !== tariff() ||
      !m.reference_no
    )
      return { error: "Request a new code first." };
    const { data: claim, error } = await db
      .from("applink_memberships")
      .update({ phase: "verifying" })
      .eq("user_id", user.id)
      .eq("phase", "challenged")
      .eq("reference_no", m.reference_no)
      .gt("challenge_until", new Date().toISOString())
      .select("subscriber_id")
      .maybeSingle();
    if (error || !claim)
      return { error: "Code expired or already used. Request a new code." };
    const result = await provider("/otp/verify", {
      referenceNo: m.reference_no,
      otp,
    });
    if (
      result.statusCode !== "S1000" ||
      result.subscriberId !== m.subscriber_id
    ) {
      return {
        error:
          "Verification failed. Request a new code after the current challenge expires.",
      };
    }
    // OTP verification activates the provider subscription. Do not send a second activation request.
    const { data: saved, error: save } = await db
      .from("applink_memberships")
      .update({
        phase: "linked",
        verified_at: new Date().toISOString(),
        reference_no: null,
        status: "UNKNOWN",
        checked_at: null,
      })
      .eq("user_id", user.id)
      .eq("phase", "verifying")
      .eq("reference_no", m.reference_no)
      .select("user_id")
      .maybeSingle();
    if (save || !saved)
      return {
        error:
          "Verification was received but linking failed. Contact support before retrying.",
      };
    const active = await canBook(user.id);
    revalidatePath("/membership");
    return {
      success: active
        ? "Your membership is active."
        : "Number verified. Charging confirmation is pending; refresh your status.",
    };
  } catch {
    return {
      error:
        "Verification could not be confirmed. Check status or contact support before repeating payment.",
    };
  }
}
export async function refreshSubscription(
  _: ActionState,
  _form: FormData,
): Promise<ActionState> {
  const user = await requireUser("patient");
  const active = await canBook(user.id);
  revalidatePath("/membership");
  return {
    success: active
      ? "Membership confirmed active."
      : "No active membership could be confirmed.",
  };
}
export async function cancelMembership(
  _: ActionState,
  form: FormData,
): Promise<ActionState> {
  const user = await requireUser("patient");
  if (form.get("confirm") !== "yes") return { error: "Confirm cancellation." };
  try {
    const m = await membership(user.id);
    if (!m?.verified_at || m.phase !== "linked")
      return { error: "No linked subscription." };
    const result = await provider("/subscription/send", {
      subscriberId: m.subscriber_id,
      action: "0",
    });
    if (
      result.statusCode !== "S1000" ||
      result.subscriptionStatus !== "UNREGISTERED"
    )
      return {
        error:
          "Cancellation not confirmed. Refresh or contact AppLink support.",
      };
    const { error } = await adminClient()
      .from("applink_memberships")
      .update({ status: "UNREGISTERED", checked_at: null })
      .eq("user_id", user.id);
    if (error)
      return {
        error:
          "Provider confirmed cancellation; local status could not be refreshed.",
      };
    revalidatePath("/membership");
    return {
      success: "Subscription cancelled. Existing records remain accessible.",
    };
  } catch {
    return {
      error: "Cancellation could not be confirmed. Contact support if needed.",
    };
  }
}

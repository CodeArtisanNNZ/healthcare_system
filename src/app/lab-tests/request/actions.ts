"use server";
import { z } from "zod";
import { revalidatePath } from "next/cache";
import { requireMembership } from "@/lib/membership-guard";
import { requireUser } from "@/lib/auth";
import { supabase } from "@/lib/supabase/server";
import type { ActionState } from "@/lib/form-state";
export async function bookLab(
  _: ActionState,
  form: FormData,
): Promise<ActionState> {
  const user = await requireMembership();
  const parsed = z
    .object({ test: z.uuid(), date: z.iso.date() })
    .safeParse({ test: form.get("test"), date: form.get("date") });
  if (
    !parsed.success ||
    parsed.data.date <
      new Date(Date.now() + 21600000).toISOString().slice(0, 10)
  )
    return { error: "Choose a valid test and date." };
  const db = await supabase();
  const { error } = await db
    .from("lab_booking_requests")
    .insert({
      patient_id: user.id,
      lab_test_id: parsed.data.test,
      preferred_date: parsed.data.date,
    });
  if (error) return { error: "Could not submit the test request." };
  revalidatePath("/patient/lab-bookings");
  revalidatePath("/admin/lab-bookings");
  return {
    success: "Request sent. The laboratory booking is not confirmed yet.",
  };
}
export async function updateLab(
  _: ActionState,
  form: FormData,
): Promise<ActionState> {
  const user = await requireUser();
  const parsed = z
    .object({
      id: z.uuid(),
      status: z.enum(["Confirmed", "Declined", "Cancelled"]),
    })
    .safeParse({ id: form.get("id"), status: form.get("status") });
  if (
    !parsed.success ||
    (user.role !== "admin" &&
      (user.role !== "patient" || parsed.data.status !== "Cancelled"))
  )
    return { error: "Invalid update." };
  const db = await supabase();
  const query = db
    .from("lab_booking_requests")
    .update({ status: parsed.data.status })
    .eq("id", parsed.data.id);
  const { data, error } = await (
    user.role === "patient"
      ? query.eq("patient_id", user.id).eq("status", "Requested")
      : query.eq("status", "Requested")
  )
    .select("id")
    .maybeSingle();
  if (error || !data) return { error: "Request could not be updated." };
  revalidatePath("/patient/lab-bookings");
  revalidatePath("/admin/lab-bookings");
  return { success: "Request updated." };
}

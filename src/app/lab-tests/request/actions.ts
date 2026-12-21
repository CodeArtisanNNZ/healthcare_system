"use server";

import { z } from "zod";
import { revalidatePath } from "next/cache";
import { requireMembership } from "@/lib/applink/guard";
import { supabase } from "@/lib/supabase/server";
import type { ActionState } from "@/lib/form-state";

export async function requestLabBooking(_: ActionState, form: FormData): Promise<ActionState> {
  const patient = await requireMembership();
  const input = z.object({ test: z.uuid(), preferred_date: z.iso.date() })
    .safeParse({ test: form.get("test"), preferred_date: form.get("preferred_date") });
  const today = new Date(Date.now() + 6 * 60 * 60 * 1000).toISOString().slice(0, 10);
  if (!input.success || input.data.preferred_date < today) return { error: "Choose a valid preferred date." };
  const db = await supabase();
  const { data: test, error: lookupError } = await db.from("lab_tests").select("id")
    .eq("id", input.data.test).eq("status", "Active").maybeSingle();
  if (lookupError || !test) return { error: "This lab test is not available for booking." };
  const { error } = await db.from("lab_booking_requests").insert({
    patient_id: patient.id, lab_test_id: test.id, preferred_date: input.data.preferred_date,
  });
  if (error?.code === "23505") return { error: "You already have a request for this test and date." };
  if (error) return { error: "The booking request could not be saved. Check your active membership and try again." };
  revalidatePath("/patient/lab-bookings");
  revalidatePath("/admin/lab-bookings");
  return { success: "Lab booking request saved. Final appointment details are not confirmed yet." };
}

export async function cancelLabBooking(_: ActionState, form: FormData): Promise<ActionState> {
  const patient = await requireMembership();
  const id = z.uuid().safeParse(form.get("id"));
  if (!id.success) return { error: "Select a valid lab booking." };
  const db = await supabase();
  const { data, error } = await db.from("lab_booking_requests").update({ status: "Cancelled" })
    .eq("id", id.data).eq("patient_id", patient.id).eq("status", "Requested").select("id").maybeSingle();
  if (error || !data) return { error: "Only unconfirmed requests from your account can be cancelled here." };
  revalidatePath("/patient/lab-bookings");
  revalidatePath("/admin/lab-bookings");
  return { success: "Lab booking request cancelled." };
}

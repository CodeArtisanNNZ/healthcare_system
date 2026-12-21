"use server";

import { z } from "zod";
import { revalidatePath } from "next/cache";
import { requireUser } from "@/lib/auth";
import { supabase } from "@/lib/supabase/server";
import type { ActionState } from "@/lib/form-state";

export async function reviewLabBooking(_: ActionState, form: FormData): Promise<ActionState> {
  await requireUser("admin");
  const value = z.object({ id: z.uuid(), status: z.enum(["Confirmed", "Declined", "Completed"]) })
    .safeParse({ id: form.get("id"), status: form.get("status") });
  if (!value.success) return { error: "Select a valid request and status." };
  const db = await supabase();
  const before = value.data.status === "Completed" ? "Confirmed" : "Requested";
  const { data, error } = await db.from("lab_booking_requests").update({ status: value.data.status })
    .eq("id", value.data.id).eq("status", before).select("id").maybeSingle();
  if (error || !data) return { error: "The status could not be changed. Refresh the request before retrying." };
  revalidatePath("/admin/lab-bookings");
  revalidatePath("/patient/lab-bookings");
  return { success: "Lab booking updated." };
}

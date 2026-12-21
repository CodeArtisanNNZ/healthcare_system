"use server";
import { revalidatePath } from "next/cache";
import { requireMembership } from "@/lib/applink/guard";
import { supabase } from "@/lib/supabase/server";
import type { ActionState } from "@/lib/form-state";

export async function saveHealthDetails(_: ActionState, form: FormData): Promise<ActionState> {
  const user = await requireMembership();
  const read = (key: string) => String(form.get(key) ?? "").trim();
  const birthTime = read("birth_time");
  const offset = Number(read("birth_offset_minutes") || "360");
  const height = read("height_cm") ? Number(read("height_cm")) : null;
  const weight = read("weight_kg") ? Number(read("weight_kg")) : null;
  if (birthTime && !/^([01][0-9]|2[0-3]):[0-5][0-9]$/.test(birthTime)) return { error: "Enter a valid birth time." };
  if (!Number.isInteger(offset) || offset < -720 || offset > 840) return { error: "Enter a valid birth UTC offset in minutes." };
  if (height !== null && (!Number.isFinite(height) || height < 20 || height > 300)) return { error: "Height must be between 20 and 300 cm." };
  if (weight !== null && (!Number.isFinite(weight) || weight < 0.2 || weight > 700)) return { error: "Weight must be between 0.2 and 700 kg." };
  const keys = ["allergies","conditions","medications","family_history","vaccinations"];
  const regions = ["brain","lungs","heart","digestion","urinary","bones","skin","other"];
  const entries = Object.fromEntries(keys.map(k => [k, read(k)]));
  const body_notes = Object.fromEntries(regions.map(k => [k, read("body_"+k)]));
  if ([...Object.values(entries), ...Object.values(body_notes)].some(v => v.length > 2000)) return { error: "Each note must be at most 2,000 characters." };
  const db = await supabase();
  const { error } = await db.from("patient_health_details").upsert({user_id:user.id,birth_time:birthTime || null,birth_offset_minutes:offset,height_cm:height,weight_kg:weight,...entries,body_notes},{onConflict:"user_id"});
  if (error) return { error: "Health details could not be saved. Please try again later." };
  revalidatePath("/patient/profile");
  return { success: "Health details saved." };
}

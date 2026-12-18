"use server";
import { z } from "zod";
import { revalidatePath } from "next/cache";
import { supabase } from "@/lib/supabase/server";
import { requireUser } from "@/lib/auth";
import { requireMembership } from "@/lib/membership-guard";
import { type ActionState } from "@/lib/form-state";
import { healthcareLocations } from "@/lib/locations";
import { failure, check, locationMatches } from "./support";
export async function requestAppointment(
  _: ActionState,
  form: FormData,
): Promise<ActionState> {
  const user = await requireMembership();
  try {
    const input = z
      .object({
        doctor_id: z.union([z.uuid(), z.literal("")]),
        specialty_id: z.union([z.uuid(), z.literal("")]),
        preferred_date: z.iso.date(),
        time_period: z.enum(["morning", "afternoon", "evening", "anytime"]),
        budget: z.enum(["800", "1500", "2500", "flexible"]),
        area: z.enum(healthcareLocations),
        concern_summary: z
          .string()
          .trim()
          .min(2, "Tell us the symptoms or reason for the visit.")
          .max(1200),
      })
      .parse(Object.fromEntries(form));
    const periods = {
      morning: ["09:00", "12:00"],
      afternoon: ["12:00", "16:00"],
      evening: ["16:00", "20:00"],
      anytime: ["09:00", "20:00"],
    } as const;
    const [preferredStart, preferredEnd] = periods[input.time_period];
    const budgetMax =
      input.budget === "flexible" ? 100000 : Number(input.budget);
    const db = await supabase();

    // requested_doctor_id must mean the doctor the patient actually selected.
    // The old flow replaced that doctor with a local automatic match, which made
    // the original customer choice impossible for admins to see.
    let requestedDoctorId: string | null = null;
    let requestedDoctorLocation: string | null = null;
    let specialtyId: string | null = input.specialty_id || null;

    if (input.doctor_id) {
      const { data: viewedDoctor, error: doctorError } = await db
        .from("doctors")
        .select("id,location,specialty_id")
        .eq("id", input.doctor_id)
        .eq("status", "Active")
        .maybeSingle();
      check(doctorError);

      if (viewedDoctor) {
        requestedDoctorId = viewedDoctor.id;
        requestedDoctorLocation = viewedDoctor.location || null;
        specialtyId = viewedDoctor.specialty_id || specialtyId;
      }
    }

    // Local doctors are candidates for the admin to assign; they no longer
    // overwrite the patient's selected doctor.
    let ranked: string[] = [];
    if (specialtyId) {
      const { data: localDoctors, error: localError } = await db
        .from("doctors")
        .select("id,location")
        .eq("status", "Active")
        .eq("specialty_id", specialtyId)
        .order("experience", { ascending: false })
        .limit(100);
      check(localError);

      ranked =
        localDoctors
          ?.filter((doctor) => locationMatches(doctor.location, input.area))
          .map((doctor) => doctor.id)
          .slice(0, 5) || [];
    }

    if (
      requestedDoctorId &&
      requestedDoctorLocation &&
      locationMatches(requestedDoctorLocation, input.area)
    ) {
      ranked = [
        requestedDoctorId,
        ...ranked.filter((id) => id !== requestedDoctorId),
      ].slice(0, 5);
    }

    const { data: request, error } = await db
      .from("appointment_requests")
      .insert({
        patient_id: user.id,
        specialty_id: specialtyId,
        requested_doctor_id: requestedDoctorId,
        preferred_date: input.preferred_date,
        preferred_time_start: preferredStart,
        preferred_time_end: preferredEnd,
        alternate_date: null,
        alternate_time_start: null,
        alternate_time_end: null,
        budget_min: 0,
        budget_max: budgetMax,
        area: input.area,
        concern_summary: input.concern_summary,
      })
      .select("id")
      .single();
    check(error);

    if (ranked.length) {
      const { error: candidateError } = await db
        .from("appointment_request_candidates")
        .insert(
          ranked.map((id, index) => ({
            request_id: request!.id,
            doctor_id: id,
            preference_rank: index + 1,
          })),
        );
      check(candidateError);
    }
    const { error: eventError } = await db
      .from("appointment_request_events")
      .insert({
        request_id: request!.id,
        actor_id: user.id,
        to_status: "Requested",
        note: "Appointment requested by patient.",
      });
    check(eventError);
    revalidatePath("/patient/appointments");
    return {
      success:
        "Appointment request sent. An administrator will confirm the doctor, time and contact details.",
    };
  } catch (e) {
    return failure(e);
  }
}

export async function reviewAppointment(
  _: ActionState,
  form: FormData,
): Promise<ActionState> {
  const admin = await requireUser("admin");
  try {
    const input = z
      .object({
        id: z.uuid(),
        status: z.enum(["Reviewing", "Confirmed", "Declined", "Completed"]),
        assigned_doctor_id: z.union([z.uuid(), z.literal("")]),
        confirmed_time: z.string().max(40),
        contact_info: z.string().trim().max(500),
        admin_note: z.string().trim().max(1200),
      })
      .parse(Object.fromEntries(form));
    if (
      input.status === "Confirmed" &&
      (!input.assigned_doctor_id ||
        !input.confirmed_time ||
        !input.contact_info)
    ) {
      throw new Error(
        "A confirmed request needs a doctor, final date/time and contact information.",
      );
    }
    const db = await supabase();
    const { data: current, error: readError } = await db
      .from("appointment_requests")
      .select("status,area")
      .eq("id", input.id)
      .single();
    check(readError);
    if (input.assigned_doctor_id) {
      const { data: assignedDoctor, error: doctorError } = await db
        .from("doctors")
        .select("location")
        .eq("id", input.assigned_doctor_id)
        .eq("status", "Active")
        .single();
      check(doctorError);
      if (!locationMatches(assignedDoctor?.location, current!.area)) {
        throw new Error(`Select a doctor who serves ${current!.area}.`);
      }
    }
    const confirmed = input.status === "Confirmed";
    const { error } = await db
      .from("appointment_requests")
      .update({
        status: input.status,
        assigned_doctor_id: input.assigned_doctor_id || null,
        confirmed_time: input.confirmed_time
          ? new Date(`${input.confirmed_time}:00+06:00`).toISOString()
          : null,
        contact_info: input.contact_info || null,
        admin_note: input.admin_note || null,
        confirmed_at: confirmed ? new Date().toISOString() : null,
        updated_at: new Date().toISOString(),
      })
      .eq("id", input.id);
    check(error);
    const { error: eventError } = await db
      .from("appointment_request_events")
      .insert({
        request_id: input.id,
        actor_id: admin.id,
        from_status: current!.status,
        to_status: input.status,
        note: input.admin_note || null,
      });
    check(eventError);
    revalidatePath("/admin/appointments");
    revalidatePath("/patient/appointments");
    return { success: "Appointment request updated." };
  } catch (e) {
    return failure(e);
  }
}

import "server-only";
import { supabase } from "@/lib/supabase/server";

export async function listPatientAppointments(patientId: string) {
  const db = await supabase();
  const { data, error } = await db
    .from("appointment_requests")
    .select(
      "*,requested:doctors!appointment_requests_requested_doctor_id_fkey(full_name),assigned:doctors!appointment_requests_assigned_doctor_id_fkey(full_name,hospital_name,location)",
    )
    .eq("patient_id", patientId)
    .order("created_at", { ascending: false });

  if (error) throw new Error(error.message);
  return data;
}

export async function loadAppointmentReviewQueue() {
  const db = await supabase();

  const [{ data: requests, error }, { data: doctors, error: doctorError }] =
    await Promise.all([
      db
        .from("appointment_requests")
        .select(
          "*,patient:profiles!appointment_requests_patient_id_fkey(full_name,email,phone),appointment_request_candidates(preference_rank,doctor:doctors(id,full_name,location,hospital_name,specialization))",
        )
        .order("created_at", { ascending: false }),
      db
        .from("doctors")
        .select(
          "id,full_name,specialty_id,specialization,location,hospital_name,consultation_fee,available_days,available_time",
        )
        .eq("status", "Active")
        .order("full_name"),
    ]);

  if (error || doctorError) {
    throw new Error(error?.message || doctorError!.message);
  }

  const selectedDoctorIds = [
    ...new Set(
      (requests || [])
        .map((request) => request.requested_doctor_id)
        .filter((id): id is string => Boolean(id)),
    ),
  ];

  let selectedDoctors: any[] = [];
  let selectedContacts: any[] = [];
  let selectedLocations: any[] = [];
  let specialties: any[] = [];

  if (selectedDoctorIds.length) {
    const [
      { data: doctorProfiles, error: profileError },
      { data: contacts, error: contactError },
      { data: locations, error: locationError },
      { data: specialtyRows, error: specialtyError },
    ] = await Promise.all([
      db.from("doctors").select("*").in("id", selectedDoctorIds),
      db
        .from("doctor_private_contacts")
        .select("doctor_id,phone,email,updated_at")
        .in("doctor_id", selectedDoctorIds),
      db
        .from("doctor_locations")
        .select("*")
        .in("doctor_id", selectedDoctorIds)
        .order("is_primary", { ascending: false })
        .order("area"),
      db.from("specialties").select("id,name"),
    ]);

    if (profileError || contactError || locationError || specialtyError) {
      throw new Error(
        profileError?.message ||
          contactError?.message ||
          locationError?.message ||
          specialtyError!.message,
      );
    }

    selectedDoctors = doctorProfiles || [];
    selectedContacts = contacts || [];
    selectedLocations = locations || [];
    specialties = specialtyRows || [];
  }

  return {
    requests,
    doctors,
    selectedDoctors,
    selectedContacts,
    selectedLocations,
    specialties,
  };
}

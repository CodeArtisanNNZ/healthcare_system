import { z } from "zod";
export type Field = {
  key: string;
  label: string;
  type?: "text" | "textarea" | "number" | "email" | "select" | "date";
  required?: boolean;
  options?: string[];
};
export type Entity = {
  title: string;
  singular: string;
  nameKey: string;
  description: string;
  fields: Field[];
};
const f = (
  key: string,
  label: string,
  type: Field["type"] = "text",
  required = false,
  options?: string[],
): Field => ({ key, label, type, required, options });
const status = f("status", "Status", "select", true, ["Active", "Inactive"]);
export const entities: Record<string, Entity> = {
  doctors: {
    title: "Doctors",
    singular: "Doctor",
    nameKey: "full_name",
    description: "Find doctors by name, specialty, location or symptoms.",
    fields: [
      f("full_name", "Full name", "text", true),
      f("registration_no", "BMDC registration number"),
      f("gender", "Gender", "select", false, ["Female", "Male", "Other"]),
      f("specialty_id", "Specialty", "select", true),
      f("specialization", "Specialization"),
      f("sub_specialty", "Sub-specialty"),
      f("qualification", "Qualification"),
      f("experience", "Experience (years)", "number"),
      f("hospital_name", "Hospital / workplace"),
      f("chamber_name", "Chamber / clinic name"),
      f("chamber_address", "Chamber address", "textarea"),
      f("location", "Location"),
      f("area", "Area"),
      f("district", "District"),
      f("consultation_type", "Consultation type", "select", false, [
        "Online",
        "Chamber",
        "Both",
      ]),
      f("consultation_fee", "Consultation fee (BDT)", "number"),
      f("follow_up_fee", "Follow-up fee (BDT)", "number"),
      f("available_days", "Available days"),
      f("available_time", "Available time"),
      f("conditions_treated", "Conditions / problems treated", "textarea"),
      f("bio", "Short bio", "textarea"),
      f("phone", "Phone"),
      f("email", "Email", "email"),
      f("source_url", "Official source URL"),
      f("verified_on", "Verified on", "date"),
      f("verification_status", "Verification status", "select", true, [
        "Unverified",
        "Needs review",
        "Verified",
      ]),
      f("user_id", "Linked doctor account UUID"),
      status,
    ],
  },
  hospitals: {
    title: "Hospitals",
    singular: "Hospital",
    nameKey: "name",
    description:
      "Explore locations, categories, departments and contact information.",
    fields: [
      f("name", "Hospital name", "text", true),
      f("category", "Category"),
      f("address", "Address", "textarea"),
      f("location", "Location"),
      f("phone", "Phone"),
      f("email", "Email", "email"),
      f("emergency_phone", "Emergency phone"),
      f("departments", "Departments"),
      f("description", "Description", "textarea"),
      status,
    ],
  },
  caregivers: {
    title: "Caregivers & nurses",
    singular: "Caregiver",
    nameKey: "full_name",
    description:
      "Manage verified caregiver profiles used for patient matching.",
    fields: [
      f("full_name", "Name", "text", true),
      f("provider_type", "Provider type", "select", true, [
        "Individual",
        "Organization",
      ]),
      f("gender", "Gender (individual only)", "select", false, [
        "Female",
        "Male",
        "Other",
      ]),
      f("supplied_genders", "Caregiver genders available"),
      f("experience", "Experience (years)", "number"),
      f("qualification", "Qualification / provider type"),
      f("care_type", "Primary care type", "select", false, [
        "Home nursing",
        "Elder companion",
        "Dementia support",
        "Post-stroke and paralysis support",
        "Bedridden patient care",
        "Mobility and transfer assistance",
        "Post-operative care",
        "Disability support",
        "Mother and newborn support",
        "Palliative comfort support",
        "General personal care",
      ]),
      f("patient_types", "Suitable patient types", "textarea"),
      f("services", "Skills / services", "textarea"),
      f("shift_types", "Available shift types"),
      f("availability", "Current availability"),
      f("location", "Main service location", "text", true),
      f("service_areas", "Service areas", "textarea"),
      f("provider_address", "Office / provider address", "textarea"),
      f("fee_per_day", "Daily fee (BDT)", "number"),
      f("languages", "Languages"),
      f("phone", "Private booking phone"),
      f("email", "Private booking email", "email"),
      f("source_or_agency", "Source / agency verification note"),
      f("verified_on", "Directory checked on", "date"),
      f("verification_status", "Verification status", "select", true, [
        "Needs review",
        "Directory checked",
        "Verified",
      ]),
      f("internal_notes", "Admin-only notes", "textarea"),
      status,
    ],
  },
  ambulances: {
    title: "Ambulance services",
    singular: "Ambulance",
    nameKey: "service_name",
    description: "Search services by location, hospital or vehicle type.",
    fields: [
      f("service_name", "Service name", "text", true),
      f("driver_name", "Driver name"),
      f("driver_phone", "Driver phone"),
      f("ambulance_type", "Ambulance type"),
      f("vehicle_number", "Vehicle number"),
      f("location", "Location"),
      f("address", "Address"),
      f("city", "City"),
      f("hospital_name", "Hospital name"),
      f("availability", "Availability"),
      f("rate", "Rate (BDT)", "number"),
      status,
    ],
  },
  lab_tests: {
    title: "Lab tests",
    singular: "Lab test",
    nameKey: "test_name",
    description: "Find diagnostic tests and compare listed laboratory prices.",
    fields: [
      f("test_name", "Test name", "text", true),
      f("laboratory_name", "Laboratory name"),
      f("category", "Category"),
      f("description", "Description", "textarea"),
      f("price", "Price (BDT)", "number"),
      f("location", "Location"),
      f("address", "Address"),
      f("contact", "Contact"),
      status,
    ],
  },
  specialties: {
    title: "Specialties",
    singular: "Specialty",
    nameKey: "name",
    description: "Manage the specialty list used by doctor profiles.",
    fields: [f("name", "Specialty name", "text", true)],
  },
  symptom_rules: {
    title: "Symptom rules",
    singular: "Symptom rule",
    nameKey: "keyword",
    description: "Maintain reviewed keyword-to-specialty routing rules.",
    fields: [
      f("keyword", "Keyword", "text", true),
      f("specialty_id", "Specialty", "select", true),
      f("priority", "Priority", "number", true),
      f("emergency_notice", "Emergency notice", "textarea"),
      f("patient_guidance", "Patient guidance", "textarea"),
    ],
  },
  medicines: {
    title: "Medicine catalog",
    singular: "Medicine",
    nameKey: "name",
    description: "Maintain medicine names and strengths.",
    fields: [
      f("name", "Medicine name", "text", true),
      f("generic", "Generic name"),
      f("strength", "Strength"),
      status,
    ],
  },
  medicine_offers: {
    title: "Medicine offers",
    singular: "Offer",
    nameKey: "seller",
    description: "Maintain catalog prices with a source and date.",
    fields: [
      f("medicine_id", "Medicine", "select", true),
      f("seller", "Seller", "text", true),
      f("price", "Price (BDT)", "number", true),
      f("url", "Source URL", "text", true),
      f("checked_on", "Checked on", "date", true),
    ],
  },
};
export type Row = {
  id: string;
  created_at?: string;
  image_path?: string | null;
  [key: string]: string | number | boolean | null | undefined;
};
export function entitySchema(entity: Entity) {
  const shape: Record<string, z.ZodType> = {};
  for (const field of entity.fields) {
    let schema: z.ZodType =
      field.type === "number"
        ? z.coerce.number().finite().min(0).max(100000000)
        : z
            .string()
            .trim()
            .max(field.type === "textarea" ? 4000 : 300);
    if (field.key.endsWith("_id")) schema = z.uuid();
    else if (field.key === "url")
      schema = z
        .url()
        .refine((v) => new URL(v).protocol === "https:", "Use an HTTPS URL");
    else if (field.type === "email") schema = z.email();
    else if (field.type === "date") schema = z.iso.date();
    else if (field.options)
      schema = z.enum(field.options as [string, ...string[]]);
    else if (field.required && field.type !== "number")
      schema = z.string().trim().min(1).max(300);
    shape[field.key] = field.required
      ? schema
      : z.preprocess(
          (v) => (v === "" || v === undefined ? null : v),
          schema.nullable(),
        );
  }
  return z.object(shape).strict();
}

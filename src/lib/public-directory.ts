import "server-only";
import type { DirectoryFilters } from "@/lib/data";
import type { Row } from "@/lib/entities";
import { adminClient } from "@/lib/supabase/admin";

// Explicit display-only projections. Never pass caller-supplied table or column
// names through to Supabase, and never expose private provider contact fields.
const publicKinds = {
  doctors: {
    select: "id,full_name,specialty_id,specialization,qualification,hospital_name,location,experience,consultation_fee,image_path,gender,sub_specialty,chamber_name,chamber_address,area,district,consultation_type,follow_up_fee,available_days,available_time,conditions_treated,registration_no,bio,verification_status,verified_on,source_url",
    label: "full_name",
    search: ["full_name", "specialization", "hospital_name", "location"],
    area: "location",
  },
  hospitals: {
    select: "id,name,category,location,address,departments,phone,emergency_phone,email,description,image_path",
    label: "name",
    search: ["name", "departments", "category", "location"],
    area: "location",
  },
  caregivers: {
    select: "id,full_name,provider_type,gender,qualification,care_type,patient_types,services,experience,location,shift_types,availability,fee_per_day,languages,verification_status,image_path",
    label: "full_name",
    search: ["full_name", "care_type", "location"],
    area: "location",
  },
  medicines: {
    select: "id,name,generic,strength",
    label: "name",
    search: ["name", "generic", "strength"],
    area: "name",
  },
  lab_tests: {
    select: "id,test_name,laboratory_name,category,description,price,location,address,image_path",
    label: "test_name",
    search: ["test_name", "laboratory_name", "category", "location"],
    area: "location",
  },
} as const;

type PublicKind = keyof typeof publicKinds;
export const publicDirectoryKinds: ReadonlySet<string> = new Set(Object.keys(publicKinds));
function kindFor(value: string) {
  if (!publicDirectoryKinds.has(value)) throw new Error("Unsupported public directory.");
  return publicKinds[value as PublicKind];
}

function searchTerm(value: string, max: number) {
  return value.slice(0, max).replace(/[^\p{L}\p{M}\p{N} -]/gu, " ").replace(/\s+/g, " ").trim();
}
function dirDb() {
  return adminClient(); // server only, explicitly projected and bounded below
}

export async function browsePublicDirectory(
  entity: string, q = "", page = 1, location = "", filters: DirectoryFilters = {},
): Promise<Row[]> {
  const config = kindFor(entity);
  const db = dirDb();
  const term = searchTerm(q, 160);
  const area = searchTerm(location, 100);
  const offset = Math.max(0, Math.min(9999, Math.floor(page) - 1)) * 24;
  let query = db.from(entity).select(config.select).eq("status", "Active");
  let specialtyId: string | null = null;
  if (entity === "doctors" && filters.specialty) {
    const reference = await db.from("specialties").select("id")
      .eq("name", filters.specialty.slice(0, 120)).limit(1).maybeSingle();
    if (reference.error || !reference.data) return [];
    specialtyId = reference.data.id;
  }
  if (specialtyId) query = query.eq("specialty_id", specialtyId);
  if (area && entity !== "medicines") query = query.ilike(config.area, `%${area}%`);
  if (term) query = query.or(config.search.map(key => `${key}.ilike.%${term}%`).join(","));
  if (entity === "hospitals" && filters.category) query = query.eq("category", filters.category.slice(0, 100));
  const { data, error } = await query.order(config.label).order("id").range(offset, offset + 23)
    .abortSignal(AbortSignal.timeout(3000));
  if (error) throw new Error("The public directory is temporarily unavailable.");
  return (data || []) as unknown as Row[];
}

export async function listPublicSpecialties() {
  const { data, error } = await dirDb().from("specialties").select("id,name").order("name").limit(150)
    .abortSignal(AbortSignal.timeout(3000));
  if (error) throw new Error("Specialties are temporarily unavailable.");
  return data || [];
}

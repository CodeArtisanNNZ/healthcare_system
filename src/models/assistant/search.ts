import "server-only";
import { supabase } from "@/lib/supabase/server";
import { adminClient } from "@/lib/supabase/admin";
import { type Row } from "@/models/entities";
import { recognizeKnownSymptoms } from "@/lib/symptom-language";
import { type ClinicalConceptMatch } from "@/lib/clinical-reasoning";
import {
  type Category,
  type SearchResult,
  type TriageSuggestion,
  type DoctorTriage,
  emptyTriage,
  entityByCategory,
  text,
  detail,
  compact,
  normalize,
} from "@/models/assistant/contracts";
export function locationText(category: Category, row: Row) {
  if (category === "doctor" || category === "caregiver") {
    return [
      text(row.location),
      text(row.area),
      text(row.district),
      text(row.chamber_address),
    ]
      .filter(Boolean)
      .join(" ");
  }

  if (category === "hospital" || category === "lab-test") {
    return [text(row.location), text(row.address)].filter(Boolean).join(" ");
  }

  if (category === "ambulance") {
    return [
      text(row.location),
      text(row.city),
      text(row.address),
      text(row.hospital_name),
      text(row.coverage),
    ]
      .filter(Boolean)
      .join(" ");
  }

  return "";
}

export function filterByLocation(
  category: Category,
  rows: Row[],
  location: string,
) {
  if (!location || category === "medicine") return rows;

  const needle = normalize(location);

  return rows.filter((row) => {
    const haystack = normalize(locationText(category, row));
    return (
      haystack.includes(needle) ||
      (category === "ambulance" && haystack.includes("dhaka citywide"))
    );
  });
}

export async function searchDirectory(
  db: Awaited<ReturnType<typeof supabase>>,
  category: Category,
  q: string,
  location: string,
) {
  const entity = entityByCategory[category];

  const filtered = await db.rpc("search_directory_filtered", {
    entity,
    q: q.slice(0, 160),
    location_filter: category === "medicine" ? "" : location,
    page_number: 1,
  });

  if (!filtered.error) {
    return (filtered.data || []) as Row[];
  }

  const fallback = await db.rpc("search_directory", {
    entity,
    q: q.slice(0, 160),
    page_number: 1,
  });

  if (fallback.error) {
    console.error("Assistant directory search failed");

    throw new Error("Search is temporarily unavailable. Please try again.");
  }

  return filterByLocation(category, (fallback.data || []) as Row[], location);
}

export async function emergencyResources(
  db: Awaited<ReturnType<typeof supabase>>,
  location: string,
) {
  const dedupe = (rows: Row[]) => {
    const seen = new Set<string>();
    return rows.filter((row) => {
      const id = String(row.id);
      if (seen.has(id)) return false;
      seen.add(id);
      return true;
    });
  };

  let hospitals = await searchDirectory(db, "hospital", "", location);
  let ambulances = await searchDirectory(db, "ambulance", "", location);
  let matchedArea = location;

  if (location && (hospitals.length < 3 || ambulances.length < 3)) {
    const { data: fallback } = await db
      .from("healthcare_area_fallbacks")
      .select("canonical_area,nearby_areas")
      .eq("area", location)
      .maybeSingle();

    const nearby = [
      text(fallback?.canonical_area),
      ...((Array.isArray(fallback?.nearby_areas)
        ? fallback.nearby_areas
        : []) as string[]),
    ]
      .filter(Boolean)
      .filter((area, index, all) => all.indexOf(area) === index)
      .filter((area) => normalize(area) !== normalize(location))
      .slice(0, 4);

    for (const area of nearby) {
      if (hospitals.length < 3) {
        hospitals = dedupe([
          ...hospitals,
          ...(await searchDirectory(db, "hospital", "", area)),
        ]);
      }

      if (ambulances.length < 3) {
        ambulances = dedupe([
          ...ambulances,
          ...(await searchDirectory(db, "ambulance", "", area)),
        ]);
      }

      if ((hospitals.length >= 3 || ambulances.length >= 3) && !matchedArea) {
        matchedArea = area;
      }

      if (hospitals.length >= 3 && ambulances.length >= 3) break;
    }
  }

  // If the directory has no area-specific rows, still show verified emergency
  // options rather than leaving an urgent user with an empty screen.
  if (hospitals.length === 0) {
    hospitals = await searchDirectory(db, "hospital", "", "");
  }

  if (ambulances.length === 0) {
    ambulances = await searchDirectory(db, "ambulance", "", "");
  }

  return {
    hospitals: dedupe(hospitals).slice(0, 4),
    ambulances: dedupe(ambulances).slice(0, 4),
    matchedArea,
  };
}

export async function matchClinicalConcepts(
  db: Awaited<ReturnType<typeof supabase>>,
  stateDb: ReturnType<typeof adminClient>,
  query: string,
): Promise<ClinicalConceptMatch[]> {
  const known = recognizeKnownSymptoms(query);
  const dictionaryLookup = async (): Promise<ClinicalConceptMatch[]> => {
    if (!known.length) return [];
    // Only the non-patient clinical reference dictionary is read here.
    const { data, error } = await stateDb
      .from("symptom_concepts")
      .select("id,code,canonical_name,canonical_bn,default_specialty_id")
      .eq("active", true)
      .in(
        "code",
        known.map((item) => item.code),
      );
    if (error || !data) return [];
    const specialtyIds = [
      ...new Set(data.map((row) => row.default_specialty_id).filter(Boolean)),
    ];
    const specialties = specialtyIds.length
      ? await stateDb
          .from("specialties")
          .select("id,name")
          .in("id", specialtyIds)
      : { data: [] };
    const names = new Map<string, string>(
      (specialties.data || []).map((row) => [row.id, row.name]),
    );
    return known.flatMap((item) => {
      const row = data.find((entry) => entry.code === item.code);
      return row
        ? [
            {
              concept_id: row.id,
              code: row.code,
              canonical_name: row.canonical_name,
              canonical_bn: row.canonical_bn,
              matched_alias: item.alias,
              score: 0.95,
              normalized_query: query.toLowerCase(),
              default_specialty_id: row.default_specialty_id,
              default_specialty_name:
                names.get(row.default_specialty_id) || null,
            },
          ]
        : [];
    });
  };
  // A bounded RPC supplements the direct lookup with less common concepts.
  const [direct, rpc] = await Promise.all([
    dictionaryLookup(),
    db
      .rpc("match_symptom_concepts", { query_text: query })
      .abortSignal(AbortSignal.timeout(1800)),
  ]);
  const additional = rpc.error
    ? []
    : ((rpc.data || []) as ClinicalConceptMatch[]);
  return [
    ...direct,
    ...additional.filter(
      (item) => !direct.some((match) => match.code === item.code),
    ),
  ];
}

export async function resolveDoctorTriage(
  db: Awaited<ReturnType<typeof supabase>>,
  query: string,
): Promise<DoctorTriage> {
  const { data, error } = await db
    .rpc("resolve_doctor_triage_multi", {
      query_text: query.slice(-500),
    })
    .abortSignal(AbortSignal.timeout(2200));

  if (error) {
    console.error("Doctor triage resolver unavailable");
    return emptyTriage;
  }

  if (!data || typeof data !== "object") return emptyTriage;

  const raw = data as Partial<DoctorTriage>;

  return {
    urgent: Boolean(raw.urgent),
    emergency_notice:
      typeof raw.emergency_notice === "string" ? raw.emergency_notice : null,
    patient_guidance:
      typeof raw.patient_guidance === "string" ? raw.patient_guidance : null,
    primary_specialty_id:
      typeof raw.primary_specialty_id === "string"
        ? raw.primary_specialty_id
        : null,
    primary_specialty_name:
      typeof raw.primary_specialty_name === "string"
        ? raw.primary_specialty_name
        : null,
    suggestions: Array.isArray(raw.suggestions)
      ? (raw.suggestions as TriageSuggestion[]).slice(0, 3)
      : [],
  };
}

export function resultFor(category: Category, row: Row): SearchResult {
  if (category === "doctor") {
    return {
      id: row.id,
      title: text(row.full_name) || "Doctor",
      subtitle: text(row.specialization) || undefined,
      details: compact([
        detail("Qualification", row.qualification),
        detail("Hospital", row.hospital_name || row.chamber_name),
        detail("Experience", row.experience ? `${row.experience} years` : ""),
        detail("Location", row.area || row.location),
        detail(
          "Consultation fee",
          row.consultation_fee ? `৳${row.consultation_fee}` : "",
        ),
      ]),
      href: `/doctors/${row.id}`,
    };
  }

  if (category === "medicine") {
    return {
      id: row.id,
      title: text(row.name) || "Medicine",
      subtitle:
        [text(row.generic), text(row.strength)].filter(Boolean).join(" · ") ||
        undefined,
      details: [],
      href: `/medicines/${row.id}`,
    };
  }

  if (category === "hospital") {
    return {
      id: row.id,
      title: text(row.name) || "Hospital",
      subtitle: text(row.departments) || undefined,
      details: compact([
        detail("Location", row.location),
        detail("Address", row.address),
      ]),
      phone: text(row.phone) || undefined,
      secondaryPhone: text(row.emergency_phone) || undefined,
      href: `/hospitals/${row.id}`,
    };
  }

  if (category === "lab-test") {
    return {
      id: row.id,
      title: text(row.test_name) || "Lab test",
      subtitle: text(row.laboratory_name) || undefined,
      details: compact([
        detail("Price", row.price ? `৳${row.price}` : ""),
        detail("Location", row.location),
      ]),
      phone: text(row.contact) || undefined,
    };
  }

  if (category === "caregiver") {
    return {
      id: row.id,
      title: text(row.full_name) || "Caregiver",
      subtitle: text(row.qualification) || undefined,
      details: compact([
        detail("Services", row.services),
        detail("Experience", row.experience ? `${row.experience} years` : ""),
        detail("Location", row.location),
        detail("Daily fee", row.fee_per_day ? `৳${row.fee_per_day}` : ""),
      ]),
    };
  }

  return {
    id: row.id,
    title: text(row.service_name) || "Ambulance service",
    subtitle: text(row.ambulance_type) || undefined,
    details: compact([
      detail("Location", row.location || row.city),
      detail("Hospital", row.hospital_name),
      detail("Availability", row.availability),
      detail("Coverage", row.coverage),
    ]),
    phone: text(row.driver_phone) || undefined,
    secondaryPhone: text(row.alternate_phone) || undefined,
  };
}

// Keep the conversation layer separate from medical routing: it can explain
// the existing decision, but cannot change urgency or recommend medication.

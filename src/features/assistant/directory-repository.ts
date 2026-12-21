import "server-only";
import type { supabase } from "@/lib/supabase/server";
import type { Row } from "@/lib/entities";
import { entityByCategory, type Category, type SearchResult } from "./contracts";
import { text, normalize, detail, compact } from "./format";

function locationText(category: Category, row: Row) {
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

function filterByLocation(category: Category, rows: Row[], location: string) {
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
    console.error("Assistant directory search failed", {
      filtered: filtered.error.message,
      fallback: fallback.error.message,
    });

    throw new Error("Search is temporarily unavailable. Please try again.");
  }

  return filterByLocation(
    category,
    (fallback.data || []) as Row[],
    location,
  );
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

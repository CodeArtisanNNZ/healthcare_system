import "server-only";
import { supabase, configured } from "@/lib/supabase/server";
import { adminClient } from "@/lib/supabase/admin";
import type { Row } from "./entities";

export type Params = Record<string, string | string[] | undefined>;
export type DirectoryFilters = {
  specialty?: string;
  category?: string;
};

export function queryParams(params: Params) {
  return {
    q: typeof params.q === "string" ? params.q.slice(0, 160) : "",
    location:
      typeof params.location === "string" ? params.location.slice(0, 100) : "",
    specialty:
      typeof params.specialty === "string"
        ? params.specialty.slice(0, 120)
        : "",
    category:
      typeof params.category === "string" ? params.category.slice(0, 100) : "",
    page: Math.max(1, Math.min(10000, Number(params.page) || 1)),
  };
}

export async function directory(
  entity: string,
  q = "",
  page = 1,
  location = "",
  filters: DirectoryFilters = {},
): Promise<Row[]> {
  if (!configured()) return [];

  const db = await supabase();
  const safePage = Math.floor(page);

  const {
    data: { user },
  } = await db.auth.getUser();
  if (!user && ["doctors", "hospitals", "lab_tests"].includes(entity)) {
    // Guest browsing uses explicit public columns only; never expose private contacts or profile metadata.
    const columns: Record<string, string> = {
      doctors:
        "id,image_path,full_name,specialty_id,specialization,sub_specialty,hospital_name,location,consultation_fee,experience",
      hospitals:
        "id,image_path,name,category,location,address,departments,phone,emergency_phone",
      lab_tests:
        "id,test_name,laboratory_name,category,description,price,location,address",
    };
    const names: Record<string, string> = {
      doctors: "full_name",
      hospitals: "name",
      lab_tests: "test_name",
    };
    const clean = (s: string) =>
      s.replace(/[^\p{L}\p{N}\p{M}\s-]/gu, " ").trim();
    let query = adminClient()
      .from(entity)
      .select(columns[entity])
      .eq("status", "Active");
    if (q && clean(q)) {
      const keys =
        entity === "doctors"
          ? ["full_name", "specialization", "hospital_name"]
          : entity === "lab_tests"
            ? ["test_name", "laboratory_name"]
            : ["name", "departments"];
      query = query.or(
        keys.map((k) => k + ".ilike.%" + clean(q) + "%").join(","),
      );
    }
    if (location && clean(location))
      query = query.ilike("location", "%" + clean(location) + "%");
    if (entity === "hospitals" && filters.category)
      query = query.eq("category", filters.category);
    if (entity === "doctors" && filters.specialty) {
      const { data: s } = await adminClient()
        .from("specialties")
        .select("id")
        .eq("name", filters.specialty)
        .maybeSingle();
      if (!s) return [];
      query = query.eq("specialty_id", s.id);
    }
    const { data, error } = await query
      .order(names[entity])
      .range((safePage - 1) * 24, safePage * 24 - 1);
    if (error) throw new Error("Directory unavailable.");
    return (data || []) as unknown as Row[];
  }

  // Dedicated RPCs rank exact names first, support typo-tolerant fuzzy matching,
  // and apply the filters inside Postgres instead of filtering a partial page
  // in the browser.
  if (entity === "doctors") {
    const smart = await db.rpc("search_doctors_directory_v3", {
      query_text: q,
      location_filter: location,
      specialty_filter: filters.specialty || "",
      page_number: safePage,
    });
    if (!smart.error) return (smart.data || []) as Row[];
  }

  if (entity === "hospitals") {
    const smart = await db.rpc("search_hospitals_directory_v2", {
      query_text: q,
      location_filter: location,
      category_filter: filters.category || "",
      page_number: safePage,
    });
    if (!smart.error) return (smart.data || []) as Row[];
  }

  if (entity === "caregivers") {
    const smart = await db.rpc("search_caregivers_directory_v2", {
      query_text: q,
      location_filter: location,
      page_number: safePage,
    });
    if (!smart.error) return (smart.data || []) as Row[];
  }

  const { data, error } = await db.rpc("search_directory_filtered", {
    entity,
    q,
    location_filter: location,
    page_number: safePage,
  });

  if (!error) return (data || []) as Row[];

  if (location) {
    throw new Error("Location search is temporarily unavailable.");
  }

  const fallback = await db.rpc("search_directory", {
    entity,
    q,
    page_number: safePage,
  });

  if (fallback.error) {
    throw new Error("Directory could not be loaded.");
  }

  return (fallback.data || []) as Row[];
}

export async function lookups(
  table: "specialties" | "medicines",
): Promise<Row[]> {
  if (!configured()) return [];

  const db = await supabase();
  const {
    data: { user },
  } = await db.auth.getUser();

  const rows: Row[] = [];

  for (let from = 0; ; from += 1000) {
    const { data, error } =
      table === "specialties"
        ? await (user ? db : adminClient())
            .from("specialties")
            .select("id,name")
            .order("name")
            .range(from, from + 999)
        : await db
            .from("medicines")
            .select("*")
            .order("name")
            .range(from, from + 999);

    if (error) throw new Error("Directory unavailable.");
    rows.push(...(data as Row[]));
    if (data.length < 1000) break;
  }

  return rows;
}

import "server-only";
import { fileUrl } from "@/lib/storage";
import { supabase } from "@/lib/supabase/server";

export async function listPatientRecords(
  userId: string,
  kind: "prescription" | "report",
  page: number,
) {
  const db = await supabase();
  const { data, error } = await db
    .from("health_records")
    .select("*")
    .eq("user_id", userId)
    .eq("kind", kind)
    .order("created_at", { ascending: false })
    .range((page - 1) * 24, page * 24 - 1);
  if (error) throw new Error(error.message);
  return Promise.all(
    (data || []).map(async (r) => ({
      ...r,
      url: await fileUrl("health-records", r.path),
    })),
  );
}

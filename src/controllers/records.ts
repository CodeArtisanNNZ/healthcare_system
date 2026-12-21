"use server";
import { z } from "zod";
import { revalidatePath } from "next/cache";
import { supabase } from "@/lib/supabase/server";
import { requireUser } from "@/lib/auth";
import { requireMembership } from "@/lib/membership-guard";
import { upload, removeFile } from "@/lib/storage";
import { type ActionState } from "@/lib/form-state";
import { failure, check } from "./support";
export async function uploadRecord(
  _: ActionState,
  form: FormData,
): Promise<ActionState> {
  const user = await requireMembership();
  let path: string | undefined;

  try {
    const kind = z.enum(["prescription", "report"]).parse(form.get("kind"));
    const description = z.string().max(4000).parse(form.get("description"));
    const file = form.get("file");

    if (!(file instanceof File)) throw new Error("Select a file.");

    path = await upload(file, "health-records", user.id);

    const db = await supabase();
    const { error } = await db.from("health_records").insert({
      user_id: user.id,
      kind,
      description,
      path,
      file_name: file.name.slice(0, 250),
    });

    check(error);
  } catch (e) {
    if (path) {
      await removeFile("health-records", path).catch(() => {});
    }
    return failure(e);
  }

  revalidatePath("/patient/prescriptions");
  revalidatePath("/patient/reports");
  return { success: "File uploaded." };
}

export async function deleteRecord(
  _: ActionState,
  form: FormData,
): Promise<ActionState> {
  const user = await requireUser("patient");

  try {
    const id = z.uuid().parse(form.get("id"));
    const db = await supabase();

    const { data, error } = await db
      .from("health_records")
      .select("path")
      .eq("id", id)
      .eq("user_id", user.id)
      .single();

    check(error);

    await removeFile("health-records", data!.path);

    const { error: de } = await db
      .from("health_records")
      .delete()
      .eq("id", id)
      .eq("user_id", user.id);

    check(de);

    revalidatePath("/patient/prescriptions");
    revalidatePath("/patient/reports");
    return { success: "File deleted." };
  } catch (e) {
    return failure(e);
  }
}

"use server";

import { z } from "zod";
import { revalidatePath } from "next/cache";
import { supabase } from "@/lib/supabase/server";
import { requireUser } from "@/lib/auth";
import { upload, removeFile } from "@/lib/storage";
import type { ActionState } from "@/lib/form-state";
import { actionFailure, checkActionError } from "./action-errors";

export async function saveProfile(_: ActionState, form: FormData): Promise<ActionState> {
  const user = await requireUser();
  let newPath: string | undefined;

  try {
    const input = z
      .object({
        full_name: z.string().trim().min(1).max(300),
        phone: z.string().max(100),
        address: z.string().max(4000),
        date_of_birth: z.union([z.iso.date(), z.literal("")]),
        gender: z.enum(["", "Female", "Male", "Other"]),
        blood_group: z.enum(["", "A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-"]),
      })
      .parse(Object.fromEntries(form));

    const file = form.get("avatar");

    if (file instanceof File && file.size) {
      newPath = await upload(file, "avatars", user.id);
    }

    const db = await supabase();

    const { error } = await db
      .from("profiles")
      .update({
        ...input,
        date_of_birth: input.date_of_birth || null,
        ...(newPath ? { avatar_path: newPath } : {}),
      })
      .eq("id", user.id);

    checkActionError(error);
  } catch (e) {
    if (newPath) {
      await removeFile("avatars", newPath).catch(() => {});
    }
    return actionFailure(e);
  }

  if (newPath && user.avatar_path) {
    await removeFile("avatars", user.avatar_path).catch(() => {});
  }

  revalidatePath("/patient/profile");
  return { success: "Profile saved." };
}

export async function uploadRecord(_: ActionState, form: FormData): Promise<ActionState> {
  const user = await requireUser("patient");
  let path: string | undefined;

  try {
    const kind = z.enum(["prescription", "report"]).parse(form.get("kind"));
    const description = z.string().max(4000).parse(form.get("description"));
    const file = form.get("file");

    if (!(file instanceof File)) throw new Error("Select a file.");

    path = await upload(file, "health-records", user.id);

    const db = await supabase();
    const { error } = await db
      .from("health_records")
      .insert({
        user_id: user.id,
        kind,
        description,
        path,
        file_name: file.name.slice(0, 250),
      });

    checkActionError(error);
  } catch (e) {
    if (path) {
      await removeFile("health-records", path).catch(() => {});
    }
    return actionFailure(e);
  }

  revalidatePath("/patient/prescriptions");
  revalidatePath("/patient/reports");
  return { success: "File uploaded." };
}

export async function deleteRecord(_: ActionState, form: FormData): Promise<ActionState> {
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

    checkActionError(error);

    await removeFile("health-records", data!.path);

    const { error: de } = await db
      .from("health_records")
      .delete()
      .eq("id", id)
      .eq("user_id", user.id);

    checkActionError(de);

    revalidatePath("/patient/prescriptions");
    revalidatePath("/patient/reports");
    return { success: "File deleted." };
  } catch (e) {
    return actionFailure(e);
  }
}

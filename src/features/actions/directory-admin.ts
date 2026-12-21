"use server";
import { z } from "zod";
import { revalidatePath } from "next/cache";
import { supabase } from "@/lib/supabase/server";
import { requireUser } from "@/lib/auth";
import { entities, entitySchema } from "@/lib/entities";
import { upload, removeFile } from "@/lib/storage";
import type { ActionState } from "@/lib/form-state";
import { failure, check } from "./shared";

export async function saveEntity(_: ActionState, form: FormData): Promise<ActionState> {
  const user = await requireUser("admin");
  const key = String(form.get("entity"));
  const entity = entities[key];

  if (!entity) return { error: "Unknown resource." };

  let image: string | undefined;
  let oldImage: string | undefined;

  try {
    const values = Object.fromEntries(
      entity.fields.map((f) => [f.key, form.get(f.key) ?? ""]),
    );

    const input = entitySchema(entity).parse(values);
    const id = form.get("id") ? z.uuid().parse(form.get("id")) : null;
    const db = await supabase();

    if (id) {
      const { data, error } = await db
        .from(key)
        .select("*")
        .eq("id", id)
        .single();

      check(error);
      oldImage = data?.image_path;
    }

    const file = form.get("image");

    if (file instanceof File && file.size) {
      image = await upload(file, "directory-images", user.id);
    }

    const privateContact =
      key === "doctors"
        ? { phone: input.phone || null, email: input.email || null }
        : key === "caregivers"
          ? {
              phone: input.phone || null,
              email: input.email || null,
              internal_notes: input.internal_notes || null,
            }
          : null;

    const privateFields =
      key === "caregivers"
        ? ["phone", "email", "internal_notes"]
        : key === "doctors"
          ? ["phone", "email"]
          : [];

    const publicInput =
      privateFields.length
        ? Object.fromEntries(
            Object.entries(input).filter(
              ([field]) => !privateFields.includes(field),
            ),
          )
        : input;

    const row = { ...publicInput, ...(image ? { image_path: image } : {}) };

    const result = id
      ? await db.from(key).update(row).eq("id", id).select("id").single()
      : await db.from(key).insert(row).select("id").single();

    check(result.error);

    if (key === "doctors" && result.data?.id && privateContact) {
      const { error: contactError } = await db
        .from("doctor_private_contacts")
        .upsert(
          { doctor_id: result.data.id, ...privateContact },
          { onConflict: "doctor_id" },
        );
      check(contactError);
    }

    if (key === "caregivers" && result.data?.id && privateContact) {
      const { error: contactError } = await db
        .from("caregiver_private_contacts")
        .upsert(
          { caregiver_id: result.data.id, ...privateContact },
          { onConflict: "caregiver_id" },
        );
      check(contactError);
    }
  } catch (e) {
    if (image) {
      await removeFile("directory-images", image).catch(() => {});
    }
    return failure(e);
  }

  if (image && oldImage) {
    await removeFile("directory-images", oldImage).catch(() => {});
  }

  revalidatePath("/admin/" + key);
  revalidatePath("/" + key);
  return { success: "Saved successfully." };
}

export async function deleteEntity(_: ActionState, form: FormData): Promise<ActionState> {
  await requireUser("admin");

  try {
    const key = String(form.get("entity"));
    if (!entities[key]) throw new Error("Unknown resource.");

    const id = z.uuid().parse(form.get("id"));
    const db = await supabase();

    const { data, error } = await db
      .from(key)
      .delete()
      .eq("id", id)
      .select("*")
      .single();

    check(error);

    if (data?.image_path) {
      await removeFile("directory-images", data.image_path).catch(() => {});
    }

    revalidatePath("/admin/" + key);
    return { success: "Deleted." };
  } catch (e) {
    return failure(e);
  }
}

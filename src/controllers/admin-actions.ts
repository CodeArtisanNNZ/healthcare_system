"use server";

import { z } from "zod";
import { revalidatePath } from "next/cache";
import { supabase } from "@/lib/supabase/server";
import { adminClient } from "@/lib/supabase/admin";
import { requireUser } from "@/lib/auth";
import { entities, entitySchema } from "@/models/entities";
import { upload, removeFile } from "@/lib/storage";
import type { ActionState } from "@/lib/form-state";
import { actionFailure, checkActionError } from "./action-errors";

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

      checkActionError(error);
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

    checkActionError(result.error);

    if (key === "doctors" && result.data?.id && privateContact) {
      const { error: contactError } = await db
        .from("doctor_private_contacts")
        .upsert(
          { doctor_id: result.data.id, ...privateContact },
          { onConflict: "doctor_id" },
        );
      checkActionError(contactError);
    }

    if (key === "caregivers" && result.data?.id && privateContact) {
      const { error: contactError } = await db
        .from("caregiver_private_contacts")
        .upsert(
          { caregiver_id: result.data.id, ...privateContact },
          { onConflict: "caregiver_id" },
        );
      checkActionError(contactError);
    }
  } catch (e) {
    if (image) {
      await removeFile("directory-images", image).catch(() => {});
    }
    return actionFailure(e);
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

    checkActionError(error);

    if (data?.image_path) {
      await removeFile("directory-images", data.image_path).catch(() => {});
    }

    revalidatePath("/admin/" + key);
    return { success: "Deleted." };
  } catch (e) {
    return actionFailure(e);
  }
}

export async function manageUser(_: ActionState, form: FormData): Promise<ActionState> {
  const admin = await requireUser("admin");

  try {
    const id = z.uuid().parse(form.get("id"));
    const operation = z.enum(["update", "delete"]).parse(form.get("operation"));

    if (id === admin.id) {
      throw new Error(
        "Use My profile to update yourself. Administrators cannot change their own role or delete themselves here.",
      );
    }

    const db = adminClient();

    if (operation === "delete") {
      const { data: shared, error: sharedError } = await db.storage
        .from("directory-images")
        .list(id, { limit: 1 });

      checkActionError(sharedError);

      if (shared?.length) {
        throw new Error(
          "This account owns directory images. Set it to Inactive, or transfer its shared images before deleting it.",
        );
      }

      for (const bucket of ["health-records", "avatars"]) {
        for (;;) {
          const { data, error } = await db.storage
            .from(bucket)
            .list(id, { limit: 100 });

          checkActionError(error);

          if (!data?.length) break;

          const { error: de } = await db.storage
            .from(bucket)
            .remove(data.map((f) => `${id}/${f.name}`));

          checkActionError(de);
        }
      }

      const { error } = await db.auth.admin.deleteUser(id);
      checkActionError(error);
    } else {
      const input = z
        .object({
          full_name: z.string().trim().min(1).max(300),
          email: z.email(),
          phone: z.string().max(100),
          address: z.string().max(4000),
          role: z.enum(["patient", "doctor", "admin"]),
          status: z.enum(["Active", "Inactive"]),
          password: z.union([z.string().min(8).max(128), z.literal("")]),
        })
        .parse(
          Object.fromEntries(
            [
              "full_name",
              "email",
              "phone",
              "address",
              "role",
              "status",
              "password",
            ].map((k) => [k, form.get(k) ?? ""]),
          ),
        );

      const { error } = await db.auth.admin.updateUserById(id, {
        email: input.email,
        ...(input.password ? { password: input.password } : {}),
        ban_duration: input.status === "Inactive" ? "876000h" : "none",
      });

      checkActionError(error);

      const { error: pe } = await db
        .from("profiles")
        .update({
          full_name: input.full_name,
          phone: input.phone,
          address: input.address,
          role: input.role,
          status: input.status,
        })
        .eq("id", id);

      checkActionError(pe);
    }

    revalidatePath("/admin/users");

    return {
      success: operation === "delete" ? "Account deleted." : "Account saved.",
    };
  } catch (e) {
    return actionFailure(e);
  }
}

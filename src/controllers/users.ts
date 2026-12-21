"use server";
import { z } from "zod";
import { revalidatePath } from "next/cache";
import { adminClient } from "@/lib/supabase/admin";
import { requireUser } from "@/lib/auth";
import { type ActionState } from "@/lib/form-state";
import { failure, check } from "./support";
export async function manageUser(
  _: ActionState,
  form: FormData,
): Promise<ActionState> {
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

      check(sharedError);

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

          check(error);

          if (!data?.length) break;

          const { error: de } = await db.storage
            .from(bucket)
            .remove(data.map((f) => `${id}/${f.name}`));

          check(de);
        }
      }

      const { error } = await db.auth.admin.deleteUser(id);
      check(error);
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

      check(error);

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

      check(pe);
    }

    revalidatePath("/admin/users");

    return {
      success: operation === "delete" ? "Account deleted." : "Account saved.",
    };
  } catch (e) {
    return failure(e);
  }
}

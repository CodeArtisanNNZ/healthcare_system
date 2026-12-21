"use server";
import { z } from "zod";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { supabase } from "@/lib/supabase/server";
import { requireUser } from "@/lib/auth";
import { upload, removeFile } from "@/lib/storage";
import { type ActionState } from "@/lib/form-state";
import { failure, check, site } from "./support";
export async function logout() {
  const db = await supabase();
  await db.auth.signOut();
  redirect("/login");
}

export async function resetPassword(
  _: ActionState,
  form: FormData,
): Promise<ActionState> {
  try {
    const email = z.email().parse(form.get("email"));
    const db = await supabase();
    const { error } = await db.auth.resetPasswordForEmail(email, {
      redirectTo: site() + "/auth/callback?next=/reset-password",
    });

    check(error);

    return {
      success:
        "If this email has an account, a reset link will arrive shortly.",
    };
  } catch (e) {
    return failure(e);
  }
}

export async function updatePassword(
  _: ActionState,
  form: FormData,
): Promise<ActionState> {
  await requireUser();

  try {
    const password = z.string().min(8).max(128).parse(form.get("password"));
    const db = await supabase();
    const { error } = await db.auth.updateUser({ password });
    check(error);
    return { success: "Password updated." };
  } catch (e) {
    return failure(e);
  }
}

export async function saveProfile(
  _: ActionState,
  form: FormData,
): Promise<ActionState> {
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
        blood_group: z.enum([
          "",
          "A+",
          "A-",
          "B+",
          "B-",
          "AB+",
          "AB-",
          "O+",
          "O-",
        ]),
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

    check(error);
  } catch (e) {
    if (newPath) {
      await removeFile("avatars", newPath).catch(() => {});
    }
    return failure(e);
  }

  if (newPath && user.avatar_path) {
    await removeFile("avatars", user.avatar_path).catch(() => {});
  }

  revalidatePath("/patient/profile");
  return { success: "Profile saved." };
}

export async function changeEmail(
  _: ActionState,
  form: FormData,
): Promise<ActionState> {
  await requireUser();

  try {
    const email = z.email().parse(form.get("email"));
    const db = await supabase();

    const { error } = await db.auth.updateUser(
      { email },
      { emailRedirectTo: site() + "/auth/callback" },
    );

    check(error);
    return { success: "Check your email to confirm the email change." };
  } catch (e) {
    return failure(e);
  }
}

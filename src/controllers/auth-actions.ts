"use server";

import { z } from "zod";
import { redirect } from "next/navigation";
import { supabase } from "@/lib/supabase/server";
import { requireUser } from "@/lib/auth";
import type { ActionState } from "@/lib/form-state";
import { actionFailure, checkActionError } from "./action-errors";

function site() {
  return (process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000").replace(
    /\/$/,
    "",
  );
}

export async function logout() {
  const db = await supabase();
  await db.auth.signOut();
  redirect("/login");
}

export async function resetPassword(_: ActionState, form: FormData): Promise<ActionState> {
  try {
    const email = z.email().parse(form.get("email"));
    const db = await supabase();
    const { error } = await db.auth.resetPasswordForEmail(email, {
      redirectTo: site() + "/auth/callback?next=/reset-password",
    });

    checkActionError(error);

    return {
      success: "If this email has an account, a reset link will arrive shortly.",
    };
  } catch (e) {
    return actionFailure(e);
  }
}

export async function updatePassword(_: ActionState, form: FormData): Promise<ActionState> {
  await requireUser();

  try {
    const password = z.string().min(8).max(128).parse(form.get("password"));
    const db = await supabase();
    const { error } = await db.auth.updateUser({ password });
    checkActionError(error);
    return { success: "Password updated." };
  } catch (e) {
    return actionFailure(e);
  }
}

export async function changeEmail(_: ActionState, form: FormData): Promise<ActionState> {
  await requireUser();

  try {
    const email = z.email().parse(form.get("email"));
    const db = await supabase();

    const { error } = await db.auth.updateUser(
      { email },
      { emailRedirectTo: site() + "/auth/callback" },
    );

    checkActionError(error);
    return { success: "Check your email to confirm the email change." };
  } catch (e) {
    return actionFailure(e);
  }
}

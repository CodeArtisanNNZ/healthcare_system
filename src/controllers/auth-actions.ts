"use server";

import { z } from "zod";
import { redirect } from "next/navigation";
import { supabase } from "@/lib/supabase/server";
import { createPatientAccount } from "@/lib/public-registration";
import { requireUser } from "@/lib/auth";
import type { ActionState } from "@/lib/form-state";
import { actionFailure, checkActionError } from "./action-errors";

const credentials = z.object({
  email: z.email(),
  password: z.string().min(8).max(128),
});

function site() {
  return (process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000").replace(
    /\/$/,
    "",
  );
}

export async function login(_: ActionState, form: FormData): Promise<ActionState> {
  try {
    const input = credentials.parse(Object.fromEntries(form));
    const db = await supabase();
    const { error } = await db.auth.signInWithPassword(input);
    checkActionError(error);

    const {
      data: { user },
    } = await db.auth.getUser();

    const { data: profile, error: pe } = await db
      .from("profiles")
      .select("status")
      .eq("id", user!.id)
      .single();

    checkActionError(pe);

    if (profile?.status !== "Active") {
      await db.auth.signOut();
      return { error: "Your account is inactive. Contact the administrator." };
    }
  } catch (e) {
    return actionFailure(e);
  }

  redirect("/dashboard");
}

export async function register(_: ActionState, form: FormData): Promise<ActionState> {
  try {
    const input = credentials
      .extend({
        full_name: z.string().trim().min(1).max(300),
        phone: z.string().max(100),
        address: z.string().max(4000),
      })
      .parse(Object.fromEntries(form));

    const result = await createPatientAccount(input);

    if (result.status === "exists") {
      return {
        error: "An account already exists for this email. Sign in or reset the password.",
      };
    }

    if (result.status === "created") {
      return {
        success: "Account created. Sign in with the same email and password.",
      };
    }
  } catch (e) {
    return actionFailure(e);
  }

  redirect("/dashboard");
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

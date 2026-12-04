import { z } from "zod";
import type { ActionState } from "@/lib/form-state";

export function actionFailure(e: unknown): ActionState {
  return {
    error:
      e instanceof z.ZodError
        ? e.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ")
        : e instanceof Error
          ? e.message
          : "The request could not be completed.",
  };
}

export function checkActionError(error: { message: string } | null) {
  if (error) throw new Error(error.message);
}

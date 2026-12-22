import { z } from "zod";

export const errorCategorySchema = z.enum([
  "invalid-input", "unsupported-input", "knowledge-provider-failure", "search-failure",
  "safety-engine-failure", "rule-engine-failure", "configuration-error",
  "timeout", "internal-error",
]);
export type ErrorCategory = z.infer<typeof errorCategorySchema>;

/** Only fixed codes may cross a component boundary. Never interpolate raw errors. */
export class BrainError extends Error {
  constructor(readonly category: ErrorCategory) {
    super(category);
    this.name = "BrainError";
  }
}

export function safeErrorCategory(error: unknown, fallback: ErrorCategory): ErrorCategory {
  if (error instanceof BrainError) {
    const parsed = errorCategorySchema.safeParse(error.category);
    if (parsed.success) return parsed.data;
  }
  return fallback;
}

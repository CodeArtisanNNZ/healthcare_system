import "server-only";
import { z } from "zod";
import { type ActionState } from "@/lib/form-state";
export function failure(e: unknown): ActionState {
  return {
    error:
      e instanceof z.ZodError
        ? e.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ")
        : e instanceof Error
          ? e.message
          : "The request could not be completed.",
  };
}

export function check(error: { message: string } | null) {
  if (error)
    throw new Error(
      "Unable to save changes. Check your details and try again.",
    );
}

export function locationMatches(location: unknown, area: string) {
  const clean = (value: unknown) =>
    String(value || "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, " ")
      .trim();
  const doctorLocation = clean(location);
  const selectedArea = clean(area);
  return Boolean(
    doctorLocation &&
    selectedArea &&
    (doctorLocation.includes(selectedArea) ||
      selectedArea.includes(doctorLocation)),
  );
}

export function site() {
  return (process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000").replace(
    /\/$/,
    "",
  );
}

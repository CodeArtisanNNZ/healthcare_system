import { healthcareLocations } from "@/lib/locations";
import type { ResultDetail } from "./contracts";

export function text(value: unknown) {
  return value === null || value === undefined ? "" : String(value).trim();
}

export function detail(label: string, value: unknown): ResultDetail | null {
  const cleaned = text(value);
  return cleaned ? { label, value: cleaned } : null;
}

export function compact(items: Array<ResultDetail | null>) {
  return items.filter((item): item is ResultDetail => Boolean(item));
}

export function canonicalLocation(value: string) {
  if (!value) return "";

  return (
    healthcareLocations.find(
      (item) => item.toLowerCase() === value.trim().toLowerCase(),
    ) || ""
  );
}

export function normalize(value: string) {
  return value
    .toLowerCase()
    .replace(/[.,/#!$%^&*;:{}=\-_\`~()?]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

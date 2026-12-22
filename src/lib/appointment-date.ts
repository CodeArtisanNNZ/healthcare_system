import { z } from "zod";

/** Same Bangladesh calendar-day rule for the appointment form and server. */
export function minimumAppointmentDate(now: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Dhaka", year: "numeric", month: "2-digit", day: "2-digit",
  }).formatToParts(now);
  const part = (name: Intl.DateTimeFormatPartTypes) => Number(parts.find(p => p.type === name)?.value);
  const tomorrow = new Date(Date.UTC(part("year"), part("month") - 1, part("day") + 1));
  return tomorrow.toISOString().slice(0, 10);
}

export function isAppointmentDateAllowed(value: string, now: Date = new Date()): boolean {
  return z.iso.date().safeParse(value).success && value >= minimumAppointmentDate(now);
}

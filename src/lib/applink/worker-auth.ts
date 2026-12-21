import { createHash, timingSafeEqual } from "node:crypto";

/** A separate internal worker credential, never an AppLink credential. */
export function canDrainSms(request: Request, token: string | undefined, enabled: boolean) {
  if (!enabled || !token || !/^[A-Za-z0-9_-]{32,256}$/.test(token) ||
      request.method !== "POST" || new URL(request.url).protocol !== "https:") return false;
  const wire = request.headers.get("authorization") || "";
  const given = /^Bearer ([A-Za-z0-9_-]{32,256})$/.exec(wire)?.[1];
  if (!given) return false;
  const hash = (value: string) => createHash("sha256").update(value).digest();
  return timingSafeEqual(hash(given), hash(token));
}

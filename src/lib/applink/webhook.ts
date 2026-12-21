import { createHash, timingSafeEqual } from "node:crypto";
import { providerId, record, status } from "./protocol";

const digest = (text: string) => createHash("sha256").update(text).digest();
type ReadyWebhook = { appId: string; password: string };

export function validateSubscriptionNotice(input: unknown, expected: ReadyWebhook) {
  const body = record(input);
  const pass = typeof body?.password === "string" ? body.password : "";
  if (body?.applicationId !== expected.appId || !timingSafeEqual(digest(expected.password), digest(pass)))
    return { ok: false as const, reason: "authentication" as const };
  const subscriber = providerId(body.subscriberId);
  const reported = status(body.status);
  const sentAt = body.timeStamp, frequency = body.frequency;
  if (!subscriber || reported === "UNKNOWN" || typeof sentAt !== "string" ||
      !/^\d{10}(?:\d{4})?$/.test(sentAt) || typeof frequency !== "string" ||
      !["daily","weekly","monthly","yearly"].includes(frequency) ||
      typeof body.version !== "string" || !/^\d{1,2}\.\d{1,2}$/.test(body.version))
    return { ok: false as const, reason: "format" as const };
  const eventKey = digest(JSON.stringify([expected.appId, subscriber, sentAt, reported, frequency])).toString("hex");
  // Deliberately return no claimed subscription status or credentials.
  return { ok: true as const, eventKey, subscriber };
}

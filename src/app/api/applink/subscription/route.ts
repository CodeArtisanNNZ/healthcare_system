import { NextResponse } from "next/server";
import { adminClient } from "@/lib/supabase/admin";
import { billingConfig } from "@/lib/applink/config";
import { record } from "@/lib/applink/protocol";
import { validateSubscriptionNotice } from "@/lib/applink/webhook";

export const runtime = "nodejs";
const reply = (http: number, statusCode: string, statusDetail: string) =>
  NextResponse.json({ statusCode, statusDetail }, { status: http, headers: { "Cache-Control": "no-store" } });

async function boundedJson(request: Request) {
  const reader = request.body?.getReader();
  if (!reader) return null;
  let bytes = 0;
  let text = "";
  const decoder = new TextDecoder("utf-8", { fatal: true });
  try {
    for (;;) {
      const part = await reader.read();
      if (part.done) return record(JSON.parse(text + decoder.decode()));
      bytes += part.value.length;
      if (bytes > 4096) { await reader.cancel(); return null; }
      text += decoder.decode(part.value, { stream: true });
    }
  } catch { return null; }
}

export async function POST(request: Request) {
  const config = billingConfig();
  if (!config || process.env.APPLINK_SUBSCRIPTION_WEBHOOK_ENABLED !== "true")
    return reply(503, "E1601", "Subscription notifications unavailable");
  if (new URL(request.url).protocol !== "https:" || !/^application\/json\b/i.test(request.headers.get("Content-Type") || ""))
    return reply(400, "E1312", "Expected HTTPS JSON");
  const notice = validateSubscriptionNotice(await boundedJson(request), config);
  if (!notice.ok) return notice.reason === "authentication"
    ? reply(401, "E1313", "Authentication failed")
    : reply(400, "E1312", "Invalid notification");

  // The authenticated notification only invalidates an authoritative status
  // check. Neither its status nor its clock can directly grant entitlement.
  try {
    const { data, error } = await adminClient().rpc("applink_store_callback", { p_event_key: notice.eventKey, p_subscriber: notice.subscriber });
    if (error || !["received","unmatched","duplicate"].includes(data)) return reply(503, "E1601", "Notification not recorded");
    return reply(200, "S1000", "Notification recorded");
  } catch {
    return reply(503, "E1601", "Notification not recorded");
  }
}

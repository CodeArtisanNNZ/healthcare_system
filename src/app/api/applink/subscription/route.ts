import { NextResponse } from "next/server";
import { callbackAuthorized } from "@/lib/applink";
import { adminClient } from "@/lib/supabase/admin";

export async function POST(request: Request) {
  try {
    const body = await request.json();
    if (!body || !callbackAuthorized(body))
      return NextResponse.json(
        { statusCode: "E1313", statusDetail: "Authentication failed" },
        { status: 401 },
      );
    if (
      typeof body.subscriberId !== "string" ||
      !/^tel:8801\d{9}$/.test(body.subscriberId)
    )
      return NextResponse.json(
        { statusCode: "E1312", statusDetail: "Invalid subscriber" },
        { status: 400 },
      );
    // Invalidate cached access; never grant access from a notification, including stale/replayed callbacks.
    const { error } = await adminClient()
      .from("applink_memberships")
      .update({ checked_at: null, status: "UNKNOWN" })
      .eq("subscriber_id", body.subscriberId);
    if (error) throw error;
    return NextResponse.json({
      statusCode: "S1000",
      statusDetail: "Processed",
    });
  } catch {
    return NextResponse.json(
      { statusCode: "E1601", statusDetail: "Unable to process" },
      { status: 503 },
    );
  }
}

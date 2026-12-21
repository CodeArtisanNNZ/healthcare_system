import type { NextRequest } from "next/server";
import { handleAssistantRequest } from "@/features/assistant/service";

export const runtime = "nodejs";

export async function POST(request: NextRequest) {
  return handleAssistantRequest(request);
}

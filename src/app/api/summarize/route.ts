import { NextRequest } from "next/server";
import { proxyToBackend } from "@/lib/api-helper";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  return proxyToBackend(req, "/api/summarize", { timeoutMs: 90000 });
}

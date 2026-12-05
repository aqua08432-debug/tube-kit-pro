import { NextRequest } from "next/server";
import { proxyFileToBackend } from "@/lib/api-helper";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  return proxyFileToBackend(req, "/api/remove-background");
}

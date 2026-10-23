import { NextRequest } from "next/server";
import { proxyFileToBackend } from "@/lib/api-helper";
export const runtime = "nodejs";
export async function POST(req: NextRequest) {
  return proxyFileToBackend(req, "/api/pdf/page-numbers");
}

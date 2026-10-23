import { NextRequest } from "next/server";
import { proxyToBackend } from "@/lib/api-helper";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest, { params }: { params: { slug: string[] } }) {
  const path = `/api/audio/${(params.slug || []).join("/")}`;
  return proxyToBackend(req, path);
}

export async function POST(req: NextRequest, { params }: { params: { slug: string[] } }) {
  const path = `/api/audio/${(params.slug || []).join("/")}`;
  return proxyToBackend(req, path);
}

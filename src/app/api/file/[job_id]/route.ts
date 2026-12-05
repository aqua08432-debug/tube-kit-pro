import { NextRequest } from "next/server";
import { proxyToBackend } from "@/lib/api-helper";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest, { params }: { params: { job_id: string } }) {
  return proxyToBackend(req, `/api/file/${params.job_id}`);
}

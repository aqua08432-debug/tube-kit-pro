import { NextRequest, NextResponse } from "next/server";

const CONFIGURED_BACKEND_URL = (process.env.BACKEND_URL || "").trim().replace(/\/+$/, "");

function resolveBackendTarget(req: NextRequest, endpoint: string): string {
  const cleanEndpoint = endpoint.startsWith("/") ? endpoint : `/${endpoint}`;

  if (CONFIGURED_BACKEND_URL) {
    const search = req.nextUrl.search || "";
    return `${CONFIGURED_BACKEND_URL}${cleanEndpoint}${search}`;
  }

  // On Vercel without an external BACKEND_URL, dispatch to the co-deployed Python
  // serverless function at /api/index using `_route` so FastAPI handles `/api/*`.
  if (process.env.VERCEL) {
    const origin =
      req.nextUrl.origin && !req.nextUrl.origin.includes("localhost")
        ? req.nextUrl.origin.replace(/\/+$/, "")
        : process.env.VERCEL_URL
          ? `https://${process.env.VERCEL_URL.replace(/^https?:\/\//, "").replace(/\/+$/, "")}`
          : "";

    if (origin) {
      const params = new URLSearchParams(req.nextUrl.searchParams);
      params.set("_route", cleanEndpoint);
      return `${origin}/api/index?${params.toString()}`;
    }
  }

  const search = req.nextUrl.search || "";
  return `http://127.0.0.1:8000${cleanEndpoint}${search}`;
}

function offlineErrorMessage(fileTool = false): string {
  if (process.env.VERCEL && !CONFIGURED_BACKEND_URL) {
    return fileTool
      ? "Serverless file processor unavailable or request exceeded Vercel limits."
      : "Serverless Python backend unavailable or timed out.";
  }
  return fileTool
    ? "Backend offline. Run 'python server.py' in the terminal to enable file tools."
    : "Backend offline. Please run 'python server.py' in the project root.";
}

export async function proxyToBackend(
  req: NextRequest,
  endpoint: string,
  options?: { timeoutMs?: number }
) {
  try {
    const method = req.method;
    const headers: Record<string, string> = {};
    const authHeader = req.headers.get("authorization");
    if (authHeader) headers["Authorization"] = authHeader;

    let body: BodyInit | undefined = undefined;
    const contentType = req.headers.get("content-type") || "";
    const isMultipart = contentType.includes("multipart/form-data");

    if (method !== "GET" && method !== "HEAD") {
      if (isMultipart) {
        headers["Content-Type"] = contentType;
        body = req.body as BodyInit;
      } else {
        headers["Content-Type"] = "application/json";
        let jsonBody: unknown;
        try {
          jsonBody = await req.json();
        } catch {
          return NextResponse.json({ error: "Invalid JSON request body." }, { status: 400 });
        }
        body = JSON.stringify(jsonBody);
      }
    }

    const targetUrl = resolveBackendTarget(req, endpoint);
    const fetchInit: RequestInit & { duplex?: "half" } = {
      method,
      headers,
      body,
      cache: "no-store",
      ...(options?.timeoutMs ? { signal: AbortSignal.timeout(options.timeoutMs) } : {}),
    };
    if (isMultipart && body) {
      fetchInit.duplex = "half";
    }

    const res = await fetch(targetUrl, fetchInit);
    const resContentType = res.headers.get("content-type") || "";

    if (resContentType.includes("application/json")) {
      const data = await res.json();
      if (!res.ok && data.detail && !data.error) {
        data.error = data.detail;
      }
      return NextResponse.json(data, { status: res.status });
    }

    const buf = await res.arrayBuffer();
    return new NextResponse(buf, {
      status: res.status,
      headers: {
        "Content-Type": resContentType || "application/octet-stream",
        ...(res.headers.get("content-disposition")
          ? { "Content-Disposition": res.headers.get("content-disposition")! }
          : {}),
      },
    });
  } catch (error: unknown) {
    console.error(`Proxy error for ${endpoint}:`, error);
    return NextResponse.json(
      { error: offlineErrorMessage(false) },
      { status: 503 }
    );
  }
}

export async function proxyFileToBackend(req: NextRequest, endpoint: string) {
  try {
    const contentType = req.headers.get("content-type") || "";
    const targetUrl = resolveBackendTarget(req, endpoint);

    const res = await fetch(targetUrl, {
      method: "POST",
      headers: { "Content-Type": contentType },
      body: req.body,
      // @ts-expect-error - required by undici/Node fetch when streaming a request body
      duplex: "half",
    });

    if (!res.ok) {
      let detail = "Request failed";
      try {
        const errJson = await res.json();
        detail = errJson.detail || errJson.error || detail;
      } catch {
        // ignore JSON parse error
      }
      return NextResponse.json({ error: detail, detail }, { status: res.status });
    }

    const resContentType = res.headers.get("content-type") || "";
    if (resContentType.includes("application/json")) {
      const data = await res.json();
      return NextResponse.json(data, { status: res.status });
    }

    const buf = await res.arrayBuffer();
    return new NextResponse(buf, {
      status: res.status,
      headers: {
        "Content-Type": resContentType || "application/octet-stream",
        "Content-Disposition": res.headers.get("content-disposition") || "attachment",
      },
    });
  } catch (error: unknown) {
    console.error(`File proxy error for ${endpoint}:`, error);
    return NextResponse.json(
      { error: offlineErrorMessage(true) },
      { status: 503 }
    );
  }
}

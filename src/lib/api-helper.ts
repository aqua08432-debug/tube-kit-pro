import { NextRequest, NextResponse } from "next/server";

export const BACKEND_URL = (process.env.BACKEND_URL || "http://localhost:8000").replace(/\/+$/, "");

export async function proxyToBackend(req: NextRequest, endpoint: string) {
  try {
    const method = req.method;
    const headers: Record<string, string> = {};
    const authHeader = req.headers.get("authorization");
    if (authHeader) headers["Authorization"] = authHeader;

    let body: BodyInit | undefined = undefined;
    const contentType = req.headers.get("content-type") || "";

    if (method !== "GET" && method !== "HEAD") {
      if (contentType.includes("multipart/form-data")) {
        const formData = await req.formData();
        body = formData;
      } else {
        headers["Content-Type"] = "application/json";
        const jsonBody = await req.json();
        body = JSON.stringify(jsonBody);
      }
    }

    const search = req.nextUrl.search || "";
    const targetUrl = `${BACKEND_URL}${endpoint}${search}`;

    const res = await fetch(targetUrl, {
      method,
      headers,
      body,
      cache: "no-store",
    });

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
      { error: "Backend offline. Please run 'python server.py' in the project root." },
      { status: 503 }
    );
  }
}

export async function proxyFileToBackend(req: NextRequest, endpoint: string) {
  try {
    const contentType = req.headers.get("content-type") || "";
    const targetUrl = `${BACKEND_URL}${endpoint}`;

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

    const buf = await res.arrayBuffer();
    return new NextResponse(buf, {
      status: res.status,
      headers: {
        "Content-Type": res.headers.get("content-type") || "application/octet-stream",
        "Content-Disposition": res.headers.get("content-disposition") || "attachment",
      },
    });
  } catch (error: unknown) {
    console.error(`File proxy error for ${endpoint}:`, error);
    return NextResponse.json(
      { error: "Backend offline. Run 'python server.py' in the terminal to enable file tools." },
      { status: 503 }
    );
  }
}

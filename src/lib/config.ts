// API Configuration for TubeKit Pro
// Supports Next.js route handlers (/api/*), local Python backend (:8000), and external API_BASE_URL for mobile/Capacitor

export const API_BASE_URL = (process.env.NEXT_PUBLIC_API_BASE_URL || "").replace(/\/+$/, "");

export const IS_NATIVE =
  typeof window !== "undefined" && (window as unknown as Record<string, unknown>).Capacitor !== undefined;

/**
 * Normalize an endpoint so `/analyze`, `analyze`, or `/api/analyze`
 * always resolves to `/api/analyze` (or `${API_BASE_URL}/api/analyze`).
 * Never produces double `/api/api/...`.
 */
export function getApiUrl(endpoint: string): string {
  const trimmed = (endpoint || "").trim();
  const withoutApi = trimmed.replace(/^\/?(?:api\/)+/i, "");
  const clean = withoutApi.startsWith("/") ? withoutApi : `/${withoutApi}`;
  return `${API_BASE_URL}/api${clean}`;
}

export async function apiFetch(endpoint: string, options: RequestInit = {}): Promise<Response> {
  const url = getApiUrl(endpoint);
  const isFormData = typeof FormData !== "undefined" && options.body instanceof FormData;

  const headers = new Headers(options.headers || {});
  if (!isFormData && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }

  return fetch(url, {
    ...options,
    headers,
  });
}

/** Read a query-string param from the current URL (client-side only). */
export function getQueryParam(key: string): string {
  if (typeof window === "undefined") return "";
  return new URLSearchParams(window.location.search).get(key) ?? "";
}

/**
 * Full polling download flow shared across all YouTube tool pages.
 * Calls /api/download, polls /api/status/{id}, returns file URL.
 */
export async function startDownloadAndPoll(
  payload: Record<string, unknown>,
  onProgress: (p: number) => void
): Promise<{ jobId: string; filename: string }> {
  const res = await apiFetch("/download", {
    method: "POST",
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.detail || data.error || "Download failed");

  const jobId: string = data.job_id;
  onProgress(10);

  return new Promise((resolve, reject) => {
    let polls = 0;
    const MAX = 180;
    const timer = setInterval(async () => {
      polls++;
      try {
        const statusRes = await apiFetch(`/status/${jobId}?t=${Date.now()}`, { cache: "no-store" });
        const s = await statusRes.json();

        if (typeof s.progress === "number" && s.progress > 0) {
          onProgress(Math.min(95, s.progress));
        }

        if (s.status === "complete") {
          clearInterval(timer);
          onProgress(100);
          resolve({ jobId, filename: s.filename });
        } else if (s.status === "error") {
          clearInterval(timer);
          reject(new Error(s.error || s.detail || "Download failed"));
        } else if (polls >= MAX) {
          clearInterval(timer);
          reject(new Error("Download timed out. Try a shorter video."));
        }
      } catch {
        if (polls >= MAX) {
          clearInterval(timer);
          reject(new Error("Connection lost during download."));
        }
      }
    }, 1500);
  });
}

/** Trigger browser save-file dialog. */
export function saveFile(jobId: string, filename: string) {
  const a = document.createElement("a");
  a.href = getApiUrl(`/file/${jobId}`);
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
}

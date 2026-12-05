"""
TubeKit Pro — Vercel Serverless Entry Point
Re-exports the unified FastAPI application from server.py so local and serverless deployments
share the exact same routes, validation, and business logic.

Supports optional `_route` query parameter (or `x-tubekit-route` header) so Next.js App Router
API handlers on Vercel can internally dispatch `/api/*` requests directly to this Python
serverless function when no external `BACKEND_URL` is configured.
"""
import sys
from pathlib import Path
from urllib.parse import parse_qsl, urlencode

ROOT_DIR = Path(__file__).resolve().parent.parent
if str(ROOT_DIR) not in sys.path:
    sys.path.insert(0, str(ROOT_DIR))

from server import app as fastapi_app  # noqa: E402


class VercelRouteDispatchApp:
    """ASGI wrapper that restores the target `/api/...` path when invoked via `/api/index`."""

    def __init__(self, inner_app):
        self.inner_app = inner_app

    async def __call__(self, scope, receive, send):
        if scope.get("type") == "http":
            query_bytes = scope.get("query_string") or b""
            target_route = ""

            if query_bytes:
                pairs = parse_qsl(query_bytes.decode("utf-8", errors="ignore"), keep_blank_values=True)
                filtered = []
                for key, val in pairs:
                    if key == "_route" and not target_route:
                        target_route = val.strip()
                    else:
                        filtered.append((key, val))
                if target_route:
                    scope = dict(scope)
                    scope["query_string"] = urlencode(filtered).encode("utf-8")

            if not target_route:
                for hdr_name, hdr_val in scope.get("headers") or []:
                    if hdr_name.lower() == b"x-tubekit-route":
                        target_route = hdr_val.decode("utf-8", errors="ignore").strip()
                        break

            if target_route.startswith("/api/") and ".." not in target_route:
                scope = dict(scope)
                scope["path"] = target_route
                scope["raw_path"] = target_route.encode("utf-8")

        await self.inner_app(scope, receive, send)


app = VercelRouteDispatchApp(fastapi_app)
handler = app

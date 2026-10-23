"""
TubeKit Pro — Vercel Serverless Entry Point
Re-exports the unified FastAPI application from server.py so local and serverless deployments
share the exact same routes, validation, and business logic.
"""
import sys
from pathlib import Path

ROOT_DIR = Path(__file__).resolve().parent.parent
if str(ROOT_DIR) not in sys.path:
    sys.path.insert(0, str(ROOT_DIR))

from server import app

# Vercel Python runtime looks for `app` or `handler`
handler = app

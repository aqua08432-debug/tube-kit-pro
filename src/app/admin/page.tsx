"use client";
import { useState, useEffect, useCallback } from "react";
import { Activity, Clock, XCircle, RefreshCw, Zap, Server, Key, ShieldCheck, AlertTriangle } from "lucide-react";

export default function AdminPage() {
  const [auth, setAuth] = useState(false);
  const [token, setToken] = useState<string | null>(null);
  const [pass, setPass] = useState("");
  const [passErr, setPassErr] = useState("");
  const [authLoading, setAuthLoading] = useState(false);
  const [health, setHealth] = useState<any>(null);
  const [adminStatus, setAdminStatus] = useState<any>(null);
  const [loading, setLoading] = useState(false);
  const [lastRefresh, setLastRefresh] = useState<Date | null>(null);

  const fetchStatus = useCallback(async (currentToken?: string | null) => {
    setLoading(true);
    try {
      const hRes = await fetch("/api/health");
      if (hRes.ok) {
        setHealth(await hRes.json());
      } else {
        setHealth(null);
      }
      const tk = currentToken ?? token;
      if (tk) {
        const vRes = await fetch("/api/admin/verify", {
          headers: { Authorization: `Bearer ${tk}` },
        });
        if (vRes.ok) {
          setAdminStatus(await vRes.json());
        } else if (vRes.status === 401) {
          setAuth(false);
          setToken(null);
        }
      }
    } catch {
      setHealth(null);
    } finally {
      setLoading(false);
      setLastRefresh(new Date());
    }
  }, [token]);

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault();
    if (!pass.trim()) return;
    setAuthLoading(true);
    setPassErr("");
    try {
      const res = await fetch("/api/admin/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password: pass }),
      });
      const data = await res.json();
      if (!res.ok) {
        setPassErr(data.error || "Authentication failed");
      } else {
        setToken(data.token);
        setAuth(true);
        setPass("");
        fetchStatus(data.token);
      }
    } catch (err: any) {
      setPassErr(err.message || "Unable to connect to authentication server");
    } finally {
      setAuthLoading(false);
    }
  }

  useEffect(() => {
    if (auth && token) {
      fetchStatus(token);
      const t = setInterval(() => fetchStatus(token), 15000);
      return () => clearInterval(t);
    }
  }, [auth, token, fetchStatus]);

  if (!auth) return (
    <div style={{ minHeight: "100vh", background: "#0A0A0A", display: "flex", alignItems: "center", justifyContent: "center", padding: "20px" }}>
      <div className="glass-card p-8" style={{ width: "100%", maxWidth: "400px" }}>
        <div className="flex items-center gap-3 mb-6">
          <div style={{ width: "40px", height: "40px", borderRadius: "10px", background: "linear-gradient(135deg,#FF2D2D,#FF6B35)", display: "flex", alignItems: "center", justifyContent: "center", fontFamily: "'Sora',sans-serif", fontWeight: 800, fontSize: "14px", color: "#fff" }}>TK</div>
          <div>
            <h1 style={{ fontFamily: "'Sora',sans-serif", fontWeight: 700, fontSize: "18px", color: "#fff" }}>Admin Console</h1>
            <p style={{ fontSize: "12px", color: "#606060" }}>Server-Side Protected Access</p>
          </div>
        </div>
        <form onSubmit={handleLogin}>
          <label style={{ fontSize: "12px", color: "#606060", display: "block", marginBottom: "6px", textTransform: "uppercase", letterSpacing: "0.06em" }}>Administrator Password</label>
          <input
            type="password"
            value={pass}
            onChange={e => setPass(e.target.value)}
            placeholder="Enter ADMIN_PASSWORD..."
            className="input-field w-full"
            style={{ marginBottom: "12px", height: "46px" }}
            autoFocus
          />
          {passErr && (
            <div className="p-3 rounded-lg mb-3 flex items-start gap-2" style={{ background: "rgba(255,45,45,0.08)", border: "1px solid rgba(255,45,45,0.2)", fontSize: "12px", color: "#FF6B6B" }}>
              <AlertTriangle size={14} className="flex-shrink-0 mt-0.5" />
              <span>{passErr}</span>
            </div>
          )}
          <button type="submit" disabled={authLoading || !pass} className="btn-red w-full" style={{ padding: "12px", fontSize: "14px", fontWeight: 600 }}>
            {authLoading ? "Verifying..." : "Authenticate"}
          </button>
        </form>
        <p style={{ fontSize: "11px", color: "#606060", textAlign: "center", marginTop: "16px", lineHeight: 1.5 }}>
          Authentication is verified on the backend via the <code style={{ color: "#A0A0A0" }}>ADMIN_PASSWORD</code> environment variable.
        </p>
      </div>
    </div>
  );

  const statusColor = health ? "#10B981" : "#FF2D2D";
  const statusText = health ? "Backend Online" : "Backend Offline";
  const jobs = adminStatus?.jobs || health?.jobs || { total: 0, active: 0, completed: 0, error: 0 };

  return (
    <div style={{ minHeight: "100vh", background: "#0A0A0A", padding: "0" }}>
      {/* Top bar */}
      <div style={{ background: "#111", borderBottom: "1px solid rgba(255,255,255,0.06)", padding: "14px 32px", display: "flex", alignItems: "center", justifyContent: "space-between" }}>
        <div className="flex items-center gap-3">
          <div style={{ width: "36px", height: "36px", borderRadius: "8px", background: "linear-gradient(135deg,#FF2D2D,#FF6B35)", display: "flex", alignItems: "center", justifyContent: "center", fontFamily: "'Sora',sans-serif", fontWeight: 800, fontSize: "13px", color: "#fff" }}>TK</div>
          <div><span style={{ fontFamily: "'Sora',sans-serif", fontWeight: 700, fontSize: "16px", color: "#fff" }}>TubeKit Pro</span><span style={{ fontSize: "12px", color: "#606060", marginLeft: "8px" }}>Admin Diagnostics</span></div>
        </div>
        <div className="flex items-center gap-4">
          <div className="flex items-center gap-2"><div style={{ width: "8px", height: "8px", borderRadius: "50%", background: statusColor, boxShadow: `0 0 8px ${statusColor}` }} /><span style={{ fontSize: "13px", color: statusColor, fontWeight: 500 }}>{statusText}</span></div>
          <button onClick={() => fetchStatus()} disabled={loading} className="btn-ghost flex items-center gap-2" style={{ padding: "8px 14px", fontSize: "12px" }}><RefreshCw size={13} className={loading ? "animate-spin" : ""} />Refresh</button>
          <button onClick={() => { setAuth(false); setToken(null); setPass(""); }} className="btn-ghost" style={{ padding: "8px 14px", fontSize: "12px" }}>Logout</button>
        </div>
      </div>

      <div style={{ padding: "32px", maxWidth: "1200px", margin: "0 auto" }}>
        {/* Status cards */}
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(220px,1fr))", gap: "16px", marginBottom: "28px" }}>
          {[
            { icon: Server, label: "Backend Status", value: health ? `Running (v${health.version || "4.0.0"})` : "Offline", color: health ? "#10B981" : "#FF2D2D", bg: health ? "rgba(16,185,129,0.1)" : "rgba(255,45,45,0.1)" },
            { icon: Zap, label: "yt-dlp Engine", value: health?.yt_dlp ? "✓ Ready" : "✗ Not found", color: health?.yt_dlp ? "#10B981" : "#FF2D2D", bg: "rgba(255,255,255,0.02)" },
            { icon: Key, label: "AI Providers", value: health?.ai_available ? `✓ Active (${health.gemini ? "Gemini" : ""}${health.gemini && health.anthropic ? "+" : ""}${health.anthropic ? "Claude" : ""})` : "Extractive Fallback Mode", color: health?.ai_available ? "#10B981" : "#f59e0b", bg: "rgba(255,255,255,0.02)" },
            { icon: Activity, label: "Download Queue", value: `${jobs.active} active / ${jobs.completed} done`, color: "#3B82F6", bg: "rgba(255,255,255,0.02)" },
            { icon: Clock, label: "Last Refresh", value: lastRefresh ? lastRefresh.toLocaleTimeString() : "—", color: "#A0A0A0", bg: "rgba(255,255,255,0.02)" },
          ].map(c => (
            <div key={c.label} className="glass-card p-5" style={{ background: c.bg }}>
              <div className="flex items-center gap-3 mb-2"><c.icon size={18} style={{ color: c.color }} /><span style={{ fontSize: "12px", color: "#606060", textTransform: "uppercase", letterSpacing: "0.06em" }}>{c.label}</span></div>
              <div style={{ fontSize: "15px", fontWeight: 600, color: c.color }}>{c.value}</div>
            </div>
          ))}
        </div>

        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "20px", marginBottom: "28px" }}>
          <div className="glass-card p-6">
            <h2 style={{ fontFamily: "'Sora',sans-serif", fontWeight: 600, fontSize: "15px", color: "#fff", marginBottom: "16px", paddingBottom: "12px", borderBottom: "1px solid rgba(255,255,255,0.06)" }}>Runtime Capabilities</h2>
            {health ? (
              <div className="space-y-3">
                {[
                  ["API Version", health.version || "4.0.0"],
                  ["yt-dlp Media Pipeline", health.yt_dlp ? "Installed & Ready" : "Missing"],
                  ["YouTube Data API v3 Key", health.youtube_api_key ? "Configured" : "Not set (using yt-dlp public extraction)"],
                  ["Gemini AI Key", health.gemini ? "Configured" : "Not configured"],
                  ["Anthropic Claude Key", health.anthropic ? "Configured" : "Not configured"],
                  ["rembg Background Segmentation", health.rembg ? "Installed" : "Missing"],
                  ["Pillow-HEIF Decoder", health.pillow_heif ? "Installed" : "Missing"],
                  ["PyMuPDF / pypdf / pikepdf", health.pymupdf && health.pypdf ? "Installed" : "Partial"],
                ].map(([k, v]) => (
                  <div key={k} className="flex justify-between"><span style={{ fontSize: "13px", color: "#606060" }}>{k}</span><span style={{ fontSize: "13px", color: "#fff", fontWeight: 500 }}>{v}</span></div>
                ))}
              </div>
            ) : (
              <div style={{ textAlign: "center", padding: "20px" }}>
                <XCircle size={32} style={{ color: "#FF2D2D", margin: "0 auto 12px" }} />
                <p style={{ fontSize: "13px", color: "#FF6B6B", marginBottom: "8px" }}>Backend is unreachable</p>
                <code style={{ display: "block", marginTop: "8px", padding: "8px 12px", background: "rgba(255,255,255,0.05)", borderRadius: "6px", fontSize: "12px", color: "#A0A0A0" }}>python server.py</code>
              </div>
            )}
          </div>

          <div className="glass-card p-6">
            <h2 style={{ fontFamily: "'Sora',sans-serif", fontWeight: 600, fontSize: "15px", color: "#fff", marginBottom: "16px", paddingBottom: "12px", borderBottom: "1px solid rgba(255,255,255,0.06)" }}>Job Queue & Security</h2>
            <div className="space-y-3">
              {[
                ["Total Tracked Jobs", String(jobs.total || 0)],
                ["Active Concurrent Downloads", String(jobs.active || 0)],
                ["Completed Jobs", String(jobs.completed || 0)],
                ["Failed Jobs", String(jobs.error || 0)],
                ["Max Upload Limit", "50 MB per file"],
                ["Job Retention TTL", "60 minutes (auto-cleaned)"],
              ].map(([k, v]) => (
                <div key={k} className="flex justify-between"><span style={{ fontSize: "13px", color: "#606060" }}>{k}</span><span style={{ fontSize: "13px", color: "#fff", fontWeight: 500 }}>{v}</span></div>
              ))}
            </div>
            <div className="mt-6 p-3 rounded-lg flex items-center gap-2" style={{ background: "rgba(16,185,129,0.08)", border: "1px solid rgba(16,185,129,0.2)", fontSize: "12px", color: "#10B981" }}>
              <ShieldCheck size={16} />
              <span>Authenticated via HMAC bearer token.</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

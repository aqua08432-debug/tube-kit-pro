"use client";
import { useState } from "react";
import AppLayout from "@/components/AppLayout";
import { Image as ImageIcon, Download, Search, Loader2, CheckCircle, AlertCircle, ExternalLink, Copy, Check } from "lucide-react";

export default function YouTubeThumbnailDownloaderPage() {
    const [url, setUrl] = useState("");
    const [loading, setLoading] = useState(false);
    const [data, setData] = useState<any>(null);
    const [error, setError] = useState("");
    const [copiedUrl, setCopiedUrl] = useState("");

    async function handleAnalyze() {
        if (!url.trim()) return;
        setLoading(true); setError(""); setData(null);
        try {
            const res = await fetch("/api/yt/thumbnails", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ url })
            });
            const json = await res.json();
            if (!res.ok) throw new Error(json.detail || json.error || "Failed to fetch thumbnails");
            setData(json);
        } catch (e: any) {
            setError(e.message);
        } finally {
            setLoading(false);
        }
    }

    async function downloadThumbnail(imgUrl: string, variantKey: string) {
        try {
            const res = await fetch(imgUrl);
            const blob = await res.blob();
            const a = document.createElement("a");
            a.href = URL.createObjectURL(blob);
            a.download = `thumbnail_${data?.video_id || "yt"}_${variantKey}.jpg`;
            document.body.appendChild(a);
            a.click();
            document.body.removeChild(a);
        } catch {
            window.open(imgUrl, "_blank");
        }
    }

    function copyUrl(u: string) {
        navigator.clipboard.writeText(u);
        setCopiedUrl(u);
        setTimeout(() => setCopiedUrl(""), 2000);
    }

    return (
        <AppLayout>
            <div style={{ maxWidth: "880px", margin: "0 auto", padding: "40px 24px 80px" }}>
                <div className="flex items-center gap-3 mb-8">
                    <div style={{ width: "42px", height: "42px", borderRadius: "10px", background: "rgba(255,45,45,0.15)", border: "1px solid rgba(255,45,45,0.25)", display: "flex", alignItems: "center", justifyContent: "center" }}>
                        <ImageIcon size={20} style={{ color: "#FF2D2D" }} />
                    </div>
                    <div>
                        <h1 style={{ fontFamily: "'Sora',sans-serif", fontWeight: 700, fontSize: "26px", color: "#fff" }}>Thumbnail Downloader</h1>
                        <p style={{ color: "#606060", fontSize: "14px" }}>Verify and download all available YouTube video thumbnail resolutions (MaxRes 1080p, SD, HQ, MQ, Default).</p>
                    </div>
                </div>

                <div className="glass-card p-5 mb-6">
                    <div className="flex gap-3">
                        <div className="relative flex-1">
                            <Search size={16} className="absolute left-4 top-1/2 -translate-y-1/2" style={{ color: "#606060" }} />
                            <input
                                type="text"
                                value={url}
                                onChange={e => setUrl(e.target.value)}
                                onKeyDown={e => e.key === "Enter" && handleAnalyze()}
                                placeholder="Paste YouTube URL or Video ID..."
                                className="input-field"
                                style={{ paddingLeft: "44px", fontSize: "15px", height: "52px" }}
                            />
                        </div>
                        <button
                            onClick={handleAnalyze}
                            disabled={!url || loading}
                            className="btn-red flex items-center gap-2"
                            style={{ padding: "0 24px", height: "52px", fontWeight: 600, minWidth: "140px" }}
                        >
                            {loading ? <Loader2 size={16} className="animate-spin" /> : <Search size={16} />}
                            Get Thumbnails
                        </button>
                    </div>
                    {error && (
                        <div className="mt-3 flex items-center gap-2 p-3 rounded-lg" style={{ background: "rgba(255,45,45,0.08)", border: "1px solid rgba(255,45,45,0.2)", fontSize: "13px", color: "#FF6B6B" }}>
                            <AlertCircle size={14} />{error}
                        </div>
                    )}
                </div>

                {data && (
                    <div style={{ animation: "slideUp 0.3s ease-out" }}>
                        <div className="glass-card overflow-hidden mb-6">
                            <div style={{ background: "#000", position: "relative", aspectRatio: "16/9", display: "flex", alignItems: "center", justifyContent: "center" }}>
                                <img src={data.best_thumbnail} alt={data.title} style={{ width: "100%", height: "100%", objectFit: "contain" }} />
                                <div style={{ position: "absolute", top: "16px", left: "16px", background: "rgba(0,0,0,0.75)", padding: "4px 12px", borderRadius: "20px", color: "#fff", fontSize: "12px", backdropFilter: "blur(4px)" }}>
                                    Video ID: {data.video_id}
                                </div>
                            </div>
                            <div className="p-6">
                                <h2 style={{ fontFamily: "'Sora',sans-serif", fontWeight: 600, fontSize: "18px", color: "#fff", marginBottom: "4px" }}>{data.title}</h2>
                                <p style={{ color: "#606060", fontSize: "13px", marginBottom: "20px" }}>{data.channel}</p>

                                <div className="grid md:grid-cols-2 gap-4">
                                    {(data.variants || []).map((v: any) => (
                                        <div key={v.key} className="p-4 rounded-xl flex flex-col justify-between" style={{ background: "rgba(255,255,255,0.03)", border: `1px solid ${v.available ? "rgba(255,255,255,0.08)" : "rgba(255,45,45,0.15)"}`, opacity: v.available ? 1 : 0.55 }}>
                                            <div className="flex items-center justify-between mb-3">
                                                <div>
                                                    <span style={{ fontSize: "14px", fontWeight: 600, color: "#fff" }}>{v.label}</span>
                                                    <span style={{ fontSize: "12px", color: "#A0A0A0", marginLeft: "8px" }}>{v.width}×{v.height}</span>
                                                </div>
                                                <span className="pill" style={{ fontSize: "10px", color: v.available ? "#10B981" : "#FF6B6B" }}>
                                                    {v.available ? (v.size_bytes ? `${(v.size_bytes / 1024).toFixed(1)} KB` : "Available") : "Unavailable"}
                                                </span>
                                            </div>
                                            <div className="flex gap-2">
                                                <button
                                                    disabled={!v.available}
                                                    onClick={() => downloadThumbnail(v.url, v.key)}
                                                    className="btn-red flex-1 flex items-center justify-center gap-1.5"
                                                    style={{ padding: "8px 12px", fontSize: "12px", fontWeight: 600 }}
                                                >
                                                    <Download size={13} /> Download JPG
                                                </button>
                                                <button
                                                    onClick={() => copyUrl(v.url)}
                                                    className="btn-ghost flex items-center justify-center gap-1"
                                                    style={{ padding: "8px 10px", fontSize: "12px" }}
                                                    title="Copy Image URL"
                                                >
                                                    {copiedUrl === v.url ? <Check size={13} /> : <Copy size={13} />}
                                                </button>
                                                <a
                                                    href={v.url}
                                                    target="_blank"
                                                    rel="noopener noreferrer"
                                                    className="btn-ghost flex items-center justify-center"
                                                    style={{ padding: "8px 10px", fontSize: "12px" }}
                                                    title="Open in new tab"
                                                >
                                                    <ExternalLink size={13} />
                                                </a>
                                            </div>
                                        </div>
                                    ))}
                                </div>
                            </div>
                        </div>
                    </div>
                )}
            </div>
        </AppLayout>
    );
}

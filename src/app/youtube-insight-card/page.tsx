"use client";

import { useState } from "react";
import AppLayout from "@/components/AppLayout";
import { LayoutTemplate, Loader2, Download, Share2, QrCode, AlertCircle, Check } from "lucide-react";

type CardStyle = "dark" | "light" | "gradient" | "minimal";
type CardSize = "square" | "portrait" | "landscape" | "twitter";

const CARD_STYLES: Record<CardStyle, { bg: string; bgHex: string; text: string; accent: string; border: string }> = {
    dark: { bg: "#0D0D0D", bgHex: "#0D0D0D", text: "#FFFFFF", accent: "#FF2D2D", border: "rgba(255,255,255,0.08)" },
    light: { bg: "#F8F8F8", bgHex: "#F8F8F8", text: "#1a1a1a", accent: "#FF2D2D", border: "rgba(0,0,0,0.08)" },
    gradient: { bg: "linear-gradient(135deg, #1a0a0a, #0a0a1a)", bgHex: "#140a14", text: "#FFFFFF", accent: "#FF6B35", border: "rgba(255,107,53,0.2)" },
    minimal: { bg: "#FFFFFF", bgHex: "#FFFFFF", text: "#0a0a0a", accent: "#000000", border: "rgba(0,0,0,0.05)" },
};

export default function YouTubeInsightCardPage() {
    const [url, setUrl] = useState("");
    const [processing, setProcessing] = useState(false);
    const [error, setError] = useState("");
    const [cardData, setCardData] = useState<{
        videoId: string;
        title: string;
        channel: string;
        duration: string;
        thumbnail: string;
        takeaways: string[];
    } | null>(null);

    const [style, setStyle] = useState<CardStyle>("dark");
    const [size, setSize] = useState<CardSize>("portrait");
    const [inclThumbnail, setInclThumbnail] = useState(true);
    const [inclTitle, setInclTitle] = useState(true);
    const [inclPoints, setInclPoints] = useState(true);
    const [inclChannel, setInclChannel] = useState(true);
    const [inclDuration, setInclDuration] = useState(true);
    const [inclQR, setInclQR] = useState(true);
    const [sharedCopied, setSharedCopied] = useState(false);

    const cs = CARD_STYLES[style];

    const sizeMap: Record<CardSize, { w: number; h: number }> = {
        square: { w: 280, h: 280 },
        portrait: { w: 240, h: 400 },
        landscape: { w: 360, h: 220 },
        twitter: { w: 340, h: 190 },
    };
    const cardDims = sizeMap[size];

    async function handleGenerate() {
        if (!url.trim()) return;
        setProcessing(true);
        setError("");
        try {
            const metaRes = await fetch("/api/analyze", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ url }),
            });
            const meta = await metaRes.json();
            if (!metaRes.ok) throw new Error(meta.detail || meta.error || "Failed to analyze video");

            let takeaways: string[] = [];
            try {
                const sumRes = await fetch("/api/summarize", {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ url, style: "bullets", length: "short", language: "English" }),
                });
                if (sumRes.ok) {
                    const sumData = await sumRes.json();
                    if (Array.isArray(sumData.takeaways) && sumData.takeaways.length > 0) {
                        takeaways = sumData.takeaways.slice(0, 3);
                    } else if (Array.isArray(sumData.summary) && sumData.summary.length > 0) {
                        takeaways = sumData.summary.slice(0, 3).map((s: any) => s.point || String(s));
                    }
                }
            } catch {
                // Fallback to description lines if transcript is unavailable
            }

            if (takeaways.length === 0) {
                const descLines = (meta.description || "")
                    .split("\n")
                    .map((l: string) => l.trim())
                    .filter((l: string) => l.length > 15 && !l.startsWith("http"));
                takeaways = descLines.slice(0, 3);
                if (takeaways.length === 0) {
                    takeaways = [
                        `Published by ${meta.channel}`,
                        `${Number(meta.views || 0).toLocaleString()} public views`,
                        `Duration: ${meta.duration}`,
                    ];
                }
            }

            setCardData({
                videoId: meta.id,
                title: meta.title,
                channel: meta.channel,
                duration: meta.duration,
                thumbnail: meta.thumbnail,
                takeaways,
            });
        } catch (e: any) {
            setError(e.message || "Could not generate insight card");
        } finally {
            setProcessing(false);
        }
    }

    function buildSvgString(): string {
        if (!cardData) return "";
        const W = cardDims.w * 2;
        const H = cardDims.h * 2;
        const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
        const lines: string[] = [];
        let y = 40;
        lines.push(`<text x="32" y="${y}" fill="${cs.accent}" font-family="sans-serif" font-size="16" font-weight="bold">TUBEKIT PRO INSIGHT</text>`);
        y += 34;
        if (inclTitle) {
            const titleShort = cardData.title.length > 55 ? cardData.title.slice(0, 52) + "..." : cardData.title;
            lines.push(`<text x="32" y="${y}" fill="${cs.text}" font-family="sans-serif" font-size="20" font-weight="bold">${esc(titleShort)}</text>`);
            y += 36;
        }
        if (inclPoints) {
            lines.push(`<text x="32" y="${y}" fill="${cs.accent}" font-family="sans-serif" font-size="14" font-weight="bold">KEY TAKEAWAYS</text>`);
            y += 26;
            cardData.takeaways.slice(0, 3).forEach((pt) => {
                const shortPt = pt.length > 62 ? pt.slice(0, 59) + "..." : pt;
                lines.push(`<text x="32" y="${y}" fill="${cs.text}" font-family="sans-serif" font-size="14">• ${esc(shortPt)}</text>`);
                y += 24;
            });
        }
        const footerY = H - 28;
        const metaParts: string[] = [];
        if (inclChannel) metaParts.push(cardData.channel);
        if (inclDuration) metaParts.push(cardData.duration);
        lines.push(`<text x="32" y="${footerY}" fill="${cs.text}" opacity="0.7" font-family="sans-serif" font-size="14">${esc(metaParts.join(" • "))}</text>`);

        return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
            <rect width="100%" height="100%" rx="24" fill="${cs.bgHex}" />
            ${lines.join("\n")}
        </svg>`;
    }

    function handleDownloadSVG() {
        if (!cardData) return;
        const svg = buildSvgString();
        const blob = new Blob([svg], { type: "image/svg+xml;charset=utf-8" });
        const a = document.createElement("a");
        a.href = URL.createObjectURL(blob);
        a.download = `insight-${cardData.videoId}.svg`;
        a.click();
    }

    function handleDownloadPNG() {
        if (!cardData) return;
        const svg = buildSvgString();
        const img = new Image();
        const svgBlob = new Blob([svg], { type: "image/svg+xml;charset=utf-8" });
        const urlObj = URL.createObjectURL(svgBlob);
        img.onload = () => {
            const canvas = document.createElement("canvas");
            canvas.width = cardDims.w * 2;
            canvas.height = cardDims.h * 2;
            const ctx = canvas.getContext("2d");
            if (ctx) {
                ctx.drawImage(img, 0, 0);
                canvas.toBlob((pngBlob) => {
                    if (pngBlob) {
                        const a = document.createElement("a");
                        a.href = URL.createObjectURL(pngBlob);
                        a.download = `insight-${cardData.videoId}.png`;
                        a.click();
                    }
                }, "image/png");
            }
            URL.revokeObjectURL(urlObj);
        };
        img.src = urlObj;
    }

    function handleShare() {
        if (!cardData) return;
        const text = `${cardData.title} (${cardData.channel})\n${cardData.takeaways.map(t => `• ${t}`).join("\n")}\nhttps://www.youtube.com/watch?v=${cardData.videoId}`;
        navigator.clipboard.writeText(text);
        setSharedCopied(true);
        setTimeout(() => setSharedCopied(false), 2000);
    }

    return (
        <AppLayout>
            <div style={{ maxWidth: "1000px", margin: "0 auto", padding: "40px 24px 80px" }}>
                <div className="mb-8">
                    <div className="flex items-center gap-3 mb-3">
                        <div style={{ width: "42px", height: "42px", borderRadius: "10px", background: "rgba(236,72,153,0.15)", border: "1px solid rgba(236,72,153,0.25)", display: "flex", alignItems: "center", justifyContent: "center" }}>
                            <LayoutTemplate size={20} style={{ color: "#EC4899" }} />
                        </div>
                        <div>
                            <h1 style={{ fontFamily: "'Sora', sans-serif", fontWeight: 700, fontSize: "26px", color: "#fff" }}>YouTube Insight Card</h1>
                            <p style={{ color: "#606060", fontSize: "14px" }}>Generate a real, shareable insight card with key takeaways from any YouTube video.</p>
                        </div>
                    </div>
                </div>

                <div className="grid gap-6" style={{ gridTemplateColumns: "1fr 1fr" }}>
                    {/* Controls (left) */}
                    <div className="flex flex-col gap-5">
                        <div className="glass-card p-5">
                            <div className="flex gap-2">
                                <input type="text" value={url} onChange={(e) => setUrl(e.target.value)} onKeyDown={(e) => e.key === "Enter" && handleGenerate()} placeholder="Paste YouTube URL..." className="input-field" style={{ height: "48px" }} />
                                <button onClick={handleGenerate} disabled={!url || processing} className="btn-red flex items-center gap-2" style={{ padding: "0 18px", height: "48px", fontSize: "14px", fontWeight: 600, borderRadius: "8px", whiteSpace: "nowrap", opacity: !url ? 0.5 : 1 }}>
                                    {processing ? <><Loader2 size={14} className="animate-spin" /> Analyzing...</> : <><LayoutTemplate size={14} /> Generate Card</>}
                                </button>
                            </div>
                            {error && (
                                <div className="mt-3 flex items-center gap-2 p-3 rounded-lg" style={{ background: "rgba(255,45,45,0.08)", border: "1px solid rgba(255,45,45,0.2)", fontSize: "13px", color: "#FF6B6B" }}>
                                    <AlertCircle size={14} /> {error}
                                </div>
                            )}
                        </div>

                        {/* Card Style */}
                        <div className="glass-card p-5">
                            <h3 style={{ fontSize: "13px", fontWeight: 600, color: "#fff", marginBottom: "12px" }}>Card Style</h3>
                            <div className="grid grid-cols-2 gap-2 mb-5">
                                {(["dark", "light", "gradient", "minimal"] as CardStyle[]).map((s) => (
                                    <button key={s} onClick={() => setStyle(s)} className="py-2.5 px-3 rounded-lg capitalize" style={{ border: `1px solid ${style === s ? "rgba(255,45,45,0.5)" : "rgba(255,255,255,0.08)"}`, background: style === s ? "rgba(255,45,45,0.1)" : "rgba(255,255,255,0.03)", color: style === s ? "#FF2D2D" : "#A0A0A0", fontSize: "13px", cursor: "pointer" }}>
                                        {s}
                                    </button>
                                ))}
                            </div>
                            <h3 style={{ fontSize: "13px", fontWeight: 600, color: "#fff", marginBottom: "10px" }}>Card Size</h3>
                            <div className="grid grid-cols-2 gap-2">
                                {[{ k: "square" as CardSize, l: "Square (1:1)" }, { k: "portrait" as CardSize, l: "Portrait (9:16)" }, { k: "landscape" as CardSize, l: "Landscape (16:9)" }, { k: "twitter" as CardSize, l: "Social Card" }].map(({ k, l }) => (
                                    <button key={k} onClick={() => setSize(k)} className="py-2 px-3 rounded-lg" style={{ border: `1px solid ${size === k ? "rgba(255,45,45,0.5)" : "rgba(255,255,255,0.08)"}`, background: size === k ? "rgba(255,45,45,0.1)" : "rgba(255,255,255,0.03)", color: size === k ? "#FF2D2D" : "#A0A0A0", fontSize: "12px", cursor: "pointer" }}>
                                        {l}
                                    </button>
                                ))}
                            </div>
                        </div>

                        {/* Include options */}
                        <div className="glass-card p-5">
                            <h3 style={{ fontSize: "13px", fontWeight: 600, color: "#fff", marginBottom: "12px" }}>Include</h3>
                            <div className="flex flex-col gap-2.5">
                                {[
                                    { label: "Thumbnail", val: inclThumbnail, set: setInclThumbnail },
                                    { label: "Title", val: inclTitle, set: setInclTitle },
                                    { label: "Key Points", val: inclPoints, set: setInclPoints },
                                    { label: "Channel Name", val: inclChannel, set: setInclChannel },
                                    { label: "Duration", val: inclDuration, set: setInclDuration },
                                    { label: "QR Code Badge", val: inclQR, set: setInclQR },
                                ].map((opt) => (
                                    <label key={opt.label} className="flex items-center gap-2 cursor-pointer">
                                        <input type="checkbox" checked={opt.val} onChange={(e) => opt.set(e.target.checked)} style={{ accentColor: "#FF2D2D", width: "14px", height: "14px" }} />
                                        <span style={{ fontSize: "13px", color: "#A0A0A0" }}>{opt.label}</span>
                                    </label>
                                ))}
                            </div>
                        </div>
                    </div>

                    {/* Card Preview (right) */}
                    <div className="flex flex-col gap-4">
                        <div className="glass-card p-5 flex flex-col items-center justify-center min-h-[420px]">
                            <p style={{ fontSize: "12px", color: "#606060", marginBottom: "16px" }}>LIVE PREVIEW</p>

                            {!cardData ? (
                                <div className="text-center p-8" style={{ color: "#606060", fontSize: "13px" }}>
                                    Enter a YouTube URL and click <strong>Generate Card</strong> to fetch real metadata and key takeaways.
                                </div>
                            ) : (
                                <>
                                    <div
                                        style={{
                                            width: `${cardDims.w}px`,
                                            minHeight: `${cardDims.h}px`,
                                            background: cs.bg,
                                            border: `1px solid ${cs.border}`,
                                            borderRadius: "12px",
                                            overflow: "hidden",
                                            display: "flex",
                                            flexDirection: "column",
                                            flexShrink: 0,
                                            transition: "all 0.3s ease",
                                        }}
                                    >
                                        {inclThumbnail && (
                                            <div style={{ width: "100%", height: size === "portrait" ? "110px" : "75px", background: "#1a1a1a", flexShrink: 0, position: "relative", overflow: "hidden" }}>
                                                <img src={cardData.thumbnail} alt="" style={{ width: "100%", height: "100%", objectFit: "cover" }} />
                                                <div style={{ position: "absolute", inset: 0, background: "linear-gradient(to bottom, transparent 50%, rgba(0,0,0,0.5))" }} />
                                            </div>
                                        )}

                                        <div style={{ padding: "12px", flex: 1, display: "flex", flexDirection: "column", gap: "6px" }}>
                                            <div style={{ display: "flex", alignItems: "center", gap: "4px" }}>
                                                <div style={{ width: "14px", height: "14px", borderRadius: "3px", background: "linear-gradient(135deg, #FF2D2D, #FF6B35)", display: "flex", alignItems: "center", justifyContent: "center", fontSize: "7px", fontWeight: 800, color: "#fff" }}>TK</div>
                                                <span style={{ fontSize: "8px", fontWeight: 700, color: cs.accent, letterSpacing: "0.05em" }}>TUBEKIT PRO</span>
                                            </div>

                                            {inclTitle && (
                                                <p style={{ fontSize: "10px", fontWeight: 700, color: cs.text, lineHeight: 1.3, fontFamily: "'Sora', sans-serif" }}>
                                                    {cardData.title}
                                                </p>
                                            )}

                                            {inclPoints && (
                                                <div style={{ flex: 1 }}>
                                                    <p style={{ fontSize: "7.5px", fontWeight: 700, color: cs.accent, marginBottom: "4px", textTransform: "uppercase", letterSpacing: "0.06em" }}>Key Takeaways</p>
                                                    {cardData.takeaways.map((p, i) => (
                                                        <div key={i} style={{ display: "flex", alignItems: "flex-start", gap: "4px", marginBottom: "4px" }}>
                                                            <span style={{ fontSize: "8px", color: cs.accent, flexShrink: 0, marginTop: "1px" }}>•</span>
                                                            <span style={{ fontSize: "8px", color: cs.text, opacity: 0.85, lineHeight: 1.35 }}>{p}</span>
                                                        </div>
                                                    ))}
                                                </div>
                                            )}

                                            <div style={{ display: "flex", alignItems: "flex-end", justifyContent: "space-between", marginTop: "auto" }}>
                                                <div>
                                                    {inclChannel && <p style={{ fontSize: "8px", color: cs.text, opacity: 0.65 }}>{cardData.channel}</p>}
                                                    {inclDuration && <p style={{ fontSize: "8px", color: cs.text, opacity: 0.65 }}>{cardData.duration}</p>}
                                                </div>
                                                {inclQR && (
                                                    <div style={{ width: "24px", height: "24px", background: cs.text, borderRadius: "3px", display: "flex", alignItems: "center", justifyContent: "center" }}>
                                                        <QrCode size={16} style={{ color: cs.bgHex }} />
                                                    </div>
                                                )}
                                            </div>
                                        </div>
                                    </div>

                                    <div className="flex gap-2 mt-5">
                                        <button onClick={handleDownloadPNG} className="btn-red flex items-center gap-2" style={{ padding: "10px 16px", fontSize: "13px" }}>
                                            <Download size={14} /> PNG
                                        </button>
                                        <button onClick={handleDownloadSVG} className="btn-ghost flex items-center gap-2" style={{ padding: "10px 16px", fontSize: "13px" }}>
                                            <Download size={14} /> SVG
                                        </button>
                                        <button onClick={handleShare} className="btn-ghost flex items-center gap-2" style={{ padding: "10px 16px", fontSize: "13px" }}>
                                            {sharedCopied ? <><Check size={14} /> Copied</> : <><Share2 size={14} /> Copy Summary</>}
                                        </button>
                                    </div>
                                </>
                            )}
                        </div>
                    </div>
                </div>
            </div>
        </AppLayout>
    );
}

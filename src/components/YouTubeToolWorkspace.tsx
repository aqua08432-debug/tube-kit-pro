"use client";

import { useState, useEffect, useRef } from "react";
import Link from "next/link";
import AppLayout from "@/components/AppLayout";
import { YOUTUBE_TOOLS_CATALOG, YouTubeToolDefinition } from "@/data/youtube-tools";
import {
    Search, Loader2, AlertCircle, CheckCircle, Copy, Check, Download,
    ExternalLink, RefreshCw, Play, Sparkles, Info, Shield, Hash, Image as ImageIcon,
    MessageSquare, BarChart2, Globe, Code, Music, AudioWaveform, Upload
} from "lucide-react";

const NICHE_CPMS: Record<string, { label: string; low: number; avg: number; high: number }> = {
    finance: { label: "Finance & Investing", low: 12.0, avg: 22.0, high: 38.0 },
    tech: { label: "Technology & Software", low: 6.0, avg: 11.5, high: 20.0 },
    business: { label: "Business & Marketing", low: 8.0, avg: 15.0, high: 28.0 },
    education: { label: "Education & Tutorials", low: 4.5, avg: 8.5, high: 15.0 },
    lifestyle: { label: "Lifestyle & Vlogs", low: 2.5, avg: 5.0, high: 9.0 },
    gaming: { label: "Gaming & Esports", low: 1.5, avg: 3.2, high: 6.0 },
    entertainment: { label: "Entertainment & Comedy", low: 2.0, avg: 4.0, high: 7.5 },
    music: { label: "Music & Audio", low: 1.2, avg: 2.5, high: 5.0 },
};

const ROYALTY_FREE_CATALOG = [
    { id: "ambient-dawn", title: "Ambient Dawn (Lo-Fi Pad)", mood: "Chill / Study", bpm: 85, freq: 220, license: "CC0 1.0 Public Domain", author: "TubeKit Studio Synthesis" },
    { id: "cyber-pulse", title: "Cyber Pulse (Synth Arpeggio)", mood: "Tech / Coding", bpm: 120, freq: 330, license: "CC0 1.0 Public Domain", author: "TubeKit Studio Synthesis" },
    { id: "warm-acoustic", title: "Warm Horizon (Harmonic Drone)", mood: "Vlog / Documentary", bpm: 95, freq: 261.63, license: "CC0 1.0 Public Domain", author: "TubeKit Studio Synthesis" },
    { id: "deep-focus", title: "Deep Focus (Subtle Binaural Beat)", mood: "Tutorial / Essay", bpm: 75, freq: 196, license: "CC0 1.0 Public Domain", author: "TubeKit Studio Synthesis" },
    { id: "upbeat-spark", title: "Upbeat Spark (Bright Chords)", mood: "Intro / Outro", bpm: 128, freq: 440, license: "CC0 1.0 Public Domain", author: "TubeKit Studio Synthesis" },
];

function generateWavBlob(baseFreq: number, bpm: number, durationSec = 6): Blob {
    const sampleRate = 22050;
    const numSamples = sampleRate * durationSec;
    const buffer = new ArrayBuffer(44 + numSamples * 2);
    const view = new DataView(buffer);
    const writeStr = (offset: number, s: string) => {
        for (let i = 0; i < s.length; i++) view.setUint8(offset + i, s.charCodeAt(i));
    };
    writeStr(0, "RIFF");
    view.setUint32(4, 36 + numSamples * 2, true);
    writeStr(8, "WAVE");
    writeStr(12, "fmt ");
    view.setUint32(16, 16, true);
    view.setUint16(20, 1, true);
    view.setUint16(22, 1, true);
    view.setUint32(24, sampleRate, true);
    view.setUint32(28, sampleRate * 2, true);
    view.setUint16(32, 2, true);
    view.setUint16(34, 16, true);
    writeStr(36, "data");
    view.setUint32(40, numSamples * 2, true);

    const beatPeriod = 60 / bpm;
    for (let i = 0; i < numSamples; i++) {
        const t = i / sampleRate;
        const beatPhase = (t % beatPeriod) / beatPeriod;
        const env = Math.exp(-beatPhase * 3.5);
        const sig =
            0.45 * Math.sin(2 * Math.PI * baseFreq * t) +
            0.25 * Math.sin(2 * Math.PI * (baseFreq * 1.25) * t) +
            0.2 * Math.sin(2 * Math.PI * (baseFreq * 1.5) * t);
        const sample = Math.max(-1, Math.min(1, sig * (0.35 + 0.65 * env)));
        view.setInt16(44 + i * 2, sample * 32767, true);
    }
    return new Blob([buffer], { type: "audio/wav" });
}

export default function YouTubeToolWorkspace({ toolId }: { toolId: string }) {
    const tool: YouTubeToolDefinition =
        YOUTUBE_TOOLS_CATALOG.find((t) => t.id === toolId) || YOUTUBE_TOOLS_CATALOG[0];

    const [input, setInput] = useState("");
    const [secondaryInput, setSecondaryInput] = useState("");
    const [tone, setTone] = useState("supportive");
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState("");
    const [result, setResult] = useState<any>(null);
    const [copied, setCopied] = useState("");
    const [autoRefresh, setAutoRefresh] = useState(false);

    // Calculator states
    const [niche, setNiche] = useState("tech");
    const [dailyViews, setDailyViews] = useState(15000);
    const [customRpm, setCustomRpm] = useState(6.5);
    const [videoLengthMin, setVideoLengthMin] = useState(10);
    const [avgRetentionPct, setAvgRetentionPct] = useState(48);
    const [currentWatchHours, setCurrentWatchHours] = useState(1200);
    const [shortsViews, setShortsViews] = useState(50000);
    const [sponsorRate, setSponsorRate] = useState(500);
    const [membersCount, setMembersCount] = useState(40);
    const [liveViewers, setLiveViewers] = useState(350);
    const [liveHours, setLiveHours] = useState(3);

    // Embed / Player states
    const [privacyMode, setPrivacyMode] = useState(true);
    const [autoplay, setAutoplay] = useState(false);
    const [loopVideo, setLoopVideo] = useState(false);
    const [startSec, setStartSec] = useState(0);
    const [theaterMode, setTheaterMode] = useState(false);

    // Image tool states
    const [targetWidth, setTargetWidth] = useState(1280);
    const [targetHeight, setTargetHeight] = useState(720);
    const [imgFormat, setImgFormat] = useState<"jpeg" | "png" | "webp">("jpeg");

    // BPM file state
    const [audioFile, setAudioFile] = useState<File | null>(null);
    const fileInputRef = useRef<HTMLInputElement>(null);

    // Royalty-free music state
    const [moodFilter, setMoodFilter] = useState("All");
    const [playingTrackId, setPlayingTrackId] = useState<string | null>(null);
    const audioRef = useRef<HTMLAudioElement | null>(null);

    function copyText(text: string, label = "copied") {
        navigator.clipboard.writeText(text);
        setCopied(label);
        setTimeout(() => setCopied(""), 2000);
    }

    function downloadJson(data: any, filename: string) {
        const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
        const a = document.createElement("a");
        a.href = URL.createObjectURL(blob);
        a.download = filename;
        a.click();
    }

    function downloadText(text: string, filename: string, mime = "text/plain") {
        const blob = new Blob([text], { type: mime });
        const a = document.createElement("a");
        a.href = URL.createObjectURL(blob);
        a.download = filename;
        a.click();
    }

    async function executeTool() {
        setError("");
        setLoading(true);
        try {
            if (toolId === "bpm-finder" && audioFile) {
                const fd = new FormData();
                fd.append("file", audioFile);
                const res = await fetch("/api/audio/bpm", { method: "POST", body: fd });
                const data = await res.json();
                if (!res.ok) throw new Error(data.detail || data.error || "BPM analysis failed");
                setResult(data);
                return;
            }

            if (!input.trim()) {
                throw new Error("Please enter a valid YouTube URL, Channel handle, or keyword.");
            }

            let endpoint = "/api/yt/metadata";
            let payload: Record<string, any> = { url: input.trim() };

            switch (toolId) {
                case "monetization-checker":
                    endpoint = "/api/yt/monetization";
                    break;
                case "channel-id-finder":
                case "channel-history-viewer":
                case "profile-downloader":
                case "live-subscriber-count":
                    endpoint = "/api/yt/channel";
                    break;
                case "image-tool":
                case "thumbnail-viewer":
                    endpoint = "/api/yt/thumbnails";
                    break;
                case "tag-extractor":
                    endpoint = "/api/yt/tags";
                    break;
                case "shadowban-detector":
                    endpoint = "/api/yt/shadowban";
                    break;
                case "comments-viewer":
                    endpoint = "/api/yt/comments";
                    payload = { url: input.trim(), max_results: 60 };
                    break;
                case "comment-finder":
                    endpoint = "/api/yt/comments";
                    payload = { url: input.trim(), max_results: 100, search: secondaryInput.trim() };
                    break;
                case "dislike-checker":
                case "like-counter":
                    endpoint = "/api/yt/engagement";
                    break;
                case "comment-sentiment":
                    endpoint = "/api/yt/comments/sentiment";
                    payload = { url: input.trim(), max_results: 60 };
                    break;
                case "comment-generator":
                    endpoint = "/api/yt/comments/generate";
                    payload = { url: input.trim(), tone, count: 5 };
                    break;
                case "description-viewer":
                case "link-viewer":
                case "metadata-viewer":
                case "upload-date-finder":
                case "money-calculator":
                case "video-money-calculator":
                    endpoint = "/api/yt/metadata";
                    break;
                case "private-video-checker":
                case "private-youtube-viewer":
                case "age-restricted-viewer":
                    endpoint = "/api/yt/availability";
                    break;
                case "embed-viewer":
                case "youtube-without-ads":
                    endpoint = "/api/yt/embed";
                    payload = { url: input.trim(), start: startSec, autoplay, loop: loopVideo, privacy_enhanced: privacyMode };
                    break;
                case "deleted-video-finder":
                    endpoint = "/api/yt/deleted-lookup";
                    break;
                case "seo-score-checker":
                    endpoint = "/api/yt/seo-score";
                    payload = { url: input.trim(), target_keyword: secondaryInput.trim() };
                    break;
                case "keyword-finder":
                    endpoint = "/api/yt/keywords";
                    payload = { query: input.trim() };
                    break;
                case "url-finder":
                    endpoint = "/api/yt/parse";
                    payload = { url: input.trim() };
                    break;
                case "tag-finder":
                    endpoint = "/api/yt/tag-generator";
                    payload = { topic: input.trim() };
                    break;
                case "rank-checker":
                    if (!secondaryInput.trim()) throw new Error("Please enter a target search keyword in the second field.");
                    endpoint = "/api/yt/rank-check";
                    payload = { url: input.trim(), keyword: secondaryInput.trim(), max_results: 25 };
                    break;
                case "find-youtube-channel":
                    endpoint = "/api/yt/channel-search";
                    payload = { query: input.trim(), max_results: 12 };
                    break;
                case "channel-ideas":
                    endpoint = "/api/yt/channel-ideas";
                    payload = { niche: input.trim() };
                    break;
                case "hashtag-generator":
                    endpoint = "/api/yt/hashtag-generator";
                    payload = { topic: input.trim() };
                    break;
                case "clickbait-title-generator":
                    endpoint = "/api/yt/title-generator";
                    payload = { topic: input.trim() };
                    break;
                case "bpm-finder":
                    endpoint = "/api/audio/bpm";
                    payload = { url: input.trim() };
                    break;
                default:
                    endpoint = "/api/yt/metadata";
            }

            const res = await fetch(endpoint, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(payload),
            });
            const data = await res.json();
            if (!res.ok) throw new Error(data.detail || data.error || "Request failed");
            setResult(data);
            if (data.views && (toolId === "money-calculator" || toolId === "video-money-calculator")) {
                setDailyViews(Number(data.views));
            }
        } catch (e: any) {
            setError(e.message || "Failed to process request");
        } finally {
            setLoading(false);
        }
    }

    useEffect(() => {
        if (!autoRefresh || !result || !input.trim()) return;
        const timer = setInterval(() => {
            executeTool();
        }, 20000);
        return () => clearInterval(timer);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [autoRefresh, result, input]);

    async function handleExportResizedImage(imgUrl: string) {
        try {
            const img = new Image();
            img.crossOrigin = "anonymous";
            img.onload = () => {
                const canvas = document.createElement("canvas");
                canvas.width = targetWidth;
                canvas.height = targetHeight;
                const ctx = canvas.getContext("2d");
                if (ctx) {
                    ctx.drawImage(img, 0, 0, targetWidth, targetHeight);
                    canvas.toBlob(
                        (blob) => {
                            if (blob) {
                                const a = document.createElement("a");
                                a.href = URL.createObjectURL(blob);
                                a.download = `youtube-image-${targetWidth}x${targetHeight}.${imgFormat === "jpeg" ? "jpg" : imgFormat}`;
                                a.click();
                            }
                        },
                        `image/${imgFormat}`,
                        0.92
                    );
                }
            };
            img.onerror = () => window.open(imgUrl, "_blank");
            img.src = imgUrl;
        } catch {
            window.open(imgUrl, "_blank");
        }
    }

    function playPreviewTrack(track: typeof ROYALTY_FREE_CATALOG[0]) {
        if (playingTrackId === track.id) {
            audioRef.current?.pause();
            setPlayingTrackId(null);
            return;
        }
        const blob = generateWavBlob(track.freq, track.bpm, 6);
        const url = URL.createObjectURL(blob);
        if (audioRef.current) {
            audioRef.current.pause();
        }
        const audio = new Audio(url);
        audio.onended = () => setPlayingTrackId(null);
        audio.play();
        audioRef.current = audio;
        setPlayingTrackId(track.id);
    }

    function downloadTrackWav(track: typeof ROYALTY_FREE_CATALOG[0]) {
        const blob = generateWavBlob(track.freq, track.bpm, 12);
        const a = document.createElement("a");
        a.href = URL.createObjectURL(blob);
        a.download = `${track.id}-${track.bpm}bpm.wav`;
        a.click();
    }

    const isPureCalculator = [
        "watch-time-calculator",
        "views-to-money",
        "advanced-money-calculator",
        "live-stream-calculator",
    ].includes(toolId);

    const needsSecondaryKeyword = ["rank-checker", "seo-score-checker", "comment-finder"].includes(toolId);
    const isTopicInput = [
        "keyword-finder",
        "tag-finder",
        "find-youtube-channel",
        "channel-ideas",
        "hashtag-generator",
        "clickbait-title-generator",
    ].includes(toolId);

    const placeholderText = isTopicInput
        ? "Enter topic, niche, or search keyword (e.g. Python FastAPI tutorial)..."
        : ["channel-id-finder", "channel-history-viewer", "profile-downloader", "live-subscriber-count"].includes(toolId)
        ? "Paste YouTube Channel URL, @handle, or Video URL..."
        : "Paste YouTube Video URL or Video ID...";

    const selectedNiche = NICHE_CPMS[niche] || NICHE_CPMS.tech;
    const creatorShare = 0.55;

    return (
        <AppLayout>
            <div style={{ maxWidth: theaterMode ? "1180px" : "920px", margin: "0 auto", padding: "40px 24px 90px", transition: "max-width 0.25s ease" }}>
                {/* Breadcrumb & Tool Number */}
                <div className="flex items-center justify-between mb-4 flex-wrap gap-2">
                    <div className="flex items-center gap-2">
                        <span className="pill" style={{ fontSize: "11px", color: tool.color, borderColor: `${tool.color}40`, background: `${tool.color}15` }}>
                            Tool #{tool.number} • {tool.group}
                        </span>
                        {tool.badge && (
                            <span className="pill" style={{ fontSize: "10px", fontWeight: 700, background: "rgba(255,45,45,0.15)", color: "#FF2D2D" }}>
                                {tool.badge}
                            </span>
                        )}
                    </div>
                    <Link href="/more-tools" style={{ fontSize: "12px", color: "#A0A0A0", textDecoration: "none" }}>
                        View All 43+ YouTube Tools →
                    </Link>
                </div>

                {/* Header */}
                <div className="flex items-center gap-3 mb-6">
                    <div style={{ width: "46px", height: "46px", borderRadius: "12px", background: `${tool.color}18`, border: `1px solid ${tool.color}35`, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
                        <Sparkles size={22} style={{ color: tool.color }} />
                    </div>
                    <div>
                        <h1 style={{ fontFamily: "'Sora', sans-serif", fontWeight: 700, fontSize: "26px", color: "#fff" }}>{tool.title}</h1>
                        <p style={{ color: "#808080", fontSize: "14px", lineHeight: 1.5 }}>{tool.subtitle}</p>
                    </div>
                </div>

                {/* Disclosure Banner if present */}
                {tool.disclosure && (
                    <div className="mb-6 p-4 rounded-xl flex items-start gap-3" style={{ background: "rgba(59,130,246,0.07)", border: "1px solid rgba(59,130,246,0.22)", fontSize: "12.5px", color: "#93C5FD", lineHeight: 1.55 }}>
                        <Info size={16} className="flex-shrink-0 mt-0.5" />
                        <span>{tool.disclosure}</span>
                    </div>
                )}

                {/* Input Bar (for tools that query backend or optionally load a video) */}
                {!isPureCalculator && toolId !== "royalty-free-music" && (
                    <div className="glass-card p-5 mb-6">
                        <div className="flex flex-col gap-3">
                            <div className="flex gap-3 flex-wrap md:flex-nowrap">
                                <div className="relative flex-1 min-w-[240px]">
                                    <Search size={16} className="absolute left-4 top-1/2 -translate-y-1/2" style={{ color: "#606060" }} />
                                    <input
                                        type="text"
                                        value={input}
                                        onChange={(e) => setInput(e.target.value)}
                                        onKeyDown={(e) => e.key === "Enter" && !loading && executeTool()}
                                        placeholder={placeholderText}
                                        className="input-field"
                                        style={{ paddingLeft: "44px", fontSize: "15px", height: "50px" }}
                                    />
                                </div>
                                <button
                                    onClick={executeTool}
                                    disabled={loading || (!input.trim() && !audioFile)}
                                    className="btn-red flex items-center justify-center gap-2"
                                    style={{ padding: "0 24px", height: "50px", fontWeight: 600, minWidth: "150px", opacity: !input.trim() && !audioFile ? 0.5 : 1 }}
                                >
                                    {loading ? <><Loader2 size={16} className="animate-spin" /> Processing...</> : <><Search size={16} /> Analyze</>}
                                </button>
                            </div>

                            {needsSecondaryKeyword && (
                                <input
                                    type="text"
                                    value={secondaryInput}
                                    onChange={(e) => setSecondaryInput(e.target.value)}
                                    placeholder={
                                        toolId === "comment-finder"
                                            ? "Filter comments by keyword or @author (optional)..."
                                            : "Target SEO keyword to check (e.g. Next.js tutorial)..."
                                    }
                                    className="input-field"
                                    style={{ height: "44px", fontSize: "14px" }}
                                />
                            )}

                            {toolId === "comment-generator" && (
                                <div className="flex items-center gap-2 flex-wrap pt-1">
                                    <span style={{ fontSize: "12px", color: "#606060" }}>Comment Tone:</span>
                                    {["supportive", "question", "timestamp", "constructive", "witty"].map((t) => (
                                        <button
                                            key={t}
                                            onClick={() => setTone(t)}
                                            className="pill capitalize"
                                            style={{
                                                fontSize: "12px",
                                                background: tone === t ? "rgba(255,45,45,0.15)" : undefined,
                                                borderColor: tone === t ? "rgba(255,45,45,0.5)" : undefined,
                                                color: tone === t ? "#FF2D2D" : undefined,
                                            }}
                                        >
                                            {t}
                                        </button>
                                    ))}
                                </div>
                            )}

                            {toolId === "bpm-finder" && (
                                <div className="flex items-center justify-between pt-2 flex-wrap gap-3" style={{ borderTop: "1px solid rgba(255,255,255,0.06)" }}>
                                    <div className="flex items-center gap-3">
                                        <input
                                            ref={fileInputRef}
                                            type="file"
                                            accept="audio/*,video/*"
                                            style={{ display: "none" }}
                                            onChange={(e) => setAudioFile(e.target.files?.[0] || null)}
                                        />
                                        <button onClick={() => fileInputRef.current?.click()} className="btn-ghost flex items-center gap-2" style={{ padding: "8px 14px", fontSize: "12px" }}>
                                            <Upload size={14} /> {audioFile ? audioFile.name : "Or Upload Local Audio File (MP3/WAV/M4A)"}
                                        </button>
                                        {audioFile && (
                                            <button onClick={() => setAudioFile(null)} className="btn-ghost" style={{ padding: "6px 10px", fontSize: "11px" }}>
                                                Clear File
                                            </button>
                                        )}
                                    </div>
                                    <span style={{ fontSize: "11px", color: "#606060" }}>Analyzes first 60s via FFmpeg + Onset Autocorrelation</span>
                                </div>
                            )}
                        </div>

                        {error && (
                            <div className="mt-3 flex items-center gap-2 p-3 rounded-lg" style={{ background: "rgba(255,45,45,0.08)", border: "1px solid rgba(255,45,45,0.2)", fontSize: "13px", color: "#FF6B6B" }}>
                                <AlertCircle size={14} /> {error}
                            </div>
                        )}
                    </div>
                )}

                {/* ── CALCULATOR TOOLS (33, 34, 35, 36, 37, 5) ── */}
                {["money-calculator", "views-to-money", "video-money-calculator", "advanced-money-calculator", "watch-time-calculator", "live-stream-calculator"].includes(toolId) && (
                    <div className="glass-card p-6 mb-6">
                        <h2 style={{ fontFamily: "'Sora', sans-serif", fontWeight: 700, fontSize: "18px", color: "#fff", marginBottom: "16px" }}>
                            {toolId === "watch-time-calculator"
                                ? "Watch Time & YPP 4,000-Hour Threshold Calculator"
                                : toolId === "live-stream-calculator"
                                ? "Live Stream Earnings Estimator"
                                : "Interactive Revenue & RPM Calculator"}
                        </h2>

                        {result?.title && (
                            <div className="mb-5 p-4 rounded-xl flex items-center gap-4" style={{ background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.07)" }}>
                                {result.thumbnail && <img src={result.thumbnail} alt="" style={{ width: "110px", height: "62px", objectFit: "cover", borderRadius: "6px" }} />}
                                <div>
                                    <p style={{ fontSize: "14px", fontWeight: 600, color: "#fff" }}>{result.title}</p>
                                    <p style={{ fontSize: "12px", color: "#A0A0A0" }}>{result.channel} • {Number(result.views || 0).toLocaleString()} public views • {result.duration}</p>
                                </div>
                            </div>
                        )}

                        {toolId === "watch-time-calculator" ? (
                            <div className="space-y-5">
                                <div className="grid md:grid-cols-3 gap-4">
                                    <div>
                                        <label style={{ fontSize: "12px", color: "#A0A0A0", display: "block", marginBottom: "6px" }}>Views Count</label>
                                        <input type="number" value={dailyViews} onChange={(e) => setDailyViews(Math.max(0, Number(e.target.value)))} className="input-field" />
                                    </div>
                                    <div>
                                        <label style={{ fontSize: "12px", color: "#A0A0A0", display: "block", marginBottom: "6px" }}>Video Length (Minutes)</label>
                                        <input type="number" value={videoLengthMin} onChange={(e) => setVideoLengthMin(Math.max(1, Number(e.target.value)))} className="input-field" />
                                    </div>
                                    <div>
                                        <label style={{ fontSize: "12px", color: "#A0A0A0", display: "block", marginBottom: "6px" }}>Avg Retention ({avgRetentionPct}%)</label>
                                        <input type="range" min={5} max={100} value={avgRetentionPct} onChange={(e) => setAvgRetentionPct(Number(e.target.value))} style={{ width: "100%", accentColor: "#FF2D2D", marginTop: "10px" }} />
                                    </div>
                                </div>
                                <div>
                                    <label style={{ fontSize: "12px", color: "#A0A0A0", display: "block", marginBottom: "6px" }}>Current Channel Watch Hours (toward 4,000 hr YPP goal)</label>
                                    <input type="number" value={currentWatchHours} onChange={(e) => setCurrentWatchHours(Math.max(0, Number(e.target.value)))} className="input-field" style={{ maxWidth: "260px" }} />
                                </div>
                                {(() => {
                                    const avgWatchedMin = videoLengthMin * (avgRetentionPct / 100);
                                    const totalMinutes = dailyViews * avgWatchedMin;
                                    const generatedHours = totalMinutes / 60;
                                    const remainingHours = Math.max(0, 4000 - currentWatchHours);
                                    const viewsNeededForYpp = avgWatchedMin > 0 ? Math.ceil((remainingHours * 60) / avgWatchedMin) : 0;
                                    return (
                                        <div className="grid md:grid-cols-3 gap-4 pt-3">
                                            <div className="p-4 rounded-xl" style={{ background: "rgba(59,130,246,0.08)", border: "1px solid rgba(59,130,246,0.2)" }}>
                                                <p style={{ fontSize: "11px", color: "#93C5FD", textTransform: "uppercase" }}>Total Watch Time</p>
                                                <p style={{ fontSize: "24px", fontWeight: 800, color: "#fff" }}>{generatedHours.toFixed(1)} hrs</p>
                                                <p style={{ fontSize: "12px", color: "#A0A0A0" }}>{Math.round(totalMinutes).toLocaleString()} minutes</p>
                                            </div>
                                            <div className="p-4 rounded-xl" style={{ background: "rgba(16,185,129,0.08)", border: "1px solid rgba(16,185,129,0.2)" }}>
                                                <p style={{ fontSize: "11px", color: "#6EE7B7", textTransform: "uppercase" }}>Avg View Duration</p>
                                                <p style={{ fontSize: "24px", fontWeight: 800, color: "#fff" }}>{avgWatchedMin.toFixed(1)} min</p>
                                                <p style={{ fontSize: "12px", color: "#A0A0A0" }}>{avgRetentionPct}% of {videoLengthMin}m video</p>
                                            </div>
                                            <div className="p-4 rounded-xl" style={{ background: "rgba(245,158,11,0.08)", border: "1px solid rgba(245,158,11,0.2)" }}>
                                                <p style={{ fontSize: "11px", color: "#FCD34D", textTransform: "uppercase" }}>Views Needed for 4,000 Hrs</p>
                                                <p style={{ fontSize: "24px", fontWeight: 800, color: "#fff" }}>{viewsNeededForYpp.toLocaleString()}</p>
                                                <p style={{ fontSize: "12px", color: "#A0A0A0" }}>{remainingHours.toFixed(0)} hours remaining</p>
                                            </div>
                                        </div>
                                    );
                                })()}
                            </div>
                        ) : toolId === "live-stream-calculator" ? (
                            <div className="space-y-5">
                                <div className="grid md:grid-cols-3 gap-4">
                                    <div>
                                        <label style={{ fontSize: "12px", color: "#A0A0A0", display: "block", marginBottom: "6px" }}>Avg Concurrent Viewers</label>
                                        <input type="number" value={liveViewers} onChange={(e) => setLiveViewers(Math.max(1, Number(e.target.value)))} className="input-field" />
                                    </div>
                                    <div>
                                        <label style={{ fontSize: "12px", color: "#A0A0A0", display: "block", marginBottom: "6px" }}>Stream Duration (Hours)</label>
                                        <input type="number" value={liveHours} onChange={(e) => setLiveHours(Math.max(0.5, Number(e.target.value)))} className="input-field" />
                                    </div>
                                    <div>
                                        <label style={{ fontSize: "12px", color: "#A0A0A0", display: "block", marginBottom: "6px" }}>New Memberships</label>
                                        <input type="number" value={membersCount} onChange={(e) => setMembersCount(Math.max(0, Number(e.target.value)))} className="input-field" />
                                    </div>
                                </div>
                                {(() => {
                                    const estTotalViews = liveViewers * liveHours * 3.2;
                                    const adRev = (estTotalViews / 1000) * 4.5;
                                    const superChatNet = liveViewers * 0.18 * 0.7; // after YouTube 30% cut
                                    const memberNet = membersCount * 4.99 * 0.7;
                                    const totalStream = adRev + superChatNet + memberNet;
                                    return (
                                        <div className="grid md:grid-cols-4 gap-4 pt-3">
                                            <div className="p-4 rounded-xl" style={{ background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.07)" }}>
                                                <p style={{ fontSize: "11px", color: "#A0A0A0" }}>Live Ad Revenue</p>
                                                <p style={{ fontSize: "20px", fontWeight: 700, color: "#fff" }}>${adRev.toFixed(2)}</p>
                                            </div>
                                            <div className="p-4 rounded-xl" style={{ background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.07)" }}>
                                                <p style={{ fontSize: "11px", color: "#A0A0A0" }}>Super Chats (70% Net)</p>
                                                <p style={{ fontSize: "20px", fontWeight: 700, color: "#fff" }}>${superChatNet.toFixed(2)}</p>
                                            </div>
                                            <div className="p-4 rounded-xl" style={{ background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.07)" }}>
                                                <p style={{ fontSize: "11px", color: "#A0A0A0" }}>Memberships (70% Net)</p>
                                                <p style={{ fontSize: "20px", fontWeight: 700, color: "#fff" }}>${memberNet.toFixed(2)}</p>
                                            </div>
                                            <div className="p-4 rounded-xl" style={{ background: "rgba(16,185,129,0.1)", border: "1px solid rgba(16,185,129,0.3)" }}>
                                                <p style={{ fontSize: "11px", color: "#10B981", fontWeight: 700 }}>Estimated Stream Total</p>
                                                <p style={{ fontSize: "22px", fontWeight: 800, color: "#10B981" }}>${totalStream.toFixed(2)}</p>
                                            </div>
                                        </div>
                                    );
                                })()}
                            </div>
                        ) : (
                            <div className="space-y-5">
                                <div className="grid md:grid-cols-3 gap-4">
                                    <div>
                                        <label style={{ fontSize: "12px", color: "#A0A0A0", display: "block", marginBottom: "6px" }}>
                                            {toolId === "money-calculator" ? "Daily Views" : "Total Video Views"}
                                        </label>
                                        <input type="number" value={dailyViews} onChange={(e) => setDailyViews(Math.max(0, Number(e.target.value)))} className="input-field" />
                                    </div>
                                    <div>
                                        <label style={{ fontSize: "12px", color: "#A0A0A0", display: "block", marginBottom: "6px" }}>Content Niche</label>
                                        <select value={niche} onChange={(e) => { setNiche(e.target.value); setCustomRpm(NICHE_CPMS[e.target.value].avg * 0.55); }} className="input-field">
                                            {Object.entries(NICHE_CPMS).map(([k, v]) => (
                                                <option key={k} value={k}>{v.label} (${v.avg} Avg CPM)</option>
                                            ))}
                                        </select>
                                    </div>
                                    <div>
                                        <label style={{ fontSize: "12px", color: "#A0A0A0", display: "block", marginBottom: "6px" }}>Net Creator RPM (${customRpm.toFixed(2)})</label>
                                        <input type="range" min={0.5} max={25} step={0.25} value={customRpm} onChange={(e) => setCustomRpm(Number(e.target.value))} style={{ width: "100%", accentColor: "#FF2D2D", marginTop: "10px" }} />
                                    </div>
                                </div>

                                {toolId === "advanced-money-calculator" && (
                                    <div className="grid md:grid-cols-3 gap-4 pt-2">
                                        <div>
                                            <label style={{ fontSize: "12px", color: "#A0A0A0", display: "block", marginBottom: "6px" }}>Monthly Shorts Views ($0.06 RPM)</label>
                                            <input type="number" value={shortsViews} onChange={(e) => setShortsViews(Math.max(0, Number(e.target.value)))} className="input-field" />
                                        </div>
                                        <div>
                                            <label style={{ fontSize: "12px", color: "#A0A0A0", display: "block", marginBottom: "6px" }}>Sponsor Integration ($)</label>
                                            <input type="number" value={sponsorRate} onChange={(e) => setSponsorRate(Math.max(0, Number(e.target.value)))} className="input-field" />
                                        </div>
                                        <div>
                                            <label style={{ fontSize: "12px", color: "#A0A0A0", display: "block", marginBottom: "6px" }}>Channel Members ($4.99/mo)</label>
                                            <input type="number" value={membersCount} onChange={(e) => setMembersCount(Math.max(0, Number(e.target.value)))} className="input-field" />
                                        </div>
                                    </div>
                                )}

                                {(() => {
                                    const baseRev = (dailyViews / 1000) * customRpm;
                                    const lowRev = (dailyViews / 1000) * (selectedNiche.low * creatorShare);
                                    const highRev = (dailyViews / 1000) * (selectedNiche.high * creatorShare);
                                    const extras = toolId === "advanced-money-calculator"
                                        ? (shortsViews / 1000) * 0.06 + sponsorRate + membersCount * 4.99 * 0.7
                                        : 0;
                                    return (
                                        <div className="grid md:grid-cols-3 gap-4 pt-3">
                                            <div className="p-4 rounded-xl" style={{ background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.07)" }}>
                                                <p style={{ fontSize: "11px", color: "#A0A0A0", textTransform: "uppercase" }}>
                                                    {toolId === "money-calculator" ? "Estimated Daily" : "Conservative Estimate"}
                                                </p>
                                                <p style={{ fontSize: "24px", fontWeight: 800, color: "#fff" }}>
                                                    ${(toolId === "money-calculator" ? baseRev : lowRev).toFixed(2)}
                                                </p>
                                            </div>
                                            <div className="p-4 rounded-xl" style={{ background: "rgba(16,185,129,0.1)", border: "1px solid rgba(16,185,129,0.3)" }}>
                                                <p style={{ fontSize: "11px", color: "#10B981", textTransform: "uppercase", fontWeight: 700 }}>
                                                    {toolId === "money-calculator" ? "Estimated Monthly (30d)" : "Expected Net Creator Payout"}
                                                </p>
                                                <p style={{ fontSize: "26px", fontWeight: 800, color: "#10B981" }}>
                                                    ${(toolId === "money-calculator" ? baseRev * 30 : baseRev + extras).toFixed(2)}
                                                </p>
                                            </div>
                                            <div className="p-4 rounded-xl" style={{ background: "rgba(139,92,246,0.1)", border: "1px solid rgba(139,92,246,0.25)" }}>
                                                <p style={{ fontSize: "11px", color: "#C4B5FD", textTransform: "uppercase" }}>
                                                    {toolId === "money-calculator" ? "Estimated Yearly (365d)" : "High-CPM Benchmark"}
                                                </p>
                                                <p style={{ fontSize: "24px", fontWeight: 800, color: "#fff" }}>
                                                    ${(toolId === "money-calculator" ? baseRev * 365 : highRev + extras).toFixed(2)}
                                                </p>
                                            </div>
                                        </div>
                                    );
                                })()}
                            </div>
                        )}
                    </div>
                )}

                {/* ── ROYALTY-FREE MUSIC (Tool #39) ── */}
                {toolId === "royalty-free-music" && (
                    <div className="glass-card p-6 mb-6">
                        <div className="flex items-center justify-between mb-5 flex-wrap gap-3">
                            <div>
                                <h2 style={{ fontFamily: "'Sora', sans-serif", fontWeight: 700, fontSize: "18px", color: "#fff" }}>
                                    CC0 Royalty-Free Backing Loops &amp; Attribution Builder
                                </h2>
                                <p style={{ fontSize: "13px", color: "#808080" }}>Preview and download 100% copyright-safe synthesized WAV loops for your videos.</p>
                            </div>
                            <div className="flex gap-2">
                                {["All", "Chill / Study", "Tech / Coding", "Vlog / Documentary", "Intro / Outro"].map((m) => (
                                    <button key={m} onClick={() => setMoodFilter(m)} className="pill" style={{ fontSize: "11px", background: moodFilter === m ? "rgba(16,185,129,0.15)" : undefined, color: moodFilter === m ? "#10B981" : undefined }}>
                                        {m}
                                    </button>
                                ))}
                            </div>
                        </div>

                        <div className="space-y-3">
                            {ROYALTY_FREE_CATALOG.filter((t) => moodFilter === "All" || t.mood === moodFilter).map((track) => (
                                <div key={track.id} className="p-4 rounded-xl flex items-center justify-between flex-wrap gap-4" style={{ background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.07)" }}>
                                    <div className="flex items-center gap-3">
                                        <button onClick={() => playPreviewTrack(track)} className="btn-red flex items-center justify-center" style={{ width: "38px", height: "38px", borderRadius: "50%", padding: 0 }}>
                                            <Play size={15} />
                                        </button>
                                        <div>
                                            <p style={{ fontSize: "14px", fontWeight: 600, color: "#fff" }}>{track.title}</p>
                                            <p style={{ fontSize: "12px", color: "#A0A0A0" }}>{track.mood} • {track.bpm} BPM • {track.license}</p>
                                        </div>
                                    </div>
                                    <div className="flex items-center gap-2">
                                        <button
                                            onClick={() => copyText(`Music: "${track.title}" by ${track.author} (${track.license})`, track.id)}
                                            className="btn-ghost flex items-center gap-1.5"
                                            style={{ padding: "7px 12px", fontSize: "12px" }}
                                        >
                                            {copied === track.id ? <><Check size={13} /> Attribution Copied</> : <><Copy size={13} /> Copy Credit</>}
                                        </button>
                                        <button onClick={() => downloadTrackWav(track)} className="btn-red flex items-center gap-1.5" style={{ padding: "7px 14px", fontSize: "12px" }}>
                                            <Download size={13} /> Download WAV
                                        </button>
                                    </div>
                                </div>
                            ))}
                        </div>
                    </div>
                )}

                {/* ── DYNAMIC RESULTS DISPLAY FOR BACKEND-POWERED TOOLS ── */}
                {result && (
                    <div className="space-y-6" style={{ animation: "slideUp 0.3s ease-out" }}>
                        {/* Common Video/Channel Header Card if present */}
                        {(result.title || result.channel) && !["find-youtube-channel", "keyword-finder"].includes(toolId) && (
                            <div className="glass-card p-5 flex items-center justify-between flex-wrap gap-4">
                                <div className="flex items-center gap-4 min-w-0">
                                    {(result.thumbnail || result.avatar) && (
                                        <img
                                            src={result.thumbnail || result.avatar}
                                            alt=""
                                            style={{
                                                width: result.avatar && !result.thumbnail ? "64px" : "128px",
                                                height: result.avatar && !result.thumbnail ? "64px" : "72px",
                                                objectFit: "cover",
                                                borderRadius: result.avatar && !result.thumbnail ? "50%" : "8px",
                                            }}
                                        />
                                    )}
                                    <div className="min-w-0">
                                        <h2 style={{ fontSize: "17px", fontWeight: 700, color: "#fff", marginBottom: "4px" }}>
                                            {result.title || result.channel}
                                        </h2>
                                        <p style={{ fontSize: "13px", color: "#A0A0A0" }}>
                                            {result.channel && result.title ? `${result.channel} • ` : ""}
                                            {result.duration ? `${result.duration} • ` : ""}
                                            {result.views !== undefined ? `${Number(result.views || 0).toLocaleString()} views` : ""}
                                            {result.subscribers_text ? ` • ${result.subscribers_text} subscribers` : ""}
                                        </p>
                                    </div>
                                </div>
                                <div className="flex items-center gap-2">
                                    {["like-counter", "live-subscriber-count"].includes(toolId) && (
                                        <button
                                            onClick={() => setAutoRefresh(!autoRefresh)}
                                            className="btn-ghost flex items-center gap-1.5"
                                            style={{ padding: "8px 12px", fontSize: "12px", color: autoRefresh ? "#10B981" : undefined }}
                                        >
                                            <RefreshCw size={13} className={autoRefresh ? "animate-spin" : ""} />
                                            {autoRefresh ? "Live Polling (20s)" : "Enable Auto-Refresh"}
                                        </button>
                                    )}
                                    <button onClick={() => downloadJson(result, `${toolId}-result.json`)} className="btn-ghost flex items-center gap-1.5" style={{ padding: "8px 12px", fontSize: "12px" }}>
                                        <Download size={13} /> Export JSON
                                    </button>
                                </div>
                            </div>
                        )}

                        {/* 1. Monetization Checker */}
                        {toolId === "monetization-checker" && result.verdict && (
                            <div className="glass-card p-6">
                                <div className="flex items-center justify-between mb-4 pb-4" style={{ borderBottom: "1px solid rgba(255,255,255,0.06)" }}>
                                    <div>
                                        <span style={{ fontSize: "12px", color: "#A0A0A0", textTransform: "uppercase" }}>Monetization Verdict</span>
                                        <h3 style={{ fontSize: "22px", fontWeight: 800, color: "#10B981" }}>{result.verdict}</h3>
                                    </div>
                                    <div className="text-right">
                                        <span style={{ fontSize: "12px", color: "#A0A0A0" }}>Confidence Score</span>
                                        <p style={{ fontSize: "24px", fontWeight: 800, color: "#fff" }}>{result.confidence_score}/100</p>
                                    </div>
                                </div>
                                <div className="space-y-3">
                                    {(result.signals || []).map((s: any, i: number) => (
                                        <div key={i} className="p-3.5 rounded-xl flex items-center justify-between" style={{ background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.06)" }}>
                                            <div>
                                                <p style={{ fontSize: "14px", fontWeight: 600, color: "#fff" }}>{s.signal}</p>
                                                <p style={{ fontSize: "12.5px", color: "#A0A0A0" }}>{s.detail}</p>
                                            </div>
                                            <span className="pill uppercase" style={{ fontSize: "11px", color: s.status === "pass" || s.status === "positive" ? "#10B981" : "#F59E0B" }}>
                                                {s.status}
                                            </span>
                                        </div>
                                    ))}
                                </div>
                            </div>
                        )}

                        {/* 2, 18, 41, 42. Channel ID / History / Profile / Live Subscribers */}
                        {["channel-id-finder", "channel-history-viewer", "profile-downloader", "live-subscriber-count"].includes(toolId) && result.channel_id && (
                            <div className="glass-card p-6 space-y-5">
                                <div className="grid md:grid-cols-3 gap-4">
                                    <div className="p-4 rounded-xl" style={{ background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.06)" }}>
                                        <p style={{ fontSize: "11px", color: "#A0A0A0" }}>Canonical Channel ID</p>
                                        <div className="flex items-center justify-between mt-1">
                                            <code style={{ fontSize: "14px", fontWeight: 700, color: "#fff" }}>{result.channel_id}</code>
                                            <button onClick={() => copyText(result.channel_id, "cid")} className="btn-ghost" style={{ padding: "4px 8px", fontSize: "11px" }}>
                                                {copied === "cid" ? "Copied" : "Copy"}
                                            </button>
                                        </div>
                                    </div>
                                    <div className="p-4 rounded-xl" style={{ background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.06)" }}>
                                        <p style={{ fontSize: "11px", color: "#A0A0A0" }}>Public Subscribers</p>
                                        <p style={{ fontSize: "22px", fontWeight: 800, color: "#10B981", marginTop: "2px" }}>
                                            {result.subscribers ? Number(result.subscribers).toLocaleString() : result.subscribers_text || "Hidden"}
                                        </p>
                                    </div>
                                    <div className="p-4 rounded-xl" style={{ background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.06)" }}>
                                        <p style={{ fontSize: "11px", color: "#A0A0A0" }}>Uploads Playlist / RSS</p>
                                        <p style={{ fontSize: "13px", fontWeight: 600, color: "#fff", marginTop: "4px" }}>{result.uploads_playlist_id || "—"}</p>
                                        {result.rss_feed_url && (
                                            <button onClick={() => copyText(result.rss_feed_url, "rss")} style={{ fontSize: "11px", color: "#3B82F6", background: "none", border: "none", cursor: "pointer", padding: 0 }}>
                                                {copied === "rss" ? "RSS URL Copied!" : "Copy RSS Feed URL"}
                                            </button>
                                        )}
                                    </div>
                                </div>

                                {(result.avatar || result.banner) && (
                                    <div className="grid md:grid-cols-2 gap-4">
                                        {result.avatar && (
                                            <div className="p-4 rounded-xl flex items-center gap-4" style={{ background: "rgba(255,255,255,0.02)", border: "1px solid rgba(255,255,255,0.06)" }}>
                                                <img src={result.avatar} alt="Avatar" style={{ width: "72px", height: "72px", borderRadius: "50%", objectFit: "cover" }} />
                                                <div>
                                                    <p style={{ fontSize: "14px", fontWeight: 600, color: "#fff", marginBottom: "6px" }}>Channel Profile Picture</p>
                                                    <a href={result.avatar} target="_blank" rel="noopener noreferrer" className="btn-red inline-flex items-center gap-1.5" style={{ padding: "6px 12px", fontSize: "12px", textDecoration: "none" }}>
                                                        <Download size={12} /> Open Full Avatar
                                                    </a>
                                                </div>
                                            </div>
                                        )}
                                        {result.banner && (
                                            <div className="p-4 rounded-xl flex items-center gap-4" style={{ background: "rgba(255,255,255,0.02)", border: "1px solid rgba(255,255,255,0.06)" }}>
                                                <img src={result.banner} alt="Banner" style={{ width: "120px", height: "68px", borderRadius: "8px", objectFit: "cover" }} />
                                                <div>
                                                    <p style={{ fontSize: "14px", fontWeight: 600, color: "#fff", marginBottom: "6px" }}>Channel Banner Art</p>
                                                    <a href={result.banner} target="_blank" rel="noopener noreferrer" className="btn-ghost inline-flex items-center gap-1.5" style={{ padding: "6px 12px", fontSize: "12px", textDecoration: "none" }}>
                                                        <Download size={12} /> Open Banner
                                                    </a>
                                                </div>
                                            </div>
                                        )}
                                    </div>
                                )}

                                {Array.isArray(result.recent_videos) && result.recent_videos.length > 0 && (
                                    <div>
                                        <h4 style={{ fontSize: "14px", fontWeight: 600, color: "#fff", marginBottom: "10px" }}>Recent Channel Uploads</h4>
                                        <div className="grid md:grid-cols-2 gap-3">
                                            {result.recent_videos.map((v: any) => (
                                                <a key={v.video_id} href={v.url} target="_blank" rel="noopener noreferrer" className="p-3 rounded-xl flex items-center gap-3 hover:bg-white/5" style={{ border: "1px solid rgba(255,255,255,0.06)", textDecoration: "none" }}>
                                                    <img src={v.thumbnail} alt="" style={{ width: "96px", height: "54px", objectFit: "cover", borderRadius: "6px" }} />
                                                    <div className="min-w-0 flex-1">
                                                        <p style={{ fontSize: "13px", fontWeight: 600, color: "#fff", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{v.title}</p>
                                                        <p style={{ fontSize: "11px", color: "#A0A0A0" }}>{v.views ? `${Number(v.views).toLocaleString()} views` : v.video_id}</p>
                                                    </div>
                                                </a>
                                            ))}
                                        </div>
                                    </div>
                                )}
                            </div>
                        )}

                        {/* 3 & 14. Image Tool & Thumbnail Viewer */}
                        {["image-tool", "thumbnail-viewer"].includes(toolId) && result.variants && (
                            <div className="glass-card p-6 space-y-6">
                                {toolId === "image-tool" && (
                                    <div className="p-4 rounded-xl" style={{ background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.08)" }}>
                                        <h3 style={{ fontSize: "14px", fontWeight: 600, color: "#fff", marginBottom: "10px" }}>Custom Resize &amp; Format Converter</h3>
                                        <div className="flex flex-wrap items-center gap-3">
                                            {[
                                                { l: "1280×720 (16:9 HD)", w: 1280, h: 720 },
                                                { l: "1920×1080 (Full HD)", w: 1920, h: 1080 },
                                                { l: "1080×1080 (1:1 Square)", w: 1080, h: 1080 },
                                                { l: "1080×1920 (9:16 Shorts)", w: 1080, h: 1920 },
                                            ].map((p) => (
                                                <button key={p.l} onClick={() => { setTargetWidth(p.w); setTargetHeight(p.h); }} className="pill" style={{ fontSize: "11px", background: targetWidth === p.w && targetHeight === p.h ? "rgba(236,72,153,0.15)" : undefined, color: targetWidth === p.w && targetHeight === p.h ? "#EC4899" : undefined }}>
                                                    {p.l}
                                                </button>
                                            ))}
                                            <select value={imgFormat} onChange={(e) => setImgFormat(e.target.value as any)} className="input-field" style={{ width: "auto", padding: "6px 12px", fontSize: "12px" }}>
                                                <option value="jpeg">JPG</option>
                                                <option value="png">PNG</option>
                                                <option value="webp">WebP</option>
                                            </select>
                                            <button onClick={() => handleExportResizedImage(result.best_thumbnail)} className="btn-red flex items-center gap-1.5" style={{ padding: "8px 16px", fontSize: "12px" }}>
                                                <Download size={13} /> Export {targetWidth}×{targetHeight} {imgFormat.toUpperCase()}
                                            </button>
                                        </div>
                                    </div>
                                )}

                                <div className="grid md:grid-cols-2 gap-4">
                                    {result.variants.map((v: any) => (
                                        <div key={v.key} className="p-4 rounded-xl" style={{ background: "rgba(255,255,255,0.02)", border: "1px solid rgba(255,255,255,0.07)", opacity: v.available ? 1 : 0.5 }}>
                                            <img src={v.url} alt={v.label} style={{ width: "100%", height: "160px", objectFit: "cover", borderRadius: "8px", marginBottom: "10px" }} />
                                            <div className="flex items-center justify-between">
                                                <div>
                                                    <p style={{ fontSize: "14px", fontWeight: 600, color: "#fff" }}>{v.label}</p>
                                                    <p style={{ fontSize: "12px", color: "#A0A0A0" }}>{v.width}×{v.height} • {v.available ? `${((v.size_bytes || 0) / 1024).toFixed(1)} KB` : "Unavailable"}</p>
                                                </div>
                                                <a href={v.url} target="_blank" rel="noopener noreferrer" className="btn-ghost flex items-center gap-1" style={{ padding: "6px 12px", fontSize: "12px", textDecoration: "none" }}>
                                                    <ExternalLink size={12} /> Open
                                                </a>
                                            </div>
                                        </div>
                                    ))}
                                </div>
                            </div>
                        )}

                        {/* 4, 27, 31. Tags & Hashtags */}
                        {["tag-extractor", "tag-finder", "hashtag-generator"].includes(toolId) && (
                            <div className="glass-card p-6 space-y-5">
                                {result.tags && (
                                    <div>
                                        <div className="flex items-center justify-between mb-3">
                                            <h3 style={{ fontSize: "15px", fontWeight: 600, color: "#fff" }}>
                                                Tags ({result.tags.length}) {result.char_count ? `• ${result.char_count}/500 chars` : ""}
                                            </h3>
                                            <div className="flex gap-2">
                                                <button onClick={() => copyText(result.comma_separated || result.tags.join(", "), "tags")} className="btn-red flex items-center gap-1.5" style={{ padding: "6px 14px", fontSize: "12px" }}>
                                                    {copied === "tags" ? <><Check size={12} /> Copied!</> : <><Copy size={12} /> Copy Comma-Separated</>}
                                                </button>
                                                <button onClick={() => downloadText((result.tags || []).join("\n"), "youtube-tags.txt")} className="btn-ghost flex items-center gap-1.5" style={{ padding: "6px 12px", fontSize: "12px" }}>
                                                    <Download size={12} /> .TXT
                                                </button>
                                            </div>
                                        </div>
                                        {result.tags.length === 0 ? (
                                            <p style={{ fontSize: "13px", color: "#A0A0A0" }}>This video does not define any public meta keywords/tags.</p>
                                        ) : (
                                            <div className="flex flex-wrap gap-2">
                                                {result.tags.map((t: string) => (
                                                    <button key={t} onClick={() => copyText(t, t)} className="pill" style={{ fontSize: "12px" }}>
                                                        {t} {copied === t ? "✓" : ""}
                                                    </button>
                                                ))}
                                            </div>
                                        )}
                                    </div>
                                )}

                                {result.hashtags && result.hashtags.length > 0 && (
                                    <div>
                                        <div className="flex items-center justify-between mb-3">
                                            <h3 style={{ fontSize: "15px", fontWeight: 600, color: "#fff" }}>Hashtags ({result.hashtags.length})</h3>
                                            <button onClick={() => copyText(result.hashtags.join(" "), "hash")} className="btn-ghost flex items-center gap-1.5" style={{ padding: "6px 14px", fontSize: "12px" }}>
                                                {copied === "hash" ? "Copied!" : "Copy All Hashtags"}
                                            </button>
                                        </div>
                                        <div className="flex flex-wrap gap-2">
                                            {result.hashtags.map((h: string) => (
                                                <span key={h} className="pill" style={{ fontSize: "12.5px", color: "#06B6D4", borderColor: "rgba(6,182,212,0.3)", background: "rgba(6,182,212,0.08)" }}>
                                                    {h}
                                                </span>
                                            ))}
                                        </div>
                                    </div>
                                )}
                            </div>
                        )}

                        {/* 6. Shadowban Detector */}
                        {toolId === "shadowban-detector" && result.checks && (
                            <div className="glass-card p-6 space-y-4">
                                <div className="flex items-center justify-between pb-3" style={{ borderBottom: "1px solid rgba(255,255,255,0.06)" }}>
                                    <div>
                                        <p style={{ fontSize: "11px", color: "#A0A0A0", textTransform: "uppercase" }}>Discoverability Status</p>
                                        <h3 style={{ fontSize: "20px", fontWeight: 700, color: "#10B981" }}>{result.overall_status}</h3>
                                    </div>
                                </div>
                                <div className="space-y-3">
                                    {result.checks.map((c: any, idx: number) => (
                                        <div key={idx} className="p-4 rounded-xl flex items-center justify-between" style={{ background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.06)" }}>
                                            <div>
                                                <p style={{ fontSize: "14px", fontWeight: 600, color: "#fff" }}>{c.check}</p>
                                                <p style={{ fontSize: "12.5px", color: "#A0A0A0" }}>{c.detail}</p>
                                            </div>
                                            <span className="pill uppercase" style={{ fontSize: "11px", color: c.status === "pass" ? "#10B981" : "#F59E0B" }}>
                                                {c.status}
                                            </span>
                                        </div>
                                    ))}
                                </div>
                            </div>
                        )}

                        {/* 7, 10, 11. Comments Viewer, Comment Finder, Comment Sentiment */}
                        {["comments-viewer", "comment-finder", "comment-sentiment"].includes(toolId) && (
                            <div className="glass-card p-6 space-y-5">
                                {result.sentiment && (
                                    <div className="grid md:grid-cols-4 gap-4 pb-4" style={{ borderBottom: "1px solid rgba(255,255,255,0.06)" }}>
                                        <div className="p-4 rounded-xl" style={{ background: "rgba(16,185,129,0.08)", border: "1px solid rgba(16,185,129,0.2)" }}>
                                            <p style={{ fontSize: "11px", color: "#10B981" }}>Positive</p>
                                            <p style={{ fontSize: "24px", fontWeight: 800, color: "#fff" }}>{result.sentiment.positive_pct}%</p>
                                        </div>
                                        <div className="p-4 rounded-xl" style={{ background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.07)" }}>
                                            <p style={{ fontSize: "11px", color: "#A0A0A0" }}>Neutral</p>
                                            <p style={{ fontSize: "24px", fontWeight: 800, color: "#fff" }}>{result.sentiment.neutral_pct}%</p>
                                        </div>
                                        <div className="p-4 rounded-xl" style={{ background: "rgba(239,68,68,0.08)", border: "1px solid rgba(239,68,68,0.2)" }}>
                                            <p style={{ fontSize: "11px", color: "#EF4444" }}>Negative</p>
                                            <p style={{ fontSize: "24px", fontWeight: 800, color: "#fff" }}>{result.sentiment.negative_pct}%</p>
                                        </div>
                                        <div className="p-4 rounded-xl" style={{ background: "rgba(139,92,246,0.08)", border: "1px solid rgba(139,92,246,0.2)" }}>
                                            <p style={{ fontSize: "11px", color: "#C4B5FD" }}>Analyzed</p>
                                            <p style={{ fontSize: "24px", fontWeight: 800, color: "#fff" }}>{result.sentiment.total_analyzed}</p>
                                        </div>
                                    </div>
                                )}

                                <div className="space-y-3 max-h-[520px] overflow-y-auto pr-1">
                                    {(result.comments || result.sentiment?.sample_positive || []).map((c: any, idx: number) => (
                                        <div key={idx} className="p-3.5 rounded-xl" style={{ background: "rgba(255,255,255,0.02)", border: "1px solid rgba(255,255,255,0.06)" }}>
                                            <div className="flex items-center justify-between mb-1.5">
                                                <span style={{ fontSize: "13px", fontWeight: 600, color: "#fff" }}>{c.author}</span>
                                                <span style={{ fontSize: "11px", color: "#A0A0A0" }}>👍 {c.likes || 0} {c.time_text ? `• ${c.time_text}` : ""}</span>
                                            </div>
                                            <p style={{ fontSize: "13.5px", color: "#D0D0D0", lineHeight: 1.55 }}>{c.text}</p>
                                        </div>
                                    ))}
                                </div>
                            </div>
                        )}

                        {/* 8 & 9. Dislike Checker & Like Counter */}
                        {["dislike-checker", "like-counter"].includes(toolId) && (
                            <div className="glass-card p-6">
                                <div className="grid md:grid-cols-4 gap-4">
                                    <div className="p-4 rounded-xl" style={{ background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.07)" }}>
                                        <p style={{ fontSize: "11px", color: "#A0A0A0" }}>Official Public Views</p>
                                        <p style={{ fontSize: "24px", fontWeight: 800, color: "#fff" }}>{Number(result.views || 0).toLocaleString()}</p>
                                    </div>
                                    <div className="p-4 rounded-xl" style={{ background: "rgba(16,185,129,0.08)", border: "1px solid rgba(16,185,129,0.22)" }}>
                                        <p style={{ fontSize: "11px", color: "#10B981" }}>Official Public Likes</p>
                                        <p style={{ fontSize: "24px", fontWeight: 800, color: "#10B981" }}>{Number(result.likes || 0).toLocaleString()}</p>
                                    </div>
                                    <div className="p-4 rounded-xl" style={{ background: "rgba(249,115,22,0.08)", border: "1px solid rgba(249,115,22,0.22)" }}>
                                        <p style={{ fontSize: "11px", color: "#FB923C" }}>Estimated Dislikes (RYD)</p>
                                        <p style={{ fontSize: "24px", fontWeight: 800, color: "#FB923C" }}>
                                            {result.ryd_estimate?.dislikes !== undefined ? Number(result.ryd_estimate.dislikes).toLocaleString() : "N/A"}
                                        </p>
                                    </div>
                                    <div className="p-4 rounded-xl" style={{ background: "rgba(59,130,246,0.08)", border: "1px solid rgba(59,130,246,0.22)" }}>
                                        <p style={{ fontSize: "11px", color: "#93C5FD" }}>Like-to-View Ratio</p>
                                        <p style={{ fontSize: "24px", fontWeight: 800, color: "#fff" }}>{result.like_to_view_ratio_pct}%</p>
                                    </div>
                                </div>
                            </div>
                        )}

                        {/* 12. Comment Generator */}
                        {toolId === "comment-generator" && result.suggestions && (
                            <div className="glass-card p-6 space-y-3">
                                <h3 style={{ fontSize: "15px", fontWeight: 600, color: "#fff" }}>Generated Comment Ideas ({result.tone})</h3>
                                {result.suggestions.map((s: string, i: number) => (
                                    <div key={i} className="p-4 rounded-xl flex items-center justify-between gap-4" style={{ background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.06)" }}>
                                        <p style={{ fontSize: "14px", color: "#E0E0E0", lineHeight: 1.5 }}>{s}</p>
                                        <button onClick={() => copyText(s, `cg-${i}`)} className="btn-ghost flex-shrink-0" style={{ padding: "6px 12px", fontSize: "12px" }}>
                                            {copied === `cg-${i}` ? "Copied!" : "Copy"}
                                        </button>
                                    </div>
                                ))}
                            </div>
                        )}

                        {/* 13, 16, 21, 22. Description, Link, Metadata, Upload Date */}
                        {["description-viewer", "link-viewer", "metadata-viewer", "upload-date-finder"].includes(toolId) && (
                            <div className="glass-card p-6 space-y-5">
                                {toolId === "upload-date-finder" && (
                                    <div className="grid md:grid-cols-3 gap-4">
                                        <div className="p-4 rounded-xl" style={{ background: "rgba(16,185,129,0.08)", border: "1px solid rgba(16,185,129,0.2)" }}>
                                            <p style={{ fontSize: "11px", color: "#10B981" }}>Published Date</p>
                                            <p style={{ fontSize: "20px", fontWeight: 800, color: "#fff" }}>{result.published || "Unknown"}</p>
                                        </div>
                                        <div className="p-4 rounded-xl" style={{ background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.07)" }}>
                                            <p style={{ fontSize: "11px", color: "#A0A0A0" }}>Exact UTC Timestamp</p>
                                            <p style={{ fontSize: "14px", fontWeight: 600, color: "#fff", marginTop: "4px", fontFamily: "monospace" }}>
                                                {result.published_exact_utc || result.published || "—"}
                                            </p>
                                        </div>
                                        <div className="p-4 rounded-xl" style={{ background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.07)" }}>
                                            <p style={{ fontSize: "11px", color: "#A0A0A0" }}>Stream / Broadcast Status</p>
                                            <p style={{ fontSize: "16px", fontWeight: 700, color: "#fff", marginTop: "4px" }}>{result.live_status || "Standard Upload"}</p>
                                        </div>
                                    </div>
                                )}

                                {toolId === "link-viewer" && (
                                    <div>
                                        <h3 style={{ fontSize: "15px", fontWeight: 600, color: "#fff", marginBottom: "10px" }}>
                                            Extracted Outbound Links ({(result.links || []).length})
                                        </h3>
                                        {(result.links || []).length === 0 ? (
                                            <p style={{ fontSize: "13px", color: "#A0A0A0" }}>No outbound URLs found in this video description.</p>
                                        ) : (
                                            <div className="space-y-2">
                                                {result.links.map((lnk: any, i: number) => (
                                                    <div key={i} className="p-3 rounded-xl flex items-center justify-between gap-3" style={{ background: "rgba(255,255,255,0.02)", border: "1px solid rgba(255,255,255,0.06)" }}>
                                                        <div className="min-w-0 flex-1">
                                                            <span className="pill mr-2" style={{ fontSize: "10px" }}>{lnk.category}</span>
                                                            <a href={lnk.url} target="_blank" rel="noopener noreferrer" style={{ fontSize: "13px", color: "#60A5FA", wordBreak: "break-all" }}>{lnk.url}</a>
                                                        </div>
                                                        <button onClick={() => copyText(lnk.url, `lnk-${i}`)} className="btn-ghost" style={{ padding: "5px 10px", fontSize: "11px" }}>
                                                            {copied === `lnk-${i}` ? "Copied" : "Copy"}
                                                        </button>
                                                    </div>
                                                ))}
                                            </div>
                                        )}
                                    </div>
                                )}

                                {toolId === "metadata-viewer" && (
                                    <div className="grid md:grid-cols-3 gap-3">
                                        {[
                                            ["Video ID", result.id],
                                            ["Channel ID", result.channel_id || "—"],
                                            ["Duration", `${result.duration} (${result.duration_seconds}s)`],
                                            ["Available Qualities", (result.available_qualities || []).join(", ")],
                                            ["Embeddable", result.playable_in_embed ? "Yes" : "Restricted"],
                                            ["Age Limit", `${result.age_limit || 0}+`],
                                        ].map(([k, v]) => (
                                            <div key={k} className="p-3.5 rounded-xl" style={{ background: "rgba(255,255,255,0.02)", border: "1px solid rgba(255,255,255,0.06)" }}>
                                                <p style={{ fontSize: "11px", color: "#808080" }}>{k}</p>
                                                <p style={{ fontSize: "13.5px", fontWeight: 600, color: "#fff", marginTop: "2px" }}>{v}</p>
                                            </div>
                                        ))}
                                    </div>
                                )}

                                {result.description !== undefined && (
                                    <div>
                                        <div className="flex items-center justify-between mb-2">
                                            <h4 style={{ fontSize: "14px", fontWeight: 600, color: "#fff" }}>Full Video Description</h4>
                                            <button onClick={() => copyText(result.description, "desc")} className="btn-ghost" style={{ padding: "5px 12px", fontSize: "12px" }}>
                                                {copied === "desc" ? "Copied!" : "Copy Description"}
                                            </button>
                                        </div>
                                        <pre style={{ background: "rgba(0,0,0,0.3)", border: "1px solid rgba(255,255,255,0.06)", borderRadius: "10px", padding: "16px", maxHeight: "360px", overflowY: "auto", fontSize: "13px", color: "#C0C0C0", whiteSpace: "pre-wrap", fontFamily: "monospace" }}>
                                            {result.description || "(Empty description)"}
                                        </pre>
                                    </div>
                                )}
                            </div>
                        )}

                        {/* 15, 17, 20. Availability / Private / Age Restricted Checker */}
                        {["private-video-checker", "private-youtube-viewer", "age-restricted-viewer"].includes(toolId) && (
                            <div className="glass-card p-6 space-y-4">
                                <div className="grid md:grid-cols-3 gap-4">
                                    <div className="p-4 rounded-xl" style={{ background: result.accessible ? "rgba(16,185,129,0.08)" : "rgba(239,68,68,0.08)", border: "1px solid rgba(255,255,255,0.1)" }}>
                                        <p style={{ fontSize: "11px", color: "#A0A0A0" }}>Public Accessibility</p>
                                        <p style={{ fontSize: "20px", fontWeight: 800, color: result.accessible ? "#10B981" : "#EF4444" }}>
                                            {result.accessible ? "Accessible Publicly" : "Restricted / Unavailable"}
                                        </p>
                                    </div>
                                    <div className="p-4 rounded-xl" style={{ background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.07)" }}>
                                        <p style={{ fontSize: "11px", color: "#A0A0A0" }}>Age Restriction</p>
                                        <p style={{ fontSize: "20px", fontWeight: 800, color: result.age_restricted ? "#F59E0B" : "#10B981" }}>
                                            {result.age_restricted ? `Age-Gated (${result.age_limit}+)` : "No Age Restriction"}
                                        </p>
                                    </div>
                                    <div className="p-4 rounded-xl" style={{ background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.07)" }}>
                                        <p style={{ fontSize: "11px", color: "#A0A0A0" }}>Embed Playback</p>
                                        <p style={{ fontSize: "20px", fontWeight: 800, color: "#fff" }}>
                                            {result.embeddable ? "Embed Allowed" : "Embed Disabled"}
                                        </p>
                                    </div>
                                </div>
                                {result.video_id && result.accessible && (
                                    <div style={{ aspectRatio: "16/9", borderRadius: "12px", overflow: "hidden", border: "1px solid rgba(255,255,255,0.08)" }}>
                                        <iframe
                                            src={`https://www.youtube-nocookie.com/embed/${result.video_id}?rel=0`}
                                            style={{ width: "100%", height: "100%", border: 0 }}
                                            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                                            allowFullScreen
                                        />
                                    </div>
                                )}
                            </div>
                        )}

                        {/* 19 & 40. Embed Viewer & YouTube Without Ads */}
                        {["embed-viewer", "youtube-without-ads"].includes(toolId) && result.embed_url && (
                            <div className="glass-card p-6 space-y-5">
                                <div className="flex items-center justify-between flex-wrap gap-3">
                                    <div className="flex items-center gap-4 flex-wrap">
                                        <label className="flex items-center gap-2 cursor-pointer">
                                            <input type="checkbox" checked={privacyMode} onChange={(e) => setPrivacyMode(e.target.checked)} style={{ accentColor: "#FF2D2D" }} />
                                            <span style={{ fontSize: "13px", color: "#D0D0D0" }}>Privacy-Enhanced (youtube-nocookie.com)</span>
                                        </label>
                                        <label className="flex items-center gap-2 cursor-pointer">
                                            <input type="checkbox" checked={loopVideo} onChange={(e) => setLoopVideo(e.target.checked)} style={{ accentColor: "#FF2D2D" }} />
                                            <span style={{ fontSize: "13px", color: "#D0D0D0" }}>Loop Video</span>
                                        </label>
                                    </div>
                                    <button onClick={() => setTheaterMode(!theaterMode)} className="btn-ghost" style={{ padding: "6px 12px", fontSize: "12px" }}>
                                        {theaterMode ? "Exit Theater Mode" : "Theater Mode"}
                                    </button>
                                </div>

                                <div style={{ aspectRatio: "16/9", borderRadius: "12px", overflow: "hidden", background: "#000", border: "1px solid rgba(255,255,255,0.1)" }}>
                                    <iframe
                                        src={`https://${privacyMode ? "www.youtube-nocookie.com" : "www.youtube.com"}/embed/${result.video_id}?rel=0&modestbranding=1${loopVideo ? `&loop=1&playlist=${result.video_id}` : ""}`}
                                        style={{ width: "100%", height: "100%", border: 0 }}
                                        allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                                        allowFullScreen
                                    />
                                </div>

                                <div>
                                    <div className="flex items-center justify-between mb-2">
                                        <span style={{ fontSize: "12px", color: "#A0A0A0" }}>Responsive HTML Embed Code</span>
                                        <button onClick={() => copyText(result.iframe_code, "iframe")} className="btn-red flex items-center gap-1" style={{ padding: "5px 12px", fontSize: "12px" }}>
                                            {copied === "iframe" ? "Copied!" : "Copy Iframe"}
                                        </button>
                                    </div>
                                    <code style={{ display: "block", padding: "12px", background: "rgba(0,0,0,0.4)", borderRadius: "8px", fontSize: "12px", color: "#93C5FD", wordBreak: "break-all" }}>
                                        {result.iframe_code}
                                    </code>
                                </div>
                            </div>
                        )}

                        {/* 23. Deleted Video Finder */}
                        {toolId === "deleted-video-finder" && (
                            <div className="glass-card p-6 space-y-4">
                                <div className="flex items-center justify-between">
                                    <div>
                                        <p style={{ fontSize: "12px", color: "#A0A0A0" }}>Video ID: {result.video_id}</p>
                                        <h3 style={{ fontSize: "18px", fontWeight: 700, color: "#fff" }}>
                                            {result.currently_live ? "Video is Currently Live" : `Snapshots Found: ${(result.wayback_snapshots || []).length}`}
                                        </h3>
                                    </div>
                                    <a href={result.archive_search_url} target="_blank" rel="noopener noreferrer" className="btn-red flex items-center gap-1.5" style={{ padding: "8px 14px", fontSize: "12px", textDecoration: "none" }}>
                                        <ExternalLink size={13} /> Open Wayback Machine
                                    </a>
                                </div>
                                {(result.wayback_snapshots || []).length > 0 && (
                                    <div className="space-y-2">
                                        {result.wayback_snapshots.map((s: any, i: number) => (
                                            <div key={i} className="p-3 rounded-xl flex items-center justify-between" style={{ background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.06)" }}>
                                                <span style={{ fontSize: "13px", color: "#D0D0D0", fontFamily: "monospace" }}>Timestamp: {s.timestamp}</span>
                                                <a href={s.archive_url} target="_blank" rel="noopener noreferrer" style={{ fontSize: "12px", color: "#60A5FA" }}>View Archived Capture →</a>
                                            </div>
                                        ))}
                                    </div>
                                )}
                            </div>
                        )}

                        {/* 24. SEO Score Checker */}
                        {toolId === "seo-score-checker" && result.total_score !== undefined && (
                            <div className="glass-card p-6 space-y-5">
                                <div className="flex items-center justify-between pb-4" style={{ borderBottom: "1px solid rgba(255,255,255,0.06)" }}>
                                    <div>
                                        <p style={{ fontSize: "12px", color: "#A0A0A0" }}>Heuristic YouTube SEO Score</p>
                                        <h3 style={{ fontSize: "32px", fontWeight: 800, color: "#10B981" }}>{result.total_score}/100 <span style={{ fontSize: "18px", color: "#fff" }}>(Grade {result.grade})</span></h3>
                                    </div>
                                </div>
                                <div className="space-y-3">
                                    {(result.breakdown || []).map((b: any, i: number) => (
                                        <div key={i} className="p-3.5 rounded-xl" style={{ background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.06)" }}>
                                            <div className="flex justify-between mb-1">
                                                <span style={{ fontSize: "14px", fontWeight: 600, color: "#fff" }}>{b.metric}</span>
                                                <span style={{ fontSize: "13px", fontWeight: 700, color: "#10B981" }}>{b.score}/{b.max}</span>
                                            </div>
                                            <p style={{ fontSize: "12.5px", color: "#A0A0A0" }}>{b.advice}</p>
                                        </div>
                                    ))}
                                </div>
                            </div>
                        )}

                        {/* 25, 28, 29, 30, 32. Keywords, Rank Check, Channel Search, Ideas, Titles */}
                        {["keyword-finder", "rank-checker", "find-youtube-channel", "channel-ideas", "clickbait-title-generator"].includes(toolId) && (
                            <div className="glass-card p-6 space-y-5">
                                {toolId === "rank-checker" && (
                                    <div className="p-4 rounded-xl" style={{ background: result.found_rank ? "rgba(16,185,129,0.1)" : "rgba(245,158,11,0.1)", border: "1px solid rgba(255,255,255,0.1)" }}>
                                        <p style={{ fontSize: "12px", color: "#A0A0A0" }}>Keyword: &ldquo;{result.keyword}&rdquo;</p>
                                        <h3 style={{ fontSize: "22px", fontWeight: 800, color: "#fff", marginTop: "4px" }}>
                                            {result.found_rank ? `Ranked #${result.found_rank} in Top ${result.checked_depth}` : `Not found in Top ${result.checked_depth} results`}
                                        </h3>
                                    </div>
                                )}

                                {result.keywords && (
                                    <div>
                                        <h3 style={{ fontSize: "15px", fontWeight: 600, color: "#fff", marginBottom: "10px" }}>High-Frequency Keywords</h3>
                                        <div className="flex flex-wrap gap-2">
                                            {result.keywords.map((k: any) => (
                                                <button key={k.keyword} onClick={() => copyText(k.keyword, k.keyword)} className="pill" style={{ fontSize: "12px" }}>
                                                    {k.keyword} ({k.frequency})
                                                </button>
                                            ))}
                                        </div>
                                    </div>
                                )}

                                {result.channels && (
                                    <div className="grid md:grid-cols-2 gap-3">
                                        {result.channels.map((ch: any) => (
                                            <a key={ch.channel_id} href={ch.url} target="_blank" rel="noopener noreferrer" className="p-4 rounded-xl flex items-center justify-between hover:bg-white/5" style={{ border: "1px solid rgba(255,255,255,0.07)", textDecoration: "none" }}>
                                                <div>
                                                    <p style={{ fontSize: "14px", fontWeight: 600, color: "#fff" }}>{ch.channel}</p>
                                                    <p style={{ fontSize: "12px", color: "#A0A0A0" }}>Sample: {ch.sample_video}</p>
                                                </div>
                                                <ExternalLink size={14} style={{ color: "#A0A0A0" }} />
                                            </a>
                                        ))}
                                    </div>
                                )}

                                {result.ideas && (
                                    <div className="grid md:grid-cols-2 gap-4">
                                        {result.ideas.map((idea: any, i: number) => (
                                            <div key={i} className="p-4 rounded-xl" style={{ background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.07)" }}>
                                                <span className="pill mb-2 inline-block" style={{ fontSize: "10px" }}>{idea.format}</span>
                                                <h4 style={{ fontSize: "16px", fontWeight: 700, color: "#fff", marginBottom: "4px" }}>{idea.name}</h4>
                                                <p style={{ fontSize: "12.5px", color: "#A0A0A0", marginBottom: "8px" }}>{idea.positioning}</p>
                                                <p style={{ fontSize: "12px", color: "#10B981" }}>Monetization: {idea.monetization}</p>
                                            </div>
                                        ))}
                                    </div>
                                )}

                                {result.titles && (
                                    <div className="space-y-2.5">
                                        {result.titles.map((t: any, i: number) => (
                                            <div key={i} className="p-3.5 rounded-xl flex items-center justify-between gap-3" style={{ background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.06)" }}>
                                                <div>
                                                    <div className="flex items-center gap-2 mb-1">
                                                        <span className="pill" style={{ fontSize: "10px" }}>{t.angle}</span>
                                                        <span style={{ fontSize: "11px", color: t.optimal_length ? "#10B981" : "#F59E0B" }}>{t.length} chars</span>
                                                    </div>
                                                    <p style={{ fontSize: "14px", fontWeight: 600, color: "#fff" }}>{t.title}</p>
                                                </div>
                                                <button onClick={() => copyText(t.title, `ttl-${i}`)} className="btn-ghost" style={{ padding: "6px 12px", fontSize: "12px" }}>
                                                    {copied === `ttl-${i}` ? "Copied!" : "Copy"}
                                                </button>
                                            </div>
                                        ))}
                                    </div>
                                )}
                            </div>
                        )}

                        {/* 26. URL Finder */}
                        {toolId === "url-finder" && (result.canonical_video_url || result.canonical_channel_url || result.is_valid) && (
                            <div className="glass-card p-6 space-y-3">
                                {[
                                    ["Entity Type", result.entity_type],
                                    ["Canonical Video URL", result.canonical_video_url],
                                    ["Canonical Channel URL", result.canonical_channel_url],
                                    ["Canonical Playlist URL", result.canonical_playlist_url],
                                    ["Embed URL", result.embed_url],
                                    ["Video ID", result.video_id],
                                    ["Channel Handle / ID", result.handle || result.channel_id],
                                ]
                                    .filter(([, v]) => Boolean(v))
                                    .map(([label, val]) => (
                                        <div key={label} className="p-3.5 rounded-xl flex items-center justify-between gap-3" style={{ background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.06)" }}>
                                            <div>
                                                <p style={{ fontSize: "11px", color: "#A0A0A0" }}>{label}</p>
                                                <code style={{ fontSize: "13.5px", color: "#fff" }}>{val}</code>
                                            </div>
                                            <button onClick={() => copyText(val, label)} className="btn-ghost" style={{ padding: "6px 12px", fontSize: "12px" }}>
                                                {copied === label ? "Copied!" : "Copy"}
                                            </button>
                                        </div>
                                    ))}
                            </div>
                        )}

                        {/* 38. BPM Finder */}
                        {toolId === "bpm-finder" && result.bpm && (
                            <div className="glass-card p-6">
                                <div className="grid md:grid-cols-4 gap-4">
                                    <div className="p-4 rounded-xl" style={{ background: "rgba(255,107,53,0.12)", border: "1px solid rgba(255,107,53,0.3)" }}>
                                        <p style={{ fontSize: "11px", color: "#FF6B35", fontWeight: 700 }}>DETECTED TEMPO</p>
                                        <p style={{ fontSize: "30px", fontWeight: 800, color: "#fff" }}>{result.bpm} BPM</p>
                                    </div>
                                    <div className="p-4 rounded-xl" style={{ background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.07)" }}>
                                        <p style={{ fontSize: "11px", color: "#A0A0A0" }}>Half-Time Feel</p>
                                        <p style={{ fontSize: "22px", fontWeight: 700, color: "#fff" }}>{result.half_time_bpm} BPM</p>
                                    </div>
                                    <div className="p-4 rounded-xl" style={{ background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.07)" }}>
                                        <p style={{ fontSize: "11px", color: "#A0A0A0" }}>Double-Time Feel</p>
                                        <p style={{ fontSize: "22px", fontWeight: 700, color: "#fff" }}>{result.double_time_bpm} BPM</p>
                                    </div>
                                    <div className="p-4 rounded-xl" style={{ background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.07)" }}>
                                        <p style={{ fontSize: "11px", color: "#A0A0A0" }}>Pulse Strength</p>
                                        <p style={{ fontSize: "22px", fontWeight: 700, color: "#10B981" }}>{Math.round((result.confidence || 0) * 100)}%</p>
                                    </div>
                                </div>
                            </div>
                        )}
                    </div>
                )}
            </div>
        </AppLayout>
    );
}

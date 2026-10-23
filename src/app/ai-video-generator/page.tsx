"use client";

import { useState } from "react";
import AppLayout from "@/components/AppLayout";
import { Clapperboard, AlertCircle, Sparkles, Copy, Check } from "lucide-react";

export default function AIVideoGeneratorPage() {
    const [prompt, setPrompt] = useState("");
    const [duration, setDuration] = useState("30s");
    const [format, setFormat] = useState("YouTube Shorts (9:16)");
    const [storyboard, setStoryboard] = useState<{ scene: number; time: string; visual: string; voiceover: string }[]>([]);
    const [copied, setCopied] = useState(false);

    function handleGenerateStoryboard() {
        if (!prompt.trim()) return;
        const topic = prompt.trim();
        const scenes = [
            {
                scene: 1,
                time: "0:00 - 0:04",
                visual: `High-contrast hook shot introducing "${topic}" with bold on-screen caption.`,
                voiceover: `Did you know most creators miss the #1 secret about ${topic}? Here is how it actually works.`,
            },
            {
                scene: 2,
                time: "0:04 - 0:12",
                visual: `Split-screen comparison showing the common mistake vs. the optimized workflow for ${topic}.`,
                voiceover: `First, focus on the core problem and strip away unnecessary complexity.`,
            },
            {
                scene: 3,
                time: "0:12 - 0:22",
                visual: `Step-by-step screen recording or b-roll demonstrating the 3 key actionable takeaways.`,
                voiceover: `Apply this framework step by step to immediately improve your retention and results.`,
            },
            {
                scene: 4,
                time: "0:22 - 0:30",
                visual: `Clean end-screen call-to-action pointing to related video or channel subscribe button.`,
                voiceover: `Try this on your next upload, and subscribe for more practical breakdowns.`,
            },
        ];
        setStoryboard(scenes);
    }

    function handleCopy() {
        const text = storyboard.map(s => `Scene ${s.scene} (${s.time})\nVisual: ${s.visual}\nVoiceover: ${s.voiceover}`).join("\n\n");
        navigator.clipboard.writeText(text);
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
    }

    return (
        <AppLayout>
            <div style={{ maxWidth: "800px", margin: "0 auto", padding: "40px 24px 80px" }}>
                <div className="mb-6">
                    <div className="flex items-center gap-3 mb-3">
                        <div style={{ width: "42px", height: "42px", borderRadius: "10px", background: "rgba(139,92,246,0.15)", border: "1px solid rgba(139,92,246,0.25)", display: "flex", alignItems: "center", justifyContent: "center" }}>
                            <Clapperboard size={20} style={{ color: "#8B5CF6" }} />
                        </div>
                        <div>
                            <h1 style={{ fontFamily: "'Sora', sans-serif", fontWeight: 700, fontSize: "26px", color: "#fff" }}>Video Script &amp; Storyboard Planner</h1>
                            <p style={{ color: "#606060", fontSize: "14px" }}>Generate structured scene-by-scene scripts, visual cues, and voiceover hooks for YouTube Shorts &amp; long-form videos.</p>
                        </div>
                    </div>
                </div>

                <div className="mb-5 p-4 rounded-xl flex items-start gap-3" style={{ background: "rgba(245,158,11,0.08)", border: "1px solid rgba(245,158,11,0.25)", fontSize: "13px", color: "#FCD34D" }}>
                    <AlertCircle size={16} className="flex-shrink-0 mt-0.5" />
                    <span>
                        Note: Cloud GPU text-to-video rendering (Runway/Sora/Veo) requires an external paid video generation API key. This tool generates ready-to-shoot production storyboards and voiceover scripts immediately.
                    </span>
                </div>

                <div className="glass-card p-5 mb-6">
                    <label style={{ fontSize: "12px", color: "#606060", fontWeight: 600, textTransform: "uppercase", letterSpacing: "0.08em", display: "block", marginBottom: "8px" }}>Video Topic or Prompt</label>
                    <textarea
                        value={prompt}
                        onChange={(e) => setPrompt(e.target.value)}
                        placeholder="e.g. 5 Keyboard Shortcuts Every Video Editor Needs to Know..."
                        rows={3}
                        className="input-field"
                        style={{ resize: "none", lineHeight: 1.6, fontSize: "15px", marginBottom: "14px" }}
                    />

                    <div className="flex flex-wrap gap-6 mb-5">
                        <div>
                            <label style={{ fontSize: "11px", color: "#606060", display: "block", marginBottom: "6px" }}>TARGET DURATION</label>
                            <div className="flex gap-1.5">
                                {["15s", "30s", "60s", "5m+"].map((d) => (
                                    <button key={d} onClick={() => setDuration(d)} className="pill" style={{ fontSize: "11px", background: duration === d ? "rgba(139,92,246,0.15)" : undefined, borderColor: duration === d ? "rgba(139,92,246,0.5)" : undefined, color: duration === d ? "#8B5CF6" : undefined }}>{d}</button>
                                ))}
                            </div>
                        </div>
                        <div>
                            <label style={{ fontSize: "11px", color: "#606060", display: "block", marginBottom: "6px" }}>FORMAT</label>
                            <div className="flex gap-1.5">
                                {["YouTube Shorts (9:16)", "Standard Video (16:9)"].map((f) => (
                                    <button key={f} onClick={() => setFormat(f)} className="pill" style={{ fontSize: "11px", background: format === f ? "rgba(139,92,246,0.15)" : undefined, borderColor: format === f ? "rgba(139,92,246,0.5)" : undefined, color: format === f ? "#8B5CF6" : undefined }}>{f}</button>
                                ))}
                            </div>
                        </div>
                    </div>

                    <button
                        onClick={handleGenerateStoryboard}
                        disabled={!prompt.trim()}
                        className="btn-red w-full flex items-center justify-center gap-2"
                        style={{ padding: "14px", fontSize: "15px", fontWeight: 700, borderRadius: "10px", opacity: !prompt.trim() ? 0.5 : 1, background: "linear-gradient(135deg, #8B5CF6, #FF2D2D)" }}
                    >
                        <Sparkles size={16} /> Generate Scene Storyboard
                    </button>
                </div>

                {storyboard.length > 0 && (
                    <div className="glass-card p-6">
                        <div className="flex items-center justify-between mb-4">
                            <h3 style={{ fontSize: "16px", fontWeight: 700, color: "#fff" }}>Production Storyboard ({format} • {duration})</h3>
                            <button onClick={handleCopy} className="btn-ghost flex items-center gap-1.5" style={{ padding: "6px 12px", fontSize: "12px" }}>
                                {copied ? <><Check size={13} /> Copied</> : <><Copy size={13} /> Copy Script</>}
                            </button>
                        </div>
                        <div className="space-y-3">
                            {storyboard.map((s) => (
                                <div key={s.scene} className="p-4 rounded-xl" style={{ background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.06)" }}>
                                    <div className="flex items-center justify-between mb-2">
                                        <span style={{ fontSize: "12px", fontWeight: 700, color: "#8B5CF6" }}>SCENE {s.scene}</span>
                                        <span style={{ fontSize: "11px", fontFamily: "monospace", color: "#A0A0A0" }}>{s.time}</span>
                                    </div>
                                    <p style={{ fontSize: "13px", color: "#A0A0A0", marginBottom: "6px" }}><strong style={{ color: "#fff" }}>Visual:</strong> {s.visual}</p>
                                    <p style={{ fontSize: "13.5px", color: "#E0E0E0" }}><strong style={{ color: "#10B981" }}>Voiceover:</strong> &ldquo;{s.voiceover}&rdquo;</p>
                                </div>
                            ))}
                        </div>
                    </div>
                )}
            </div>
        </AppLayout>
    );
}

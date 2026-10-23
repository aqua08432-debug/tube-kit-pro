"use client";

import { useState } from "react";
import Link from "next/link";
import AppLayout from "@/components/AppLayout";
import { YOUTUBE_TOOLS_CATALOG } from "@/data/youtube-tools";
import { Search, ArrowRight, Layers, Sparkles } from "lucide-react";

const GROUPS = [
    "All",
    "Core Featured",
    "Engagement & Comments",
    "Video Info & Metadata",
    "SEO, Tags & Growth",
    "Revenue & Watch Time",
    "Audio & Utility",
    "Channel & Directory",
];

export default function MoreToolsPage() {
    const [query, setQuery] = useState("");
    const [selectedGroup, setSelectedGroup] = useState("All");

    const filtered = YOUTUBE_TOOLS_CATALOG.filter((t) => {
        if (t.id === "more-tools") return false;
        const matchesGroup = selectedGroup === "All" || t.group === selectedGroup;
        const matchesQuery =
            !query.trim() ||
            t.title.toLowerCase().includes(query.toLowerCase()) ||
            t.subtitle.toLowerCase().includes(query.toLowerCase()) ||
            t.group.toLowerCase().includes(query.toLowerCase());
        return matchesGroup && matchesQuery;
    });

    return (
        <AppLayout>
            <div style={{ maxWidth: "1140px", margin: "0 auto", padding: "40px 24px 90px" }}>
                {/* Header */}
                <div className="mb-8">
                    <div className="flex items-center gap-3 mb-3">
                        <div style={{ width: "46px", height: "46px", borderRadius: "12px", background: "rgba(255,45,45,0.15)", border: "1px solid rgba(255,45,45,0.3)", display: "flex", alignItems: "center", justifyContent: "center" }}>
                            <Layers size={22} style={{ color: "#FF2D2D" }} />
                        </div>
                        <div>
                            <h1 style={{ fontFamily: "'Sora', sans-serif", fontWeight: 800, fontSize: "30px", color: "#fff" }}>
                                Complete YouTube Tools Directory (43+ Tools)
                            </h1>
                            <p style={{ color: "#808080", fontSize: "15px" }}>
                                Every YouTube analytics, metadata, engagement, SEO, revenue, and audio utility in one unified hub.
                            </p>
                        </div>
                    </div>
                </div>

                {/* Search & Category Filter */}
                <div className="glass-card p-5 mb-8">
                    <div className="relative mb-4">
                        <Search size={16} className="absolute left-4 top-1/2 -translate-y-1/2" style={{ color: "#606060" }} />
                        <input
                            type="text"
                            value={query}
                            onChange={(e) => setQuery(e.target.value)}
                            placeholder="Search all 43+ YouTube tools by name, keyword, or feature..."
                            className="input-field"
                            style={{ paddingLeft: "44px", height: "50px", fontSize: "15px" }}
                        />
                    </div>
                    <div className="flex flex-wrap gap-2">
                        {GROUPS.map((g) => (
                            <button
                                key={g}
                                onClick={() => setSelectedGroup(g)}
                                className="pill"
                                style={{
                                    fontSize: "12px",
                                    background: selectedGroup === g ? "rgba(255,45,45,0.15)" : undefined,
                                    borderColor: selectedGroup === g ? "rgba(255,45,45,0.5)" : undefined,
                                    color: selectedGroup === g ? "#FF2D2D" : undefined,
                                }}
                            >
                                {g}
                            </button>
                        ))}
                    </div>
                </div>

                {/* Tools Grid */}
                <div className="grid gap-4" style={{ gridTemplateColumns: "repeat(auto-fill, minmax(310px, 1fr))" }}>
                    {filtered.map((tool) => (
                        <Link
                            key={tool.id}
                            href={tool.href}
                            className="glass-card p-5 flex flex-col justify-between transition-all hover:-translate-y-0.5"
                            style={{ textDecoration: "none", border: "1px solid rgba(255,255,255,0.07)" }}
                        >
                            <div>
                                <div className="flex items-center justify-between mb-3">
                                    <span className="pill" style={{ fontSize: "10px", color: tool.color, borderColor: `${tool.color}35`, background: `${tool.color}12` }}>
                                        #{tool.number} • {tool.group}
                                    </span>
                                    {tool.badge && (
                                        <span className="pill" style={{ fontSize: "9px", fontWeight: 700, background: "rgba(255,45,45,0.15)", color: "#FF2D2D" }}>
                                            {tool.badge}
                                        </span>
                                    )}
                                </div>
                                <h3 style={{ fontFamily: "'Sora', sans-serif", fontWeight: 700, fontSize: "16px", color: "#fff", marginBottom: "6px" }}>
                                    {tool.title}
                                </h3>
                                <p style={{ fontSize: "13px", color: "#909090", lineHeight: 1.5, marginBottom: "16px" }}>
                                    {tool.subtitle}
                                </p>
                            </div>
                            <div className="flex items-center justify-between pt-3" style={{ borderTop: "1px solid rgba(255,255,255,0.05)" }}>
                                <span style={{ fontSize: "12px", fontWeight: 600, color: tool.color }}>Open Tool</span>
                                <ArrowRight size={14} style={{ color: tool.color }} />
                            </div>
                        </Link>
                    ))}
                </div>
            </div>
        </AppLayout>
    );
}

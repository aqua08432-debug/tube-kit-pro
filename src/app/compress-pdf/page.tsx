"use client";

import { useState } from "react";
import { Minimize2 } from "lucide-react";
import PDFConverterTemplate from "@/components/PDFConverterTemplate";

const LEVELS = [
    { key: "small", label: "Small", desc: "Max compression", sub: "Smaller file, lower image quality" },
    { key: "medium", label: "Medium", desc: "Balanced", sub: "Good quality, solid savings" },
    { key: "large", label: "Large", desc: "Best quality", sub: "Minimal compression" },
];

export default function CompressPDFPage() {
    const [level, setLevel] = useState("medium");

    return (
        <PDFConverterTemplate
            title="Compress PDF"
            subtitle="Reduce PDF file size by re-compressing embedded images."
            targetFormat="Compressed PDF"
            targetExt=".pdf"
            iconColor="#10B981"
            icon={<Minimize2 size={20} style={{ color: "#10B981" }} />}
            apiPath="/api/pdf/compress"
            extraFields={{ level }}
            conversionOptions={
                <div>
                    <p style={{ fontSize: "12px", fontWeight: 600, color: "#606060", textTransform: "uppercase", letterSpacing: "0.08em", marginBottom: "12px" }}>Compression Level</p>
                    <div className="flex gap-3">
                        {LEVELS.map((opt) => {
                            const active = level === opt.key;
                            return (
                                <button
                                    key={opt.key}
                                    onClick={() => setLevel(opt.key)}
                                    className="flex-1 flex flex-col items-center p-3 rounded-xl"
                                    style={{ border: `1px solid ${active ? "rgba(255,45,45,0.4)" : "rgba(255,255,255,0.08)"}`, background: active ? "rgba(255,45,45,0.08)" : "rgba(255,255,255,0.02)", cursor: "pointer" }}
                                >
                                    <span style={{ fontSize: "14px", fontWeight: 600, color: active ? "#FF2D2D" : "#fff", marginBottom: "2px" }}>{opt.label}</span>
                                    <span style={{ fontSize: "12px", color: "#606060" }}>{opt.desc}</span>
                                    <span style={{ fontSize: "11px", color: active ? "#FF2D2D" : "#3a3a3a", marginTop: "2px" }}>{opt.sub}</span>
                                </button>
                            );
                        })}
                    </div>
                </div>
            }
        />
    );
}

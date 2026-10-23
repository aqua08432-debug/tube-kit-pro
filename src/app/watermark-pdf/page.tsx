"use client";

import { useState } from "react";
import { Droplet } from "lucide-react";
import PDFConverterTemplate from "@/components/PDFConverterTemplate";

const POSITIONS = ["center", "diagonal", "top", "bottom"];

export default function WatermarkPDFPage() {
    const [text, setText] = useState("CONFIDENTIAL");
    const [position, setPosition] = useState("diagonal");
    const [opacity, setOpacity] = useState(0.3);

    return (
        <PDFConverterTemplate
            title="Add Watermark"
            subtitle="Stamp text over every page of your PDF."
            targetFormat="Watermarked PDF"
            targetExt=".pdf"
            iconColor="#8B5CF6"
            icon={<Droplet size={20} style={{ color: "#8B5CF6" }} />}
            apiPath="/api/pdf/watermark"
            extraFields={{ text, position, opacity: String(opacity) }}
            conversionOptions={
                <div className="flex flex-col gap-4">
                    <div>
                        <p style={{ fontSize: "12px", color: "#A0A0A0", marginBottom: "6px" }}>Watermark Text</p>
                        <input
                            type="text"
                            value={text}
                            onChange={(e) => setText(e.target.value)}
                            className="input-field w-full"
                            style={{ fontSize: "14px", padding: "10px 14px" }}
                            placeholder="e.g. CONFIDENTIAL, DRAFT"
                        />
                    </div>
                    <div>
                        <p style={{ fontSize: "12px", color: "#A0A0A0", marginBottom: "6px" }}>Position</p>
                        <div className="flex gap-2 flex-wrap">
                            {POSITIONS.map((p) => (
                                <button key={p} onClick={() => setPosition(p)} className="pill" style={{ fontSize: "12px", textTransform: "capitalize", background: position === p ? "rgba(255,45,45,0.15)" : undefined, borderColor: position === p ? "rgba(255,45,45,0.5)" : undefined, color: position === p ? "#FF2D2D" : undefined }}>{p}</button>
                            ))}
                        </div>
                    </div>
                    <div>
                        <p style={{ fontSize: "12px", color: "#A0A0A0", marginBottom: "6px" }}>Opacity: {Math.round(opacity * 100)}%</p>
                        <input type="range" min={0.1} max={0.8} step={0.05} value={opacity} onChange={(e) => setOpacity(Number(e.target.value))} style={{ width: "100%", accentColor: "#FF2D2D" }} />
                    </div>
                </div>
            }
        />
    );
}

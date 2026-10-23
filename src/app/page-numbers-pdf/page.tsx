"use client";

import { useState } from "react";
import { Hash } from "lucide-react";
import PDFConverterTemplate from "@/components/PDFConverterTemplate";

const POSITIONS = [
    ["bottom-center", "Bottom Center"], ["bottom-right", "Bottom Right"], ["bottom-left", "Bottom Left"],
    ["top-center", "Top Center"], ["top-right", "Top Right"], ["top-left", "Top Left"],
];

export default function PageNumbersPDFPage() {
    const [position, setPosition] = useState("bottom-center");
    const [start, setStart] = useState(1);

    return (
        <PDFConverterTemplate
            title="Add Page Numbers"
            subtitle="Stamp page numbers onto every page of your PDF."
            targetFormat="Numbered PDF"
            targetExt=".pdf"
            iconColor="#3B82F6"
            icon={<Hash size={20} style={{ color: "#3B82F6" }} />}
            apiPath="/api/pdf/page-numbers"
            extraFields={{ position, start: String(start) }}
            conversionOptions={
                <div className="flex flex-col gap-4">
                    <div>
                        <p style={{ fontSize: "12px", color: "#A0A0A0", marginBottom: "6px" }}>Position</p>
                        <div className="flex gap-2 flex-wrap">
                            {POSITIONS.map(([key, label]) => (
                                <button key={key} onClick={() => setPosition(key)} className="pill" style={{ fontSize: "12px", background: position === key ? "rgba(255,45,45,0.15)" : undefined, borderColor: position === key ? "rgba(255,45,45,0.5)" : undefined, color: position === key ? "#FF2D2D" : undefined }}>{label}</button>
                            ))}
                        </div>
                    </div>
                    <div>
                        <p style={{ fontSize: "12px", color: "#A0A0A0", marginBottom: "6px" }}>Start Numbering At</p>
                        <input type="number" min={1} value={start} onChange={(e) => setStart(Number(e.target.value) || 1)} className="input-field" style={{ fontSize: "14px", padding: "9px 14px", width: "100px" }} />
                    </div>
                </div>
            }
        />
    );
}

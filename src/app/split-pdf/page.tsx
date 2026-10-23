"use client";

import { useState } from "react";
import { Scissors } from "lucide-react";
import PDFConverterTemplate from "@/components/PDFConverterTemplate";

export default function SplitPDFPage() {
    const [mode, setMode] = useState<"pages" | "range">("pages");
    const [ranges, setRanges] = useState("1-3");

    return (
        <PDFConverterTemplate
            title="Split PDF"
            subtitle="Break a PDF into individual pages, or pull out a specific page range."
            targetFormat={mode === "pages" ? "Split Pages (ZIP)" : "Page Range"}
            targetExt={mode === "pages" ? ".zip" : ".pdf"}
            iconColor="#F97316"
            icon={<Scissors size={20} style={{ color: "#F97316" }} />}
            apiPath="/api/pdf/split"
            extraFields={{ mode, ranges: mode === "range" ? ranges : "" }}
            conversionOptions={
                <div className="flex flex-col gap-4">
                    <div>
                        <p style={{ fontSize: "12px", color: "#A0A0A0", marginBottom: "6px" }}>Split Mode</p>
                        <div className="flex gap-2">
                            <button onClick={() => setMode("pages")} className="pill" style={{ fontSize: "12px", background: mode === "pages" ? "rgba(255,45,45,0.15)" : undefined, borderColor: mode === "pages" ? "rgba(255,45,45,0.5)" : undefined, color: mode === "pages" ? "#FF2D2D" : undefined }}>Every page (ZIP)</button>
                            <button onClick={() => setMode("range")} className="pill" style={{ fontSize: "12px", background: mode === "range" ? "rgba(255,45,45,0.15)" : undefined, borderColor: mode === "range" ? "rgba(255,45,45,0.5)" : undefined, color: mode === "range" ? "#FF2D2D" : undefined }}>Page range</button>
                        </div>
                    </div>
                    {mode === "range" && (
                        <div>
                            <p style={{ fontSize: "12px", color: "#A0A0A0", marginBottom: "6px" }}>Pages (e.g. 1-3,5,8-10)</p>
                            <input type="text" value={ranges} onChange={(e) => setRanges(e.target.value)} className="input-field w-full" style={{ fontSize: "14px", padding: "10px 14px" }} placeholder="1-3,5,8-10" />
                        </div>
                    )}
                </div>
            }
        />
    );
}

"use client";

import { useState } from "react";
import { RotateCw } from "lucide-react";
import PDFConverterTemplate from "@/components/PDFConverterTemplate";

const ANGLES = [90, 180, 270];

export default function RotatePDFPage() {
    const [angle, setAngle] = useState(90);

    return (
        <PDFConverterTemplate
            title="Rotate PDF"
            subtitle="Rotate every page in your PDF clockwise by a fixed angle."
            targetFormat="Rotated PDF"
            targetExt=".pdf"
            iconColor="#F59E0B"
            icon={<RotateCw size={20} style={{ color: "#F59E0B" }} />}
            apiPath="/api/pdf/rotate"
            extraFields={{ angle: String(angle), pages: "all" }}
            conversionOptions={
                <div>
                    <p style={{ fontSize: "12px", fontWeight: 600, color: "#606060", textTransform: "uppercase", letterSpacing: "0.08em", marginBottom: "12px" }}>Rotation Angle</p>
                    <div className="flex gap-3">
                        {ANGLES.map((a) => (
                            <button key={a} onClick={() => setAngle(a)} className="flex-1 flex items-center justify-center p-3 rounded-xl" style={{ border: `1px solid ${angle === a ? "rgba(255,45,45,0.4)" : "rgba(255,255,255,0.08)"}`, background: angle === a ? "rgba(255,45,45,0.08)" : "rgba(255,255,255,0.02)", cursor: "pointer" }}>
                                <span style={{ fontSize: "14px", fontWeight: 600, color: angle === a ? "#FF2D2D" : "#fff" }}>{a}°</span>
                            </button>
                        ))}
                    </div>
                </div>
            }
        />
    );
}

"use client";

import { useState } from "react";
import { ImageIcon } from "lucide-react";
import PDFConverterTemplate from "@/components/PDFConverterTemplate";

const DPI_OPTIONS = [72, 150, 300];
const FORMATS = ["png", "jpg"];

export default function PDFToImagePage() {
    const [dpi, setDpi] = useState(150);
    const [fmt, setFmt] = useState("png");

    return (
        <PDFConverterTemplate
            title="PDF to Image"
            subtitle="Convert every PDF page into a high-resolution image — a single-page PDF downloads as one image, multi-page as a ZIP."
            targetFormat={fmt.toUpperCase()}
            targetExt={fmt === "png" ? ".png" : ".jpg"}
            iconColor="#EC4899"
            icon={<ImageIcon size={20} style={{ color: "#EC4899" }} />}
            apiPath="/api/pdf/to-images"
            extraFields={{ fmt, dpi: String(dpi) }}
            conversionOptions={
                <div>
                    <p style={{ fontSize: "12px", fontWeight: 600, color: "#606060", textTransform: "uppercase", letterSpacing: "0.08em", marginBottom: "12px" }}>Export Settings</p>
                    <div className="flex flex-col gap-3">
                        <div>
                            <p style={{ fontSize: "12px", color: "#A0A0A0", marginBottom: "6px" }}>Resolution (DPI)</p>
                            <div className="flex gap-2">
                                {DPI_OPTIONS.map((d) => (
                                    <button key={d} onClick={() => setDpi(d)} className="pill" style={{ fontSize: "12px", background: dpi === d ? "rgba(255,45,45,0.15)" : undefined, borderColor: dpi === d ? "rgba(255,45,45,0.5)" : undefined, color: dpi === d ? "#FF2D2D" : undefined }}>{d} DPI</button>
                                ))}
                            </div>
                        </div>
                        <div>
                            <p style={{ fontSize: "12px", color: "#A0A0A0", marginBottom: "6px" }}>Format</p>
                            <div className="flex gap-2">
                                {FORMATS.map((f) => (
                                    <button key={f} onClick={() => setFmt(f)} className="pill" style={{ fontSize: "12px", background: fmt === f ? "rgba(255,45,45,0.15)" : undefined, borderColor: fmt === f ? "rgba(255,45,45,0.5)" : undefined, color: fmt === f ? "#FF2D2D" : undefined }}>{f.toUpperCase()}</button>
                                ))}
                            </div>
                        </div>
                    </div>
                </div>
            }
        />
    );
}

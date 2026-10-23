"use client";
import { useState } from "react";
import { FileEdit } from "lucide-react";
import PDFConverterTemplate from "@/components/PDFConverterTemplate";

export default function PDFToWordPage() {
    const [mode, setMode] = useState("layout");

    return (
        <PDFConverterTemplate
            title="PDF to Word"
            subtitle="Extract text and paragraphs from PDF files into an editable Word (.docx) document. Note: Scanned image-only PDFs without embedded text require OCR."
            targetFormat="Word (.docx)"
            targetExt=".docx"
            iconColor="#3B82F6"
            icon={<FileEdit size={20} style={{ color: "#3B82F6" }} />}
            apiPath="/api/pdf/to-word"
            extraFields={{ mode }}
            conversionOptions={
                <div>
                    <p style={{ fontSize: "12px", fontWeight: 600, color: "#606060", textTransform: "uppercase", letterSpacing: "0.08em", marginBottom: "12px" }}>Conversion Options</p>
                    <div className="flex flex-col gap-2">
                        {[
                            { k: "layout", l: "Preserve page headings and paragraphs" },
                            { k: "plain", l: "Extract plain text blocks" },
                        ].map((opt) => (
                            <label key={opt.k} className="flex items-center gap-2 cursor-pointer">
                                <input type="radio" name="word-mode" checked={mode === opt.k} onChange={() => setMode(opt.k)} style={{ accentColor: "#FF2D2D" }} />
                                <span style={{ fontSize: "13px", color: "#A0A0A0" }}>{opt.l}</span>
                            </label>
                        ))}
                    </div>
                </div>
            }
        />
    );
}

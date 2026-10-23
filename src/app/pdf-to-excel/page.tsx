"use client";
import { useState } from "react";
import { BarChart2 } from "lucide-react";
import PDFConverterTemplate from "@/components/PDFConverterTemplate";

export default function PDFToExcelPage() {
    const [pages, setPages] = useState("");

    return (
        <PDFConverterTemplate
            title="PDF to Excel"
            subtitle="Extract tables and structured text rows from PDF documents into an editable Excel (.xlsx) workbook."
            targetFormat="Excel (.xlsx)"
            targetExt=".xlsx"
            iconColor="#22C55E"
            icon={<BarChart2 size={20} style={{ color: "#22C55E" }} />}
            apiPath="/api/pdf/to-excel"
            extraFields={{ pages }}
            conversionOptions={
                <div>
                    <p style={{ fontSize: "12px", fontWeight: 600, color: "#606060", textTransform: "uppercase", letterSpacing: "0.08em", marginBottom: "12px" }}>Extraction Options</p>
                    <div className="flex items-center gap-2">
                        <span style={{ fontSize: "13px", color: "#A0A0A0" }}>Specific pages (optional):</span>
                        <input
                            type="text"
                            value={pages}
                            onChange={(e) => setPages(e.target.value)}
                            placeholder="e.g. 1-3, 5 (blank = all)"
                            className="input-field"
                            style={{ fontSize: "13px", padding: "6px 10px", width: "200px" }}
                        />
                    </div>
                </div>
            }
        />
    );
}

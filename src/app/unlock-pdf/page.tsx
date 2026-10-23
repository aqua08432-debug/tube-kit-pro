"use client";

import { useState } from "react";
import { Unlock } from "lucide-react";
import PDFConverterTemplate from "@/components/PDFConverterTemplate";

export default function UnlockPDFPage() {
    const [password, setPassword] = useState("");

    return (
        <PDFConverterTemplate
            title="Unlock PDF"
            subtitle="Remove password protection from a PDF you already have the password for."
            targetFormat="Unlocked PDF"
            targetExt=".pdf"
            iconColor="#22C55E"
            icon={<Unlock size={20} style={{ color: "#22C55E" }} />}
            apiPath="/api/pdf/unlock"
            extraFields={{ password }}
            conversionOptions={
                <div>
                    <p style={{ fontSize: "12px", color: "#A0A0A0", marginBottom: "6px" }}>Current Password</p>
                    <input
                        type="password"
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        className="input-field w-full"
                        style={{ fontSize: "14px", padding: "10px 14px" }}
                        placeholder="Enter the PDF's password"
                    />
                </div>
            }
        />
    );
}

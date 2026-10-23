"use client";

import { useState } from "react";
import { Lock } from "lucide-react";
import PDFConverterTemplate from "@/components/PDFConverterTemplate";

export default function ProtectPDFPage() {
    const [password, setPassword] = useState("");

    return (
        <PDFConverterTemplate
            title="Protect PDF"
            subtitle="Add a password to your PDF so only people who have it can open the file."
            targetFormat="Protected PDF"
            targetExt=".pdf"
            iconColor="#EF4444"
            icon={<Lock size={20} style={{ color: "#EF4444" }} />}
            apiPath="/api/pdf/protect"
            extraFields={{ password }}
            conversionOptions={
                <div>
                    <p style={{ fontSize: "12px", color: "#A0A0A0", marginBottom: "6px" }}>Password</p>
                    <input
                        type="password"
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        className="input-field w-full"
                        style={{ fontSize: "14px", padding: "10px 14px" }}
                        placeholder="Enter a password"
                    />
                    <p style={{ fontSize: "11px", color: "#606060", marginTop: "8px" }}>You'll need this password to open the file later — we don't store it.</p>
                </div>
            }
        />
    );
}

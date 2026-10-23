"use client";
import { Monitor } from "lucide-react";
import PDFConverterTemplate from "@/components/PDFConverterTemplate";

export default function PDFToPPTPage() {
    return (
        <PDFConverterTemplate
            title="PDF to Presentation Bundle"
            subtitle="Render every PDF page as a high-resolution slide image alongside a structured Markdown speaker-notes outline packaged as a ZIP."
            targetFormat="Slide Deck Bundle (.zip)"
            targetExt=".zip"
            iconColor="#FF6B35"
            icon={<Monitor size={20} style={{ color: "#FF6B35" }} />}
            apiPath="/api/pdf/to-ppt"
        />
    );
}

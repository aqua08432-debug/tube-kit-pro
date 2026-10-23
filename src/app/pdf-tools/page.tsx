"use client";

import Link from "next/link";
import AppLayout from "@/components/AppLayout";
import { MessageSquare, Minimize2, FileEdit, BarChart2, Monitor, ImageIcon, Scissors, Hash, ArrowRight, Combine, RotateCw, Droplet, Lock, Unlock, ImagePlus } from "lucide-react";

const PDF_TOOLS = [
    { icon: Combine, label: "Merge PDF", desc: "Combine multiple PDFs into one file", href: "/merge-pdf", color: "#EF4444" },
    { icon: Scissors, label: "Split PDF", desc: "Separate pages or extract a page range", href: "/split-pdf", color: "#F97316" },
    { icon: MessageSquare, label: "PDF Chat", desc: "Ask AI questions about your PDF document", href: "/pdf-chat", color: "#06B6D4", featured: true },
    { icon: Minimize2, label: "Compress PDF", desc: "Reduce PDF file size by recompressing embedded images", href: "/compress-pdf", color: "#10B981" },
    { icon: RotateCw, label: "Rotate PDF", desc: "Rotate pages by 90°, 180°, or 270°", href: "/rotate-pdf", color: "#F59E0B" },
    { icon: Droplet, label: "Watermark PDF", desc: "Stamp diagonal text watermarks across every page", href: "/watermark-pdf", color: "#8B5CF6" },
    { icon: Lock, label: "Protect PDF", desc: "Encrypt and lock your PDF with a password", href: "/protect-pdf", color: "#EF4444" },
    { icon: Unlock, label: "Unlock PDF", desc: "Remove a known password from an encrypted PDF", href: "/unlock-pdf", color: "#22C55E" },
    { icon: Hash, label: "Page Numbers", desc: "Stamp page numbers onto every page", href: "/page-numbers-pdf", color: "#3B82F6" },
    { icon: FileEdit, label: "PDF to Word", desc: "Convert PDF text and headings into an editable .docx file", href: "/pdf-to-word", color: "#3B82F6" },
    { icon: BarChart2, label: "PDF to Excel", desc: "Extract tables from PDFs into an editable .xlsx spreadsheet", href: "/pdf-to-excel", color: "#22C55E" },
    { icon: Monitor, label: "PDF to Presentation", desc: "Export PDF slides as high-res PNGs + Markdown speaker notes", href: "/pdf-to-ppt", color: "#FF6B35" },
    { icon: ImageIcon, label: "PDF to Image", desc: "Export each PDF page as a high-resolution PNG or JPG", href: "/pdf-to-image", color: "#EC4899" },
    { icon: ImagePlus, label: "JPG to PDF", desc: "Combine multiple images into a single PDF document", href: "/jpg-to-pdf", color: "#EC4899" },
];

export default function PDFToolsPage() {
    return (
        <AppLayout>
            <div style={{ maxWidth: "1000px", margin: "0 auto", padding: "40px 24px 80px" }}>
                {/* Header */}
                <div className="mb-8">
                    <h1 style={{ fontFamily: "'Sora', sans-serif", fontWeight: 800, fontSize: "32px", color: "#fff", marginBottom: "8px" }}>
                        PDF &amp; Document Suite
                    </h1>
                    <p style={{ color: "#606060", fontSize: "16px", lineHeight: 1.6 }}>
                        Everything you need to work with PDFs — merge, split, compress, convert to Office formats, and chat with grounded AI.
                    </p>
                </div>

                {/* Featured: PDF Chat banner */}
                <Link
                    href="/pdf-chat"
                    className="flex items-center justify-between p-6 rounded-2xl mb-8"
                    style={{ background: "linear-gradient(135deg, rgba(6,182,212,0.12), rgba(139,92,246,0.08))", border: "1px solid rgba(6,182,212,0.2)", textDecoration: "none", transition: "all 0.2s ease" }}
                >
                    <div className="flex items-center gap-4">
                        <div style={{ width: "52px", height: "52px", borderRadius: "12px", background: "rgba(6,182,212,0.15)", border: "1px solid rgba(6,182,212,0.3)", display: "flex", alignItems: "center", justifyContent: "center" }}>
                            <MessageSquare size={24} style={{ color: "#06B6D4" }} />
                        </div>
                        <div>
                            <div className="flex items-center gap-2 mb-1">
                                <span style={{ fontFamily: "'Sora', sans-serif", fontWeight: 700, fontSize: "18px", color: "#fff" }}>PDF Chat</span>
                                <span className="feature-badge">Featured</span>
                            </div>
                            <p style={{ fontSize: "14px", color: "#A0A0A0" }}>Upload any PDF and ask questions grounded in the extracted pages with page citations.</p>
                        </div>
                    </div>
                    <ArrowRight size={20} style={{ color: "#06B6D4", flexShrink: 0 }} />
                </Link>

                {/* Tool Grid */}
                <h2 style={{ fontFamily: "'Sora', sans-serif", fontWeight: 700, fontSize: "18px", color: "#fff", marginBottom: "16px" }}>All PDF Tools ({PDF_TOOLS.length})</h2>
                <div className="grid gap-4" style={{ gridTemplateColumns: "repeat(auto-fill, minmax(280px, 1fr))" }}>
                    {PDF_TOOLS.map((tool) => {
                        const Icon = tool.icon;
                        return (
                            <Link
                                key={tool.href}
                                href={tool.href}
                                className="glass-card"
                                style={{ padding: "20px", textDecoration: "none", display: "flex", alignItems: "flex-start", gap: "14px" }}
                            >
                                <div style={{ width: "40px", height: "40px", borderRadius: "10px", background: `${tool.color}18`, border: `1px solid ${tool.color}30`, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
                                    <Icon size={18} style={{ color: tool.color }} />
                                </div>
                                <div className="flex-1 min-w-0">
                                    <h3 style={{ fontFamily: "'Sora', sans-serif", fontWeight: 600, fontSize: "14px", color: "#fff", marginBottom: "3px" }}>{tool.label}</h3>
                                    <p style={{ fontSize: "12.5px", color: "#606060", lineHeight: 1.5 }}>{tool.desc}</p>
                                </div>
                                <ArrowRight size={14} style={{ color: "#3a3a3a", flexShrink: 0, marginTop: "2px" }} />
                            </Link>
                        );
                    })}
                </div>
            </div>
        </AppLayout>
    );
}

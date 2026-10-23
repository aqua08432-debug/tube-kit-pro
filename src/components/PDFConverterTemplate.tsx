"use client";

import { useState, useRef } from "react";
import AppLayout from "@/components/AppLayout";
import { Upload, Loader2, Download, CheckCircle, X, CloudUpload, FileText, Lock, Zap, Trash2, AlertCircle } from "lucide-react";

interface PDFConverterPageProps {
    title: string;
    subtitle: string;
    targetFormat: string;
    targetExt: string; // e.g. ".pdf", ".zip"
    iconColor: string;
    icon: React.ReactNode;
    /** Backend proxy path this tool posts to, e.g. "/api/pdf/compress" */
    apiPath: string;
    /** Accepted file input types, default PDF only */
    accept?: string;
    /** Extra form fields to send alongside the file (e.g. { level: "medium" }) */
    extraFields?: Record<string, string>;
    /** Render prop so the parent page can manage its own option state */
    conversionOptions?: React.ReactNode;
}

export default function PDFConverterTemplate({
    title, subtitle, targetFormat, targetExt, iconColor, icon,
    apiPath, accept = "application/pdf", extraFields = {}, conversionOptions,
}: PDFConverterPageProps) {
    const [file, setFile] = useState<File | null>(null);
    const [dragging, setDragging] = useState(false);
    const [converting, setConverting] = useState(false);
    const [done, setDone] = useState(false);
    const [error, setError] = useState("");
    const [resultBlob, setResultBlob] = useState<Blob | null>(null);
    const [resultName, setResultName] = useState("");
    const inputRef = useRef<HTMLInputElement>(null);

    function pickFile() { inputRef.current?.click(); }

    function onFileSelected(f: File | undefined | null) {
        if (!f) return;
        setFile(f); setDone(false); setError(""); setResultBlob(null);
    }

    async function handleConvert() {
        if (!file) return;
        setConverting(true); setDone(false); setError("");
        try {
            const fd = new FormData();
            fd.append("file", file);
            Object.entries(extraFields).forEach(([k, v]) => fd.append(k, v));

            const res = await fetch(apiPath, { method: "POST", body: fd });
            if (!res.ok) {
                let msg = "Conversion failed";
                try {
                    const errJson = await res.json();
                    msg = errJson.error || errJson.detail || msg;
                } catch {}
                throw new Error(msg);
            }
            const blob = await res.blob();
            const disposition = res.headers.get("content-disposition") || "";
            const match = disposition.match(/filename="?([^"]+)"?/);
            const name = match ? match[1] : `output${targetExt}`;

            setResultBlob(blob);
            setResultName(name);
            setDone(true);
        } catch (e: any) {
            setError(e.message || "Something went wrong");
        } finally {
            setConverting(false);
        }
    }

    function handleDownload() {
        if (!resultBlob) return;
        const url = URL.createObjectURL(resultBlob);
        const a = document.createElement("a");
        a.href = url; a.download = resultName || `output${targetExt}`;
        a.click();
        URL.revokeObjectURL(url);
    }

    function handleRemove() { setFile(null); setDone(false); setError(""); setResultBlob(null); }

    return (
        <AppLayout>
            <div style={{ maxWidth: "720px", margin: "0 auto", padding: "40px 24px 80px" }}>
                {/* Header */}
                <div className="mb-8">
                    <div className="flex items-center gap-3 mb-3">
                        <div style={{ width: "42px", height: "42px", borderRadius: "10px", background: `${iconColor}18`, border: `1px solid ${iconColor}30`, display: "flex", alignItems: "center", justifyContent: "center" }}>
                            {icon}
                        </div>
                        <div>
                            <h1 style={{ fontFamily: "'Sora', sans-serif", fontWeight: 700, fontSize: "26px", color: "#fff" }}>{title}</h1>
                            <p style={{ color: "#606060", fontSize: "14px" }}>{subtitle}</p>
                        </div>
                    </div>
                </div>

                <input
                    ref={inputRef}
                    type="file"
                    accept={accept}
                    style={{ display: "none" }}
                    onChange={(e) => onFileSelected(e.target.files?.[0])}
                />

                {/* Upload zone */}
                {!file && (
                    <div
                        className={`upload-zone ${dragging ? "dragging" : ""} mb-5`}
                        onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
                        onDragLeave={() => setDragging(false)}
                        onDrop={(e) => { e.preventDefault(); setDragging(false); onFileSelected(e.dataTransfer.files?.[0]); }}
                        onClick={pickFile}
                        style={{ padding: "56px 40px", cursor: "pointer" }}
                    >
                        <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: "12px" }}>
                            <CloudUpload size={36} style={{ color: dragging ? "#FF2D2D" : "#606060" }} />
                            <div>
                                <p style={{ fontSize: "16px", fontWeight: 600, color: "#fff", marginBottom: "4px", textAlign: "center" }}>Drop file here or click to browse</p>
                                <p style={{ fontSize: "13px", color: "#606060", textAlign: "center" }}>Max 50MB • Processed on your server</p>
                            </div>
                        </div>
                    </div>
                )}

                {/* File info card */}
                {file && !done && (
                    <div className="glass-card mb-5 p-4">
                        <div className="flex items-center gap-3">
                            <FileText size={26} style={{ color: "#606060" }} />
                            <div className="flex-1 min-w-0">
                                <p style={{ fontSize: "14px", fontWeight: 600, color: "#fff", marginBottom: "2px" }}>{file.name}</p>
                                <p style={{ fontSize: "12px", color: "#606060" }}>{(file.size / 1024 / 1024).toFixed(2)} MB</p>
                            </div>
                            <button onClick={handleRemove} className="btn-ghost" style={{ padding: "6px" }}>
                                <X size={15} />
                            </button>
                        </div>
                    </div>
                )}

                {/* Conversion options */}
                {file && conversionOptions && !done && (
                    <div className="glass-card p-5 mb-5">{conversionOptions}</div>
                )}

                {error && (
                    <div className="mb-4 flex items-center gap-2 p-3 rounded-lg" style={{ background: "rgba(255,45,45,0.08)", border: "1px solid rgba(255,45,45,0.2)", fontSize: "13px", color: "#FF6B6B" }}>
                        <AlertCircle size={14} /> {error}
                    </div>
                )}

                {/* Convert button */}
                {file && !converting && !done && (
                    <button onClick={handleConvert} className="btn-red w-full flex items-center justify-center gap-2" style={{ padding: "15px", fontSize: "16px", fontWeight: 700, borderRadius: "10px", position: "relative", zIndex: 1 }}>
                        <Upload size={17} /> Convert to {targetFormat}
                    </button>
                )}

                {/* Progress */}
                {converting && (
                    <div className="glass-card p-6 text-center" style={{ animation: "slideUp 0.3s ease-out" }}>
                        <Loader2 size={28} className="animate-spin mx-auto mb-3" style={{ color: "#FF2D2D" }} />
                        <p style={{ fontSize: "14px", color: "#fff", fontWeight: 600 }}>Converting to {targetFormat}...</p>
                        <p style={{ fontSize: "12px", color: "#606060", marginTop: "4px" }}>Processing document structure and pages...</p>
                    </div>
                )}

                {/* Done */}
                {done && (
                    <div className="glass-card p-8 text-center" style={{ animation: "slideUp 0.4s ease-out", borderColor: "rgba(16,185,129,0.25)" }}>
                        <div style={{ width: "56px", height: "56px", borderRadius: "50%", background: "rgba(16,185,129,0.12)", border: "1px solid rgba(16,185,129,0.25)", display: "flex", alignItems: "center", justifyContent: "center", margin: "0 auto 12px" }}>
                            <CheckCircle size={26} style={{ color: "#10B981" }} />
                        </div>
                        <h3 style={{ fontFamily: "'Sora', sans-serif", fontWeight: 700, fontSize: "18px", color: "#fff", marginBottom: "4px" }}>Conversion Complete!</h3>
                        <p style={{ fontSize: "13px", color: "#606060", marginBottom: "20px" }}>{resultName}</p>
                        <div className="flex flex-wrap gap-3 justify-center">
                            <button onClick={handleDownload} className="btn-red flex items-center gap-2" style={{ padding: "11px 22px", fontSize: "14px", fontWeight: 600, position: "relative", zIndex: 1 }}>
                                <Download size={15} /> Download {resultName || targetExt}
                            </button>
                            <button onClick={handleRemove} className="btn-ghost flex items-center gap-2" style={{ padding: "11px 22px", fontSize: "14px" }}>
                                Convert Another
                            </button>
                        </div>
                    </div>
                )}

                {/* Info footer */}
                <div className="flex items-center justify-center gap-6 mt-6">
                    {[
                        { Icon: Lock, label: "Processed Locally" },
                        { Icon: Zap, label: "Fast Conversion" },
                        { Icon: Trash2, label: "Nothing Stored" },
                    ].map((t) => (
                        <span key={t.label} className="flex items-center gap-1.5" style={{ fontSize: "12px", color: "#606060" }}>
                            <t.Icon size={13} strokeWidth={1.75} /> {t.label}
                        </span>
                    ))}
                </div>
            </div>
        </AppLayout>
    );
}

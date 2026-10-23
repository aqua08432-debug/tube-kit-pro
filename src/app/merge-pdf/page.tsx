"use client";

import { useState, useRef } from "react";
import AppLayout from "@/components/AppLayout";
import { Combine, Upload, Loader2, Download, CheckCircle, X, CloudUpload, FileText, GripVertical, AlertCircle } from "lucide-react";

export default function MergePDFPage() {
    const [files, setFiles] = useState<File[]>([]);
    const [dragging, setDragging] = useState(false);
    const [converting, setConverting] = useState(false);
    const [done, setDone] = useState(false);
    const [error, setError] = useState("");
    const [resultBlob, setResultBlob] = useState<Blob | null>(null);
    const inputRef = useRef<HTMLInputElement>(null);

    function addFiles(list: FileList | null) {
        if (!list) return;
        const pdfs = Array.from(list).filter(f => f.type === "application/pdf" || f.name.toLowerCase().endsWith(".pdf"));
        setFiles(prev => [...prev, ...pdfs]);
        setDone(false); setError(""); setResultBlob(null);
    }

    function removeFile(i: number) { setFiles(prev => prev.filter((_, idx) => idx !== i)); }
    function moveFile(i: number, dir: -1 | 1) {
        setFiles(prev => {
            const arr = [...prev];
            const j = i + dir;
            if (j < 0 || j >= arr.length) return arr;
            [arr[i], arr[j]] = [arr[j], arr[i]];
            return arr;
        });
    }

    async function handleMerge() {
        if (files.length < 2) { setError("Add at least 2 PDF files."); return; }
        setConverting(true); setError(""); setDone(false);
        try {
            const fd = new FormData();
            files.forEach(f => fd.append("files", f));
            const res = await fetch("/api/pdf/merge", { method: "POST", body: fd });
            if (!res.ok) {
                let msg = "Merge failed";
                try { msg = (await res.json()).error || msg; } catch {}
                throw new Error(msg);
            }
            setResultBlob(await res.blob());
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
        a.href = url; a.download = "merged.pdf"; a.click();
        URL.revokeObjectURL(url);
    }

    return (
        <AppLayout>
            <div style={{ maxWidth: "720px", margin: "0 auto", padding: "40px 24px 80px" }}>
                <div className="mb-8">
                    <div className="flex items-center gap-3 mb-3">
                        <div style={{ width: "42px", height: "42px", borderRadius: "10px", background: "rgba(255,45,45,0.15)", border: "1px solid rgba(255,45,45,0.25)", display: "flex", alignItems: "center", justifyContent: "center" }}>
                            <Combine size={20} style={{ color: "#FF2D2D" }} />
                        </div>
                        <div>
                            <h1 style={{ fontFamily: "'Sora', sans-serif", fontWeight: 700, fontSize: "26px", color: "#fff" }}>Merge PDF</h1>
                            <p style={{ color: "#606060", fontSize: "14px" }}>Combine multiple PDFs into one, in the order you choose.</p>
                        </div>
                    </div>
                </div>

                <input ref={inputRef} type="file" accept="application/pdf" multiple style={{ display: "none" }} onChange={(e) => addFiles(e.target.files)} />

                {!done && (
                    <div
                        className={`upload-zone ${dragging ? "dragging" : ""} mb-5`}
                        onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
                        onDragLeave={() => setDragging(false)}
                        onDrop={(e) => { e.preventDefault(); setDragging(false); addFiles(e.dataTransfer.files); }}
                        onClick={() => inputRef.current?.click()}
                        style={{ padding: "40px", cursor: "pointer" }}
                    >
                        <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: "10px" }}>
                            <CloudUpload size={32} style={{ color: dragging ? "#FF2D2D" : "#606060" }} />
                            <p style={{ fontSize: "15px", fontWeight: 600, color: "#fff" }}>Drop PDFs here or click to add more</p>
                            <p style={{ fontSize: "12px", color: "#606060" }}>Select 2 or more files</p>
                        </div>
                    </div>
                )}

                {files.length > 0 && !done && (
                    <div className="glass-card mb-5 p-3">
                        {files.map((f, i) => (
                            <div key={i} className="flex items-center gap-3 p-2" style={{ borderBottom: i < files.length - 1 ? "1px solid rgba(255,255,255,0.06)" : "none" }}>
                                <GripVertical size={14} style={{ color: "#3a3a3a" }} />
                                <span style={{ fontSize: "12px", color: "#606060", width: "20px" }}>{i + 1}</span>
                                <FileText size={16} style={{ color: "#606060" }} />
                                <span className="flex-1 min-w-0" style={{ fontSize: "13px", color: "#fff", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{f.name}</span>
                                <button onClick={() => moveFile(i, -1)} disabled={i === 0} className="btn-ghost" style={{ padding: "4px", opacity: i === 0 ? 0.3 : 1 }}>↑</button>
                                <button onClick={() => moveFile(i, 1)} disabled={i === files.length - 1} className="btn-ghost" style={{ padding: "4px", opacity: i === files.length - 1 ? 0.3 : 1 }}>↓</button>
                                <button onClick={() => removeFile(i)} className="btn-ghost" style={{ padding: "4px" }}><X size={14} /></button>
                            </div>
                        ))}
                    </div>
                )}

                {error && (
                    <div className="mb-4 flex items-center gap-2 p-3 rounded-lg" style={{ background: "rgba(255,45,45,0.08)", border: "1px solid rgba(255,45,45,0.2)", fontSize: "13px", color: "#FF6B6B" }}>
                        <AlertCircle size={14} /> {error}
                    </div>
                )}

                {files.length >= 2 && !converting && !done && (
                    <button onClick={handleMerge} className="btn-red w-full flex items-center justify-center gap-2" style={{ padding: "15px", fontSize: "16px", fontWeight: 700, borderRadius: "10px", position: "relative", zIndex: 1 }}>
                        <Upload size={17} /> Merge {files.length} PDFs
                    </button>
                )}

                {converting && (
                    <div className="glass-card p-6 text-center">
                        <Loader2 size={24} className="animate-spin mx-auto mb-3" style={{ color: "#FF2D2D" }} />
                        <p style={{ fontSize: "14px", color: "#A0A0A0" }}>Merging {files.length} files...</p>
                    </div>
                )}

                {done && (
                    <div className="glass-card p-8 text-center" style={{ borderColor: "rgba(16,185,129,0.25)" }}>
                        <div style={{ width: "56px", height: "56px", borderRadius: "50%", background: "rgba(16,185,129,0.12)", border: "1px solid rgba(16,185,129,0.25)", display: "flex", alignItems: "center", justifyContent: "center", margin: "0 auto 12px" }}>
                            <CheckCircle size={26} style={{ color: "#10B981" }} />
                        </div>
                        <h3 style={{ fontFamily: "'Sora', sans-serif", fontWeight: 700, fontSize: "18px", color: "#fff", marginBottom: "4px" }}>Merged!</h3>
                        <p style={{ fontSize: "13px", color: "#606060", marginBottom: "20px" }}>{files.length} files combined into one PDF.</p>
                        <div className="flex gap-3 justify-center">
                            <button onClick={handleDownload} className="btn-red flex items-center gap-2" style={{ padding: "11px 22px", fontSize: "14px", fontWeight: 600, position: "relative", zIndex: 1 }}>
                                <Download size={15} /> Download merged.pdf
                            </button>
                            <button onClick={() => { setFiles([]); setDone(false); setResultBlob(null); }} className="btn-ghost" style={{ padding: "11px 22px", fontSize: "14px" }}>Start Over</button>
                        </div>
                    </div>
                )}
            </div>
        </AppLayout>
    );
}

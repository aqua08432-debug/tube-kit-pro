"use client";

import { useState, useRef } from "react";
import AppLayout from "@/components/AppLayout";
import { MessageSquare, Upload, Send, ChevronLeft, ChevronRight, Loader2, Sparkles, FileText, RefreshCw } from "lucide-react";
import { apiFetch } from "@/lib/config";

interface Message {
    role: "user" | "ai";
    content: string;
    citations?: number[];
}

const SUGGESTED = ["Summarize this PDF", "What are the key points?", "Find all definitions", "List action items"];

export default function PDFChatPage() {
    const [uploaded, setUploaded] = useState(false);
    const [dragging, setDragging] = useState(false);
    const [fileName, setFileName] = useState("");
    const [messages, setMessages] = useState<Message[]>([]);
    const [input, setInput] = useState("");
    const [loading, setLoading] = useState(false);
    const [page, setPage] = useState(1);
    const [totalPages, setTotalPages] = useState(1);
    const [pagePreviews, setPagePreviews] = useState<{ page: number; preview: string }[]>([]);
    const chatBottom = useRef<HTMLDivElement>(null);
    const [file, setFile] = useState<File | null>(null);
    const fileInputRef = useRef<HTMLInputElement>(null);

    async function handleFile(f: File) {
        setFile(f);
        setUploaded(true);
        setFileName(f.name);
        setLoading(true);
        setMessages([
            {
                role: "ai",
                content: `Reading "${f.name}" and indexing pages...`,
                citations: [],
            },
        ]);
        try {
            const formData = new FormData();
            formData.append("file", f);
            formData.append("question", "Provide a 2-sentence overview of what this document is about.");
            const res = await apiFetch("/pdf-chat", { method: "POST", body: formData });
            const data = await res.json();
            if (!res.ok) throw new Error(data.detail || data.error || "Failed to read PDF");
            setTotalPages(data.page_count || 1);
            setPagePreviews(data.pages_preview || []);
            setPage(1);
            setMessages([
                {
                    role: "ai",
                    content: `I have indexed "${f.name}" (${data.page_count || 1} page${(data.page_count || 1) === 1 ? "" : "s"}).\n\n${data.answer}`,
                    citations: data.citations || [],
                },
            ]);
        } catch (e: any) {
            setMessages([
                {
                    role: "ai",
                    content: `Error indexing "${f.name}": ${e.message}`,
                    citations: [],
                },
            ]);
        } finally {
            setLoading(false);
        }
    }

    async function handleSend(customQuestion?: string) {
        const q = (customQuestion ?? input).trim();
        if (!q || !file) return;
        const userMsg: Message = { role: "user", content: q };
        setMessages((m) => [...m, userMsg]);
        if (!customQuestion) setInput("");
        setLoading(true);
        try {
            const formData = new FormData();
            formData.append("file", file);
            formData.append("question", q);
            const res = await apiFetch("/pdf-chat", { method: "POST", body: formData });
            const data = await res.json();
            if (!res.ok) throw new Error(data.detail || data.error || "Failed to get answer");
            if (data.page_count) setTotalPages(data.page_count);
            if (Array.isArray(data.pages_preview) && data.pages_preview.length > 0) {
                setPagePreviews(data.pages_preview);
            }
            const aiResponse: Message = {
                role: "ai",
                content: data.answer,
                citations: data.citations || [],
            };
            setMessages((m) => [...m, aiResponse]);
        } catch (e: any) {
            setMessages((m) => [...m, { role: "ai", content: `Error: ${e.message}` }]);
        } finally {
            setLoading(false);
            setTimeout(() => chatBottom.current?.scrollIntoView({ behavior: "smooth" }), 100);
        }
    }

    if (!uploaded) {
        return (
            <AppLayout>
                <div style={{ maxWidth: "600px", margin: "0 auto", padding: "80px 24px" }}>
                    <div className="text-center mb-8">
                        <div style={{ width: "64px", height: "64px", borderRadius: "16px", background: "rgba(6,182,212,0.1)", border: "1px solid rgba(6,182,212,0.2)", display: "flex", alignItems: "center", justifyContent: "center", margin: "0 auto 16px" }}>
                            <MessageSquare size={28} style={{ color: "#06B6D4" }} />
                        </div>
                        <h1 style={{ fontFamily: "'Sora', sans-serif", fontWeight: 700, fontSize: "28px", color: "#fff", marginBottom: "8px" }}>PDF Chat</h1>
                        <p style={{ color: "#606060", fontSize: "15px" }}>Upload a PDF document to extract its pages and ask grounded questions with page citations.</p>
                    </div>

                    <input
                        type="file"
                        ref={fileInputRef}
                        onChange={(e) => e.target.files?.[0] && handleFile(e.target.files[0])}
                        accept=".pdf"
                        style={{ display: "none" }}
                    />

                    <div
                        className={`upload-zone ${dragging ? "dragging" : ""}`}
                        onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
                        onDragLeave={() => setDragging(false)}
                        onDrop={(e) => { e.preventDefault(); setDragging(false); e.dataTransfer.files?.[0] && handleFile(e.dataTransfer.files[0]); }}
                        onClick={() => fileInputRef.current?.click()}
                        style={{ padding: "60px 40px", cursor: "pointer" }}
                    >
                        <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: "12px" }}>
                            <Upload size={32} style={{ color: dragging ? "#FF2D2D" : "#606060" }} />
                            <div>
                                <p style={{ fontSize: "16px", fontWeight: 600, color: "#fff", marginBottom: "4px", textAlign: "center" }}>Drop your PDF here</p>
                                <p style={{ fontSize: "13px", color: "#606060", textAlign: "center" }}>or click to browse • Max 50MB</p>
                            </div>
                            <button className="btn-red" style={{ padding: "10px 24px", fontSize: "14px", borderRadius: "8px", position: "relative", zIndex: 1 }}>
                                Upload PDF
                            </button>
                        </div>
                    </div>
                </div>
            </AppLayout>
        );
    }

    const currentPageText = pagePreviews.find((p) => p.page === page)?.preview || (pagePreviews.length > 0 ? "Page preview available for first 20 pages." : "Extracting document text...");

    return (
        <AppLayout>
            <div style={{ display: "flex", height: "calc(100vh - 64px)", overflow: "hidden" }}>
                {/* PDF Extracted Text Inspector (left) */}
                <div style={{ width: "42%", borderRight: "1px solid rgba(255,255,255,0.06)", display: "flex", flexDirection: "column", background: "#0D0D0D" }}>
                    <div className="flex items-center justify-between px-4 py-3" style={{ borderBottom: "1px solid rgba(255,255,255,0.06)" }}>
                        <div className="flex items-center gap-2 min-w-0">
                            <FileText size={16} style={{ color: "#06B6D4", flexShrink: 0 }} />
                            <span style={{ fontSize: "13px", fontWeight: 600, color: "#fff", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{fileName}</span>
                        </div>
                        <button onClick={() => { setUploaded(false); setFile(null); setMessages([]); }} className="btn-ghost flex items-center gap-1" style={{ padding: "4px 10px", fontSize: "11px" }}>
                            <RefreshCw size={11} /> New PDF
                        </button>
                    </div>

                    <div style={{ flex: 1, overflowY: "auto", padding: "20px" }}>
                        <div style={{ width: "100%", background: "#141414", borderRadius: "10px", minHeight: "100%", border: "1px solid rgba(255,255,255,0.06)", padding: "20px" }}>
                            <div className="flex items-center justify-between mb-3 pb-2" style={{ borderBottom: "1px solid rgba(255,255,255,0.06)" }}>
                                <span style={{ fontSize: "12px", fontWeight: 600, color: "#06B6D4" }}>Extracted Text — Page {page} of {totalPages}</span>
                            </div>
                            <pre style={{ fontSize: "12.5px", color: "#C0C0C0", lineHeight: 1.7, whiteSpace: "pre-wrap", wordBreak: "break-word", fontFamily: "inherit" }}>
                                {currentPageText || "(No extractable text on this page)"}
                            </pre>
                        </div>
                    </div>

                    {/* Page controls */}
                    <div className="flex items-center justify-between px-4 py-3" style={{ borderTop: "1px solid rgba(255,255,255,0.06)" }}>
                        <button onClick={() => setPage(Math.max(1, page - 1))} disabled={page <= 1} className="btn-ghost" style={{ padding: "6px 10px", opacity: page <= 1 ? 0.4 : 1 }}>
                            <ChevronLeft size={16} />
                        </button>
                        <span style={{ fontSize: "13px", color: "#A0A0A0" }}>Page {page} / {totalPages}</span>
                        <button onClick={() => setPage(Math.min(totalPages, page + 1))} disabled={page >= totalPages} className="btn-ghost" style={{ padding: "6px 10px", opacity: page >= totalPages ? 0.4 : 1 }}>
                            <ChevronRight size={16} />
                        </button>
                    </div>
                </div>

                {/* Chat (right) */}
                <div style={{ flex: 1, display: "flex", flexDirection: "column", background: "#0A0A0A" }}>
                    <div className="flex items-center gap-3 px-5 py-4" style={{ borderBottom: "1px solid rgba(255,255,255,0.06)" }}>
                        <MessageSquare size={18} style={{ color: "#06B6D4" }} />
                        <div>
                            <p style={{ fontSize: "14px", fontWeight: 600, color: "#fff" }}>Chat with {fileName}</p>
                            <p style={{ fontSize: "12px", color: "#606060" }}>{totalPages} page{totalPages === 1 ? "" : "s"} indexed • Grounded document Q&amp;A</p>
                        </div>
                    </div>

                    {/* Messages */}
                    <div style={{ flex: 1, overflowY: "auto", padding: "20px", display: "flex", flexDirection: "column", gap: "16px" }}>
                        {messages.map((msg, i) => (
                            <div key={i} style={{ display: "flex", gap: "10px", flexDirection: msg.role === "user" ? "row-reverse" : "row", alignItems: "flex-start" }}>
                                <div style={{ width: "30px", height: "30px", borderRadius: "50%", flexShrink: 0, display: "flex", alignItems: "center", justifyContent: "center", background: msg.role === "ai" ? "rgba(6,182,212,0.15)" : "rgba(255,45,45,0.1)", border: `1px solid ${msg.role === "ai" ? "rgba(6,182,212,0.3)" : "rgba(255,45,45,0.2)"}`, fontSize: "12px" }}>
                                    {msg.role === "ai" ? <Sparkles size={13} style={{ color: "#06B6D4" }} /> : "U"}
                                </div>
                                <div style={{ maxWidth: "75%" }}>
                                    <div style={{ padding: "12px 14px", borderRadius: "12px", background: msg.role === "ai" ? "rgba(255,255,255,0.04)" : "rgba(255,45,45,0.1)", border: `1px solid ${msg.role === "ai" ? "rgba(255,255,255,0.06)" : "rgba(255,45,45,0.2)"}`, fontSize: "14px", color: "#D0D0D0", lineHeight: 1.6, whiteSpace: "pre-wrap" }}>
                                        {msg.content}
                                    </div>
                                    {msg.citations && msg.citations.length > 0 && (
                                        <div className="flex gap-1.5 mt-1.5 flex-wrap items-center">
                                            <span style={{ fontSize: "10px", color: "#606060" }}>Referenced pages:</span>
                                            {msg.citations.map((p) => (
                                                <button key={p} onClick={() => setPage(p)} className="pill" style={{ fontSize: "10px", padding: "2px 8px", color: "#06B6D4", borderColor: "rgba(6,182,212,0.25)", background: "rgba(6,182,212,0.08)" }}>
                                                    Page {p}
                                                </button>
                                            ))}
                                        </div>
                                    )}
                                </div>
                            </div>
                        ))}
                        {loading && (
                            <div className="flex gap-3 items-center">
                                <div style={{ width: "30px", height: "30px", borderRadius: "50%", display: "flex", alignItems: "center", justifyContent: "center", background: "rgba(6,182,212,0.15)" }}>
                                    <Loader2 size={13} className="animate-spin" style={{ color: "#06B6D4" }} />
                                </div>
                                <span style={{ fontSize: "13px", color: "#606060" }}>Analyzing PDF content...</span>
                            </div>
                        )}
                        <div ref={chatBottom} />
                    </div>

                    {/* Suggested questions */}
                    {messages.length <= 1 && (
                        <div className="px-5 py-3" style={{ borderTop: "1px solid rgba(255,255,255,0.04)" }}>
                            <p style={{ fontSize: "11px", color: "#606060", marginBottom: "8px" }}>Suggested questions:</p>
                            <div className="flex flex-wrap gap-2">
                                {SUGGESTED.map((s) => (
                                    <button key={s} onClick={() => handleSend(s)} className="pill" style={{ fontSize: "12px" }}>{s}</button>
                                ))}
                            </div>
                        </div>
                    )}

                    {/* Input */}
                    <div className="flex gap-3 p-4" style={{ borderTop: "1px solid rgba(255,255,255,0.06)" }}>
                        <input
                            type="text"
                            value={input}
                            onChange={(e) => setInput(e.target.value)}
                            onKeyDown={(e) => e.key === "Enter" && !loading && handleSend()}
                            placeholder="Ask anything about this PDF..."
                            className="input-field"
                            style={{ height: "48px", fontSize: "14px" }}
                        />
                        <button
                            onClick={() => handleSend()}
                            disabled={!input.trim() || loading}
                            className="btn-red flex items-center justify-center"
                            style={{ width: "48px", height: "48px", borderRadius: "8px", flexShrink: 0, opacity: !input.trim() || loading ? 0.5 : 1, position: "relative", zIndex: 1 }}
                        >
                            {loading ? <Loader2 size={16} className="animate-spin" /> : <Send size={16} />}
                        </button>
                    </div>
                </div>
            </div>
        </AppLayout>
    );
}

"use client";

import { useState } from "react";
import AppLayout from "@/components/AppLayout";
import { Check, Zap, Crown, Shield, Loader2, AlertCircle } from "lucide-react";

export default function PricingPage() {
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState("");

    const handleCheckout = async () => {
        setLoading(true);
        setError("");
        try {
            const res = await fetch("/api/checkout", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    priceId: process.env.NEXT_PUBLIC_STRIPE_PRICE_ID_PRO || "",
                }),
            });
            const data = await res.json();

            if (res.ok && data.url) {
                window.location.href = data.url;
            } else {
                setError(data.error || "Unable to initiate Stripe checkout.");
                setLoading(false);
            }
        } catch (err: any) {
            setError(err.message || "Network error while contacting billing service.");
            setLoading(false);
        }
    };

    return (
        <AppLayout>
            <div style={{ maxWidth: "1000px", margin: "0 auto", padding: "60px 24px 100px" }}>
                {/* Header */}
                <div className="text-center mb-12">
                    <h1 style={{ fontFamily: "'Sora', sans-serif", fontWeight: 800, fontSize: "40px", color: "#fff", marginBottom: "16px" }}>
                        Simple, Transparent Pricing
                    </h1>
                    <p style={{ fontSize: "16px", color: "#A0A0A0", maxWidth: "540px", margin: "0 auto", lineHeight: 1.6 }}>
                        All core YouTube, PDF, and image tools work out of the box. Upgrade to Pro for priority queues and higher limits.
                    </p>
                </div>

                {error && (
                    <div className="max-w-[800px] mx-auto mb-8 p-4 rounded-xl flex items-start gap-3" style={{ background: "rgba(255,45,45,0.08)", border: "1px solid rgba(255,45,45,0.25)", color: "#FF6B6B" }}>
                        <AlertCircle size={18} className="flex-shrink-0 mt-0.5" />
                        <div style={{ fontSize: "13px", lineHeight: 1.5 }}>{error}</div>
                    </div>
                )}

                {/* Pricing Cards */}
                <div className="grid md:grid-cols-2 gap-8 max-w-[800px] mx-auto">
                    {/* Free Plan */}
                    <div className="glass-card flex flex-col p-8" style={{ border: "1px solid rgba(255,255,255,0.08)" }}>
                        <div className="mb-6">
                            <h2 style={{ fontFamily: "'Sora', sans-serif", fontWeight: 700, fontSize: "22px", color: "#fff", marginBottom: "8px" }}>Free</h2>
                            <p style={{ fontSize: "14px", color: "#A0A0A0" }}>Everything you need to get started.</p>
                        </div>
                        <div className="mb-6">
                            <span style={{ fontSize: "42px", fontWeight: 800, color: "#fff", fontFamily: "'Sora', sans-serif" }}>$0</span>
                            <span style={{ fontSize: "16px", color: "#606060" }}>/month</span>
                        </div>

                        <button disabled className="btn-ghost w-full mb-8" style={{ padding: "14px", fontSize: "15px", fontWeight: 600, border: "1px solid rgba(255,255,255,0.1)", cursor: "default" }}>
                            Current Plan
                        </button>

                        <div className="flex flex-col gap-4 flex-1">
                            {[
                                "Up to 4K Video & 320kbps MP3 Downloads",
                                "43+ YouTube Analytics, SEO & Revenue Tools",
                                "Transcript, Subtitles, Summarizer & Study Notes",
                                "Full PDF Suite (Merge, Split, Compress, Convert)",
                                "Local AI Background Remover & HEIC Converter"
                            ].map((feature, i) => (
                                <div key={i} className="flex items-center gap-3">
                                    <div style={{ width: "20px", height: "20px", borderRadius: "50%", background: "rgba(255,255,255,0.1)", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
                                        <Check size={12} style={{ color: "#fff" }} />
                                    </div>
                                    <span style={{ fontSize: "14px", color: "#D0D0D0" }}>{feature}</span>
                                </div>
                            ))}
                        </div>
                    </div>

                    {/* Pro Plan */}
                    <div className="glass-card flex flex-col p-8 relative" style={{ background: "linear-gradient(180deg, rgba(255,45,45,0.08) 0%, rgba(10,10,10,0) 100%)", border: "1px solid rgba(255,45,45,0.3)", boxShadow: "0 20px 40px rgba(255,45,45,0.1)" }}>
                        <div style={{ position: "absolute", top: "-12px", left: "50%", transform: "translateX(-50%)", background: "linear-gradient(135deg, #FF2D2D, #FF6B35)", padding: "4px 12px", borderRadius: "20px", fontSize: "12px", fontWeight: 700, color: "#fff", display: "flex", alignItems: "center", gap: "4px", letterSpacing: "0.05em", boxShadow: "0 4px 10px rgba(255,45,45,0.3)" }}>
                            <Crown size={12} /> MOST POPULAR
                        </div>

                        <div className="mb-6 mt-2">
                            <h2 style={{ fontFamily: "'Sora', sans-serif", fontWeight: 700, fontSize: "22px", color: "#fff", marginBottom: "8px" }}>Pro</h2>
                            <p style={{ fontSize: "14px", color: "#ffb4b4" }}>For serious creators, agencies, and teams.</p>
                        </div>
                        <div className="mb-6">
                            <span style={{ fontSize: "42px", fontWeight: 800, color: "#fff", fontFamily: "'Sora', sans-serif" }}>$9<span style={{ fontSize: "24px" }}>.99</span></span>
                            <span style={{ fontSize: "16px", color: "#606060" }}>/month</span>
                        </div>

                        <button
                            onClick={handleCheckout}
                            disabled={loading}
                            className="btn-red w-full mb-8 flex items-center justify-center gap-2"
                            style={{ padding: "14px", fontSize: "15px", fontWeight: 600, boxShadow: "0 0 20px rgba(255,45,45,0.4)" }}
                        >
                            {loading ? <Loader2 size={18} className="animate-spin" /> : <>Upgrade to Pro <Zap size={16} fill="currentColor" /></>}
                        </button>

                        <div className="flex flex-col gap-4 flex-1">
                            {[
                                "Priority High-Concurrency Media Queue",
                                "Unlimited AI Video Summarization & Notes",
                                "Extended 50MB+ Document & OCR Processing",
                                "Batch Channel & SEO Audits",
                                "Zero Ads & Priority Support",
                                "Early Access to New Creator Utilities"
                            ].map((feature, i) => (
                                <div key={i} className="flex items-center gap-3">
                                    <div style={{ width: "20px", height: "20px", borderRadius: "50%", background: "rgba(255,45,45,0.2)", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
                                        <Check size={12} style={{ color: "#FF2D2D" }} strokeWidth={3} />
                                    </div>
                                    <span style={{ fontSize: "14px", color: "#fff", fontWeight: 500 }}>{feature}</span>
                                </div>
                            ))}
                        </div>
                    </div>
                </div>

                {/* Secure Info */}
                <div className="mt-16 flex items-center justify-center gap-8">
                    <div className="flex items-center gap-2">
                        <Shield size={18} style={{ color: "#10B981" }} />
                        <span style={{ fontSize: "13px", color: "#A0A0A0" }}>Bank-level SSL Encryption</span>
                    </div>
                    <div className="flex items-center gap-2">
                        <span style={{ fontSize: "13px", color: "#A0A0A0" }}>Powered by Stripe Checkout</span>
                    </div>
                </div>
            </div>
        </AppLayout>
    );
}

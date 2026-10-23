"use client";

import AppLayout from "@/components/AppLayout";
import { CheckCircle, AlertTriangle, Loader2, ArrowRight } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";

function SuccessContent() {
    const searchParams = useSearchParams();
    const sessionId = searchParams.get("session_id");
    const [status, setStatus] = useState<"verifying" | "verified" | "unverified">("verifying");
    const [errorMsg, setErrorMsg] = useState("");

    useEffect(() => {
        if (!sessionId || !sessionId.startsWith("cs_")) {
            setStatus("unverified");
            setErrorMsg("No valid Stripe Checkout session ID was provided.");
            return;
        }
        fetch(`/api/stripe/verify-session?session_id=${encodeURIComponent(sessionId)}`)
            .then(async (res) => {
                const data = await res.json();
                if (res.ok && data.verified) {
                    setStatus("verified");
                } else {
                    setStatus("unverified");
                    setErrorMsg(data.error || "Could not verify checkout session with Stripe.");
                }
            })
            .catch(() => {
                setStatus("unverified");
                setErrorMsg("Unable to reach verification server.");
            });
    }, [sessionId]);

    if (status === "verifying") {
        return (
            <div style={{ maxWidth: "600px", margin: "0 auto", padding: "100px 24px", textAlign: "center" }}>
                <Loader2 size={40} className="animate-spin mx-auto mb-6" style={{ color: "#FF2D2D" }} />
                <h1 style={{ fontFamily: "'Sora', sans-serif", fontWeight: 700, fontSize: "26px", color: "#fff", marginBottom: "10px" }}>
                    Verifying Subscription with Stripe...
                </h1>
                <p style={{ fontSize: "14px", color: "#A0A0A0" }}>Confirming payment status on the server.</p>
            </div>
        );
    }

    if (status === "unverified") {
        return (
            <div style={{ maxWidth: "600px", margin: "0 auto", padding: "100px 24px", textAlign: "center" }}>
                <div style={{ width: "80px", height: "80px", borderRadius: "50%", background: "rgba(245,158,11,0.15)", border: "2px solid rgba(245,158,11,0.3)", display: "flex", alignItems: "center", justifyContent: "center", margin: "0 auto 24px" }}>
                    <AlertTriangle size={40} style={{ color: "#F59E0B" }} />
                </div>
                <h1 style={{ fontFamily: "'Sora', sans-serif", fontWeight: 800, fontSize: "30px", color: "#fff", marginBottom: "14px" }}>
                    Checkout Verification Required
                </h1>
                <p style={{ fontSize: "15px", color: "#A0A0A0", lineHeight: 1.6, marginBottom: "28px" }}>
                    {errorMsg} Paid access is enforced server-side and requires a completed Stripe Checkout session.
                </p>
                <div className="flex items-center justify-center gap-3">
                    <Link href="/pricing" className="btn-red inline-flex items-center gap-2" style={{ padding: "12px 24px", fontSize: "14px", fontWeight: 600, borderRadius: "10px", textDecoration: "none" }}>
                        View Pricing Plans <ArrowRight size={15} />
                    </Link>
                    <Link href="/" className="btn-ghost inline-flex items-center gap-2" style={{ padding: "12px 20px", fontSize: "14px", borderRadius: "10px", textDecoration: "none" }}>
                        Back to Home
                    </Link>
                </div>
            </div>
        );
    }

    return (
        <div style={{ maxWidth: "600px", margin: "0 auto", padding: "100px 24px", textAlign: "center" }}>
            <div style={{ width: "80px", height: "80px", borderRadius: "50%", background: "rgba(16,185,129,0.15)", border: "2px solid rgba(16,185,129,0.3)", display: "flex", alignItems: "center", justifyContent: "center", margin: "0 auto 24px" }}>
                <CheckCircle size={40} style={{ color: "#10B981" }} />
            </div>

            <h1 style={{ fontFamily: "'Sora', sans-serif", fontWeight: 800, fontSize: "36px", color: "#fff", marginBottom: "16px" }}>
                Welcome to Pro!
            </h1>

            <p style={{ fontSize: "16px", color: "#A0A0A0", lineHeight: 1.6, marginBottom: "32px" }}>
                Your Stripe checkout session has been verified on the server and your Pro entitlement is active.
            </p>

            <Link href="/" className="btn-red inline-flex items-center gap-2" style={{ padding: "14px 28px", fontSize: "15px", fontWeight: 600, borderRadius: "10px", textDecoration: "none" }}>
                Go to Dashboard <ArrowRight size={16} />
            </Link>
        </div>
    );
}

export default function SuccessPage() {
    return (
        <AppLayout>
            <Suspense fallback={<div className="text-center p-20 text-gray-500">Loading...</div>}>
                <SuccessContent />
            </Suspense>
        </AppLayout>
    );
}

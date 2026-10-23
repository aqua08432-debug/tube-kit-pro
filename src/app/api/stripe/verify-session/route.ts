import { NextRequest, NextResponse } from "next/server";
import Stripe from "stripe";
import { grantEntitlement, signEntitlementToken } from "@/lib/stripe-entitlements";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
    const sessionId = (req.nextUrl.searchParams.get("session_id") || "").trim();
    if (!sessionId || !/^cs_(test|live)_[A-Za-z0-9]+$/.test(sessionId)) {
        return NextResponse.json(
            { verified: false, error: "Invalid or missing Stripe Checkout session_id." },
            { status: 400 }
        );
    }

    const secretKey = (process.env.STRIPE_SECRET_KEY || "").trim();
    const expectedPriceId = (process.env.STRIPE_PRICE_ID_PRO || "").trim();
    if (!secretKey || secretKey === "sk_test_placeholder") {
        return NextResponse.json(
            { verified: false, error: "Stripe is not configured on this server." },
            { status: 503 }
        );
    }

    try {
        const stripe = new Stripe(secretKey, {
            apiVersion: "2025-02-24.acacia" as any,
        });
        const session = await stripe.checkout.sessions.retrieve(sessionId, {
            expand: ["line_items", "subscription"],
        });

        if (session.mode !== "subscription" || session.payment_status !== "paid" || session.status !== "complete") {
            return NextResponse.json(
                { verified: false, error: "Checkout session is not a completed paid subscription." },
                { status: 403 }
            );
        }

        if (expectedPriceId && expectedPriceId !== "price_placeholder") {
            const items = session.line_items?.data || [];
            const matchesPrice = items.some((item) => item.price?.id === expectedPriceId);
            if (!matchesPrice) {
                return NextResponse.json(
                    { verified: false, error: "Session price ID does not match the configured Pro plan." },
                    { status: 403 }
                );
            }
        }

        const subObj = typeof session.subscription === "object" && session.subscription !== null
            ? (session.subscription as Stripe.Subscription)
            : null;
        if (subObj && !["active", "trialing"].includes(subObj.status)) {
            return NextResponse.json(
                { verified: false, error: `Subscription status '${subObj.status}' is not active.` },
                { status: 403 }
            );
        }

        const customerId = typeof session.customer === "string"
            ? session.customer
            : (session.customer as Stripe.Customer | null)?.id || "guest";
        const subscriptionId = typeof session.subscription === "string"
            ? session.subscription
            : subObj?.id;

        grantEntitlement({
            sessionId: session.id,
            customerId,
            subscriptionId,
        });

        const token = signEntitlementToken(session.id, customerId);
        const res = NextResponse.json({
            verified: true,
            sessionId: session.id,
            customerEmail: session.customer_details?.email || null,
        });

        if (token) {
            res.cookies.set("tubekit_pro_token", token, {
                httpOnly: true,
                sameSite: "lax",
                secure: process.env.NODE_ENV === "production",
                path: "/",
                maxAge: 30 * 24 * 3600,
            });
        }
        return res;
    } catch {
        return NextResponse.json(
            { verified: false, error: "Could not verify Stripe session." },
            { status: 400 }
        );
    }
}

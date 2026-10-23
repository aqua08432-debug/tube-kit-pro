import { NextResponse } from "next/server";
import Stripe from "stripe";

function resolveSafeOrigin(req: Request): string {
    const configuredAppUrl = (process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000").replace(/\/+$/, "");
    const allowedOrigins = (process.env.ALLOWED_ORIGINS || "http://localhost:3000,http://127.0.0.1:3000")
        .split(",")
        .map((o) => o.trim().replace(/\/+$/, ""))
        .filter(Boolean);
    if (!allowedOrigins.includes(configuredAppUrl)) {
        allowedOrigins.push(configuredAppUrl);
    }

    const reqOrigin = (req.headers.get("origin") || "").trim().replace(/\/+$/, "");
    if (reqOrigin && allowedOrigins.includes(reqOrigin)) {
        return reqOrigin;
    }
    return configuredAppUrl;
}

export async function POST(req: Request) {
    try {
        await req.json().catch(() => ({}));
        const configuredPriceId = (process.env.STRIPE_PRICE_ID_PRO || "").trim();
        const secretKey = (process.env.STRIPE_SECRET_KEY || "").trim();
        const origin = resolveSafeOrigin(req);

        if (!secretKey || secretKey === "sk_test_placeholder") {
            return NextResponse.json(
                {
                    error: "Stripe billing is not configured on this server. Set STRIPE_SECRET_KEY and STRIPE_PRICE_ID_PRO in your environment variables to enable live checkout.",
                    code: "STRIPE_NOT_CONFIGURED",
                },
                { status: 503 }
            );
        }

        if (!configuredPriceId || configuredPriceId === "price_placeholder") {
            return NextResponse.json(
                {
                    error: "Stripe Price ID is not configured on the server. Set STRIPE_PRICE_ID_PRO in your environment variables.",
                    code: "STRIPE_PRICE_MISSING",
                },
                { status: 503 }
            );
        }

        const stripe = new Stripe(secretKey, {
            apiVersion: "2025-02-24.acacia" as any,
        });

        const session = await stripe.checkout.sessions.create({
            payment_method_types: ["card"],
            line_items: [
                {
                    price: configuredPriceId,
                    quantity: 1,
                },
            ],
            mode: "subscription",
            success_url: `${origin}/success?session_id={CHECKOUT_SESSION_ID}`,
            cancel_url: `${origin}/pricing`,
        });

        return NextResponse.json({ url: session.url, sessionId: session.id });
    } catch (err: any) {
        console.error("Stripe Checkout Error:", err.message);
        return NextResponse.json(
            { error: "Unable to create Stripe checkout session." },
            { status: 500 }
        );
    }
}

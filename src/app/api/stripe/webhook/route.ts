import { NextResponse } from "next/server";
import Stripe from "stripe";
import {
    isWebhookEventProcessed,
    grantEntitlement,
    revokeEntitlement,
} from "@/lib/stripe-entitlements";

export async function POST(req: Request) {
    const secretKey = (process.env.STRIPE_SECRET_KEY || "").trim();
    const webhookSecret = (process.env.STRIPE_WEBHOOK_SECRET || "").trim();
    const expectedPriceId = (process.env.STRIPE_PRICE_ID_PRO || "").trim();

    if (!secretKey || !webhookSecret) {
        return NextResponse.json(
            { error: "Stripe webhook secret or API key is not configured." },
            { status: 503 }
        );
    }

    const signature = req.headers.get("stripe-signature");
    if (!signature) {
        return NextResponse.json({ error: "Missing stripe-signature header" }, { status: 400 });
    }

    const stripe = new Stripe(secretKey, {
        apiVersion: "2025-02-24.acacia" as any,
    });

    try {
        const rawBody = await req.text();
        const event = stripe.webhooks.constructEvent(rawBody, signature, webhookSecret);

        if (isWebhookEventProcessed(event.id)) {
            return NextResponse.json({ received: true, duplicate: true, type: event.type });
        }

        switch (event.type) {
            case "checkout.session.completed": {
                const session = event.data.object as Stripe.Checkout.Session;
                if (session.mode === "subscription" && (session.payment_status === "paid" || session.status === "complete")) {
                    grantEntitlement({
                        sessionId: session.id,
                        customerId: typeof session.customer === "string" ? session.customer : undefined,
                        subscriptionId: typeof session.subscription === "string" ? session.subscription : undefined,
                        priceId: expectedPriceId || undefined,
                    });
                }
                break;
            }
            case "customer.subscription.created":
            case "customer.subscription.updated": {
                const sub = event.data.object as Stripe.Subscription;
                const customerId = typeof sub.customer === "string" ? sub.customer : "";
                const itemPriceId = sub.items?.data?.[0]?.price?.id;
                const priceMatches = !expectedPriceId || expectedPriceId === "price_placeholder" || itemPriceId === expectedPriceId;

                if ((sub.status === "active" || sub.status === "trialing") && priceMatches && customerId) {
                    grantEntitlement({ customerId, subscriptionId: sub.id, priceId: itemPriceId });
                } else if (["canceled", "unpaid", "incomplete_expired", "past_due", "paused"].includes(sub.status) && customerId) {
                    revokeEntitlement(customerId, sub.id);
                }
                break;
            }
            case "customer.subscription.deleted": {
                const sub = event.data.object as Stripe.Subscription;
                const customerId = typeof sub.customer === "string" ? sub.customer : "";
                if (customerId) {
                    revokeEntitlement(customerId, sub.id);
                }
                break;
            }
            case "invoice.payment_failed": {
                const invoice = event.data.object as Stripe.Invoice;
                const customerId = typeof invoice.customer === "string" ? invoice.customer : "";
                if (customerId) {
                    revokeEntitlement(customerId);
                }
                break;
            }
            default:
                break;
        }

        return NextResponse.json({ received: true, type: event.type });
    } catch (err: any) {
        return NextResponse.json(
            { error: `Webhook signature verification failed: ${err.message}` },
            { status: 400 }
        );
    }
}

import crypto from "crypto";
import fs from "fs";
import os from "os";
import path from "path";

export interface EntitlementRecord {
    customerId?: string;
    subscriptionId?: string;
    sessionId?: string;
    priceId?: string;
    active: boolean;
    updatedAt: string;
}

interface PersistedState {
    processedEvents: string[];
    byCustomer: Record<string, EntitlementRecord>;
    bySession: Record<string, EntitlementRecord>;
}

const STATE_DIR = path.join(os.tmpdir(), "tubekit");
const STATE_FILE = path.join(STATE_DIR, "stripe_entitlements.json");

const processedWebhookEvents = new Set<string>();
const entitlementsByCustomer = new Map<string, EntitlementRecord>();
const entitlementsBySession = new Map<string, EntitlementRecord>();
let initialized = false;

function ensureLoaded() {
    if (initialized) return;
    initialized = true;
    try {
        if (fs.existsSync(STATE_FILE)) {
            const raw = JSON.parse(fs.readFileSync(STATE_FILE, "utf-8")) as PersistedState;
            for (const eid of raw.processedEvents || []) processedWebhookEvents.add(eid);
            for (const [k, v] of Object.entries(raw.byCustomer || {})) entitlementsByCustomer.set(k, v);
            for (const [k, v] of Object.entries(raw.bySession || {})) entitlementsBySession.set(k, v);
        }
    } catch {
        // Ignore read error on first boot
    }
}

function persistState() {
    try {
        fs.mkdirSync(STATE_DIR, { recursive: true });
        const payload: PersistedState = {
            processedEvents: Array.from(processedWebhookEvents).slice(-2000),
            byCustomer: Object.fromEntries(entitlementsByCustomer.entries()),
            bySession: Object.fromEntries(entitlementsBySession.entries()),
        };
        const tmpFile = `${STATE_FILE}.tmp`;
        fs.writeFileSync(tmpFile, JSON.stringify(payload), "utf-8");
        fs.renameSync(tmpFile, STATE_FILE);
    } catch {
        // Ignore write error on read-only filesystem
    }
}

export function isWebhookEventProcessed(eventId: string): boolean {
    ensureLoaded();
    if (processedWebhookEvents.has(eventId)) {
        return true;
    }
    if (processedWebhookEvents.size > 2000) {
        const first = processedWebhookEvents.values().next().value;
        if (first) processedWebhookEvents.delete(first);
    }
    processedWebhookEvents.add(eventId);
    persistState();
    return false;
}

export function grantEntitlement(params: {
    customerId?: string;
    subscriptionId?: string;
    sessionId?: string;
    priceId?: string;
}) {
    ensureLoaded();
    const record: EntitlementRecord = {
        ...params,
        active: true,
        updatedAt: new Date().toISOString(),
    };
    if (params.customerId) entitlementsByCustomer.set(params.customerId, record);
    if (params.sessionId) entitlementsBySession.set(params.sessionId, record);
    persistState();
}

export function revokeEntitlement(customerId: string, subscriptionId?: string) {
    ensureLoaded();
    const existing = entitlementsByCustomer.get(customerId);
    const record: EntitlementRecord = {
        customerId,
        subscriptionId: subscriptionId || existing?.subscriptionId,
        sessionId: existing?.sessionId,
        priceId: existing?.priceId,
        active: false,
        updatedAt: new Date().toISOString(),
    };
    entitlementsByCustomer.set(customerId, record);
    if (existing?.sessionId) {
        entitlementsBySession.set(existing.sessionId, record);
    }
    persistState();
}

export function signEntitlementToken(sessionId: string, customerId: string): string {
    const secret = process.env.STRIPE_WEBHOOK_SECRET || process.env.STRIPE_SECRET_KEY || "";
    if (!secret) return "";
    const exp = Math.floor(Date.now() / 1000) + 30 * 24 * 3600;
    const payload = `${sessionId}.${customerId}.${exp}`;
    const sig = crypto.createHmac("sha256", secret).update(payload).digest("hex");
    return `${payload}.${sig}`;
}

export function verifyEntitlementToken(token: string): boolean {
    ensureLoaded();
    const secret = process.env.STRIPE_WEBHOOK_SECRET || process.env.STRIPE_SECRET_KEY || "";
    if (!token || !secret) return false;
    const parts = token.split(".");
    if (parts.length !== 4) return false;
    const [sessionId, customerId, expStr, sig] = parts;
    const exp = Number(expStr);
    if (!Number.isFinite(exp) || Math.floor(Date.now() / 1000) > exp) return false;
    const expectedSig = crypto
        .createHmac("sha256", secret)
        .update(`${sessionId}.${customerId}.${expStr}`)
        .digest("hex");
    try {
        const sigBuf = Buffer.from(sig);
        const expBuf = Buffer.from(expectedSig);
        if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
            return false;
        }
        const customerRecord = entitlementsByCustomer.get(customerId);
        if (customerRecord && !customerRecord.active) return false;
        const sessionRecord = entitlementsBySession.get(sessionId);
        if (sessionRecord && !sessionRecord.active) return false;
        return true;
    } catch {
        return false;
    }
}

/*
 * Filename: apk-releases.ts
 * FullPath: modules/projects/subsystem/src/other/config/apk-releases.ts
 * FIND:apk-update
 * TAG:sku,apk-update,crx
 * Reason for changes: Shared APK/CRX release URLs for native + browser install/update entries.
 */

import { ECOSYSTEM_SKUS, type CwspSku } from "./ecosystem-skus";

export const APK_UPDATE_WAN_BASE = "https://45.147.121.152:8434";
export const APK_UPDATE_LAN_BASE = "https://192.168.0.200:8434";

const FIXED_HOSTS = new Set(["45.147.121.152", "192.168.0.200"]);
const DEFAULT_PORT = "8434";

export type ApkUpdateSource = "wan" | "lan" | "relay";

/** Normalize a gateway base URL to https://host:8434 (mirrors AppUpdateHelper.resolveBaseUrl). */
export const normalizeApkBaseUrl = (raw: string | null | undefined): string | null => {
    let value = String(raw || "").trim();
    if (!value) return null;
    while (value.endsWith("/")) value = value.slice(0, -1);
    if (!/^https?:\/\//i.test(value)) value = `https://${value}`;
    if (/^http:\/\//i.test(value)) value = `https://${value.slice("http://".length)}`;
    try {
        const parsed = new URL(value);
        if (!parsed.hostname) return null;
        const port = parsed.port || DEFAULT_PORT;
        return `https://${parsed.hostname}:${port}`;
    } catch {
        return null;
    }
};

const hostnameOf = (raw: string | null | undefined): string => {
    const base = normalizeApkBaseUrl(raw);
    if (!base) return "";
    try {
        return new URL(base).hostname.toLowerCase();
    } catch {
        return "";
    }
};

const isAllowedHost = (host: string, endpointUrl: string): boolean => {
    if (!host) return false;
    if (FIXED_HOSTS.has(host)) return true;
    const relayHost = hostnameOf(endpointUrl);
    return Boolean(relayHost && relayHost === host);
};

/** Resolve the selected update source (WAN / LAN / current Relay) to an allowlisted base URL. */
export const resolveApkUpdateBase = (
    source: string | null | undefined,
    endpointUrl = ""
): string | null => {
    let key = String(source || "").trim().toLowerCase();
    if (!key) {
        const fromEndpoint = normalizeApkBaseUrl(endpointUrl);
        if (hostnameOf(fromEndpoint) === "192.168.0.200") return APK_UPDATE_LAN_BASE;
        if (fromEndpoint && isAllowedHost(hostnameOf(fromEndpoint), endpointUrl)) return fromEndpoint;
        key = "wan";
    }
    if (key.includes("192.168.0.200") || key === "lan" || key === "200") {
        return APK_UPDATE_LAN_BASE;
    }
    if (key.includes("45.147.121.152") || key === "wan" || key === "152") {
        return APK_UPDATE_WAN_BASE;
    }
    if (key === "relay" || key === "endpoint" || key === "current") {
        const base = normalizeApkBaseUrl(endpointUrl);
        if (!base) return null;
        return isAllowedHost(hostnameOf(base), endpointUrl) ? base : null;
    }
    const direct = normalizeApkBaseUrl(key);
    if (!direct) return null;
    return isAllowedHost(hostnameOf(direct), endpointUrl) ? direct : null;
};

export const apkManifestUrlForSku = (sku: CwspSku, base: string): string | null => {
    const manifest = ECOSYSTEM_SKUS[sku]?.apkManifest;
    if (!manifest) return null;
    return `${base}/releases/android/${manifest}`;
};

export const apkDownloadUrlForSku = (sku: CwspSku, base: string): string | null => {
    const apkName = ECOSYSTEM_SKUS[sku]?.apkName;
    if (!apkName) return null;
    return `${base}/releases/android/${encodeURIComponent(apkName)}`;
};

export const apkNameForSku = (sku: CwspSku): string => ECOSYSTEM_SKUS[sku]?.apkName || "";

/** Hub Transfer APK + latest.json are token-gated; launcher + sibling APKs are public. */
export const apkTokenRequiredForSku = (sku: CwspSku): boolean => sku === "transfer";

export type ApkReleaseManifest = {
    ok?: boolean;
    packageId?: string;
    versionCode?: number | string;
    versionName?: string;
    apk?: string;
    apkUrl?: string;
    sha256?: string;
    signatureSha256?: string;
    size?: number;
};

export const fetchApkReleaseManifest = async (
    sku: CwspSku,
    base: string,
    token = ""
): Promise<ApkReleaseManifest> => {
    const manifestUrl = apkManifestUrlForSku(sku, base);
    if (!manifestUrl) throw new Error(`No APK release manifest for ${sku}`);
    const headers: Record<string, string> = { Accept: "application/json" };
    if (token.trim()) headers["X-API-Key"] = token.trim();
    const controller = new AbortController();
    const timer = globalThis.setTimeout(() => controller.abort(), 8000);
    try {
        const res = await fetch(manifestUrl, {
            method: "GET",
            cache: "no-store",
            credentials: "omit",
            headers,
            signal: controller.signal
        });
        if (!res.ok) {
            throw new Error(
                res.status === 401 || res.status === 403
                    ? `Ecosystem token required or rejected (HTTP ${res.status}) for ${sku} APK manifest`
                    : `HTTP ${res.status} reading ${manifestUrl}`
            );
        }
        return (await res.json()) as ApkReleaseManifest;
    } finally {
        globalThis.clearTimeout(timer);
    }
};

export type CrxReleaseManifest = {
    ok?: boolean;
    version?: string;
    extensionId?: string;
    crx?: string;
    crxUrl?: string;
    zip?: string;
    zipUrl?: string;
    updateUrl?: string;
    sha256?: string;
    size?: number;
    zipSha256?: string;
    zipSize?: number;
    builtAt?: string;
};

export const crxDownloadUrl = (base: string): string => `${base}/releases/chrome/cwsp.crx`;
export const crxZipDownloadUrl = (base: string): string => `${base}/releases/chrome/cwsp-crx.zip`;
export const crxUpdateManifestUrl = (base: string): string => `${base}/releases/chrome/updates.xml`;
export const crxReleaseManifestUrl = (base: string): string => `${base}/releases/chrome/latest-crx.json`;

export const fetchCrxReleaseManifest = async (base: string): Promise<CrxReleaseManifest> => {
    const manifestUrl = crxReleaseManifestUrl(base);
    const controller = new AbortController();
    const timer = globalThis.setTimeout(() => controller.abort(), 8000);
    try {
        const res = await fetch(manifestUrl, {
            method: "GET",
            cache: "no-store",
            credentials: "omit",
            headers: { Accept: "application/json" },
            signal: controller.signal
        });
        if (!res.ok) throw new Error(`HTTP ${res.status} reading ${manifestUrl}`);
        return (await res.json()) as CrxReleaseManifest;
    } finally {
        globalThis.clearTimeout(timer);
    }
};

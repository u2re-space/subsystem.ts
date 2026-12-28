/*
 * Filename: ecosystem-skus.ts
 * FullPath: modules/projects/subsystem/src/other/config/ecosystem-skus.ts
 * FIND:sku
 * TAG:sku,settings-profile
 * Change date and time: 09.20.00_25.08.2026
 * Reason for changes: Explorer SKU has no local viewer; markdown/open hands off to document. Only u2re.space keeps /viewer /explorer /process in-process.
 */

/**
 * Fleet SKUs that may live in separate APKs (Android) or share a host (CRX).
 * INVARIANT: do not conflate Endpoint URL, direct URL, AirPad URL, and destination client id.
 * CRX keeps process (workcenter / snip / formulas) in-process — no extra extension.
 */
export type CwspSku = "launcher" | "transfer" | "explorer" | "document" | "process" | "calendar" | "crx";

export type EcosystemSkuRecord = {
    sku: CwspSku;
    /** Android applicationId. CRX has none. */
    androidPackage: string | null;
    scheme: string;
    /** Friendly deep-link scheme (`cwsp-doc://`); Android intent filter alias. */
    friendlyScheme: string;
    /** Browser PWA protocol_handlers scheme (`web+` + lowercase letters). */
    protocolScheme: string;
    phosphorIcon: string;
    defaultView: string;
    shell: "environment" | "minimal";
    /** Gateway APK manifest filename under /releases/android/. */
    apkManifest: string;
    apkName: string;
};

export const ECOSYSTEM_SKUS: Record<CwspSku, EcosystemSkuRecord> = {
    launcher: {
        sku: "launcher",
        androidPackage: "space.u2re.cw",
        scheme: "space.u2re.cw",
        friendlyScheme: "cwsp",
        protocolScheme: "web+cwsp",
        phosphorIcon: "cross",
        defaultView: "home",
        shell: "environment",
        apkManifest: "latest-launcher.json",
        apkName: "cwsp-launcher.apk"
    },
    transfer: {
        sku: "transfer",
        androidPackage: "space.u2re.cwsp",
        scheme: "space.u2re.cwsp",
        friendlyScheme: "cwsp-trans",
        protocolScheme: "web+cwsptrans",
        phosphorIcon: "drone",
        defaultView: "network",
        shell: "minimal",
        apkManifest: "latest.json",
        apkName: "cwsp.apk"
    },
    explorer: {
        sku: "explorer",
        androidPackage: "space.u2re.explorer",
        scheme: "space.u2re.explorer",
        friendlyScheme: "cwsp-exp",
        protocolScheme: "web+cwspexp",
        phosphorIcon: "folder",
        defaultView: "explorer",
        shell: "minimal",
        apkManifest: "latest-explorer.json",
        apkName: "cwsp-explorer.apk"
    },
    document: {
        sku: "document",
        androidPackage: "space.u2re.document",
        scheme: "space.u2re.document",
        friendlyScheme: "cwsp-doc",
        protocolScheme: "web+cwspdoc",
        phosphorIcon: "books",
        defaultView: "viewer",
        shell: "minimal",
        apkManifest: "latest-document.json",
        apkName: "cwsp-document.apk"
    },
    process: {
        sku: "process",
        androidPackage: "space.u2re.process",
        scheme: "space.u2re.process",
        friendlyScheme: "cwsp-proc",
        protocolScheme: "web+cwspproc",
        phosphorIcon: "magic-wand",
        defaultView: "workcenter",
        shell: "minimal",
        apkManifest: "latest-process.json",
        apkName: "cwsp-process.apk"
    },
    calendar: {
        sku: "calendar",
        androidPackage: "space.u2re.calendar",
        scheme: "space.u2re.calendar",
        friendlyScheme: "cwsp-cal",
        protocolScheme: "web+cwspcal",
        phosphorIcon: "calendar-dots",
        defaultView: "calendar",
        shell: "minimal",
        apkManifest: "latest-calendar.json",
        apkName: "cwsp-calendar.apk"
    },
    crx: {
        sku: "crx",
        androidPackage: null,
        scheme: "chrome-extension",
        friendlyScheme: "",
        protocolScheme: "",
        phosphorIcon: "cross",
        defaultView: "home",
        shell: "environment",
        apkManifest: "",
        apkName: ""
    }
};

const SKU_SET = new Set<string>(Object.keys(ECOSYSTEM_SKUS));

export type AppSchemeKind = "friendly" | "protocol";

const normalizeSchemeToken = (raw: unknown): string =>
    String(raw || "")
        .trim()
        .toLowerCase()
        .replace(/:$/, "")
        .replace(/:\/\/.*$/, "");

export const normalizeAppSchemeToken = normalizeSchemeToken;
const schemeKindForSku = (sku: CwspSku, kind: AppSchemeKind): string => {
    const rec = ECOSYSTEM_SKUS[sku];
    if (!rec) return "";
    return kind === "protocol" ? rec.protocolScheme : rec.friendlyScheme;
};

export const appLinkSchemeForSku = (sku: CwspSku): string => schemeKindForSku(sku, "friendly");
export const protocolSchemeForSku = (sku: CwspSku): string => schemeKindForSku(sku, "protocol");

export const skuForAppLinkScheme = (scheme: string): CwspSku | "" => {
    const token = normalizeSchemeToken(scheme);
    if (!token) return "";
    for (const sku of Object.keys(ECOSYSTEM_SKUS) as CwspSku[]) {
        const rec = ECOSYSTEM_SKUS[sku];
        if (token === normalizeSchemeToken(rec.friendlyScheme) || token === normalizeSchemeToken(rec.scheme)) {
            return sku;
        }
    }
    return "";
};

export const skuForProtocolScheme = (scheme: string): CwspSku | "" => {
    const token = normalizeSchemeToken(scheme);
    if (!token) return "";
    for (const sku of Object.keys(ECOSYSTEM_SKUS) as CwspSku[]) {
        const rec = ECOSYSTEM_SKUS[sku];
        if (token === normalizeSchemeToken(rec.protocolScheme)) return sku;
    }
    return "";
};

export const skuForAnyAppScheme = (scheme: string): CwspSku | "" =>
    skuForProtocolScheme(scheme) || skuForAppLinkScheme(scheme);

/** Build a `cwsp-*://open?...` / `web+cwsp*://open?...` deep link for a SKU. */
export const buildSkuSchemeUrl = (
    sku: CwspSku,
    params: Record<string, unknown> = {},
    kind: AppSchemeKind = "friendly"
): string => {
    const scheme = schemeKindForSku(sku, kind);
    if (!scheme) return "";
    const sp = new URLSearchParams();
    for (const [key, raw] of Object.entries(params)) {
        if (raw === undefined || raw === null) continue;
        const value = String(raw);
        if (!value.trim()) continue;
        if (key === "content" && value.length > 1800) continue;
        sp.set(key, value);
    }
    const query = sp.toString();
    return `${scheme}://open${query ? `?${query}` : ""}`;
};

/** Deep link for a view token (e.g. viewer → cwsp-doc://). Null when not a sibling SKU view. */
export const buildSchemeUrlForView = (
    view: string,
    params: Record<string, unknown> = {},
    kind: AppSchemeKind = "friendly"
): string | null => {
    const sku = siblingSkuForView(view);
    if (!sku) return null;
    return buildSkuSchemeUrl(sku, params, kind) || null;
};

/** Views that leave the launcher APK and open a sibling SKU. */
export const VIEW_TO_SIBLING_SKU: Record<string, Exclude<CwspSku, "launcher" | "crx">> = {
    explorer: "explorer",
    viewer: "document",
    editor: "document",
    markdown: "document",
    print: "document",
    workcenter: "process",
    network: "transfer",
    calendar: "calendar"
};

export const isCwspSku = (value: unknown): value is CwspSku =>
    typeof value === "string" && SKU_SET.has(value);

export const readCwspSku = (): CwspSku | "" => {
    try {
        const raw = String(document.documentElement?.dataset?.cwspSku || "").trim().toLowerCase();
        return isCwspSku(raw) ? raw : "";
    } catch {
        return "";
    }
};

/** Stamp `data-cwsp-sku` so Settings / openView / APK update resolve the same host. */
export const applyCwspSku = (sku: CwspSku): void => {
    try {
        document.documentElement.dataset.cwspSku = sku;
        const rec = ECOSYSTEM_SKUS[sku];
        if (rec.defaultView && !document.documentElement.dataset.cwspDefaultView) {
            document.documentElement.dataset.cwspDefaultView = rec.defaultView;
        }
        if (sku && sku !== "crx") consumeCwspProtocolLaunch(sku);
    } catch {
        /* non-DOM tests */
    }
};

export const siblingSkuForView = (view: string): Exclude<CwspSku, "launcher" | "crx"> | null => {
    const key = String(view || "").trim().toLowerCase();
    return VIEW_TO_SIBLING_SKU[key] || null;
};

export const HUB_PUBLIC_HOSTS = ["u2re.space", "www.u2re.space"] as const;

/** Production single-origin PWA host: `https://u2eo.ru/apps/{shell,document,explorer,process,calendar,transfer}/`. */
export const PRODUCTION_APP_ORIGIN = "https://u2eo.ru";
export const PRODUCTION_APP_HOSTS = ["u2eo.ru", "www.u2eo.ru"] as const;
export const PRODUCTION_APPS_BASE = "/apps";

/** Mount path per SKU on the production host; shell is served at `/apps/`, not `/apps/shell/`. */
export const PRODUCTION_APP_MOUNTS: Partial<Record<CwspSku, string>> = {
    launcher: "/apps/",
    document: "/apps/document/",
    explorer: "/apps/explorer/",
    process: "/apps/process/",
    calendar: "/apps/calendar/",
    transfer: "/apps/transfer/"
};

export const SKU_PUBLIC_HOSTS: Record<Exclude<CwspSku, "launcher" | "crx">, readonly string[]> = {
    document: ["md.u2re.space", "www.md.u2re.space"],
    explorer: ["explorer.u2re.space", "www.explorer.u2re.space"],
    process: ["process.u2re.space", "www.process.u2re.space"],
    calendar: ["calendar.u2re.space", "www.calendar.u2re.space"],
    transfer: ["cwsp.u2re.space", "www.cwsp.u2re.space", "transfer.u2re.space"]
};

/** Hub/LAN Fastify prefixes — never nest (`/viewer/explorer`). */
export const SKU_HUB_PATHS: Record<Exclude<CwspSku, "launcher" | "crx">, readonly string[]> = {
    document: ["markdown", "document", "viewer"],
    explorer: ["explorer", "files", "fm"],
    process: ["workcenter", "process", "ai"],
    calendar: ["calendar", "organizer"],
    transfer: ["cwsp", "transfer"]
};

/** Specialized chrome. Empty list = hub/CRX keeps every view. */
export const SKU_LOCAL_NAV_VIEWS: Record<CwspSku, readonly string[]> = {
    launcher: [],
    crx: [],
    document: ["viewer", "editor", "print", "settings", "history"],
    explorer: ["explorer", "settings", "history"],
    process: ["workcenter", "settings", "history"],
    calendar: ["calendar", "settings", "history"],
    transfer: ["network", "settings", "history"]
};

const currentHostname = (): string => {
    try {
        return String(globalThis.location?.hostname || "").toLowerCase();
    } catch {
        return "";
    }
};

const firstPathSegment = (): string => {
    try {
        const path = String(globalThis.location?.pathname || "/").split("?")[0] || "/";
        return path.split("/").filter(Boolean)[0]?.toLowerCase() || "";
    } catch {
        return "";
    }
};

const isLanOrLoopbackHost = (host: string): boolean =>
    host === "localhost" ||
    host === "127.0.0.1" ||
    host === "::1" ||
    /^\d{1,3}(\.\d{1,3}){3}$/.test(host);

export const isHubPublicHost = (hostname?: string): boolean => {
    const host = String(hostname || currentHostname()).toLowerCase();
    return (HUB_PUBLIC_HOSTS as readonly string[]).includes(host);
};

export const isProductionAppHost = (hostname?: string): boolean => {
    const host = String(hostname || currentHostname()).toLowerCase();
    return (PRODUCTION_APP_HOSTS as readonly string[]).includes(host);
};

/** Path-based SKU on `u2eo.ru/apps/...` (`/apps/` = shell; named apps are siblings). */
const productionSkuFromPath = (): CwspSku | "" => {
    try {
        const path = String(globalThis.location?.pathname || "/").split("?")[0] || "/";
        const segments = path.split("/").filter(Boolean).map((part) => part.toLowerCase());
        if (segments[0] !== "apps") return "";
        const app = segments[1] || "";
        if (!app || app === "shell" || app === "launcher") return "launcher";
        return isCwspSku(app) && app !== "crx" ? app : "launcher";
    } catch {
        return "";
    }
};

export const productionAppMountForSku = (sku: CwspSku): string | null =>
    PRODUCTION_APP_MOUNTS[sku] || null;

/** Web `u2re.space` / LAN hub or production `/apps/` shell — not Capacitor and not a dedicated SKU host. */
export const isWebHubSurface = (): boolean => {
    if (isCwspNativeHost()) return false;
    // INVARIANT: the Neutralino / WebNative desktop shell is served from loopback
    // (`http://127.0.0.1:<port>`), which `isLanOrLoopbackHost` would otherwise read
    // as the public web hub. That made `resolveSettingsAreaNavMode()` return "hub",
    // `resolveSettingsContributionContext()` resolve surface "environment", and
    // `pruneBuiltInSettingsTabs` delete the CWSP / Server / Extension / AI / MCP /
    // Instructions settings tabs — the desktop app lost its settings while Capacitor
    // (which escapes via `isNativeApkHost()`) kept them.
    // Both shells stamp these markers before the settings view mounts; the public
    // `cwsp-control` hub sets them to `false` unless it really runs inside Neutralino.
    try {
        const g = globalThis as {
            __CWS_NEUTRALINO_BOOT__?: boolean;
            __CWS_WEBNATIVE_BOOT__?: boolean;
        };
        if (g.__CWS_NEUTRALINO_BOOT__ === true || g.__CWS_WEBNATIVE_BOOT__ === true) {
            return false;
        }
    } catch {
        /* no globalThis */
    }
    const host = currentHostname();
    if (isProductionAppHost(host)) return productionSkuFromPath() === "launcher";
    return isHubPublicHost(host) || isLanOrLoopbackHost(host);
};

export const skuForHubPathSegment = (segment: string): Exclude<CwspSku, "launcher" | "crx"> | "" => {
    const seg = String(segment || "").trim().toLowerCase();
    if (!seg) return "";
    for (const sku of Object.keys(SKU_HUB_PATHS) as Array<Exclude<CwspSku, "launcher" | "crx">>) {
        if (SKU_HUB_PATHS[sku].includes(seg)) return sku;
    }
    return "";
};

/** Host + hub/LAN path mount → SKU. `u2re.space/` stays launcher (full chrome). */
export const inferCwspSkuFromLocation = (): CwspSku | "" => {
    const stamped = readCwspSku();
    if (stamped) return stamped;
    const host = currentHostname();
    if (isProductionAppHost(host)) {
        const productionSku = productionSkuFromPath();
        if (productionSku) return productionSku;
    }
    for (const sku of Object.keys(SKU_PUBLIC_HOSTS) as Array<Exclude<CwspSku, "launcher" | "crx">>) {
        if (SKU_PUBLIC_HOSTS[sku].includes(host)) return sku;
    }
    const fromPath = skuForHubPathSegment(firstPathSegment());
    if (fromPath) return fromPath;
    // INVARIANT: the Neutralino / WebNative desktop shell is served from loopback,
    // but it is NOT the launcher SKU. Returning "launcher" here made
    // `skuFromCtx()` report "launcher", `resolveSettingsShellProfile()` return
    // "environment", and `pruneBuiltInSettingsTabs` delete the CWSP / Server /
    // Extension / AI / MCP / Instructions tabs — the desktop app lost its settings
    // while the Capacitor transfer APK (sku "transfer" -> profile "cwsp-mobile")
    // kept the CWSP tab. With "" the profile resolves to "full" and nothing is pruned.
    try {
        const g = globalThis as {
            __CWS_NEUTRALINO_BOOT__?: boolean;
            __CWS_WEBNATIVE_BOOT__?: boolean;
        };
        if (g.__CWS_NEUTRALINO_BOOT__ === true || g.__CWS_WEBNATIVE_BOOT__ === true) {
            return "";
        }
    } catch {
        /* no globalThis */
    }
    if (isHubPublicHost(host) || isLanOrLoopbackHost(host)) return "launcher";
    return "";
};

export const ensureCwspSkuFromLocation = (): CwspSku | "" => {
    const sku = inferCwspSkuFromLocation();
    if (sku) applyCwspSku(sku);
    return sku;
};

const normalizeNavViewId = (view: string): string => {
    const key = String(view || "").trim().toLowerCase();
    if (key === "markdown" || key === "document" || key === "md") return "viewer";
    if (key === "process") return "workcenter";
    if (key === "organizer") return "calendar";
    if (key === "files" || key === "fm") return "explorer";
    if (key === "transfer") return "network";
    return key;
};

/** False on a specialized host/mount for views that belong to another SKU. */
export const isViewLocalToSurface = (view: string, sku = inferCwspSkuFromLocation()): boolean => {
    const id = normalizeNavViewId(view);
    if (!id) return false;
    if (!sku || sku === "launcher" || sku === "crx") return true;
    const local = SKU_LOCAL_NAV_VIEWS[sku];
    if (!local.length) return true;
    return local.includes(id);
};

const APP_LINK_VIEW_ALIASES: Record<string, string> = {
    markdown: "viewer",
    document: "viewer",
    md: "viewer",
    files: "explorer",
    fm: "explorer",
    process: "workcenter",
    ai: "workcenter",
    organizer: "calendar",
    transfer: "network",
    cwsp: "network"
};

const normalizeAppLinkViewToken = (raw: unknown): string => {
    const key = String(raw ?? "").trim().toLowerCase();
    if (!key) return "";
    return APP_LINK_VIEW_ALIASES[key] || normalizeNavViewId(key);
};

const isKnownAppLinkViewForSku = (sku: CwspSku, view: string): boolean => {
    const id = normalizeAppLinkViewToken(view);
    if (!id) return false;
    if (sku === "launcher" || sku === "crx") return true;
    const local = SKU_LOCAL_NAV_VIEWS[sku] || [];
    return !local.length ? true : local.includes(id);
};

const readAppLinkParams = (url: URL): Record<string, string> => {
    const out: Record<string, string> = {};
    url.searchParams.forEach((value, key) => {
        const text = String(value ?? "").trim();
        if (!text) return;
        const lower = String(key || "").toLowerCase();
        if (
            lower === "shell" ||
            lower === "frameless" ||
            lower === "native" ||
            lower === "protocol" ||
            lower === "open"
        ) {
            return;
        }
        out[key] = text;
    });
    return out;
};

const splitAppLinkPath = (pathname: string): string[] => {
    const parts = String(pathname || "/").split("/").filter(Boolean);
    return parts.map((part) => {
        try {
            return decodeURIComponent(part);
        } catch {
            return part;
        }
    });
};

export type CwspAppLinkRoute = {
    sku: CwspSku;
    view: string;
    params: Record<string, string>;
    url: string;
};

/**
 * Parse a CWSP app link (https PWA URL or friendly/protocol scheme) into a local SKU view.
 * Used by Capacitor native shells so Android App Links and custom schemes route to the same views.
 */
export const parseCwspAppLink = (raw: string): CwspAppLinkRoute | null => {
    const value = String(raw || "").trim();
    if (!value) return null;
    let url: URL;
    try {
        url = new URL(value);
    } catch {
        return null;
    }
    const params = readAppLinkParams(url);
    const schemeSku = skuForAnyAppScheme(normalizeSchemeToken(url.protocol));
    if (schemeSku) {
        const requested = normalizeAppLinkViewToken(params.view || params.dest || "");
        const view =
            requested && isKnownAppLinkViewForSku(schemeSku, requested)
                ? requested
                : normalizeNavViewId(ECOSYSTEM_SKUS[schemeSku]?.defaultView || "home");
        return { sku: schemeSku, view, params, url: url.toString() };
    }
    if (url.protocol !== "http:" && url.protocol !== "https:") return null;

    const exactHost = url.hostname.toLowerCase();
    const segs = splitAppLinkPath(url.pathname);
    let sku: CwspSku | "" = "";
    let viewSeg = "";

    if ((PRODUCTION_APP_HOSTS as readonly string[]).includes(exactHost)) {
        if (String(segs[0] || "").toLowerCase() !== "apps") return null;
        const mount = String(segs[1] || "").toLowerCase();
        if (!mount) {
            sku = "launcher";
            viewSeg = "";
        } else if (mount === "shell" || mount === "launcher") {
            sku = "launcher";
            viewSeg = String(segs[2] || "");
        } else if (isCwspSku(mount) && mount !== "crx") {
            sku = mount as CwspSku;
            viewSeg = String(segs[2] || "");
        } else {
            const mountView = normalizeAppLinkViewToken(mount);
            const sibling = siblingSkuForView(mountView);
            if (sibling) {
                sku = sibling;
                viewSeg = mount;
            } else {
                sku = "launcher";
                viewSeg = String(segs[1] || "");
            }
        }
    } else {
        const dedicated = Object.entries(SKU_PUBLIC_HOSTS).find(([, hosts]) =>
            (hosts as readonly string[]).includes(exactHost)
        );
        if (dedicated) {
            sku = dedicated[0] as CwspSku;
            viewSeg = String(segs[0] || "");
        } else if ((HUB_PUBLIC_HOSTS as readonly string[]).includes(exactHost)) {
            const first = String(segs[0] || "").toLowerCase();
            if (!first) {
                sku = "launcher";
                viewSeg = "";
            } else {
                const firstSku = skuForHubPathSegment(first);
                if (firstSku) {
                    sku = firstSku;
                    viewSeg = normalizeAppLinkViewToken(first) || ECOSYSTEM_SKUS[firstSku]?.defaultView || "";
                } else {
                    sku = "launcher";
                    viewSeg = String(segs[0] || "");
                }
            }
        } else {
            return null;
        }
    }

    let view = "";
    if (viewSeg) {
        const candidate = normalizeAppLinkViewToken(viewSeg);
        if (candidate && (sku === "launcher" || isKnownAppLinkViewForSku(sku, candidate))) {
            view = candidate;
        }
    }
    if (!view) {
        const queryView = normalizeAppLinkViewToken(params.view);
        const calendarMode =
            sku === "calendar" &&
            ["day", "week", "month", "agenda"].includes(String(params.view || "").toLowerCase());
        if (queryView && !calendarMode && isKnownAppLinkViewForSku(sku, queryView)) {
            view = queryView;
        }
    }
    if (!view) view = normalizeNavViewId(ECOSYSTEM_SKUS[sku]?.defaultView || "home");
    return { sku, view, params, url: url.toString() };
};

/** Canonical hub/LAN path the user types (`/viewer` not `/markdown`). */
export const SKU_PUBLIC_HUB_PATH: Record<Exclude<CwspSku, "launcher" | "crx">, string> = {
    document: "/viewer",
    explorer: "/explorer",
    process: "/process",
    calendar: "/calendar",
    transfer: "/cwsp"
};

/** PWA shell setting: open sibling apps in a frameless iframe instead of in-process views. */
export const PWA_IFRAME_EMBED_KEY = "cwsp:pwa-iframe-embed";

export const isPwaIframeEmbedEnabled = (): boolean => {
    try {
        const raw = String(globalThis.localStorage?.getItem?.(PWA_IFRAME_EMBED_KEY) || "")
            .trim()
            .toLowerCase();
        return raw === "1" || raw === "true" || raw === "yes";
    } catch {
        return false;
    }
};

export const setPwaIframeEmbedEnabled = (enabled: boolean): void => {
    try {
        globalThis.localStorage?.setItem?.(PWA_IFRAME_EMBED_KEY, enabled ? "1" : "0");
    } catch {
        /* private mode */
    }
};

/** PWA shell setting: detach sibling windows via their app-link protocol when available. */
export const PWA_DETACH_APP_LINK_KEY = "cwsp:pwa-detach-app-link";

export const isPwaDetachAppLinkEnabled = (): boolean => {
    try {
        const raw = String(globalThis.localStorage?.getItem?.(PWA_DETACH_APP_LINK_KEY) || "")
            .trim()
            .toLowerCase();
        return raw === "1" || raw === "true" || raw === "yes";
    } catch {
        return false;
    }
};

export const setPwaDetachAppLinkEnabled = (enabled: boolean): void => {
    try {
        globalThis.localStorage?.setItem?.(PWA_DETACH_APP_LINK_KEY, enabled ? "1" : "0");
    } catch {
        /* private mode */
    }
};

export const isAndroidBrowserSurface = (): boolean => {
    try {
        return /android/i.test(String(globalThis.navigator?.userAgent || ""));
    } catch {
        return false;
    }
};

/**
 * Trigger an external/custom scheme from a real user gesture via a real anchor element.
 * WHY: window.open(customScheme) is blocked/treated as a tab in Chromium; DOM anchor click
 * reaches OS protocol handlers. Fallback is cancelled on blur/visibilitychange when the
 * handler actually launches (e.g. Android APK comes to foreground).
 */
export const clickCustomSchemeLink = (
    schemeUrl: string,
    opts?: { fallbackHref?: string; fallbackDelayMs?: number }
): boolean => {
    const url = String(schemeUrl || "").trim();
    if (!url) return false;
    try {
        if (typeof document === "undefined") return false;
        const fallbackHref = String(opts?.fallbackHref || "").trim();
        const fallbackDelayMs = Math.max(0, Number(opts?.fallbackDelayMs || 0) || 0);
        const a = document.createElement("a");
        a.href = url;
        a.rel = "noopener";
        a.style.display = "none";
        document.body.append(a);
        let timer = 0;
        let done = false;
        const cleanup = (): void => {
            if (done) return;
            done = true;
            if (timer) clearTimeout(timer);
            try {
                a.remove();
            } catch {
                /* ignore */
            }
            document.removeEventListener("visibilitychange", onHide);
            window.removeEventListener("blur", onHide);
        };
        const onHide = (): void => {
            if (document.hidden || document.visibilityState === "hidden") cleanup();
        };
        document.addEventListener("visibilitychange", onHide);
        window.addEventListener("blur", onHide);
        if (fallbackHref && fallbackDelayMs > 0) {
            timer = window.setTimeout(() => {
                if (done) return;
                cleanup();
                if (!document.hidden) {
                    try {
                        window.location.assign(fallbackHref);
                    } catch {
                        /* ignore */
                    }
                }
            }, fallbackDelayMs);
        }
        a.click();
        if (!fallbackHref || fallbackDelayMs <= 0) a.remove();
        return true;
    } catch {
        return false;
    }
};

/** True when the current document requests the chromeless iframe host shell. */
export const isFramelessShellRequest = (): boolean => {
    try {
        const sp = new URLSearchParams(globalThis.location?.search || "");
        const shell = String(sp.get("shell") || "").trim().toLowerCase();
        const flag = String(sp.get("frameless") || "").trim().toLowerCase();
        const requested =
            shell === "frameless" ||
            shell === "shell-less" ||
            shell === "shellless" ||
            flag === "1" ||
            flag === "true";
        if (requested) {
            try {
                const root = (globalThis as { document?: Document }).document?.documentElement;
                if (root) root.dataset.cwspFrameless = "1";
            } catch {
                /* non-DOM */
            }
        }
        return requested;
    } catch {
        return false;
    }
};

/** True inside a frameless iframe embedded by the PWA shell. */
export const isFramelessEmbedContext = (): boolean => {
    try {
        const w = globalThis as { window?: Window };
        if (!w.window || w.window.self === w.window.top) return false;
        const root = (globalThis as { document?: Document }).document?.documentElement;
        if (root?.dataset?.cwspFrameless === "1") return true;
        return isFramelessShellRequest();
    } catch {
        return false;
    }
};

const withFramelessEmbedQuery = (href: string): string => {
    if (!href || !isFramelessEmbedContext()) return href;
    try {
        const base = globalThis.location?.href || "https://localhost/";
        const url = new URL(href, base);
        url.searchParams.set("shell", "frameless");
        return /^[a-z][a-z0-9+.-]*:/i.test(href)
            ? url.href
            : `${url.pathname}${url.search}${url.hash}`;
    } catch {
        return href;
    }
};

/** Path or absolute URL for a sibling SKU. Hub keeps `/viewer` `/explorer` `/process`. */
export const publicHrefForSku = (sku: Exclude<CwspSku, "launcher" | "crx">): string => {
    // WHY: SW update can briefly mix chunk versions; an invalid/missing SKU must never
    // crash Settings (`resolveSettingsAreaNavMode` → `isWebHubSurface` path).
    const hosts = SKU_PUBLIC_HOSTS[sku];
    if (!hosts) return "";
    const host = currentHostname();
    const productionMount = productionAppMountForSku(sku);
    const path = SKU_PUBLIC_HUB_PATH[sku] || "/";
    let href = "";
    if (isProductionAppHost(host) && productionMount) href = productionMount;
    else if (hosts.includes(host)) href = "/";
    else if (isHubPublicHost(host) || isLanOrLoopbackHost(host)) href = path;
    else if (productionMount) href = `${PRODUCTION_APP_ORIGIN}${productionMount}`;
    else href = `https://${hosts[0]}/`;
    return withFramelessEmbedQuery(href);
};

export const publicHrefForView = (view: string): string | null => {
    const sku = siblingSkuForView(normalizeNavViewId(view));
    return sku ? publicHrefForSku(sku) : null;
};

const currentOrigin = (): string => {
    try {
        return String(globalThis.location?.origin || "").replace(/\/+$/, "");
    } catch {
        return "";
    }
};

/** Web app URL for a CWSP PWA (null for CRX only). */
export const pwaAppUrlForSku = (sku: CwspSku): string | null => {
    if (sku === "crx") return null;
    const host = currentHostname();
    const origin = currentOrigin();
    const productionMount = productionAppMountForSku(sku);
    if (origin && isProductionAppHost(host)) {
        return productionMount ? `${origin}${productionMount}` : null;
    }
    const onHubOrLan = isHubPublicHost(host) || isLanOrLoopbackHost(host);
    if (sku === "launcher") {
        if (origin && onHubOrLan) return `${origin}/`;
        return `${PRODUCTION_APP_ORIGIN}/apps/`;
    }
    const hosts = SKU_PUBLIC_HOSTS[sku];
    if (!hosts) return null;
    if (origin && hosts.includes(host)) return `${origin}/`;
    if (origin && onHubOrLan) return `${origin}${SKU_PUBLIC_HUB_PATH[sku]}/`;
    if (productionMount) return `${PRODUCTION_APP_ORIGIN}${productionMount}`;
    return `https://${hosts[0]}/`;
};

/** Manifest URL for navigator.install() and related-app discovery. */
export const pwaManifestUrlForSku = (sku: CwspSku): string | null => {
    const appUrl = pwaAppUrlForSku(sku);
    if (!appUrl) return null;
    try {
        return new URL("pwa/manifest.json", appUrl).href;
    } catch {
        return null;
    }
};

export const isCwspNativeHost = (): boolean => {
    try {
        const g = globalThis as {
            Capacitor?: { isNativePlatform?: () => boolean; getPlatform?: () => string };
            __CWS_NATIVE__?: boolean;
        };
        const platform = g.Capacitor?.getPlatform?.();
        return Boolean(
            g.Capacitor?.isNativePlatform?.() ||
                platform === "android" ||
                platform === "ios" ||
                g.__CWS_NATIVE__ === true
        );
    } catch {
        return false;
    }
};

/**
 * Leave this PWA for a sibling SKU.
 * INVARIANT: web `u2re.space` (launcher) keeps `/viewer` `/explorer` `/process` in-process.
 * Native launcher still opens sibling APKs.
 */
export const shouldHandoffViewToSibling = (view: string): boolean => {
    const id = normalizeNavViewId(view);
    const sibling = siblingSkuForView(id);
    if (!sibling) return false;
    const sku = inferCwspSkuFromLocation();
    if (sku === "crx") return false;
    if ((!sku || sku === "launcher") && !isCwspNativeHost()) return false;
    if (sku === sibling) return false;
    if (sku && sku !== "launcher" && sku !== "crx" && isViewLocalToSurface(id, sku)) return false;
    return true;
};

export const CWSP_SKU_HANDOFF_KEY = "cwsp-sku-handoff";

export type CwspSkuHandoff = {
    dest?: string;
    content?: string;
    filename?: string;
    src?: string;
    ts?: number;
};

export const stashSkuHandoff = (payload: Omit<CwspSkuHandoff, "ts">): void => {
    const json = JSON.stringify({ ...payload, ts: Date.now() });
    try {
        globalThis.sessionStorage?.setItem?.(CWSP_SKU_HANDOFF_KEY, json);
    } catch {
        /* quota / non-DOM */
    }
    /* WHY: sessionStorage is per-tab — a detached viewer window must read localStorage. */
    try {
        globalThis.localStorage?.setItem?.(CWSP_SKU_HANDOFF_KEY, json);
    } catch {
        /* quota / non-DOM */
    }
};

export const takeSkuHandoff = (...accept: string[]): CwspSkuHandoff | null => {
    try {
        const raw =
            globalThis.sessionStorage?.getItem?.(CWSP_SKU_HANDOFF_KEY) ||
            globalThis.localStorage?.getItem?.(CWSP_SKU_HANDOFF_KEY);
        if (!raw) return null;
        const parsed = JSON.parse(raw) as CwspSkuHandoff;
        const dest = normalizeNavViewId(String(parsed.dest || ""));
        if (accept.length && dest) {
            const ok = accept.some((entry) => normalizeNavViewId(entry) === dest);
            if (!ok) return null;
        }
        globalThis.sessionStorage?.removeItem?.(CWSP_SKU_HANDOFF_KEY);
        globalThis.localStorage?.removeItem?.(CWSP_SKU_HANDOFF_KEY);
        return parsed;
    } catch {
        return null;
    }
};

export type CwspProtocolLaunch = {
    sku: CwspSku;
    dest: string;
    params: Record<string, string>;
};

const parseProtocolLaunchRaw = (raw: string): CwspProtocolLaunch | null => {
    let value = String(raw || "").trim();
    if (!value) return null;
    if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(value)) {
        try {
            value = decodeURIComponent(value);
        } catch {
            /* keep raw */
        }
    }
    try {
        const url = new URL(value);
        const sku = skuForAnyAppScheme(url.protocol);
        if (!sku) return null;
        const params: Record<string, string> = {};
        url.searchParams.forEach((v, k) => {
            if (v != null && String(v).trim()) params[k] = String(v);
        });
        const dest = normalizeNavViewId(
            String(params.view || params.dest || ECOSYSTEM_SKUS[sku]?.defaultView || "")
        );
        let src = String(params.src || params.path || params.url || params.source || "").trim();
        let filename = String(params.filename || params.name || params.title || "").trim();
        let content = String(params.content || "");
        const detachKey = String(params.detachKey || "").trim();
        if (detachKey) {
            try {
                const payloadRaw =
                    globalThis.localStorage?.getItem?.(detachKey) ||
                    globalThis.sessionStorage?.getItem?.(detachKey) ||
                    "";
                if (payloadRaw) {
                    const payload = JSON.parse(payloadRaw) as {
                        content?: string;
                        filename?: string;
                        source?: string;
                    };
                    if (!content && payload?.content) content = String(payload.content);
                    if (!filename && payload?.filename) filename = String(payload.filename);
                    if (!src && payload?.source) src = String(payload.source);
                }
                globalThis.localStorage?.removeItem?.(detachKey);
                globalThis.sessionStorage?.removeItem?.(detachKey);
            } catch {
                /* ignore storage quota / invalid payload */
            }
        }
        if (dest || src || filename || content) {
            stashSkuHandoff({ dest: dest || undefined, src: src || undefined, filename: filename || undefined, content: content || undefined });
        }
        return { sku, dest, params };
    } catch {
        return null;
    }
};

/**
 * Consume `?protocol=<web+cwsp*://…>` or `?open=<cwsp*://…>` query written by PWA
 * protocol_handlers, stash the payload for the SKU view, and clean the URL.
 */
export const consumeCwspProtocolLaunch = (acceptSku?: CwspSku): CwspProtocolLaunch | null => {
    try {
        if (typeof globalThis.location === "undefined") return null;
        const sp = new URLSearchParams(globalThis.location.search || "");
        const raw = sp.get("protocol") || sp.get("open") || "";
        if (!raw) return null;
        sp.delete("protocol");
        sp.delete("open");
        const search = sp.toString();
        const next = `${globalThis.location.pathname || "/"}${search ? `?${search}` : ""}${globalThis.location.hash || ""}`;
        try {
            globalThis.history?.replaceState?.(globalThis.history.state ?? null, "", next);
        } catch {
            /* ignore */
        }
        const parsed = parseProtocolLaunchRaw(raw);
        if (!parsed) return null;
        if (acceptSku && acceptSku !== "crx" && parsed.sku !== acceptSku) {
            /* Wrong app was registered for the scheme: hand off to the matching sibling. */
            if (parsed.sku !== "launcher") {
                const href = publicHrefForSku(parsed.sku as Exclude<CwspSku, "launcher" | "crx">);
                if (href) {
                    try {
                        globalThis.location.replace(href);
                    } catch {
                        /* ignore */
                    }
                }
            }
            return null;
        }
        return parsed;
    } catch {
        return null;
    }
};

try {
    ensureCwspSkuFromLocation();
} catch {
    /* non-DOM */
}

export const androidPackageForSku = (sku: CwspSku): string | null =>
    ECOSYSTEM_SKUS[sku]?.androidPackage ?? null;

export const apkManifestForSku = (sku: CwspSku): string =>
    ECOSYSTEM_SKUS[sku]?.apkManifest || "";

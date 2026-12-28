/*
 * Filename: pwa-install.ts
 * FullPath: modules/projects/subsystem/src/routing/pwa/pwa-install.ts
 * FIND:pwa-install
 * TAG:pwa,install,beforeinstallprompt,related_applications
 *
 * WHY: Settings needs explicit PWA install/update controls for the current app and sibling
 * CWSP PWAs. Browser install consent stays browser-owned; we only trigger the real API.
 *
 * INVARIANT: navigator.install() / beforeinstallprompt.prompt() must be invoked synchronously
 * from the click handler — awaiting a dynamic import first loses transient user activation.
 * INVARIANT: use aria-disabled, never disabled, for in-flight buttons so focus is not dropped.
 */

import { pwaAppUrlForSku, type CwspSku } from "../../other/config/ecosystem-skus";

export type PwaInstallOutcome = "installed" | "accepted" | "aborted" | "unavailable" | "error";

export type PwaInstallResult = {
    ok: boolean;
    outcome: PwaInstallOutcome;
    error?: string;
};

type BeforeInstallPromptEvent = Event & {
    prompt: () => Promise<void>;
    userChoice: Promise<{ outcome: "accepted" | "dismissed"; platform?: string }>;
};

type NavigatorWithInstall = Navigator & {
    install?: (options?: { manifest?: string; manifestId?: string }) => Promise<Record<string, never>>;
};

type InstalledRelatedAppRow = {
    platform?: string;
    id?: string;
    url?: string;
    version?: string;
};

let deferredPrompt: BeforeInstallPromptEvent | null = null;
let installListenersBound = false;

const getNavigator = (): (Navigator & NavigatorWithInstall) | null => {
    try {
        return typeof navigator !== "undefined" ? (navigator as Navigator & NavigatorWithInstall) : null;
    } catch {
        return null;
    }
};

export const isWebInstallSupported = (): boolean => {
    const nav = getNavigator();
    return typeof nav?.install === "function";
};

export const supportsManifestInstall = isWebInstallSupported;

/** Capture beforeinstallprompt early in boot (idempotent across repeated initPWA calls). */
export function setupInstallPrompt(): void {
    if (installListenersBound) return;
    const target = globalThis as unknown as {
        addEventListener?: (type: string, listener: EventListener) => void;
        dispatchEvent?: (event: Event) => boolean;
    };
    if (typeof target?.addEventListener !== "function") return;
    installListenersBound = true;

    target.addEventListener("beforeinstallprompt", ((event: Event) => {
        event.preventDefault?.();
        deferredPrompt = event as BeforeInstallPromptEvent;
        console.log("[PWA] Install prompt available");
        try {
            target.dispatchEvent?.(new CustomEvent("pwa-install-available"));
        } catch {
            /* non-DOM */
        }
    }) as EventListener);

    target.addEventListener("appinstalled", (() => {
        deferredPrompt = null;
        console.log("[PWA] App installed");
        try {
            target.dispatchEvent?.(new CustomEvent("pwa-installed"));
        } catch {
            /* non-DOM */
        }
    }) as EventListener);
}

export function isInstallPromptAvailable(): boolean {
    return isWebInstallSupported() || deferredPrompt !== null;
}

const classifyInstallError = (error: unknown): PwaInstallResult => {
    const name = String((error as { name?: string } | null)?.name || "");
    const message = String((error as { message?: string } | null)?.message || error || "");
    if (name === "AbortError") return { ok: false, outcome: "aborted", error: message || "Installation was cancelled." };
    if (name === "NotAllowedError") {
        return { ok: false, outcome: "error", error: "Install needs a direct click in this browser tab." };
    }
    return { ok: false, outcome: "error", error: message || "Installation could not start." };
};

const currentManifestHref = (): string => {
    try {
        const link = document.querySelector<HTMLLinkElement>('link[rel="manifest"]');
        return String(link?.href || "").trim();
    } catch {
        return "";
    }
};

const isSameManifest = (a: string, b: string): boolean => {
    if (!a || !b) return false;
    try {
        const left = new URL(a, globalThis.location?.href || undefined);
        const right = new URL(b, globalThis.location?.href || undefined);
        return left.origin === right.origin && left.pathname.replace(/\/+$/, "") === right.pathname.replace(/\/+$/, "");
    } catch {
        return a === b;
    }
};

/**
 * Install the current document as a PWA. Call directly from a click handler.
 * Uses navigator.install() where available, else the deferred beforeinstallprompt event.
 */
export function installCurrentPwa(): Promise<PwaInstallResult> {
    const nav = getNavigator();
    if (typeof nav?.install === "function") {
        try {
            // INVARIANT: synchronous call before any await preserves transient user activation.
            const pending = nav.install();
            return Promise.resolve(pending).then(
                () => ({ ok: true, outcome: "installed" as const }),
                (error) => classifyInstallError(error)
            );
        } catch (error) {
            return Promise.resolve(classifyInstallError(error));
        }
    }
    const promptEvent = deferredPrompt;
    if (!promptEvent) {
        return Promise.resolve({
            ok: false,
            outcome: "unavailable",
            error: "Install prompt is not available in this browser yet."
        });
    }
    // WHY: the event is single-use — save and clear before awaiting the user's choice.
    deferredPrompt = null;
    try {
        const promptPromise = promptEvent.prompt();
        const choicePromise = promptEvent.userChoice;
        return Promise.resolve(promptPromise)
            .then(() => choicePromise)
            .then((choice): PwaInstallResult => {
                if (choice?.outcome === "accepted") return { ok: true, outcome: "accepted" };
                return { ok: false, outcome: "aborted", error: "Installation was cancelled." };
            })
            .catch((error) => classifyInstallError(error));
    } catch (error) {
        return Promise.resolve(classifyInstallError(error));
    }
}

/**
 * Install the current app or a sibling PWA from its manifest URL.
 * Call directly from a click handler. Cross-origin manifests may prompt for site permission.
 */
export function installPwaFromManifest(manifestUrl: string, manifestId?: string): Promise<PwaInstallResult> {
    const manifest = String(manifestUrl || "").trim();
    if (!manifest) {
        return Promise.resolve({ ok: false, outcome: "unavailable", error: "Missing manifest URL." });
    }
    const nav = getNavigator();
    if (typeof nav?.install === "function") {
        try {
            const options: { manifest: string; manifestId?: string } = { manifest };
            if (manifestId && manifestId.trim()) options.manifestId = manifestId.trim();
            // INVARIANT: synchronous call before any await preserves transient user activation.
            const pending = nav.install(options);
            return Promise.resolve(pending).then(
                () => ({ ok: true, outcome: "installed" as const }),
                (error) => classifyInstallError(error)
            );
        } catch (error) {
            return Promise.resolve(classifyInstallError(error));
        }
    }
    if (isSameManifest(manifest, currentManifestHref())) return installCurrentPwa();
    return Promise.resolve({
        ok: false,
        outcome: "unavailable",
        error: "This browser only supports installing the current page; open the app URL instead."
    });
}

/** Legacy boolean helper kept for existing callers. */
export async function showInstallPrompt(): Promise<boolean> {
    const result = await installCurrentPwa();
    return result.ok;
}

export async function getInstalledRelatedApps(): Promise<InstalledRelatedAppRow[]> {
    try {
        const nav = getNavigator() as (Navigator & {
            getInstalledRelatedApps?: () => Promise<InstalledRelatedAppRow[]>;
        }) | null;
        if (typeof nav?.getInstalledRelatedApps !== "function") return [];
        const rows = await nav.getInstalledRelatedApps();
        return Array.isArray(rows) ? rows : [];
    } catch {
        return [];
    }
}

/** True when a related installed PWA matches the SKU app URL. */
export const isPwaInstalledForSku = async (sku: CwspSku): Promise<boolean> => {
    const appUrl = pwaAppUrlForSku(sku);
    if (!appUrl) return false;
    let targetPath = "";
    try {
        targetPath = new URL(appUrl, globalThis.location?.href || undefined).pathname;
    } catch {
        targetPath = appUrl;
    }
    const rows = await getInstalledRelatedApps();
    return rows.some(
        (row) =>
            String(row?.platform || "").toLowerCase() === "webapp" &&
            (String(row?.url || "").includes(targetPath) || String(row?.id || "").includes(targetPath))
    );
};

export type PwaUpdateStatus = {
    ok: boolean;
    updateAvailable: boolean;
    waiting?: boolean;
    installing?: boolean;
    activeChanged?: boolean;
    error?: string;
};

const waitForWorkerInstalled = (worker: ServiceWorker | null, timeoutMs = 4000): Promise<void> => {
    if (!worker) return Promise.resolve();
    return new Promise<void>((resolve) => {
        let done = false;
        const finish = () => {
            if (done) return;
            done = true;
            try {
                worker.removeEventListener("statechange", onState);
            } catch {
                /* ignore */
            }
            globalThis.clearTimeout(timer);
            resolve();
        };
        const onState = () => {
            if (worker.state === "installed" || worker.state === "redundant" || worker.state === "activated") {
                finish();
            }
        };
        const timer = globalThis.setTimeout(finish, timeoutMs);
        try {
            worker.addEventListener("statechange", onState);
        } catch {
            finish();
            return;
        }
        if (worker.state === "installed" || worker.state === "redundant" || worker.state === "activated") {
            finish();
        }
    });
};

/** Ask the current app's service worker registration for a fresh script + manifest update. */
export async function checkPwaUpdate(): Promise<PwaUpdateStatus> {
    try {
        if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) {
            return { ok: false, updateAvailable: false, error: "Service workers are not available." };
        }
        const registration = await navigator.serviceWorker.getRegistration();
        if (!registration) {
            return { ok: true, updateAvailable: false, error: "No service worker registered for this app." };
        }
        const beforeActive = registration.active;
        await registration.update();
        if (registration.installing) await waitForWorkerInstalled(registration.installing);
        const waiting = Boolean(registration.waiting);
        const installing = Boolean(registration.installing);
        const activeChanged = Boolean(
            beforeActive && registration.active && registration.active !== beforeActive
        );
        const updateAvailable = waiting || installing || activeChanged;
        return {
            ok: true,
            updateAvailable,
            waiting,
            installing,
            activeChanged,
            error: updateAvailable ? undefined : "Already up to date."
        };
    } catch (error) {
        return {
            ok: false,
            updateAvailable: false,
            error: String((error as { message?: string } | null)?.message || error || "Update check failed.")
        };
    }
}

const activateWaitingWorker = async (waiting: ServiceWorker, timeoutMs = 2000): Promise<void> => {
    await new Promise<void>((resolve) => {
        let done = false;
        const finish = () => {
            if (done) return;
            done = true;
            try {
                navigator.serviceWorker.removeEventListener("controllerchange", finish);
            } catch {
                /* ignore */
            }
            globalThis.clearTimeout(timer);
            resolve();
        };
        const timer = globalThis.setTimeout(finish, timeoutMs);
        try {
            navigator.serviceWorker.addEventListener("controllerchange", finish, { once: true });
        } catch {
            finish();
            return;
        }
        waiting.postMessage({ type: "SKIP_WAITING" });
    });
};

/**
 * Check for an update and apply it. Reloads when a new service worker is found/activated.
 * Returns the check status; `applied` is reported by whether the page is reloading.
 */
export async function updateCurrentPwa(): Promise<PwaUpdateStatus & { applied?: boolean }> {
    const status = await checkPwaUpdate();
    if (!status.ok || !status.updateAvailable) return status;
    try {
        const registration = await navigator.serviceWorker.getRegistration();
        if (registration?.waiting) await activateWaitingWorker(registration.waiting);
    } catch {
        /* reload still picks up the new worker */
    }
    status.applied = true;
    globalThis.location?.reload?.();
    return status;
}

/** Clear app caches and reload from the network (fallback when a SW is stuck). */
export async function forceReloadPwa(): Promise<void> {
    try {
        const cacheStore = (globalThis as { caches?: CacheStorage }).caches;
        if (cacheStore?.keys) {
            const names = await cacheStore.keys();
            await Promise.all(names.map((name) => cacheStore.delete(name)));
        }
    } catch {
        /* best-effort */
    }
    globalThis.location?.reload?.();
}

export type SiblingPwaUpdateResult = {
    id: string;
    title: string;
    status: "updated" | "current" | "not-registered" | "error";
    error?: string;
};

const SIBLING_PWA_SKUS: readonly CwspSku[] = ["launcher", "document", "explorer", "process", "calendar", "transfer"];

const SIBLING_PWA_TITLES: Partial<Record<CwspSku, string>> = {
    launcher: "CWSP-shell",
    document: "CWSP-document",
    explorer: "CWSP-explorer",
    process: "CWSP-process",
    calendar: "CWSP-calendar",
    transfer: "CWSP-transfer"
};

type SiblingPwaApp = {
    id?: string;
    title?: string;
    role?: string;
    debugPath?: string | null;
    pathAliases?: string[];
};

/** Production static host has no /api/vds/apps; derive same-origin /apps mounts directly. */
const fallbackSiblingPwaApps = (origin: string): SiblingPwaApp[] => {
    const rows: SiblingPwaApp[] = [];
    for (const sku of SIBLING_PWA_SKUS) {
        const url = pwaAppUrlForSku(sku);
        if (!url) continue;
        try {
            const parsed = new URL(url, origin);
            if (parsed.origin !== origin) continue;
            const prefix = parsed.pathname.replace(/\/+$/, "") || "/";
            rows.push({
                id: sku,
                title: SIBLING_PWA_TITLES[sku] || sku,
                role: sku === "launcher" ? "hub" : "app",
                debugPath: prefix
            });
        } catch {
            /* ignore malformed URL */
        }
    }
    return rows;
};

/**
 * Update CWSP PWAs mounted on the same hub origin using `/api/vds/apps` (or the known
 * production `/apps/{name}/` mounts when the static host has no API).
 * Dedicated subdomains have separate origins, so only same-origin SW registrations are reachable.
 */
export async function updateSiblingPwasFromApi(): Promise<{
    ok: boolean;
    results: SiblingPwaUpdateResult[];
    error?: string;
}> {
    try {
        if (typeof fetch !== "function") {
            return { ok: false, results: [], error: "fetch unavailable" };
        }
        if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) {
            return { ok: false, results: [], error: "Service workers are not available." };
        }
        const origin = globalThis.location?.origin || "";
        if (!origin) return { ok: false, results: [], error: "No page origin." };

        let apps: SiblingPwaApp[] = [];
        let apiError = "";
        try {
            const response = await fetch("/api/vds/apps", {
                method: "GET",
                cache: "no-store",
                credentials: "same-origin",
                headers: { Accept: "application/json" }
            });
            if (!response.ok) throw new Error(`HTTP ${response.status}`);
            const payload = (await response.json()) as { apps?: SiblingPwaApp[] };
            apps = Array.isArray(payload?.apps) ? payload.apps : [];
        } catch (error) {
            apiError = String((error as { message?: string } | null)?.message || error || "API unavailable");
            apps = fallbackSiblingPwaApps(origin);
            if (!apps.length) return { ok: false, results: [], error: apiError };
        }

        const results: SiblingPwaUpdateResult[] = [];
        for (const app of apps) {
            if (!app || app.role === "api") continue;
            const id = String(app.id || "").trim();
            const title = String(app.title || id).trim();
            if (!id) continue;
            const paths = new Set<string>();
            const debugPath = String(app.debugPath || "").trim();
            if (debugPath && debugPath !== "/") paths.add(debugPath.replace(/\/+$/, ""));
            for (const alias of Array.isArray(app.pathAliases) ? app.pathAliases : []) {
                const p = String(alias || "").trim().replace(/\/+$/, "");
                if (p && p !== "/") paths.add(p);
            }
            if (!paths.size) continue;

            const registrations = new Map<string, ServiceWorkerRegistration>();
            for (const prefix of paths) {
                try {
                    const reg = await navigator.serviceWorker.getRegistration(
                        new URL(`${prefix}/`, origin).href
                    );
                    if (reg) registrations.set(reg.scope || prefix, reg);
                } catch {
                    /* no registration for this alias */
                }
            }
            if (!registrations.size) {
                results.push({ id, title, status: "not-registered" });
                continue;
            }
            try {
                let updated = false;
                let errorMessage = "";
                for (const reg of registrations.values()) {
                    const beforeActive = reg.active;
                    await reg.update();
                    if (reg.installing) await waitForWorkerInstalled(reg.installing);
                    if (
                        reg.waiting ||
                        reg.installing ||
                        (beforeActive && reg.active && reg.active !== beforeActive)
                    ) {
                        updated = true;
                    }
                }
                results.push({ id, title, status: updated ? "updated" : "current", error: errorMessage || undefined });
            } catch (error) {
                results.push({
                    id,
                    title,
                    status: "error",
                    error: String((error as { message?: string } | null)?.message || error || "update failed")
                });
            }
        }
        return { ok: true, results };
    } catch (error) {
        return {
            ok: false,
            results: [],
            error: String((error as { message?: string } | null)?.message || error || "update failed")
        };
    }
}

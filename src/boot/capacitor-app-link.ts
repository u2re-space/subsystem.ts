/*
 * Filename: capacitor-app-link.ts
 * FullPath: modules/projects/subsystem/src/boot/capacitor-app-link.ts
 * FIND:sku
 * Reason for changes: Capacitor App Links / custom schemes route into the same SKU views as PWA links.
 */
import {
    androidPackageForSku,
    buildSkuSchemeUrl,
    inferCwspSkuFromLocation,
    parseCwspAppLink
} from "com/config/ecosystem-skus";

const waitForBootReady = (timeoutMs = 8000): Promise<void> => {
    try {
        if (typeof document !== "undefined" && document.documentElement?.dataset?.cwspBoot === "ready") {
            return Promise.resolve();
        }
    } catch {
        /* non-DOM */
    }
    return new Promise<void>((resolve) => {
        let done = false;
        const finish = (): void => {
            if (done) return;
            done = true;
            try {
                globalThis.removeEventListener?.("cwsp:boot-ready", finish);
            } catch {
                /* ignore */
            }
            resolve();
        };
        try {
            globalThis.addEventListener?.("cwsp:boot-ready", finish, { once: true });
        } catch {
            finish();
            return;
        }
        globalThis.setTimeout?.(finish, timeoutMs);
    });
};

const launchSiblingAppForRoute = async (raw: string): Promise<boolean> => {
    const route = parseCwspAppLink(raw);
    if (!route || route.sku === "launcher" || route.sku === "crx") return false;
    const pkg = androidPackageForSku(route.sku);
    if (!pkg) return false;
    const schemeUrl = buildSkuSchemeUrl(
        route.sku,
        { ...route.params, view: route.view },
        "friendly"
    );
    if (schemeUrl) {
        try {
            const { launcherOpenUri } = await import("com/routing/native/launcher-bridge");
            if (
                await launcherOpenUri(schemeUrl, {
                    packageName: pkg,
                    chooser: false,
                    title: "Open"
                })
            ) {
                return true;
            }
        } catch {
            /* fall through to package launch */
        }
    }
    try {
        const { launcherLaunch } = await import("com/routing/native/launcher-bridge");
        return await launcherLaunch(pkg);
    } catch {
        return false;
    }
};

let linkChain: Promise<unknown> = Promise.resolve();
const recentLinks = new Map<string, number>();

const routeCapacitorAppLinkNow = async (raw: string): Promise<boolean> => {
    const value = String(raw || "").trim();
    if (!value) return false;
    const now = Date.now();
    for (const [key, ts] of recentLinks) {
        if (now - ts > 4000) recentLinks.delete(key);
    }
    const last = recentLinks.get(value) || 0;
    if (last && now - last < 1500) return true;
    recentLinks.set(value, now);

    const route = parseCwspAppLink(value);
    if (!route) return false;
    await waitForBootReady();
    const currentSku = inferCwspSkuFromLocation();

    if (currentSku === "launcher" && route.sku !== "launcher" && route.sku !== "crx") {
        return launchSiblingAppForRoute(value);
    }

    const params: Record<string, string> = { ...route.params };
    if (route.view === "explorer" && !params.path) {
        const fallback = params.src || params.url || params.source || "";
        if (fallback) params.path = fallback;
    }

    let shell: { navigate?: (view: string, params?: Record<string, string>, opts?: { force?: boolean }) => Promise<void> | void } | null = null;
    try {
        const { bootLoader } = await import("boot/BootLoader");
        shell = bootLoader.getShell?.() || null;
    } catch {
        shell = null;
    }
    if (!shell || typeof shell.navigate !== "function") return false;

    try {
        await shell.navigate(route.view, params, { force: true });
    } catch (error) {
        console.warn("[CapacitorAppLink] navigate failed:", error);
        return false;
    }

    if (currentSku === "explorer" && route.view === "explorer") {
        const path = String(params.path || params.src || params.url || "").trim();
        if (path) {
            try {
                globalThis.dispatchEvent?.(new CustomEvent("cwsp:explorer-open-path", { detail: { path } }));
            } catch {
                /* optional event */
            }
        }
    }
    return true;
};

/** Route a native App Link / friendly / protocol URL into the running Capacitor SKU. */
export const routeCapacitorAppLink = (raw: string): Promise<boolean> => {
    const next = linkChain.then(
        () => routeCapacitorAppLinkNow(raw),
        () => routeCapacitorAppLinkNow(raw)
    );
    linkChain = next.catch(() => false);
    return next;
};

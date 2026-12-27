/*
 * Filename: apk-update.ts
 * FullPath: modules/projects/subsystem/src/other/config/settings/contributions/apk-update.ts
 * FIND:apk-update
 * TAG:sku,apk-update,pwa-install
 * Change date and time: 20.35.00_27.12.2026
 * Reason for changes: One per-app Install & Update list (PWA + APK + CRX buttons together);
 *   remove duplicated current/fleet sections and move hub PWA update to one shared action.
 */

import {
    registerSettingsContribution,
    type SettingsContributionContext
} from "../../SettingsContributions";
import type { AppSettings } from "../../SettingsTypes";
import {
    apkManifestForSku,
    pwaAppUrlForSku,
    pwaManifestUrlForSku,
    readCwspSku,
    type CwspSku
} from "../../ecosystem-skus";
import { apkNameForSku } from "../../apk-releases";
import {
    settingsButton,
    settingsButtonRow,
    settingsHint,
    settingsPanel,
    settingsSelectField,
    settingsTextField,
    type SettingsPanelChild
} from "../settings-contribution-ui";

/** Per-app rows on the hub. */
const HUB_APP_SKUS: readonly Exclude<CwspSku, "crx">[] = [
    "launcher",
    "explorer",
    "document",
    "process",
    "calendar",
    "transfer"
];

const SKU_LABELS: Record<CwspSku, string> = {
    launcher: "CWSP-shell",
    transfer: "CWSP-transfer",
    explorer: "CWSP-explorer",
    document: "CWSP-document",
    process: "CWSP-process",
    calendar: "CWSP-calendar",
    crx: "CWSP-crx"
};

const isCapacitorNativeHost = (): boolean => {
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

const isAndroidBrowser = (): boolean => {
    try {
        return /Android/i.test(String(globalThis.navigator?.userAgent || ""));
    } catch {
        return false;
    }
};

const isDesktopChrome = (): boolean => {
    if (isAndroidBrowser()) return false;
    try {
        const ua = String(globalThis.navigator?.userAgent || "");
        if (/Edg\/|OPR\/|Firefox\//i.test(ua)) return false;
        return /Chrome\/|Chromium\//i.test(ua);
    } catch {
        return false;
    }
};

const skuOf = (ctx: SettingsContributionContext): CwspSku | "" => ctx.sku || readCwspSku();

const shortUrl = (raw: string): string => {
    const value = String(raw || "").trim();
    if (!value) return "";
    try {
        const url = new URL(value, globalThis.location?.href || undefined);
        const origin = String(globalThis.location?.origin || "");
        return url.origin === origin ? url.pathname : `${url.hostname}${url.pathname}`;
    } catch {
        return value;
    }
};

const versionHint = (sku: CwspSku, text: string): HTMLElement => {
    const p = document.createElement("p");
    p.className = "field-hint";
    p.setAttribute("data-apk-local-version", "1");
    p.setAttribute("data-apk-sku", sku);
    p.textContent = text;
    return p;
};

const pwaStatusHint = (sku: CwspSku, text: string): HTMLElement => {
    const p = document.createElement("p");
    p.className = "field-hint";
    p.setAttribute("data-pwa-status", "1");
    p.setAttribute("data-pwa-sku", sku);
    p.textContent = text;
    return p;
};

const pwaFamilyStatusHint = (sku: CwspSku, text: string): HTMLElement => {
    const p = document.createElement("p");
    p.className = "field-hint";
    p.setAttribute("data-pwa-family-status", "1");
    p.setAttribute("data-pwa-sku", sku);
    p.textContent = text;
    return p;
};

const crxStatusHint = (text: string): HTMLElement => {
    const p = document.createElement("p");
    p.className = "field-hint";
    p.setAttribute("data-crx-status", "1");
    p.textContent = text;
    return p;
};

const openLinkForSku = (sku: CwspSku): HTMLElement | null => {
    const appUrl = pwaAppUrlForSku(sku);
    if (!appUrl) return null;
    const open = document.createElement("a");
    open.className = "view-settings__btn";
    open.href = appUrl;
    open.target = "_blank";
    open.rel = "noopener";
    open.textContent = "Open";
    open.setAttribute("data-pwa-open-link", sku);
    return open;
};

type AppRowOptions = {
    native: boolean;
    pwa: boolean;
    isCurrentPwa: boolean;
    apk: boolean;
    crx: boolean;
};

const appRow = (sku: Exclude<CwspSku, "crx">, label: string, opts: AppRowOptions): HTMLElement => {
    const wrap = document.createElement("div");
    wrap.className = "apk-update-fleet-row";
    if (opts.pwa) wrap.setAttribute("data-pwa-sku-row", sku);
    if (opts.apk) wrap.setAttribute("data-apk-sku-row", sku);

    const title = document.createElement("h4");
    title.textContent = label;
    wrap.appendChild(title);

    const buttons: Array<HTMLElement | null> = [];
    if (opts.pwa) {
        if (opts.isCurrentPwa) {
            wrap.appendChild(pwaStatusHint(sku, "Tap Install PWA or Update & reload."));
            buttons.push(settingsButton("Install PWA", "pwa-install-current", { primary: true }));
            buttons.push(settingsButton("Check update", "pwa-update-check"));
            buttons.push(settingsButton("Update & reload", "pwa-update-apply"));
            buttons.push(settingsButton("Reload from network", "pwa-reload"));
        } else {
            wrap.appendChild(pwaFamilyStatusHint(sku, "PWA — available from this hub"));
            const manifest = pwaManifestUrlForSku(sku) || "";
            const appUrl = pwaAppUrlForSku(sku) || "";
            if (manifest) {
                const install = settingsButton("Install PWA", "pwa-install-sibling", { primary: true });
                install.setAttribute("data-pwa-sku", sku);
                install.setAttribute("data-pwa-manifest", manifest);
                install.setAttribute("data-pwa-open", appUrl);
                buttons.push(install);
            }
            buttons.push(openLinkForSku(sku));
        }
    }

    if (opts.apk) {
        wrap.appendChild(
            versionHint(
                sku,
                opts.native
                    ? "Installed version: … (tap Check to refresh)"
                    : "Remote version: tap Check"
            )
        );
        const check = settingsButton("Check APK", "apk-update-check");
        const install = settingsButton("Download & install APK", "apk-update-install", {
            primary: !opts.pwa
        });
        check.setAttribute("data-apk-sku", sku);
        install.setAttribute("data-apk-sku", sku);
        buttons.push(check, install);
    }

    if (opts.crx) {
        wrap.appendChild(crxStatusHint("Remote CRX version: tap Check CRX"));
        buttons.push(
            settingsButton("Check CRX", "crx-check"),
            settingsButton("Install / update CRX", "crx-install", {
                primary: !opts.pwa && !opts.apk
            }),
            settingsButton("Download CRX", "crx-download"),
            settingsButton("Download ZIP", "crx-download-zip"),
            settingsButton("Copy CRX link", "crx-copy-url")
        );
    }

    const visibleButtons = buttons.filter(Boolean) as HTMLElement[];
    if (visibleButtons.length) wrap.appendChild(settingsButtonRow(...visibleButtons));

    const details: string[] = [];
    if (opts.pwa) {
        const manifest = pwaManifestUrlForSku(sku);
        if (manifest) details.push(`PWA: ${shortUrl(manifest)}`);
    }
    if (opts.apk) {
        const manifest = apkManifestForSku(sku);
        if (manifest) details.push(`APK: ${apkNameForSku(sku)} (${manifest})`);
    }
    if (opts.crx) details.push("CRX: /releases/chrome/cwsp.crx · ZIP: /releases/chrome/cwsp-crx.zip");
    if (details.length) wrap.appendChild(settingsHint(details.join(" · ")));

    return wrap;
};

const apkUpdateFields = (ctx: SettingsContributionContext): SettingsPanelChild[] => {
    const activeSku = skuOf(ctx) || "launcher";
    const native = isCapacitorNativeHost();
    const android = native || isAndroidBrowser();
    const desktopChrome = !android && isDesktopChrome();
    const hostSku = readCwspSku();
    const hubSection = String(ctx.hubSection || "hub");
    const hubRoot = !ctx.hubSection || hubSection === "hub";
    const actualSku = ((hostSku || (ctx.surface === "environment" ? "launcher" : activeSku)) as CwspSku) || "launcher";
    const showFleet =
        (hostSku === "launcher" || ctx.sku === "launcher" || ctx.surface === "environment") &&
        hubRoot;
    const showPwa = !native && ctx.surface !== "crx" && !ctx.isExtension;
    const canApk = android && activeSku !== "crx";
    const canCrx = desktopChrome && showFleet;
    const fields: SettingsPanelChild[] = [];

    if (!native && ctx.surface !== "crx" && !ctx.isExtension) {
        fields.push(
            settingsHint(
                "Each app row groups its available PWA, APK, and (for CWSP-shell) CRX actions. PWA installs use browser consent; PWA updates check this page's service worker."
            )
        );
    } else if (canApk) {
        fields.push(
            settingsHint(
                "Each app row updates its Capacitor APK. CWSP-transfer needs the ecosystem token; other launcher/sibling APKs are public."
            )
        );
    }

    if (canApk || canCrx) {
        fields.push(
            settingsSelectField("Download source", "shell.apkUpdateSource", [
                ["wan", "WAN — https://45.147.121.152:8434"],
                ["lan", "LAN — https://192.168.0.200:8434"],
                ["relay", "Current Relay (core.endpointUrl)"]
            ])
        );
    }

    if (showFleet && canApk) {
        fields.push(
            settingsTextField(
                "Ecosystem token (CWSP-transfer APK)",
                "core.ecosystemToken",
                "shared ecosystem key",
                "password"
            ),
            settingsHint("Required for the token-gated CWSP-transfer APK; launcher and sibling APKs are public.")
        );
    }

    const rowSkus: Array<Exclude<CwspSku, "crx">> = showFleet ? [...HUB_APP_SKUS] : activeSku === "crx" ? [] : [activeSku];
    for (const sku of rowSkus) {
        const pwa = showPwa && Boolean(pwaManifestUrlForSku(sku)) && (showFleet || sku === activeSku);
        const isCurrentPwa = pwa && actualSku === sku;
        const apk = canApk;
        const crx = canCrx && sku === "launcher";
        if (!pwa && !apk && !crx) continue;
        fields.push(
            appRow(sku, `${SKU_LABELS[sku]}${isCurrentPwa ? " (this app)" : ""}`, {
                native,
                pwa,
                isCurrentPwa,
                apk,
                crx
            })
        );
    }

    if (showFleet && !native && ctx.surface !== "crx" && !ctx.isExtension) {
        const status = document.createElement("p");
        status.className = "field-hint";
        status.setAttribute("data-pwa-siblings-status", "1");
        status.textContent = "Updates same-origin CWSP PWAs via /api/vds/apps (or the production /apps mounts when the API is absent).";
        fields.push(
            settingsButtonRow(settingsButton("Update hosted PWAs via API", "pwa-update-siblings")),
            status
        );
    }

    if (!fields.length) {
        fields.push(
            "App update",
            settingsHint(
                activeSku === "launcher"
                    ? "Install/update controls appear on the PWA and Android builds; this host has no APK/CRX target."
                    : `This host has no install target for ${SKU_LABELS[activeSku] || activeSku}.`
            )
        );
    }

    return fields;
};

export const registerApkUpdateSettingsContribution = (): (() => void) =>
    registerSettingsContribution({
        id: "apk-update",
        label: "Install & Update",
        order: 90,
        surfaces: ["environment", "web", "markdown", "capacitor", "native"],
        render: (ctx: SettingsContributionContext) =>
            settingsPanel("apk-update", "Install & Update", apkUpdateFields(ctx)),
        load: (settings: AppSettings, panel: HTMLElement) => {
            const src = panel.querySelector(
                '[data-field="shell.apkUpdateSource"]'
            ) as HTMLSelectElement | null;
            if (src) {
                const v = String((settings.shell as { apkUpdateSource?: string } | undefined)?.apkUpdateSource || "wan").trim();
                src.value = v === "lan" || v === "relay" ? v : "wan";
            }
        }
    });

/*
 * Filename: explorer-storage.ts
 * FullPath: modules/projects/subsystem/src/other/config/settings/contributions/explorer-storage.ts
 * FIND:explorer-storage
 * WHY: SAF / All-files / OPFS / browser mounts live in Settings → Explorer,
 *      not in the in-list gear sheet.
 */

import type { AllFilesStatus, SafMount } from "fl-ui/explorer/storage-bridge";
import { settingsHeading, settingsHint } from "../settings-contribution-ui";

type Refresh = () => Promise<void>;

const loadBridge = () => import("fl-ui/explorer/storage-bridge");
const loadMounts = () => import("fl-ui/explorer/mounts");
const loadRouter = () => import("fl-ui/explorer/path-router");

const isNativeAvailable = (): boolean => {
    try {
        const c = (globalThis as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor;
        return typeof c?.isNativePlatform === "function" && c.isNativePlatform();
    } catch {
        return false;
    }
};

const canPickDirectory = (): boolean =>
    typeof (globalThis as { showDirectoryPicker?: unknown }).showDirectoryPicker === "function";

const opfsCapable = (): boolean => {
    try {
        return typeof navigator !== "undefined" && typeof navigator.storage?.getDirectory === "function";
    } catch {
        return false;
    }
};

const opfsEnabled = (): boolean => {
    try {
        const value = localStorage.getItem("cwsp.opfs.enabled");
        return value !== "0" && value !== "false";
    } catch {
        return true;
    }
};

const actionButton = (label: string, onClick: () => void | Promise<void>, primary = false): HTMLButtonElement => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = primary ? "view-settings__btn view-settings__btn--primary" : "view-settings__btn";
    button.textContent = label;
    button.addEventListener("click", (event) => {
        event.preventDefault();
        event.stopPropagation();
        void onClick();
    });
    return button;
};

const buttonRow = (...buttons: HTMLElement[]): HTMLElement => {
    const row = document.createElement("div");
    row.className = "field settings-action-row explorer-storage__actions";
    for (const button of buttons) row.appendChild(button);
    return row;
};

const compactButton = (label: string, onClick: () => void | Promise<void>): HTMLButtonElement => {
    const button = actionButton(label, onClick);
    button.classList.add("explorer-storage__btn");
    return button;
};

const statusText = (status: AllFilesStatus | null, note: string): string =>
    [
        `All-files (/sdcard/): ${status?.allFilesAccess ? "granted" : "not granted"}`,
        status?.note || "",
        note
    ]
        .filter(Boolean)
        .join("\n");

const openExplorerPath = (path: string): void => {
    const target = String(path || "").trim();
    if (!target) return;
    try {
        localStorage.setItem("view-explorer-path", target);
        localStorage.setItem("rs-explorer-path", target);
    } catch {
        /* private mode */
    }
    try {
        window.dispatchEvent(new CustomEvent("cwsp:explorer-open-path", { detail: { path: target } }));
        window.dispatchEvent(new CustomEvent("cwsp:explorer-mount-change"));
    } catch {
        /* ignore */
    }
    /* Minimal/tabbed shells switch views through their nav button. */
    const clickExplorerNav = (root: ParentNode): boolean => {
        const direct = root.querySelector?.(
            'button[data-view="explorer"], [data-action="view-explorer"], [data-view="explorer"]'
        ) as HTMLElement | null;
        if (direct && !direct.hidden) {
            direct.click();
            return true;
        }
        const nodes = root.querySelectorAll ? Array.from(root.querySelectorAll("*")) : [];
        for (const node of nodes) {
            const shadow = (node as HTMLElement).shadowRoot;
            if (shadow && clickExplorerNav(shadow)) return true;
        }
        return false;
    };
    try {
        clickExplorerNav(document);
    } catch {
        /* ignore */
    }
};

export const createExplorerStorageSettings = (): { element: HTMLElement; refresh: Refresh } => {
    const element = document.createElement("div");
    element.className = "explorer-storage";
    element.setAttribute("data-explorer-storage", "1");

    const native = isNativeAvailable();
    const picker = canPickDirectory();

    /*
     * Android storage / SAF
     */
    const androidTitle = settingsHeading("Android storage (SAF)");
    const androidHint = settingsHint(
        "All-files is /sdcard/. SAF folders stay mounted across restarts: the newest is also /saf/; every mount is under /saf-mounts/."
    );
    const androidStatus = document.createElement("p");
    androidStatus.className = "field-hint explorer-storage__status";
    androidStatus.textContent = "Checking…";
    const safList = document.createElement("div");
    safList.className = "explorer-storage__mounts";
    safList.setAttribute("data-explorer-saf-mounts", "1");
    let note = "";
    let status: AllFilesStatus | null = null;

    const paintStatus = (): void => {
        androidStatus.textContent = statusText(status, note);
    };

    const paintSaf = (mounts: SafMount[]): void => {
        safList.replaceChildren();
        if (!mounts.length) {
            const empty = document.createElement("p");
            empty.className = "field-hint explorer-storage__empty";
            empty.textContent = "No SAF folders mounted. Add one to browse it persistently under /saf-mounts/.";
            safList.appendChild(empty);
            return;
        }
        for (const mount of mounts) {
            const row = document.createElement("div");
            row.className = "explorer-storage__mount";
            const label = document.createElement("span");
            label.textContent = `${mount.label}${mount.primary ? " (primary /saf/)" : ""}`;
            const path = document.createElement("code");
            path.textContent = mount.path;
            const open = compactButton("Open", () => openExplorerPath(mount.path));
            const remove = compactButton("Remove", () => {
                void loadBridge()
                    .then(({ removeSafMount }) => removeSafMount(mount.id))
                    .then(async () => {
                        window.dispatchEvent(new CustomEvent("cwsp:explorer-mount-change"));
                        await refresh();
                    });
            });
            row.append(label, path, open, remove);
            safList.appendChild(row);
        }
    };

    const androidSection = document.createElement("div");
    androidSection.className = "explorer-storage__section";
    androidSection.hidden = !native;
    androidSection.append(
        androidTitle,
        androidHint,
        androidStatus,
        buttonRow(
            actionButton(
                "Allow all files",
                async () => {
                    const { requestAllFilesAccess } = await loadBridge();
                    await requestAllFilesAccess().catch(() => false);
                    note = "Opened system all-files settings.";
                    await refresh();
                },
                true
            ),
            actionButton("Add SAF folder", async () => {
                const { pickSafMount } = await loadBridge();
                const mount = await pickSafMount().catch(() => null);
                if (!mount) {
                    note = "SAF pick cancelled.";
                    paintStatus();
                    return;
                }
                note = `SAF mounted: ${mount.label} (${mount.path})`;
                window.dispatchEvent(new CustomEvent("cwsp:explorer-mount-change"));
                await refresh();
            })
        ),
        safList
    );
    element.appendChild(androidSection);

    /*
     * Origin storage (OPFS)
     */
    element.appendChild(settingsHeading("Origin storage"));
    element.appendChild(
        settingsHint(
            "OPFS is /user/ when available. IndexedDB is /idb/ beside it, or /user/ if OPFS is off."
        )
    );
    const opfsLabel = document.createElement("label");
    opfsLabel.className = "field checkbox form-checkbox";
    const opfsInput = document.createElement("input");
    opfsInput.type = "checkbox";
    opfsInput.checked = opfsEnabled();
    opfsInput.disabled = !opfsCapable();
    const opfsText = document.createElement("span");
    opfsText.textContent = "Use OPFS for /user/";
    opfsLabel.append(opfsInput, opfsText);
    opfsInput.addEventListener("change", () => {
        void Promise.all([import("@fest-lib/lure"), loadRouter()]).then(
            ([{ refreshMappedStorageRoots, setOpfsSupportEnabled }, { ensureDefaultFsBackends, unregisterFsBackend }]) => {
                setOpfsSupportEnabled(opfsInput.checked);
                refreshMappedStorageRoots();
                unregisterFsBackend("/user/");
                unregisterFsBackend("/idb/");
                ensureDefaultFsBackends();
                window.dispatchEvent(new CustomEvent("cwsp:explorer-mount-change"));
            }
        );
    });
    element.appendChild(opfsLabel);

    /*
     * Browser mounts (showDirectoryPicker)
     */
    const browserTitle = settingsHeading("Browser mounts");
    const browserHint = settingsHint(
        "Chromium showDirectoryPicker. Handles stay in this session beside /user/."
    );
    const browserList = document.createElement("div");
    browserList.className = "explorer-storage__mounts";
    browserList.setAttribute("data-explorer-mounts", "1");
    const browserMount = actionButton("Mount folder", async () => {
        const [{ pickBrowserDirectory }, { addDirectoryMount }] = await Promise.all([loadBridge(), loadMounts()]);
        const handle = await pickBrowserDirectory();
        if (!handle) return;
        addDirectoryMount(handle);
        window.dispatchEvent(new CustomEvent("cwsp:explorer-mount-change"));
        await refresh();
    });
    const browserSection = document.createElement("div");
    browserSection.className = "explorer-storage__section";
    browserSection.hidden = native || !picker;
    browserSection.append(browserTitle, browserHint, buttonRow(browserMount), browserList);
    element.appendChild(browserSection);

    const paintBrowserMounts = (mounts: Array<{ id: string; label: string; path: string }>): void => {
        browserList.replaceChildren();
        if (!mounts.length) {
            const empty = document.createElement("p");
            empty.className = "field-hint explorer-storage__empty";
            empty.textContent = "No mounted folders yet.";
            browserList.appendChild(empty);
            return;
        }
        for (const mount of mounts) {
            const row = document.createElement("div");
            row.className = "explorer-storage__mount";
            const label = document.createElement("span");
            label.textContent = mount.label;
            const path = document.createElement("code");
            path.textContent = mount.path;
            const unmount = compactButton("Unmount", () => {
                void loadMounts().then(({ removeDirectoryMount }) => {
                    removeDirectoryMount(mount.id);
                    window.dispatchEvent(new CustomEvent("cwsp:explorer-mount-change"));
                    void refresh();
                });
            });
            row.append(label, path, unmount);
            browserList.appendChild(row);
        }
    };

    const refresh: Refresh = async () => {
        const mountsModule = await loadMounts().catch(() => null);
        paintBrowserMounts(mountsModule?.listExplorerMounts?.() ?? []);
        if (!native) return;
        const bridge = await loadBridge().catch(() => null);
        if (!bridge) return;
        const [mounts, nextStatus] = await Promise.all([
            bridge.listSafMounts().catch(() => []),
            bridge.getAllFilesStatus().catch(() => null)
        ]);
        status = nextStatus;
        paintStatus();
        paintSaf(mounts);
    };

    return { element, refresh };
};

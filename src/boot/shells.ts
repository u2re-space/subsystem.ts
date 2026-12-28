import { ref } from "@fest-lib/object";
import type { Shell, ShellContext, ShellId, ShellLayoutConfig, ShellNavigationState, ShellTheme, View, ViewId, ViewOptions, ShellNavigateOptions } from "./types";
import { loadInlineStyle, preloadStyle } from "@fest-lib/style-lib";
import { withViewTransition, getTransitionDirection } from "com/routing/core/view-transitions";
import { loadSettings, saveSettings } from "com/config/Settings";
import {
    applyTheme as applyAppTheme,
    resyncThemeAfterAdoptedViewSheet,
    syncBrowserChromeTheme
} from "core/utils/Theme";
import { isEnabledView } from "com/routing/core/views";
import { publicHrefForView, shouldHandoffViewToSibling } from "com/config/ecosystem-skus";
import { scheduleViewModulePrefetch } from "com/routing/core/view-prefetch";
import { serviceChannels, type ServiceChannelId } from "com/routing/channel/ServiceChannels";
import { ensureStyleSheet } from "@fest-lib/icon";
import "@fest-lib/icon";
import { dynamicTheme } from "@fest-lib/lure";
import { initBootShellWindowActivity } from "./shell-preference";
import {
    type ShellElement,
    ensureShellElementDefined
} from "./shell-elements";
export * from "./shell-slots";
import { resolveOverlayMountPoint as resolveGlobalOverlayMount } from "./shell-slots";
import { showToast } from "./toast";
import { ensureHistoryBaseDataset, pathForSkuHostView, stripHistoryBase, withHistoryBase } from "./history-base";
import {
    canonicalHubSettingsSection,
    hubSettingsSectionPath,
    resolveEffectiveHubSettingsSection
} from "com/config/settings/settings-shell-profile";

//@ts-ignore
import style from "./views.scss?inline";
import { ViewRegistry } from "com/routing/core/registry";
import { ensureViewportTracking } from "@fest-lib/dom";

/** Views backed by {@link SERVICE_CHANNEL_CONFIG}; lazily initialized on first navigate when not boot-preloaded. */
const VIEW_SERVICE_CHANNEL_IDS = new Set<string>([
    "workcenter",
    "settings",
    "viewer",
    "explorer",
    "print",
    // WHY: Transfer History (`views/history`) is not the undo/redo service channel.
    // Init-ing `history` BroadcastChannel on navigate was unnecessary work on Neu.
    "editor",
    "home"
]);

/**
 * WHY: Settings view helpers dispatch synthetic `view:toast` events on globalThis; without
 * a listener their success/error popups were silently dropped.
 */
const bindViewToastBridge = (): void => {
    const g = globalThis as unknown as {
        __CWSP_VIEW_TOAST_BRIDGE__?: boolean;
        addEventListener?: (type: string, listener: (event: Event) => void) => void;
    };
    if (g.__CWSP_VIEW_TOAST_BRIDGE__ || typeof g.addEventListener !== "function") return;
    g.__CWSP_VIEW_TOAST_BRIDGE__ = true;
    g.addEventListener("view:toast", (event) => {
        const detail = ((event as CustomEvent)?.detail || {}) as { type?: string; message?: string };
        const message = String(detail.message || "").trim();
        if (!message) return;
        const kind = detail.type === "success" ? "success" : detail.type === "error" ? "error" : "info";
        showToast({ message, kind });
    });
};

/**
 * Abstract base shell with common functionality
 */
export abstract class ShellBase implements Shell {
    // Shell properties
    abstract id: ShellId;
    abstract name: string;
    abstract layout: ShellLayoutConfig;

    // State (using any to work around fest/object type inference issue)
    theme = ref<ShellTheme>({ id: "auto", name: "Auto", colorScheme: "auto" });
    currentView = ref<ViewId>("home");
    protected navigationState: ShellNavigationState = {
        currentView: "home",
        viewHistory: []
    };

    // DOM elements
    protected container: HTMLElement | null = null;
    protected rootElement: HTMLElement | null = null;
    protected contentContainer: HTMLElement | null = null;
    protected toolbarContainer: HTMLElement | null = null;
    protected toolbarViewSlot: HTMLElement | null = null;
    protected toolbarThemeSlot: HTMLElement | null = null;
    protected statusContainer: HTMLElement | null = null;
    protected overlayContainer: HTMLElement | null = null;

    // View cache
    protected loadedViews = new Map<ViewId, { view: View; element: HTMLElement }>();
    protected currentViewElement: HTMLElement | null = null;
    protected navigationToken = 0;

    // Mounted state
    protected mounted = false;
    protected themeCycleButton: HTMLButtonElement | null = null;
    protected themeCycleIcon: HTMLElement | null = null;
    protected themeAttrObserver: MutationObserver | null = null;
    private shellActivityDispose: (() => void) | null = null;
    /** Tear down {@link ShellBase.setupViewOpenRequestBridge} on unmount. */
    private viewOpenRequestCleanup: (() => void) | null = null;
    /** When `colorScheme` is `auto`, re-run `applyTheme` on OS light/dark changes. */
    private systemColorSchemeMq: MediaQueryList | null = null;
    private systemColorSchemeHandler: (() => void) | null = null;

    // ========================================================================
    // ABSTRACT METHODS (to be implemented by concrete shells)
    // ========================================================================

    /**
     * Create the shell's root layout element
     */
    protected abstract createLayout(): HTMLElement;

    /**
     * Get shell-specific stylesheet (optional)
     */
    protected abstract getStylesheet(): string | null;

    // ========================================================================
    // SHELL INTERFACE IMPLEMENTATION
    // ========================================================================

    async mount(container: HTMLElement): Promise<void> {
        if (this.mounted) {
            console.warn(`[${this.id}] Shell already mounted`);
            return;
        }

        /* WHY: Document / Process never mount Work Center first — start IME chrome pin here. */
        ensureViewportTracking();
        bindViewToastBridge();
        this.container = container;

        // Load stylesheet if provided
        const stylesheet = this.getStylesheet();
        if (stylesheet) {
            const styled = await preloadStyle(stylesheet);
            if (styled) {
                await loadInlineStyle(stylesheet);
            }
        }

        // Create slotted shell host and mount shell layout into it.
        const shellTagName = ensureShellElementDefined(this.id);
        const shellHost = document.createElement(shellTagName) as ShellElement;
        const shellLayout = this.createLayout();
        shellHost.mountShellLayout(shellLayout);
        this.rootElement = shellHost;

        // Minimal shell chrome is inside shadow — duplicate shell CSS there (document-level rules do not pierce shadow).
        const shellCss = this.getStylesheet();
        if (shellCss && shellHost.shadowRoot) {
            loadInlineStyle(shellCss, shellHost.shadowRoot);
        }

        // Phosphor rules live on document.adoptedStyleSheets; they do not pierce this shadow tree.
        if (this.id === "minimal" && shellHost.shadowRoot) {
            const iconSheet = ensureStyleSheet();
            if (iconSheet) {
                try {
                    const cur = [...shellHost.shadowRoot.adoptedStyleSheets];
                    if (!cur.includes(iconSheet)) {
                        shellHost.shadowRoot.adoptedStyleSheets = [...cur, iconSheet];
                    }
                } catch (e) {
                    console.warn("[Shell] Could not adopt icon registry stylesheet into minimal shell shadow:", e);
                }
            }
        }

        // CRITICAL: Set data-shell attribute for context-based CSS selectors
        // This enables :has([data-shell="...""]) selectors to cascade automatically
        this.rootElement.setAttribute('data-shell', this.id);
        this.rootElement.setAttribute('data-shell-system', 'task-tab');
        // Shell layer is now a 3-row grid (status/content/dock). Every shell host must be
        // explicitly anchored to the content row, otherwise auto-placement can collapse it
        // into `max-content` rows (observed as ~1px shell height in base/minimal).
        this.rootElement.style.gridColumn = "content-column";
        this.rootElement.style.gridRow = "content-row";
        this.rootElement.style.alignSelf = "stretch";
        this.rootElement.style.justifySelf = "stretch";
        this.rootElement.style.minInlineSize = "0";
        // Immersive mounts flush in `#app` without app-layers grid; min-size 0 + inline host = 0 height.
        // Let immersive `base.scss` :host set `min-block-size` / `min-height` instead.
        // WHY: If container is not the app-layers shell grid (legacy direct body mount),
        // named lines do nothing and host height stays 0 — fill the container instead.
        const parentIsShellGrid =
            container?.dataset?.appLayer === "shell" ||
            (() => {
                try {
                    const cs = getComputedStyle(container);
                    return cs.display === "grid" && String(cs.gridTemplateRows || "").includes("content-row");
                } catch {
                    return false;
                }
            })();
        if (this.id !== "immersive" && this.id !== "content") {
            if (parentIsShellGrid) {
                this.rootElement.style.minBlockSize = "0";
            } else {
                this.rootElement.style.position = "absolute";
                this.rootElement.style.inset = "0";
                this.rootElement.style.inlineSize = "100%";
                this.rootElement.style.blockSize = "100%";
                this.rootElement.style.minBlockSize = "100%";
            }
        } else {
            this.rootElement.style.minBlockSize = "";
        }
        // WHY: Content-script shell is an overlay; hits pass through to the host page unless a view/overlay opts in.
        this.rootElement.style.pointerEvents = this.id === "content" ? "none" : "auto";

        // Find containers
        this.contentContainer = shellLayout.querySelector("[data-shell-content]") || shellLayout;
        this.toolbarContainer = shellLayout.querySelector("[data-shell-toolbar]");
        this.statusContainer = shellLayout.querySelector("[data-shell-status]");
        this.overlayContainer = shellLayout.querySelector("[data-shell-overlays]");
        this.ensureToolbarChrome();

        // Apply initial theme
        this.applyTheme(this.getThemeRefValue());
        this.bindThemeAttrObserver();

        // Mount to container
        container.replaceChildren(this.rootElement);
        this.mounted = true;
        // Overlay / chromeless shells: do not fight `rs-boot-shell-last-active` or other tabs' last-active.
        this.shellActivityDispose =
            this.id === "immersive" || this.id === "content"
                ? null
                : initBootShellWindowActivity(this.id);

        // Align navigation state with the URL before the first boot navigate(), so the
        // outgoing "previous" view is not a stale placeholder (e.g. "home" on /viewer).
        this.syncNavigationFromUrl();
        this.reconcileBootShellQueryParam();
        this.setupViewOpenRequestBridge();

        // LUR.E dynamic theme owns meta[name="theme-color"] for frame/WCO tinting.
        try {
            (globalThis as any).__LURE_DYNAMIC_THEME_PRIORITY__ = true;
            dynamicTheme(document.documentElement);
        } catch (e) {
            console.warn(`[${this.id}] dynamicTheme init failed:`, e);
        }

        console.log(`[${this.id}] Shell mounted with data-shell="${this.id}"`);
    }

    /** Match route search params (order-insensitive). */
    private sameRouteParams(
        a?: Record<string, string>,
        b?: Record<string, string>
    ): boolean {
        const ea = new URLSearchParams(a || {});
        const eb = new URLSearchParams(b || {});
        if (ea.toString() === eb.toString()) return true;
        const keys = new Set<string>([...ea.keys(), ...eb.keys()]);
        for (const k of keys) {
            if (ea.get(k) !== eb.get(k)) return false;
        }
        return true;
    }

    /**
     * When the shell mounts on a path-backed view, mirror it into navigation state so
     * boot / first navigate() does not treat a placeholder as the previous view.
     */
    protected syncNavigationFromUrl(): void {
        if (typeof window === "undefined" || typeof window == "undefined") return;

        const stateView = (globalThis?.history?.state as { viewId?: ViewId } | null)?.viewId;
        const fromPath = this.getViewFromPathname();
        const resolved = stateView && isEnabledView(String(stateView))
            ? stateView
            : fromPath && isEnabledView(String(fromPath))
              ? fromPath
              : null;
        if (!resolved) return;

        this.navigationState.currentView = resolved;
        this.navigationState.previousView = undefined;
        this.navigationState.params = Object.fromEntries(
            new URLSearchParams(globalThis.location?.search || "")
        );
        this.currentView.value = resolved;
        this.navigationState.viewHistory = [resolved];
    }

    /**
     * If the address bar carries `?shell=` from another host/tab (e.g. immersive) while this
     * instance is content/minimal/…, fix the hint so routing and mental model match reality.
     */
    protected reconcileBootShellQueryParam(): void {
        if (typeof globalThis.window === "undefined") return;
        try {
            const raw = (globalThis.location?.search || "").replace(/^\?/, "");
            const params = new URLSearchParams(raw);
            const qs = (params.get("shell") || "").trim().toLowerCase();
            if (!qs) return;
            const framelessAlias =
                this.id === "minimal" &&
                (qs === "frameless" || qs === "shell-less" || qs === "shellless");
            if (qs === String(this.id) || framelessAlias) return;
            params.set("shell", this.id);
            const search = params.toString();
            const next = globalThis.location.pathname + (search ? `?${search}` : "");
            globalThis.history?.replaceState?.(globalThis.history.state ?? null, "", next);
        } catch {
            /* ignore */
        }
    }

    /**
     * Dispatch `cw:view-open-request` (see `view-api.requestOpenView`) for window shells; singleton
     * minimal/immersive/content route it here so programmatic opens match toolbar `navigate()` calls.
     */
    private setupViewOpenRequestBridge(): void {
        if (typeof globalThis.window === "undefined") return;

        const onOpen = (ev: Event): void => {
            const ce = ev as CustomEvent<{
                viewId?: string;
                target?: string;
                params?: Record<string, unknown>;
            }>;
            const d = ce.detail || {};
            const vid = typeof d.viewId === "string" ? d.viewId.trim().toLowerCase() : "";
            if (!vid) return;
            if (shouldHandoffViewToSibling(vid)) {
                const href = publicHrefForView(vid);
                if (href) globalThis.location.assign(href);
                return;
            }
            let params: Record<string, string> | undefined;
            if (d.params && typeof d.params === "object" && !Array.isArray(d.params)) {
                const out: Record<string, string> = {};
                for (const [k, v] of Object.entries(d.params)) {
                    if (v === undefined || v === null) continue;
                    out[String(k)] = typeof v === "string" ? v : String(v);
                }
                if (Object.keys(out).length > 0) params = out;
            }
            const windowShellIds: ShellId[] = ["window", "tabbed", "environment"];
            /* WHY: environment/window used to return here and never open a ui-window.
             * Explorer `cw:view-open-request` must hit EnvironmentShell.navigate → openInWindow. */
            if (windowShellIds.includes(this.id)) {
                void this.navigate(vid as ViewId, params);
                return;
            }
            if (!isEnabledView(vid)) return;
            /* WHY: explorer/document Capacitor use minimal shell. `target: "window"`
             * used to return here, so dbl-tap never navigated to viewer. */
            void this.navigate(vid as ViewId, params);
        };

        globalThis.addEventListener("cw:view-open-request", onOpen as EventListener);
        this.viewOpenRequestCleanup = () => {
            try {
                globalThis.removeEventListener("cw:view-open-request", onOpen as EventListener);
            } catch {
                /* ignore */
            }
            this.viewOpenRequestCleanup = null;
        };
    }

    unmount(): void {
        if (!this.mounted) return;

        this.shellActivityDispose?.();
        this.shellActivityDispose = null;
        this.viewOpenRequestCleanup?.();
        this.viewOpenRequestCleanup = null;

        // Cleanup views
        for (const [viewId] of this.loadedViews) {
            try {
                ViewRegistry.unload(viewId);
            } catch (e) {
                console.warn(`[${this.id}] View ${viewId} unmount error:`, e);
            }
        }
        this.loadedViews.clear();

        // Clear DOM
        this.rootElement?.remove();
        this.rootElement = null;
        this.contentContainer = null;
        this.toolbarContainer = null;
        this.statusContainer = null;
        this.overlayContainer = null;
        this.container = null;
        this.mounted = false;
        this.themeAttrObserver?.disconnect();
        this.themeAttrObserver = null;
        this.teardownSystemColorSchemeListener();

        try {
            delete document.documentElement.dataset.activeView;
        } catch {
            /* ignore */
        }

        console.log(`[${this.id}] Shell unmounted`);
    }

    async navigate(viewId: ViewId, params?: Record<string, string>, navOptions?: ShellNavigateOptions): Promise<void> {
        console.log(`[${this.id}] Navigating to: ${viewId}`, params);
        if (shouldHandoffViewToSibling(viewId)) {
            const href = publicHrefForView(viewId);
            if (href && typeof globalThis.location !== "undefined") {
                globalThis.location.assign(href);
                return;
            }
        }
        const navToken = ++this.navigationToken;
        const mergedParams = { ...(params || {}) };
        if (viewId === "settings") {
            const section = hubSettingsSectionPath(
                canonicalHubSettingsSection(
                    mergedParams.section || resolveEffectiveHubSettingsSection() || ""
                )
            );
            if (section) mergedParams.section = section;
            else delete mergedParams.section;
        }

        // No-op when already showing this view with the same query (avoids duplicate transitions).
        if (
            !navOptions?.force &&
            viewId === this.currentView.value &&
            this.sameRouteParams(mergedParams, this.navigationState.params)
        ) {
            const entry = this.loadedViews.get(viewId);
            if (
                entry?.element.isConnected &&
                (this.contentContainer?.contains(entry.element) || this.rootElement?.contains(entry.element)) &&
                !entry.element.hidden
            ) {
                this.hideShellLoadingPlaceholder();
                return;
            }
        }

        // Capture previous view BEFORE updating state (needed for direction + onHide)
        const previousView = this.navigationState.currentView;

        // Update navigation state
        this.navigationState.previousView = previousView;
        this.navigationState.currentView = viewId;
        this.navigationState.params = mergedParams;

        // Add to history (avoid duplicates)
        if (this.navigationState.viewHistory[this.navigationState.viewHistory.length - 1] !== viewId) {
            this.navigationState.viewHistory.push(viewId);
            // Limit history size
            if (this.navigationState.viewHistory.length > 50) {
                this.navigationState.viewHistory.shift();
            }
        }

        // Update reactive state
        this.currentView.value = viewId;

        // URL contract:
        // - minimal / immersive / environment are path-based (`/${view}?shell=...`)
        // - other shells keep canonical root (`/?...`) with view in history.state
        // - VDS path mounts (/cwsp, /markdown) keep their prefix so reload ≠ Fastify 404
        // WHY: environment mono native must show `/settings?...`, not `/?view=settings`.
        if (typeof window !== "undefined" && typeof window != "undefined") {
            ensureHistoryBaseDataset();
            const searchParams = new URLSearchParams(mergedParams);
            // Always stamp the mounted shell — stale `shell=` from another harness must not linger.
            const framelessHost =
                String(
                    (globalThis as { document?: Document }).document?.documentElement?.dataset
                        ?.cwspFrameless || ""
                ) === "1";
            const framelessIframe =
                framelessHost &&
                (() => {
                    try {
                        return globalThis.self !== globalThis.top;
                    } catch {
                        return false;
                    }
                })();
            const writeHistory = framelessIframe
                ? globalThis?.history?.replaceState?.bind(globalThis.history)
                : globalThis?.history?.pushState?.bind(globalThis.history);
            searchParams.set("shell", framelessHost ? "frameless" : this.id);
            if (framelessHost) searchParams.set("frameless", "1");
            // WHY: hub settings areas live in the path (`/settings/explorer`), not `?section=`.
            searchParams.delete("section");
            const isPathRoutedShell =
                this.id === "minimal" ||
                this.id === "immersive" ||
                this.id === "environment";
            const search = searchParams.toString()
                ? "?" + searchParams.toString()
                : "";
            const viewPath =
                viewId === "settings"
                    ? mergedParams.section
                        ? `/settings/${mergedParams.section}`
                        : "/settings"
                    : `/${String(viewId || "home").replace(/^\/+/, "")}`;
            const pathname = withHistoryBase(isPathRoutedShell ? pathForSkuHostView(viewPath) : "/");
            const newPathAndSearch = pathname + search;
            try {
                const next = new URL(newPathAndSearch, globalThis.location.origin);
                const cur = new URL(globalThis.location.href);
                if (next.pathname !== cur.pathname || next.search !== cur.search) {
                    writeHistory?.(
                        { viewId, params: mergedParams },
                        "",
                        next.pathname + next.search
                    );
                }
            } catch {
                if (
                    globalThis?.location?.pathname !== pathname ||
                    (globalThis?.location?.search || "") !== search
                ) {
                    writeHistory?.(
                        { viewId, params: mergedParams },
                        "",
                        newPathAndSearch
                    );
                }
            }
        }

        // Load and render view (load happens outside the transition to avoid blocking it)
        try {
            const element = await this.loadView(viewId, mergedParams);
            if (navToken !== this.navigationToken) {
                this.hideShellLoadingPlaceholder();
                return;
            }
            await this.renderViewWithTransition(element);
            if (navToken !== this.navigationToken) {
                this.hideShellLoadingPlaceholder();
                return;
            }
            scheduleViewModulePrefetch(viewId);
            // Immersive (and similar) use a full-viewport loading layer in shadow; ensure it never
            // survives a successful navigate if a subclass forgets to clear it.
            this.hideShellLoadingPlaceholder();
        } catch (error) {
            console.error(`[${this.id}] Failed to load view ${viewId}:`, error);
            this.showMessage(`Failed to load ${viewId}`);
            this.hideShellLoadingPlaceholder();
        }
    }

    /** Dismiss shell loading overlay (content row and/or shadow `.app-shell__viewport`). */
    private hideShellLoadingPlaceholder(): void {
        try {
            const candidates: HTMLElement[] = [];
            const fromContent = this.contentContainer?.querySelector(".app-shell__loading") as HTMLElement | null;
            const fromShadow = this.rootElement?.shadowRoot?.querySelector(".app-shell__loading") as HTMLElement | null;
            if (fromContent) candidates.push(fromContent);
            if (fromShadow && fromShadow !== fromContent) candidates.push(fromShadow);
            for (const el of candidates) {
                el.hidden = true;
            }
        } catch {
            /* ignore */
        }
    }

    async loadView(viewId: ViewId, params?: Record<string, string>): Promise<HTMLElement> {
        // Hydrate body token: when a process is opened as a dedicated browser
        // window, the parent shell stashes POST body data in sessionStorage
        // under `_bodyToken`. Recover it and pass as `initialData`.
        let initialData: unknown;
        const bodyToken = params?._bodyToken;
        if (bodyToken) {
            try {
                const raw = globalThis?.sessionStorage?.getItem?.(bodyToken);
                if (raw != null) {
                    globalThis?.sessionStorage?.removeItem?.(bodyToken);
                    try { initialData = JSON.parse(raw); } catch { initialData = raw; }
                }
            } catch {
                // sessionStorage unavailable
            }
        }

        // Check cache first
        const cached = this.loadedViews.get(viewId);
        if (cached) {
            // Some views may replace their own root element during internal rerenders.
            // If the cached root got detached, refresh cache with a new render result.
            if (!cached.element.isConnected) {
                const refreshed = cached.view.render({
                    shellContext: this.getContext(),
                    params,
                    initialData,
                });
                this.loadedViews.set(viewId, { view: cached.view, element: refreshed });
                if (cached.view.lifecycle?.onMount) {
                    await cached.view.lifecycle.onMount();
                }
                return refreshed;
            }
            // Singleton shell: connected cache hits skip `render()`. Viewer/print must re-merge route + repaint
            // or last-opened markdown can stick when navigating back to the view.
            if (viewId === "settings") {
                const refreshed = cached.view.render({
                    shellContext: this.getContext(),
                    params,
                    initialData
                });
                this.loadedViews.set(viewId, { view: cached.view, element: refreshed });
                if (cached.view.getToolbar && this.toolbarContainer) {
                    this.setViewToolbar(cached.view.getToolbar());
                }
                return refreshed;
            }
            if (viewId === "viewer" || viewId === "print") {
                const v = cached.view as View & {
                    shellNavigateHydrate?: (o?: ViewOptions, initialData?: unknown) => void;
                };
                if (typeof v.shellNavigateHydrate === "function") {
                    v.shellNavigateHydrate(
                        {
                            shellContext: this.getContext(),
                            params,
                            initialData,
                        } as ViewOptions,
                        initialData
                    );
                }
            }
            // Update toolbar if view has one
            if (cached.view.getToolbar && this.toolbarContainer) {
                const toolbar = cached.view.getToolbar();
                this.setViewToolbar(toolbar);
            }
            return cached.element;
        }

        // Load view from registry
        const view = await ViewRegistry.load(viewId, {
            shellContext: this.getContext(),
            params,
            initialData,
        });

        if (VIEW_SERVICE_CHANNEL_IDS.has(viewId)) {
            try {
                await serviceChannels.initChannel(viewId as ServiceChannelId);
            } catch (err) {
                console.warn(`[${this.id}] initChannel(${viewId}) failed:`, err);
            }
        }

        // Render view
        const element = view.render({
            shellContext: this.getContext(),
            params,
            initialData,
        });

        // Cache view
        this.loadedViews.set(viewId, { view, element });

        // Set toolbar if view has one
        if (view.getToolbar && this.toolbarContainer) {
            const toolbar = view.getToolbar();
            this.setViewToolbar(toolbar);
        }

        // WHY: onMount (explorer wire, IDB path) must not discard a successful render.
        if (view.lifecycle?.onMount) {
            try {
                await view.lifecycle.onMount();
            } catch (err) {
                console.error(`[${this.id}] onMount(${viewId}) failed:`, err);
            }
        }

        return element;
    }

    setTheme(theme: ShellTheme): void {
        (this.theme as any).value = theme;
        this.applyTheme(theme);
        this.syncThemeToolbarControls();
    }

    getContext(): ShellContext {
        const navigateFn = (viewId: ViewId, params?: Record<string, string>, opts?: ShellNavigateOptions) =>
            this.navigate(viewId, params, opts);
        return {
            shellId: this.id,
            navigate: navigateFn,
            openView: navigateFn,
            goBack: () => this.goBack(),
            showMessage: (msg, duration) => this.showMessage(msg, duration),
            navigationState: this.navigationState,
            theme: this.getThemeRefValue(),
            layout: this.layout,
            getContentContainer: () => this.contentContainer!,
            getOverlayContainer: () => this.overlayContainer,
            getToolbarContainer: () => this.toolbarContainer,
            setViewToolbar: (toolbar) => this.setViewToolbar(toolbar),
            resolveOverlayMountPoint: (anchor?: Element | null) => {
                const c = this.overlayContainer;
                if (c) return c;
                return resolveGlobalOverlayMount(anchor ?? null);
            }
        };
    }

    getElement(): HTMLElement {
        if (!this.rootElement) {
            throw new Error(`[${this.id}] Shell not mounted`);
        }
        return this.rootElement;
    }

    // ========================================================================
    // PROTECTED METHODS
    // ========================================================================

    /**
     * Perform the raw DOM swap for a view change (no transition animation).
     *
     * This is the synchronous inner mutation used both as a standalone call
     * and as the update callback inside `renderViewWithTransition`.
     * `onHide` must be called by the caller BEFORE invoking this when using
     * a view transition so the old view's final state is captured correctly.
     */
    protected renderView(element: HTMLElement): void {
        if (!this.contentContainer) {
            console.warn(`[${this.id}] No content container available`);
            return;
        }

        this.contentContainer.setAttribute("data-current-view", this.currentView.value);

        // Detach previous view from DOM and keep it cached in loadedViews.
        const previousId = this.navigationState.previousView;
        if (previousId && previousId !== this.currentView.value && this.loadedViews.has(previousId)) {
            const prev = this.loadedViews.get(previousId)!;
            prev.element.removeAttribute("data-view");
            prev.element.hidden = true;
            if (this.contentContainer.contains(prev.element)) {
                prev.element.remove();
            }
        }

        // Show active view and mark it for :has() context selectors.
        element.setAttribute("data-view", this.currentView.value);
        element.hidden = false;

        // Add to content if not already there
        if (!this.contentContainer.contains(element)) {
            this.contentContainer.appendChild(element);
        }

        this.currentViewElement = element;

        // Mirror active view on <html> and the shell host. WHY: view roots often sit under an open
        // shadow root; `html:has([data-view="…"])` / `:root:has(…)` cannot match shadow descendants,
        // so Settings / theme token rules that target :root never run on first paint. `html[data-active-view]`
        // inherits into shadow and fixes cold-start styling; `data-active-view` on the host drives ::part-less shell chrome.
        try {
            const vid = this.currentView.value;
            document.documentElement.dataset.activeView = vid;
            if (this.rootElement) this.rootElement.dataset.activeView = vid;
        } catch {
            /* ignore */
        }
    }

    /**
     * Render a view with a View Transition animation.
     *
     * Runs the DOM swap inside `document.startViewTransition()` so snapshots can separate.
     * The outgoing view's {@link ViewLifecycle.onHide} runs after pseudo-element teardown
     * (see {@link withViewTransition} `onTransitionFinished`) so document-level view styles survive
     * the disappear animation when applicable.
     */
    protected async renderViewWithTransition(element: HTMLElement): Promise<void> {
        if (!this.contentContainer) {
            this.renderView(element);
            this.invokeCurrentViewOnShow();
            return;
        }

        const previousId = this.navigationState.previousView;
        const prevEntry =
            previousId && previousId !== this.currentView.value
                ? this.loadedViews.get(previousId)
                : undefined;

        const direction = getTransitionDirection(previousId ?? "", this.currentView.value);

        await withViewTransition(
            () => this.renderView(element),
            {
                direction,
                // Level 2 type labels for richer CSS targeting via
                // :active-view-transition-type() (Chrome 125+).
                types: [direction, `to-${this.currentView.value}`],
                // WHY: Defer lifecycle.onHide until the outgoing pseudo-element animation completes
                // so document-level adopted view styles stay applied while the viewport animates away.
                onTransitionFinished: () => {
                    if (prevEntry?.view.lifecycle?.onHide) {
                        try {
                            prevEntry.view.lifecycle.onHide();
                        } catch (error) {
                            console.warn(`[${this.id}] View ${previousId} onHide error:`, error);
                        }
                    }
                },
            },
        );
        this.invokeCurrentViewOnShow();
    }

    protected resolveShellColorScheme(theme: ShellTheme): "light" | "dark" {
        const prefersDark = globalThis?.matchMedia?.("(prefers-color-scheme: dark)")?.matches;
        return theme.colorScheme === "dark"
            ? "dark"
            : theme.colorScheme === "light"
              ? "light"
              : prefersDark
                ? "dark"
                : "light";
    }

    /**
     * Apply theme to the shell
     */
    protected applyTheme(theme: ShellTheme): void {
        if (!this.rootElement) return;

        const resolved = this.resolveShellColorScheme(theme);

        this.rootElement.dataset.theme = resolved;
        this.rootElement.style.colorScheme = resolved;

        syncBrowserChromeTheme(resolved, theme.colorScheme);

        // Apply CSS variables if provided
        if (theme.cssVariables) {
            for (const [key, value] of Object.entries(theme.cssVariables)) {
                this.rootElement.style.setProperty(key, value);
            }
        }

        this.syncSystemColorSchemeListener();
    }

    private teardownSystemColorSchemeListener(): void {
        if (this.systemColorSchemeMq && this.systemColorSchemeHandler) {
            this.systemColorSchemeMq.removeEventListener("change", this.systemColorSchemeHandler);
        }
        this.systemColorSchemeMq = null;
        this.systemColorSchemeHandler = null;
    }

    /** Keep shell + document chrome aligned when settings use `auto` and the OS scheme changes. */
    private syncSystemColorSchemeListener(): void {
        this.teardownSystemColorSchemeListener();
        if (typeof globalThis.matchMedia !== "function") return;

        const shellTheme = this.getThemeRefValue();
        if (shellTheme.colorScheme !== "auto") return;

        const mq = globalThis.matchMedia("(prefers-color-scheme: dark)");
        const handler = (): void => {
            if (!this.mounted || this.getThemeRefValue().colorScheme !== "auto") return;
            this.applyTheme(this.getThemeRefValue());
        };
        this.systemColorSchemeMq = mq;
        this.systemColorSchemeHandler = handler;
        mq.addEventListener("change", handler);
    }

    protected getThemeRefValue(): ShellTheme {
        return (this.theme as any)?.value as ShellTheme;
    }

    /**
     * Go back in navigation history
     */
    protected goBack(): void {
        const history = this.navigationState.viewHistory;
        if (history.length > 1) {
            // Remove current
            history.pop();
            // Navigate to previous
            const previous = history[history.length - 1];
            if (previous) {
                this.navigate(previous);
            }
        }
    }

    /**
     * Show a status message
     */
    protected showMessage(message: string, duration = 3000): void {
        /*if (!this.statusContainer) {
            console.log(`[${this.id}] Status: ${message}`);
            return;
        }

        this.statusContainer.textContent = message;
        this.statusContainer.hidden = false;

        setTimeout(() => {
            if (this.statusContainer?.textContent === message) {
                this.statusContainer.textContent = "";
                this.statusContainer.hidden = true;
            }
        }, duration);*/

        showToast({ message, duration, kind: "info" });
    }

    /**
     * Set the current view's toolbar
     */
    protected setViewToolbar(toolbar: HTMLElement | null): void {
        this.ensureToolbarChrome();
        if (!this.toolbarViewSlot) return;
        this.toolbarViewSlot.replaceChildren();
        if (toolbar) this.toolbarViewSlot.appendChild(toolbar);
    }

    private ensureToolbarChrome(): void {
        if (!this.toolbarContainer) return;
        if (this.toolbarViewSlot && this.toolbarThemeSlot) return;

        this.toolbarContainer.replaceChildren();
        this.toolbarContainer.style.display = "flex";
        this.toolbarContainer.style.alignItems = "center";
        this.toolbarContainer.style.justifyContent = "space-between";
        this.toolbarContainer.style.gap = "0.5rem";
        this.toolbarContainer.style.flexWrap = "wrap";

        const themeSlot = document.createElement("div");
        themeSlot.className = "shell-theme-controls";
        themeSlot.setAttribute("data-shell-toolbar-theme", "true");
        themeSlot.style.display = "inline-flex";
        themeSlot.style.alignItems = "center";
        themeSlot.style.gap = "0.35rem";

        const cycleBtn = document.createElement("button");
        cycleBtn.type = "button";
        cycleBtn.className = "app-shell__nav-btn shell-theme-cycle-btn";
        cycleBtn.setAttribute("aria-label", "Theme: follow system");
        cycleBtn.title = "Theme: follow system — click to pin dark or light, then click again to return to auto";

        const icon = document.createElement("ui-icon");
        icon.setAttribute("icon", "lamp");
        icon.setAttribute("icon-style", "duotone");
        cycleBtn.appendChild(icon);

        cycleBtn.addEventListener("click", () => {
            const mode = this.getThemeModeFromShellTheme();
            if (mode === "auto") {
                const eff = this.resolveEffectiveSystemScheme();
                void this.applyThemeMode(eff === "light" ? "dark" : "light");
            } else {
                void this.applyThemeMode("auto");
            }
        });

        themeSlot.append(cycleBtn);

        const viewSlot = document.createElement("div");
        viewSlot.className = "shell-view-toolbar-slot";
        viewSlot.setAttribute("data-shell-toolbar-view", "true");
        viewSlot.style.display = "inline-flex";
        viewSlot.style.alignItems = "center";
        viewSlot.style.gap = "0.5rem";
        viewSlot.style.flex = "1 1 auto";
        viewSlot.style.justifyContent = "flex-end";

        this.toolbarContainer.append(themeSlot, viewSlot);
        this.toolbarThemeSlot = themeSlot;
        this.toolbarViewSlot = viewSlot;
        this.themeCycleButton = cycleBtn;
        this.themeCycleIcon = icon;
        this.syncThemeToolbarControls();
    }

    private getThemeModeFromShellTheme(): "auto" | "light" | "dark" {
        const theme = this.getThemeRefValue();
        const id = (theme?.id || "").toLowerCase();
        if (id === "dark" || theme?.colorScheme === "dark") return "dark";
        if (id === "light" || theme?.colorScheme === "light") return "light";
        return "auto";
    }

    private resolveEffectiveSystemScheme(): "light" | "dark" {
        return globalThis?.matchMedia?.("(prefers-color-scheme: dark)")?.matches ? "dark" : "light";
    }

    private createShellTheme(mode: "auto" | "light" | "dark"): ShellTheme {
        if (mode === "dark") return { id: "dark", name: "Dark", colorScheme: "dark" };
        if (mode === "light") return { id: "light", name: "Light", colorScheme: "light" };
        return { id: "auto", name: "Auto", colorScheme: "auto" };
    }

    private syncThemeToolbarControls(): void {
        const mode = this.getThemeModeFromShellTheme();
        const effectiveMode = mode === "auto" ? this.getExternalThemeModeHint() : mode;
        const iconEl = this.themeCycleIcon;
        const btn = this.themeCycleButton;
        if (!iconEl || !btn) return;

        const iconName =
            effectiveMode === "light" ? "sun-dim" : effectiveMode === "dark" ? "moon-stars" : "lamp";
        iconEl.setAttribute("icon", iconName);

        if (mode === "auto") {
            btn.title =
                "Theme: follow system — click to pin the opposite of the current appearance, then click again for auto";
            btn.setAttribute("aria-label", "Theme follows system. Activate to pin light or dark.");
        } else if (mode === "light") {
            btn.title = "Theme: light — click to follow system again";
            btn.setAttribute("aria-label", "Light theme is on. Activate to follow system appearance.");
        } else {
            btn.title = "Theme: dark — click to follow system again";
            btn.setAttribute("aria-label", "Dark theme is on. Activate to follow system appearance.");
        }
    }

    private async applyThemeMode(mode: "auto" | "light" | "dark"): Promise<void> {
        this.setTheme(this.createShellTheme(mode));
        try {
            const current = await loadSettings();
            const saved = await saveSettings({
                ...current,
                appearance: {
                    ...(current.appearance || {}),
                    theme: mode
                }
            });
            applyAppTheme(saved);
        } catch (error) {
            console.warn(`[${this.id}] Failed to save theme mode:`, error);
        }
    }

    private getExternalThemeModeHint(): "auto" | "light" | "dark" {
        const scheme = (document?.documentElement?.getAttribute?.("data-scheme") || "").toLowerCase();
        if (scheme === "light" || scheme === "dark") return scheme as "light" | "dark";
        return "auto";
    }

    private bindThemeAttrObserver(): void {
        this.themeAttrObserver?.disconnect();
        if (typeof document === "undefined") return;

        const root = document.documentElement;
        this.themeAttrObserver = new MutationObserver(() => {
            this.syncThemeToolbarControls();
        });
        this.themeAttrObserver.observe(root, {
            attributes: true,
            attributeFilter: ["data-scheme", "data-theme"]
        });
    }

    // ========================================================================
    // PATH-BASED NAVIGATION
    // ========================================================================

    /**
     * Setup path-based navigation (listen to route-change events)
     * @deprecated Use setupPopstateNavigation instead
     */
    protected setupHashNavigation(): void {
        // No-op for backwards compatibility
        // Path-based routing doesn't use hash changes
    }

    /**
     * Setup popstate navigation (back/forward buttons)
     */
    protected setupPopstateNavigation(): void {
        if (typeof window === "undefined" || typeof window == "undefined") return;

        globalThis?.addEventListener?.("popstate", (event) => {
            const navToken = ++this.navigationToken;
            const fallbackView = this.getViewFromPathname();
            const viewId = (event.state?.viewId || fallbackView || "home") as ViewId;
            const popParams = (event.state?.params ??
                Object.fromEntries(new URLSearchParams(globalThis.location.search || ""))) as
                | Record<string, string>
                | undefined;

            if (viewId !== this.currentView.value || !this.sameRouteParams(popParams, this.navigationState.params)) {
                const previousViewId = this.navigationState.currentView;

                // Update state before loading so renderViewWithTransition has
                // correct previousView and currentView values.
                this.navigationState.previousView = previousViewId;
                this.navigationState.currentView = viewId;
                this.navigationState.params = popParams;
                this.currentView.value = viewId;

                // Keep in-memory history consistent with the browser stack.
                const hist = this.navigationState.viewHistory;
                const idx = hist.lastIndexOf(viewId);
                if (idx >= 0) {
                    this.navigationState.viewHistory = hist.slice(0, idx + 1);
                } else {
                    this.navigationState.viewHistory = [viewId];
                }

                this.loadView(viewId, popParams)
                    .then((element) => {
                        if (navToken !== this.navigationToken) return;
                        return this.renderViewWithTransition(element);
                    })
                    .then(() => {
                        if (navToken !== this.navigationToken) return;
                        scheduleViewModulePrefetch(viewId);
                        this.hideShellLoadingPlaceholder();
                    })
                    .catch(console.error);
            }
        });
    }

    private invokeCurrentViewOnShow(): void {
        const entry = this.loadedViews.get(this.currentView.value);
        if (entry?.view?.lifecycle?.onShow) {
            try {
                entry.view.lifecycle.onShow();
            } catch (error) {
                console.warn(`[${this.id}] View ${this.currentView.value} onShow error:`, error);
            }
        }

        // Views that attach document-level adopted sheets (Settings.scss, Work Center, …): cold-start
        // first paint can miss Veela token + `color-scheme` reconciliation until a navigation forces it.
        if (this.currentView.value === "settings" || this.currentView.value === "workcenter") {
            resyncThemeAfterAdoptedViewSheet();
        }
    }

    /**
     * Get view ID from current pathname
     * WHY: strip VDS mounts (`/cwsp`, `/markdown`) so `/cwsp/settings` boots Settings.
     */
    protected getViewFromPathname(): ViewId | null {
        if (typeof window === "undefined" || typeof window == "undefined") return null;

        const stripped = stripHistoryBase(String(globalThis?.location?.pathname || "/"))
            .replace(/^\//, "")
            .toLowerCase();
        if (!stripped || stripped === "/") {
            const stateView = (globalThis?.history?.state as { viewId?: ViewId } | null)?.viewId;
            return stateView && isEnabledView(String(stateView)) ? stateView : null;
        }
        const first = stripped.split("/").filter(Boolean)[0] || "";
        if (first === "settings" && isEnabledView("settings")) return "settings";
        return isEnabledView(stripped) ? (stripped as ViewId) : null;
    }
}


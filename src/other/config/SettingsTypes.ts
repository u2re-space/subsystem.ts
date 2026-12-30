import type { OpenKind, OpenPolicy, OpenPolicyByHost } from "./open-policy";
import { DEFAULT_OPEN_POLICY } from "./open-policy";

export type FieldType = "text" | "password" | "select" | "color-palette" | "shape-palette" | "number-select" | "textarea";

export type FieldOption = {
    value: string;
    label: string;
    color?: string;
    shape?: string;
};

export type FieldConfig = {
    path: string;
    label: string;
    type: FieldType;
    placeholder?: string;
    helper?: string;
    options?: FieldOption[];
    /** highlight.js language for `textarea` (css, json, …). */
    language?: string;
};

export type GroupConfig = {
    key?: string;
    label: string;
    description?: string;
    collapsible?: boolean;
    startOpen?: boolean;
    fields: FieldConfig[];
};

export type SectionKey = "runtime" | "core" | "app" | "ai" | "mcp" | "webdav" | "timeline" | "additional";

export type SectionConfig = {
    key: SectionKey;
    title: string;
    icon: string;
    description: string;
    groups: GroupConfig[];
};

export type CoreMode = "native" | "endpoint";
export type CoreSocketProtocol = "auto" | "http" | "https";
export type CoreSocketTransportMode = "plaintext" | "secure";

export type RemoteTarget = {
    id: string;
    label?: string;
    url: string;
    method?: string;
    headers?: Record<string, string>;
    unencrypted?: boolean;
};

export type MCPConfig = {
    id: string;
    serverLabel: string;
    origin: string;
    clientKey: string;
    secretKey: string;
};

export type GridShape =
    | "square" | "squircle" | "circle" | "rounded" | "blob"     // Border-radius based
    | "hexagon" | "diamond" | "star" | "badge" | "heart"        // Clip-path polygonal
    | "clover" | "flower"                                        // Clip-path decorative
    | "egg" | "tear" | "wavy" | "shapeless";                    // Asymmetric / icon silhouette

export type CustomInstruction = {
    id: string;
    label: string;
    instruction: string;
    enabled?: boolean;
    order?: number;
};

/** Per-kind Share Target / Launch Queue action for CWSP-process. */
export type ProcessIngressMode = "attach" | "process";

export type ProcessIngressKindPolicy = {
    mode: ProcessIngressMode;
    /** Empty → active custom instruction. */
    instructionId?: string;
    copyToClipboard?: boolean;
};

export type ProcessIngressPolicy = {
    /** COMPAT: unread leftover. Attach vs process is `kinds.*.mode` only. */
    autoProcess: boolean;
    /** Capacitor: keep the foreground service and write the AI result to the device clipboard. */
    backgroundClipboard: boolean;
    kinds: Record<OpenKind, ProcessIngressKindPolicy>;
};

export type ResponseLanguage = "en" | "ru" | "auto" | "follow";
export type SpeechRecognitionLanguage = "ru" | "en" | "en-GB" | "en-US";
export type ReasoningEffort = "none" | "low" | "medium" | "high";
export type ResponseVerbosity = "low" | "medium" | "high";
export type ContextTruncation = "disabled" | "auto";
export type PromptCacheRetention = "in-memory" | "24h";
export type MarkdownStylePreset = "default" | "classic" | "compact" | "paper";
export type MarkdownFontFamilyPreset = "system" | "sans" | "serif" | "mono";
export type MarkdownPageSize = "auto" | "A4" | "Letter" | "Legal" | "A5";
export type MarkdownPageOrientation = "portrait" | "landscape";
export type MarkdownExtensionRule = {
    id?: string;
    pattern: string;
    replacement: string;
    flags?: string;
    enabled?: boolean;
};
export type MarkdownStyleModules = {
    typography?: boolean;
    /** Lists (ul/ol): spacing, markers, nesting */
    lists?: boolean;
    tables?: boolean;
    codeBlocks?: boolean;
    blockquotes?: boolean;
    media?: boolean;
    printBreaks?: boolean;
};
export type MarkdownStylePlugins = {
    smartTypography?: boolean;
    softBreaksAsBr?: boolean;
    externalLinksNewTab?: boolean;
};

export const BUILTIN_AI_MODELS = [
    "gpt-6-luna",
    "gpt-6.1-terra",
    "gpt-6.1-sol",
    "gpt-6-astra"
] as const;

const defaultSpeechLanguage = (): SpeechRecognitionLanguage => {
    const fallback: SpeechRecognitionLanguage = "en-US";
    if (typeof navigator === "undefined") return fallback;
    const normalized = (navigator.language || "").trim();
    if (normalized === "ru" || normalized.startsWith("ru-")) return "ru";
    if (normalized === "en-GB") return "en-GB";
    if (normalized === "en-US") return "en-US";
    if (normalized === "en" || normalized.startsWith("en-")) return "en";
    return fallback;
};

/** Capacitor / embedded WebView shell — mirrors CWSAndroid-style toggles and AirPad transport defaults. Native IPC: {@code shared/native/cws-bridge.ts} + {@code CwsBridge} plugin. */
export type ShellSettings = {
    /**
     * Neutralino / Node portable client id (desk hub, PNA `/service/config`).
     * WHY: on CRX, {@link AppSettings.core.userId} is the Chrome wire peer (`L-110-crx`);
     * this field carries the backend desk id (typically `L-110`) without socket collision.
     */
    clientId?: string;
    /** COMPAT: portable shell mirror of desk userId (Neutralino control). */
    userId?: string;
    /** COMPAT: portable remote host / gateway URL mirrored from core.endpointUrl. */
    remoteHost?: string;
    /** COMPAT: portable access / client token mirrored from ecosystem token. */
    accessToken?: string;
    clientToken?: string;
    /**
     * CRX Extension only: local Neutralino / desk CWSP hub for the Chrome wire peer (`L-110-crx`).
     * Default `https://127.0.0.1:8434/`.
     * INVARIANT: distinct from {@link AppSettings.core.endpointUrl} (CWSP Relay / gateway for
     * Neutralino portable + clipboard-hub). Must not overwrite each other on Save/hydrate.
     * WAN / external hubs here still use the CWSP ecosystem token for WS auth.
     */
    localHubUrl?: string;
    /**
     * Prefer the native Kotlin websocket runtime on CWSAndroid.
     * When enabled, web WebSocket background maintenance should stay off.
     */
    preferNativeWebsocket?: boolean;
    /**
     * When true, CWSP-shell keeps a **WebSocket** connection to the hub (cwsp / endpoint) in the background,
     * not only when the AirPad view is open — enables clipboard coordinator and realtime ops from any shell (PWA, CRX, Capacitor).
     * CRX wire uses {@link ShellSettings.localHubUrl}; other surfaces use {@link AppSettings.core.endpointUrl}.
     * Default **off**: connect on demand from AirPad/UI or coordinator asks; toggle on here for persistent hub.
     */
    maintainHubSocketConnection?: boolean;
    /** Coordinator / remote clipboard bridge (PC clipboard from server). */
    enableRemoteClipboardBridge?: boolean;
    /**
     * When true (default), incoming `clipboard:update` / coordinator packets are written to the device clipboard
     * (Web `navigator.clipboard` or Capacitor `@capacitor/clipboard` on cwsp Android).
     */
    applyRemoteClipboardToDevice?: boolean;
    /**
     * Periodically read the local clipboard and broadcast to configured peers.
     * Use sparingly; pairs with server `clients.json` / `modules.clipboard` share/accept rules.
     */
    pushLocalClipboardToLan?: boolean;
    /** Polling interval for {@link pushLocalClipboardToLan} (ms). */
    clipboardPushIntervalMs?: number;
    /**
     * Comma/semicolon list of peer ids for outbound clipboard fan-out (optional; supports `ID::AccessToken`).
     * When empty, routing falls back to the AirPad route target and other defaults from runtime config.
     */
    clipboardBroadcastTargets?: string;
    /**
     * Reserved / legacy SMS bridge flag. Always false on Capacitor Android —
     * SMS permissions are not declared (bank malware heuristics).
     */
    enableNativeSms?: boolean;
    /** Reserved for native contacts bridge; persisted for parity with CWSAndroid. */
    enableNativeContacts?: boolean;
    /**
     * When false, inbound coordinator / `clipboard:update` payloads are ignored (connection may stay up for other ops).
     */
    acceptInboundClipboardData?: boolean;
    /**
     * Comma/semicolon-separated peer ids that may send clipboard to this client. Empty = any sender (unless restricted elsewhere).
     */
    clipboardInboundAllowIds?: string;
    /**
     * Optional destinations for outbound clipboard from share-target / quick-send flows. When empty, uses
     * {@link clipboardBroadcastTargets} and route defaults.
     */
    clipboardShareDestinationIds?: string;
    /**
     * When true and {@link AppSettings.core.socket.accessToken} is set, inbound clipboard is accepted from any sender
     * (endpoint control token bypasses the inbound allow list on the client).
     */
    accessTokenBypassesClipboardAllowlist?: boolean;
    /** When true, allow contacts-related payloads from native/coordinator bridges (future). */
    acceptContactsBridgeData?: boolean;
    /**
     * When true, allow SMS-related payloads from coordinator bridges (desktop/protocol).
     * Forced false on Capacitor Android — no device SMS access.
     */
    acceptSmsBridgeData?: boolean;
    /** Start Java CWSP runtime after device boot (maps to `cwsp.autoStartOnBoot`). */
    autoStartOnBoot?: boolean;
    /** Keep foreground service / daemon for clipboard + share (maps to `cwsp.bridgeDaemonEnabled`). */
    bridgeDaemonEnabled?: boolean;
    /**
     * When true, Capacitor/Android Java listens on LAN `:8434` for hidden Control API
     * (`GET|POST /service/config` + PNA CORS) so public `/cwsp` can manage settings.
     * Default off. Auth: ecosystem token (`X-API-Key`) or generated control key.
     */
    allowControlApi?: boolean;
    /**
     * Outbound clipboard prompt mode (on local user copy).
     * - `auto`: share immediately; popup shows spoiler + optional Erase + Dismiss.
     * - `ask`:  hold share until Share; Dismiss / timeout → no share.
     * See `docs/superpowers/specs/2026-07-14-clipboard-prompt-popup-design.md`.
     */
    clipboardOutboundMode?: "auto" | "ask";
    /**
     * Inbound clipboard prompt mode (on remote/app clipboard change).
     * - `auto`: apply immediately; popup shows spoiler + optional Undo + Dismiss.
     * - `ask`:  hold apply until Accept; Dismiss / timeout → no apply.
     */
    clipboardInboundMode?: "auto" | "ask";
    /**
     * When true and outbound mode is `auto`, the share popup exposes an Erase
     * button that clears the local OS clipboard after share.
     */
    clipboardOutboundShowErase?: boolean;
    /**
     * When true and inbound mode is `auto`, the apply popup exposes an Undo
     * button that restores the previous local clipboard snapshot.
     */
    clipboardInboundShowUndo?: boolean;
    /**
     * Auto-dismiss delay for the clipboard prompt popup (ms).
     * WHY: on `ask` mode, timeout counts as Dismiss (no share / no apply).
     */
    clipboardPromptDismissMs?: number;
    /**
     * Capacitor APK update source picker:
     * - `wan` → https://45.147.121.152:8434
     * - `lan` → https://192.168.0.200:8434
     * - `relay` → core.endpointUrl
     */
    apkUpdateSource?: "wan" | "lan" | "relay";
    /**
     * Default destinations for files:offer / Open-with / share-target.
     * WHY: empty → destination picker (needDestinations). Same multi-value
     * list grammar as clipboardShareDestinationIds (L-196;L-210).
     */
    filesShareDestinationIds?: string;
    /**
     * Allow bare wildcard destinations (`*` / `all` / `broadcast`) on
     * files:offer. Default false — silent fleet-wide fan-out is dangerous.
     */
    filesAllowShareToAll?: boolean;
    /**
     * Outbound open-for-share mode (clipboard/picker ingress).
     * - `auto`: offer when destinations are non-empty
     * - `manual`: always show destination picker / Open for Share
     */
    filesOpenForShareMode?: "auto" | "manual";
    /**
     * Inbound files:offer accept policy.
     * - `ask` / `manual`: Accept/Decline prompt
     * - `auto`: accept immediately into landing dir
     */
    filesInboundMode?: "auto" | "ask";
    /**
     * Byte transport hint placed on outbound files:offer
     * (`auto` | `http` | `ws`). Receivers may still negotiate.
     */
    filesByteTransport?: "auto" | "http" | "ws" | "bluetooth";
    /**
     * Name → id overlay (`desk=L-110; pixel=L-210`) plus built-in fleet defaults.
     */
    deviceAliases?: string;
    /** Peer id → Classic Bluetooth MAC (`L-196=AA:BB:CC:DD:EE:FF`). */
    deviceBluetooth?: string;
    /** Listen/send clipboard and ≤2MiB files over RFCOMM. Default on. */
    bluetoothEnabled?: boolean;
    /**
     * Try Bluetooth before hub / peer `/ws`.
     * WHY: bypass gateway even when it is up (LTE desk-less / airplane-adjacent).
     */
    preferBluetooth?: boolean;
    /**
     * Where Capacitor lands received files after unpack (W4 export).
     * - `app`: keep under app-private files/incoming (default; not in system Files)
     * - `downloads`: MediaStore Downloads (user-visible)
     * - `saf`: persisted SAF tree URI in {@link filesIncomingDir}
     */
    filesLandingMode?: "app" | "downloads" | "saf";
    /**
     * Opaque SAF tree URI for landing when {@link filesLandingMode} is `saf`.
     * WHY: content:// tree grant — never a filesystem path.
     */
    filesIncomingDir?: string;
    /**
     * When true (default) and SAF URI is unset / mode asks, prompt SAF each receive.
     */
    filesAskDirEveryTime?: boolean;
    /**
     * Temp staging root for Open-with / share-target / inbound unpack.
     * - `app`: getFilesDir()/files (default, durable)
     * - `cache`: getCacheDir()/files (OS may purge)
     * - `external`: getExternalFilesDir()/files (sometimes under Android/data)
     */
    filesStagingRoot?: "app" | "cache" | "external";
    /**
     * Desktop (Neutralino / WebNative) absolute path for outgoing staging and the
     * published-blob store. Empty = `os.tmpdir()/cwsp-files`.
     * WHY: desktop has no SAF picker, so the path is typed in Settings — a RAMDisk
     * (`R:\cwsp`) is a legitimate target. Re-read before every files operation.
     */
    filesTempDir?: string;
    /**
     * Desktop absolute path where accepted (received) files land.
     * Empty = `os.tmpdir()/cwsp-files-in`. Same text-field contract as
     * {@link filesTempDir}; an unusable value falls back to the default.
     */
    filesDestDir?: string;
    /**
     * When false, inbound files:offer packets are ignored locally
     * (connection may stay up for clipboard / other ops).
     */
    acceptInboundFilesData?: boolean;
};

export type AppSettings = {
    core?: {
        mode?: CoreMode;
        endpointUrl?: string;
        /**
         * Associated client / device id for cwsp, endpoint, and (optionally) AirPad — env: CWS_ASSOCIATED_ID.
         */
        userId?: string;
        /**
         * Shared ecosystem token (identification + control).
         * WHY: UI exposes one field; mirrored onto {@link userKey} and {@link socket.accessToken} for wire/compat.
         * Env: CWS_ASSOCIATED_TOKEN / CWS_CLIENT_TOKEN.
         */
        ecosystemToken?: string;
        /**
         * Associated client token used to identify this device to the endpoint.
         * COMPAT: kept in sync with {@link ecosystemToken}. Env: CWS_ASSOCIATED_TOKEN.
         */
        userKey?: string;
        encrypt?: boolean;
        preferBackendSync?: boolean;
        ntpEnabled?: boolean;
        /** Instance id for cwsp / offline / multi-device (distinct from Airpad peer clientId). */
        appClientId?: string;
        /**
         * When true and AirPad’s own client-id field is empty, reuse {@link userId}.
         * NOTE: Auth uses {@link ecosystemToken} (mirrored to userKey + accessToken).
         */
        useCoreIdentityForAirPad?: boolean;
        /**
         * Hint for Electron/Capacitor/cwsp: allow self-signed TLS to the endpoint.
         * WebView `fetch` still follows platform certificate rules unless the shell applies this.
         */
        allowInsecureTls?: boolean;
        network?: {
            listenPortHttps?: number;
            listenPortHttp?: number;
            bridgeEnabled?: boolean;
            reconnectMs?: number;
            destinations?: string[];
        };
        socket?: {
            protocol?: CoreSocketProtocol;
            /** Optional default AirPad peer / route id (`L-…`). Empty is valid (hub, receive-only, or policy via allow lists + tokens). */
            routeTarget?: string;
            /** Optional AirPad self/client id override; when empty AirPad reuses `core.userId`. */
            selfId?: string;
            /**
             * Access / control token on the wire.
             * COMPAT: kept in sync with {@link ecosystemToken} (same shared ecosystem key).
             */
            accessToken?: string;
            /**
             * @deprecated Use {@link accessToken}. Still loaded when migrating stored settings.
             */
            airpadAuthToken?: string;
            /**
             * Optional token for future reverse-client / “frontend is server” flows (e.g. WS ACL when this peer accepts inbound control).
             * Distinct from {@link userKey} and {@link accessToken}.
             */
            clientAccessToken?: string;
            /**
             * When true, {@link userKey} is not required for endpoint-mode HTTP/AI calls if {@link accessToken}
             * is set (verified as endpoint control token on the server). WebSocket already omits identity tokens when empty.
             */
            allowAccessTokenWithoutUserKey?: boolean;
            transportMode?: CoreSocketTransportMode;
            transportSecret?: string;
            signingSecret?: string;
            /**
             * WebSocket / Engine.IO handshake `connectionType` (before gateway normalization to `first-order` when applicable).
             * @see runtime/cwsp/endpoint/SPECIFICATION-v2.md
             */
            connectionType?: string;
            /** Handshake `archetype` (e.g. `server-v2`). */
            archetype?: string;
            /**
             * Optional JSON object mirroring endpoint config-v2 `Protocols` (lane → roles). Reserved for future wire hints / tooling.
             */
            protocolLanesJson?: string;
        };
        interop?: {
            ipcProtocol?: "uniform" | "legacy";
            platformInterop?: boolean;
            preferNativeIpc?: boolean;
            preferNativeWebsocket?: boolean;
        };
        /** HTTPS :8434 and HTTP :8080 admin/control entry points for the CWS server. */
        admin?: {
            httpsOrigin?: string;
            httpOrigin?: string;
            path?: string;
        };
        ops?: {
            allowUnencrypted?: boolean;
            /** Direct peer HTTPS origin/host (Capacitor / AirPad routed mode). */
            directUrl?: string;
            httpTargets?: RemoteTarget[];
            wsTargets?: RemoteTarget[];
            syncTargets?: RemoteTarget[];
        };
    };
    shell?: ShellSettings;
    ai?: {
        apiKey?: string;
        baseUrl?: string;
        model?: string;
        customModel?: string;
        defaultReasoningEffort?: ReasoningEffort;
        defaultVerbosity?: ResponseVerbosity;
        maxOutputTokens?: number;
        contextTruncation?: ContextTruncation;
        promptCacheRetention?: PromptCacheRetention;
        maxToolCalls?: number;
        parallelToolCalls?: boolean;
        mcp?: MCPConfig[];
        /** COMPAT: unread leftover. Prompt flavor follows the ingress kind. */
        shareTargetMode?: "analyze" | "recognize";
        /** COMPAT: unread leftover. Does not override `processIngress.kinds`. */
        autoProcessShared?: boolean;
        /** Per-kind attach vs AI + clipboard for share-target / launch-queue / Capacitor. */
        processIngress?: ProcessIngressPolicy;
        customInstructions?: CustomInstruction[];
        activeInstructionId?: string;
        // Language and translation settings
        responseLanguage?: ResponseLanguage;
        translateResults?: boolean;
        // Graphics generation settings
        generateSvgGraphics?: boolean;
        // Request timeout settings (in seconds)
        requestTimeout?: {
            low?: number;    // Default: 60
            medium?: number; // Default: 300
            high?: number;   // Default: 900
        };
        maxRetries?: number; // Default: 2
    };
    webdav?: {
        url?: string;
        username?: string;
        password?: string;
        token?: string;
    };
    timeline?: {
        source?: string;
    };
    appearance?: {
        theme?: "light" | "dark" | "auto";
        fontSize?: "small" | "medium" | "large";
        color?: string;
        /** Seed picker. Empty / `auto` → platform default (launcher wallpaper, transfer Material You / OS wallpaper, CRX Speed Dial). */
        colorSource?: "auto" | "wallpaper" | "material-you" | "system-wallpaper" | "speed-dial" | "custom";
        markdown?: {
            customCss?: string;
            printCss?: string;
            extensions?: MarkdownExtensionRule[];
            preset?: MarkdownStylePreset;
            fontFamily?: MarkdownFontFamilyPreset;
            fontSizePx?: number;
            lineHeight?: number;
            contentMaxWidthPx?: number;
            printScale?: number;
            page?: {
                size?: MarkdownPageSize;
                orientation?: MarkdownPageOrientation;
                marginMm?: number;
            };
            modules?: MarkdownStyleModules;
            plugins?: MarkdownStylePlugins;
        };
    };
    speech?: {
        language?: SpeechRecognitionLanguage;
    };
    grid?: {
        columns?: number;
        rows?: number;
        shape?: GridShape;
        /** Default click action for new speed-dial tiles (`open-link` / `open-view`). */
        defaultAction?: string;
        /** Default open destination for link tiles (`inline` / `native-window` / `new-tab` / view sinks). */
        defaultOpenLinkTarget?:
            | "inline"
            | "native-window"
            | "new-tab"
            | "external-app"
            | "viewer"
            | "document"
            | "explorer"
            | "workcenter"
            | "transfer";
        /**
         * Bitmap zoom inside icon plates.
         * `compact` | `fit` | `fill` (adaptive ~1.28) | `zoom` | `max` | `ultra` | `extreme`
         */
        iconScale?: "compact" | "fit" | "fill" | "zoom" | "max" | "ultra" | "extreme";
        /** PWA/web shell: render sibling apps in frameless iframe windows instead of in-process views. */
        pwaIframe?: boolean;
        /** PWA/web shell: detach sibling windows via custom app-link protocol when available. */
        pwaDetachAppLink?: boolean;
    };
    /** Sidebar (speed-dial rails): how apps and views open. */
    sidebar?: {
        /** `auto` keeps app/PWA handoff; `window` opens separate windows (desktop/CRX); `embedded` opens in-shell. */
        openApps?: "auto" | "window" | "embedded";
        openViews?: "auto" | "window" | "embedded";
    };
    /** Per-view reader / editor preferences. */
    views?: {
        reader?: {
            zoomPercent?: number;
            wrapLongLines?: boolean;
            /** How binary images open in CWSP-document: rendered preview or hex editor. */
            imageDefaultMode?: "preview" | "hex";
            /** Default text encoding for CWSP-document text editor / hex text preview. */
            textEncoding?: "auto" | "utf-8" | "latin1" | "windows-1251";
            /** HTML inputmode for CWSP-document raw text editor. Empty = device default. */
            inputMode?: "" | "none" | "text" | "decimal" | "numeric" | "tel" | "search" | "email" | "url";
        };
    };
    /**
     * Where files go on open / share / launch-queue, per surface and kind.
     * @see open-policy.ts
     */
    openPolicy?: OpenPolicy;
    /**
     * Per-host Open & share. Capacitor / CRX / PWA / Web do not share one blob.
     * `openPolicy` is the resolved slice for the current host.
     */
    openPolicyByHost?: OpenPolicyByHost;
    /** App Menu icon list (CWSP-shell). */
    appMenu?: {
        sortBy?: "name" | "installed" | "updated" | "color" | "category" | "package";
        sortDir?: "asc" | "desc";
    };
    /** Explorer file list. */
    explorer?: {
        sortBy?: "name" | "date" | "type" | "size" | "kind";
        sortDir?: "asc" | "desc";
        foldersFirst?: boolean;
        showHidden?: boolean;
    };
};

export const DEFAULT_SETTINGS: AppSettings = {
    core: {
        mode: "native",
        endpointUrl: "https://localhost:8434",
        userId: "",
        ecosystemToken: "",
        userKey: "",
        encrypt: false,
        preferBackendSync: true,
        ntpEnabled: true,
        appClientId: "",
        useCoreIdentityForAirPad: true,
        allowInsecureTls: false,
        network: {
            listenPortHttps: 8434,
            listenPortHttp: 8080,
            bridgeEnabled: true,
            reconnectMs: 3000,
            destinations: []
        },
        socket: {
            protocol: "auto",
            routeTarget: "",
            selfId: "",
            accessToken: "",
            clientAccessToken: "",
            allowAccessTokenWithoutUserKey: false,
            transportMode: "plaintext",
            transportSecret: "",
            signingSecret: "",
            connectionType: "",
            archetype: "",
            protocolLanesJson: ""
        },
        interop: {
            ipcProtocol: "uniform",
            platformInterop: true,
            preferNativeIpc: true,
            preferNativeWebsocket: true
        },
        admin: {
            httpsOrigin: "https://localhost:8434",
            httpOrigin: "https://localhost:8080",
            path: "/"
        },
        ops: {
            allowUnencrypted: false,
            directUrl: "",
            httpTargets: [],
            wsTargets: [],
            syncTargets: []
        }
    },
    shell: {
        localHubUrl: "",
        preferNativeWebsocket: true,
        maintainHubSocketConnection: false,
        enableRemoteClipboardBridge: true,
        applyRemoteClipboardToDevice: true,
        pushLocalClipboardToLan: false,
        clipboardPushIntervalMs: 2000,
        clipboardBroadcastTargets: "",
        enableNativeSms: false,
        enableNativeContacts: true,
        acceptInboundClipboardData: true,
        clipboardInboundAllowIds: "",
        clipboardShareDestinationIds: "",
        accessTokenBypassesClipboardAllowlist: false,
        acceptContactsBridgeData: false,
        acceptSmsBridgeData: false,
        autoStartOnBoot: true,
        bridgeDaemonEnabled: true,
        allowControlApi: false,
        // WHY: Capacitor/Android Accept heads-up needs ask; desk Neutralino can still
        // switch to auto in Settings. Aligns with Configure.java Android defaults.
        clipboardOutboundMode: "ask",
        clipboardInboundMode: "ask",
        clipboardOutboundShowErase: true,
        clipboardInboundShowUndo: true,
        clipboardPromptDismissMs: 10000,
        // WHY: files-transfer W5 settings — safe defaults (no wildcard fan-out).
        filesShareDestinationIds: "",
        filesAllowShareToAll: false,
        filesOpenForShareMode: "auto",
        filesInboundMode: "ask",
        filesByteTransport: "auto",
        deviceAliases: "",
        deviceBluetooth: "",
        bluetoothEnabled: true,
        preferBluetooth: false,
        filesLandingMode: "app",
        filesIncomingDir: "",
        filesAskDirEveryTime: true,
        filesStagingRoot: "app",
        filesTempDir: "",
        filesDestDir: "",
        acceptInboundFilesData: true
    },
    ai: {
        apiKey: "",
        baseUrl: "",
        model: "gpt-6-luna",
        customModel: "",
        defaultReasoningEffort: "medium",
        defaultVerbosity: "medium",
        maxOutputTokens: 400000,
        contextTruncation: "disabled",
        promptCacheRetention: "in-memory",
        maxToolCalls: 8,
        parallelToolCalls: true,
        mcp: [],
        processIngress: {
            autoProcess: true,
            backgroundClipboard: true,
            kinds: {
                markdown: { mode: "process", instructionId: "", copyToClipboard: true },
                text: { mode: "process", instructionId: "", copyToClipboard: true },
                document: { mode: "process", instructionId: "", copyToClipboard: true },
                image: { mode: "process", instructionId: "", copyToClipboard: true },
                url: { mode: "process", instructionId: "", copyToClipboard: true },
                other: { mode: "attach", instructionId: "", copyToClipboard: false }
            }
        },
        customInstructions: [],
        activeInstructionId: "",
        responseLanguage: "auto",
        translateResults: false,
        generateSvgGraphics: false,
        requestTimeout: {
            low: 60,      // 1 minute
            medium: 300,  // 5 minutes
            high: 900     // 15 minutes
        },
        maxRetries: 2
    },
    webdav: {
        url: "https://localhost:8434",
        username: "",
        password: "",
        token: ""
    },
    timeline: {
        source: ""
    },
    appearance: {
        theme: "auto",
        fontSize: "medium",
        color: "",
        colorSource: "auto",
        markdown: {
            customCss: "",
            printCss: "",
            extensions: [],
            preset: "default",
            fontFamily: "system",
            fontSizePx: 16,
            lineHeight: 1.7,
            contentMaxWidthPx: 860,
            printScale: 1,
            page: {
                size: "auto",
                orientation: "portrait",
                marginMm: 12
            },
            modules: {
                typography: true,
                lists: true,
                tables: true,
                codeBlocks: true,
                blockquotes: true,
                media: true,
                printBreaks: true
            },
            plugins: {
                smartTypography: false,
                softBreaksAsBr: false,
                externalLinksNewTab: true
            }
        }
    },
    speech: {
        language: defaultSpeechLanguage()
    },
    grid: {
        columns: 4,
        rows: 8,
        shape: "squircle",
        defaultAction: "open-link",
        defaultOpenLinkTarget: "inline",
        iconScale: "fill"
    },
    sidebar: {
        openApps: "auto",
        openViews: "auto"
    },
    views: {
        reader: {
            zoomPercent: 100,
            wrapLongLines: false,
            imageDefaultMode: "preview",
            textEncoding: "auto",
            inputMode: ""
        }
    },
    openPolicy: DEFAULT_OPEN_POLICY,
    openPolicyByHost: {},
    appMenu: {
        sortBy: "name",
        sortDir: "asc"
    },
    explorer: {
        sortBy: "name",
        sortDir: "asc",
        foldersFirst: true,
        showHidden: false
    }
};

/** Resolve the single shared ecosystem token from any legacy field. */
export const resolveEcosystemToken = (settings: AppSettings | null | undefined): string => {
    const core = settings?.core;
    if (!core) return "";
    const eco = String(core.ecosystemToken || "").trim();
    if (eco) return eco;
    const userKey = String(core.userKey || "").trim();
    if (userKey) return userKey;
    return String(core.socket?.accessToken || core.socket?.airpadAuthToken || "").trim();
};

/**
 * Mirror ecosystem token onto userKey + socket.accessToken for wire/compat.
 * INVARIANT: after this, ecosystemToken === userKey === accessToken (when non-empty).
 */
export const normalizeEcosystemToken = (settings: AppSettings): string => {
    if (!settings.core) settings.core = {};
    const token = resolveEcosystemToken(settings);
    settings.core.ecosystemToken = token;
    settings.core.userKey = token;
    settings.core.socket = { ...(settings.core.socket || {}), accessToken: token };
    return token;
};

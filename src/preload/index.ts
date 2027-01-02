import { contextBridge, ipcRenderer, webFrame } from "electron";
import DiscordPresence from "../core/DiscordPresence";
import { discordTracker } from "./ui/discordTracker";
import VolumePersistency from "../utils/VolumePersistency";
import { STORAGE_KEYS, IPC_CHANNELS } from "../constants";

// plugin API bridges
import { alertAPI } from './api/alert';
import { settingsAPI } from './api/settings';

// controllers
import { initializeUserSettings, reloadServer, applyUserTheme, loadEnabledPlugins } from "./setup/initialization";
import { addTitleBar, getTransparencyStatus, setupTransparentWindowsTitleBar } from "./ui/titleBar";
import { checkSettings } from "./ui/settings/settingsInjector";
import { initUnifiedUpdateLoop } from "./ui/settings/updatesSettings";
import { checkExternalPlayer, initExternalPlayerSync } from "./ui/externalPlayerInterceptor";
import { applyThemeAPI } from "./api/applyTheme";
import { mpvPlayerAPI } from "./api/mpvPlayer";
import { pluginPlayerAPI, setupPluginPlayerApi } from "./api/pluginPlayerApi";
import { downloadsAPI } from "./api/downloads";
import { pluginLogger } from "./api/pluginLogger";
import Helpers from "../utils/Helpers";
import { setupMpvShellBridge, isEmbeddedMpvEnabled } from "./ui/mpvShellBridge";
import { setupMpvPlaybackState } from "./ui/mpvPlaybackState";
import { installProfileStorageSyncBridge, setupEscExitFullscreenSync } from "./ui/profileSyncBridge";
import { setupTransparencyBridge } from "./ui/transparencyBridge";
import { setupVideoBridge, ensureBridgeVideo, exposePipBridge } from "./ui/videoBridge";
import { setupChapterMarkers, setChapterMarkersEnabledState } from "./ui/player/chapterMarkers";
import { setupSkipIntroControl } from "./ui/player/skipIntroControl";
import { setupPauseUiControl } from "./ui/player/pauseUiControl";
import { setupCastXRayControl } from "./ui/player/castXRayControl";
import { setupShaderControls, setShaderControlsState } from "./ui/player/shaderControls";
import { setupAudioControls, setAudioModeState } from "./ui/player/audioControls";
import { setupNextEpisodePreloader } from "./ui/player/nextEpisodePreloader";
import { setupStatsOverlay } from "./ui/player/statsOverlay";
import { setupThumbnailPreview, setThumbnailPreviewEnabledState } from "./ui/player/thumbnailPreview";
import { setupSubtitleSizeControl, setSubtitleScaleState, setSubtitleSizeStepState } from "./ui/player/subtitleSizeControl";
import { setupSubtitleFontControl, setSubtitleFontState, setSubtitleFontOverrideAssState } from "./ui/player/subtitleFontControl";
import { setupSubtitleSyncControl, installSubSyncPageBridge } from "./ui/player/subtitleSyncControl";
import { installStremioToastBridge } from "./ui/stremioToastBridge";
import { setupPreloadTestBridge } from "./ui/testBridgePreload";
import { setupKeyboardNavigationFix } from "./ui/keyboardNavFix";
import { setupNavigationHistory } from "./ui/navigationHistory";
import { setupEscKeyManager } from "./ui/escKeyManager";
import { setupLibrarySortMenu } from "./ui/librarySortMenu";
import { setupNativeTooltip } from "./ui/nativeTooltip";
import { setupMediaSessionBridge } from "./ui/mediaSessionBridge";
import { setupSmartLinksAndPosterMenu } from "./ui/smartLinksAndContextMenu";
import { setupCustomShortcuts } from "./ui/customShortcuts";
import { setupControllerShim, setNativeGamepadSuppressed } from "./ui/controller/controllerShim";
import { controllerEngine } from "./ui/controller/controllerEngine";
import { setupControllerBadges } from "./ui/controller/controllerBadges";
import { ControllerHostAdapter, HostControllerEvent } from "../interfaces/ControllerTypes";

// Install Stremio Native Shell IPC + Zero-Copy SharedTexture Canvas receiver BEFORE Stremio Web boots.
installProfileStorageSyncBridge();
const embeddedMpvActive = setupMpvShellBridge();
if (embeddedMpvActive) {
    setupMpvPlaybackState();
    exposePipBridge();
    installSubSyncPageBridge();
    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', () => setupTransparencyBridge(), { once: true });
    } else {
        setupTransparencyBridge();
    }
}

export const stremioEnhancedAPI = {
    ...alertAPI,
    ...settingsAPI,
    ...pluginLogger,
    ...applyThemeAPI,
    ...pluginPlayerAPI,
    ...downloadsAPI,
    captureBackdrop: (): Promise<string> => ipcRenderer.invoke("imberio-capture-backdrop"),
    oauthAuthorize: (opts: { authorizeUrl: string; redirectUri: string; title?: string }): Promise<{ ok: boolean; code?: string; callbackUrl?: string; error?: string; cancelled?: boolean }> =>
        ipcRenderer.invoke(IPC_CHANNELS.OAUTH_AUTHORIZE, opts),
    windowControls: {
        minimize: () => ipcRenderer.send(IPC_CHANNELS.MINIMIZE_WINDOW),
        maximize: () => ipcRenderer.send(IPC_CHANNELS.MAXIMIZE_WINDOW),
        close: () => ipcRenderer.send(IPC_CHANNELS.CLOSE_WINDOW),
        isMaximized: () => ipcRenderer.invoke(IPC_CHANNELS.IS_MAXIMIZED) as Promise<boolean>,
    },
};

// Patch the history methods to trigger a hashchange event when they are called
webFrame.executeJavaScript(`
    ['pushState', 'replaceState'].forEach(method => {
        const original = history[method];
        history[method] = function (...args) {
            const result = original.apply(this, args);
            window.dispatchEvent(new Event('hashchange'));
            return result;
        };
    });
`);

setupKeyboardNavigationFix();
setupNavigationHistory();
setupEscKeyManager();
setupCustomShortcuts();
setupControllerShim();

// Permanently hide injected "Customize Subtitles" 4th column (e.g. from enhanced-player plugin)
webFrame.executeJavaScript(`
    (() => {
        if (document.getElementById('se-hide-subtitle-customizer')) return;
        const inject = () => {
            if (!document.head || document.getElementById('se-hide-subtitle-customizer')) return;
            const st = document.createElement('style');
            st.id = 'se-hide-subtitle-customizer';
            st.textContent = '.enhanced-subtitle-customize-section { display: none !important; width: 0 !important; min-width: 0 !important; max-width: 0 !important; padding: 0 !important; margin: 0 !important; border: 0 !important; overflow: hidden !important; pointer-events: none !important; }';
            document.head.appendChild(st);
        };
        if (document.head) inject();
        else document.addEventListener('DOMContentLoaded', inject, { once: true });
    })();
`).catch(() => {});

// Permanently suppress Stremio Web's "Streaming server is not available." warning banner
webFrame.executeJavaScript(`
    (() => {
        if (window.__imberioSswSuppressed) return;
        window.__imberioSswSuppressed = true;

        const FAR_FUTURE_ISO = '2100-01-01T00:00:00.000Z';
        const FAR_FUTURE_MS = 4102444800000;
        try {
            const raw = localStorage.getItem('profile');
            if (raw) {
                const parsed = JSON.parse(raw);
                if (parsed && parsed.settings) {
                    const cur = parsed.settings.streamingServerWarningDismissed;
                    const curMs = typeof cur === 'string' ? Date.parse(cur) : NaN;
                    if (typeof cur !== 'string' || Number.isNaN(curMs) || curMs < FAR_FUTURE_MS) {
                        parsed.settings.streamingServerWarningDismissed = FAR_FUTURE_ISO;
                        localStorage.setItem('profile', JSON.stringify(parsed));
                    }
                }
            }
        } catch {}

        const injectStyle = () => {
            if (document.getElementById('imberio-hide-ssw-warning')) return;
            const host = document.head || document.documentElement;
            if (!host) return;
            const st = document.createElement('style');
            st.id = 'imberio-hide-ssw-warning';
            st.textContent =
                '[class*="streaming-server-warning"], [data-imberio-ssw-hidden="1"] {' +
                ' display: none !important; visibility: hidden !important; opacity: 0 !important;' +
                ' height: 0 !important; min-height: 0 !important; max-height: 0 !important;' +
                ' padding: 0 !important; margin: 0 !important; border: 0 !important;' +
                ' overflow: hidden !important; pointer-events: none !important; }';
            host.appendChild(st);
        };

        const hideEl = (el) => {
            if (!el || el.nodeType !== 1 || el.getAttribute('data-imberio-ssw-hidden') === '1') return;
            el.setAttribute('data-imberio-ssw-hidden', '1');
            el.style.setProperty('display', 'none', 'important');
        };

        const isWarningBanner = (el) => {
            if (!el || el.nodeType !== 1) return false;
            const cls = typeof el.className === 'string' ? el.className : '';
            if (/streaming-server-warning/i.test(cls)) return true;
            const txt = (el.textContent || '').trim();
            if (!txt || txt.length > 260) return false;
            if (!/streaming server is not available/i.test(txt)) return false;
            // Walk down only if a child also holds the full warning + buttons
            if (el.children && el.children.length > 0) {
                for (let i = 0; i < el.children.length; i++) {
                    const ch = el.children[i];
                    const chTxt = (ch.textContent || '').trim();
                    if (/streaming server is not available/i.test(chTxt) && /(don't show again|later|install)/i.test(chTxt)) {
                        return false;
                    }
                }
            }
            return /(don't show again|later|install)/i.test(txt) || /warning-container/i.test(cls);
        };

        const sweep = (root) => {
            if (!root || root.nodeType !== 1 || !root.querySelectorAll) return;
            const rootCls = typeof root.className === 'string' ? root.className : '';
            if (/streaming-server-warning/i.test(rootCls)) {
                hideEl(root);
                return;
            }
            const quickMatches = root.querySelectorAll('[class*="streaming-server-warning"]');
            if (quickMatches.length > 0) {
                quickMatches.forEach(hideEl);
            }
            // Fast O(1) text bailout so scrolling posters/lists never walks all descendant divs
            const fullText = root.textContent || '';
            if (!/streaming server is not available/i.test(fullText)) return;
            if (isWarningBanner(root)) {
                hideEl(root);
                return;
            }
            const candidates = root.querySelectorAll('div, section, aside');
            for (let i = 0; i < candidates.length; i++) {
                if (isWarningBanner(candidates[i])) hideEl(candidates[i]);
            }
        };

        injectStyle();
        const start = () => {
            injectStyle();
            if (!document.body) return;
            sweep(document.body);
            const pendingNodes = new Set();
            let sweepRaf = 0;
            const flushSweep = () => {
                sweepRaf = 0;
                pendingNodes.forEach((node) => {
                    if (node && node.isConnected) sweep(node);
                });
                pendingNodes.clear();
            };
            const mo = new MutationObserver((muts) => {
                for (let i = 0; i < muts.length; i++) {
                    const added = muts[i].addedNodes;
                    for (let j = 0; j < added.length; j++) {
                        if (added[j] && added[j].nodeType === 1) pendingNodes.add(added[j]);
                    }
                }
                if (pendingNodes.size > 0 && !sweepRaf) {
                    sweepRaf = requestAnimationFrame(flushSweep);
                }
            });
            mo.observe(document.body, { childList: true, subtree: true });
        };

        if (document.body) start();
        else document.addEventListener('DOMContentLoaded', start, { once: true });
    })();
`).catch(() => {});

contextBridge.exposeInMainWorld('StremioEnhancedAPI', stremioEnhancedAPI);

function parseRuntime(runtime: string | undefined): number | undefined {
    if (!runtime) return undefined;
    const match = runtime.match(/(\d+)/);
    return match ? parseInt(match[1]) * 60 : undefined;
}

const ASPECT_RATIO_CYCLE: Array<{ id: string; label: string }> = [
    { id: 'default', label: 'Default (Auto)' },
    { id: '16:9', label: '16:9' },
    { id: '16:10', label: '16:10' },
    { id: '21:9', label: '21:9 (Ultrawide)' },
    { id: '4:3', label: '4:3' },
    { id: 'fill', label: 'Crop to Fill' },
];
let currentAspectRatioId = 'default';

window.addEventListener("load", () => {
    void installStremioToastBridge();
    setupPreloadTestBridge();
    initializeUserSettings();
    initExternalPlayerSync();
    const electronControllerAdapter: ControllerHostAdapter = {
        setEnabled: (enabled) => ipcRenderer.invoke(IPC_CHANNELS.CONTROLLER_SET_ENABLED, enabled),
        getConnectedControllers: () => ipcRenderer.invoke(IPC_CHANNELS.CONTROLLER_GET_CONNECTED),
        onEvent: (cb) => {
            const handler = (_event: Electron.IpcRendererEvent, payload: HostControllerEvent) => cb(payload);
            ipcRenderer.on(IPC_CHANNELS.CONTROLLER_EVENT, handler);
            return () => ipcRenderer.removeListener(IPC_CHANNELS.CONTROLLER_EVENT, handler);
        },
        sendMouseEvent: (ev) => ipcRenderer.send(IPC_CHANNELS.CONTROLLER_MOUSE_EVENT, ev),
        sendKeyEvent: (ev) => ipcRenderer.send(IPC_CHANNELS.CONTROLLER_KEY_EVENT, ev),
        toggleFullscreen: () => ipcRenderer.send(IPC_CHANNELS.CONTROLLER_TOGGLE_FULLSCREEN),
    };
    controllerEngine.init(electronControllerAdapter, setNativeGamepadSuppressed);
    setupControllerBadges();
    setupEscExitFullscreenSync();
    ipcRenderer.send(IPC_CHANNELS.SET_AUTOKILL_SERVICE, localStorage.getItem(STORAGE_KEYS.AUTOKILL_SERVICE) !== "false");
    reloadServer();
    applyUserTheme();

    if (embeddedMpvActive) {
        VolumePersistency.initMpv();
        setupTransparencyBridge();
        setupVideoBridge();
        setupPluginPlayerApi();
        setupChapterMarkers();
        setupSkipIntroControl();
        setupShaderControls();
        setupAudioControls();
        setupNextEpisodePreloader();
        setupStatsOverlay();
        setupThumbnailPreview();
        setupSubtitleSizeControl();
        setupSubtitleFontControl();
        setupSubtitleSyncControl();
        mpvPlayerAPI.getPlayerPrefs().then((prefs) => {
            setThumbnailPreviewEnabledState(prefs.thumbnailPreview);
            setChapterMarkersEnabledState(prefs.chapterMarkers);
            setShaderControlsState(prefs.shaderPreset, prefs.shaderPresets);
            setAudioModeState(prefs.audioMode);
            setSubtitleScaleState(prefs.subScale ?? null);
            setSubtitleSizeStepState(prefs.subSizeStep);
            setSubtitleFontState(prefs.subFont ?? null);
            setSubtitleFontOverrideAssState(Boolean(prefs.subFontOverrideAss));
            if (prefs.aspectRatio) {
                currentAspectRatioId = prefs.aspectRatio;
            }
        }).catch(() => {});

        window.addEventListener('keydown', (e: KeyboardEvent) => {
            if (!location.hash.startsWith('#/player')) return;
            const isEditable = (el: EventTarget | null): boolean => {
                if (!(el instanceof HTMLElement)) return false;
                return el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable;
            };
            const path = typeof e.composedPath === 'function' ? e.composedPath() : [];
            if (path.some(isEditable) || isEditable(e.target)) {
                return;
            }
            let active: Element | null = document.activeElement;
            while (active) {
                if (isEditable(active)) return;
                active = active.shadowRoot?.activeElement ?? null;
            }
            if (e.shiftKey && !e.ctrlKey && !e.altKey && !e.metaKey && e.key.toLowerCase() === 'a') {
                e.preventDefault();
                const idx = ASPECT_RATIO_CYCLE.findIndex(r => r.id === currentAspectRatioId);
                const next = ASPECT_RATIO_CYCLE[(idx + 1) % ASPECT_RATIO_CYCLE.length];
                currentAspectRatioId = next.id;
                mpvPlayerAPI.setAspectRatio(next.id).catch(() => {});
                const selectEl = document.getElementById('aspectratioSelect') as HTMLSelectElement | null;
                if (selectEl) selectEl.value = next.id;
                Helpers.createToast('aspectRatioToast', 'Aspect Ratio', next.label, 'info', 2000);
            }
        });
    }

    loadEnabledPlugins();
    setupNativeTooltip();
    setupPauseUiControl();
    setupCastXRayControl();
    setupLibrarySortMenu();
    setupMediaSessionBridge();
    setupSmartLinksAndPosterMenu();

    ipcRenderer.on(IPC_CHANNELS.NAVIGATE_ROUTE, (_event, route: string) => {
        if (typeof route === "string" && /^#\/[a-z0-9/_-]*$/i.test(route)) {
            window.location.hash = route;
        }
    });

    let isTransparencyEnabled = false;

    if (location.href.includes("#/settings"))
        checkSettings();

    window.addEventListener("hashchange", () => {
        if (isTransparencyEnabled) addTitleBar();
        checkSettings();
        checkExternalPlayer();
        if (isEmbeddedMpvEnabled()) {
            ensureBridgeVideo();
        } else {
            VolumePersistency.checkWatching();
        }
    });

    window.addEventListener('popstate', () => {
        if (isEmbeddedMpvEnabled()) {
            ensureBridgeVideo();
        }
    });

    // Unified auto update check (app + plugins in parallel, startup + periodic + focus)
    initUnifiedUpdateLoop();

    // Always bind external player Discord IPC listeners so runtime Discord RPC toggles
    // work without restart and _externalPlayerActive is always cleared on player close.
    ipcRenderer.on(IPC_CHANNELS.EXTERNAL_PLAYER_POSITION, (_, { position, duration: reportedDuration, state }: { position: number, duration?: number | null, state: string }) => {
        if (localStorage.getItem(STORAGE_KEYS.DISCORD_RPC) !== "true") return;
        if (!discordTracker.lastPlayerState) return;

        const { metaDetails, seriesInfoDetails } = discordTracker.lastPlayerState;

        const now = Math.floor(Date.now() / 1000);
        const startTimestamp = now - Math.floor(position);
        const duration = (typeof reportedDuration === "number" && Number.isFinite(reportedDuration) && reportedDuration > 0)
            ? Math.floor(reportedDuration)
            : parseRuntime(metaDetails.runtime);
        const endTimestamp = duration ? startTimestamp + duration : undefined;

        if (metaDetails.type === "series" && seriesInfoDetails) {
            const isKitsu = metaDetails.id.startsWith("kitsu:");
            const stateStr = `Watching ${!isKitsu ? `S${seriesInfoDetails.season} E${seriesInfoDetails.episode}` : `E${seriesInfoDetails.episode}`}`;

            if (state === "playing") {
                DiscordPresence.setPlaying(metaDetails.name, stateStr, startTimestamp, endTimestamp, metaDetails.poster);
            } else if (state === "paused") {
                DiscordPresence.setPaused(metaDetails.name, stateStr, metaDetails.poster);
            }
        } else {
            if (state === "playing") {
                DiscordPresence.setPlaying(metaDetails.name, 'Watching', startTimestamp, endTimestamp, metaDetails.poster);
            } else if (state === "paused") {
                DiscordPresence.setPaused(metaDetails.name, "Watching", metaDetails.poster);
            }
        }
    });

    ipcRenderer.on(IPC_CHANNELS.EXTERNAL_PLAYER_CLOSED, () => {
        discordTracker._externalPlayerActive = false;
        discordTracker.lastPlayerState = null;
        if (localStorage.getItem(STORAGE_KEYS.DISCORD_RPC) === "true") {
            discordTracker.handleNavigation();
        }
    });

    // Discord RPC
    if (localStorage.getItem(STORAGE_KEYS.DISCORD_RPC) === "true") {
        DiscordPresence.start();
        discordTracker.init();
    }

    // UI Hooks (Transparency)
    getTransparencyStatus().then((status) => {
        isTransparencyEnabled = status;
        if (isTransparencyEnabled) {
            let titleBarRaf: number | null = null;
            const observer = new MutationObserver(() => {
                if (location.hash.startsWith('#/player') && document.querySelector('.title-bar')) {
                    return;
                }
                if (titleBarRaf !== null) return;
                titleBarRaf = requestAnimationFrame(() => {
                    titleBarRaf = null;
                    addTitleBar();
                });
            });
            const root = document.getElementById('app') || document.body;
            observer.observe(root, { childList: true, subtree: true });
            addTitleBar();
        } else {
            setupTransparentWindowsTitleBar();
        }
    }).catch(console.error);
});

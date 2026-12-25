import { readdirSync, existsSync } from "fs";
import { basename, join } from "path";
import { pathToFileURL } from "url";
import properties from "../../core/Properties";
import ModManager from "../../core/ModManager";
import Helpers from "../../utils/Helpers";
import logger from "../../utils/logger";
import { STORAGE_KEYS, FILE_EXTENSIONS, TIMEOUTS } from "../../constants";
import { modController } from "../ui/mod/modController";
import { openPluginsModal } from "../ui/mod/pluginsModal";
import { setupRouteModals, isPopupPanelsEnabled } from "../ui/mod/routeModal";
import { setupPluginUpdateBadge } from "../ui/mod/pluginUpdateBadge";
import { getPluginIcon } from "../../utils/icons";

export function initializeUserSettings(): void {
    const defaults: Record<string, string> = {
        [STORAGE_KEYS.ENABLED_PLUGINS]: "[]",
        [STORAGE_KEYS.CHECK_UPDATES_ON_STARTUP]: "true",
        [STORAGE_KEYS.DISCORD_RPC]: "false",
        [STORAGE_KEYS.AUTOKILL_SERVICE]: "true",
    };
    
    for (const [key, defaultValue] of Object.entries(defaults)) {
        if (!localStorage.getItem(key)) {
            localStorage.setItem(key, defaultValue);
        }
    }
}

export function reloadServer(): void {
    setTimeout(() => {
        Helpers._eval(`core.dispatch({ action: 'StreamingServer', args: { action: 'Reload' } });`);
        logger.info("Stremio streaming server reloaded.");
    }, TIMEOUTS.SERVER_RELOAD_DELAY);
}

export function applyUserTheme(): void {
    const currentTheme = localStorage.getItem(STORAGE_KEYS.CURRENT_THEME);
    
    if (!currentTheme || currentTheme === "Default") {
        localStorage.setItem(STORAGE_KEYS.CURRENT_THEME, "Default");
        return;
    }
    
    const themePath = join(properties.themesPath, currentTheme);
    
    if (!existsSync(themePath)) {
        localStorage.setItem(STORAGE_KEYS.CURRENT_THEME, "Default");
        return;
    }
    
    document.getElementById("activeTheme")?.remove();
    const themeElement = document.createElement('link');
    themeElement.setAttribute("id", "activeTheme");
    themeElement.setAttribute("rel", "stylesheet");
    themeElement.setAttribute("href", pathToFileURL(themePath).toString());
    document.head.appendChild(themeElement);
}

export function loadEnabledPlugins(): void {
    let pluginsToLoad: string[] = [];
    if (existsSync(properties.pluginsPath)) {
        try {
            pluginsToLoad = readdirSync(properties.pluginsPath)
                .filter(fileName => fileName.endsWith(FILE_EXTENSIONS.PLUGIN));
        } catch {
            pluginsToLoad = [];
        }
    }

    let enabledPlugins: string[] = [];
    try {
        const parsed = JSON.parse(localStorage.getItem(STORAGE_KEYS.ENABLED_PLUGINS) || "[]");
        if (Array.isArray(parsed)) enabledPlugins = parsed;
    } catch {
        enabledPlugins = [];
    }

    pluginsToLoad.forEach(plugin => {
        if (enabledPlugins.includes(plugin)) {
            modController.loadPlugin(plugin);
        }
    });

    // Install missing @default true plugins on first launch (never silently auto-update installed plugins)
    void syncMissingDefaultHubPlugins(true);
    setupAccountMenuPluginsShortcut();
    setupRouteModals();
    setupPluginUpdateBadge();
}

let accountMenuObserverStarted = false;

function injectAccountMenuPluginsItem(): void {
    if (document.getElementById("imberio-menu-plugins")) return;

    const candidates = document.querySelectorAll<HTMLAnchorElement>('a[href="#/addons"]');
    for (const el of candidates) {
        if (el.closest('[class*="vertical-nav-bar"]')) continue;
        const text = (el.textContent || "").trim();
        if (text !== "Addons") continue;

        const parent = el.parentElement;
        if (!parent) continue;

        // Confirm this is the top-right account dropdown menu (contains Settings & Play URL/Magnet link)
        let menuRoot: HTMLElement | null = parent;
        let isAccountDropdown = false;
        for (let depth = 0; depth < 4 && menuRoot; depth++, menuRoot = menuRoot.parentElement) {
            const fullText = menuRoot.textContent || "";
            if (fullText.includes("Settings") && (fullText.includes("Play URL") || fullText.includes("Switch Profile") || fullText.includes("Log out"))) {
                isAccountDropdown = true;
                break;
            }
        }
        if (!isAccountDropdown) continue;

        const pluginsEl = el.cloneNode(true) as HTMLAnchorElement;
        pluginsEl.id = "imberio-menu-plugins";
        pluginsEl.setAttribute("href", "#");
        pluginsEl.setAttribute("title", "Plugins");

        const origSvg = pluginsEl.querySelector("svg");
        if (origSvg) {
            const origClass = origSvg.getAttribute("class") || "";
            const wrap = document.createElement("div");
            wrap.innerHTML = getPluginIcon().trim();
            const nextSvg = wrap.querySelector("svg");
            if (nextSvg) {
                if (origClass) nextSvg.setAttribute("class", origClass);
                origSvg.replaceWith(nextSvg);
            }
        }

        let replacedLabel = false;
        const walker = document.createTreeWalker(pluginsEl, NodeFilter.SHOW_TEXT);
        let node: Node | null;
        while ((node = walker.nextNode())) {
            if ((node.textContent || "").trim()) {
                node.textContent = "Plugins";
                replacedLabel = true;
                break;
            }
        }
        if (!replacedLabel) pluginsEl.appendChild(document.createTextNode("Plugins"));

        pluginsEl.addEventListener("click", (e) => {
            e.preventDefault();
            e.stopPropagation();
            // Close the account dropdown smoothly
            document.body.dispatchEvent(new MouseEvent("mousedown", { bubbles: true }));
            document.body.click();
            // Open standalone Plugins popup when Popup Panels plugin is enabled, otherwise default Settings -> Plugins
            if (isPopupPanelsEnabled()) {
                openPluginsModal();
            } else {
                location.hash = "#/settings/enhanced/plugins";
            }
        });

        parent.insertBefore(pluginsEl, el);
        return;
    }
}

function setupAccountMenuPluginsShortcut(): void {
    if (accountMenuObserverStarted) return;
    accountMenuObserverStarted = true;
    const run = () => {
        try { injectAccountMenuPluginsItem(); } catch { /* ignore */ }
    };
    run();
    const obs = new MutationObserver(run);
    if (document.body) {
        obs.observe(document.body, { childList: true, subtree: true });
    } else {
        window.addEventListener("DOMContentLoaded", () => {
            run();
            if (document.body) obs.observe(document.body, { childList: true, subtree: true });
        }, { once: true });
    }
}

export async function syncMissingDefaultHubPlugins(loadImmediately = true): Promise<string[]> {
    const installedNames: string[] = [];
    try {
        const hub = await ModManager.fetchCustomHubMods();
        const plugins = Array.isArray(hub.plugins)
            ? (hub.plugins as Array<{ name?: string; version?: string; download?: string; default?: boolean }>)
            : [];
        if (plugins.length === 0) return installedNames;

        let dismissed: string[] = [];
        try {
            const raw = JSON.parse(localStorage.getItem(STORAGE_KEYS.HUB_DISMISSED_DEFAULTS) || "[]");
            if (Array.isArray(raw)) dismissed = raw;
        } catch {
            dismissed = [];
        }

        for (const mod of plugins) {
            if (!mod?.download) continue;
            const fileName = Helpers.getFileNameFromUrl(mod.download);
            const installed = ModManager.isPluginInstalled(fileName);

            if (!installed && mod.default && !dismissed.includes(fileName)) {
                try {
                    const savedPath = await ModManager.downloadMod(mod.download, "plugin");
                    const savedName = basename(savedPath);
                    if (loadImmediately) {
                        modController.loadPlugin(savedName);
                        window.dispatchEvent(new Event("stremio-enhanced:hub-plugin-changed"));
                    } else {
                        let enabled: string[] = [];
                        try {
                            const rawEnabled = JSON.parse(localStorage.getItem(STORAGE_KEYS.ENABLED_PLUGINS) || "[]");
                            if (Array.isArray(rawEnabled)) enabled = rawEnabled;
                        } catch {
                            enabled = [];
                        }
                        if (!enabled.includes(savedName)) {
                            enabled.push(savedName);
                            localStorage.setItem(STORAGE_KEYS.ENABLED_PLUGINS, JSON.stringify(enabled));
                        }
                    }
                    installedNames.push(mod.name || savedName);
                    logger.info(`Auto-installed default Hub plugin: ${savedName}`);
                } catch (err) {
                    logger.warn(`Failed to auto-install default Hub plugin ${fileName}: ${(err as Error).message}`);
                }
            }
        }
    } catch (err) {
        logger.warn(`Hub startup sync skipped: ${(err as Error).message}`);
    }
    return installedNames;
}

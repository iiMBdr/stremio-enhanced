import { readdirSync, existsSync } from "fs";
import { basename, join } from "path";
import { pathToFileURL } from "url";
import properties from "../../core/Properties";
import ModManager from "../../core/ModManager";
import Helpers from "../../utils/Helpers";
import logger from "../../utils/logger";
import { STORAGE_KEYS, FILE_EXTENSIONS, TIMEOUTS } from "../../constants";
import { modController } from "../ui/mod/modController";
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
    void syncHubPlugins();
    setupAccountMenuPluginsShortcut();
}

let accountMenuObserverStarted = false;

function injectAccountMenuPluginsItem(): void {
    const addonsLinks = document.querySelectorAll<HTMLAnchorElement>('a[href="#/addons"]');
    for (const addonsLink of addonsLinks) {
        if (addonsLink.closest('[class*="vertical-nav-bar"], [class*="horizontal-nav-bar"]')) continue;
        const menuParent = addonsLink.parentElement;
        if (!menuParent || menuParent.querySelector("#imberio-menu-plugins")) continue;
        // Confirm this is the account dropdown menu (contains Settings link alongside Addons)
        if (!menuParent.querySelector('a[href="#/settings"]')) continue;

        const pluginsLink = addonsLink.cloneNode(true) as HTMLAnchorElement;
        pluginsLink.id = "imberio-menu-plugins";
        pluginsLink.setAttribute("href", "#/settings/enhanced/plugins");
        pluginsLink.setAttribute("title", "Plugins");

        const origSvg = pluginsLink.querySelector("svg");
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

        // Replace label text ("Addons" -> "Plugins") while preserving native DOM structure
        let replacedLabel = false;
        const walker = document.createTreeWalker(pluginsLink, NodeFilter.SHOW_TEXT);
        let node: Node | null;
        while ((node = walker.nextNode())) {
            if ((node.textContent || "").trim()) {
                node.textContent = "Plugins";
                replacedLabel = true;
                break;
            }
        }
        if (!replacedLabel) pluginsLink.appendChild(document.createTextNode("Plugins"));

        pluginsLink.addEventListener("click", (e) => {
            e.preventDefault();
            location.hash = "#/settings/enhanced/plugins";
            // Close the account dropdown smoothly
            document.body.click();
        });

        menuParent.insertBefore(pluginsLink, addonsLink);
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

async function syncHubPlugins(): Promise<void> {
    try {
        const hub = await ModManager.fetchCustomHubMods();
        const plugins = Array.isArray(hub.plugins)
            ? (hub.plugins as Array<{ name?: string; version?: string; download?: string; default?: boolean }>)
            : [];
        if (plugins.length === 0) return;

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

            // Only auto-install missing default plugins on first launch; updates are always manual via Plugins -> Refresh
            if (!installed && mod.default && !dismissed.includes(fileName)) {
                try {
                    const savedPath = await ModManager.downloadMod(mod.download, "plugin");
                    const savedName = basename(savedPath);
                    modController.loadPlugin(savedName);
                    window.dispatchEvent(new Event("stremio-enhanced:hub-plugin-changed"));
                    logger.info(`Auto-installed default Hub plugin: ${savedName}`);
                } catch (err) {
                    logger.warn(`Failed to auto-install default Hub plugin ${fileName}: ${(err as Error).message}`);
                }
            }
        }
    } catch (err) {
        logger.warn(`Hub startup sync skipped: ${(err as Error).message}`);
    }
}

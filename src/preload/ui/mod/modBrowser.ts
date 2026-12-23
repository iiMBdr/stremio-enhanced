import { basename, join } from "path";
import ModManager from "../../../core/ModManager";
import Properties from "../../../core/Properties";
import Helpers from "../../../utils/Helpers";
import ExtractMetaData from "../../../utils/ExtractMetaData";
import { createMarketplaceCard, type ModMetaData } from "../../../components/marketplace-item/marketplaceItem";
import { FILE_EXTENSIONS, STORAGE_KEYS } from "../../../constants";
import { modController } from "./modController";
import { settingsBuilder } from "../settings/settingsBuilder";
import { applyThemeAPI } from "../../api/applyTheme";
import { getLogger } from "../../../utils/logger";

const logger = getLogger("ModBrowser");
type ModType = "plugin" | "theme";
type Registry = Record<"plugins" | "themes", ModMetaData[]>;
let cachedRegistry: Registry | null = null;

async function fetchRegistry(forceReload = false): Promise<Registry> {
    if (cachedRegistry && !forceReload) return cachedRegistry;
    const data = await ModManager.fetchMods();
    cachedRegistry = {
        plugins: Array.isArray(data.plugins) ? data.plugins as ModMetaData[] : [],
        themes: Array.isArray(data.themes) ? data.themes as ModMetaData[] : [],
    };
    return cachedRegistry;
}

function getDismissedDefaults(): string[] {
    try {
        const raw = JSON.parse(localStorage.getItem(STORAGE_KEYS.HUB_DISMISSED_DEFAULTS) || "[]");
        return Array.isArray(raw) ? raw : [];
    } catch {
        return [];
    }
}

function setDefaultDismissed(fileName: string, dismissed: boolean): void {
    const list = getDismissedDefaults().filter((name) => name !== fileName);
    if (dismissed) list.push(fileName);
    localStorage.setItem(STORAGE_KEYS.HUB_DISMISSED_DEFAULTS, JSON.stringify(list));
}

function listFor(type: ModType): HTMLElement | null {
    return document.getElementById(`enhanced-${type === "plugin" ? "plugins" : "themes"}-list`);
}

export function sortModList(type: ModType): void {
    const list = listFor(type);
    if (!list) return;
    const controls = document.getElementById(`enhanced-${type}-catalog-controls`);
    const query = (controls?.querySelector<HTMLInputElement>("input")?.value || "").trim().toLocaleLowerCase();
    const sort = controls?.querySelector<HTMLSelectElement>("select")?.value || "installed";
    const cards = Array.from(list.children).filter((node): node is HTMLElement => node instanceof HTMLElement);
    const installed = (card: HTMLElement) => card.dataset.installed === "true";
    const name = (card: HTMLElement) => (card.dataset.name || card.textContent || "").toLocaleLowerCase();
    cards.sort((a, b) => {
        const status = Number(installed(b)) - Number(installed(a));
        if (sort === "installed" && status) return status;
        if (sort === "available" && status) return -status;
        return sort === "name-desc" ? name(b).localeCompare(name(a)) : name(a).localeCompare(name(b));
    });
    for (const card of cards) {
        card.hidden = !!query && !(card.dataset.search || card.textContent || "").toLocaleLowerCase().includes(query);
        list.appendChild(card);
    }
    const status = controls?.querySelector<HTMLElement>(".enhanced-catalog-status");
    if (status) {
        const visible = cards.filter((card) => !card.hidden).length;
        status.textContent = query ? `${visible} of ${cards.length}` : `${cards.length} ${type === "plugin" ? "plugins" : "themes"}`;
    }
}

function createControls(type: ModType): void {
    const list = listFor(type);
    if (!list || document.getElementById(`enhanced-${type}-catalog-controls`)) return;
    const row = document.createElement("div");
    row.id = `enhanced-${type}-catalog-controls`;
    row.className = "enhanced-catalog-controls";
    row.innerHTML = `
        <input type="search" aria-label="Search ${type}s" placeholder="Search ${type}s..." spellcheck="false">
        <select aria-label="Sort ${type}s">
            <option value="installed">Installed first</option>
            <option value="available">Available first</option>
            <option value="name-asc">Name A–Z</option>
            <option value="name-desc">Name Z–A</option>
        </select>
        <button type="button" title="Refresh available ${type}s">Refresh</button>
        <span class="enhanced-catalog-status" role="status"></span>`;
    list.parentElement?.insertBefore(row, list);
    const select = row.querySelector<HTMLSelectElement>("select");
    try {
        const saved = localStorage.getItem(`enhanced_${type}_sort`);
        if (select && saved && Array.from(select.options).some((option) => option.value === saved)) select.value = saved;
    } catch { /* storage unavailable */ }
    row.querySelector("input")?.addEventListener("input", () => sortModList(type));
    select?.addEventListener("change", () => {
        try { localStorage.setItem(`enhanced_${type}_sort`, select.value); } catch { /* storage unavailable */ }
        sortModList(type);
    });
    row.querySelector("button")?.addEventListener("click", () => { void renderModCatalog(type, true); });
}

async function install(mod: ModMetaData, type: ModType, btn: HTMLElement): Promise<void> {
    const label = btn.querySelector(".label-OnWh2") || btn;
    const previous = label.textContent;
    btn.style.pointerEvents = "none";
    label.textContent = "Installing...";
    try {
        const savedPath = await ModManager.downloadMod(mod.download, type);
        const fileName = basename(savedPath);
        const metadata = ExtractMetaData.extractMetadataFromFile(savedPath);
        if (!metadata) {
            ModManager.deleteModFile(fileName, type);
            throw new Error("Downloaded file has no valid metadata");
        }
        if (type === "plugin") {
            setDefaultDismissed(fileName, false);
            await settingsBuilder._addPlugin(fileName, { ...metadata });
            modController.loadPlugin(fileName);
        } else {
            settingsBuilder._addTheme(fileName, { ...metadata });
        }
        btn.closest(".marketplace-item-card")?.remove();
        sortModList(type);
    } catch (err) {
        logger.error(`Failed to install ${mod.name}: ${(err as Error).message}`);
        label.textContent = previous;
    } finally {
        btn.style.pointerEvents = "";
    }
}

async function removeInstalled(type: ModType, fileName: string): Promise<void> {
    try {
        if (type === "plugin") {
            const enabled: string[] = JSON.parse(localStorage.getItem(STORAGE_KEYS.ENABLED_PLUGINS) || "[]");
            if (enabled.includes(fileName)) {
                modController.unloadPlugin(fileName);
                modController._showReloadWarning();
            }
            setDefaultDismissed(fileName, true);
        } else if (localStorage.getItem(STORAGE_KEYS.CURRENT_THEME) === fileName) {
            await applyThemeAPI.applyTheme("Default");
        }
        modController.removeModUI(fileName, type);
        settingsBuilder.removeItem(fileName);
        await renderModCatalog(type);
    } catch (err) {
        logger.error(`Failed to remove ${fileName}: ${(err as Error).message}`);
    }
}

export function setupModCatalog(type: ModType): void {
    const list = listFor(type);
    if (!list) return;
    createControls(type);
    if (list.dataset.catalogBound !== "true") {
        list.dataset.catalogBound = "true";
        list.addEventListener("click", (event) => {
            const button = (event.target as HTMLElement).closest<HTMLElement>("[data-remove-mod]");
            if (!button) return;
            const fileName = button.dataset.removeMod;
            if (fileName) void removeInstalled(type, fileName);
        });
    }
    void renderModCatalog(type);
    if (type === "plugin" && !hubChangesBound) {
        hubChangesBound = true;
        window.addEventListener("stremio-enhanced:hub-plugin-changed", () => {
            void renderModCatalog("plugin");
        });
    }
}

let hubChangesBound = false;

async function syncInstalledCards(type: ModType, list: HTMLElement): Promise<void> {
    const files = type === "plugin" ? ModManager.getInstalledPlugins() : ModManager.getInstalledThemes();
    const extension = type === "plugin" ? FILE_EXTENSIONS.PLUGIN : FILE_EXTENSIONS.THEME;
    const directory = type === "plugin" ? Properties.pluginsPath : Properties.themesPath;
    for (const fileName of files.filter((file) => file.endsWith(extension))) {
        if (Array.from(list.children).some((card) => card.getAttribute("name") === `${fileName}-box`)) continue;
        const metadata = ExtractMetaData.extractMetadataFromFile(join(directory, fileName));
        if (!metadata || (type === "theme" && metadata.name.toLowerCase() === "default")) continue;
        if (type === "plugin") await settingsBuilder._addPlugin(fileName, { ...metadata });
        else settingsBuilder._addTheme(fileName, { ...metadata });
    }
}

export async function renderModCatalog(type: ModType, forceReload = false): Promise<void> {
    const list = listFor(type);
    if (!list) return;
    if (list.dataset.catalogLoading === "true") {
        list.dataset.catalogRefresh = "true";
        return;
    }
    list.dataset.catalogLoading = "true";
    const controls = document.getElementById(`enhanced-${type}-catalog-controls`);
    const refresh = controls?.querySelector<HTMLButtonElement>("button");
    const status = controls?.querySelector<HTMLElement>(".enhanced-catalog-status");
    if (refresh) refresh.disabled = true;
    if (status) status.textContent = "Loading...";
    try {
        const registry = await fetchRegistry(forceReload);
        if (!list.isConnected) return;
        await syncInstalledCards(type, list);
        list.querySelectorAll(".marketplace-item-card").forEach((card) => card.remove());
        const entries = type === "plugin" ? registry.plugins : registry.themes;
        for (const mod of entries) {
            if (!mod?.download) continue;
            const fileName = Helpers.getFileNameFromUrl(mod.download);
            const isInstalled = type === "plugin" ? ModManager.isPluginInstalled(fileName) : ModManager.isThemeInstalled(fileName);
            if (isInstalled) continue;
            const card = createMarketplaceCard(mod, type === "plugin" ? "Plugin" : "Theme", false,
                async (_entry, _kind, _willInstall, button) => install(mod, type, button));
            card.dataset.installed = "false";
            card.dataset.name = mod.name || fileName;
            card.dataset.search = `${mod.name} ${mod.description} ${mod.author}`;
            list.appendChild(card);
        }
        sortModList(type);
        const installedFiles = (type === "plugin" ? ModManager.getInstalledPlugins() : ModManager.getInstalledThemes())
            .filter((file) => file.endsWith(type === "plugin" ? FILE_EXTENSIONS.PLUGIN : FILE_EXTENSIONS.THEME));
        const updateFlags = await Promise.all(
            installedFiles.map((file) => modController.checkForItemUpdatesUI(file).catch(() => false))
        );
        const updateCount = updateFlags.filter(Boolean).length;
        if (status && forceReload) {
            status.textContent = updateCount > 0
                ? `${updateCount} ${updateCount === 1 ? "update" : "updates"} available`
                : "All up to date";
        }
    } catch (err) {
        logger.error(`Failed to load ${type} catalog: ${(err as Error).message}`);
        if (status) status.textContent = "Catalog unavailable";
    } finally {
        delete list.dataset.catalogLoading;
        if (refresh) refresh.disabled = false;
        if (list.dataset.catalogRefresh === "true") {
            delete list.dataset.catalogRefresh;
            void renderModCatalog(type);
        }
    }
}

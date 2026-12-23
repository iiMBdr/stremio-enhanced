import { basename, join } from "path";
import { ipcRenderer, shell } from "electron";
import ModManager from "../../../core/ModManager";
import Properties from "../../../core/Properties";
import ExtractMetaData from "../../../utils/ExtractMetaData";
import Helpers from "../../../utils/Helpers";
import { FILE_EXTENSIONS, STORAGE_KEYS } from "../../../constants";
import { modController } from "./modController";
import { getPluginIcon } from "../../../utils/icons";
import { getLogger } from "../../../utils/logger";
import type { ModMetaData } from "../../../components/marketplace-item/marketplaceItem";

const logger = getLogger("PluginsModal");

interface InstalledPluginEntry {
    fileName: string;
    name: string;
    version: string;
    description: string;
    author: string;
    enabled: boolean;
    update?: {
        newVersion: string;
        newContent: string;
        newMetaData: any;
        changelog: string;
        updateUrl?: string;
        registryVersion?: string | null;
    } | null;
}

interface AvailablePluginEntry {
    fileName: string;
    mod: ModMetaData;
}

interface ModalState {
    open: boolean;
    loading: boolean;
    statusText: string;
    query: string;
    filter: "all" | "installed" | "available";
    installed: InstalledPluginEntry[];
    available: AvailablePluginEntry[];
}

const modalState: ModalState = {
    open: false,
    loading: false,
    statusText: "",
    query: "",
    filter: "all",
    installed: [],
    available: [],
};

let backdropDownTarget: EventTarget | null = null;
let escListenerBound = false;

function escapeHtml(text: string): string {
    return String(text || "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#39;");
}

function getEnabledPlugins(): string[] {
    try {
        const raw = JSON.parse(localStorage.getItem(STORAGE_KEYS.ENABLED_PLUGINS) || "[]");
        return Array.isArray(raw) ? raw : [];
    } catch {
        return [];
    }
}

function setDefaultDismissed(fileName: string, dismissed: boolean): void {
    try {
        const raw = JSON.parse(localStorage.getItem(STORAGE_KEYS.HUB_DISMISSED_DEFAULTS) || "[]");
        const list = (Array.isArray(raw) ? raw : []).filter((x: string) => x !== fileName);
        if (dismissed) list.push(fileName);
        localStorage.setItem(STORAGE_KEYS.HUB_DISMISSED_DEFAULTS, JSON.stringify(list));
    } catch { /* ignore */ }
}

function ensureModalStyles(): void {
    if (document.getElementById("imberio-plugins-modal-css")) return;
    const style = document.createElement("style");
    style.id = "imberio-plugins-modal-css";
    style.textContent = `
        #imberio-plugins-backdrop {
            position: fixed;
            inset: 0;
            z-index: 2147482900;
            background: rgba(6, 7, 15, 0.72);
            backdrop-filter: blur(10px);
            -webkit-backdrop-filter: blur(10px);
            display: flex;
            align-items: center;
            justify-content: center;
            padding: 24px;
            animation: imberioFadeIn 140ms ease-out;
        }
        @keyframes imberioFadeIn {
            from { opacity: 0; }
            to { opacity: 1; }
        }
        .imberio-pm-sheet {
            width: min(860px, 95vw);
            max-height: min(82vh, 760px);
            display: flex;
            flex-direction: column;
            border-radius: 18px;
            background: rgba(16, 15, 28, 0.97);
            border: 1px solid rgba(167, 139, 250, 0.28);
            box-shadow: 0 28px 80px rgba(0, 0, 0, 0.7);
            color: #f3f4f6;
            overflow: hidden;
            font-family: inherit;
        }
        .imberio-pm-hd {
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: 12px;
            padding: 18px 22px 14px;
            border-bottom: 1px solid rgba(255, 255, 255, 0.08);
            background: linear-gradient(135deg, rgba(124, 58, 237, 0.16), transparent);
        }
        .imberio-pm-title-wrap {
            display: flex;
            align-items: center;
            gap: 11px;
        }
        .imberio-pm-icon {
            width: 34px;
            height: 34px;
            border-radius: 10px;
            background: rgba(139, 92, 246, 0.2);
            border: 1px solid rgba(167, 139, 250, 0.4);
            color: #ddd6fe;
            display: grid;
            place-items: center;
        }
        .imberio-pm-icon svg { width: 18px; height: 18px; }
        .imberio-pm-title {
            font-size: 17px;
            font-weight: 800;
            color: #fff;
            letter-spacing: -0.015em;
        }
        .imberio-pm-sub {
            font-size: 12px;
            color: rgba(255, 255, 255, 0.58);
            margin-top: 2px;
        }
        .imberio-pm-hd-acts {
            display: flex;
            align-items: center;
            gap: 8px;
        }
        .imberio-pm-btn {
            height: 33px;
            padding: 0 13px;
            border-radius: 999px;
            border: 1px solid rgba(255, 255, 255, 0.12);
            background: rgba(255, 255, 255, 0.06);
            color: #e5e7eb;
            font-size: 12.5px;
            font-weight: 700;
            font-family: inherit;
            cursor: pointer;
            display: inline-flex;
            align-items: center;
            gap: 6px;
            transition: background 0.14s, border-color 0.14s, color 0.14s;
            white-space: nowrap;
        }
        .imberio-pm-btn:hover:not(:disabled) {
            background: rgba(255, 255, 255, 0.13);
            border-color: rgba(255, 255, 255, 0.24);
            color: #fff;
        }
        .imberio-pm-btn:disabled { opacity: 0.55; cursor: default; }
        .imberio-pm-btn.primary {
            background: linear-gradient(135deg, #7c3aed, #6d28d9);
            border-color: rgba(167, 139, 250, 0.5);
            color: #fff;
        }
        .imberio-pm-btn.primary:hover:not(:disabled) { opacity: 0.92; }
        .imberio-pm-btn.update {
            background: linear-gradient(135deg, #f59e0b, #d97706);
            border-color: rgba(251, 191, 36, 0.65);
            color: #111827;
        }
        .imberio-pm-btn.danger {
            background: rgba(239, 68, 68, 0.12);
            border-color: rgba(239, 68, 68, 0.3);
            color: #fca5a5;
        }
        .imberio-pm-btn.danger:hover:not(:disabled) {
            background: rgba(239, 68, 68, 0.24);
            color: #fff;
        }
        .imberio-pm-close {
            width: 32px;
            height: 32px;
            border-radius: 50%;
            border: 1px solid rgba(255, 255, 255, 0.12);
            background: rgba(255, 255, 255, 0.05);
            color: #d1d5db;
            cursor: pointer;
            font-size: 14px;
            display: grid;
            place-items: center;
        }
        .imberio-pm-close:hover { background: rgba(255, 255, 255, 0.16); color: #fff; }
        .imberio-pm-bar {
            display: flex;
            align-items: center;
            gap: 10px;
            padding: 12px 22px;
            border-bottom: 1px solid rgba(255, 255, 255, 0.06);
            flex-wrap: wrap;
        }
        .imberio-pm-search {
            flex: 1;
            min-width: 180px;
            height: 34px;
            padding: 0 13px;
            border-radius: 999px;
            border: 1px solid rgba(255, 255, 255, 0.12);
            background: rgba(255, 255, 255, 0.05);
            color: #fff;
            font-size: 13px;
            font-family: inherit;
            outline: none;
        }
        .imberio-pm-search:focus { border-color: rgba(167, 139, 250, 0.65); }
        .imberio-pm-tabs {
            display: inline-flex;
            padding: 3px;
            border-radius: 999px;
            background: rgba(255, 255, 255, 0.05);
            border: 1px solid rgba(255, 255, 255, 0.08);
            gap: 2px;
        }
        .imberio-pm-tab {
            border: 0;
            background: transparent;
            color: rgba(255, 255, 255, 0.62);
            font-size: 12px;
            font-weight: 700;
            font-family: inherit;
            padding: 5px 12px;
            border-radius: 999px;
            cursor: pointer;
        }
        .imberio-pm-tab.active {
            background: rgba(139, 92, 246, 0.28);
            color: #fff;
        }
        .imberio-pm-body {
            flex: 1;
            min-height: 0;
            overflow-y: auto;
            padding: 16px 22px 22px;
            display: flex;
            flex-direction: column;
            gap: 10px;
        }
        .imberio-pm-sec {
            font-size: 11px;
            font-weight: 800;
            text-transform: uppercase;
            letter-spacing: 0.07em;
            color: rgba(255, 255, 255, 0.45);
            margin: 6px 0 2px;
        }
        .imberio-pm-card {
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: 14px;
            padding: 13px 15px;
            border-radius: 13px;
            background: rgba(255, 255, 255, 0.035);
            border: 1px solid rgba(255, 255, 255, 0.08);
            transition: border-color 0.14s, background 0.14s;
        }
        .imberio-pm-card:hover {
            border-color: rgba(167, 139, 250, 0.35);
            background: rgba(255, 255, 255, 0.05);
        }
        .imberio-pm-info { flex: 1; min-width: 0; }
        .imberio-pm-name-row {
            display: flex;
            align-items: center;
            gap: 8px;
            flex-wrap: wrap;
        }
        .imberio-pm-name {
            font-size: 14.5px;
            font-weight: 700;
            color: #fff;
        }
        .imberio-pm-ver {
            font-size: 11px;
            font-weight: 700;
            padding: 2px 7px;
            border-radius: 99px;
            background: rgba(139, 92, 246, 0.18);
            color: #ddd6fe;
        }
        .imberio-pm-desc {
            margin-top: 4px;
            font-size: 12.5px;
            color: rgba(255, 255, 255, 0.68);
            line-height: 1.4;
        }
        .imberio-pm-author {
            margin-top: 4px;
            font-size: 11px;
            color: rgba(255, 255, 255, 0.44);
        }
        .imberio-pm-acts {
            display: flex;
            align-items: center;
            gap: 8px;
            flex: none;
        }
        .imberio-pm-switch {
            position: relative;
            width: 40px;
            height: 22px;
            border-radius: 99px;
            border: 0;
            background: rgba(255, 255, 255, 0.16);
            cursor: pointer;
            transition: background 0.16s;
            padding: 0;
            flex: none;
        }
        .imberio-pm-switch::after {
            content: "";
            position: absolute;
            top: 3px;
            left: 3px;
            width: 16px;
            height: 16px;
            border-radius: 50%;
            background: #fff;
            transition: transform 0.16s;
        }
        .imberio-pm-switch.on {
            background: #7c3aed;
        }
        .imberio-pm-switch.on::after {
            transform: translateX(18px);
        }
        .imberio-pm-empty {
            padding: 36px 16px;
            text-align: center;
            color: rgba(255, 255, 255, 0.5);
            font-size: 13px;
        }
    `;
    document.head.appendChild(style);
}

async function refreshModalData(checkUpdates: boolean): Promise<void> {
    modalState.loading = true;
    modalState.statusText = checkUpdates ? "Checking for updates..." : "Loading plugins...";
    renderModal();

    try {
        const enabledSet = new Set(getEnabledPlugins());
        const installedFiles = ModManager.getInstalledPlugins().filter((f) => f.endsWith(FILE_EXTENSIONS.PLUGIN));
        const installedEntries: InstalledPluginEntry[] = [];

        for (const fileName of installedFiles) {
            const meta = ExtractMetaData.extractMetadataFromFile(join(Properties.pluginsPath, fileName));
            if (!meta) continue;
            installedEntries.push({
                fileName,
                name: meta.name,
                version: meta.version,
                description: meta.description,
                author: meta.author,
                enabled: enabledSet.has(fileName),
                update: null,
            });
        }

        const [modsData, updateChecks] = await Promise.all([
            ModManager.fetchMods().catch(() => ({ plugins: [], themes: [] })),
            Promise.all(
                installedEntries.map((item) =>
                    ModManager.checkUpdateData(item.fileName).catch(() => null)
                )
            ),
        ]);

        let updateCount = 0;
        installedEntries.forEach((item, idx) => {
            const u = updateChecks[idx];
            if (u?.hasUpdate && u.newMetaData && u.newContent) {
                item.update = {
                    newVersion: u.newMetaData.version,
                    newContent: u.newContent,
                    newMetaData: u.newMetaData,
                    changelog: u.changelog || u.newMetaData.changelog || "",
                    updateUrl: u.updateUrl,
                    registryVersion: u.registryVersion,
                };
                updateCount++;
            }
        });

        const installedFileSet = new Set(installedFiles);
        const availableEntries: AvailablePluginEntry[] = [];
        for (const raw of (modsData.plugins || []) as ModMetaData[]) {
            if (!raw?.download) continue;
            const fileName = Helpers.getFileNameFromUrl(raw.download);
            if (installedFileSet.has(fileName)) continue;
            availableEntries.push({ fileName, mod: raw });
        }

        modalState.installed = installedEntries;
        modalState.available = availableEntries;
        modalState.statusText = updateCount > 0
            ? `${updateCount} ${updateCount === 1 ? "update" : "updates"} available`
            : checkUpdates
              ? "All plugins up to date"
              : `${installedEntries.length} installed · ${availableEntries.length} available`;
    } catch (err) {
        logger.error(`Plugins modal refresh failed: ${(err as Error).message}`);
        modalState.statusText = "Could not load catalog";
    } finally {
        modalState.loading = false;
        renderModal();
    }
}

export function closePluginsModal(): void {
    modalState.open = false;
    document.getElementById("imberio-plugins-backdrop")?.remove();
}

export function openPluginsModal(): void {
    ensureModalStyles();
    modalState.open = true;
    modalState.query = "";
    renderModal();
    void refreshModalData(false);

    if (!escListenerBound) {
        escListenerBound = true;
        window.addEventListener("keydown", (e) => {
            if (e.key === "Escape" && modalState.open) {
                e.stopPropagation();
                closePluginsModal();
            }
        });
    }
}

function renderModal(): void {
    if (!modalState.open) {
        document.getElementById("imberio-plugins-backdrop")?.remove();
        return;
    }
    ensureModalStyles();

    const prevBodyScroll = document.querySelector<HTMLElement>(".imberio-pm-body")?.scrollTop ?? 0;
    const activeInput = document.activeElement as HTMLInputElement | null;
    const wasSearchFocused = activeInput?.id === "imberio-pm-search";
    const selStart = wasSearchFocused ? activeInput.selectionStart : null;
    const selEnd = wasSearchFocused ? activeInput.selectionEnd : null;

    const q = modalState.query.trim().toLowerCase();
    const matchQ = (name: string, desc: string, author: string) =>
        !q || `${name} ${desc} ${author}`.toLowerCase().includes(q);

    const installed = modalState.filter === "available"
        ? []
        : modalState.installed.filter((p) => matchQ(p.name, p.description, p.author));
    const available = modalState.filter === "installed"
        ? []
        : modalState.available.filter((p) => matchQ(p.mod.name, p.mod.description, p.mod.author));

    const installedHtml = installed.length
        ? `<div class="imberio-pm-sec">Installed (${installed.length})</div>` +
          installed
              .map(
                  (p) => `
                  <div class="imberio-pm-card">
                      <div class="imberio-pm-info">
                          <div class="imberio-pm-name-row">
                              <span class="imberio-pm-name">${escapeHtml(p.name)}</span>
                              <span class="imberio-pm-ver">v${escapeHtml(p.version)}</span>
                          </div>
                          <div class="imberio-pm-desc">${escapeHtml(p.description)}</div>
                          <div class="imberio-pm-author">By ${escapeHtml(p.author)}</div>
                      </div>
                      <div class="imberio-pm-acts">
                          ${
                              p.update
                                  ? `<button type="button" class="imberio-pm-btn update" data-pm-update="${escapeHtml(p.fileName)}">Update v${escapeHtml(p.update.newVersion)}</button>`
                                  : ""
                          }
                          <button type="button" class="imberio-pm-switch ${p.enabled ? "on" : ""}" data-pm-toggle="${escapeHtml(p.fileName)}" title="${p.enabled ? "Disable" : "Enable"}"></button>
                          <button type="button" class="imberio-pm-btn danger" data-pm-delete="${escapeHtml(p.fileName)}">Delete</button>
                      </div>
                  </div>`
              )
              .join("")
        : "";

    const availableHtml = available.length
        ? `<div class="imberio-pm-sec">Available (${available.length})</div>` +
          available
              .map(
                  (a) => `
                  <div class="imberio-pm-card">
                      <div class="imberio-pm-info">
                          <div class="imberio-pm-name-row">
                              <span class="imberio-pm-name">${escapeHtml(a.mod.name)}</span>
                              <span class="imberio-pm-ver">v${escapeHtml(a.mod.version || "1.0.0")}</span>
                          </div>
                          <div class="imberio-pm-desc">${escapeHtml(a.mod.description || "")}</div>
                          <div class="imberio-pm-author">By ${escapeHtml(a.mod.author || "Unknown")}</div>
                      </div>
                      <div class="imberio-pm-acts">
                          <button type="button" class="imberio-pm-btn primary" data-pm-install="${escapeHtml(a.fileName)}">Install</button>
                      </div>
                  </div>`
              )
              .join("")
        : "";

    const bodyContent =
        installedHtml || availableHtml
            ? `${installedHtml}${availableHtml}`
            : `<div class="imberio-pm-empty">${modalState.loading ? "Loading plugins..." : "No matching plugins found."}</div>`;

    let backdrop = document.getElementById("imberio-plugins-backdrop");
    if (!backdrop) {
        backdrop = document.createElement("div");
        backdrop.id = "imberio-plugins-backdrop";
        backdrop.addEventListener("mousedown", (e) => {
            backdropDownTarget = e.target;
        });
        backdrop.addEventListener("click", (e) => {
            if (e.target === backdrop && backdropDownTarget === backdrop) {
                closePluginsModal();
            }
        });
        document.body.appendChild(backdrop);
    }

    backdrop.innerHTML = `
        <div class="imberio-pm-sheet">
            <div class="imberio-pm-hd">
                <div class="imberio-pm-title-wrap">
                    <div class="imberio-pm-icon">${getPluginIcon()}</div>
                    <div>
                        <div class="imberio-pm-title">Plugins</div>
                        <div class="imberio-pm-sub">${escapeHtml(modalState.statusText || `${modalState.installed.length} installed`)}</div>
                    </div>
                </div>
                <div class="imberio-pm-hd-acts">
                    <button type="button" class="imberio-pm-btn primary" data-pm-refresh="1" ${modalState.loading ? "disabled" : ""}>${modalState.loading ? "Checking..." : "Refresh"}</button>
                    <button type="button" class="imberio-pm-btn" data-pm-folder="1">Folder</button>
                    <button type="button" class="imberio-pm-close" data-pm-close="1" title="Close">✕</button>
                </div>
            </div>
            <div class="imberio-pm-bar">
                <input id="imberio-pm-search" class="imberio-pm-search" type="search" value="${escapeHtml(modalState.query)}" placeholder="Search plugins..." spellcheck="false" />
                <div class="imberio-pm-tabs">
                    <button type="button" class="imberio-pm-tab ${modalState.filter === "all" ? "active" : ""}" data-pm-filter="all">All</button>
                    <button type="button" class="imberio-pm-tab ${modalState.filter === "installed" ? "active" : ""}" data-pm-filter="installed">Installed</button>
                    <button type="button" class="imberio-pm-tab ${modalState.filter === "available" ? "active" : ""}" data-pm-filter="available">Available</button>
                </div>
            </div>
            <div class="imberio-pm-body">${bodyContent}</div>
        </div>
    `;

    const bodyEl = backdrop.querySelector<HTMLElement>(".imberio-pm-body");
    if (bodyEl) bodyEl.scrollTop = prevBodyScroll;

    const searchInput = backdrop.querySelector<HTMLInputElement>("#imberio-pm-search");
    if (searchInput) {
        const stopKey = (e: KeyboardEvent) => {
            if (e.key !== "Escape") e.stopPropagation();
        };
        searchInput.addEventListener("keydown", stopKey);
        searchInput.addEventListener("keyup", stopKey);
        searchInput.addEventListener("input", () => {
            modalState.query = searchInput.value;
            renderModal();
        });
        if (wasSearchFocused) {
            searchInput.focus();
            if (selStart !== null && selEnd !== null) searchInput.setSelectionRange(selStart, selEnd);
        }
    }

    const sheet = backdrop.querySelector<HTMLElement>(".imberio-pm-sheet");
    sheet?.addEventListener("click", async (e) => {
        const target = e.target as HTMLElement | null;
        if (!target) return;

        if (target.closest("[data-pm-close]")) {
            closePluginsModal();
            return;
        }
        if (target.closest("[data-pm-refresh]")) {
            void refreshModalData(true);
            return;
        }
        if (target.closest("[data-pm-folder]")) {
            ModManager.openFolder(Properties.pluginsPath);
            return;
        }

        const filterBtn = target.closest<HTMLElement>("[data-pm-filter]");
        if (filterBtn) {
            const f = filterBtn.dataset.pmFilter;
            if (f === "all" || f === "installed" || f === "available") {
                modalState.filter = f;
                renderModal();
            }
            return;
        }

        const toggleBtn = target.closest<HTMLElement>("[data-pm-toggle]");
        if (toggleBtn) {
            const fileName = toggleBtn.dataset.pmToggle;
            const entry = modalState.installed.find((p) => p.fileName === fileName);
            if (!fileName || !entry) return;
            if (entry.enabled) {
                modController.unloadPlugin(fileName);
                entry.enabled = false;
                modalState.statusText = `Disabled ${entry.name} (reload to fully unload)`;
            } else {
                modController.loadPlugin(fileName);
                entry.enabled = true;
                modalState.statusText = `Enabled ${entry.name}`;
            }
            renderModal();
            return;
        }

        const updateBtn = target.closest<HTMLElement>("[data-pm-update]");
        if (updateBtn) {
            const fileName = updateBtn.dataset.pmUpdate;
            const entry = modalState.installed.find((p) => p.fileName === fileName);
            if (!fileName || !entry?.update) return;
            const u = entry.update;
            const rawNotes = (u.changelog || "").trim();
            const notesBlock = rawNotes
                ? `\n\nWhat's New:\n${rawNotes.split(/\s*;\s*/).map((line) => `• ${line}`).join("\n")}`
                : "\n\nNo changelog summary provided.";
            const isNonRegistry = u.registryVersion !== u.newVersion;
            const buttons = isNonRegistry
                ? ["Update & Reload", "Cancel", "View Source Code"]
                : ["Update & Reload", "Cancel"];

            const choice = await ipcRenderer.invoke(
                "show-alert",
                isNonRegistry ? "warning" : "info",
                `Update ${entry.name}`,
                `${entry.name}: v${entry.version} → v${u.newVersion}${notesBlock}\n\niMBerio will refresh automatically to apply the update.`,
                buttons
            );
            if (choice === 0) {
                ModManager.saveModFile(fileName, "plugin", u.newContent);
                closePluginsModal();
                setTimeout(() => { location.reload(); }, 200);
            } else if (isNonRegistry && choice === 2 && u.updateUrl) {
                shell.openExternal(u.updateUrl);
            }
            return;
        }

        const deleteBtn = target.closest<HTMLElement>("[data-pm-delete]");
        if (deleteBtn) {
            const fileName = deleteBtn.dataset.pmDelete;
            if (!fileName) return;
            setDefaultDismissed(fileName, true);
            modController.unloadPlugin(fileName);
            modController.removeModUI(fileName, "plugin");
            void refreshModalData(false);
            return;
        }

        const installBtn = target.closest<HTMLButtonElement>("[data-pm-install]");
        if (installBtn) {
            const fileName = installBtn.dataset.pmInstall;
            const item = modalState.available.find((a) => a.fileName === fileName);
            if (!item) return;
            installBtn.disabled = true;
            installBtn.textContent = "Installing...";
            try {
                const savedPath = await ModManager.downloadMod(item.mod.download, "plugin");
                const savedName = basename(savedPath);
                setDefaultDismissed(savedName, false);
                modController.loadPlugin(savedName);
                void refreshModalData(false);
            } catch (err) {
                logger.error(`Install failed: ${(err as Error).message}`);
                installBtn.disabled = false;
                installBtn.textContent = "Install";
            }
        }
    });
}

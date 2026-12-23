import { basename, join } from "path";
import { ipcRenderer, shell } from "electron";
import ModManager from "../../../core/ModManager";
import Properties from "../../../core/Properties";
import ExtractMetaData from "../../../utils/ExtractMetaData";
import Helpers from "../../../utils/Helpers";
import { FILE_EXTENSIONS, STORAGE_KEYS } from "../../../constants";
import { modController } from "./modController";
import { setPendingPluginUpdates } from "./pluginUpdateBadge";
import { getPluginIcon } from "../../../utils/icons";
import { getLogger } from "../../../utils/logger";
import type { ModMetaData } from "../../../components/marketplace-item/marketplaceItem";

const logger = getLogger("PluginsModal");

const HOST_ID = "imberio-plugins-modal-host";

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
    hasUpdates: boolean;
    query: string;
    filter: "all" | "installed" | "available";
    installed: InstalledPluginEntry[];
    available: AvailablePluginEntry[];
}

const modalState: ModalState = {
    open: false,
    loading: false,
    statusText: "",
    hasUpdates: false,
    query: "",
    filter: "all",
    installed: [],
    available: [],
};

let backdropDownOnBackdrop = false;
let escListenerBound = false;

const ICON_SEARCH = `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/></svg>`;
const ICON_REFRESH = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12a9 9 0 1 1-2.64-6.36"/><path d="M21 3v6h-6"/></svg>`;
const ICON_FOLDER = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z"/></svg>`;
const ICON_TRASH = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18"/><path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/></svg>`;
const ICON_DOWNLOAD = `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v12"/><path d="m7 10 5 5 5-5"/><path d="M5 21h14"/></svg>`;
const ICON_CLOSE = `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg>`;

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

function getShadowStyles(): string {
    return `
        :host {
            all: initial;
            position: fixed;
            inset: 0;
            z-index: 2147482900;
            font-family: "Plus Jakarta Sans", "Segoe UI", -apple-system, BlinkMacSystemFont, Roboto, sans-serif;
            color: #f4f4f8;
            -webkit-font-smoothing: antialiased;
        }
        *, *::before, *::after {
            box-sizing: border-box;
        }
        .backdrop {
            position: fixed;
            inset: 0;
            background: rgba(8, 7, 16, 0.76);
            backdrop-filter: blur(14px);
            -webkit-backdrop-filter: blur(14px);
            display: flex;
            align-items: center;
            justify-content: center;
            padding: 28px;
            animation: fadeIn 150ms cubic-bezier(0.16, 1, 0.3, 1);
        }
        @keyframes fadeIn {
            from { opacity: 0; }
            to { opacity: 1; }
        }
        @keyframes sheetIn {
            from { opacity: 0; transform: translateY(10px) scale(0.985); }
            to { opacity: 1; transform: translateY(0) scale(1); }
        }
        @keyframes tabSwap {
            from { opacity: 0; transform: translateY(5px); }
            to { opacity: 1; transform: translateY(0); }
        }
        @keyframes spin {
            to { transform: rotate(360deg); }
        }
        .sheet {
            width: min(1520px, 84vw);
            height: min(900px, 84vh);
            display: flex;
            flex-direction: column;
            border-radius: 20px;
            background:
                radial-gradient(640px 220px at 0% 0%, rgba(123, 91, 245, 0.14), transparent 70%),
                #110f1f;
            border: 1px solid rgba(255, 255, 255, 0.09);
            box-shadow:
                0 32px 96px rgba(0, 0, 0, 0.78),
                0 0 0 1px rgba(123, 91, 245, 0.12) inset;
            overflow: hidden;
            animation: sheetIn 180ms cubic-bezier(0.16, 1, 0.3, 1);
        }

        /* Header */
        .hd {
            flex: 0 0 auto;
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: 16px;
            padding: 20px 26px 18px;
            border-bottom: 1px solid rgba(255, 255, 255, 0.07);
        }
        .title-wrap {
            display: flex;
            align-items: center;
            gap: 14px;
            min-width: 0;
        }
        .icon-badge {
            width: 40px;
            height: 40px;
            border-radius: 12px;
            background: rgba(123, 91, 245, 0.18);
            border: 1px solid rgba(123, 91, 245, 0.38);
            color: #c4b5fd;
            display: flex;
            align-items: center;
            justify-content: center;
            flex: 0 0 auto;
        }
        .icon-badge svg {
            width: 20px;
            height: 20px;
            display: block;
        }
        .title-text {
            display: flex;
            flex-direction: column;
            gap: 3px;
            min-width: 0;
        }
        .title {
            font-size: 19px;
            font-weight: 700;
            color: #ffffff;
            letter-spacing: -0.02em;
            line-height: 1.2;
        }
        .sub {
            font-size: 12.5px;
            color: rgba(255, 255, 255, 0.55);
            line-height: 1.2;
        }
        .sub.accent {
            color: #fbbf24;
            font-weight: 600;
        }
        .hd-acts {
            display: flex;
            align-items: center;
            gap: 10px;
            flex: 0 0 auto;
        }

        /* Buttons */
        .btn {
            height: 36px;
            padding: 0 15px;
            border-radius: 999px;
            border: 1px solid rgba(255, 255, 255, 0.1);
            background: rgba(255, 255, 255, 0.05);
            color: rgba(255, 255, 255, 0.88);
            font-size: 13px;
            font-weight: 600;
            font-family: inherit;
            cursor: pointer;
            display: inline-flex;
            align-items: center;
            justify-content: center;
            gap: 7px;
            transition: background 0.15s ease, border-color 0.15s ease, color 0.15s ease, transform 0.1s ease;
            white-space: nowrap;
            outline: none;
        }
        .btn:hover:not(:disabled) {
            background: rgba(255, 255, 255, 0.11);
            border-color: rgba(255, 255, 255, 0.2);
            color: #ffffff;
        }
        .btn:active:not(:disabled) {
            transform: scale(0.98);
        }
        .btn:disabled {
            opacity: 0.55;
            cursor: default;
        }
        .btn.primary {
            background: #7b5bf5;
            border-color: rgba(167, 139, 250, 0.55);
            color: #ffffff;
            box-shadow: 0 4px 16px rgba(123, 91, 245, 0.28);
        }
        .btn.primary:hover:not(:disabled) {
            background: #8a6df7;
            border-color: rgba(196, 181, 253, 0.7);
        }
        .btn.update {
            height: 30px;
            padding: 0 12px;
            font-size: 12px;
            background: rgba(245, 158, 11, 0.16);
            border-color: rgba(251, 191, 36, 0.45);
            color: #fcd34d;
        }
        .btn.update:hover:not(:disabled) {
            background: rgba(245, 158, 11, 0.26);
            border-color: rgba(251, 191, 36, 0.7);
            color: #fef3c7;
        }
        .btn.install {
            height: 30px;
            padding: 0 13px;
            font-size: 12px;
            background: rgba(123, 91, 245, 0.18);
            border-color: rgba(123, 91, 245, 0.42);
            color: #ddd6fe;
        }
        .btn.install:hover:not(:disabled) {
            background: #7b5bf5;
            border-color: #8a6df7;
            color: #ffffff;
        }
        .btn.icon-only {
            width: 32px;
            height: 32px;
            padding: 0;
            border-radius: 10px;
            background: transparent;
            border-color: transparent;
            color: rgba(255, 255, 255, 0.42);
        }
        .btn.icon-only:hover:not(:disabled) {
            background: rgba(239, 68, 68, 0.14);
            border-color: rgba(239, 68, 68, 0.32);
            color: #fca5a5;
        }
        .close-btn {
            width: 36px;
            height: 36px;
            border-radius: 50%;
            border: 1px solid rgba(255, 255, 255, 0.1);
            background: rgba(255, 255, 255, 0.04);
            color: rgba(255, 255, 255, 0.7);
            cursor: pointer;
            display: inline-flex;
            align-items: center;
            justify-content: center;
            transition: background 0.15s ease, color 0.15s ease, border-color 0.15s ease;
            outline: none;
        }
        .close-btn:hover {
            background: rgba(255, 255, 255, 0.13);
            border-color: rgba(255, 255, 255, 0.22);
            color: #ffffff;
        }
        .spin svg {
            animation: spin 0.85s linear infinite;
        }

        /* Toolbar */
        .bar {
            flex: 0 0 auto;
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: 14px;
            padding: 14px 26px;
            border-bottom: 1px solid rgba(255, 255, 255, 0.06);
            background: rgba(255, 255, 255, 0.015);
            flex-wrap: wrap;
        }
        .search-wrap {
            position: relative;
            flex: 1 1 260px;
            display: flex;
            align-items: center;
        }
        .search-ico {
            position: absolute;
            left: 14px;
            color: rgba(255, 255, 255, 0.42);
            display: flex;
            pointer-events: none;
        }
        .search {
            width: 100%;
            height: 38px;
            padding: 0 14px 0 40px;
            border-radius: 999px;
            border: 1px solid rgba(255, 255, 255, 0.09);
            background: rgba(255, 255, 255, 0.045);
            color: #ffffff;
            font-size: 13.5px;
            font-family: inherit;
            outline: none;
            transition: border-color 0.15s ease, background 0.15s ease;
        }
        .search::placeholder {
            color: rgba(255, 255, 255, 0.38);
        }
        .search:focus {
            border-color: rgba(123, 91, 245, 0.65);
            background: rgba(255, 255, 255, 0.07);
        }
        .tabs {
            display: inline-flex;
            align-items: center;
            padding: 4px;
            border-radius: 999px;
            background: rgba(255, 255, 255, 0.04);
            border: 1px solid rgba(255, 255, 255, 0.07);
            gap: 2px;
            flex: 0 0 auto;
        }
        .tab {
            height: 30px;
            padding: 0 14px;
            border-radius: 999px;
            border: 0;
            background: transparent;
            color: rgba(255, 255, 255, 0.6);
            font-size: 12.5px;
            font-weight: 600;
            font-family: inherit;
            cursor: pointer;
            display: inline-flex;
            align-items: center;
            gap: 6px;
            transition: background 0.18s cubic-bezier(0.16, 1, 0.3, 1), color 0.18s ease;
            outline: none;
        }
        .tab:hover {
            color: rgba(255, 255, 255, 0.92);
        }
        .tab.active {
            background: #7b5bf5;
            color: #ffffff;
        }
        .tab-count {
            font-size: 11px;
            font-weight: 700;
            padding: 1px 6px;
            border-radius: 99px;
            background: rgba(255, 255, 255, 0.1);
            color: inherit;
            transition: background 0.18s ease;
        }
        .tab.active .tab-count {
            background: rgba(255, 255, 255, 0.22);
        }

        /* Body */
        .body {
            flex: 1 1 auto;
            min-height: 0;
            overflow-y: auto;
            padding: 20px 26px 26px;
        }
        .body-inner {
            display: flex;
            flex-direction: column;
            gap: 22px;
        }
        .body-inner.swap-anim {
            animation: tabSwap 160ms cubic-bezier(0.16, 1, 0.3, 1);
        }
        .body::-webkit-scrollbar {
            width: 8px;
        }
        .body::-webkit-scrollbar-track {
            background: transparent;
        }
        .body::-webkit-scrollbar-thumb {
            background: rgba(255, 255, 255, 0.14);
            border-radius: 99px;
            border: 2px solid transparent;
            background-clip: content-box;
        }
        .body::-webkit-scrollbar-thumb:hover {
            background: rgba(255, 255, 255, 0.26);
            border: 2px solid transparent;
            background-clip: content-box;
        }
        .section {
            display: flex;
            flex-direction: column;
            gap: 12px;
        }
        .sec-hd {
            display: flex;
            align-items: center;
            justify-content: space-between;
            font-size: 11.5px;
            font-weight: 700;
            text-transform: uppercase;
            letter-spacing: 0.08em;
            color: rgba(255, 255, 255, 0.46);
            padding: 0 2px;
        }
        .grid {
            display: grid;
            grid-template-columns: repeat(3, minmax(0, 1fr));
            gap: 16px;
        }
        @media (max-width: 1120px) {
            .grid {
                grid-template-columns: repeat(2, minmax(0, 1fr));
            }
        }
        @media (max-width: 720px) {
            .grid {
                grid-template-columns: 1fr;
            }
        }

        /* Cards */
        .card {
            display: flex;
            flex-direction: column;
            justify-content: space-between;
            gap: 14px;
            padding: 16px 18px;
            border-radius: 15px;
            background: rgba(255, 255, 255, 0.032);
            border: 1px solid rgba(255, 255, 255, 0.075);
            transition: border-color 0.16s ease, background 0.16s ease;
            min-height: 134px;
        }
        .card:hover {
            background: rgba(255, 255, 255, 0.052);
            border-color: rgba(123, 91, 245, 0.38);
        }
        .card.installed {
            background: linear-gradient(180deg, rgba(123, 91, 245, 0.06) 0%, rgba(255, 255, 255, 0.028) 100%);
            border-color: rgba(123, 91, 245, 0.2);
        }
        .card.installed:hover {
            border-color: rgba(123, 91, 245, 0.48);
        }
        .card-top {
            display: flex;
            align-items: flex-start;
            justify-content: space-between;
            gap: 12px;
        }
        .name-col {
            display: flex;
            flex-direction: column;
            gap: 6px;
            min-width: 0;
            flex: 1;
        }
        .name-row {
            display: flex;
            align-items: center;
            gap: 8px;
            flex-wrap: wrap;
        }
        .status-dot {
            width: 7px;
            height: 7px;
            border-radius: 50%;
            background: rgba(255, 255, 255, 0.22);
            flex: 0 0 auto;
            transition: background 0.18s ease, box-shadow 0.18s ease;
        }
        .status-dot.on {
            background: #22c55e;
            box-shadow: 0 0 8px rgba(34, 197, 94, 0.55);
        }
        .name {
            font-size: 15px;
            font-weight: 700;
            color: #ffffff;
            letter-spacing: -0.01em;
            line-height: 1.3;
        }
        .ver {
            font-size: 11px;
            font-weight: 600;
            padding: 2px 8px;
            border-radius: 99px;
            background: rgba(123, 91, 245, 0.16);
            color: #c4b5fd;
            border: 1px solid rgba(123, 91, 245, 0.26);
            line-height: 1.3;
        }
        .desc {
            font-size: 13px;
            color: rgba(255, 255, 255, 0.66);
            line-height: 1.5;
            display: -webkit-box;
            -webkit-line-clamp: 2;
            -webkit-box-orient: vertical;
            overflow: hidden;
        }
        .card-ft {
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: 10px;
            padding-top: 10px;
            border-top: 1px solid rgba(255, 255, 255, 0.055);
        }
        .author {
            font-size: 12px;
            color: rgba(255, 255, 255, 0.44);
            white-space: nowrap;
            overflow: hidden;
            text-overflow: ellipsis;
            min-width: 0;
        }
        .acts {
            display: flex;
            align-items: center;
            gap: 8px;
            flex: 0 0 auto;
        }

        /* Toggle Switch */
        .switch {
            position: relative;
            width: 42px;
            height: 24px;
            border-radius: 999px;
            border: 1px solid rgba(255, 255, 255, 0.12);
            background: rgba(255, 255, 255, 0.12);
            cursor: pointer;
            transition: background 0.18s ease, border-color 0.18s ease;
            padding: 0;
            flex: 0 0 auto;
            outline: none;
        }
        .switch::after {
            content: "";
            position: absolute;
            top: 2px;
            left: 2px;
            width: 18px;
            height: 18px;
            border-radius: 50%;
            background: #ffffff;
            box-shadow: 0 2px 5px rgba(0, 0, 0, 0.35);
            transition: transform 0.18s cubic-bezier(0.16, 1, 0.3, 1);
        }
        .switch.on {
            background: #7b5bf5;
            border-color: rgba(167, 139, 250, 0.6);
        }
        .switch.on::after {
            transform: translateX(18px);
        }

        /* Empty state */
        .empty {
            padding: 56px 20px;
            text-align: center;
            color: rgba(255, 255, 255, 0.48);
            font-size: 14px;
        }
    `;
}

async function refreshModalData(checkUpdates: boolean): Promise<void> {
    modalState.loading = true;
    modalState.statusText = checkUpdates ? "Checking for updates..." : "Loading plugins...";
    modalState.hasUpdates = false;
    updateModalUI(false);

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
        modalState.hasUpdates = updateCount > 0;
        setPendingPluginUpdates(
            installedEntries
                .filter((p) => Boolean(p.update))
                .map((p) => ({
                    fileName: p.fileName,
                    name: p.name,
                    currentVersion: p.version,
                    newVersion: p.update!.newVersion,
                    newContent: p.update!.newContent,
                    changelog: p.update!.changelog,
                    updateUrl: p.update!.updateUrl,
                    registryVersion: p.update!.registryVersion,
                }))
        );
        modalState.statusText = updateCount > 0
            ? `${updateCount} ${updateCount === 1 ? "update" : "updates"} available`
            : checkUpdates
              ? `All plugins up to date · ${installedEntries.length} installed`
              : `${installedEntries.length} installed · ${availableEntries.length} available`;
    } catch (err) {
        logger.error(`Plugins modal refresh failed: ${(err as Error).message}`);
        modalState.statusText = "Could not load plugin catalog";
    } finally {
        modalState.loading = false;
        updateModalUI(false);
    }
}

export function closePluginsModal(): void {
    modalState.open = false;
    document.getElementById(HOST_ID)?.remove();
}

export function openPluginsModal(): void {
    modalState.open = true;
    modalState.query = "";
    ensureShell();
    updateModalUI(false);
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

function ensureShell(): ShadowRoot {
    let host = document.getElementById(HOST_ID);
    if (host?.shadowRoot && host.shadowRoot.getElementById("pm-sheet")) {
        return host.shadowRoot;
    }

    if (!host) {
        host = document.createElement("div");
        host.id = HOST_ID;
        document.body.appendChild(host);
    }
    const shadow = host.shadowRoot || host.attachShadow({ mode: "open" });

    shadow.innerHTML = `
        <style>${getShadowStyles()}</style>
        <div class="backdrop" id="pm-backdrop">
            <div class="sheet" id="pm-sheet">
                <div class="hd">
                    <div class="title-wrap">
                        <div class="icon-badge">${getPluginIcon()}</div>
                        <div class="title-text">
                            <div class="title">Plugins</div>
                            <div class="sub" id="pm-sub">Loading plugins...</div>
                        </div>
                    </div>
                    <div class="hd-acts">
                        <button type="button" class="btn primary" id="pm-refresh-btn" data-pm-refresh="1">${ICON_REFRESH} Refresh</button>
                        <button type="button" class="btn" data-pm-folder="1">${ICON_FOLDER} Folder</button>
                        <button type="button" class="close-btn" data-pm-close="1" title="Close (Esc)">${ICON_CLOSE}</button>
                    </div>
                </div>
                <div class="bar">
                    <div class="search-wrap">
                        <span class="search-ico">${ICON_SEARCH}</span>
                        <input id="pm-search" class="search" type="search" placeholder="Search plugins..." spellcheck="false" />
                    </div>
                    <div class="tabs">
                        <button type="button" class="tab active" data-pm-filter="all">All <span class="tab-count" id="pm-cnt-all">0</span></button>
                        <button type="button" class="tab" data-pm-filter="installed">Installed <span class="tab-count" id="pm-cnt-installed">0</span></button>
                        <button type="button" class="tab" data-pm-filter="available">Available <span class="tab-count" id="pm-cnt-available">0</span></button>
                    </div>
                </div>
                <div class="body" id="pm-body"></div>
            </div>
        </div>
    `;

    const backdrop = shadow.getElementById("pm-backdrop");
    if (backdrop) {
        backdrop.addEventListener("mousedown", (e) => {
            backdropDownOnBackdrop = e.target === backdrop;
        });
        backdrop.addEventListener("click", (e) => {
            if (e.target === backdrop && backdropDownOnBackdrop) {
                closePluginsModal();
            }
            backdropDownOnBackdrop = false;
        });
    }

    const searchInput = shadow.getElementById("pm-search") as HTMLInputElement | null;
    if (searchInput) {
        const stopKey = (e: KeyboardEvent) => {
            if (e.key !== "Escape") e.stopPropagation();
        };
        searchInput.addEventListener("keydown", stopKey);
        searchInput.addEventListener("keyup", stopKey);
        searchInput.addEventListener("input", () => {
            modalState.query = searchInput.value;
            updateModalUI(false);
        });
    }

    const sheet = shadow.getElementById("pm-sheet");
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
            if ((f === "all" || f === "installed" || f === "available") && f !== modalState.filter) {
                modalState.filter = f;
                const bodyEl = shadow.getElementById("pm-body");
                if (bodyEl) bodyEl.scrollTop = 0;
                updateModalUI(true);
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
            // Smooth in-place toggle without rebuilding the grid
            toggleBtn.classList.toggle("on", entry.enabled);
            toggleBtn.title = entry.enabled ? "Disable plugin" : "Enable plugin";
            const dot = toggleBtn.closest(".card")?.querySelector(".status-dot");
            if (dot) dot.classList.toggle("on", entry.enabled);
            const subEl = shadow.getElementById("pm-sub");
            if (subEl) subEl.textContent = modalState.statusText;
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
                installBtn.innerHTML = `${ICON_DOWNLOAD} Install`;
            }
        }
    });

    return shadow;
}

function updateModalUI(animateSwap: boolean): void {
    if (!modalState.open) {
        document.getElementById(HOST_ID)?.remove();
        return;
    }

    const shadow = ensureShell();

    // Update subtitle
    const subEl = shadow.getElementById("pm-sub");
    if (subEl) {
        subEl.textContent = modalState.statusText || `${modalState.installed.length} installed`;
        subEl.classList.toggle("accent", modalState.hasUpdates);
    }

    // Update refresh button
    const refreshBtn = shadow.getElementById("pm-refresh-btn") as HTMLButtonElement | null;
    if (refreshBtn) {
        refreshBtn.disabled = modalState.loading;
        refreshBtn.classList.toggle("spin", modalState.loading);
        refreshBtn.innerHTML = `${ICON_REFRESH} ${modalState.loading ? "Checking..." : "Refresh"}`;
    }

    // Update tab counts & active tab
    const cntAll = shadow.getElementById("pm-cnt-all");
    const cntInst = shadow.getElementById("pm-cnt-installed");
    const cntAvail = shadow.getElementById("pm-cnt-available");
    if (cntAll) cntAll.textContent = String(modalState.installed.length + modalState.available.length);
    if (cntInst) cntInst.textContent = String(modalState.installed.length);
    if (cntAvail) cntAvail.textContent = String(modalState.available.length);

    shadow.querySelectorAll<HTMLElement>("[data-pm-filter]").forEach((btn) => {
        btn.classList.toggle("active", btn.dataset.pmFilter === modalState.filter);
    });

    // Update body content only
    const q = modalState.query.trim().toLowerCase();
    const matchQ = (name: string, desc: string, author: string) =>
        !q || `${name} ${desc} ${author}`.toLowerCase().includes(q);

    const installed = modalState.filter === "available"
        ? []
        : modalState.installed.filter((p) => matchQ(p.name, p.description, p.author));
    const available = modalState.filter === "installed"
        ? []
        : modalState.available.filter((a) => matchQ(a.mod.name || "", a.mod.description || "", a.mod.author || ""));

    const installedHtml = installed.length
        ? `
        <div class="section">
            <div class="sec-hd"><span>Installed</span><span>${installed.length}</span></div>
            <div class="grid">
                ${installed
                    .map(
                        (p) => `
                        <div class="card installed">
                            <div class="card-top">
                                <div class="name-col">
                                    <div class="name-row">
                                        <span class="status-dot ${p.enabled ? "on" : ""}" title="${p.enabled ? "Active" : "Disabled"}"></span>
                                        <span class="name">${escapeHtml(p.name)}</span>
                                        <span class="ver">v${escapeHtml(p.version)}</span>
                                    </div>
                                    <div class="desc" title="${escapeHtml(p.description)}">${escapeHtml(p.description)}</div>
                                </div>
                                <button type="button" class="switch ${p.enabled ? "on" : ""}" data-pm-toggle="${escapeHtml(p.fileName)}" title="${p.enabled ? "Disable plugin" : "Enable plugin"}"></button>
                            </div>
                            <div class="card-ft">
                                <span class="author">By ${escapeHtml(p.author)}</span>
                                <div class="acts">
                                    ${
                                        p.update
                                            ? `<button type="button" class="btn update" data-pm-update="${escapeHtml(p.fileName)}">Update v${escapeHtml(p.update.newVersion)}</button>`
                                            : ""
                                    }
                                    <button type="button" class="btn icon-only" data-pm-delete="${escapeHtml(p.fileName)}" title="Delete plugin">${ICON_TRASH}</button>
                                </div>
                            </div>
                        </div>`
                    )
                    .join("")}
            </div>
        </div>`
        : "";

    const availableHtml = available.length
        ? `
        <div class="section">
            <div class="sec-hd"><span>Available in Hub</span><span>${available.length}</span></div>
            <div class="grid">
                ${available
                    .map(
                        (a) => `
                        <div class="card">
                            <div class="card-top">
                                <div class="name-col">
                                    <div class="name-row">
                                        <span class="name">${escapeHtml(a.mod.name || a.fileName)}</span>
                                        <span class="ver">v${escapeHtml(a.mod.version || "1.0.0")}</span>
                                    </div>
                                    <div class="desc" title="${escapeHtml(a.mod.description || "")}">${escapeHtml(a.mod.description || "No description provided.")}</div>
                                </div>
                            </div>
                            <div class="card-ft">
                                <span class="author">By ${escapeHtml(a.mod.author || "Unknown")}</span>
                                <div class="acts">
                                    <button type="button" class="btn install" data-pm-install="${escapeHtml(a.fileName)}">${ICON_DOWNLOAD} Install</button>
                                </div>
                            </div>
                        </div>`
                    )
                    .join("")}
            </div>
        </div>`
        : "";

    const bodyContent =
        installedHtml || availableHtml
            ? `${installedHtml}${availableHtml}`
            : `<div class="empty">${modalState.loading ? "Loading plugins..." : "No matching plugins found."}</div>`;

    const bodyEl = shadow.getElementById("pm-body");
    if (bodyEl) {
        bodyEl.innerHTML = `<div class="body-inner ${animateSwap ? "swap-anim" : ""}">${bodyContent}</div>`;
    }
}

import { join } from "path";
import { shell } from "electron";
import ModManager from "../../../core/ModManager";
import Properties from "../../../core/Properties";
import ExtractMetaData from "../../../utils/ExtractMetaData";
import { FILE_EXTENSIONS } from "../../../constants";
import { getPluginIcon } from "../../../utils/icons";
import { getLogger } from "../../../utils/logger";
import { openPluginsModal } from "./pluginsModal";
import { isPopupPanelsEnabled } from "./routeModal";

const logger = getLogger("PluginUpdateBadge");

const PILL_WRAP_ID = "imberio-plugin-upd-wrap";
const DRAWER_HOST_ID = "imberio-plugin-upd-drawer-host";
const STYLE_ID = "imberio-plugin-upd-css";

export interface PendingPluginUpdate {
    fileName: string;
    name: string;
    currentVersion: string;
    newVersion: string;
    newContent: string;
    changelog: string;
    updateUrl?: string;
    registryVersion?: string | null;
}

interface PluginUpdateBadgeState {
    updates: PendingPluginUpdate[];
    drawerOpen: boolean;
    checking: boolean;
    updatingFile: string; // "" | "__all__" | fileName
    errorMsg: string;
}

const badgeState: PluginUpdateBadgeState = {
    updates: [],
    drawerOpen: false,
    checking: false,
    updatingFile: "",
    errorMsg: "",
};

let listenersBound = false;
let periodicTimer: ReturnType<typeof setInterval> | null = null;

function escapeHtml(text: string): string {
    return String(text || "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#39;");
}

function ensureBadgeStyles(): void {
    if (document.getElementById(STYLE_ID)) return;
    const style = document.createElement("style");
    style.id = STYLE_ID;
    style.textContent = `
        .imberio-pupd-wrap {
            position: relative;
            display: inline-flex;
            align-items: center;
            justify-content: center;
            margin-right: 10px;
            padding: 4px 2px;
            flex: none;
            z-index: 41;
            overflow: visible !important;
        }
        .imberio-pupd-btn {
            position: relative;
            width: 34px;
            height: 34px;
            padding: 0;
            border-radius: 50%;
            border: 1px solid rgba(167, 139, 250, 0.55);
            background: rgba(123, 91, 245, 0.22);
            color: #ede9fe;
            cursor: pointer;
            display: inline-flex;
            align-items: center;
            justify-content: center;
            transition: background 0.16s ease, border-color 0.16s ease, box-shadow 0.16s ease;
            outline: none;
            box-sizing: border-box;
        }
        .imberio-pupd-btn:hover {
            background: rgba(123, 91, 245, 0.4);
            border-color: rgba(196, 181, 253, 0.92);
            box-shadow: inset 0 0 0 1px rgba(196, 181, 253, 0.28);
            color: #ffffff;
        }
        .imberio-pupd-btn svg {
            width: 16px;
            height: 16px;
            display: block;
            pointer-events: none;
        }
        .imberio-pupd-count {
            position: absolute;
            top: -3px;
            right: -3px;
            min-width: 16px;
            height: 16px;
            padding: 0 4px;
            border-radius: 999px;
            background: #22c55e;
            color: #052e16;
            border: 2px solid #0e0c1b;
            font-size: 9.5px;
            font-weight: 800;
            line-height: 12px;
            display: inline-flex;
            align-items: center;
            justify-content: center;
            box-shadow: 0 0 8px rgba(34, 197, 94, 0.6);
            pointer-events: none;
            box-sizing: border-box;
        }
    `;
    document.head.appendChild(style);
}

function getDrawerShadowStyles(): string {
    return `
        :host {
            all: initial;
            position: fixed;
            top: 66px;
            right: 24px;
            z-index: 2147483001;
            font-family: "Plus Jakarta Sans", "Segoe UI", -apple-system, BlinkMacSystemFont, Roboto, sans-serif;
            color: #f4f4f8;
            -webkit-font-smoothing: antialiased;
        }
        *, *::before, *::after {
            box-sizing: border-box;
        }
        @keyframes drawerIn {
            from { opacity: 0; transform: translateY(-8px) scale(0.985); }
            to { opacity: 1; transform: translateY(0) scale(1); }
        }
        .drawer {
            width: min(440px, calc(100vw - 32px));
            max-height: min(74vh, 560px);
            display: flex;
            flex-direction: column;
            border-radius: 18px;
            background:
                radial-gradient(420px 180px at 0% 0%, rgba(123, 91, 245, 0.16), transparent 70%),
                #110f1f;
            backdrop-filter: blur(20px);
            -webkit-backdrop-filter: blur(20px);
            border: 1px solid rgba(255, 255, 255, 0.1);
            box-shadow:
                0 28px 80px rgba(0, 0, 0, 0.78),
                0 0 0 1px rgba(123, 91, 245, 0.14) inset;
            overflow: hidden;
            animation: drawerIn 160ms cubic-bezier(0.16, 1, 0.3, 1);
        }
        .hd {
            flex: 0 0 auto;
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: 14px;
            padding: 18px 22px 16px;
            border-bottom: 1px solid rgba(255, 255, 255, 0.08);
        }
        .hd-left {
            display: flex;
            align-items: center;
            gap: 13px;
            min-width: 0;
        }
        .badge {
            width: 38px;
            height: 38px;
            border-radius: 11px;
            background: rgba(123, 91, 245, 0.18);
            border: 1px solid rgba(123, 91, 245, 0.4);
            color: #c4b5fd;
            display: flex;
            align-items: center;
            justify-content: center;
            flex: 0 0 auto;
        }
        .badge svg { width: 18px; height: 18px; display: block; }
        .title {
            font-size: 15.5px;
            font-weight: 700;
            color: #ffffff;
            letter-spacing: -0.015em;
            line-height: 1.25;
        }
        .sub {
            margin-top: 4px;
            font-size: 12px;
            color: rgba(255, 255, 255, 0.55);
        }
        .close {
            width: 32px;
            height: 32px;
            border-radius: 50%;
            border: 1px solid rgba(255, 255, 255, 0.1);
            background: rgba(255, 255, 255, 0.04);
            color: rgba(255, 255, 255, 0.68);
            cursor: pointer;
            display: inline-flex;
            align-items: center;
            justify-content: center;
            transition: background 0.15s ease, color 0.15s ease, border-color 0.15s ease;
            flex: 0 0 auto;
            outline: none;
        }
        .close:hover {
            background: rgba(255, 255, 255, 0.14);
            border-color: rgba(255, 255, 255, 0.24);
            color: #ffffff;
        }
        .list {
            flex: 1 1 auto;
            min-height: 0;
            overflow-y: auto;
            padding: 16px 20px 18px;
            display: flex;
            flex-direction: column;
            gap: 12px;
        }
        .list::-webkit-scrollbar { width: 7px; }
        .list::-webkit-scrollbar-track { background: transparent; }
        .list::-webkit-scrollbar-thumb {
            background: rgba(255, 255, 255, 0.14);
            border-radius: 99px;
            border: 2px solid transparent;
            background-clip: content-box;
        }
        .item {
            padding: 15px 16px;
            border-radius: 14px;
            background: rgba(255, 255, 255, 0.035);
            border: 1px solid rgba(255, 255, 255, 0.08);
            display: flex;
            flex-direction: column;
            gap: 10px;
        }
        .item-top {
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: 10px;
        }
        .item-name {
            font-size: 14.5px;
            font-weight: 700;
            color: #ffffff;
            line-height: 1.25;
        }
        .ver-row {
            margin-top: 4px;
            display: flex;
            align-items: center;
            gap: 6px;
            font-size: 11.5px;
            color: rgba(255, 255, 255, 0.52);
        }
        .ver-pill {
            padding: 2px 8px;
            border-radius: 99px;
            background: rgba(34, 197, 94, 0.16);
            border: 1px solid rgba(52, 211, 153, 0.38);
            color: #6ee7b7;
            font-size: 11px;
            font-weight: 700;
        }
        .notes-title {
            font-size: 10.5px;
            font-weight: 700;
            text-transform: uppercase;
            letter-spacing: 0.07em;
            color: #a78bfa;
            margin-bottom: 5px;
        }
        .notes-ul {
            margin: 0;
            padding-left: 16px;
            font-size: 12.5px;
            line-height: 1.55;
            color: rgba(230, 228, 242, 0.8);
        }
        .notes-ul li { margin-bottom: 4px; }
        .notes-ul li:last-child { margin-bottom: 0; }
        .notes-empty {
            font-size: 12px;
            color: rgba(255, 255, 255, 0.45);
            font-style: italic;
        }
        .item-acts {
            display: flex;
            align-items: center;
            gap: 8px;
        }
        .mini-btn {
            height: 30px;
            padding: 0 13px;
            border-radius: 999px;
            border: 1px solid rgba(167, 139, 250, 0.48);
            background: rgba(123, 91, 245, 0.22);
            color: #ede9fe;
            font-size: 12px;
            font-weight: 700;
            font-family: inherit;
            cursor: pointer;
            transition: background 0.14s ease, border-color 0.14s ease, color 0.14s ease;
            outline: none;
            white-space: nowrap;
        }
        .mini-btn:hover:not(:disabled) {
            background: #7b5bf5;
            border-color: #8b6df7;
            color: #ffffff;
        }
        .mini-btn:disabled { opacity: 0.55; cursor: default; }
        .mini-link {
            border: 0;
            background: transparent;
            color: rgba(255, 255, 255, 0.5);
            font-size: 11.5px;
            font-family: inherit;
            cursor: pointer;
            padding: 4px 6px;
        }
        .mini-link:hover { color: #c4b5fd; text-decoration: underline; }
        .err {
            margin: 12px 20px 0;
            padding: 10px 13px;
            border-radius: 10px;
            background: rgba(239, 68, 68, 0.14);
            border: 1px solid rgba(239, 68, 68, 0.35);
            color: #fecaca;
            font-size: 12.5px;
        }
        .foot {
            flex: 0 0 auto;
            display: flex;
            align-items: center;
            gap: 10px;
            padding: 16px 20px 18px;
            border-top: 1px solid rgba(255, 255, 255, 0.08);
            background: rgba(255, 255, 255, 0.02);
        }
        .btn {
            flex: 1;
            height: 40px;
            border: 1px solid rgba(167, 139, 250, 0.5);
            border-radius: 999px;
            background: #7b5bf5;
            color: #ffffff;
            font-size: 13.5px;
            font-weight: 700;
            font-family: inherit;
            cursor: pointer;
            transition: background 0.15s ease, border-color 0.15s ease, opacity 0.15s ease;
            outline: none;
            box-shadow: 0 6px 20px rgba(123, 91, 245, 0.3);
        }
        .btn:hover:not(:disabled) {
            background: #8b6df7;
            border-color: rgba(196, 181, 253, 0.75);
        }
        .btn:disabled { opacity: 0.6; cursor: default; }
        .btn.ghost {
            flex: 0 0 auto;
            padding: 0 18px;
            background: rgba(255, 255, 255, 0.06);
            border-color: rgba(255, 255, 255, 0.12);
            color: rgba(255, 255, 255, 0.86);
            font-size: 13px;
            font-weight: 600;
            box-shadow: none;
        }
        .btn.ghost:hover {
            background: rgba(255, 255, 255, 0.12);
            border-color: rgba(255, 255, 255, 0.22);
            color: #ffffff;
        }
    `;
}

function applyPluginUpdates(targets: PendingPluginUpdate[]): void {
    if (!targets.length) return;
    try {
        for (const item of targets) {
            ModManager.saveModFile(item.fileName, "plugin", item.newContent);
        }
        badgeState.drawerOpen = false;
        badgeState.updates = badgeState.updates.filter((u) => !targets.some((t) => t.fileName === u.fileName));
        renderPluginUpdateBadgeUI();
        setTimeout(() => {
            location.reload();
        }, 180);
    } catch (err) {
        badgeState.updatingFile = "";
        badgeState.errorMsg = (err as Error).message || "Could not apply plugin update";
        renderPluginUpdateBadgeUI();
    }
}

export function renderPluginUpdateBadgeUI(): void {
    const count = badgeState.updates.length;
    const existingWrap = document.getElementById(PILL_WRAP_ID);
    const existingDrawer = document.getElementById(DRAWER_HOST_ID);

    if (count === 0) {
        existingWrap?.remove();
        existingDrawer?.remove();
        badgeState.drawerOpen = false;
        return;
    }

    ensureBadgeStyles();

    let wrap = existingWrap;
    if (!wrap || !wrap.isConnected) {
        const anchor =
            document.querySelector<HTMLElement>('[class*="horizontal-nav-bar"] [class*="buttons-container"]') ||
            document.querySelector<HTMLElement>('[class*="horizontal-nav-bar"] [class*="menu-button-container"]')?.parentElement ||
            document.querySelector<HTMLElement>('[class*="horizontal-nav-bar"]');
        if (anchor) {
            wrap = document.createElement("div");
            wrap.id = PILL_WRAP_ID;
            wrap.className = "imberio-pupd-wrap";
            // Place right after the App Update pill if present, otherwise first on the top-right action bar
            const appPill = anchor.querySelector("#imberio-update-pill-wrap");
            if (appPill && appPill.parentElement === anchor) {
                appPill.insertAdjacentElement("afterend", wrap);
            } else if (anchor.firstElementChild) {
                anchor.insertBefore(wrap, anchor.firstElementChild);
            } else {
                anchor.appendChild(wrap);
            }
        }
    }

    if (wrap) {
        wrap.innerHTML = `
            <button type="button" id="imberio-plugin-upd-btn" class="imberio-pupd-btn" aria-label="Plugin updates available">
                ${getPluginIcon()}
                <span class="imberio-pupd-count">${count}</span>
            </button>
        `;
        wrap.querySelector("#imberio-plugin-upd-btn")?.addEventListener("click", (e) => {
            e.stopPropagation();
            badgeState.drawerOpen = !badgeState.drawerOpen;
            badgeState.errorMsg = "";
            renderPluginUpdateBadgeUI();
        });
    }

    if (!badgeState.drawerOpen) {
        existingDrawer?.remove();
        return;
    }

    let host = existingDrawer;
    if (!host) {
        host = document.createElement("div");
        host.id = DRAWER_HOST_ID;
        document.body.appendChild(host);
    }
    const shadow = host.shadowRoot || host.attachShadow({ mode: "open" });
    const busy = Boolean(badgeState.updatingFile);

    const itemsHtml = badgeState.updates
        .map((u) => {
            const notes = (u.changelog || "")
                .split(/\s*;\s*/)
                .map((s) => s.trim())
                .filter(Boolean);
            const notesHtml = notes.length
                ? `<div class="notes-title">What's New</div><ul class="notes-ul">${notes.map((n) => `<li>${escapeHtml(n)}</li>`).join("")}</ul>`
                : `<div class="notes-empty">Bug fixes and improvements.</div>`;
            const isUpdatingThis = badgeState.updatingFile === u.fileName || badgeState.updatingFile === "__all__";
            const showSource = u.registryVersion !== u.newVersion && Boolean(u.updateUrl);

            return `
                <div class="item">
                    <div class="item-top">
                        <div>
                            <div class="item-name">${escapeHtml(u.name)}</div>
                            <div class="ver-row">
                                <span>v${escapeHtml(u.currentVersion)}</span>
                                <span>→</span>
                                <span class="ver-pill">v${escapeHtml(u.newVersion)}</span>
                            </div>
                        </div>
                        <div class="item-acts">
                            ${showSource ? `<button type="button" class="mini-link" data-pupd-src="${escapeHtml(u.updateUrl || "")}">Source</button>` : ""}
                            <button type="button" class="mini-btn" data-pupd-one="${escapeHtml(u.fileName)}" ${busy ? "disabled" : ""}>${isUpdatingThis ? "Updating…" : "Update"}</button>
                        </div>
                    </div>
                    <div>${notesHtml}</div>
                </div>
            `;
        })
        .join("");

    shadow.innerHTML = `
        <style>${getDrawerShadowStyles()}</style>
        <div class="drawer">
            <div class="hd">
                <div class="hd-left">
                    <div class="badge">${getPluginIcon()}</div>
                    <div>
                        <div class="title">Plugin ${count === 1 ? "Update" : "Updates"} Available</div>
                        <div class="sub">${count} ${count === 1 ? "plugin ready to update" : "plugins ready to update"}</div>
                    </div>
                </div>
                <button type="button" class="close" data-pupd-close="1" title="Close">
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg>
                </button>
            </div>
            ${badgeState.errorMsg ? `<div class="err">${escapeHtml(badgeState.errorMsg)}</div>` : ""}
            <div class="list">${itemsHtml}</div>
            <div class="foot">
                <button type="button" class="btn" data-pupd-all="1" ${busy ? "disabled" : ""}>${
                    busy
                        ? "Updating & Reloading…"
                        : count === 1
                          ? "Update & Reload"
                          : `Update All (${count}) & Reload`
                }</button>
                <button type="button" class="btn ghost" data-pupd-open-modal="1">Plugins</button>
            </div>
        </div>
    `;

    shadow.querySelector("[data-pupd-close]")?.addEventListener("click", (e) => {
        e.stopPropagation();
        badgeState.drawerOpen = false;
        renderPluginUpdateBadgeUI();
    });
    shadow.querySelector("[data-pupd-open-modal]")?.addEventListener("click", (e) => {
        e.stopPropagation();
        badgeState.drawerOpen = false;
        renderPluginUpdateBadgeUI();
        if (isPopupPanelsEnabled()) {
            openPluginsModal();
        } else {
            location.hash = "#/settings/enhanced/plugins";
        }
    });
    shadow.querySelector("[data-pupd-all]")?.addEventListener("click", (e) => {
        e.stopPropagation();
        if (badgeState.updatingFile) return;
        badgeState.updatingFile = "__all__";
        renderPluginUpdateBadgeUI();
        applyPluginUpdates([...badgeState.updates]);
    });
    shadow.querySelectorAll<HTMLElement>("[data-pupd-one]").forEach((btn) => {
        btn.addEventListener("click", (e) => {
            e.stopPropagation();
            if (badgeState.updatingFile) return;
            const fileName = btn.dataset.pupdOne;
            const hit = badgeState.updates.find((u) => u.fileName === fileName);
            if (!hit) return;
            badgeState.updatingFile = hit.fileName;
            renderPluginUpdateBadgeUI();
            applyPluginUpdates([hit]);
        });
    });
    shadow.querySelectorAll<HTMLElement>("[data-pupd-src]").forEach((btn) => {
        btn.addEventListener("click", (e) => {
            e.stopPropagation();
            const url = btn.dataset.pupdSrc;
            if (url && /^https?:\/\//i.test(url)) {
                void shell.openExternal(url);
            }
        });
    });
}

export function setPendingPluginUpdates(updates: PendingPluginUpdate[]): void {
    badgeState.updates = updates;
    renderPluginUpdateBadgeUI();
}

export async function checkInstalledPluginUpdates(): Promise<PendingPluginUpdate[]> {
    if (badgeState.checking) return badgeState.updates;
    badgeState.checking = true;
    try {
        const installedFiles = ModManager.getInstalledPlugins().filter((f) => f.endsWith(FILE_EXTENSIONS.PLUGIN));
        const results = await Promise.all(
            installedFiles.map(async (fileName): Promise<PendingPluginUpdate | null> => {
                try {
                    const localMeta = ExtractMetaData.extractMetadataFromFile(join(Properties.pluginsPath, fileName));
                    if (!localMeta) return null;
                    const u = await ModManager.checkUpdateData(fileName);
                    if (u?.hasUpdate && u.newMetaData && u.newContent) {
                        return {
                            fileName,
                            name: localMeta.name || u.newMetaData.name || fileName,
                            currentVersion: localMeta.version || "1.0.0",
                            newVersion: u.newMetaData.version,
                            newContent: u.newContent,
                            changelog: u.changelog || u.newMetaData.changelog || "",
                            updateUrl: u.updateUrl,
                            registryVersion: u.registryVersion,
                        };
                    }
                    return null;
                } catch {
                    return null;
                }
            })
        );
        const found = results.filter((x): x is PendingPluginUpdate => Boolean(x));
        badgeState.updates = found;
        renderPluginUpdateBadgeUI();
        return found;
    } catch (err) {
        logger.warn(`Plugin update check failed: ${(err as Error).message}`);
        return badgeState.updates;
    } finally {
        badgeState.checking = false;
    }
}

export function setupPluginUpdateBadge(): void {
    if (listenersBound) return;
    listenersBound = true;

    document.addEventListener("click", (e) => {
        if (!badgeState.drawerOpen) return;
        const path = typeof e.composedPath === "function" ? e.composedPath() : [];
        const drawerHost = document.getElementById(DRAWER_HOST_ID);
        const wrap = document.getElementById(PILL_WRAP_ID);
        if ((drawerHost && path.includes(drawerHost)) || (wrap && path.includes(wrap))) return;
        badgeState.drawerOpen = false;
        renderPluginUpdateBadgeUI();
    });

    window.addEventListener("keydown", (e) => {
        if (e.key === "Escape" && badgeState.drawerOpen) {
            badgeState.drawerOpen = false;
            renderPluginUpdateBadgeUI();
        }
    });

    const obs = new MutationObserver(() => {
        if (badgeState.updates.length > 0 && !document.getElementById(PILL_WRAP_ID)?.isConnected) {
            renderPluginUpdateBadgeUI();
        }
    });
    if (document.body) {
        obs.observe(document.body, { childList: true, subtree: true });
    } else {
        window.addEventListener("DOMContentLoaded", () => {
            if (document.body) obs.observe(document.body, { childList: true, subtree: true });
        }, { once: true });
    }

    // Initial check shortly after boot (non-blocking) + every 15 minutes
    setTimeout(() => {
        void checkInstalledPluginUpdates();
    }, 4000);
    if (!periodicTimer) {
        periodicTimer = setInterval(() => {
            void checkInstalledPluginUpdates();
        }, 15 * 60 * 1000);
    }
}

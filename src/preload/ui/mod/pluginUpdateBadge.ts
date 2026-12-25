import { ipcRenderer, shell } from "electron";
import ModManager, { BatchPluginUpdateItem } from "../../../core/ModManager";
import { IPC_CHANNELS } from "../../../constants";
import { getPluginIcon } from "../../../utils/icons";
import { getLogger } from "../../../utils/logger";
import { openPluginsModal } from "./pluginsModal";
import { isPopupPanelsEnabled } from "./routeModal";
import { findVisibleNavbarAnchor, isMountedInAnchor, onNavbarChange } from "../updates/navbarAnchor";

const logger = getLogger("PluginUpdateBadge");

const PILL_WRAP_ID = "imberio-plugin-upd-wrap";
const DRAWER_HOST_ID = "imberio-plugin-upd-drawer-host";
const STYLE_ID = "imberio-plugin-upd-css";

export type PendingPluginUpdate = BatchPluginUpdateItem;

interface PluginUpdateBadgeState {
    updates: PendingPluginUpdate[];
    drawerOpen: boolean;
    checking: boolean;
    updatingFile: string; // "" | "__all__" | fileName
    errorMsg: string;
    unifiedAppUpdateActive: boolean;
}

const badgeState: PluginUpdateBadgeState = {
    updates: [],
    drawerOpen: false,
    checking: false,
    updatingFile: "",
    errorMsg: "",
    unifiedAppUpdateActive: false,
};

const updateSubscribers = new Set<(updates: PendingPluginUpdate[]) => void>();
let listenersBound = false;
let checkInFlight: Promise<PendingPluginUpdate[]> | null = null;

function notifySubscribers(): void {
    const snapshot = [...badgeState.updates];
    for (const cb of updateSubscribers) {
        try {
            cb(snapshot);
        } catch {
            // ignore subscriber error
        }
    }
}

export function onPendingPluginUpdatesChanged(cb: (updates: PendingPluginUpdate[]) => void): () => void {
    updateSubscribers.add(cb);
    return () => {
        updateSubscribers.delete(cb);
    };
}

export function getPendingPluginUpdates(): PendingPluginUpdate[] {
    return [...badgeState.updates];
}

export function setUnifiedAppUpdateActive(active: boolean): void {
    if (badgeState.unifiedAppUpdateActive === active) return;
    badgeState.unifiedAppUpdateActive = active;
    if (active) badgeState.drawerOpen = false;
    renderPluginUpdateBadgeUI();
}

export async function reloadAppClean(): Promise<void> {
    try {
        const ok = await ipcRenderer.invoke(IPC_CHANNELS.RELOAD_APP_CLEAN);
        if (ok) return;
    } catch {
        // fallback below
    }
    location.reload();
}

/**
 * Atomically writes pending plugin updates to disk without triggering a page reload.
 * Returns human-readable labels for the updated plugins.
 */
export function applyPendingPluginUpdatesToDisk(targets?: PendingPluginUpdate[]): string[] {
    const list = targets ? [...targets] : [...badgeState.updates];
    if (!list.length) return [];
    const appliedLabels: string[] = [];
    const appliedFiles = new Set<string>();
    for (const item of list) {
        ModManager.saveModFile(item.fileName, "plugin", item.newContent);
        appliedFiles.add(item.fileName);
        appliedLabels.push(`${item.name} v${item.newVersion}`);
    }
    badgeState.updates = badgeState.updates.filter((u) => !appliedFiles.has(u.fileName));
    badgeState.drawerOpen = false;
    badgeState.updatingFile = "";
    notifySubscribers();
    renderPluginUpdateBadgeUI();
    return appliedLabels;
}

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
        @keyframes imberioPupdPulse {
            0%, 100% { box-shadow: 0 0 0 0 rgba(52, 211, 153, 0.55); }
            50% { box-shadow: 0 0 0 4px rgba(52, 211, 153, 0); }
        }
        .imberio-pupd-wrap {
            position: relative;
            display: inline-flex;
            align-items: center;
            justify-content: center;
            margin-right: 6px;
            padding: 0;
            flex: none;
            z-index: 41;
            overflow: visible !important;
        }
        .imberio-pupd-btn {
            position: relative;
            width: 34px;
            height: 34px;
            padding: 0;
            border: 0;
            border-radius: 50%;
            background: transparent;
            color: #6ee7b7;
            cursor: pointer;
            display: inline-flex;
            align-items: center;
            justify-content: center;
            transition: transform 0.14s ease, filter 0.14s ease, color 0.14s ease;
            outline: none;
            box-sizing: border-box;
        }
        .imberio-pupd-btn:hover {
            color: #a7f3d0;
            transform: translateY(-1px);
            filter: drop-shadow(0 0 7px rgba(52, 211, 153, 0.55));
        }
        .imberio-pupd-btn svg {
            width: 19px;
            height: 19px;
            display: block;
            pointer-events: none;
        }
        .imberio-pupd-dot {
            position: absolute;
            top: 5px;
            right: 5px;
            width: 7px;
            height: 7px;
            border-radius: 50%;
            background: #34d399;
            border: 1.5px solid #120f28;
            animation: imberioPupdPulse 2s infinite;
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

export async function applyPluginUpdatesAndReload(targets?: PendingPluginUpdate[]): Promise<void> {
    const list = targets ? [...targets] : [...badgeState.updates];
    if (!list.length) return;
    try {
        applyPendingPluginUpdatesToDisk(list);
        await reloadAppClean();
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

    // Suppress separate circular plugin button when Unified App+Plugins Update pill is active
    if (count === 0 || badgeState.unifiedAppUpdateActive) {
        existingWrap?.remove();
        existingDrawer?.remove();
        badgeState.drawerOpen = false;
        return;
    }

    ensureBadgeStyles();

    const anchor = findVisibleNavbarAnchor();
    let wrap = existingWrap;
    if (anchor) {
        if (!wrap) {
            wrap = document.createElement("div");
            wrap.id = PILL_WRAP_ID;
            wrap.className = "imberio-pupd-wrap";
        }
        if (!isMountedInAnchor(wrap, anchor)) {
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
            <button type="button" id="imberio-plugin-upd-btn" class="imberio-pupd-btn" aria-label="${count} plugin ${count === 1 ? "update" : "updates"} available">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3v12"/><path d="m7 10 5 5 5-5"/><path d="M5 20h14"/></svg>
                <span class="imberio-pupd-dot"></span>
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
        void applyPluginUpdatesAndReload([...badgeState.updates]);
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
            void applyPluginUpdatesAndReload([hit]);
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
    notifySubscribers();
    renderPluginUpdateBadgeUI();
}

export async function checkInstalledPluginUpdates(forceRefresh = false): Promise<PendingPluginUpdate[]> {
    if (checkInFlight) return checkInFlight;
    badgeState.checking = true;
    checkInFlight = (async () => {
        try {
            const found = await ModManager.checkAllInstalledPluginUpdates(forceRefresh);
            badgeState.updates = found;
            notifySubscribers();
            renderPluginUpdateBadgeUI();
            return found;
        } catch (err) {
            logger.warn(`Plugin update check failed: ${(err as Error).message}`);
            return badgeState.updates;
        } finally {
            badgeState.checking = false;
            checkInFlight = null;
        }
    })();
    return checkInFlight;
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

    onNavbarChange(() => {
        if (badgeState.updates.length === 0 || badgeState.unifiedAppUpdateActive) return;
        const wrap = document.getElementById(PILL_WRAP_ID);
        const anchor = findVisibleNavbarAnchor();
        if (anchor && !isMountedInAnchor(wrap, anchor)) {
            renderPluginUpdateBadgeUI();
        }
    });
}

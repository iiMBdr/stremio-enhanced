import { shell } from "electron";
import { Marked } from "marked";
import Updater, { LatestClientRelease, UpdateStage } from "../../../core/Updater";
import { BUILD_META, CHANNEL, CLASSES, STORAGE_KEYS, URLS } from "../../../constants";
import Helpers from "../../../utils/Helpers";
import { getLogger } from "../../../utils/logger";
import { showRichAlert } from "../../../components/alert-modal/alertModal";
import { injectUiControlStyles } from "../../../components/ui-controls/uiControlsStyles";
import {
    applyPendingPluginUpdatesToDisk,
    checkInstalledPluginUpdates,
    getPendingPluginUpdates,
    onPendingPluginUpdatesChanged,
    setUnifiedAppUpdateActive,
} from "../mod/pluginUpdateBadge";
import { syncMissingDefaultHubPlugins } from "../../setup/initialization";
import { findAllNavbarAnchors, onNavbarChange } from "../updates/navbarAnchor";
import { pushEscLayer, removeEscLayer } from "../escKeyManager";

const logger = getLogger("UpdatesSettings");

const PERIODIC_CHECK_MS = 10 * 60 * 1000;
const FOCUS_RECHECK_MIN_MS = 5 * 60 * 1000;

let clientUpdateCheckInProgress = false;
let autoLoopStarted = false;
let lastUnifiedCheckAt = 0;

function escapeHtml(text: string): string {
    return text
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#39;");
}

function openExternalUrl(url: string): void {
    try {
        if (/^https?:\/\//i.test(url)) {
            shell.openExternal(url).catch((err) => {
                logger.error(`Failed to open external URL ${url}: ${(err as Error).message}`);
            });
        }
    } catch (err) {
        logger.error(`Failed to open external URL ${url}: ${(err as Error).message}`);
    }
}

function showToast(id: string, title: string, message: string, status: "success" | "fail" | "info", timeoutMs = 4500): void {
    document.getElementById(id)?.remove();
    void Helpers.createToast(id, title, message, status, timeoutMs);
}

function sanitizeUrl(raw?: string | null): string | null {
    if (!raw) return null;
    const trimmed = raw.trim();
    if (/^(https?:|mailto:)/i.test(trimmed)) return trimmed;
    return null;
}

const patchNotesMarked = new Marked({
    gfm: true,
    breaks: true,
    async: false,
    renderer: {
        html({ text }) {
            return escapeHtml(text);
        },
        link({ href, title, tokens }) {
            const label = this.parser.parseInline(tokens);
            const safeHref = sanitizeUrl(href);
            if (!safeHref) return label;
            const titleAttr = title ? ` title="${escapeHtml(title)}"` : "";
            return `<a href="${escapeHtml(safeHref)}"${titleAttr} target="_blank" rel="noopener noreferrer">${label}</a>`;
        },
        image({ href, title, text }) {
            const safeSrc = sanitizeUrl(href);
            const alt = escapeHtml(text || "");
            if (!safeSrc) return alt;
            const titleAttr = title ? ` title="${escapeHtml(title)}"` : "";
            return `<img src="${escapeHtml(safeSrc)}" alt="${alt}"${titleAttr} loading="lazy" />`;
        },
    },
});

function classifyMinimalBullet(rawLine: string): { dotColor: string; textColor: string; label: string; text: string } {
    let text = rawLine.replace(/^\s*[-*•]\s+/, "").trim();
    let dotColor = "#7b5bf5";
    let textColor = "#d8ccff";
    let label = "New";

    const tagMatch = text.match(/^\[(new|added|improved|updated|fixed|fix|removed)\]\s*/i);
    if (tagMatch) {
        const tag = tagMatch[1].toLowerCase();
        text = text.slice(tagMatch[0].length).trim();
        if (tag === "fixed" || tag === "fix" || tag === "removed") {
            dotColor = "#34d399";
            textColor = "#6ee7b7";
            label = "Fixed";
        } else if (tag === "improved" || tag === "updated") {
            dotColor = "#38bdf8";
            textColor = "#7dd3fc";
            label = "Improved";
        }
        return { dotColor, textColor, label, text };
    }

    if (/^(fixed|fix|removed|resolved)\b/i.test(text)) {
        dotColor = "#34d399";
        textColor = "#6ee7b7";
        label = "Fixed";
    } else if (/^(improved|redesigned|unified|updated|cleaner|faster)\b/i.test(text)) {
        dotColor = "#38bdf8";
        textColor = "#7dd3fc";
        label = "Improved";
    }
    return { dotColor, textColor, label, text };
}

export function renderPatchNotesMarkdown(markdown?: string): string {
    if (!markdown || !markdown.trim()) {
        return `<div style="color:rgba(255,255,255,0.55);font-style:italic;">No release notes provided for this release.</div>`;
    }

    const lines = markdown
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter(Boolean);

    // Option 3: Ultra-Compact Minimal + Soft Glass Capsule dot-to-text morph on hover
    if (lines.length > 0 && lines.every((l) => /^[-*•]\s+/.test(l))) {
        const rows = lines
            .map((line) => {
                const { dotColor, textColor, label, text } = classifyMinimalBullet(line);
                const inlineHtml = escapeHtml(text).replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
                return `<div class="min-note-row"><span class="min-note-dot" style="--mc:${dotColor};--mct:${textColor};"><span>${label}</span></span><span class="min-note-txt">${inlineHtml}</span></div>`;
            })
            .join("");
        return `<div class="enhanced-markdown min-notes-list">${rows}</div>`;
    }

    const rendered = patchNotesMarked.parse(markdown) as string;
    return `<div class="enhanced-markdown">${rendered}</div>`;
}

function renderClientVersionInfo(): void {
    const clientVersionInfo = document.getElementById("enhanced-client-version-info");
    const patchNotesContainer = document.getElementById("enhanced-client-patch-notes");
    if (!clientVersionInfo) return;

    const currentVer = Updater.getCurrentVersion();
    const channelTag = CHANNEL.isBeta
        ? `<span style="padding:2px 7px;border-radius:999px;background:rgba(245,158,11,0.18);border:1px solid rgba(251,191,36,0.42);color:#fcd34d;font-size:0.74rem;font-weight:700;margin-left:6px;">BETA</span>`
        : "";
    const buildSuffix = BUILD_META.buildNumber > 0 ? ` <span style="opacity:0.65;">(build #${BUILD_META.buildNumber})</span>` : "";
    const latest = Updater.getLatestClientRelease();
    if (!latest) {
        clientVersionInfo.innerHTML = `<span style="color: #ddd; font-weight: 600;">Installed Version:</span> v${escapeHtml(currentVer)}${buildSuffix}${channelTag}`;
        if (patchNotesContainer) patchNotesContainer.style.display = "none";
        return;
    }

    const hasUpdate = Updater.isReleaseNewer(latest);
    const pendingPlugins = getPendingPluginUpdates();
    const pluginSuffix = pendingPlugins.length > 0
        ? ` &bull; <span style="color:#6ee7b7;font-weight:600;">${pendingPlugins.length} plugin ${pendingPlugins.length === 1 ? "update" : "updates"}</span>`
        : "";
    const badge = hasUpdate
        ? `<span style="color: #fcc419; font-weight: 600;">● Update available: v${escapeHtml(latest.version)}</span>`
        : `<span style="color: #51cf66;">● Up to date (v${escapeHtml(latest.version)})</span>`;
    clientVersionInfo.innerHTML = `<span style="color: #ddd; font-weight: 600;">Installed Version:</span> v${escapeHtml(currentVer)}${buildSuffix}${channelTag} &bull; ${badge}${pluginSuffix}`;

    if (patchNotesContainer) {
        if (latest.body && latest.body.trim()) {
            const releaseTitle = latest.releaseName || `Release v${latest.version}`;
            patchNotesContainer.innerHTML = `
                <div style="font-weight:700;font-size:0.94rem;color:#fff;margin-bottom:8px;">Latest Release Notes &mdash; ${escapeHtml(releaseTitle)}</div>
                ${renderPatchNotesMarkdown(latest.body)}
            `;
            patchNotesContainer.style.display = "block";
        } else {
            patchNotesContainer.style.display = "none";
        }
    }
}

export async function showPatchNotesModal(release?: LatestClientRelease | null): Promise<void> {
    const target = release || Updater.getLatestClientRelease() || (await Updater.fetchLatestClientRelease());
    if (!target) {
        showToast("patch-notes-err", "Release Notes Unavailable", "Could not fetch release notes from GitHub.", "fail");
        return;
    }

    renderClientVersionInfo();

    const dateLine = target.publishedAt
        ? `Published ${new Date(target.publishedAt).toLocaleDateString()}`
        : "";

    const html = `
        <div style="display:flex;flex-wrap:wrap;align-items:center;gap:8px;margin-bottom:12px;">
            <span style="padding:3px 9px;border-radius:999px;background:rgba(123,91,245,0.28);color:#dcd4ff;font-weight:700;font-size:0.82rem;">v${escapeHtml(target.version)}</span>
            ${dateLine ? `<span style="font-size:0.82rem;color:rgba(255,255,255,0.6);">${escapeHtml(dateLine)}</span>` : ""}
        </div>
        <div style="padding:12px 14px;border-radius:8px;background:rgba(0,0,0,0.28);border:1px solid rgba(255,255,255,0.08);">
            ${renderPatchNotesMarkdown(target.body)}
        </div>
    `;

    const choice = await showRichAlert(
        "info",
        target.releaseName || `Release Notes (v${target.version})`,
        html,
        ["Open Release Page", "Close"]
    );

    if (choice === 0) {
        openExternalUrl(target.releaseUrl);
    }
}

/**
 * Checks BOTH client release and installed plugin updates in parallel.
 */
export async function checkClientUpdate(isManual = false): Promise<boolean> {
    if (clientUpdateCheckInProgress) return false;
    clientUpdateCheckInProgress = true;
    lastUnifiedCheckAt = Date.now();

    const checkBtn = document.getElementById("checkclientupdatesBtn");
    if (checkBtn) {
        checkBtn.style.pointerEvents = "none";
        checkBtn.textContent = "Checking...";
    }

    try {
        const currentVersion = Updater.getCurrentVersion();

        if (process.env.FLATPAK_ID) {
            await checkInstalledPluginUpdates(isManual);
            if (isManual) {
                await showRichAlert(
                    "info",
                    "Managed by Flatpak",
                    `<div>You're running ${escapeHtml(CHANNEL.appName)} <strong>v${escapeHtml(currentVersion)}</strong> as a Flatpak.</div><div style="margin-top:8px;color:rgba(255,255,255,0.75);">Updates are delivered through your software center.</div>`,
                    ["OK"]
                );
            }
            return false;
        }

        const checkApp = isManual || localStorage.getItem(STORAGE_KEYS.CHECK_UPDATES_ON_STARTUP) !== "false";
        const [remote, pluginUpdates] = await Promise.all([
            checkApp ? Updater.fetchLatestClientRelease() : Promise.resolve(null),
            checkInstalledPluginUpdates(isManual),
        ]);

        renderClientVersionInfo();

        if (!checkApp) {
            return pluginUpdates.length > 0;
        }

        if (!remote) {
            if (isManual) {
                showToast(
                    "client-update-error",
                    "Update Check Failed",
                    "Could not fetch the latest client version from GitHub.",
                    "fail"
                );
            }
            return pluginUpdates.length > 0;
        }

        const hasUpdate = Updater.isReleaseNewer(remote);
        if (!hasUpdate) {
            if (navUpdateState && !isBusyStage(navUpdateState.stage)) {
                clearNavbarUpdateBadge();
            }
            if (isManual) {
                const msg = pluginUpdates.length > 0
                    ? `App is up to date (v${currentVersion}), and ${pluginUpdates.length} plugin ${pluginUpdates.length === 1 ? "update is" : "updates are"} ready.`
                    : `You are running the latest ${CHANNEL.id} version (v${currentVersion}) and all plugins are up to date.`;
                showToast("client-up-to-date", "Up to Date", msg, "info");
            }
            return pluginUpdates.length > 0;
        }

        const skippedVersion = localStorage.getItem(STORAGE_KEYS.SKIPPED_CLIENT_VERSION);
        if (!isManual && skippedVersion === remote.version) {
            logger.info(`Skipping v${remote.version} (marked as skipped by user).`);
            return true;
        }

        mountNavbarUpdateBadge(remote, currentVersion, isManual);
        const alreadyStaged = await Updater.getStagedUpdate();
        if (alreadyStaged && alreadyStaged.toVersion === remote.version && navUpdateState) {
            navUpdateState.stage = "staged";
            navUpdateState.pct = 100;
            navUpdateState.detail = "Ready — installs silently on quit";
            renderNavbarUpdateUI();
        } else if (
            !isManual &&
            process.platform === "win32" &&
            localStorage.getItem(STORAGE_KEYS.AUTO_STAGE_UPDATE_ON_QUIT) === "true" &&
            navUpdateState &&
            navUpdateState.stage === "idle"
        ) {
            void startBackgroundClientUpdate(true);
        }
        return true;
    } catch (err) {
        logger.error(`Error checking for client updates: ${(err as Error).message}`);
        if (isManual) {
            showToast(
                "client-update-error",
                "Update Check Failed",
                "An unexpected error occurred while checking for client updates.",
                "fail"
            );
        }
        return false;
    } finally {
        clientUpdateCheckInProgress = false;
        if (checkBtn) {
            checkBtn.style.pointerEvents = "";
            checkBtn.textContent = "Check for Updates";
        }
    }
}

interface NavbarUpdateState {
    release: LatestClientRelease;
    currentVersion: string;
    drawerOpen: boolean;
    stage: "idle" | UpdateStage | "error";
    pct: number;
    detail: string;
    errorMsg: string;
    renderedKey: string;
}

function isBusyStage(stage: NavbarUpdateState["stage"]): boolean {
    return stage === "finding" || stage === "downloading" || stage === "verifying" || stage === "plugins" || stage === "installing" || stage === "staging";
}

function syncUpdateDrawerEscLayer(): void {
    if (navUpdateState?.drawerOpen) {
        pushEscLayer({
            id: "update-drawer",
            tier: "dropdown",
            isOpen: () => Boolean(navUpdateState?.drawerOpen),
            close: () => {
                if (!navUpdateState?.drawerOpen) return;
                navUpdateState.drawerOpen = false;
                renderNavbarUpdateUI();
            },
        });
    } else {
        removeEscLayer("update-drawer");
    }
}

let navUpdateState: NavbarUpdateState | null = null;
let navUpdateObserverStarted = false;

const UPD_DRAWER_HOST_ID = "imberio-update-drawer-host";
const UPD_PILL_WRAP_ID = "imberio-update-pill-wrap";

function clearNavbarUpdateBadge(): void {
    navUpdateState = null;
    removeEscLayer("update-drawer");
    document.querySelectorAll(`[data-imberio-upd-wrap="1"], #${UPD_PILL_WRAP_ID}`).forEach((el) => el.remove());
    document.getElementById(UPD_DRAWER_HOST_ID)?.remove();
    setUnifiedAppUpdateActive(false);
}

function ensureNavbarUpdateStyles(): void {
    if (document.getElementById("imberio-update-drawer-css")) return;
    const style = document.createElement("style");
    style.id = "imberio-update-drawer-css";
    style.textContent = `
        .imberio-upd-wrap {
            position: relative;
            display: inline-flex;
            align-items: center;
            margin-right: 10px;
            padding: 2px 0;
            flex: none;
            z-index: 40;
            overflow: visible !important;
        }
        .imberio-upd-pill {
            position: relative;
            overflow: hidden;
            display: inline-flex;
            align-items: center;
            gap: 7px;
            height: 32px;
            padding: 0 14px;
            border-radius: 999px;
            border: 1px solid rgba(167, 139, 250, 0.5);
            background: rgba(123, 91, 245, 0.22);
            color: #f5f3ff;
            font-size: 12.5px;
            font-weight: 700;
            font-family: inherit;
            cursor: pointer;
            transition: border-color 0.16s ease, background 0.16s ease, box-shadow 0.16s ease;
            white-space: nowrap;
            box-sizing: border-box;
            line-height: 1;
        }
        .imberio-upd-pill:hover {
            border-color: rgba(196, 181, 253, 0.9);
            background: rgba(123, 91, 245, 0.38);
            box-shadow: inset 0 0 0 1px rgba(196, 181, 253, 0.25);
        }
        .imberio-upd-pill-fill {
            position: absolute;
            left: 0;
            top: 0;
            bottom: 0;
            background: rgba(139, 92, 246, 0.35);
            pointer-events: none;
            transition: width 0.2s linear;
        }
        .imberio-upd-pill > span,
        .imberio-upd-pill > svg {
            position: relative;
            z-index: 1;
        }
        .imberio-upd-dot {
            width: 7px;
            height: 7px;
            border-radius: 50%;
            background: #34d399;
            box-shadow: 0 0 6px rgba(52, 211, 153, 0.8);
            flex: none;
        }
        .imberio-upd-pill.is-staged {
            border-color: rgba(52, 211, 153, 0.55);
            background: rgba(16, 185, 129, 0.2);
            color: #d1fae5;
        }
        .imberio-upd-pill.is-staged:hover {
            border-color: rgba(110, 231, 183, 0.9);
            background: rgba(16, 185, 129, 0.34);
        }
        .imberio-upd-extra {
            padding: 2px 6px;
            border-radius: 99px;
            background: rgba(34, 197, 94, 0.22);
            border: 1px solid rgba(52, 211, 153, 0.45);
            color: #6ee7b7;
            font-size: 10.5px;
            font-weight: 800;
            line-height: 1.1;
        }
    `;
    document.head.appendChild(style);
}

function getUpdateDrawerShadowStyles(): string {
    return `
        :host {
            all: initial;
            position: fixed;
            top: 66px;
            right: 24px;
            z-index: 2147483000;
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
            width: min(450px, calc(100vw - 32px));
            max-height: min(76vh, 600px);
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
            padding: 18px 22px 10px;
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
        .title-row {
            display: flex;
            align-items: center;
            gap: 8px;
            flex-wrap: wrap;
        }
        .title {
            font-size: 15.5px;
            font-weight: 700;
            color: #ffffff;
            letter-spacing: -0.015em;
            line-height: 1.25;
        }
        .ch-chip {
            padding: 2px 7px;
            border-radius: 99px;
            background: rgba(245, 158, 11, 0.16);
            border: 1px solid rgba(251, 191, 36, 0.42);
            color: #fcd34d;
            font-size: 10px;
            font-weight: 800;
            letter-spacing: 0.05em;
        }
        .ver-row {
            margin-top: 5px;
            display: flex;
            align-items: center;
            flex-wrap: wrap;
            gap: 7px;
            font-size: 12px;
            color: rgba(255, 255, 255, 0.55);
        }
        .ver-pill {
            display: inline-flex;
            align-items: center;
            padding: 2px 8px;
            border-radius: 99px;
            background: rgba(123, 91, 245, 0.22);
            border: 1px solid rgba(123, 91, 245, 0.4);
            color: #ddd6fe;
            font-size: 11.5px;
            font-weight: 700;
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
        .prog {
            flex: 0 0 auto;
            padding: 14px 22px 6px;
        }
        .prog-track {
            height: 6px;
            border-radius: 99px;
            background: rgba(255, 255, 255, 0.09);
            overflow: hidden;
        }
        .prog-bar {
            height: 100%;
            border-radius: 99px;
            background: linear-gradient(90deg, #7b5bf5, #34d399);
            transition: width 0.2s linear;
        }
        .prog-lbl {
            margin-top: 8px;
            font-size: 12px;
            color: #c4b5fd;
            display: flex;
            justify-content: space-between;
            gap: 10px;
        }
        .err {
            flex: 0 0 auto;
            margin: 12px 22px 0;
            padding: 10px 13px;
            border-radius: 10px;
            background: rgba(239, 68, 68, 0.14);
            border: 1px solid rgba(239, 68, 68, 0.35);
            color: #fecaca;
            font-size: 12.5px;
            line-height: 1.45;
        }
        .staged-box {
            flex: 0 0 auto;
            margin: 12px 22px 0;
            padding: 10px 13px;
            border-radius: 11px;
            background: rgba(16, 185, 129, 0.14);
            border: 1px solid rgba(52, 211, 153, 0.38);
            color: #a7f3d0;
            font-size: 12.5px;
            line-height: 1.45;
        }
        .body-scroll {
            flex: 1 1 auto;
            min-height: 0;
            overflow-y: auto;
            overscroll-behavior: contain;
        }
        .body-scroll::-webkit-scrollbar { width: 7px; }
        .body-scroll::-webkit-scrollbar-track { background: transparent; }
        .body-scroll::-webkit-scrollbar-thumb {
            background: rgba(255, 255, 255, 0.16);
            border-radius: 99px;
            border: 2px solid transparent;
            background-clip: content-box;
        }
        .plugins-box {
            margin: 14px 22px 0;
            padding: 12px 14px;
            border-radius: 12px;
            background: rgba(34, 197, 94, 0.08);
            border: 1px solid rgba(52, 211, 153, 0.26);
        }
        .plugins-box-hd {
            font-size: 11px;
            font-weight: 800;
            text-transform: uppercase;
            letter-spacing: 0.07em;
            color: #6ee7b7;
            margin-bottom: 8px;
        }
        .plugin-row {
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: 8px;
            font-size: 12.5px;
            padding: 4px 0;
        }
        .plugin-row-name {
            color: #ffffff;
            font-weight: 600;
        }
        .plugin-row-ver {
            color: #a7f3d0;
            font-size: 11.5px;
            font-weight: 700;
            white-space: nowrap;
        }
        .plugin-row-note {
            font-size: 11.5px;
            color: rgba(226, 224, 240, 0.72);
            margin: 2px 0 6px;
            line-height: 1.4;
        }
        .notes {
            padding: 16px 22px 20px;
            font-size: 13px;
            line-height: 1.6;
            color: rgba(235, 234, 244, 0.82);
        }
        .notes::-webkit-scrollbar { width: 7px; }
        .notes::-webkit-scrollbar-track { background: transparent; }
        .notes::-webkit-scrollbar-thumb {
            background: rgba(255, 255, 255, 0.14);
            border-radius: 99px;
            border: 2px solid transparent;
            background-clip: content-box;
        }
        .notes h1, .notes h2 {
            margin: 0 0 12px;
            font-size: 14px;
            font-weight: 700;
            color: #ffffff;
        }
        .notes h3 {
            margin: 16px 0 8px;
            font-size: 11.5px;
            font-weight: 700;
            text-transform: uppercase;
            letter-spacing: 0.07em;
            color: #a78bfa;
        }
        .notes h3:first-child { margin-top: 0; }
        .notes p { margin: 0 0 10px; }
        .notes ul {
            margin: 0 0 14px;
            padding-left: 18px;
        }
        .notes li {
            margin-bottom: 9px;
            color: rgba(226, 224, 240, 0.78);
        }
        .notes li:last-child { margin-bottom: 0; }
        .notes strong {
            color: #ffffff;
            font-weight: 600;
        }
        .notes code {
            font-family: ui-monospace, SFMono-Regular, Consolas, monospace;
            font-size: 11.5px;
            padding: 1px 6px;
            border-radius: 5px;
            background: rgba(123, 91, 245, 0.16);
            color: #ddd6fe;
        }
        .notes a {
            color: #a78bfa;
            text-decoration: none;
        }
        .notes a:hover { text-decoration: underline; }
        .min-notes-list {
            display: flex;
            flex-direction: column;
            gap: 4px;
            padding: 2px 0;
        }
        .min-note-row {
            display: flex;
            align-items: flex-start;
            gap: 10px;
            padding: 6px 8px;
            margin: 0 -8px;
            border-radius: 10px;
            background: transparent;
            font-size: 13px;
            line-height: 1.5;
            color: rgba(255, 255, 255, 0.86);
            cursor: default;
            transition: background-color 180ms ease;
        }
        .min-note-row:hover {
            background: rgba(255, 255, 255, 0.045);
        }
        .min-note-dot {
            display: inline-flex;
            align-items: center;
            justify-content: center;
            height: 8px;
            min-width: 8px;
            max-width: 8px;
            margin-top: 6px;
            padding: 0;
            border-radius: 999px;
            background: var(--mc, #7b5bf5);
            border: 1px solid transparent;
            box-shadow: 0 0 8px color-mix(in srgb, var(--mc, #7b5bf5) 55%, transparent);
            overflow: hidden;
            flex: 0 0 auto;
            transition:
                max-width 280ms cubic-bezier(0.22, 1, 0.36, 1),
                height 240ms cubic-bezier(0.22, 1, 0.36, 1),
                margin-top 240ms cubic-bezier(0.22, 1, 0.36, 1),
                padding 260ms cubic-bezier(0.22, 1, 0.36, 1),
                background-color 220ms ease,
                border-color 220ms ease;
        }
        .min-note-dot span {
            font-size: 9.5px;
            font-weight: 800;
            letter-spacing: 0.05em;
            text-transform: uppercase;
            color: var(--mct, #d8ccff);
            white-space: nowrap;
            opacity: 0;
            transform: translateX(-4px);
            transition: opacity 170ms ease 55ms, transform 220ms cubic-bezier(0.22, 1, 0.36, 1) 45ms;
        }
        .min-note-row:hover .min-note-dot {
            max-width: 84px;
            height: 19px;
            margin-top: 0;
            padding: 0 8px;
            background: color-mix(in srgb, var(--mc, #7b5bf5) 20%, transparent);
            border-color: color-mix(in srgb, var(--mc, #7b5bf5) 48%, transparent);
            box-shadow: none;
        }
        .min-note-row:hover .min-note-dot span {
            opacity: 1;
            transform: translateX(0);
        }
        .min-note-txt {
            flex: 1;
            min-width: 0;
        }
        .min-note-txt strong {
            color: #ffffff;
            font-weight: 700;
        }
        .foot {
            flex: 0 0 auto;
            display: flex;
            align-items: center;
            gap: 10px;
            padding: 16px 22px 18px;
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
        .btn:disabled {
            opacity: 0.6;
            cursor: default;
        }
    `;
}

function renderNavbarUpdateUI(): void {
    if (!navUpdateState) return;
    ensureNavbarUpdateStyles();

    const st = navUpdateState;
    const pendingPlugins = getPendingPluginUpdates();
    const pluginCount = pendingPlugins.length;
    const busy = isBusyStage(st.stage);

    const pillText =
        st.stage === "finding"
            ? "Preparing…"
            : st.stage === "downloading"
              ? `Updating ${st.pct}%`
              : st.stage === "verifying"
                ? "Verifying…"
                : st.stage === "plugins"
                  ? "Updating plugins…"
                  : st.stage === "staging"
                    ? "Staging…"
                    : st.stage === "staged"
                      ? "Ready on Quit"
                      : st.stage === "installing"
                        ? "Restarting…"
                        : `Update v${st.release.version}`;

    const anchors = findAllNavbarAnchors();
    const fillWidth = busy ? Math.max(st.pct, st.stage === "installing" || st.stage === "staging" ? 100 : 6) : 0;
    const stagedCls = st.stage === "staged" ? " is-staged" : "";
    const pillMarkup = `
        <button type="button" id="imberio-update-pill" class="imberio-upd-pill${stagedCls}">
            <div class="imberio-upd-pill-fill" style="width:${fillWidth}%"></div>
            <span class="imberio-upd-dot"></span>
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>
            <span>${escapeHtml(pillText)}</span>
            ${pluginCount > 0 && !busy && st.stage !== "staged" ? `<span class="imberio-upd-extra">+${pluginCount}</span>` : ""}
        </button>
    `;
    const stateSig = `${pillText}|${fillWidth}|${stagedCls}|${pluginCount}|${busy ? 1 : 0}`;
    for (const anchor of anchors) {
        let pillWrap = anchor.querySelector<HTMLElement>(`:scope > [data-imberio-upd-wrap="1"]`);
        if (!pillWrap) {
            pillWrap = document.createElement("div");
            pillWrap.id = UPD_PILL_WRAP_ID;
            pillWrap.setAttribute("data-imberio-upd-wrap", "1");
            pillWrap.className = "imberio-upd-wrap";
            pillWrap.addEventListener("click", (e) => {
                e.stopPropagation();
                if (!navUpdateState) return;
                navUpdateState.drawerOpen = !navUpdateState.drawerOpen;
                renderNavbarUpdateUI();
            });
            if (anchor.firstElementChild) anchor.insertBefore(pillWrap, anchor.firstElementChild);
            else anchor.appendChild(pillWrap);
        }
        if (pillWrap.dataset.stateSig !== stateSig) {
            pillWrap.dataset.stateSig = stateSig;
            pillWrap.innerHTML = pillMarkup;
        }
    }

    syncUpdateDrawerEscLayer();

    const oldHost = document.getElementById(UPD_DRAWER_HOST_ID);
    if (!st.drawerOpen) {
        oldHost?.remove();
        return;
    }

    const btnLabel =
        st.stage === "finding"
            ? "Preparing update…"
            : st.stage === "downloading"
              ? `Downloading (${st.pct}%)`
              : st.stage === "verifying"
                ? "Verifying checksum…"
                : st.stage === "plugins"
                  ? "Updating plugins…"
                  : st.stage === "staging"
                    ? "Staging for quit…"
                    : st.stage === "staged"
                      ? "Restart & Apply Now"
                      : st.stage === "installing"
                        ? "Restarting…"
                        : st.stage === "error"
                          ? "Retry Update"
                          : "Update now";

    let host = oldHost;
    const isNewHost = !host;
    if (!host) {
        host = document.createElement("div");
        host.id = UPD_DRAWER_HOST_ID;
        document.body.appendChild(host);
    }
    const shadow = host.shadowRoot || host.attachShadow({ mode: "open" });
    const prevScroll = shadow.querySelector<HTMLElement>(".body-scroll")?.scrollTop ?? 0;

    const renderKey = `${st.release.version}|${st.release.tagName || ""}|${pendingPlugins.map((p) => `${p.fileName}@${p.newVersion}`).join(",")}`;
    if (isNewHost || !shadow.querySelector(".drawer") || st.renderedKey !== renderKey) {
        st.renderedKey = renderKey;
        const pluginsSectionHtml = pluginCount > 0
            ? `
                <div class="plugins-box">
                    <div class="plugins-box-hd">Included Plugin ${pluginCount === 1 ? "Update" : "Updates"} (${pluginCount})</div>
                    ${pendingPlugins
                        .map((p) => {
                            const note = (p.changelog || "").split(/\s*;\s*/).map((s) => s.trim()).filter(Boolean)[0] || "";
                            return `
                                <div class="plugin-row">
                                    <span class="plugin-row-name">${escapeHtml(p.name)}</span>
                                    <span class="plugin-row-ver">v${escapeHtml(p.currentVersion)} → v${escapeHtml(p.newVersion)}</span>
                                </div>
                                ${note ? `<div class="plugin-row-note">${escapeHtml(note)}</div>` : ""}
                            `;
                        })
                        .join("")}
                </div>
            `
            : "";

        shadow.innerHTML = `
            <style>${getUpdateDrawerShadowStyles()}</style>
            <div class="drawer">
                <div class="hd">
                    <div class="hd-left">
                        <div class="badge">
                            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>
                        </div>
                        <div>
                            <div class="title-row">
                                <span class="title">${escapeHtml(CHANNEL.appName)} Update</span>
                                ${CHANNEL.isBeta ? `<span class="ch-chip">BETA</span>` : ""}
                            </div>
                            <div class="ver-row">
                                <span>v${escapeHtml(st.currentVersion)}</span>
                                <span>→</span>
                                <span class="ver-pill">v${escapeHtml(st.release.version)}</span>
                            </div>
                        </div>
                    </div>
                    <button type="button" class="close" data-upd-close="1" title="Close">
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg>
                    </button>
                </div>
                <div id="upd-status-slot"></div>
                <div class="body-scroll">
                    ${pluginsSectionHtml}
                    <div class="notes">${st.release.body ? renderPatchNotesMarkdown(st.release.body) : `<p>A new version of ${escapeHtml(CHANNEL.appName)} is ready to install.</p>`}</div>
                </div>
                <div class="foot">
                    <button type="button" class="btn" id="upd-start-btn" data-upd-start="1"></button>
                </div>
            </div>
        `;
        shadow.querySelector("[data-upd-close]")?.addEventListener("click", (e) => {
            e.stopPropagation();
            if (!navUpdateState) return;
            navUpdateState.drawerOpen = false;
            renderNavbarUpdateUI();
        });
        shadow.querySelector("[data-upd-start]")?.addEventListener("click", (e) => {
            e.stopPropagation();
            if (navUpdateState?.stage === "staged") {
                void applyStagedUpdateNowFromDrawer();
            } else {
                void startBackgroundClientUpdate(false);
            }
        });
    }

    const statusSlot = shadow.getElementById("upd-status-slot");
    if (statusSlot) {
        statusSlot.innerHTML = `
            ${
                busy
                    ? `<div class="prog">
                        <div class="prog-track"><div class="prog-bar" style="width:${st.stage === "installing" || st.stage === "staging" ? 100 : st.pct}%"></div></div>
                        <div class="prog-lbl">
                            <span>${escapeHtml(st.detail || (st.stage === "installing" ? "Applying & restarting…" : "Downloading… you can keep watching"))}</span>
                            <span>${st.stage === "installing" || st.stage === "staging" ? "100%" : `${st.pct}%`}</span>
                        </div>
                    </div>`
                    : ""
            }
            ${
                st.stage === "staged"
                    ? `<div class="staged-box">v${escapeHtml(st.release.version)} verified and ready — applies silently when you close ${escapeHtml(CHANNEL.appName)}.</div>`
                    : ""
            }
            ${st.errorMsg ? `<div class="err">${escapeHtml(st.errorMsg)}</div>` : ""}
        `;
    }
    const startBtn = shadow.getElementById("upd-start-btn") as HTMLButtonElement | null;
    if (startBtn) {
        startBtn.disabled = busy;
        startBtn.textContent = btnLabel;
    }
    const scrollEl = shadow.querySelector<HTMLElement>(".body-scroll");
    if (scrollEl) scrollEl.scrollTop = prevScroll;
}

async function applyStagedUpdateNowFromDrawer(): Promise<void> {
    if (!navUpdateState || isBusyStage(navUpdateState.stage)) return;
    navUpdateState.stage = "installing";
    navUpdateState.pct = 100;
    navUpdateState.detail = "Swapping & restarting…";
    navUpdateState.errorMsg = "";
    renderNavbarUpdateUI();
    try {
        const started = await Updater.applyStagedUpdateNow();
        if (!started) throw new Error("Could not launch staged update");
    } catch (err) {
        if (!navUpdateState) return;
        navUpdateState.stage = "error";
        navUpdateState.errorMsg = (err as Error).message || "Failed to apply staged update";
        renderNavbarUpdateUI();
    }
}

async function startBackgroundClientUpdate(installOnQuit = false): Promise<void> {
    if (!navUpdateState) return;
    if (isBusyStage(navUpdateState.stage)) return;
    navUpdateState.stage = "finding";
    navUpdateState.pct = 0;
    navUpdateState.detail = "Checking update payload…";
    navUpdateState.errorMsg = "";
    renderNavbarUpdateUI();

    // Refresh plugin updates in parallel while the app payload downloads so any
    // newly pushed plugin updates ship in the exact same single update.
    const latestPluginsPromise = checkInstalledPluginUpdates(true).catch(() => getPendingPluginUpdates());

    try {
        const staged = await Updater.downloadAndApplyUnifiedUpdate(navUpdateState.release, {
            installOnQuit,
            beforeApply: async () => {
                const updatedLabels: string[] = [];
                const freshPlugins = await latestPluginsPromise;
                if (freshPlugins.length > 0) {
                    updatedLabels.push(...applyPendingPluginUpdatesToDisk(freshPlugins));
                }
                const installedDefaults = await syncMissingDefaultHubPlugins(false).catch(() => []);
                updatedLabels.push(...installedDefaults);
                return updatedLabels;
            },
            onProgress: (pct, stage, detail) => {
                if (!navUpdateState) return;
                navUpdateState.pct = pct;
                navUpdateState.stage = stage;
                navUpdateState.detail = detail || "";
                renderNavbarUpdateUI();
            },
        });
        if (installOnQuit && staged && navUpdateState) {
            navUpdateState.stage = "staged";
            navUpdateState.pct = 100;
            navUpdateState.detail = "Ready — installs silently on quit";
            renderNavbarUpdateUI();
            showToast(
                "imberio-update-staged",
                "Update Ready on Quit",
                `v${staged.toVersion || navUpdateState.release.version} verified — installs silently when you close ${CHANNEL.appName}.`,
                "success",
                4500
            );
        }
    } catch (err) {
        if (!navUpdateState) return;
        navUpdateState.stage = "error";
        navUpdateState.errorMsg = (err as Error).message || "Update failed";
        renderNavbarUpdateUI();
    }
}

function mountNavbarUpdateBadge(
    release: LatestClientRelease,
    currentVersion: string,
    openDrawerNow: boolean
): void {
    const prevStage = navUpdateState?.stage || "idle";
    const keepProgress = isBusyStage(prevStage) || (prevStage === "staged" && navUpdateState?.release.version === release.version);
    navUpdateState = {
        release,
        currentVersion,
        drawerOpen: openDrawerNow || Boolean(navUpdateState?.drawerOpen),
        stage: keepProgress ? prevStage : "idle",
        pct: keepProgress ? navUpdateState?.pct || 0 : 0,
        detail: keepProgress ? navUpdateState?.detail || "" : "",
        errorMsg: "",
        renderedKey: navUpdateState?.renderedKey || "",
    };
    setUnifiedAppUpdateActive(true);
    renderNavbarUpdateUI();

    if (!navUpdateObserverStarted) {
        navUpdateObserverStarted = true;
        document.addEventListener("click", (e) => {
            if (!navUpdateState?.drawerOpen) return;
            const path = typeof e.composedPath === "function" ? e.composedPath() : [];
            const drawerHost = document.getElementById(UPD_DRAWER_HOST_ID);
            if (drawerHost && path.includes(drawerHost)) return;
            const t = e.target as HTMLElement | null;
            if (t?.closest(`#${UPD_DRAWER_HOST_ID}`) || t?.closest(`[data-imberio-upd-wrap="1"], #${UPD_PILL_WRAP_ID}`)) return;
            navUpdateState.drawerOpen = false;
            renderNavbarUpdateUI();
        });
        onNavbarChange(() => {
            if (!navUpdateState) return;
            const anchors = findAllNavbarAnchors();
            if (anchors.some((a) => !a.querySelector(`:scope > [data-imberio-upd-wrap="1"]`))) {
                renderNavbarUpdateUI();
            }
        });
        onPendingPluginUpdatesChanged(() => {
            renderClientVersionInfo();
            if (navUpdateState) renderNavbarUpdateUI();
        });
    }
}

async function showLastUpdateResultToast(): Promise<void> {
    const result = await Updater.getLastUpdateResult();
    if (!result) return;
    const secText = typeof result.durationMs === "number" && result.durationMs > 0
        ? ` in ${(result.durationMs / 1000).toFixed(1)}s`
        : "";
    const pluginsCount = Array.isArray(result.updatedPlugins) ? result.updatedPlugins.length : 0;
    const pluginNote = pluginsCount > 0 ? ` + ${pluginsCount} ${pluginsCount === 1 ? "plugin" : "plugins"}` : "";

    if (result.status === "success") {
        const ver = result.toVersion || Updater.getCurrentVersion();
        showToast(
            "imberio-update-result",
            `${CHANNEL.appName} Updated`,
            `Updated to v${ver}${pluginNote}${secText}.`,
            "success",
            5500
        );
    } else {
        showToast(
            "imberio-update-result",
            "Update Rolled Back",
            result.error || "Previous update could not be applied; restored previous version.",
            "fail",
            8000
        );
    }
}

export function initUnifiedUpdateLoop(): void {
    if (autoLoopStarted) return;
    autoLoopStarted = true;

    // Brief settle so Stremio's toast container & navbar exist, then check app + plugins together.
    setTimeout(() => {
        void showLastUpdateResultToast();
        void checkClientUpdate(false);
    }, 500);

    setInterval(() => {
        void checkClientUpdate(false);
    }, PERIODIC_CHECK_MS);

    window.addEventListener("focus", () => {
        if (Date.now() - lastUnifiedCheckAt >= FOCUS_RECHECK_MIN_MS) {
            void checkClientUpdate(false);
        }
    });
}

function createOptionButton(id: string, text: string, title?: string): HTMLElement {
    const btn = document.createElement("div");
    btn.id = id;
    btn.setAttribute("tabindex", "0");
    btn.setAttribute("role", "button");
    btn.setAttribute("title", title || text);
    btn.classList.add(CLASSES.BUTTON, CLASSES.BUTTON_CONTAINER, "button");
    btn.textContent = text;
    btn.addEventListener("keydown", (e) => {
        if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            btn.click();
        }
    });
    return btn;
}

export function buildUpdatesCategoryContent(category: HTMLElement): void {
    const optionRow = document.createElement("div");
    optionRow.className = CLASSES.OPTION;
    const contentDiv = document.createElement("div");
    contentDiv.className = CLASSES.CONTENT;
    contentDiv.style.flexWrap = "wrap";

    const checkClientUpdatesBtn = createOptionButton("checkclientupdatesBtn", "Check for Updates");
    const viewPatchNotesBtn = createOptionButton("viewpatchnotesBtn", "View Patch Notes");
    const openClientReleasesBtn = createOptionButton("openclientreleasesBtn", "View Releases", "View Releases on GitHub");

    checkClientUpdatesBtn.addEventListener("click", () => {
        void checkClientUpdate(true);
    });
    viewPatchNotesBtn.addEventListener("click", () => {
        void showPatchNotesModal(Updater.getLatestClientRelease());
    });
    openClientReleasesBtn.addEventListener("click", () => {
        const url = Updater.getLatestClientRelease()?.releaseUrl || URLS.RELEASES_PAGE;
        openExternalUrl(url);
    });

    contentDiv.appendChild(checkClientUpdatesBtn);
    contentDiv.appendChild(viewPatchNotesBtn);
    contentDiv.appendChild(openClientReleasesBtn);
    optionRow.appendChild(contentDiv);

    const clientVersionInfo = document.createElement("div");
    clientVersionInfo.id = "enhanced-client-version-info";
    clientVersionInfo.style.cssText = "font-size: 0.9rem; color: #a0a0a0; margin-top: 0.5rem; margin-left: 0.2rem;";

    const patchNotesContainer = document.createElement("div");
    patchNotesContainer.id = "enhanced-client-patch-notes";
    patchNotesContainer.className = "enhanced-patch-notes";
    patchNotesContainer.style.display = "none";

    injectUiControlStyles();
    const checkOnStartup = localStorage.getItem(STORAGE_KEYS.CHECK_UPDATES_ON_STARTUP) !== "false";
    const startupOption = document.createElement("div");
    startupOption.className = CLASSES.OPTION;
    startupOption.style.marginTop = "0.75rem";
    startupOption.innerHTML = `
        <div class="enhanced-option-heading">
            <div class="enhanced-option-label">Check for updates automatically</div>
            <div class="enhanced-option-description">Automatically check the ${escapeHtml(CHANNEL.id)} channel for app and plugin updates on launch and in the background.</div>
        </div>
        <div class="enhanced-option-content">
            <div tabindex="0" role="switch" title="Check for updates automatically"
                class="${CLASSES.TOGGLE}${checkOnStartup ? ` ${CLASSES.CHECKED}` : ""}"
                aria-checked="${checkOnStartup ? "true" : "false"}"
                id="checkForUpdatesOnStartup">
                <div class="enhanced-toggle-thumb"></div>
            </div>
        </div>
    `;
    const startupToggle = startupOption.querySelector<HTMLElement>("#checkForUpdatesOnStartup");
    const toggleStartup = () => {
        if (!startupToggle) return;
        startupToggle.classList.toggle(CLASSES.CHECKED);
        const isChecked = startupToggle.classList.contains(CLASSES.CHECKED);
        startupToggle.setAttribute("aria-checked", isChecked ? "true" : "false");
        logger.info(`Check for updates automatically toggled ${isChecked ? "ON" : "OFF"}`);
        localStorage.setItem(STORAGE_KEYS.CHECK_UPDATES_ON_STARTUP, isChecked ? "true" : "false");
    };
    startupToggle?.addEventListener("click", toggleStartup);
    startupToggle?.addEventListener("keydown", (e) => {
        if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            toggleStartup();
        }
    });

    category.appendChild(optionRow);
    category.appendChild(clientVersionInfo);
    category.appendChild(patchNotesContainer);
    category.appendChild(startupOption);

    if (process.platform === "win32") {
        const autoStageOnQuit = localStorage.getItem(STORAGE_KEYS.AUTO_STAGE_UPDATE_ON_QUIT) === "true";
        const stageOption = document.createElement("div");
        stageOption.className = CLASSES.OPTION;
        stageOption.style.marginTop = "0.5rem";
        stageOption.innerHTML = `
            <div class="enhanced-option-heading">
                <div class="enhanced-option-label">Install updates silently on next quit</div>
                <div class="enhanced-option-description">Download and verify new updates in the background and apply them automatically when you close ${escapeHtml(CHANNEL.appName)} without interrupting playback.</div>
            </div>
            <div class="enhanced-option-content">
                <div tabindex="0" role="switch" title="Install updates silently on next quit"
                    class="${CLASSES.TOGGLE}${autoStageOnQuit ? ` ${CLASSES.CHECKED}` : ""}"
                    aria-checked="${autoStageOnQuit ? "true" : "false"}"
                    id="autoStageUpdateOnQuit">
                    <div class="enhanced-toggle-thumb"></div>
                </div>
            </div>
        `;
        const stageToggle = stageOption.querySelector<HTMLElement>("#autoStageUpdateOnQuit");
        const toggleAutoStage = () => {
            if (!stageToggle) return;
            stageToggle.classList.toggle(CLASSES.CHECKED);
            const isChecked = stageToggle.classList.contains(CLASSES.CHECKED);
            stageToggle.setAttribute("aria-checked", isChecked ? "true" : "false");
            localStorage.setItem(STORAGE_KEYS.AUTO_STAGE_UPDATE_ON_QUIT, isChecked ? "true" : "false");
            if (isChecked && navUpdateState && navUpdateState.stage === "idle") {
                void startBackgroundClientUpdate(true);
            }
        };
        stageToggle?.addEventListener("click", toggleAutoStage);
        stageToggle?.addEventListener("keydown", (e) => {
            if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                toggleAutoStage();
            }
        });
        category.appendChild(stageOption);
    }

    renderClientVersionInfo();
    if (!Updater.getLatestClientRelease()) {
        Updater.fetchLatestClientRelease().then(() => renderClientVersionInfo()).catch(() => {});
    }
}

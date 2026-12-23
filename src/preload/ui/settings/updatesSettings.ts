import { shell } from "electron";
import { Marked } from "marked";
import Updater, { LatestClientRelease } from "../../../core/Updater";
import { CLASSES, STORAGE_KEYS, URLS } from "../../../constants";
import Helpers from "../../../utils/Helpers";
import { getLogger } from "../../../utils/logger";
import { showRichAlert } from "../../../components/alert-modal/alertModal";

const logger = getLogger("UpdatesSettings");

let clientUpdateCheckInProgress = false;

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

function showToast(id: string, title: string, message: string, status: "success" | "fail" | "info"): void {
    document.getElementById(id)?.remove();
    void Helpers.createToast(id, title, message, status, 4000);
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

export function renderPatchNotesMarkdown(markdown?: string): string {
    if (!markdown || !markdown.trim()) {
        return `<div style="color:rgba(255,255,255,0.55);font-style:italic;">No release notes provided for this release.</div>`;
    }

    const rendered = patchNotesMarked.parse(markdown) as string;
    return `<div class="enhanced-markdown">${rendered}</div>`;
}

function renderClientVersionInfo(): void {
    const clientVersionInfo = document.getElementById("enhanced-client-version-info");
    const patchNotesContainer = document.getElementById("enhanced-client-patch-notes");
    if (!clientVersionInfo) return;

    const currentVer = Updater.getCurrentVersion();
    const latest = Updater.getLatestClientRelease();
    if (!latest) {
        clientVersionInfo.innerHTML = `<span style="color: #ddd; font-weight: 600;">Installed Version:</span> v${escapeHtml(currentVer)}`;
        if (patchNotesContainer) patchNotesContainer.style.display = "none";
        return;
    }

    const hasUpdate = Helpers.isNewerVersion(latest.version, currentVer);
    const badge = hasUpdate
        ? `<span style="color: #fcc419; font-weight: 600;">● Update available: v${escapeHtml(latest.version)}</span>`
        : `<span style="color: #51cf66;">● Up to date (v${escapeHtml(latest.version)})</span>`;
    clientVersionInfo.innerHTML = `<span style="color: #ddd; font-weight: 600;">Installed Version:</span> v${escapeHtml(currentVer)} &bull; ${badge}`;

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
 * Check if a newer version of Stremio Enhanced is available on GitHub.
 */
export async function checkClientUpdate(isManual = false): Promise<boolean> {
    if (clientUpdateCheckInProgress) return false;
    clientUpdateCheckInProgress = true;

    const checkBtn = document.getElementById("checkclientupdatesBtn");
    if (checkBtn) {
        checkBtn.style.pointerEvents = "none";
        checkBtn.textContent = "Checking...";
    }

    try {
        const currentVersion = Updater.getCurrentVersion();

        if (process.env.FLATPAK_ID) {
            if (isManual) {
                await showRichAlert(
                    "info",
                    "Managed by Flatpak",
                    `<div>You're running Stremio Enhanced <strong>v${escapeHtml(currentVersion)}</strong> as a Flatpak.</div><div style="margin-top:8px;color:rgba(255,255,255,0.75);">Updates are delivered through Flathub / your software center (or via: <code style="background:rgba(255,255,255,0.1);padding:1px 5px;border-radius:4px;">flatpak update io.github.revenge977.stremio-enhanced</code>).</div>`,
                    ["OK"]
                );
            }
            return false;
        }

        const skippedVersion = localStorage.getItem(STORAGE_KEYS.SKIPPED_CLIENT_VERSION);
        const remote = await Updater.fetchLatestClientRelease();
        renderClientVersionInfo();

        if (!remote) {
            if (isManual) {
                showToast(
                    "client-update-error",
                    "Update Check Failed",
                    "Could not fetch the latest client version from GitHub.",
                    "fail"
                );
            }
            return false;
        }

        const hasUpdate = Helpers.isNewerVersion(remote.version, currentVersion);
        if (!hasUpdate) {
            if (isManual) {
                showToast(
                    "client-up-to-date",
                    "Client Up to Date",
                    `You are running the latest version (v${currentVersion}).`,
                    "info"
                );
            }
            return false;
        }

        if (!isManual && skippedVersion === remote.version) {
            logger.info(`Skipping v${remote.version} (marked as skipped by user).`);
            return true;
        }

        mountNavbarUpdateBadge(remote, currentVersion, isManual);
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
            checkBtn.textContent = "Check for Client Updates";
        }
    }
}

interface NavbarUpdateState {
    release: LatestClientRelease;
    currentVersion: string;
    drawerOpen: boolean;
    stage: "idle" | "finding" | "downloading" | "installing" | "error";
    pct: number;
    errorMsg: string;
}

let navUpdateState: NavbarUpdateState | null = null;
let navUpdateObserverStarted = false;

const UPD_DRAWER_HOST_ID = "imberio-update-drawer-host";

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
        .title {
            font-size: 15.5px;
            font-weight: 700;
            color: #ffffff;
            letter-spacing: -0.015em;
            line-height: 1.25;
        }
        .ver-row {
            margin-top: 5px;
            display: flex;
            align-items: center;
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
        .notes {
            flex: 1 1 auto;
            min-height: 0;
            overflow-y: auto;
            padding: 18px 22px 20px;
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

function renderNavbarUpdateUI(): void {
    if (!navUpdateState) return;
    ensureNavbarUpdateStyles();

    const st = navUpdateState;
    const pillText =
        st.stage === "finding"
            ? "Preparing…"
            : st.stage === "downloading"
              ? `Updating ${st.pct}%`
              : st.stage === "installing"
                ? "Restarting…"
                : `Update v${st.release.version}`;

    // Find top-right navbar button anchor (account/profile menu button)
    let pillWrap = document.getElementById("imberio-update-pill-wrap");
    if (!pillWrap || !pillWrap.isConnected) {
        const anchor =
            document.querySelector<HTMLElement>('[class*="horizontal-nav-bar"] [class*="buttons-container"]') ||
            document.querySelector<HTMLElement>('[class*="horizontal-nav-bar"] [class*="menu-button-container"]')?.parentElement ||
            document.querySelector<HTMLElement>('[class*="horizontal-nav-bar"]');
        if (anchor) {
            pillWrap = document.createElement("div");
            pillWrap.id = "imberio-update-pill-wrap";
            pillWrap.className = "imberio-upd-wrap";
            const firstRightBtn = anchor.firstElementChild;
            if (firstRightBtn) anchor.insertBefore(pillWrap, firstRightBtn);
            else anchor.appendChild(pillWrap);
        }
    }

    if (pillWrap) {
        const fillWidth = st.stage === "downloading" ? st.pct : st.stage === "installing" ? 100 : 0;
        pillWrap.innerHTML = `
            <button type="button" id="imberio-update-pill" class="imberio-upd-pill">
                <div class="imberio-upd-pill-fill" style="width:${fillWidth}%"></div>
                <span class="imberio-upd-dot"></span>
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>
                <span>${escapeHtml(pillText)}</span>
            </button>
        `;
        pillWrap.querySelector("#imberio-update-pill")?.addEventListener("click", (e) => {
            e.stopPropagation();
            if (!navUpdateState) return;
            navUpdateState.drawerOpen = !navUpdateState.drawerOpen;
            renderNavbarUpdateUI();
        });
    }

    const oldHost = document.getElementById(UPD_DRAWER_HOST_ID);
    if (!st.drawerOpen) {
        oldHost?.remove();
        return;
    }

    const busy = st.stage === "finding" || st.stage === "downloading" || st.stage === "installing";
    const btnLabel =
        st.stage === "finding"
            ? "Preparing update…"
            : st.stage === "downloading"
              ? `Downloading (${st.pct}%)`
              : st.stage === "installing"
                ? "Installing & restarting…"
                : st.stage === "error"
                  ? "Retry Update"
                  : "Update Now";

    let host = oldHost;
    const isNewHost = !host;
    if (!host) {
        host = document.createElement("div");
        host.id = UPD_DRAWER_HOST_ID;
        document.body.appendChild(host);
    }
    const shadow = host.shadowRoot || host.attachShadow({ mode: "open" });
    const prevScroll = shadow.querySelector<HTMLElement>(".notes")?.scrollTop ?? 0;

    if (isNewHost || !shadow.querySelector(".drawer")) {
        shadow.innerHTML = `
            <style>${getUpdateDrawerShadowStyles()}</style>
            <div class="drawer">
                <div class="hd">
                    <div class="hd-left">
                        <div class="badge">
                            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>
                        </div>
                        <div>
                            <div class="title">iMBerio Update Available</div>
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
                <div class="notes">${st.release.body ? renderPatchNotesMarkdown(st.release.body) : "<p>A new version of iMBerio is ready to install.</p>"}</div>
                <div class="foot">
                    <button type="button" class="btn" id="upd-start-btn" data-upd-start="1"></button>
                    <button type="button" class="btn ghost" data-upd-open="1">Release</button>
                </div>
            </div>
        `;
        shadow.querySelector("[data-upd-close]")?.addEventListener("click", (e) => {
            e.stopPropagation();
            if (!navUpdateState) return;
            navUpdateState.drawerOpen = false;
            renderNavbarUpdateUI();
        });
        shadow.querySelector("[data-upd-open]")?.addEventListener("click", (e) => {
            e.stopPropagation();
            openExternalUrl(st.release.releaseUrl);
        });
        shadow.querySelector("[data-upd-start]")?.addEventListener("click", (e) => {
            e.stopPropagation();
            void startBackgroundClientUpdate();
        });
    }

    const statusSlot = shadow.getElementById("upd-status-slot");
    if (statusSlot) {
        statusSlot.innerHTML = `
            ${
                busy
                    ? `<div class="prog">
                        <div class="prog-track"><div class="prog-bar" style="width:${st.stage === "installing" ? 100 : st.pct}%"></div></div>
                        <div class="prog-lbl">
                            <span>${st.stage === "installing" ? "Closing & installing update…" : "Downloading… you can keep browsing"}</span>
                            <span>${st.stage === "installing" ? "100%" : `${st.pct}%`}</span>
                        </div>
                    </div>`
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
    const notesEl = shadow.querySelector<HTMLElement>(".notes");
    if (notesEl) notesEl.scrollTop = prevScroll;
}

async function startBackgroundClientUpdate(): Promise<void> {
    if (!navUpdateState) return;
    if (navUpdateState.stage === "finding" || navUpdateState.stage === "downloading" || navUpdateState.stage === "installing") return;
    navUpdateState.stage = "finding";
    navUpdateState.pct = 0;
    navUpdateState.errorMsg = "";
    renderNavbarUpdateUI();

    try {
        await Updater.downloadAndAutoInstall(navUpdateState.release.assets, (pct, stage) => {
            if (!navUpdateState) return;
            navUpdateState.pct = pct;
            navUpdateState.stage = stage;
            renderNavbarUpdateUI();
        });
    } catch (err) {
        if (!navUpdateState) return;
        navUpdateState.stage = "error";
        navUpdateState.errorMsg = (err as Error).message || "Update failed";
        renderNavbarUpdateUI();
    }
}

function mountNavbarUpdateBadge(release: LatestClientRelease, currentVersion: string, openDrawerNow: boolean): void {
    navUpdateState = {
        release,
        currentVersion,
        drawerOpen: openDrawerNow || Boolean(navUpdateState?.drawerOpen),
        stage: navUpdateState?.stage || "idle",
        pct: navUpdateState?.pct || 0,
        errorMsg: "",
    };
    renderNavbarUpdateUI();

    if (!navUpdateObserverStarted) {
        navUpdateObserverStarted = true;
        document.addEventListener("click", (e) => {
            if (!navUpdateState?.drawerOpen) return;
            const path = typeof e.composedPath === "function" ? e.composedPath() : [];
            const drawerHost = document.getElementById(UPD_DRAWER_HOST_ID);
            const pillWrapEl = document.getElementById("imberio-update-pill-wrap");
            if ((drawerHost && path.includes(drawerHost)) || (pillWrapEl && path.includes(pillWrapEl))) return;
            const t = e.target as HTMLElement | null;
            if (t?.closest(`#${UPD_DRAWER_HOST_ID}`) || t?.closest("#imberio-update-pill-wrap")) return;
            navUpdateState.drawerOpen = false;
            renderNavbarUpdateUI();
        });
        const obs = new MutationObserver(() => {
            if (navUpdateState && !document.getElementById("imberio-update-pill-wrap")?.isConnected) {
                renderNavbarUpdateUI();
            }
        });
        if (document.body) obs.observe(document.body, { childList: true, subtree: true });
    }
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

    const checkClientUpdatesBtn = createOptionButton("checkclientupdatesBtn", "Check for Client Updates");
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

    // Preserve the existing startup update check preference in the new Client Updates section
    const checkOnStartup = localStorage.getItem(STORAGE_KEYS.CHECK_UPDATES_ON_STARTUP) === "true";
    const startupOption = document.createElement("div");
    startupOption.className = CLASSES.OPTION;
    startupOption.style.marginTop = "0.75rem";
    startupOption.innerHTML = `
        <div class="enhanced-option-heading">
            <div class="enhanced-option-label">Check for updates on startup</div>
            <div class="enhanced-option-description">Automatically check GitHub for newer releases when Stremio Enhanced launches.</div>
        </div>
        <div class="enhanced-option-content">
            <div tabindex="0" role="switch" title="Check for updates on startup"
                class="toggle-container-lZfHP button-container-zVLH6${checkOnStartup ? ` ${CLASSES.CHECKED}` : ""}"
                aria-checked="${checkOnStartup ? "true" : "false"}"
                id="checkForUpdatesOnStartup"
                style="cursor: pointer;">
                <div class="toggle-toOWM"></div>
            </div>
        </div>
    `;
    const startupToggle = startupOption.querySelector<HTMLElement>("#checkForUpdatesOnStartup");
    const toggleStartup = () => {
        if (!startupToggle) return;
        startupToggle.classList.toggle(CLASSES.CHECKED);
        const isChecked = startupToggle.classList.contains(CLASSES.CHECKED);
        startupToggle.setAttribute("aria-checked", isChecked ? "true" : "false");
        logger.info(`Check for updates on startup toggled ${isChecked ? "ON" : "OFF"}`);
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

    renderClientVersionInfo();
    if (!Updater.getLatestClientRelease()) {
        Updater.fetchLatestClientRelease().then(() => renderClientVersionInfo()).catch(() => {});
    }
}

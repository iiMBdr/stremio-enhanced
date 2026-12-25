import { ipcRenderer } from "electron";
import { ICONS, IPC_CHANNELS, SELECTORS } from "../../constants";
import { getTitleBarTemplate } from "../../components/title-bar/titleBar";
import logger from "../../utils/logger";

let transparencyStatusCache: boolean | null = null;
let globalListenersBound = false;
let isWindowMaximized = false;
let isWindowFullscreen = false;
let isDragging = false;
let mouseOffsetX = 0;
let mouseOffsetY = 0;
let lastMoveX = Number.NaN;
let lastMoveY = Number.NaN;

function updateAllMaximizeIcons(isMax: boolean): void {
    const paths = document.querySelectorAll(".title-bar #maximizeApp-btn svg path");
    paths.forEach((pathElement) => {
        pathElement.setAttribute("d", isMax ? ICONS.RESTORE : ICONS.MAXIMIZE);
    });
}

function ensureGlobalTitleBarListeners(): void {
    if (globalListenersBound) return;
    globalListenersBound = true;

    ipcRenderer.on(IPC_CHANNELS.WINDOW_MAXIMIZED, (_, isMax: boolean) => {
        isWindowMaximized = isMax;
        updateAllMaximizeIcons(isMax);
    });

    ipcRenderer.on(IPC_CHANNELS.FULLSCREEN_CHANGED, (_, isFullscreen: boolean) => {
        isWindowFullscreen = isFullscreen;
        document.body.classList.toggle('is-fullscreen', isFullscreen);
    });

    document.addEventListener("mousemove", (e: MouseEvent) => {
        if (!isDragging) return;

        const moveX = Math.round(e.screenX - mouseOffsetX);
        const moveY = Math.round(e.screenY - mouseOffsetY);
        if (moveX === lastMoveX && moveY === lastMoveY) return;
        lastMoveX = moveX;
        lastMoveY = moveY;

        ipcRenderer.send(IPC_CHANNELS.DRAG_WINDOW, moveX, moveY);
    });

    document.addEventListener("mouseup", () => {
        isDragging = false;
    });

    window.addEventListener("blur", () => {
        isDragging = false;
    });
}

export async function getTransparencyStatus(): Promise<boolean> {
    if (transparencyStatusCache === null) {
        transparencyStatusCache = await ipcRenderer.invoke(IPC_CHANNELS.GET_TRANSPARENCY_STATUS) as boolean;
        if (transparencyStatusCache) {
            ensureGlobalTitleBarListeners();
        }
    }
    return transparencyStatusCache ?? false;
}

export function setTransparencyStatusCache(enabled: boolean): void {
    transparencyStatusCache = Boolean(enabled);
}

export function addTitleBar(): void {
    const activeRoute = document.querySelector(SELECTORS.ROUTE_CONTAINER);
    if (!activeRoute || activeRoute.querySelector(".title-bar")) return;

    ensureGlobalTitleBarListeners();
    logger.info("Adding title bar...");
    activeRoute.insertAdjacentHTML("afterbegin", getTitleBarTemplate());

    const titleBar = activeRoute.querySelector(".title-bar") as HTMLElement;
    if (!titleBar) return;

    updateAllMaximizeIcons(isWindowMaximized);
    ipcRenderer.invoke(IPC_CHANNELS.IS_MAXIMIZED).then((isMax: boolean) => {
        isWindowMaximized = isMax;
        updateAllMaximizeIcons(isMax);
    }).catch(() => {});

    titleBar.querySelector("#minimizeApp-btn")?.addEventListener("click", () => {
        ipcRenderer.send(IPC_CHANNELS.MINIMIZE_WINDOW);
    });

    titleBar.querySelector("#maximizeApp-btn")?.addEventListener("click", () => {
        ipcRenderer.send(IPC_CHANNELS.MAXIMIZE_WINDOW);
    });

    titleBar.querySelector("#closeApp-btn")?.addEventListener("click", () => {
        ipcRenderer.send(IPC_CHANNELS.CLOSE_WINDOW);
    });

    titleBar.addEventListener("mousedown", (e: MouseEvent) => {
        e.stopPropagation();

        if ((e.target as HTMLElement).closest('.title-bar-buttons') || isWindowMaximized || isWindowFullscreen) {
            return;
        }

        isDragging = true;
        mouseOffsetX = e.screenX - window.screenX;
        mouseOffsetY = e.screenY - window.screenY;
        lastMoveX = window.screenX;
        lastMoveY = window.screenY;
        ipcRenderer.send(IPC_CHANNELS.DRAG_WINDOW_START);
    });

    titleBar.addEventListener("dblclick", (e: MouseEvent) => {
        e.stopPropagation();

        if ((e.target as HTMLElement).closest('.title-bar-buttons')) return;
        ipcRenderer.send(IPC_CHANNELS.MAXIMIZE_WINDOW);
    });
}

let blendedTitleBarInitialized = false;
let lastSentTitleBarHex = "";

function rgbStringToHex(raw: string): string | null {
    const m = raw.match(/rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)(?:\s*,\s*([\d.]+))?\s*\)/i);
    if (!m) return null;
    if (m[4] !== undefined && parseFloat(m[4]) === 0) return null;
    const toHex = (n: string) => Math.max(0, Math.min(255, parseInt(n, 10) || 0)).toString(16).padStart(2, "0");
    return `#${toHex(m[1])}${toHex(m[2])}${toHex(m[3])}`;
}

function sampleAppBackgroundHex(): string {
    const candidates: Array<Element | null> = [
        document.querySelector('[class*="main-nav-bars-container-"]'),
        document.querySelector('[class*="horizontal-nav-bar-container-"]'),
        document.querySelector('[class*="nav-content-container-"]'),
        document.body,
        document.documentElement,
    ];
    for (const el of candidates) {
        if (!el) continue;
        const hex = rgbStringToHex(getComputedStyle(el).backgroundColor);
        if (hex) return hex;
    }
    return "#0c0b11";
}

function syncBlendedTitleBarColor(): void {
    const hex = sampleAppBackgroundHex();
    const bar = document.getElementById("enhanced-win-titlebar");
    if (bar) {
        bar.style.backgroundColor = hex;
    }
    if (hex === lastSentTitleBarHex) return;
    lastSentTitleBarHex = hex;
    const r = parseInt(hex.slice(1, 3), 16);
    const g = parseInt(hex.slice(3, 5), 16);
    const b = parseInt(hex.slice(5, 7), 16);
    const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
    const symbolColor = luminance > 0.6 ? "#18181f" : "#d8d6e8";
    ipcRenderer.send(IPC_CHANNELS.SET_TITLEBAR_COLOR, { color: hex, symbolColor });
}

export function setupBlendedWindowsTitleBar(): void {
    if (process.platform !== "win32" || blendedTitleBarInitialized) return;
    blendedTitleBarInitialized = true;

    ipcRenderer.on(IPC_CHANNELS.FULLSCREEN_CHANGED, (_, isFullscreen: boolean) => {
        isWindowFullscreen = isFullscreen;
        document.body?.classList.toggle("is-fullscreen", isFullscreen);
    });

    if (!document.getElementById("enhanced-win-titlebar-style")) {
        const style = document.createElement("style");
        style.id = "enhanced-win-titlebar-style";
        style.textContent = `
            #enhanced-win-titlebar {
                position: fixed;
                top: 0;
                left: 0;
                right: 0;
                height: 32px;
                z-index: 9998;
                background-color: var(--primary-background-color, #0c0b11);
                -webkit-app-region: drag;
                pointer-events: auto;
            }
            html.enhanced-win-titlebar-active body > #app,
            html.enhanced-win-titlebar-active body > [class*="router-"] {
                padding-top: 32px !important;
                box-sizing: border-box !important;
            }
            body.is-fullscreen #enhanced-win-titlebar {
                display: none !important;
            }
            html.enhanced-win-titlebar-active body.is-fullscreen > #app,
            html.enhanced-win-titlebar-active body.is-fullscreen > [class*="router-"] {
                padding-top: 0 !important;
            }
        `;
        document.head.appendChild(style);
    }

    if (!document.getElementById("enhanced-win-titlebar") && document.body) {
        const bar = document.createElement("div");
        bar.id = "enhanced-win-titlebar";
        document.body.prepend(bar);
    }
    document.documentElement.classList.add("enhanced-win-titlebar-active");

    const scheduleSync = () => window.setTimeout(syncBlendedTitleBarColor, 80);
    scheduleSync();
    window.setTimeout(syncBlendedTitleBarColor, 600);
    window.setTimeout(syncBlendedTitleBarColor, 1800);

    const headObserver = new MutationObserver((mutations) => {
        const themeTouched = mutations.some((m) => {
            const nodes = [...Array.from(m.addedNodes), ...Array.from(m.removedNodes)];
            return nodes.some((n) => n instanceof Element && (n.id === "activeTheme" || n.tagName === "LINK" || n.tagName === "STYLE"));
        });
        if (themeTouched) scheduleSync();
    });
    headObserver.observe(document.head, { childList: true });
}
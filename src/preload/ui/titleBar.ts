import { ipcRenderer } from "electron";
import { CHANNEL, ICONS, IPC_CHANNELS, SELECTORS } from "../../constants";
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

let transparentTitleBarInitialized = false;

const WC_MIN_SVG = `<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="6" y="10.25" width="12" height="3.5" rx="1.75" fill="currentColor"></rect></svg>`;
const WC_MAX_SVG = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="7 14.5 12 9.5 17 14.5"></polyline></svg>`;
const WC_RESTORE_SVG = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="7 9.5 12 14.5 17 9.5"></polyline></svg>`;
const WC_CLOSE_SVG = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" aria-hidden="true"><line x1="7.5" y1="7.5" x2="16.5" y2="16.5"></line><line x1="16.5" y1="7.5" x2="7.5" y2="16.5"></line></svg>`;

function syncCustomMaxButtonIcon(isMax: boolean): void {
    const btn = document.getElementById("enhanced-wc-max");
    if (!btn) return;
    const icon = btn.querySelector<HTMLElement>(".enhanced-wc-icon");
    if (icon) {
        icon.innerHTML = isMax ? WC_RESTORE_SVG : WC_MAX_SVG;
    }
    btn.title = isMax ? "Restore" : "Maximize";
    btn.setAttribute("aria-label", isMax ? "Restore" : "Maximize");
}

export function setupTransparentWindowsTitleBar(): void {
    if (process.platform !== "win32" || transparentTitleBarInitialized) return;
    transparentTitleBarInitialized = true;

    const applyFullscreenClass = (fs: boolean) => {
        isWindowFullscreen = fs;
        document.documentElement.classList.toggle("is-fullscreen", fs);
        document.body?.classList.toggle("is-fullscreen", fs);
    };

    ipcRenderer.on(IPC_CHANNELS.FULLSCREEN_CHANGED, (_, isFullscreen: boolean) => {
        applyFullscreenClass(Boolean(isFullscreen));
    });

    ipcRenderer.on(IPC_CHANNELS.WINDOW_MAXIMIZED, (_, isMax: boolean) => {
        isWindowMaximized = Boolean(isMax);
        syncCustomMaxButtonIcon(isWindowMaximized);
    });

    if (!document.getElementById("enhanced-win-titlebar-style")) {
        const style = document.createElement("style");
        style.id = "enhanced-win-titlebar-style";
        style.textContent = `
            html.enhanced-win-titlebar-active:not(.is-fullscreen) {
                --safe-area-inset-top: 32px !important;
            }
            html.enhanced-win-titlebar-active.is-fullscreen {
                --safe-area-inset-top: 0px !important;
            }
            #enhanced-win-titlebar {
                position: fixed;
                top: 0;
                left: 0;
                right: 0;
                height: 32px;
                z-index: 9998;
                display: flex;
                align-items: center;
                justify-content: space-between;
                padding-left: 14px;
                box-sizing: border-box;
                background: transparent !important;
                -webkit-app-region: drag;
                user-select: none;
                pointer-events: auto;
            }
            #enhanced-win-titlebar-label {
                font-family: "Segoe UI", system-ui, -apple-system, sans-serif;
                font-size: 12px;
                font-weight: 500;
                letter-spacing: 0.01em;
                color: rgba(255, 255, 255, 0.86);
                white-space: nowrap;
                overflow: hidden;
                text-overflow: ellipsis;
                pointer-events: none;
            }
            #enhanced-win-controls {
                display: flex;
                align-items: stretch;
                height: 32px;
                flex-shrink: 0;
                -webkit-app-region: no-drag;
            }
            .enhanced-wc-btn {
                position: relative;
                width: 46px;
                height: 32px;
                padding: 0;
                margin: 0;
                border: 0;
                background: transparent;
                cursor: pointer;
                display: flex;
                align-items: center;
                justify-content: center;
                outline: none;
                -webkit-app-region: no-drag;
            }
            .enhanced-wc-bar {
                position: absolute;
                top: 0;
                left: 0;
                right: 0;
                height: 5px;
                background: var(--wc-color);
                transition: opacity 0.14s ease, border-radius 0.14s ease;
                pointer-events: none;
                z-index: 2;
            }
            .enhanced-wc-min .enhanced-wc-bar {
                border-bottom-left-radius: 5px;
            }
            .enhanced-wc-close .enhanced-wc-bar {
                border-top-right-radius: 7px;
            }
            .enhanced-wc-body {
                position: absolute;
                top: 0;
                left: 0;
                right: 0;
                height: 30px;
                background: var(--wc-hover-bg);
                border-bottom-left-radius: 6px;
                border-bottom-right-radius: 6px;
                opacity: 0;
                transition: opacity 0.14s ease;
                pointer-events: none;
                z-index: 1;
            }
            .enhanced-wc-close .enhanced-wc-body {
                border-top-right-radius: 7px;
            }
            .enhanced-wc-icon {
                position: relative;
                z-index: 3;
                margin-top: 3px;
                width: 16px;
                height: 16px;
                display: flex;
                align-items: center;
                justify-content: center;
                color: var(--wc-color);
                opacity: 0;
                transform: translateY(-2px);
                transition: opacity 0.14s ease, transform 0.14s ease;
                pointer-events: none;
            }
            .enhanced-wc-icon svg {
                width: 16px;
                height: 16px;
                display: block;
            }
            .enhanced-wc-min {
                --wc-color: #0099f7;
                --wc-hover-bg: rgba(0, 153, 247, 0.17);
            }
            .enhanced-wc-max {
                --wc-color: #a480f2;
                --wc-hover-bg: rgba(164, 128, 242, 0.19);
            }
            .enhanced-wc-close {
                --wc-color: #f778b0;
                --wc-hover-bg: rgba(247, 120, 176, 0.2);
            }
            #enhanced-win-controls:hover .enhanced-wc-btn:not(:hover) .enhanced-wc-bar {
                opacity: 0.36;
            }
            .enhanced-wc-btn:hover .enhanced-wc-bar {
                opacity: 1;
            }
            .enhanced-wc-min:hover .enhanced-wc-bar {
                border-bottom-left-radius: 4px;
            }
            .enhanced-wc-btn:hover .enhanced-wc-body {
                opacity: 1;
            }
            .enhanced-wc-btn:hover .enhanced-wc-icon {
                opacity: 1;
                transform: translateY(0);
            }
            .enhanced-wc-btn:active .enhanced-wc-body {
                filter: brightness(1.22);
            }
            html.is-fullscreen #enhanced-win-titlebar,
            body.is-fullscreen #enhanced-win-titlebar {
                display: none !important;
            }
        `;
        document.head.appendChild(style);
    }

    if (!document.getElementById("enhanced-win-titlebar") && document.body) {
        const bar = document.createElement("div");
        bar.id = "enhanced-win-titlebar";

        const label = document.createElement("span");
        label.id = "enhanced-win-titlebar-label";
        label.textContent = CHANNEL.appName;
        bar.appendChild(label);

        const controls = document.createElement("div");
        controls.id = "enhanced-win-controls";

        const makeBtn = (id: string, cls: string, title: string, svg: string, onClick: () => void): HTMLButtonElement => {
            const btn = document.createElement("button");
            btn.type = "button";
            btn.id = id;
            btn.className = `enhanced-wc-btn ${cls}`;
            btn.title = title;
            btn.setAttribute("aria-label", title);
            btn.innerHTML = `<span class="enhanced-wc-bar"></span><span class="enhanced-wc-body"></span><span class="enhanced-wc-icon">${svg}</span>`;
            btn.addEventListener("click", (e) => {
                e.preventDefault();
                e.stopPropagation();
                onClick();
            });
            return btn;
        };

        controls.appendChild(
            makeBtn("enhanced-wc-min", "enhanced-wc-min", "Minimize", WC_MIN_SVG, () => {
                ipcRenderer.send(IPC_CHANNELS.MINIMIZE_WINDOW);
            })
        );
        controls.appendChild(
            makeBtn("enhanced-wc-max", "enhanced-wc-max", "Maximize", WC_MAX_SVG, () => {
                ipcRenderer.send(IPC_CHANNELS.MAXIMIZE_WINDOW);
            })
        );
        controls.appendChild(
            makeBtn("enhanced-wc-close", "enhanced-wc-close", "Close", WC_CLOSE_SVG, () => {
                ipcRenderer.send(IPC_CHANNELS.CLOSE_WINDOW);
            })
        );

        bar.appendChild(controls);
        document.body.prepend(bar);

        ipcRenderer.invoke(IPC_CHANNELS.IS_MAXIMIZED).then((isMax: boolean) => {
            isWindowMaximized = Boolean(isMax);
            syncCustomMaxButtonIcon(isWindowMaximized);
        }).catch(() => {});
    }
    document.documentElement.classList.add("enhanced-win-titlebar-active");
}
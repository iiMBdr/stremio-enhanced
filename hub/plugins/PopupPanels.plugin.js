/**
 * @name Popup Panels
 * @description Opens Settings, Addons, and Plugins as sleek standalone popup overlays with a live blurred page backdrop (click outside or press Esc to close) and hides Addons & Settings from the left sidebar.
 * @version 1.1.0
 * @author iiMBdr
 * @default false
 * @changelog Moved all Popup Panels styling, header bar, and live blurred backdrop directly into the plugin so future visual updates deploy in seconds without rebuilding iMBerio.
 * @updateUrl https://raw.githubusercontent.com/iiMBdr/stremio-enhanced/main/hub/plugins/PopupPanels.plugin.js
 */

(function () {
    "use strict";

    // Clean up any previous instance if re-enabled in the same session
    if (typeof window.__imberioPopupPanelsCleanup === "function") {
        try { window.__imberioPopupPanelsCleanup(); } catch {}
    }

    const STYLE_ID = "imberio-route-modal-css";
    const HEADER_HOST_ID = "imberio-rm-header-host";

    let active = true;
    let lastNonModalHash = "#/";
    let downOnBackdrop = false;
    let capturingBackdrop = false;

    const ICON_ADDONS = `<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M19.439 7.85c-.049.322.059.648.289.878l1.568 1.568c.47.47.706 1.087.706 1.704s-.235 1.233-.706 1.704l-1.611 1.611a.98.98 0 0 1-.837.276c-.47-.07-.802-.48-.968-.925a2.501 2.501 0 1 0-3.214 3.214c.446.166.855.497.925.968a.979.979 0 0 1-.276.837l-1.61 1.61a2.404 2.404 0 0 1-1.705.707 2.402 2.402 0 0 1-1.704-.706l-1.568-1.568a1.026 1.026 0 0 0-.877-.29c-.493.074-.84.504-1.02.968a2.5 2.5 0 1 1-3.237-3.237c.464-.18.894-.527.967-1.02a1.026 1.026 0 0 0-.289-.877l-1.568-1.568A2.402 2.402 0 0 1 1.998 12c0-.617.236-1.234.706-1.704L4.23 8.77c.24-.24.581-.353.917-.303.515.077.877.528 1.073 1.01a2.5 2.5 0 1 0 3.259-3.259c-.482-.196-.933-.558-1.01-1.073-.05-.336.062-.676.303-.917l1.525-1.525A2.402 2.402 0 0 1 12 1.998c.617 0 1.234.236 1.704.706l1.568 1.568c.23.23.556.338.877.29.493-.074.84-.504 1.02-.968a2.5 2.5 0 1 1 3.237 3.237c-.464.18-.894.527-.967 1.02Z"/></svg>`;
    const ICON_SETTINGS = `<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z"/><circle cx="12" cy="12" r="3"/></svg>`;
    const ICON_CLOSE = `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg>`;

    function getModalRouteType(hash) {
        const clean = (hash || "").split("?")[0].toLowerCase();
        if (clean === "#/addons" || clean.startsWith("#/addons/")) return "addons";
        if (clean === "#/settings" || clean.startsWith("#/settings/")) return "settings";
        return null;
    }

    function hasOpenStremioInnerModal() {
        return Boolean(
            document.querySelector('[class*="modals-container"] [class*="modal-dialog-container"], [class*="modal-dialog-content"]')
        );
    }

    function injectStyles() {
        if (document.getElementById(STYLE_ID)) return;
        const style = document.createElement("style");
        style.id = STYLE_ID;
        style.textContent = `
            /* Hide Addons & Settings from left vertical sidebar */
            [class*="vertical-nav-bar"] a[href="#/addons"],
            [class*="vertical-nav-bar"] a[href^="#/addons/"],
            [class*="vertical-nav-bar"] a[href="#/settings"],
            [class*="vertical-nav-bar"] a[href^="#/settings/"] {
                display: none !important;
            }

            @keyframes imberioRmFade {
                from { opacity: 0; }
                to { opacity: 1; }
            }
            @keyframes imberioRmSheet {
                from { opacity: 0; transform: translateY(10px) scale(0.985); }
                to { opacity: 1; transform: translateY(0) scale(1); }
            }

            html.imberio-route-modal-active #stremiosync-root {
                display: none !important;
            }

            /* Standalone Popup Modal Mode for Addons & Settings routes */
            html.imberio-route-modal-active .route-container:last-child {
                position: fixed !important;
                inset: 0 !important;
                z-index: 40 !important;
                background: rgba(8, 7, 16, 0.76) !important;
                backdrop-filter: blur(14px) !important;
                -webkit-backdrop-filter: blur(14px) !important;
                display: flex !important;
                align-items: center !important;
                justify-content: center !important;
                padding: 28px !important;
                overflow: hidden !important;
                animation: imberioRmFade 150ms cubic-bezier(0.16, 1, 0.3, 1);
            }

            /* Live blurred snapshot of the underlying Stremio page */
            html.imberio-route-modal-active .route-container:last-child::before {
                content: "" !important;
                position: fixed !important;
                inset: -24px !important;
                z-index: -1 !important;
                background-image: var(--imberio-rm-backdrop-img, none) !important;
                background-size: cover !important;
                background-position: center !important;
                filter: blur(18px) saturate(1.08) brightness(0.38) !important;
                transform: scale(1.04) !important;
                pointer-events: none !important;
            }

            html.imberio-route-modal-active .route-container:last-child > .route-content {
                position: relative !important;
                flex: 0 0 auto !important;
                width: min(1520px, 84vw) !important;
                height: min(900px, 84vh) !important;
                max-width: 86vw !important;
                max-height: 86vh !important;
                border-radius: 20px !important;
                background:
                    radial-gradient(680px 240px at 0% 0%, rgba(123, 91, 245, 0.14), transparent 70%),
                    #110f1f !important;
                border: 1px solid rgba(255, 255, 255, 0.09) !important;
                box-shadow:
                    0 32px 96px rgba(0, 0, 0, 0.8),
                    0 0 0 1px rgba(123, 91, 245, 0.12) inset !important;
                overflow: hidden !important;
                animation: imberioRmSheet 180ms cubic-bezier(0.16, 1, 0.3, 1);
            }

            html.imberio-route-modal-active .route-container:last-child > :not(.route-content) {
                position: fixed !important;
                inset: 0 !important;
                z-index: 60 !important;
                pointer-events: none !important;
                background: transparent !important;
                border: 0 !important;
                box-shadow: none !important;
            }
            html.imberio-route-modal-active .route-container:last-child > :not(.route-content) > * {
                pointer-events: auto !important;
            }

            html.imberio-route-modal-active .route-container:last-child > .route-content > div:not(#${HEADER_HOST_ID}) {
                width: 100% !important;
                height: 100% !important;
                position: relative !important;
            }

            html.imberio-route-modal-active .route-container:last-child > .route-content [class*="vertical-nav-bar"],
            html.imberio-route-modal-active .route-container:last-child > .route-content [class*="horizontal-nav-bar-container"] {
                display: none !important;
            }

            html.imberio-route-modal-active .route-container:last-child > .route-content [class*="nav-content-container"] {
                position: absolute !important;
                top: 62px !important;
                left: 0 !important;
                right: 0 !important;
                bottom: 0 !important;
                width: 100% !important;
                height: calc(100% - 62px) !important;
                margin: 0 !important;
            }
        `;
        document.head.appendChild(style);
    }

    function closeRouteModal() {
        if (!getModalRouteType(location.hash)) return;
        const target = getModalRouteType(lastNonModalHash) ? "#/" : lastNonModalHash || "#/";
        location.hash = target;
    }

    function ensureModalHeader(routeType) {
        if (!active) return;
        const card = document.querySelector(".route-container:last-child > .route-content");
        if (!card) return;

        let host = card.querySelector(`#${HEADER_HOST_ID}`);
        if (host && host.dataset.routeType === routeType) return;

        if (!host) {
            host = document.createElement("div");
            host.id = HEADER_HOST_ID;
            host.style.cssText = "position:absolute;top:0;left:0;right:0;height:62px;z-index:25;";
            card.appendChild(host);
        }
        host.dataset.routeType = routeType;

        const shadow = host.shadowRoot || host.attachShadow({ mode: "open" });
        const title = routeType === "addons" ? "Addons" : "Settings";
        const sub = routeType === "addons" ? "Manage installed & community addons" : "Configure iMBerio & Stremio preferences";
        const icon = routeType === "addons" ? ICON_ADDONS : ICON_SETTINGS;

        shadow.innerHTML = `
            <style>
                :host {
                    all: initial;
                    display: block;
                    width: 100%;
                    height: 62px;
                    font-family: "Plus Jakarta Sans", "Segoe UI", -apple-system, BlinkMacSystemFont, Roboto, sans-serif;
                }
                *, *::before, *::after { box-sizing: border-box; }
                .hd {
                    height: 62px;
                    padding: 0 24px;
                    display: flex;
                    align-items: center;
                    justify-content: space-between;
                    gap: 14px;
                    border-bottom: 1px solid rgba(255, 255, 255, 0.07);
                    background: rgba(17, 15, 31, 0.94);
                }
                .left {
                    display: flex;
                    align-items: center;
                    gap: 13px;
                    min-width: 0;
                }
                .badge {
                    width: 36px;
                    height: 36px;
                    border-radius: 11px;
                    background: rgba(123, 91, 245, 0.18);
                    border: 1px solid rgba(123, 91, 245, 0.38);
                    color: #c4b5fd;
                    display: flex;
                    align-items: center;
                    justify-content: center;
                    flex: 0 0 auto;
                }
                .txt { display: flex; flex-direction: column; gap: 2px; }
                .title { font-size: 17.5px; font-weight: 700; color: #ffffff; letter-spacing: -0.015em; line-height: 1.2; }
                .sub { font-size: 12px; color: rgba(255, 255, 255, 0.52); line-height: 1.2; }
                .close {
                    width: 36px;
                    height: 36px;
                    border-radius: 50%;
                    border: 1px solid rgba(255, 255, 255, 0.1);
                    background: rgba(255, 255, 255, 0.04);
                    color: rgba(255, 255, 255, 0.72);
                    cursor: pointer;
                    display: inline-flex;
                    align-items: center;
                    justify-content: center;
                    transition: background 0.15s ease, color 0.15s ease, border-color 0.15s ease;
                    outline: none;
                }
                .close:hover {
                    background: rgba(255, 255, 255, 0.14);
                    border-color: rgba(255, 255, 255, 0.24);
                    color: #ffffff;
                }
            </style>
            <div class="hd">
                <div class="left">
                    <div class="badge">${icon}</div>
                    <div class="txt">
                        <div class="title">${title}</div>
                        <div class="sub">${sub}</div>
                    </div>
                </div>
                <button type="button" class="close" id="rm-close" title="Close (Esc)">${ICON_CLOSE}</button>
            </div>
        `;

        shadow.getElementById("rm-close")?.addEventListener("click", (e) => {
            e.preventDefault();
            e.stopPropagation();
            closeRouteModal();
        });
    }

    function syncState() {
        if (!active) return;
        injectStyles();
        const routeType = getModalRouteType(location.hash);
        if (routeType) {
            document.documentElement.classList.add("imberio-route-modal-active");
            document.documentElement.dataset.imberioRouteModal = routeType;
            ensureModalHeader(routeType);
            setTimeout(() => {
                if (!active) return;
                const cur = getModalRouteType(location.hash);
                if (cur) ensureModalHeader(cur);
            }, 120);
            setTimeout(() => {
                if (!active) return;
                const cur = getModalRouteType(location.hash);
                if (cur) ensureModalHeader(cur);
            }, 420);
        } else {
            if (location.hash) lastNonModalHash = location.hash;
            document.documentElement.classList.remove("imberio-route-modal-active");
            delete document.documentElement.dataset.imberioRouteModal;
            document.documentElement.style.removeProperty("--imberio-rm-backdrop-img");
            document.querySelectorAll(`#${HEADER_HOST_ID}`).forEach((el) => el.remove());
        }
    }

    function onMouseDown(e) {
        if (!active || !document.documentElement.classList.contains("imberio-route-modal-active")) {
            downOnBackdrop = false;
            return;
        }
        const backdrop = document.querySelector(".route-container:last-child");
        downOnBackdrop = Boolean(backdrop && e.target === backdrop);
    }

    function onClick(e) {
        if (!active) return;
        // Capture live blurred page backdrop right before opening Addons or Settings popup
        if (!getModalRouteType(location.hash) && !capturingBackdrop) {
            const targetEl = e.target;
            const link = targetEl && targetEl.closest ? targetEl.closest('a[href="#/addons"], a[href^="#/addons/"], a[href="#/settings"], a[href^="#/settings/"]') : null;
            const href = link ? link.getAttribute("href") || "" : "";
            if (link && href && getModalRouteType(href)) {
                e.preventDefault();
                e.stopPropagation();
                capturingBackdrop = true;
                document.body.dispatchEvent(new MouseEvent("mousedown", { bubbles: true }));
                document.body.click();
                requestAnimationFrame(() => {
                    requestAnimationFrame(async () => {
                        try {
                            const cap = window.StremioEnhancedAPI?.captureBackdrop;
                            if (typeof cap === "function") {
                                const dataUrl = await cap();
                                if (typeof dataUrl === "string" && dataUrl.startsWith("data:image/")) {
                                    document.documentElement.style.setProperty("--imberio-rm-backdrop-img", `url("${dataUrl}")`);
                                }
                            }
                        } catch {}
                        capturingBackdrop = false;
                        location.hash = href;
                    });
                });
                return;
            }
        }

        if (!document.documentElement.classList.contains("imberio-route-modal-active")) return;
        if (hasOpenStremioInnerModal()) return;
        const backdrop = document.querySelector(".route-container:last-child");
        if (downOnBackdrop && backdrop && e.target === backdrop) {
            e.preventDefault();
            e.stopPropagation();
            closeRouteModal();
        }
        downOnBackdrop = false;
    }

    function onKeyDown(e) {
        if (!active || e.key !== "Escape") return;
        if (!document.documentElement.classList.contains("imberio-route-modal-active")) return;
        if (hasOpenStremioInnerModal()) return;
        const el = document.activeElement;
        if (el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.isContentEditable)) return;
        e.preventDefault();
        e.stopPropagation();
        closeRouteModal();
    }

    window.__imberioPopupPanelsEnabled = true;
    window.__imberioPopupPanelsCleanup = function () {
        active = false;
        window.__imberioPopupPanelsEnabled = false;
        window.removeEventListener("hashchange", syncState);
        window.removeEventListener("mousedown", onMouseDown, true);
        window.removeEventListener("click", onClick, true);
        window.removeEventListener("keydown", onKeyDown);
        document.getElementById(STYLE_ID)?.remove();
        document.documentElement.classList.remove("imberio-route-modal-active");
        delete document.documentElement.dataset.imberioRouteModal;
        document.documentElement.style.removeProperty("--imberio-rm-backdrop-img");
        document.querySelectorAll(`#${HEADER_HOST_ID}`).forEach((el) => el.remove());
    };

    if (!getModalRouteType(location.hash) && location.hash) {
        lastNonModalHash = location.hash;
    }
    syncState();

    window.addEventListener("hashchange", syncState);
    window.addEventListener("mousedown", onMouseDown, true);
    window.addEventListener("click", onClick, true);
    window.addEventListener("keydown", onKeyDown);
    window.dispatchEvent(new Event("imberio:popup-panels-changed"));
})();

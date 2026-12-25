/**
 * @name Windows Native Title Bar
 * @description Replaces the colored title bar strips with authentic Windows 11 window controls that automatically match your Windows Dark/Light theme and Accent Color in real time.
 * @version 1.0.0
 * @author iiMBdr
 * @default false
 * @changelog Initial release: native Windows 11 Minimize, Maximize/Restore, and Close controls that adapt live to your Windows Dark/Light theme, Windows Accent Color, and window focus state.
 * @updateUrl https://raw.githubusercontent.com/iiMBdr/stremio-enhanced/main/hub/plugins/WindowsTitleBar.plugin.js
 */

(function () {
    "use strict";

    // Clean up any previous instance if reloaded in the same session
    if (typeof window.__imberioWinTitleBarCleanup === "function") {
        try { window.__imberioWinTitleBarCleanup(); } catch {}
    }

    const STYLE_ID = "imberio-win-native-titlebar-css";
    const ATTR_ACTIVE = "data-imberio-win-tb";
    const ATTR_MODE = "data-imberio-win-tb-mode";
    const ATTR_FOCUS = "data-imberio-win-tb-focus";

    const WIN11_MIN_SVG = `<svg data-imberio-win-svg="min" viewBox="0 0 10 10" width="10" height="10" aria-hidden="true"><line x1="0" y1="5" x2="10" y2="5" stroke="currentColor" stroke-width="1" shape-rendering="crispEdges"/></svg>`;
    const WIN11_MAX_SVG = `<svg data-imberio-win-svg="max" viewBox="0 0 10 10" width="10" height="10" aria-hidden="true"><rect x="0.5" y="0.5" width="9" height="9" rx="1" fill="none" stroke="currentColor" stroke-width="1"/></svg>`;
    const WIN11_RESTORE_SVG = `<svg data-imberio-win-svg="restore" viewBox="0 0 10 10" width="10" height="10" aria-hidden="true"><path d="M2.5 2.5V1.5C2.5 0.95 2.95 0.5 3.5 0.5H8.5C9.05 0.5 9.5 0.95 9.5 1.5V6.5C9.5 7.05 9.05 7.5 8.5 7.5H7.5" fill="none" stroke="currentColor" stroke-width="1"/><rect x="0.5" y="2.5" width="7" height="7" rx="1" fill="none" stroke="currentColor" stroke-width="1"/></svg>`;
    const WIN11_CLOSE_SVG = `<svg data-imberio-win-svg="close" viewBox="0 0 10 10" width="10" height="10" aria-hidden="true"><path d="M1 1L9 9M9 1L1 9" stroke="currentColor" stroke-width="1.05" stroke-linecap="round"/></svg>`;

    let active = true;
    let bodyObserver = null;
    let maxBtnObserver = null;
    let observedMaxBtn = null;
    let lightMedia = null;

    function injectStyles() {
        let style = document.getElementById(STYLE_ID);
        if (!style) {
            style = document.createElement("style");
            style.id = STYLE_ID;
            (document.head || document.documentElement).appendChild(style);
        }

        style.textContent = `
            /* ================================================================
               Windows Native Title Bar (adapts live to Windows Dark/Light & AccentColor)
               ================================================================ */
            html[${ATTR_ACTIVE}="1"] {
                --imberio-wtb-fg: rgba(255, 255, 255, 0.90);
                --imberio-wtb-fg-inactive: rgba(255, 255, 255, 0.44);
                --imberio-wtb-bg: transparent;
                --imberio-wtb-border: transparent;
                --imberio-wtb-btn-hover: rgba(255, 255, 255, 0.09);
                --imberio-wtb-btn-active: rgba(255, 255, 255, 0.055);
                --imberio-wtb-accent-line: transparent;
            }

            @supports (background: color-mix(in srgb, AccentColor 18%, transparent)) {
                html[${ATTR_ACTIVE}="1"] {
                    --imberio-wtb-btn-hover: color-mix(in srgb, AccentColor 22%, rgba(255, 255, 255, 0.08));
                    --imberio-wtb-btn-active: color-mix(in srgb, AccentColor 32%, rgba(255, 255, 255, 0.05));
                    --imberio-wtb-accent-line: color-mix(in srgb, AccentColor 55%, transparent);
                }
            }

            /* Windows Light Mode */
            html[${ATTR_ACTIVE}="1"][${ATTR_MODE}="light"] {
                --imberio-wtb-fg: rgba(0, 0, 0, 0.88);
                --imberio-wtb-fg-inactive: rgba(0, 0, 0, 0.42);
                --imberio-wtb-bg: rgba(243, 243, 243, 0.92);
                --imberio-wtb-border: rgba(0, 0, 0, 0.08);
                --imberio-wtb-btn-hover: rgba(0, 0, 0, 0.06);
                --imberio-wtb-btn-active: rgba(0, 0, 0, 0.04);
            }

            @supports (background: color-mix(in srgb, AccentColor 10%, white)) {
                html[${ATTR_ACTIVE}="1"][${ATTR_MODE}="light"] {
                    --imberio-wtb-bg: color-mix(in srgb, AccentColor 7%, rgba(243, 243, 243, 0.92));
                    --imberio-wtb-btn-hover: color-mix(in srgb, AccentColor 16%, rgba(0, 0, 0, 0.055));
                    --imberio-wtb-btn-active: color-mix(in srgb, AccentColor 24%, rgba(0, 0, 0, 0.04));
                }
            }

            /* Title bar container */
            html[${ATTR_ACTIVE}="1"] #enhanced-win-titlebar {
                background: var(--imberio-wtb-bg) !important;
                border-bottom: 1px solid var(--imberio-wtb-border) !important;
                transition: background-color 0.18s ease, border-color 0.18s ease !important;
            }

            html[${ATTR_ACTIVE}="1"][${ATTR_MODE}="light"] #enhanced-win-titlebar {
                backdrop-filter: blur(20px) saturate(1.4) !important;
                -webkit-backdrop-filter: blur(20px) saturate(1.4) !important;
            }

            /* Subtle Windows Accent top hairline when window is focused */
            html[${ATTR_ACTIVE}="1"] #enhanced-win-titlebar::before {
                content: "";
                position: absolute;
                top: 0;
                left: 0;
                right: 0;
                height: 1px;
                background: var(--imberio-wtb-accent-line);
                opacity: 0.75;
                pointer-events: none;
                transition: opacity 0.18s ease;
                z-index: 4;
            }

            html[${ATTR_ACTIVE}="1"][${ATTR_FOCUS}="0"] #enhanced-win-titlebar::before {
                opacity: 0;
            }

            /* Title label */
            html[${ATTR_ACTIVE}="1"] #enhanced-win-titlebar-label {
                color: var(--imberio-wtb-fg) !important;
                font-family: "Segoe UI Variable", "Segoe UI", system-ui, -apple-system, sans-serif !important;
                font-size: 12px !important;
                font-weight: 400 !important;
                transition: color 0.15s ease !important;
            }

            html[${ATTR_ACTIVE}="1"][${ATTR_FOCUS}="0"] #enhanced-win-titlebar-label {
                color: var(--imberio-wtb-fg-inactive) !important;
            }

            /* Hide the default 3 colored strips & rounded hover pill */
            html[${ATTR_ACTIVE}="1"] #enhanced-win-controls .enhanced-wc-bar,
            html[${ATTR_ACTIVE}="1"] #enhanced-win-controls .enhanced-wc-body {
                display: none !important;
                opacity: 0 !important;
                visibility: hidden !important;
            }

            /* Native Windows 11 46x32 caption buttons */
            html[${ATTR_ACTIVE}="1"] #enhanced-win-controls {
                height: 32px !important;
                gap: 0 !important;
            }

            html[${ATTR_ACTIVE}="1"] #enhanced-win-controls .enhanced-wc-btn {
                width: 46px !important;
                height: 32px !important;
                border-radius: 0 !important;
                background: transparent !important;
                transition: background-color 0.1s ease, color 0.1s ease !important;
            }

            html[${ATTR_ACTIVE}="1"] #enhanced-win-controls .enhanced-wc-btn:hover {
                background: var(--imberio-wtb-btn-hover) !important;
            }

            html[${ATTR_ACTIVE}="1"] #enhanced-win-controls .enhanced-wc-btn:active {
                background: var(--imberio-wtb-btn-active) !important;
            }

            /* Native Windows 11 Close button red hover/active */
            html[${ATTR_ACTIVE}="1"] #enhanced-win-controls .enhanced-wc-close:hover {
                background: #c42b1c !important;
            }

            html[${ATTR_ACTIVE}="1"] #enhanced-win-controls .enhanced-wc-close:active {
                background: #b32618 !important;
            }

            /* Crisp 10x10 Windows 11 Fluent icons — always visible */
            html[${ATTR_ACTIVE}="1"] #enhanced-win-controls .enhanced-wc-icon {
                margin-top: 0 !important;
                width: 10px !important;
                height: 10px !important;
                color: var(--imberio-wtb-fg) !important;
                opacity: 1 !important;
                transform: none !important;
                transition: color 0.1s ease, opacity 0.15s ease !important;
            }

            html[${ATTR_ACTIVE}="1"][${ATTR_FOCUS}="0"] #enhanced-win-controls .enhanced-wc-icon {
                color: var(--imberio-wtb-fg-inactive) !important;
            }

            html[${ATTR_ACTIVE}="1"] #enhanced-win-controls .enhanced-wc-btn:hover .enhanced-wc-icon {
                color: var(--imberio-wtb-fg) !important;
                opacity: 1 !important;
                transform: none !important;
            }

            html[${ATTR_ACTIVE}="1"] #enhanced-win-controls .enhanced-wc-close:hover .enhanced-wc-icon,
            html[${ATTR_ACTIVE}="1"] #enhanced-win-controls .enhanced-wc-close:active .enhanced-wc-icon {
                color: #ffffff !important;
            }

            html[${ATTR_ACTIVE}="1"] #enhanced-win-controls .enhanced-wc-icon svg {
                width: 10px !important;
                height: 10px !important;
                display: block !important;
            }
        `;
    }

    function applyThemeMode() {
        if (!active) return;
        const isLight = Boolean(lightMedia && lightMedia.matches);
        document.documentElement.setAttribute(ATTR_MODE, isLight ? "light" : "dark");
    }

    function applyFocusState(focused) {
        if (!active) return;
        document.documentElement.setAttribute(ATTR_FOCUS, focused ? "1" : "0");
    }

    function isButtonMaximized(maxBtn) {
        if (!maxBtn) return false;
        const label = ((maxBtn.getAttribute("aria-label") || maxBtn.title || "") + "").toLowerCase();
        return label.includes("restore");
    }

    function stampIcon(btnId, expectedTag, svgMarkup) {
        const btn = document.getElementById(btnId);
        if (!btn) return null;
        const icon = btn.querySelector(".enhanced-wc-icon");
        if (!icon) return btn;
        const existing = icon.querySelector("svg");
        if (existing && existing.getAttribute("data-imberio-win-svg") === expectedTag) {
            return btn;
        }
        icon.innerHTML = svgMarkup;
        return btn;
    }

    function syncMaxButtonIcon(forceMaxState) {
        const maxBtn = document.getElementById("enhanced-wc-max");
        if (!maxBtn) return null;
        const isMax = typeof forceMaxState === "boolean" ? forceMaxState : isButtonMaximized(maxBtn);
        stampIcon("enhanced-wc-max", isMax ? "restore" : "max", isMax ? WIN11_RESTORE_SVG : WIN11_MAX_SVG);
        return maxBtn;
    }

    function attachMaxObserver(maxBtn) {
        if (!maxBtn || observedMaxBtn === maxBtn) return;
        if (maxBtnObserver) {
            try { maxBtnObserver.disconnect(); } catch {}
        }
        observedMaxBtn = maxBtn;
        maxBtnObserver = new MutationObserver(() => {
            if (!active) return;
            syncMaxButtonIcon();
        });
        maxBtnObserver.observe(maxBtn, {
            attributes: true,
            attributeFilter: ["title", "aria-label"],
            childList: true,
            subtree: true,
        });
    }

    function syncAllIcons() {
        if (!active) return;
        stampIcon("enhanced-wc-min", "min", WIN11_MIN_SVG);
        const maxBtn = syncMaxButtonIcon();
        stampIcon("enhanced-wc-close", "close", WIN11_CLOSE_SVG);
        if (maxBtn) {
            attachMaxObserver(maxBtn);
        }
    }

    function onFocus() { applyFocusState(true); }
    function onBlur() { applyFocusState(false); }
    function onMediaChange() { applyThemeMode(); }

    function init() {
        document.documentElement.setAttribute(ATTR_ACTIVE, "1");
        injectStyles();

        if (typeof window.matchMedia === "function") {
            lightMedia = window.matchMedia("(prefers-color-scheme: light)");
            applyThemeMode();
            if (typeof lightMedia.addEventListener === "function") {
                lightMedia.addEventListener("change", onMediaChange);
            } else if (typeof lightMedia.addListener === "function") {
                lightMedia.addListener(onMediaChange);
            }
        } else {
            document.documentElement.setAttribute(ATTR_MODE, "dark");
        }

        applyFocusState(document.hasFocus());
        window.addEventListener("focus", onFocus);
        window.addEventListener("blur", onBlur);

        syncAllIcons();

        // Query initial maximized state via StremioEnhancedAPI if available
        try {
            const wc = window.StremioEnhancedAPI && window.StremioEnhancedAPI.windowControls;
            if (wc && typeof wc.isMaximized === "function") {
                wc.isMaximized().then((isMax) => {
                    if (active) syncMaxButtonIcon(Boolean(isMax));
                }).catch(() => {});
            }
        } catch {}

        // Watch for #enhanced-win-titlebar if mounted after plugin load
        bodyObserver = new MutationObserver(() => {
            if (!active) return;
            if (document.getElementById("enhanced-win-controls")) {
                syncAllIcons();
            }
        });
        if (document.body) {
            bodyObserver.observe(document.body, { childList: true });
        } else {
            document.addEventListener("DOMContentLoaded", () => {
                if (!active) return;
                syncAllIcons();
                if (document.body && bodyObserver) {
                    bodyObserver.observe(document.body, { childList: true });
                }
            }, { once: true });
        }
    }

    function cleanup() {
        active = false;
        document.documentElement.removeAttribute(ATTR_ACTIVE);
        document.documentElement.removeAttribute(ATTR_MODE);
        document.documentElement.removeAttribute(ATTR_FOCUS);
        const st = document.getElementById(STYLE_ID);
        if (st) st.remove();
        window.removeEventListener("focus", onFocus);
        window.removeEventListener("blur", onBlur);
        if (lightMedia) {
            if (typeof lightMedia.removeEventListener === "function") {
                lightMedia.removeEventListener("change", onMediaChange);
            } else if (typeof lightMedia.removeListener === "function") {
                lightMedia.removeListener(onMediaChange);
            }
        }
        if (bodyObserver) {
            try { bodyObserver.disconnect(); } catch {}
            bodyObserver = null;
        }
        if (maxBtnObserver) {
            try { maxBtnObserver.disconnect(); } catch {}
            maxBtnObserver = null;
        }
        observedMaxBtn = null;
    }

    window.__imberioWinTitleBarCleanup = cleanup;

    if (document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", init, { once: true });
    } else {
        init();
    }
})();

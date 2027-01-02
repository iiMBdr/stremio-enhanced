/**
 * @name Popup Panels
 * @description Opens Settings, Addons, and Plugins as a sleek Cinema Floating Sheet with centered layouts, smooth depth-zoom animations, persistent zero-refresh tab switching, and a live real-time blurred background.
 * @version 2.7.2
 * @author iiMBdr
 * @default false
 * @updateUrl https://raw.githubusercontent.com/iiMBdr/iMBerio/main/hub/plugins/PopupPanels.plugin.js
 */

(function () {
    "use strict";

    // Clean up any previous instance if re-enabled in the same session
    if (typeof window.__imberioPopupPanelsCleanup === "function") {
        try { window.__imberioPopupPanelsCleanup(); } catch {}
    }

    const STYLE_ID = "imberio-route-modal-css";
    const SYNC_SHADOW_STYLE_ID = "imberio-rm-sync-hide-css";
    const SHELL_HOST_ID = "imberio-rm-shell-host";
    const HEADER_HOST_ID = "imberio-rm-header-host";
    const FROZEN_BG_ID = "imberio-rm-frozen-bg";
    const BG_ATTR = "data-imberio-rm-bg";
    const MODAL_ATTR = "data-imberio-rm-modal";

    let active = true;
    let lastNonModalHash = "#/";
    let lastNonModalHistoryIdx = null;
    let lastSettingsSubHash = "#/settings";
    let modalHashStack = [];
    let lastModalHistoryLen = window.history.length;
    let lastModalHistoryIdx = null;
    let sawPopInSession = false;
    let lastForwardIntentAt = 0;
    let lastProcessedHash = null;
    let lastProcessedAt = 0;
    let dispatchingNudge = false;
    let currentRouteType = null; // "settings" | "addons" | "plugins" | null
    let wasModalOpen = false;
    let downOnBackdrop = false;
    let closingModal = false;
    let finishingClose = false;
    let closeTimer = null;
    let finishFallbackTimer = null;
    let popFallbackTimer = null;
    let enterTimer = null;
    let pendingOpenCleanupTimer = null;
    let pluginsRetryTimer = null;
    let scrollRestoreTimer = null;
    let scrollRestoreGen = 0;
    let routesObserver = null;
    let savedScrollPositions = [];
    let frozenBgActive = false;
    let frozenBgFadeTimer = null;
    let frozenBgScrolls = [];

    // Persisted across tab switches & reopen so Plugins/iMBerio never re-fetches or hits 3s build cooldown
    let stashedEnhanced = null; // { pageContainer, navGroup, navFooter }
    const savedTabScrolls = { settings: 0, addons: 0, plugins: 0 };
    let pendingScrollRestoreTab = null;

    function getCurrentHistoryIdx() {
        try {
            const idx = window.history && window.history.state ? window.history.state.idx : null;
            return typeof idx === "number" && Number.isFinite(idx) ? idx : null;
        } catch {
            return null;
        }
    }

    function getDeepActiveElement(root = document) {
        let el = root && root.activeElement ? root.activeElement : null;
        while (el && el.shadowRoot && el.shadowRoot.activeElement) {
            el = el.shadowRoot.activeElement;
        }
        return el;
    }

    function isVisibleElement(el) {
        if (!el || !el.isConnected) return false;
        const rect = el.getBoundingClientRect();
        if (rect.width <= 0 || rect.height <= 0) return false;
        let cur = el;
        while (cur && cur !== document.documentElement) {
            const cs = window.getComputedStyle(cur);
            if (cs.display === "none" || cs.visibility === "hidden" || parseFloat(cs.opacity) === 0) return false;
            cur = cur.parentElement;
        }
        return true;
    }

    function getModalRouteType(hash) {
        const clean = (hash || "").split("?")[0].toLowerCase();
        if (clean === "#/settings/enhanced/plugins" || clean.startsWith("#/settings/enhanced/plugins/")) return "plugins";
        if (clean === "#/addons" || clean.startsWith("#/addons/")) return "addons";
        if (clean === "#/settings" || clean.startsWith("#/settings/")) return "settings";
        return null;
    }

    function isInsideInactiveRoute(el) {
        const route = el && typeof el.closest === "function" ? el.closest(".route-container") : null;
        if (!route) return false;
        if (route.getAttribute(BG_ATTR) === "1") return true;
        const activeModal = findActiveModalRoot();
        return Boolean(activeModal && route !== activeModal);
    }

    function hasOpenStremioInnerModal() {
        const modalContainers = document.querySelectorAll('.modals-container, [class*="modals-container"]');
        for (let i = 0; i < modalContainers.length; i++) {
            const mc = modalContainers[i];
            if (isInsideInactiveRoute(mc)) continue;
            const children = mc.children;
            for (let j = 0; j < children.length; j++) {
                const ch = children[j];
                if (ch.hasAttribute("data-focus-guard")) continue;
                if (isVisibleElement(ch)) return true;
            }
        }
        const dialogs = document.querySelectorAll(
            '[class*="modal-dialog-container"], [class*="modal-dialog-content"], [class*="bottom-sheet-"][class*="open-"], [class*="shortcuts-modal-"], [class*="gamepad-modal-"], [class*="welcome-modal-"], [role="dialog"][aria-modal="true"], .enhanced-modal-dialog'
        );
        for (let i = 0; i < dialogs.length; i++) {
            const el = dialogs[i];
            if (el.hasAttribute("data-focus-guard") || isInsideInactiveRoute(el)) continue;
            if (isVisibleElement(el)) return true;
        }
        return false;
    }

    function syncStremioSyncVisibility(hidePanels) {
        const host = document.getElementById("stremiosync-root");
        if (!host) return;
        const sr = host.shadowRoot;
        if (sr && !sr.getElementById(SYNC_SHADOW_STYLE_ID)) {
            const st = document.createElement("style");
            st.id = SYNC_SHADOW_STYLE_ID;
            st.textContent = `
                :host([data-imberio-rm-modal="1"]) #panel:not(.inplayer),
                :host([data-imberio-rm-modal="1"]) #pill {
                    display: none !important;
                }
            `;
            sr.appendChild(st);
        }
        if (hidePanels) {
            host.setAttribute(MODAL_ATTR, "1");
        } else {
            host.removeAttribute(MODAL_ATTR);
        }
    }

    function clearPluginsRetry() {
        if (pluginsRetryTimer) {
            clearInterval(pluginsRetryTimer);
            pluginsRetryTimer = null;
        }
    }

    function clearTimers() {
        if (closeTimer) { clearTimeout(closeTimer); closeTimer = null; }
        if (finishFallbackTimer) { clearTimeout(finishFallbackTimer); finishFallbackTimer = null; }
        if (popFallbackTimer) { clearTimeout(popFallbackTimer); popFallbackTimer = null; }
        if (enterTimer) { clearTimeout(enterTimer); enterTimer = null; }
        if (pendingOpenCleanupTimer) { clearTimeout(pendingOpenCleanupTimer); pendingOpenCleanupTimer = null; }
        if (scrollRestoreTimer) { clearTimeout(scrollRestoreTimer); scrollRestoreTimer = null; }
        clearPluginsRetry();
    }

    function disconnectRoutesObserver() {
        if (routesObserver) {
            try { routesObserver.disconnect(); } catch {}
            routesObserver = null;
        }
    }

    // ========================================================================
    // STASH & RESTORE LIVE #enhanced / PLUGINS UI + TAB SCROLL POSITIONS
    // ========================================================================
    function findActiveModalRoot() {
        return (
            document.querySelector(`.route-container[${MODAL_ATTR}="1"]`) ||
            document.querySelector(`.route-container:last-child:not([${BG_ATTR}="1"])`)
        );
    }

    function findTabScroller(routeType) {
        const root = findActiveModalRoot();
        if (!root) return null;
        if (routeType === "plugins") {
            const emb = root.querySelector("#imberio-plugins-embedded-host");
            const body = emb?.shadowRoot?.getElementById("pm-body");
            if (body) return body;
            return root.querySelector('[class*="pane-"]') || root.querySelector('[class*="sections-container"]');
        }
        if (routeType === "settings") {
            return root.querySelector('[class*="pane-"]') || root.querySelector('[class*="sections-container"]');
        }
        if (routeType === "addons") {
            return root.querySelector('[class*="addons-content"]') || root.querySelector('[class*="nav-content-container"]');
        }
        return null;
    }

    function saveTabScroll(routeType) {
        if (!routeType) return;
        const scroller = findTabScroller(routeType);
        if (scroller && typeof scroller.scrollTop === "number") {
            savedTabScrolls[routeType] = scroller.scrollTop;
        }
    }

    function restoreTabScroll(routeType) {
        if (!routeType || pendingScrollRestoreTab !== routeType) return;
        const top = savedTabScrolls[routeType];
        if (!top) {
            pendingScrollRestoreTab = null;
            return;
        }
        const scroller = findTabScroller(routeType);
        if (scroller && scroller.scrollHeight > scroller.clientHeight) {
            if (scroller.scrollTop !== top) scroller.scrollTop = top;
            pendingScrollRestoreTab = null;
        }
    }

    function stashEnhancedDom() {
        const root = findActiveModalRoot() || document;
        const pageContainer = root.querySelector(".enhanced-page-container");
        const enhanced = pageContainer?.querySelector("#enhanced");
        const embeddedHost = pageContainer?.querySelector("#imberio-plugins-embedded-host");
        if (!pageContainer || !enhanced || !embeddedHost) return false;

        const nav = root.querySelector('[class*="settings-content-"] > nav');
        const navGroup = nav?.querySelector('[data-enhanced-nav=""]') || null;
        const navFooter = nav?.querySelector('[data-enhanced-nav="footer"]') || null;

        try {
            pageContainer.remove();
            if (navGroup) navGroup.remove();
            if (navFooter) navFooter.remove();
            stashedEnhanced = { pageContainer, navGroup, navFooter };
            return true;
        } catch {
            return false;
        }
    }

    function dedupeEnhancedCategories(enhancedEl) {
        if (!enhancedEl) return;
        const byCat = new Map();
        const cats = Array.from(enhancedEl.querySelectorAll(":scope > .enhanced-category[data-category]"));
        for (const catEl of cats) {
            const key = (catEl.getAttribute("data-category") || "").toLowerCase();
            if (!key) continue;
            if (!byCat.has(key)) {
                byCat.set(key, catEl);
                continue;
            }
            const keeper = byCat.get(key);
            const hasLiveHost = (el) =>
                Boolean(
                    el.querySelector(
                        "#imberio-plugins-embedded-host, #imberio-uic-host, #imberio-ui-customizer-host, #imberio-ssc-settings-host"
                    )
                );
            if (!hasLiveHost(keeper) && hasLiveHost(catEl)) {
                // Swap so we keep the hydrated category with live hosts
                keeper.replaceWith(catEl);
                byCat.set(key, catEl);
            } else {
                // Preserve any unique live plugin host before removing duplicate category
                catEl.querySelectorAll('[id^="imberio-"]').forEach((hostNode) => {
                    if (hostNode.id && !keeper.querySelector(`#${CSS.escape(hostNode.id)}`)) {
                        keeper.appendChild(hostNode);
                    }
                });
                catEl.remove();
            }
        }
    }

    function restoreEnhancedDom() {
        const root = findActiveModalRoot();
        if (!root) return false;
        const content = root.querySelector('[class*="settings-content-"]');
        if (!content) return false;

        const pane = content.querySelector('[class*="pane-"]');
        const nav = content.querySelector(":scope > nav");

        if (pane) {
            // Remove any duplicate .enhanced-page-container nodes if preload raced
            const pageContainers = Array.from(pane.querySelectorAll(":scope > .enhanced-page-container"));
            if (pageContainers.length > 1) {
                const keeper =
                    pageContainers.find((pc) => pc.querySelector("#imberio-plugins-embedded-host")) ||
                    pageContainers[0];
                for (const pc of pageContainers) {
                    if (pc !== keeper) pc.remove();
                }
            }
        }

        const existingEnhanced = pane?.querySelector("#enhanced") || null;

        if (stashedEnhanced) {
            if (pane && stashedEnhanced.pageContainer) {
                if (existingEnhanced) {
                    // Preload already started inserting a live #enhanced — reuse it cleanly instead of colliding!
                    if (stashedEnhanced.pageContainer !== existingEnhanced.closest(".enhanced-page-container")) {
                        const stashedPluginsHost = stashedEnhanced.pageContainer.querySelector("#imberio-plugins-embedded-host");
                        const livePluginsCat = existingEnhanced.querySelector('.enhanced-category[data-category="plugins"]');
                        if (stashedPluginsHost && livePluginsCat && !livePluginsCat.querySelector("#imberio-plugins-embedded-host")) {
                            livePluginsCat.innerHTML = "";
                            livePluginsCat.appendChild(stashedPluginsHost);
                        }
                    }
                    stashedEnhanced = null;
                } else {
                    pane.appendChild(stashedEnhanced.pageContainer);
                }
            }
            if (nav && !nav.querySelector("[data-enhanced-nav]") && stashedEnhanced?.navGroup) {
                const groups = Array.from(nav.querySelectorAll(':scope > div[class*="group-"]'));
                const insertBefore = groups.length ? groups[groups.length - 1] : null;
                if (insertBefore && insertBefore.parentElement === nav) {
                    nav.insertBefore(stashedEnhanced.navGroup, insertBefore);
                } else {
                    nav.appendChild(stashedEnhanced.navGroup);
                }
                if (stashedEnhanced.navFooter) {
                    nav.appendChild(stashedEnhanced.navFooter);
                }
            }
        }

        if (nav) {
            const navGroups = Array.from(nav.querySelectorAll(':scope > [data-enhanced-nav=""]'));
            for (let i = 1; i < navGroups.length; i++) navGroups[i].remove();
            const navFooters = Array.from(nav.querySelectorAll(':scope > [data-enhanced-nav="footer"]'));
            for (let i = 1; i < navFooters.length; i++) navFooters[i].remove();
        }

        const enhancedPage = root.querySelector("#enhanced") || document.getElementById("enhanced");
        if (enhancedPage) {
            dedupeEnhancedCategories(enhancedPage);
        }

        const match = (location.hash || "").match(/^#\/settings\/enhanced(?:\/([a-z]+))?/i);
        const hasPluginsHost = Boolean(enhancedPage?.querySelector("#imberio-plugins-embedded-host"));

        if (match) {
            const cat = match[1] === "marketplace" ? "plugins" : (match[1] || "themes").toLowerCase();
            if (enhancedPage && (cat !== "plugins" || hasPluginsHost)) {
                content.classList.add("enhanced-open");
                enhancedPage.setAttribute("data-show", cat);
                document.documentElement.classList.remove("imberio-rm-plugins-pending");
                clearPluginsRetry();
                return true;
            }
            return false;
        }

        content.classList.remove("enhanced-open");
        if (enhancedPage) enhancedPage.setAttribute("data-show", "");
        document.documentElement.classList.remove("imberio-rm-plugins-pending");
        clearPluginsRetry();
        return true;
    }

    function ensurePluginsMounted() {
        if (getModalRouteType(location.hash) !== "plugins") {
            document.documentElement.classList.remove("imberio-rm-plugins-pending");
            clearPluginsRetry();
            return;
        }
        if (restoreEnhancedDom()) {
            return;
        }
        // Cold-start guard: while checkSettings() is building (or waiting on its 3s cooldown),
        // hide the wrong Interface pane so it never flashes under the Plugins tab, and auto-retry gently!
        document.documentElement.classList.add("imberio-rm-plugins-pending");
        if (pluginsRetryTimer) return;
        let attempts = 0;
        pluginsRetryTimer = setInterval(() => {
            attempts++;
            if (!active || getModalRouteType(location.hash) !== "plugins") {
                document.documentElement.classList.remove("imberio-rm-plugins-pending");
                clearPluginsRetry();
                return;
            }
            if (restoreEnhancedDom()) {
                return;
            }
            // Only gently nudge preload checkSettings() when #enhanced is genuinely absent
            const root = findActiveModalRoot();
            const hasEnhanced = Boolean((root && root.querySelector("#enhanced")) || document.getElementById("enhanced"));
            if (!hasEnhanced && attempts <= 5) {
                dispatchingNudge = true;
                try { window.dispatchEvent(new Event("hashchange")); } catch {}
                finally { dispatchingNudge = false; }
            }
            if (attempts >= 6) {
                document.documentElement.classList.remove("imberio-rm-plugins-pending");
                clearPluginsRetry();
            }
        }, 480);
    }

    // ========================================================================
    // UNDERLYING LIVE BACKGROUND SNAPSHOT, FROZEN EPHEMERAL CLONE & SCROLL LOCK
    // ========================================================================
    function clearFrozenBg() {
        if (frozenBgFadeTimer) { clearTimeout(frozenBgFadeTimer); frozenBgFadeTimer = null; }
        frozenBgActive = false;
        frozenBgScrolls = [];
        document.documentElement.classList.remove("imberio-rm-frozen-bg", "imberio-rm-frozen-fading");
        document.getElementById(FROZEN_BG_ID)?.remove();
    }

    function restoreFrozenBgScroll() {
        if (!frozenBgScrolls.length) return;
        const wrap = document.getElementById(FROZEN_BG_ID);
        const clone = wrap?.firstElementChild;
        if (!clone) return;
        const cloneNodes = [clone, ...clone.querySelectorAll("div, main, section, ul")];
        for (let i = 0; i < frozenBgScrolls.length; i++) {
            const [idx, top] = frozenBgScrolls[i];
            if (cloneNodes[idx] && cloneNodes[idx].scrollTop !== top) {
                cloneNodes[idx].scrollTop = top;
            }
        }
    }

    function captureFrozenRouteClone(target) {
        clearFrozenBg();
        if (!target || !target.isConnected) return;
        try {
            const origScrolls = [];
            const origNodes = [target, ...target.querySelectorAll("div, main, section, ul")];
            for (let i = 0; i < origNodes.length; i++) {
                if (origNodes[i].scrollTop > 0) origScrolls.push([i, origNodes[i].scrollTop]);
            }

            const clone = target.cloneNode(true);
            // CRITICAL: Strip .route-container so this inert clone NEVER hijacks
            // document.querySelectorAll('.route-container') in PopupPanels, AddonToggle, or other plugins!
            clone.classList.remove("route-container");
            clone.classList.add("imberio-rm-frozen-route");
            clone.removeAttribute(BG_ATTR);
            clone.removeAttribute(MODAL_ATTR);
            clone.querySelectorAll("video, audio, iframe, script").forEach((n) => n.remove());
            // Strip IDs on cloned subtree to avoid duplicate DOM IDs conflicting with live app/plugins
            clone.querySelectorAll("[id]").forEach((n) => n.removeAttribute("id"));

            const wrap = document.createElement("div");
            wrap.id = FROZEN_BG_ID;
            wrap.setAttribute("aria-hidden", "true");
            wrap.appendChild(clone);
            document.body.appendChild(wrap);
            frozenBgScrolls = origScrolls;
        } catch {}
    }

    function snapshotUnderlyingRoute() {
        const routes = Array.from(document.querySelectorAll(".route-container"));
        const target = routes.length ? routes[routes.length - 1] : null;
        document.querySelectorAll(`.route-container[${BG_ATTR}="1"]`).forEach((el) => {
            if (el !== target) el.removeAttribute(BG_ATTR);
        });
        savedScrollPositions = [];
        if (!target) return false;

        target.setAttribute(BG_ATTR, "1");
        const candidates = [target, ...target.querySelectorAll("div, main, section, ul")];
        for (let i = 0; i < candidates.length; i++) {
            const el = candidates[i];
            if (el.scrollTop > 0) {
                savedScrollPositions.push({ el, top: el.scrollTop });
            }
        }
        // Capture inert visual freeze-frame in case React unmounts an ephemeral route (e.g. Detail Page / Search)
        captureFrozenRouteClone(target);
        return true;
    }

    function restoreUnderlyingScroll() {
        for (let i = 0; i < savedScrollPositions.length; i++) {
            const item = savedScrollPositions[i];
            if (item.el && item.el.isConnected && item.el.scrollTop !== item.top) {
                item.el.scrollTop = item.top;
            }
        }
    }

    function markActiveModalRoute() {
        const routes = Array.from(document.querySelectorAll(".route-container"));
        const activeRoute = routes.length ? routes[routes.length - 1] : null;
        document.querySelectorAll(`.route-container[${MODAL_ATTR}="1"]`).forEach((el) => {
            if (el !== activeRoute) el.removeAttribute(MODAL_ATTR);
        });
        if (activeRoute && activeRoute.getAttribute(BG_ATTR) !== "1") {
            activeRoute.setAttribute(MODAL_ATTR, "1");
            return activeRoute;
        }
        return null;
    }

    function ensureUnderlyingBgMarked() {
        const routes = Array.from(document.querySelectorAll(".route-container"));
        const activeRoute = routes.length ? routes[routes.length - 1] : null;
        const frozenEl = document.getElementById(FROZEN_BG_ID);
        let bg = document.querySelector(`.route-container[${BG_ATTR}="1"]`);

        // 1. If the original snapshotted route stayed mounted in DOM (e.g. Home / Discover / Calendar / Detail),
        //    keep it live as long as React hasn't reused that exact node for Settings/Addons!
        if (bg && bg.isConnected) {
            const bgBecameModal = Boolean(
                bg === activeRoute &&
                bg.querySelector('[class*="settings-content-"], [class*="addons-content-"]')
            );
            if (!bgBecameModal) {
                frozenBgActive = false;
                document.documentElement.classList.remove("imberio-rm-frozen-bg");
                return true;
            }
            bg.removeAttribute(BG_ATTR);
        }

        // 2. If React UNMOUNTED the original ephemeral route (e.g. Detail Page / Search), show its frozen visual clone instead of falling back to Home!
        if (frozenEl && frozenEl.isConnected) {
            frozenBgActive = true;
            document.documentElement.classList.add("imberio-rm-frozen-bg");
            restoreFrozenBgScroll();
            requestAnimationFrame(restoreFrozenBgScroll);
            return true;
        }

        // 3. Fallback when opened via direct URL hash without a prior snapshot
        if (routes.length >= 2) {
            const prev = routes[routes.length - 2];
            if (prev && prev !== activeRoute) {
                prev.setAttribute(BG_ATTR, "1");
                frozenBgActive = false;
                document.documentElement.classList.remove("imberio-rm-frozen-bg");
                return true;
            }
        }
        frozenBgActive = false;
        document.documentElement.classList.remove("imberio-rm-frozen-bg");
        return false;
    }

    function closeOpenStremioPortals() {
        document.querySelectorAll('[class*="portal-layer-"]').forEach((portal) => {
            try {
                portal.dispatchEvent(new MouseEvent("mousedown", { bubbles: true }));
                portal.click();
            } catch {}
        });
    }

    // ========================================================================
    // PERSISTENT SHELL FRAME + PERSISTENT GLIDING SWITCHER PILL (ZERO RELOAD!)
    // ========================================================================
    function ensurePersistentShell() {
        if (!active || finishingClose) return;
        let shell = document.getElementById(SHELL_HOST_ID);
        if (!shell) {
            shell = document.createElement("div");
            shell.id = SHELL_HOST_ID;
            shell.innerHTML = `<div class="imberio-rm-shell-card" aria-hidden="true"></div>`;
            document.body.appendChild(shell);
        }
    }

    function removePersistentShell() {
        document.getElementById(SHELL_HOST_ID)?.remove();
        document.getElementById(HEADER_HOST_ID)?.remove();
    }

    function positionHeaderMorphPill(shadow, routeType, animate = true) {
        if (!shadow) return;
        const switcher = shadow.querySelector(".switcher");
        const pill = shadow.querySelector(".sw-morph");
        const activeBtn = shadow.querySelector(`.sw-btn[data-type="${routeType}"]`);
        if (!switcher || !pill || !activeBtn) return;

        const swRect = switcher.getBoundingClientRect();
        const btnRect = activeBtn.getBoundingClientRect();
        if (!swRect.width || !btnRect.width) return;

        const x = Math.round(btnRect.left - swRect.left);
        const w = Math.round(btnRect.width);
        const h = Math.round(btnRect.height);

        if (!animate) pill.style.transition = "none";
        pill.style.opacity = "1";
        pill.style.transform = `translate3d(${x}px, 0, 0)`;
        pill.style.width = `${w}px`;
        pill.style.height = `${h}px`;
        if (!animate) {
            void pill.offsetWidth;
            pill.style.transition = "";
        }
    }

    function switchModalTab(targetType) {
        if (!active || finishingClose) return;
        const curType = getModalRouteType(location.hash);
        if (targetType === curType) return;

        saveTabScroll(curType);
        // Detach & preserve #enhanced + live #imberio-plugins-embedded-host before leaving /settings for /addons!
        if ((curType === "settings" || curType === "plugins") && targetType === "addons") {
            stashEnhancedDom();
        }

        let targetHash = "#/settings";
        if (targetType === "addons") {
            targetHash = "#/addons";
        } else if (targetType === "plugins") {
            targetHash = "#/settings/enhanced/plugins";
        } else {
            let sub = lastSettingsSubHash && getModalRouteType(lastSettingsSubHash) === "settings"
                ? lastSettingsSubHash
                : "#/settings";
            if (/^#\/settings\/enhanced\/ui(?:[/?]|$)/i.test(sub)) {
                const uiSelector = "#imberio-uic-host, #imberio-ui-customizer-host, #imberio-ssc-settings-host, .enhanced-category[data-category=\"ui\"]";
                const uiAvailable = Boolean(
                    document.querySelector(uiSelector) ||
                    stashedEnhanced?.pageContainer?.querySelector(uiSelector)
                );
                if (!uiAvailable) {
                    sub = "#/settings";
                    lastSettingsSubHash = "#/settings";
                }
            }
            targetHash = sub;
        }

        // Optimistically glide the switcher pill on frame 0 for instantaneous visual response
        ensureModalHeader(targetType);
        if (location.hash !== targetHash) {
            lastForwardIntentAt = performance.now();
            location.hash = targetHash;
        }
    }

    function ensureModalHeader(routeType) {
        if (!active || finishingClose) return;
        let host = document.getElementById(HEADER_HOST_ID);
        const isNew = !host;

        if (!host) {
            host = document.createElement("div");
            host.id = HEADER_HOST_ID;
            document.body.appendChild(host);
        }

        const shadow = host.shadowRoot || host.attachShadow({ mode: "open" });

        if (isNew || !shadow.querySelector(".switcher")) {
            shadow.innerHTML = `
                <style>
                    :host {
                        all: initial;
                        display: block;
                        width: 100%;
                        height: 56px;
                        font-family: "Plus Jakarta Sans", "Segoe UI", -apple-system, BlinkMacSystemFont, Roboto, sans-serif;
                    }
                    *, *::before, *::after { box-sizing: border-box; }
                    .hd {
                        height: 56px;
                        padding: 0 20px;
                        display: flex;
                        align-items: center;
                        justify-content: center;
                        background: transparent;
                        pointer-events: none;
                    }
                    .switcher {
                        position: relative;
                        pointer-events: auto;
                        display: inline-flex;
                        align-items: center;
                        gap: 4px;
                        padding: 4px;
                        border-radius: 13px;
                        background: rgba(255, 255, 255, 0.055);
                        border: 1px solid rgba(255, 255, 255, 0.09);
                        backdrop-filter: blur(12px);
                        -webkit-backdrop-filter: blur(12px);
                    }
                    .sw-morph {
                        position: absolute;
                        top: 4px;
                        left: 0;
                        z-index: 0;
                        border-radius: 9px;
                        background: #7b5bf5;
                        box-shadow: 0 4px 14px rgba(123, 91, 245, 0.42);
                        pointer-events: none;
                        opacity: 0;
                        transition: transform 240ms cubic-bezier(0.22, 1, 0.36, 1), width 240ms cubic-bezier(0.22, 1, 0.36, 1);
                    }
                    .sw-btn {
                        position: relative;
                        z-index: 1;
                        border: 0;
                        border-radius: 9px;
                        padding: 6px 16px;
                        background: transparent;
                        color: rgba(255, 255, 255, 0.62);
                        font-size: 12.5px;
                        font-weight: 600;
                        font-family: inherit;
                        cursor: pointer;
                        transition: color 160ms ease, background 160ms ease;
                        outline: none;
                    }
                    .sw-btn:hover:not(.active) {
                        color: #ffffff;
                        background: rgba(255, 255, 255, 0.07);
                    }
                    .sw-btn.active {
                        color: #ffffff;
                    }
                </style>
                <div class="hd">
                    <div class="switcher">
                        <div class="sw-morph" aria-hidden="true"></div>
                        <button type="button" class="sw-btn" data-type="settings">Settings</button>
                        <button type="button" class="sw-btn" data-type="addons">Addons</button>
                        <button type="button" class="sw-btn" data-type="plugins">Plugins</button>
                    </div>
                </div>
            `;

            shadow.querySelectorAll(".sw-btn").forEach((btn) => {
                btn.addEventListener("click", (e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    const targetType = btn.getAttribute("data-type");
                    if (targetType) switchModalTab(targetType);
                });
            });
        }

        const prevType = host.dataset.routeType || "";
        host.dataset.routeType = routeType;
        shadow.querySelectorAll(".sw-btn").forEach((btn) => {
            btn.classList.toggle("active", btn.getAttribute("data-type") === routeType);
        });
        requestAnimationFrame(() => positionHeaderMorphPill(shadow, routeType, !isNew && prevType !== ""));
    }

    // ========================================================================
    // STYLES
    // ========================================================================
    function injectStyles() {
        if (document.getElementById(STYLE_ID)) return;
        const style = document.createElement("style");
        style.id = STYLE_ID;
        style.textContent = `
            /* Responsive sheet dimensions shared across shell, route-content & floating switcher pill */
            html.imberio-route-modal-active {
                --imberio-rm-sheet-w: min(1480px, 88vw, calc(84vh * 16 / 9));
                --imberio-rm-sheet-h: min(84vh, max(560px, calc(min(1480px, 88vw) * 9 / 16)));
            }

            /* Hide Addons & Settings from left vertical sidebar */
            [class*="vertical-nav-bar"] a[href="#/addons"],
            [class*="vertical-nav-bar"] a[href^="#/addons/"],
            [class*="vertical-nav-bar"] a[href="#/settings"],
            [class*="vertical-nav-bar"] a[href^="#/settings/"] {
                display: none !important;
            }

            /* Lift Stremio's #app and .routes-container out of z-index:0 stacking contexts while the popup
               is open so .route-container (z-index:40) paints cleanly ABOVE #imberio-rm-shell-host (z-index:38)
               and BELOW #imberio-rm-header-host (z-index:45) without inserting foreign nodes into React! */
            html.imberio-route-modal-active body #app,
            html.imberio-route-modal-active .routes-container,
            html.imberio-rm-finishing body #app,
            html.imberio-rm-finishing .routes-container {
                z-index: auto !important;
            }

            /* Keep snapshotted underlying route continuously display:block so Chromium NEVER
               hides it (which would reset scrollTop and restart .animation-fade-in rows!). */
            .routes-container .route-container[${BG_ATTR}="1"] {
                display: block !important;
                visibility: visible !important;
                opacity: 1 !important;
            }

            /* Suppress Stremio Web 5.1 View Transition crossfade while modal is active/closing. */
            html.imberio-route-modal-active::view-transition-group(*),
            html.imberio-route-modal-active::view-transition-old(*),
            html.imberio-route-modal-active::view-transition-new(*),
            html.imberio-rm-finishing::view-transition-group(*),
            html.imberio-rm-finishing::view-transition-old(*),
            html.imberio-rm-finishing::view-transition-new(*) {
                animation: none !important;
                animation-duration: 0s !important;
            }

            @keyframes imberioRmBackdropIn {
                from { opacity: 0; }
                to { opacity: 1; }
            }
            @keyframes imberioRmSheetIn {
                from { opacity: 0.15; clip-path: inset(14% 11% 14% 11% round 38px); }
                to { opacity: 1; clip-path: inset(0% 0% 0% 0% round 24px); }
            }
            @keyframes imberioRmSheetOut {
                from { opacity: 1; clip-path: inset(0% 0% 0% 0% round 24px); }
                to { opacity: 0; clip-path: inset(12% 10% 12% 10% round 36px); }
            }

            /* Keep Stremio's update/status toast stack neatly tucked in the bottom-right corner without blocking actions */
            html.imberio-route-modal-active:not(.imberio-rm-finishing) [class*="toasts-container-"] {
                top: auto !important;
                bottom: 18px !important;
                right: 18px !important;
                left: auto !important;
                max-width: min(360px, 86vw) !important;
                z-index: 46 !important;
            }

            /* ================================================================
               FROZEN EPHEMERAL ROUTE BACKDROP (Discover / Calendar / Detail / Search — ZERO Home Flip, ZERO Zoom-Out!)
               ================================================================ */
            #${FROZEN_BG_ID} {
                display: none !important;
                position: fixed !important;
                inset: 0 !important;
                z-index: 35 !important;
                pointer-events: none !important;
                overflow: hidden !important;
                background: var(--background-color-primary, #0c0b16) !important;
            }
            #${FROZEN_BG_ID} > .imberio-rm-frozen-route {
                position: absolute !important;
                inset: 0 !important;
                width: 100% !important;
                height: 100% !important;
                display: block !important;
                visibility: visible !important;
                opacity: 1 !important;
                pointer-events: none !important;
            }
            #${FROZEN_BG_ID} > .imberio-rm-frozen-route > .route-content {
                position: absolute !important;
                inset: 0 !important;
                width: 100% !important;
                height: 100% !important;
                overflow: hidden !important;
                pointer-events: none !important;
            }
            html.imberio-route-modal-active.imberio-rm-frozen-bg #${FROZEN_BG_ID} {
                display: block !important;
                opacity: 1 !important;
                transform: none !important;
                filter: none !important;
            }
            html.imberio-route-modal-active.imberio-rm-frozen-bg.imberio-route-modal-closing #${FROZEN_BG_ID} {
                transform: none !important;
                filter: none !important;
            }
            html.imberio-rm-finishing.imberio-rm-frozen-bg #${FROZEN_BG_ID},
            html.imberio-rm-frozen-fading #${FROZEN_BG_ID} {
                display: block !important;
                transform: none !important;
                filter: none !important;
                transition: opacity 110ms ease !important;
            }
            html.imberio-rm-frozen-fading #${FROZEN_BG_ID} {
                opacity: 0 !important;
            }

            /* ================================================================
               LIVE REAL-TIME UNDERLYING BACKGROUND (Static 1:1 Scale — Blur Handled by Backdrop Shell!)
               ================================================================ */
            html.imberio-route-modal-active.imberio-rm-live-bg .route-container[${BG_ATTR}="1"] {
                display: block !important;
                visibility: visible !important;
                opacity: 1 !important;
                pointer-events: none !important;
                z-index: 1 !important;
                overflow: hidden !important;
                transform: none !important;
                filter: none !important;
            }

            html.imberio-route-modal-active.imberio-rm-live-bg.imberio-route-modal-closing .route-container[${BG_ATTR}="1"] {
                transform: none !important;
                filter: none !important;
            }

            /* Seamless zero-frame handoff while React unmounts/swaps the closing modal route */
            html.imberio-rm-finishing .route-container[${BG_ATTR}="1"] {
                display: block !important;
                visibility: visible !important;
                opacity: 1 !important;
                pointer-events: auto !important;
                z-index: 1 !important;
                overflow: visible !important;
                transform: none !important;
                filter: none !important;
                will-change: auto !important;
                transition: none !important;
            }
            html.imberio-rm-finishing:not(.imberio-rm-frozen-bg) .route-container[${MODAL_ATTR}="1"],
            html.imberio-rm-finishing:not(.imberio-rm-frozen-bg) .route-container:last-child:not([${BG_ATTR}="1"]),
            html.imberio-rm-finishing #${SHELL_HOST_ID},
            html.imberio-rm-finishing #${HEADER_HOST_ID} {
                display: none !important;
                opacity: 0 !important;
                visibility: hidden !important;
                pointer-events: none !important;
                transition: none !important;
                animation: none !important;
            }
            /* When closing under frozen clone (Discover/Calendar/Library/Detail), keep the swapped route underneath z-index 35 so it mounts & paints silently! */
            html.imberio-rm-finishing.imberio-rm-frozen-bg .route-container[${MODAL_ATTR}="1"],
            html.imberio-rm-finishing.imberio-rm-frozen-bg .route-container:last-child:not([${BG_ATTR}="1"]) {
                position: relative !important;
                z-index: 1 !important;
                pointer-events: none !important;
            }

            /* ================================================================
               PERSISTENT GLASS SHEET SHELL & HEADER (GPU Backdrop Blur — Zero Zoom-Out!)
               ================================================================ */
            #${SHELL_HOST_ID} {
                position: fixed !important;
                inset: 0 !important;
                z-index: 38 !important;
                background: rgba(6, 5, 14, 0.52) !important;
                backdrop-filter: blur(14px) saturate(1.12) !important;
                -webkit-backdrop-filter: blur(14px) saturate(1.12) !important;
                display: flex !important;
                align-items: center !important;
                justify-content: center !important;
                padding: 28px !important;
                pointer-events: auto !important;
                transition: opacity 185ms ease, background-color 185ms ease, backdrop-filter 185ms ease !important;
            }
            html.imberio-route-modal-active.imberio-rm-entering #${SHELL_HOST_ID} {
                animation: imberioRmBackdropIn 220ms cubic-bezier(0.22, 1, 0.36, 1);
            }
            html.imberio-route-modal-active.imberio-route-modal-closing #${SHELL_HOST_ID} {
                opacity: 0 !important;
                background: rgba(6, 5, 14, 0) !important;
                backdrop-filter: blur(0px) !important;
                -webkit-backdrop-filter: blur(0px) !important;
                pointer-events: none !important;
            }

            #${SHELL_HOST_ID} .imberio-rm-shell-card {
                width: var(--imberio-rm-sheet-w) !important;
                height: var(--imberio-rm-sheet-h) !important;
                max-width: 90vw !important;
                max-height: 86vh !important;
                border-radius: 24px !important;
                background:
                    radial-gradient(620px 210px at 50% 0%, rgba(123, 91, 245, 0.22), transparent 72%),
                    #110f21 !important;
                border: 1px solid rgba(167, 139, 250, 0.2) !important;
                box-shadow:
                    0 36px 96px rgba(0, 0, 0, 0.78),
                    0 0 0 1px rgba(255, 255, 255, 0.05) inset !important;
                pointer-events: auto !important;
                will-change: clip-path, opacity !important;
            }
            html.imberio-route-modal-active.imberio-rm-entering #${SHELL_HOST_ID} .imberio-rm-shell-card {
                animation: imberioRmSheetIn 340ms cubic-bezier(0.22, 1, 0.36, 1) forwards !important;
            }
            html.imberio-route-modal-active.imberio-route-modal-closing #${SHELL_HOST_ID} .imberio-rm-shell-card {
                animation: imberioRmSheetOut 210ms cubic-bezier(0.4, 0, 1, 1) forwards !important;
            }

            /* Persistent Top Switcher Pill anchored cleanly to the exact top edge of the sheet */
            #${HEADER_HOST_ID} {
                position: fixed !important;
                left: 50% !important;
                top: calc(50vh - var(--imberio-rm-sheet-h) / 2) !important;
                transform: translateX(-50%) !important;
                width: var(--imberio-rm-sheet-w) !important;
                max-width: 90vw !important;
                height: 56px !important;
                z-index: 45 !important;
                pointer-events: none !important;
                transition: opacity 165ms ease, transform 185ms cubic-bezier(0.4, 0, 1, 1) !important;
            }
            html.imberio-route-modal-active.imberio-rm-entering #${HEADER_HOST_ID} {
                animation: imberioRmBackdropIn 240ms ease;
            }
            html.imberio-route-modal-active.imberio-route-modal-closing #${HEADER_HOST_ID} {
                opacity: 0 !important;
                transform: translateX(-50%) translateY(18px) scale(0.968) !important;
                pointer-events: none !important;
            }

            /* ================================================================
               ACTIVE ROUTE LAYER INSIDE THE PERSISTENT SHEET
               ================================================================ */
            html.imberio-route-modal-active:not(.imberio-rm-finishing) .route-container:last-child:not([${BG_ATTR}="1"]) {
                position: fixed !important;
                inset: 0 !important;
                z-index: 40 !important;
                background: transparent !important;
                display: flex !important;
                align-items: center !important;
                justify-content: center !important;
                padding: 28px !important;
                overflow: hidden !important;
                pointer-events: none !important;
                transition: opacity 165ms ease !important;
            }

            /* Automatically lift route stacking context above persistent header whenever ANY Stremio inner modal/overlay/dialog opens */
            html.imberio-route-modal-active:not(.imberio-rm-finishing) .route-container:last-child:not([${BG_ATTR}="1"]):has(
                .modals-container:has(> :not([data-focus-guard])),
                [class*="modals-container"]:has(> :not([data-focus-guard])),
                [class*="modal-dialog-container"],
                [class*="bottom-sheet-"][class*="open-"],
                [class*="shortcuts-modal-"],
                [class*="gamepad-modal-"],
                [class*="welcome-modal-"],
                [role="dialog"][aria-modal="true"]
            ) {
                z-index: 95 !important;
            }

            /* Lift body/#app-portaled Stremio modals (Shortcuts, Streaming Server URL, Gamepad, Bottom Sheet, etc.) above the popup header */
            html.imberio-route-modal-active:not(.imberio-rm-finishing) body > [class*="shortcuts-modal-"],
            html.imberio-route-modal-active:not(.imberio-rm-finishing) body > [class*="gamepad-modal-"],
            html.imberio-route-modal-active:not(.imberio-rm-finishing) body > [class*="welcome-modal-"],
            html.imberio-route-modal-active:not(.imberio-rm-finishing) body > [class*="modal-container"],
            html.imberio-route-modal-active:not(.imberio-rm-finishing) body > [class*="bottom-sheet-"][class*="open-"],
            html.imberio-route-modal-active:not(.imberio-rm-finishing) #app > [class*="router-"] > .modals-container:has(> :not([data-focus-guard])) {
                z-index: 95 !important;
            }

            /* Tuck the Settings/Addons/Plugins switcher pill cleanly behind any open inner modal backdrop so it never floats on top */
            html.imberio-route-modal-active:not(.imberio-rm-finishing):has(
                .route-container:last-child:not([${BG_ATTR}="1"]) .modals-container:has(> :not([data-focus-guard])),
                .route-container:last-child:not([${BG_ATTR}="1"]) [class*="modals-container"]:has(> :not([data-focus-guard])),
                #app > [class*="router-"] > .modals-container:has(> :not([data-focus-guard])),
                .route-container:last-child:not([${BG_ATTR}="1"]) [class*="modal-dialog-container"],
                body > [class*="modal-container"],
                body > [class*="bottom-sheet-"][class*="open-"],
                body > [class*="shortcuts-modal-"],
                body > [class*="gamepad-modal-"],
                body > [class*="welcome-modal-"],
                .route-container:last-child:not([${BG_ATTR}="1"]) [role="dialog"][aria-modal="true"],
                .enhanced-modal-dialog
            ) #${HEADER_HOST_ID} {
                z-index: 39 !important;
                pointer-events: none !important;
            }

            html.imberio-route-modal-active.imberio-route-modal-closing .route-container:last-child:not([${BG_ATTR}="1"]) {
                pointer-events: none !important;
            }

            html.imberio-route-modal-active:not(.imberio-rm-finishing) .route-container:last-child:not([${BG_ATTR}="1"]) > .route-content {
                position: relative !important;
                flex: 0 0 auto !important;
                width: var(--imberio-rm-sheet-w) !important;
                height: var(--imberio-rm-sheet-h) !important;
                max-width: 90vw !important;
                max-height: 86vh !important;
                border-radius: 24px !important;
                background: transparent !important;
                border: 0 !important;
                box-shadow: none !important;
                overflow: hidden !important;
                pointer-events: auto !important;
                will-change: clip-path, opacity !important;
            }

            /* Neutralize Stremio seasonal decorations (New Year fireworks/cityscape/clock-tower) & container artwork inside the Popup Sheet */
            html[class*="theme-"].imberio-route-modal-active:not(.imberio-rm-finishing)::before,
            html[class*="theme-"].imberio-route-modal-active:not(.imberio-rm-finishing)::after,
            html.imberio-route-modal-active:not(.imberio-rm-finishing) body[class*="theme-"]::before,
            html.imberio-route-modal-active:not(.imberio-rm-finishing) body[class*="theme-"]::after {
                content: none !important;
                display: none !important;
                background-image: none !important;
            }
            html.imberio-route-modal-active:not(.imberio-rm-finishing) .route-container:last-child:not([${BG_ATTR}="1"]) > .route-content,
            html.imberio-route-modal-active:not(.imberio-rm-finishing) .route-container:last-child:not([${BG_ATTR}="1"]) > .route-content [class*="settings-container"],
            html.imberio-route-modal-active:not(.imberio-rm-finishing) .route-container:last-child:not([${BG_ATTR}="1"]) > .route-content [class*="settings-content-"],
            html.imberio-route-modal-active:not(.imberio-rm-finishing) .route-container:last-child:not([${BG_ATTR}="1"]) > .route-content [class*="addons-container"],
            html.imberio-route-modal-active:not(.imberio-rm-finishing) .route-container:last-child:not([${BG_ATTR}="1"]) > .route-content [class*="addons-content-"],
            html.imberio-route-modal-active:not(.imberio-rm-finishing) .route-container:last-child:not([${BG_ATTR}="1"]) > .route-content [class*="nav-content-container"],
            html.imberio-route-modal-active:not(.imberio-rm-finishing) .route-container:last-child:not([${BG_ATTR}="1"]) > .route-content [class*="main-nav-bars-container"],
            html.imberio-route-modal-active:not(.imberio-rm-finishing) .route-container:last-child:not([${BG_ATTR}="1"]) > .route-content [class*="page-container-"],
            html.imberio-route-modal-active:not(.imberio-rm-finishing) .route-container:last-child:not([${BG_ATTR}="1"]) > .route-content [class*="pane-"],
            html.imberio-route-modal-active:not(.imberio-rm-finishing) .route-container:last-child:not([${BG_ATTR}="1"]) > .route-content [class*="sections-container"] {
                background-image: none !important;
            }
            html.imberio-route-modal-active:not(.imberio-rm-finishing) .route-container:last-child:not([${BG_ATTR}="1"]) > .route-content::before,
            html.imberio-route-modal-active:not(.imberio-rm-finishing) .route-container:last-child:not([${BG_ATTR}="1"]) > .route-content::after,
            html.imberio-route-modal-active:not(.imberio-rm-finishing) .route-container:last-child:not([${BG_ATTR}="1"]) > .route-content [class*="settings-container"]::before,
            html.imberio-route-modal-active:not(.imberio-rm-finishing) .route-container:last-child:not([${BG_ATTR}="1"]) > .route-content [class*="settings-container"]::after,
            html.imberio-route-modal-active:not(.imberio-rm-finishing) .route-container:last-child:not([${BG_ATTR}="1"]) > .route-content [class*="settings-content-"]::before,
            html.imberio-route-modal-active:not(.imberio-rm-finishing) .route-container:last-child:not([${BG_ATTR}="1"]) > .route-content [class*="settings-content-"]::after,
            html.imberio-route-modal-active:not(.imberio-rm-finishing) .route-container:last-child:not([${BG_ATTR}="1"]) > .route-content [class*="addons-container"]::before,
            html.imberio-route-modal-active:not(.imberio-rm-finishing) .route-container:last-child:not([${BG_ATTR}="1"]) > .route-content [class*="addons-container"]::after,
            html.imberio-route-modal-active:not(.imberio-rm-finishing) .route-container:last-child:not([${BG_ATTR}="1"]) > .route-content [class*="page-container-"]::before,
            html.imberio-route-modal-active:not(.imberio-rm-finishing) .route-container:last-child:not([${BG_ATTR}="1"]) > .route-content [class*="page-container-"]::after,
            html.imberio-route-modal-active:not(.imberio-rm-finishing) .route-container:last-child:not([${BG_ATTR}="1"]) > .route-content [class*="pane-"]::before,
            html.imberio-route-modal-active:not(.imberio-rm-finishing) .route-container:last-child:not([${BG_ATTR}="1"]) > .route-content [class*="pane-"]::after,
            html.imberio-route-modal-active:not(.imberio-rm-finishing) .route-container:last-child:not([${BG_ATTR}="1"]) > .route-content [class*="sections-container"]::before,
            html.imberio-route-modal-active:not(.imberio-rm-finishing) .route-container:last-child:not([${BG_ATTR}="1"]) > .route-content [class*="sections-container"]::after,
            html.imberio-route-modal-active:not(.imberio-rm-finishing) .route-container:last-child:not([${BG_ATTR}="1"]) > .route-content [class*="theme-"]:not(#enhanced *):not(.enhanced-page-container *)::before,
            html.imberio-route-modal-active:not(.imberio-rm-finishing) .route-container:last-child:not([${BG_ATTR}="1"]) > .route-content [class*="theme-"]:not(#enhanced *):not(.enhanced-page-container *)::after {
                content: none !important;
                display: none !important;
                background-image: none !important;
            }
            html.imberio-route-modal-active:not(.imberio-rm-finishing) .route-container:last-child:not([${BG_ATTR}="1"]) > .route-content [class*="new-year" i],
            html.imberio-route-modal-active:not(.imberio-rm-finishing) .route-container:last-child:not([${BG_ATTR}="1"]) > .route-content [class*="firework" i],
            html.imberio-route-modal-active:not(.imberio-rm-finishing) .route-container:last-child:not([${BG_ATTR}="1"]) > .route-content [class*="seasonal" i],
            html.imberio-route-modal-active:not(.imberio-rm-finishing) .route-container:last-child:not([${BG_ATTR}="1"]) > .route-content [class*="holiday" i],
            html.imberio-route-modal-active:not(.imberio-rm-finishing) .route-container:last-child:not([${BG_ATTR}="1"]) > .route-content [class*="christmas" i],
            html.imberio-route-modal-active:not(.imberio-rm-finishing) .route-container:last-child:not([${BG_ATTR}="1"]) > .route-content [class*="cityscape" i],
            html.imberio-route-modal-active:not(.imberio-rm-finishing) .route-container:last-child:not([${BG_ATTR}="1"]) > .route-content [class*="decoration" i],
            html.imberio-route-modal-active:not(.imberio-rm-finishing) .route-container:last-child:not([${BG_ATTR}="1"]) > .route-content [class*="background-image" i]:not([class*="poster"]):not([class*="logo"]):not([class*="icon"]),
            html.imberio-route-modal-active:not(.imberio-rm-finishing) .route-container:last-child:not([${BG_ATTR}="1"]) > .route-content img[src*="new-year" i],
            html.imberio-route-modal-active:not(.imberio-rm-finishing) .route-container:last-child:not([${BG_ATTR}="1"]) > .route-content img[src*="firework" i],
            html.imberio-route-modal-active:not(.imberio-rm-finishing) .route-container:last-child:not([${BG_ATTR}="1"]) > .route-content img[src*="holiday" i],
            html.imberio-route-modal-active:not(.imberio-rm-finishing) .route-container:last-child:not([${BG_ATTR}="1"]) > .route-content img[src*="seasonal" i] {
                display: none !important;
                background-image: none !important;
            }

            html.imberio-route-modal-active.imberio-rm-entering:not(.imberio-rm-finishing) .route-container:last-child:not([${BG_ATTR}="1"]) > .route-content {
                animation: imberioRmSheetIn 340ms cubic-bezier(0.22, 1, 0.36, 1) forwards !important;
            }

            html.imberio-route-modal-active.imberio-route-modal-closing .route-container:last-child:not([${BG_ATTR}="1"]) > .route-content {
                animation: imberioRmSheetOut 210ms cubic-bezier(0.4, 0, 1, 1) forwards !important;
            }

            /* Eliminate Stremio's slow 350ms opacity-0 reload fade on cards INSIDE the popup sheet only */
            html.imberio-route-modal-active:not(.imberio-rm-finishing) .route-container:last-child:not([${BG_ATTR}="1"]) .animation-fade-in {
                animation-duration: 0.01ms !important;
            }

            /* Cold-start guard: never flash Stremio's Interface pane while Plugins tab is mounting #enhanced */
            html.imberio-route-modal-active.imberio-rm-plugins-pending .route-container:last-child:not([${BG_ATTR}="1"]) [class*="settings-content-"] [class*="pane-"] > :not(.enhanced-page-container) {
                opacity: 0 !important;
                pointer-events: none !important;
            }

            html.imberio-route-modal-active:not(.imberio-rm-finishing) .route-container:last-child:not([${BG_ATTR}="1"]) > :not(.route-content) {
                position: fixed !important;
                inset: 0 !important;
                z-index: 60 !important;
                pointer-events: none !important;
                background: transparent !important;
                border: 0 !important;
                box-shadow: none !important;
            }
            html.imberio-route-modal-active:not(.imberio-rm-finishing) .route-container:last-child:not([${BG_ATTR}="1"]) > :not(.route-content) > *:not([data-focus-guard]) {
                pointer-events: auto !important;
            }

            html.imberio-route-modal-active:not(.imberio-rm-finishing) .route-container:last-child:not([${BG_ATTR}="1"]) > .route-content > div:not([class*="modal"]) {
                width: 100% !important;
                height: 100% !important;
                position: relative !important;
            }

            /* Keep Stremio's inner modals (Spotlight catalogs, Add Addon, external stremio:// addon install dialog, etc.) compact, minimal & centered */
            html.imberio-route-modal-active:not(.imberio-rm-finishing) .route-container:last-child [class*="modals-container"] {
                position: fixed !important;
                inset: 0 !important;
                z-index: 90 !important;
                display: flex !important;
                align-items: center !important;
                justify-content: center !important;
                padding: 28px !important;
                pointer-events: none !important;
            }
            html.imberio-route-modal-active:not(.imberio-rm-finishing) .route-container:last-child [class*="modals-container"] > *:not([data-focus-guard]) {
                position: fixed !important;
                inset: 0 !important;
                z-index: 91 !important;
                display: flex !important;
                align-items: center !important;
                justify-content: center !important;
                padding: 28px !important;
                background: rgba(6, 5, 14, 0.56) !important;
                backdrop-filter: blur(8px) !important;
                -webkit-backdrop-filter: blur(8px) !important;
                pointer-events: auto !important;
            }
            html.imberio-route-modal-active:not(.imberio-rm-finishing) .route-container:last-child [class*="modals-container"] > [class*="overlay-"] > [class*="backdrop-"] {
                background: transparent !important;
            }
            html.imberio-route-modal-active:not(.imberio-rm-finishing) .route-container:last-child [class*="modals-container"] > [class*="overlay-"] > [class*="panel-"] {
                border-radius: 20px !important;
                max-width: min(640px, 86vw) !important;
                max-height: min(680px, 78vh) !important;
                padding: 0 0 12px !important;
                border: 1px solid rgba(167, 139, 250, 0.22) !important;
                box-shadow: 0 28px 72px rgba(0, 0, 0, 0.78), 0 0 0 1px rgba(255, 255, 255, 0.04) inset !important;
                overflow: hidden !important;
            }
            html.imberio-route-modal-active:not(.imberio-rm-finishing) .route-container:last-child [class*="modal-dialog-container"] {
                position: relative !important;
                inset: auto !important;
                top: auto !important;
                left: auto !important;
                right: auto !important;
                bottom: auto !important;
                width: min(540px, 84vw) !important;
                max-width: 540px !important;
                height: auto !important;
                max-height: min(600px, 74vh) !important;
                margin: auto !important;
                border-radius: 20px !important;
                background:
                    radial-gradient(360px 140px at 50% 0%, rgba(123, 91, 245, 0.16), transparent 72%),
                    #141226 !important;
                border: 1px solid rgba(167, 139, 250, 0.22) !important;
                box-shadow: 0 28px 72px rgba(0, 0, 0, 0.78), 0 0 0 1px rgba(255, 255, 255, 0.04) inset !important;
                overflow: hidden !important;
                pointer-events: auto !important;
            }
            html.imberio-route-modal-active:not(.imberio-rm-finishing) .route-container:last-child [class*="modal-dialog-content"] {
                max-height: min(460px, 56vh) !important;
                overflow-y: auto !important;
                overflow-wrap: anywhere !important;
            }

            html.imberio-route-modal-active:not(.imberio-rm-finishing) .route-container:last-child:not([${BG_ATTR}="1"]) > .route-content [class*="vertical-nav-bar"],
            html.imberio-route-modal-active:not(.imberio-rm-finishing) .route-container:last-child:not([${BG_ATTR}="1"]) > .route-content [class*="horizontal-nav-bar-container"] {
                display: none !important;
            }

            html.imberio-route-modal-active:not(.imberio-rm-finishing) .route-container:last-child:not([${BG_ATTR}="1"]) > .route-content [class*="nav-content-container"] {
                position: absolute !important;
                top: 56px !important;
                left: 0 !important;
                right: 0 !important;
                bottom: 0 !important;
                width: 100% !important;
                height: calc(100% - 56px) !important;
                margin: 0 !important;
            }

            /* Hide scrollbars cleanly everywhere inside the popup (scrolling still works smoothly) */
            html.imberio-route-modal-active:not(.imberio-rm-finishing) .route-container:last-child:not([${BG_ATTR}="1"]) > .route-content,
            html.imberio-route-modal-active:not(.imberio-rm-finishing) .route-container:last-child:not([${BG_ATTR}="1"]) > .route-content * {
                scrollbar-width: none !important;
            }
            html.imberio-route-modal-active:not(.imberio-rm-finishing) .route-container:last-child:not([${BG_ATTR}="1"]) > .route-content::-webkit-scrollbar,
            html.imberio-route-modal-active:not(.imberio-rm-finishing) .route-container:last-child:not([${BG_ATTR}="1"]) > .route-content *::-webkit-scrollbar {
                display: none !important;
                width: 0 !important;
                height: 0 !important;
            }

            /* ================================================================
               SETTINGS TAB: FULL-WIDTH 2-COLUMN BENTO LAYOUT (ZERO WASTED SPACE)
               ================================================================ */
            html.imberio-route-modal-active[data-imberio-route-modal="settings"]:not(.imberio-rm-finishing) .route-container:last-child:not([${BG_ATTR}="1"]) > .route-content [class*="settings-content-"] {
                width: 100% !important;
                height: 100% !important;
            }

            /* Sleek Left Navigation Rail with subtle glass divider */
            html.imberio-route-modal-active[data-imberio-route-modal="settings"]:not(.imberio-rm-finishing) .route-container:last-child:not([${BG_ATTR}="1"]) > .route-content [class*="settings-content-"] > nav[class*="menu-"] {
                width: 244px !important;
                min-width: 244px !important;
                max-width: 244px !important;
                padding: 14px 14px 24px 18px !important;
                border-right: 1px solid rgba(255, 255, 255, 0.065) !important;
                background: rgba(255, 255, 255, 0.015) !important;
                box-sizing: border-box !important;
            }

            /* Full-Width Right Content Pane */
            html.imberio-route-modal-active[data-imberio-route-modal="settings"]:not(.imberio-rm-finishing) .route-container:last-child:not([${BG_ATTR}="1"]) > .route-content [class*="settings-content-"] [class*="pane-"] {
                flex: 1 1 auto !important;
                min-width: 0 !important;
                width: 100% !important;
                max-width: 100% !important;
                padding: 16px 28px 44px !important;
                box-sizing: border-box !important;
            }

            /* Remove Stremio's narrow 644px cap so Settings fills the 16:9 Popup Sheet cleanly */
            html.imberio-route-modal-active[data-imberio-route-modal="settings"]:not(.imberio-rm-finishing) .route-container:last-child:not([${BG_ATTR}="1"]) > .route-content [class*="settings-content-"] [class*="page-container-"],
            html.imberio-route-modal-active[data-imberio-route-modal="settings"]:not(.imberio-rm-finishing) .route-container:last-child:not([${BG_ATTR}="1"]) > .route-content [class*="settings-content-"] #enhanced {
                width: 100% !important;
                max-width: 100% !important;
                margin: 0 !important;
                box-sizing: border-box !important;
            }

            /* Smart 2-Column Bento Grid whenever a Settings page has 2+ sections */
            html.imberio-route-modal-active[data-imberio-route-modal="settings"]:not(.imberio-rm-finishing) .route-container:last-child:not([${BG_ATTR}="1"]) > .route-content [class*="settings-content-"] [class*="page-"]:not(.enhanced-page):has(> section[class*="group-"]:nth-of-type(2)) {
                display: grid !important;
                grid-template-columns: repeat(2, minmax(0, 1fr)) !important;
                grid-auto-rows: max-content !important;
                grid-auto-flow: dense !important;
                gap: 18px 20px !important;
                align-items: start !important;
                width: 100% !important;
            }
            @media (max-width: 980px) {
                html.imberio-route-modal-active[data-imberio-route-modal="settings"]:not(.imberio-rm-finishing) .route-container:last-child:not([${BG_ATTR}="1"]) > .route-content [class*="settings-content-"] [class*="page-"]:not(.enhanced-page):has(> section[class*="group-"]:nth-of-type(2)) {
                    grid-template-columns: 1fr !important;
                }
            }

            /* Page title header & any non-section banners always span full width across both columns */
            html.imberio-route-modal-active[data-imberio-route-modal="settings"]:not(.imberio-rm-finishing) .route-container:last-child:not([${BG_ATTR}="1"]) > .route-content [class*="settings-content-"] [class*="page-"]:not(.enhanced-page) > :not(section[class*="group-"]) {
                grid-column: 1 / -1 !important;
            }
            html.imberio-route-modal-active[data-imberio-route-modal="settings"]:not(.imberio-rm-finishing) .route-container:last-child:not([${BG_ATTR}="1"]) > .route-content [class*="settings-content-"] [class*="page-"]:not(.enhanced-page) > [class*="head-"] {
                margin-bottom: 2px !important;
            }

            /* Tall media-preview sections (e.g. Subtitles preview in Player, Spotlight Board preview in Interface)
               span multiple rows so compact sibling cards stack cleanly beside them with zero empty voids! */
            @media (min-width: 981px) {
                html.imberio-route-modal-active[data-imberio-route-modal="settings"]:not(.imberio-rm-finishing) .route-container:last-child:not([${BG_ATTR}="1"]) > .route-content [class*="settings-content-"] [class*="page-"]:not(.enhanced-page):has(> section[class*="group-"]:nth-of-type(2)) > section[class*="group-"]:first-of-type:has(img) {
                    grid-column: 1 !important;
                    grid-row: 2 / span 3 !important;
                }
                html.imberio-route-modal-active[data-imberio-route-modal="settings"]:not(.imberio-rm-finishing) .route-container:last-child:not([${BG_ATTR}="1"]) > .route-content [class*="settings-content-"] [class*="page-"]:not(.enhanced-page):has(> section[class*="group-"]:nth-of-type(2)) > section[class*="group-"]:nth-of-type(2):has(img) {
                    grid-column: 2 !important;
                    grid-row: 2 / span 2 !important;
                }
            }

            /* Keep every section intact inside its Bento column */
            html.imberio-route-modal-active[data-imberio-route-modal="settings"]:not(.imberio-rm-finishing) .route-container:last-child:not([${BG_ATTR}="1"]) > .route-content [class*="settings-content-"] [class*="page-"]:not(.enhanced-page) > section[class*="group-"] {
                min-width: 0 !important;
                width: 100% !important;
                margin: 0 !important;
                box-sizing: border-box !important;
            }

            /* Unified Cinema Glass Card Styling matching Addons & Plugins tabs */
            html.imberio-route-modal-active[data-imberio-route-modal="settings"]:not(.imberio-rm-finishing) .route-container:last-child:not([${BG_ATTR}="1"]) > .route-content [class*="settings-content-"] [class*="page-"]:not(.enhanced-page) > section[class*="group-"] > [class*="card-"],
            html.imberio-route-modal-active[data-imberio-route-modal="settings"]:not(.imberio-rm-finishing) .route-container:last-child:not([${BG_ATTR}="1"]) > .route-content [class*="settings-content-"] [class*="page-"]:not(.enhanced-page) > section[class*="group-"] > [class*="list-"] {
                border-radius: 16px !important;
                background: rgba(255, 255, 255, 0.036) !important;
                border: 1px solid rgba(255, 255, 255, 0.075) !important;
            }

            /* Legacy / fallback sections-container support */
            html.imberio-route-modal-active[data-imberio-route-modal="plugins"]:not(.imberio-rm-finishing) .route-container:last-child:not([${BG_ATTR}="1"]) > .route-content [class*="sections-container"] {
                padding-left: 36px !important;
                padding-right: 36px !important;
                align-items: center !important;
            }

            html.imberio-route-modal-active[data-imberio-route-modal="plugins"]:not(.imberio-rm-finishing) .route-container:last-child:not([${BG_ATTR}="1"]) > .route-content [class*="sections-container"] > * {
                width: 100% !important;
                max-width: 1180px !important;
                margin-left: auto !important;
                margin-right: auto !important;
            }

            /* In Plugins tab, hide the Settings left sidebar (<nav>) & redundant headings so Plugins fills the full centered 16:9 sheet cleanly */
            html.imberio-route-modal-active[data-imberio-route-modal="plugins"]:not(.imberio-rm-finishing) .route-container:last-child:not([${BG_ATTR}="1"]) > .route-content [class*="settings-content-"] > nav,
            html.imberio-route-modal-active[data-imberio-route-modal="plugins"]:not(.imberio-rm-finishing) .route-container:last-child:not([${BG_ATTR}="1"]) > .route-content [class*="side-menu-container"],
            html.imberio-route-modal-active[data-imberio-route-modal="plugins"]:not(.imberio-rm-finishing) .route-container:last-child:not([${BG_ATTR}="1"]) > .route-content .enhanced-back-link,
            html.imberio-route-modal-active[data-imberio-route-modal="plugins"]:not(.imberio-rm-finishing) .route-container:last-child:not([${BG_ATTR}="1"]) > .route-content #enhanced > .enhanced-head,
            html.imberio-route-modal-active[data-imberio-route-modal="plugins"]:not(.imberio-rm-finishing) .route-container:last-child:not([${BG_ATTR}="1"]) > .route-content #enhanced [data-category="plugins"] > .enhanced-category-heading,
            html.imberio-route-modal-active[data-imberio-route-modal="plugins"]:not(.imberio-rm-finishing) .route-container:last-child:not([${BG_ATTR}="1"]) > .route-content #enhanced > [class*="section-label"],
            html.imberio-route-modal-active[data-imberio-route-modal="plugins"]:not(.imberio-rm-finishing) .route-container:last-child:not([${BG_ATTR}="1"]) > .route-content #enhanced > [class*="heading"],
            html.imberio-route-modal-active[data-imberio-route-modal="plugins"]:not(.imberio-rm-finishing) .route-container:last-child:not([${BG_ATTR}="1"]) > .route-content .enhanced-page-container > [class*="section-label"] {
                display: none !important;
            }

            html.imberio-route-modal-active[data-imberio-route-modal="plugins"]:not(.imberio-rm-finishing) .route-container:last-child:not([${BG_ATTR}="1"]) > .route-content [class*="settings-content-"] [class*="pane-"] {
                width: 100% !important;
                max-width: 100% !important;
                padding: 0.75rem 2.25rem 2rem !important;
            }

            html.imberio-route-modal-active[data-imberio-route-modal="plugins"]:not(.imberio-rm-finishing) .route-container:last-child:not([${BG_ATTR}="1"]) > .route-content .enhanced-page-container,
            html.imberio-route-modal-active[data-imberio-route-modal="plugins"]:not(.imberio-rm-finishing) .route-container:last-child:not([${BG_ATTR}="1"]) > .route-content #enhanced {
                width: 100% !important;
                max-width: 1280px !important;
                margin-left: auto !important;
                margin-right: auto !important;
                padding: 0.35rem 0 1rem !important;
            }

            /* ================================================================
               CONCEPT 1: UNIFIED 2-COLUMN ADDONS HUB (MATCHES PLUGINS TAB 1:1!)
               ================================================================ */
            html.imberio-route-modal-active[data-imberio-route-modal="addons"]:not(.imberio-rm-finishing) .route-container:last-child:not([${BG_ATTR}="1"]) > .route-content [class*="addons-content"],
            html.imberio-route-modal-active[data-imberio-route-modal="addons"]:not(.imberio-rm-finishing) .route-container:last-child:not([${BG_ATTR}="1"]) > .route-content [class*="installed-addons"],
            html.imberio-route-modal-active[data-imberio-route-modal="addons"]:not(.imberio-rm-finishing) .route-container:last-child:not([${BG_ATTR}="1"]) > .route-content [class*="remote-addons"] {
                width: 100% !important;
                max-width: 1240px !important;
                margin-left: auto !important;
                margin-right: auto !important;
                padding-left: 2.25rem !important;
                padding-right: 2.25rem !important;
                box-sizing: border-box !important;
            }

            /* Sleek full-width toolbar aligned to the 2-column grid */
            html.imberio-route-modal-active[data-imberio-route-modal="addons"]:not(.imberio-rm-finishing) .route-container:last-child:not([${BG_ATTR}="1"]) > .route-content [class*="selectable-inputs-container-"] {
                width: 100% !important;
                max-width: 100% !important;
                padding: 0.65rem 0 0.85rem !important;
                gap: 10px !important;
                align-items: center !important;
                flex-wrap: wrap !important;
            }

            /* 2-Column Responsive Card Grid (both active Stremio addons & AddonToggle disabled cards) */
            html.imberio-route-modal-active[data-imberio-route-modal="addons"]:not(.imberio-rm-finishing) .route-container:last-child:not([${BG_ATTR}="1"]) > .route-content [class*="addons-list-container-"] {
                display: grid !important;
                grid-template-columns: repeat(2, minmax(0, 1fr)) !important;
                grid-auto-rows: max-content !important;
                gap: 12px !important;
                align-items: stretch !important;
                align-content: start !important;
                padding: 4px 0 32px !important;
                width: 100% !important;
                height: auto !important;
                box-sizing: border-box !important;
            }
            @media (max-width: 860px) {
                html.imberio-route-modal-active[data-imberio-route-modal="addons"]:not(.imberio-rm-finishing) .route-container:last-child:not([${BG_ATTR}="1"]) > .route-content [class*="addons-list-container-"] {
                    grid-template-columns: 1fr !important;
                }
            }
            html.imberio-route-modal-active[data-imberio-route-modal="addons"]:not(.imberio-rm-finishing) .route-container:last-child:not([${BG_ATTR}="1"]) > .route-content [class*="addons-list-container-"] > [class*="message-container-"],
            html.imberio-route-modal-active[data-imberio-route-modal="addons"]:not(.imberio-rm-finishing) .route-container:last-child:not([${BG_ATTR}="1"]) > .route-content [class*="addons-list-container-"] > [class*="loader-"] {
                grid-column: 1 / -1 !important;
            }

            /* Concept 1: Unified 2-Column Hub Card Shell — Compact, Zero Wasted Space */
            html.imberio-route-modal-active[data-imberio-route-modal="addons"]:not(.imberio-rm-finishing) .route-container:last-child:not([${BG_ATTR}="1"]) > .route-content [class*="addon-container-"],
            html.imberio-route-modal-active[data-imberio-route-modal="addons"]:not(.imberio-rm-finishing) .route-container:last-child:not([${BG_ATTR}="1"]) > .route-content .imberio-at-disabled-card {
                display: grid !important;
                grid-template-columns: 44px minmax(0, max-content) minmax(42px, 1fr) auto !important;
                grid-template-rows: auto auto auto !important;
                column-gap: 11px !important;
                row-gap: 0 !important;
                align-items: center !important;
                width: 100% !important;
                min-height: 0 !important;
                height: auto !important;
                flex: none !important;
                margin: 0 !important;
                padding: 13px 14px !important;
                border-radius: 16px !important;
                background: rgba(255, 255, 255, 0.038) !important;
                border: 1px solid rgba(255, 255, 255, 0.075) !important;
                box-sizing: border-box !important;
                overflow: hidden !important;
                transition: border-color 160ms ease, background-color 160ms ease, opacity 160ms ease !important;
            }
            html.imberio-route-modal-active[data-imberio-route-modal="addons"]:not(.imberio-rm-finishing) .route-container:last-child:not([${BG_ATTR}="1"]) > .route-content [class*="addon-container-"]:hover,
            html.imberio-route-modal-active[data-imberio-route-modal="addons"]:not(.imberio-rm-finishing) .route-container:last-child:not([${BG_ATTR}="1"]) > .route-content .imberio-at-disabled-card:hover {
                background: rgba(255, 255, 255, 0.062) !important;
                border-color: rgba(167, 139, 250, 0.36) !important;
            }

            /* Flatten info wrappers so Name/Version/Types sit in header & Description spans 100% full width */
            html.imberio-route-modal-active[data-imberio-route-modal="addons"]:not(.imberio-rm-finishing) .route-container:last-child:not([${BG_ATTR}="1"]) > .route-content [class*="addon-container-"] [class*="info-container-"],
            html.imberio-route-modal-active[data-imberio-route-modal="addons"]:not(.imberio-rm-finishing) .route-container:last-child:not([${BG_ATTR}="1"]) > .route-content .imberio-at-disabled-card .imberio-at-left,
            html.imberio-route-modal-active[data-imberio-route-modal="addons"]:not(.imberio-rm-finishing) .route-container:last-child:not([${BG_ATTR}="1"]) > .route-content .imberio-at-disabled-card .imberio-at-info {
                display: contents !important;
            }

            /* Crisp 44x44 Rounded App Icon (spans header rows 1-2) */
            html.imberio-route-modal-active[data-imberio-route-modal="addons"]:not(.imberio-rm-finishing) .route-container:last-child:not([${BG_ATTR}="1"]) > .route-content [class*="addon-container-"] [class*="logo-container-"],
            html.imberio-route-modal-active[data-imberio-route-modal="addons"]:not(.imberio-rm-finishing) .route-container:last-child:not([${BG_ATTR}="1"]) > .route-content .imberio-at-ico {
                grid-column: 1 !important;
                grid-row: 1 / 3 !important;
                align-self: center !important;
                width: 44px !important;
                height: 44px !important;
                min-width: 44px !important;
                min-height: 44px !important;
                max-width: 44px !important;
                max-height: 44px !important;
                padding: 0 !important;
                margin: 0 !important;
                border-radius: 12px !important;
                background: rgba(255, 255, 255, 0.065) !important;
                border: 1px solid rgba(255, 255, 255, 0.11) !important;
                display: flex !important;
                align-items: center !important;
                justify-content: center !important;
                overflow: hidden !important;
                box-sizing: border-box !important;
            }
            html.imberio-route-modal-active[data-imberio-route-modal="addons"]:not(.imberio-rm-finishing) .route-container:last-child:not([${BG_ATTR}="1"]) > .route-content [class*="addon-container-"] [class*="logo-container-"] img,
            html.imberio-route-modal-active[data-imberio-route-modal="addons"]:not(.imberio-rm-finishing) .route-container:last-child:not([${BG_ATTR}="1"]) > .route-content .imberio-at-ico img {
                width: 34px !important;
                height: 34px !important;
                min-width: 34px !important;
                min-height: 34px !important;
                max-width: 34px !important;
                max-height: 34px !important;
                padding: 0 !important;
                margin: 0 !important;
                object-fit: contain !important;
                border-radius: 7px !important;
                opacity: 1 !important;
            }
            html.imberio-route-modal-active[data-imberio-route-modal="addons"]:not(.imberio-rm-finishing) .route-container:last-child:not([${BG_ATTR}="1"]) > .route-content [class*="addon-container-"] [class*="logo-container-"] svg {
                width: 24px !important;
                height: 24px !important;
                min-width: 24px !important;
                min-height: 24px !important;
                max-width: 24px !important;
                max-height: 24px !important;
                padding: 0 !important;
                margin: 0 !important;
                box-sizing: border-box !important;
                color: rgba(255, 255, 255, 0.92) !important;
                fill: rgba(255, 255, 255, 0.92) !important;
                opacity: 1 !important;
                display: block !important;
            }

            /* Row 1: Name + Version inline side-by-side */
            html.imberio-route-modal-active[data-imberio-route-modal="addons"]:not(.imberio-rm-finishing) .route-container:last-child:not([${BG_ATTR}="1"]) > .route-content [class*="addon-container-"] [class*="name-container-"] {
                grid-column: 2 !important;
                grid-row: 1 !important;
                align-self: end !important;
                font-size: 14px !important;
                font-weight: 700 !important;
                color: #ffffff !important;
                line-height: 1.25 !important;
                margin: 0 !important;
                padding: 0 !important;
                white-space: nowrap !important;
                overflow: hidden !important;
                text-overflow: ellipsis !important;
                max-width: 100% !important;
            }
            html.imberio-route-modal-active[data-imberio-route-modal="addons"]:not(.imberio-rm-finishing) .route-container:last-child:not([${BG_ATTR}="1"]) > .route-content [class*="addon-container-"] [class*="version-container-"] {
                grid-column: 3 !important;
                grid-row: 1 !important;
                align-self: end !important;
                justify-self: start !important;
                font-size: 11px !important;
                font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace !important;
                color: rgba(255, 255, 255, 0.45) !important;
                line-height: 1.38 !important;
                margin: 0 0 0 -4px !important;
                padding: 0 !important;
                white-space: nowrap !important;
                overflow: hidden !important;
                text-overflow: ellipsis !important;
                max-width: 100% !important;
            }
            html.imberio-route-modal-active[data-imberio-route-modal="addons"]:not(.imberio-rm-finishing) .route-container:last-child:not([${BG_ATTR}="1"]) > .route-content .imberio-at-disabled-card .imberio-at-title-row {
                grid-column: 2 / 4 !important;
                grid-row: 1 !important;
                align-self: end !important;
                gap: 7px !important;
                min-width: 0 !important;
            }
            html.imberio-route-modal-active[data-imberio-route-modal="addons"]:not(.imberio-rm-finishing) .route-container:last-child:not([${BG_ATTR}="1"]) > .route-content .imberio-at-disabled-card .imberio-at-name {
                font-size: 14px !important;
                font-weight: 700 !important;
                line-height: 1.25 !important;
            }
            html.imberio-route-modal-active[data-imberio-route-modal="addons"]:not(.imberio-rm-finishing) .route-container:last-child:not([${BG_ATTR}="1"]) > .route-content .imberio-at-disabled-card .imberio-at-ver {
                font-size: 11px !important;
                font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace !important;
            }

            /* Row 2: Tinted Category Pill directly under Name */
            html.imberio-route-modal-active[data-imberio-route-modal="addons"]:not(.imberio-rm-finishing) .route-container:last-child:not([${BG_ATTR}="1"]) > .route-content [class*="addon-container-"] [class*="types-container-"],
            html.imberio-route-modal-active[data-imberio-route-modal="addons"]:not(.imberio-rm-finishing) .route-container:last-child:not([${BG_ATTR}="1"]) > .route-content .imberio-at-disabled-card .imberio-at-types {
                grid-column: 2 / 4 !important;
                grid-row: 2 !important;
                align-self: start !important;
                justify-self: start !important;
                margin: 4px 0 0 0 !important;
                padding: 2px 8px !important;
                border-radius: 999px !important;
                background: rgba(123, 91, 245, 0.16) !important;
                border: 1px solid rgba(167, 139, 250, 0.28) !important;
                color: #d8b4fe !important;
                font-size: 10.5px !important;
                font-weight: 600 !important;
                line-height: 1.35 !important;
                opacity: 1 !important;
                white-space: nowrap !important;
                overflow: hidden !important;
                text-overflow: ellipsis !important;
                max-width: 100% !important;
            }

            /* Row 3: Full-Width 2-Line Clamped Description (click to expand/collapse) */
            html.imberio-route-modal-active[data-imberio-route-modal="addons"]:not(.imberio-rm-finishing) .route-container:last-child:not([${BG_ATTR}="1"]) > .route-content [class*="addon-container-"] [class*="description-container-"],
            html.imberio-route-modal-active[data-imberio-route-modal="addons"]:not(.imberio-rm-finishing) .route-container:last-child:not([${BG_ATTR}="1"]) > .route-content .imberio-at-disabled-card .imberio-at-desc {
                grid-column: 1 / -1 !important;
                grid-row: 3 !important;
                align-self: start !important;
                font-size: 12px !important;
                line-height: 1.5 !important;
                color: rgba(255, 255, 255, 0.62) !important;
                margin: 10px 0 0 0 !important;
                padding: 0 !important;
                display: -webkit-box !important;
                -webkit-line-clamp: 2 !important;
                -webkit-box-orient: vertical !important;
                overflow: hidden !important;
                cursor: pointer !important;
            }
            html.imberio-route-modal-active[data-imberio-route-modal="addons"]:not(.imberio-rm-finishing) .route-container:last-child:not([${BG_ATTR}="1"]) > .route-content [class*="addon-container-"] [class*="description-container-"].imberio-rm-desc-expanded,
            html.imberio-route-modal-active[data-imberio-route-modal="addons"]:not(.imberio-rm-finishing) .route-container:last-child:not([${BG_ATTR}="1"]) > .route-content .imberio-at-disabled-card .imberio-at-desc.imberio-rm-desc-expanded {
                display: block !important;
                -webkit-line-clamp: unset !important;
                overflow: visible !important;
            }

            /* Right Action Bar: Single Compact Horizontal Row ([⚙] [↗] [Uninstall] [●]) */
            html.imberio-route-modal-active[data-imberio-route-modal="addons"]:not(.imberio-rm-finishing) .route-container:last-child:not([${BG_ATTR}="1"]) > .route-content [class*="addon-container-"] [class*="buttons-container-"],
            html.imberio-route-modal-active[data-imberio-route-modal="addons"]:not(.imberio-rm-finishing) .route-container:last-child:not([${BG_ATTR}="1"]) > .route-content .imberio-at-disabled-card .imberio-at-actions {
                grid-column: 4 !important;
                grid-row: 1 / 3 !important;
                align-self: center !important;
                display: flex !important;
                flex-direction: row !important;
                align-items: center !important;
                justify-content: flex-end !important;
                flex-wrap: nowrap !important;
                gap: 6px !important;
                min-width: 0 !important;
                width: auto !important;
                flex: none !important;
                margin: 0 !important;
                padding: 0 !important;
            }
            html.imberio-route-modal-active[data-imberio-route-modal="addons"]:not(.imberio-rm-finishing) .route-container:last-child:not([${BG_ATTR}="1"]) > .route-content [class*="addon-container-"] [class*="action-buttons-container-"] {
                display: contents !important;
            }
            html.imberio-route-modal-active[data-imberio-route-modal="addons"]:not(.imberio-rm-finishing) .route-container:last-child:not([${BG_ATTR}="1"]) > .route-content [class*="addon-container-"] [class*="configure-button-"] {
                order: 1 !important;
                width: 30px !important;
                height: 30px !important;
                min-width: 30px !important;
                min-height: 30px !important;
                padding: 0 !important;
                margin: 0 !important;
                border-radius: 9px !important;
                background: rgba(255, 255, 255, 0.055) !important;
                border: 1px solid rgba(255, 255, 255, 0.09) !important;
                color: rgba(255, 255, 255, 0.78) !important;
                display: inline-flex !important;
                align-items: center !important;
                justify-content: center !important;
                transition: background-color 140ms ease, border-color 140ms ease, color 140ms ease !important;
            }
            html.imberio-route-modal-active[data-imberio-route-modal="addons"]:not(.imberio-rm-finishing) .route-container:last-child:not([${BG_ATTR}="1"]) > .route-content [class*="addon-container-"] [class*="configure-button-"]:hover {
                background: rgba(34, 197, 94, 0.22) !important;
                border-color: rgba(52, 211, 153, 0.45) !important;
                color: #6ee7b7 !important;
            }
            html.imberio-route-modal-active[data-imberio-route-modal="addons"]:not(.imberio-rm-finishing) .route-container:last-child:not([${BG_ATTR}="1"]) > .route-content [class*="addon-container-"] [class*="configure-button-"] svg {
                width: 15px !important;
                height: 15px !important;
            }
            html.imberio-route-modal-active[data-imberio-route-modal="addons"]:not(.imberio-rm-finishing) .route-container:last-child:not([${BG_ATTR}="1"]) > .route-content [class*="addon-container-"] [class*="share-button-"] {
                order: 2 !important;
                width: 30px !important;
                height: 30px !important;
                min-width: 30px !important;
                min-height: 30px !important;
                padding: 0 !important;
                margin: 0 !important;
                border-radius: 9px !important;
                background: rgba(255, 255, 255, 0.055) !important;
                border: 1px solid rgba(255, 255, 255, 0.09) !important;
                color: rgba(255, 255, 255, 0.72) !important;
                display: inline-flex !important;
                align-items: center !important;
                justify-content: center !important;
                opacity: 1 !important;
                transition: background-color 140ms ease, border-color 140ms ease, color 140ms ease !important;
            }
            html.imberio-route-modal-active[data-imberio-route-modal="addons"]:not(.imberio-rm-finishing) .route-container:last-child:not([${BG_ATTR}="1"]) > .route-content [class*="addon-container-"] [class*="share-button-"]:hover {
                background: rgba(255, 255, 255, 0.12) !important;
                border-color: rgba(255, 255, 255, 0.22) !important;
                color: #ffffff !important;
            }
            html.imberio-route-modal-active[data-imberio-route-modal="addons"]:not(.imberio-rm-finishing) .route-container:last-child:not([${BG_ATTR}="1"]) > .route-content [class*="addon-container-"] [class*="share-button-"] [class*="label-"] {
                display: none !important;
            }
            html.imberio-route-modal-active[data-imberio-route-modal="addons"]:not(.imberio-rm-finishing) .route-container:last-child:not([${BG_ATTR}="1"]) > .route-content [class*="addon-container-"] [class*="share-button-"] svg {
                width: 14px !important;
                height: 14px !important;
                margin: 0 !important;
            }
            html.imberio-route-modal-active[data-imberio-route-modal="addons"]:not(.imberio-rm-finishing) .route-container:last-child:not([${BG_ATTR}="1"]) > .route-content [class*="addon-container-"] [class*="install-button-"],
            html.imberio-route-modal-active[data-imberio-route-modal="addons"]:not(.imberio-rm-finishing) .route-container:last-child:not([${BG_ATTR}="1"]) > .route-content [class*="addon-container-"] [class*="uninstall-button-"],
            html.imberio-route-modal-active[data-imberio-route-modal="addons"]:not(.imberio-rm-finishing) .route-container:last-child:not([${BG_ATTR}="1"]) > .route-content .imberio-at-disabled-card .imberio-at-del {
                order: 3 !important;
                height: 30px !important;
                min-height: 30px !important;
                min-width: 0 !important;
                width: auto !important;
                margin: 0 !important;
                padding: 0 11px !important;
                border-radius: 9px !important;
                font-size: 11px !important;
                font-weight: 700 !important;
            }
            html.imberio-route-modal-active[data-imberio-route-modal="addons"]:not(.imberio-rm-finishing) .route-container:last-child:not([${BG_ATTR}="1"]) > .route-content [class*="addon-container-"] [class*="uninstall-button-"]:hover {
                background: rgba(239, 68, 68, 0.2) !important;
                border-color: rgba(248, 113, 113, 0.45) !important;
                color: #fca5a5 !important;
            }
            html.imberio-route-modal-active[data-imberio-route-modal="addons"]:not(.imberio-rm-finishing) .route-container:last-child:not([${BG_ATTR}="1"]) > .route-content [class*="addon-container-"] .imberio-at-sw,
            html.imberio-route-modal-active[data-imberio-route-modal="addons"]:not(.imberio-rm-finishing) .route-container:last-child:not([${BG_ATTR}="1"]) > .route-content .imberio-at-disabled-card .imberio-at-sw {
                order: 4 !important;
                width: 38px !important;
                height: 22px !important;
                margin: 0 0 0 2px !important;
            }
            html.imberio-route-modal-active[data-imberio-route-modal="addons"]:not(.imberio-rm-finishing) .route-container:last-child:not([${BG_ATTR}="1"]) > .route-content [class*="addon-container-"] .imberio-at-sw::after,
            html.imberio-route-modal-active[data-imberio-route-modal="addons"]:not(.imberio-rm-finishing) .route-container:last-child:not([${BG_ATTR}="1"]) > .route-content .imberio-at-disabled-card .imberio-at-sw::after {
                width: 16px !important;
                height: 16px !important;
                top: 2px !important;
                left: 2px !important;
            }
            html.imberio-route-modal-active[data-imberio-route-modal="addons"]:not(.imberio-rm-finishing) .route-container:last-child:not([${BG_ATTR}="1"]) > .route-content [class*="addon-container-"] .imberio-at-sw.on::after,
            html.imberio-route-modal-active[data-imberio-route-modal="addons"]:not(.imberio-rm-finishing) .route-container:last-child:not([${BG_ATTR}="1"]) > .route-content .imberio-at-disabled-card .imberio-at-sw.on::after {
                transform: translateX(16px) !important;
            }
        `;
        document.head.appendChild(style);
    }

    // ========================================================================
    // CLOSE LIFECYCLE (ZERO-FLASH SEAMLESS HANDOFF)
    // ========================================================================
    function finalizeModalClose() {
        disconnectRoutesObserver();
        clearPluginsRetry();
        if (finishFallbackTimer) { clearTimeout(finishFallbackTimer); finishFallbackTimer = null; }
        if (popFallbackTimer) { clearTimeout(popFallbackTimer); popFallbackTimer = null; }
        if (scrollRestoreTimer) { clearTimeout(scrollRestoreTimer); scrollRestoreTimer = null; }
        scrollRestoreGen++;
        wasModalOpen = false;
        closingModal = false;
        finishingClose = false;
        currentRouteType = null;
        modalHashStack = [];
        sawPopInSession = false;
        lastModalHistoryLen = window.history.length;
        lastModalHistoryIdx = getCurrentHistoryIdx();

        if (!getModalRouteType(location.hash)) {
            if (location.hash) lastNonModalHash = location.hash;
            const idx = getCurrentHistoryIdx();
            if (idx !== null) lastNonModalHistoryIdx = idx;
        }

        removePersistentShell();
        syncStremioSyncVisibility(false);
        document.documentElement.classList.remove(
            "imberio-route-modal-active",
            "imberio-route-modal-closing",
            "imberio-rm-entering",
            "imberio-rm-live-bg",
            "imberio-rm-finishing",
            "imberio-rm-plugins-pending"
        );
        delete document.documentElement.dataset.imberioRouteModal;
        document.querySelectorAll(`.route-container[${BG_ATTR}="1"]`).forEach((el) => el.removeAttribute(BG_ATTR));
        document.querySelectorAll(`.route-container[${MODAL_ATTR}="1"]`).forEach((el) => el.removeAttribute(MODAL_ATTR));

        // If an ephemeral route clone (e.g. Detail Page) covered the transition, cross-fade it out smoothly once live route paints!
        const frozenEl = document.getElementById(FROZEN_BG_ID);
        if (frozenEl && frozenBgActive) {
            const isDetailReturn = /^#\/(detail|metadetails|search)\//i.test(location.hash || "");
            const settleMs = isDetailReturn ? 150 : 20;
            if (frozenBgFadeTimer) clearTimeout(frozenBgFadeTimer);
            frozenBgFadeTimer = setTimeout(() => {
                document.documentElement.classList.add("imberio-rm-frozen-fading");
                frozenBgFadeTimer = setTimeout(() => {
                    clearFrozenBg();
                }, 130);
            }, settleMs);
        } else {
            clearFrozenBg();
        }

        restoreUnderlyingScroll();
        requestAnimationFrame(restoreUnderlyingScroll);
    }

    function waitForModalUnmountThenFinalize(outgoingModalEl) {
        disconnectRoutesObserver();
        if (finishFallbackTimer) { clearTimeout(finishFallbackTimer); finishFallbackTimer = null; }

        const isGone = () => {
            const h = location.hash || "";
            if (getModalRouteType(h)) return false;
            // Stremio often REUSES the same .route-container DOM node when swapping Settings/Addons
            // back to Discover/Calendar/Library/Detail! So check EITHER unmounted OR swapped away from modal content.
            const stillHasModalContent = Boolean(
                outgoingModalEl &&
                outgoingModalEl.isConnected &&
                outgoingModalEl.querySelector('[class*="settings-content-"], [class*="addons-content-"]')
            );
            if (stillHasModalContent) return false;

            if (frozenBgActive) {
                const routes = document.querySelectorAll(".route-container");
                const last = routes.length ? routes[routes.length - 1] : null;
                if (!last) return false;
                if (/^#\/(detail|metadetails)\//i.test(h)) return Boolean(last.querySelector('[class*="details-"]'));
                if (/^#\/discover/i.test(h)) return Boolean(last.querySelector('[class*="discover-"], [class*="meta-items-"]'));
                if (/^#\/calendar/i.test(h)) return Boolean(last.querySelector('[class*="calendar-"]') || document.getElementById("tvtc-host"));
                if (/^#\/library/i.test(h)) return Boolean(last.querySelector('[class*="library-"], [class*="meta-items-"]'));
                if (/^#\/search/i.test(h)) return Boolean(last.querySelector('[class*="search-"]'));
                return true;
            }
            if (outgoingModalEl && !outgoingModalEl.isConnected) return true;
            const bg = document.querySelector(`.route-container[${BG_ATTR}="1"]`);
            const routes = document.querySelectorAll(".route-container");
            const last = routes.length ? routes[routes.length - 1] : null;
            return !bg || bg === last;
        };

        if (isGone()) {
            finalizeModalClose();
            return;
        }

        const routesRoot = document.querySelector(".routes-container") || document.body;
        if (routesRoot) {
            routesObserver = new MutationObserver(() => {
                if (!active) return;
                if (getModalRouteType(location.hash)) {
                    disconnectRoutesObserver();
                    return;
                }
                if (isGone()) {
                    finalizeModalClose();
                }
            });
            routesObserver.observe(routesRoot, { childList: true, subtree: frozenBgActive });
        }

        finishFallbackTimer = setTimeout(() => {
            finishFallbackTimer = null;
            if (!active) return;
            if (getModalRouteType(location.hash)) {
                // Prevent permanent finishingClose deadlock if user reopened a modal or history landed on a modal route
                disconnectRoutesObserver();
                finishingClose = false;
                closingModal = false;
                document.documentElement.classList.remove("imberio-rm-finishing", "imberio-route-modal-closing");
                syncState();
                return;
            }
            finalizeModalClose();
        }, frozenBgActive ? 650 : 220);
    }

    function closeRouteModal() {
        const curType = getModalRouteType(location.hash);
        if (!curType || closingModal) return;
        closingModal = true;
        saveTabScroll(curType);
        const outgoingModalEl = markActiveModalRoute() || document.querySelector(`.route-container:last-child:not([${BG_ATTR}="1"])`);
        document.documentElement.classList.add("imberio-route-modal-closing");

        if (closeTimer) clearTimeout(closeTimer);
        closeTimer = setTimeout(() => {
            closeTimer = null;
            if (!active || !getModalRouteType(location.hash)) {
                finalizeModalClose();
                return;
            }

            // Preserve #enhanced + live Plugins Shadow DOM before React unmounts Settings!
            if (curType === "settings" || curType === "plugins") {
                stashEnhancedDom();
            }

            finishingClose = true;
            document.documentElement.classList.add("imberio-rm-finishing");

            const target = getModalRouteType(lastNonModalHash) ? "#/" : lastNonModalHash || "#/";
            const curIdx = getCurrentHistoryIdx();
            let stepsBack = 0;
            if (lastNonModalHistoryIdx !== null && curIdx !== null && curIdx > lastNonModalHistoryIdx) {
                stepsBack = curIdx - lastNonModalHistoryIdx;
            } else if (modalHashStack.length > 0) {
                stepsBack = modalHashStack.length;
            }

            waitForModalUnmountThenFinalize(outgoingModalEl);

            if (stepsBack > 0 && stepsBack <= 40) {
                try {
                    window.history.go(-stepsBack);
                } catch {
                    location.hash = target;
                }
                if (popFallbackTimer) clearTimeout(popFallbackTimer);
                popFallbackTimer = setTimeout(() => {
                    popFallbackTimer = null;
                    if (active && finishingClose && getModalRouteType(location.hash)) {
                        location.hash = target;
                    }
                }, 140);
            } else {
                location.hash = target;
            }
        }, 195);
    }

    function syncLiveBgClass() {
        const live = ensureUnderlyingBgMarked();
        document.documentElement.classList.toggle("imberio-rm-live-bg", live);
        if (live) restoreUnderlyingScroll();
    }

    function syncState(fromPopstate = false) {
        if (!active) return;
        injectStyles();
        const currentHash = location.hash || "";
        const routeType = getModalRouteType(currentHash);
        if (routeType) {
            if (finishingClose) {
                return;
            }
            if (pendingOpenCleanupTimer) {
                clearTimeout(pendingOpenCleanupTimer);
                pendingOpenCleanupTimer = null;
            }

            if (routeType === "settings") {
                lastSettingsSubHash = currentHash || "#/settings";
            }

            const prevRouteType = currentRouteType;
            const isFreshOpen = !wasModalOpen;
            const curHistLen = window.history.length;
            const curHistIdx = getCurrentHistoryIdx();

            if (isFreshOpen) {
                modalHashStack = [currentHash];
                sawPopInSession = false;
                closeOpenStremioPortals();
            } else {
                const topHash = modalHashStack.length ? modalHashStack[modalHashStack.length - 1] : "";
                if (currentHash !== topHash) {
                    const recentForwardIntent = performance.now() - lastForwardIntentAt < 180;
                    const histIncreased = curHistLen > lastModalHistoryLen;
                    const idxDecreased = curHistIdx !== null && lastModalHistoryIdx !== null && curHistIdx < lastModalHistoryIdx;
                    const idxIncreased = curHistIdx !== null && lastModalHistoryIdx !== null && curHistIdx > lastModalHistoryIdx;
                    const idxUnchanged = curHistIdx !== null && lastModalHistoryIdx !== null && curHistIdx === lastModalHistoryIdx;

                    const isBackToPrev =
                        modalHashStack.length >= 2 &&
                        currentHash === modalHashStack[modalHashStack.length - 2] &&
                        (idxDecreased || (fromPopstate && !idxIncreased && !histIncreased && !recentForwardIntent));

                    const isReplaceNoOp =
                        idxUnchanged ||
                        (!idxIncreased && !idxDecreased && !histIncreased && !recentForwardIntent && !sawPopInSession && curHistLen < 50 && !isBackToPrev);

                    if (isBackToPrev) {
                        modalHashStack.pop();
                        sawPopInSession = true;
                    } else if (isReplaceNoOp) {
                        if (modalHashStack.length) {
                            modalHashStack[modalHashStack.length - 1] = currentHash;
                        } else {
                            modalHashStack.push(currentHash);
                        }
                    } else {
                        modalHashStack.push(currentHash);
                        if (modalHashStack.length > 40) modalHashStack.shift();
                    }
                }
            }
            lastModalHistoryLen = curHistLen;
            lastModalHistoryIdx = curHistIdx;

            currentRouteType = routeType;
            // Only restore saved scroll when entering modal or switching top-level tabs (NEVER on intra-Settings sub-tab switch!)
            const shouldRestoreTabScroll = isFreshOpen || routeType !== prevRouteType;
            pendingScrollRestoreTab = shouldRestoreTabScroll && savedTabScrolls[routeType] > 0 ? routeType : null;
            const myScrollGen = ++scrollRestoreGen;
            if (scrollRestoreTimer) { clearTimeout(scrollRestoreTimer); scrollRestoreTimer = null; }

            wasModalOpen = true;
            closingModal = false;
            disconnectRoutesObserver();
            if (closeTimer) { clearTimeout(closeTimer); closeTimer = null; }
            if (finishFallbackTimer) { clearTimeout(finishFallbackTimer); finishFallbackTimer = null; }
            document.documentElement.classList.remove("imberio-route-modal-closing", "imberio-rm-finishing");
            document.documentElement.classList.add("imberio-route-modal-active");
            document.documentElement.dataset.imberioRouteModal = routeType;
            syncStremioSyncVisibility(true);

            if (isFreshOpen) {
                document.documentElement.classList.add("imberio-rm-entering");
                if (enterTimer) clearTimeout(enterTimer);
                enterTimer = setTimeout(() => {
                    enterTimer = null;
                    document.documentElement.classList.remove("imberio-rm-entering");
                }, 360);
            }

            ensurePersistentShell();
            syncLiveBgClass();
            markActiveModalRoute();
            ensureModalHeader(routeType);

            if (routeType === "settings" || routeType === "plugins") {
                restoreEnhancedDom();
                if (routeType === "plugins") ensurePluginsMounted();
            } else {
                document.documentElement.classList.remove("imberio-rm-plugins-pending");
                clearPluginsRetry();
            }

            // Watch .routes-container so the exact microtask React mounts or swaps Settings/Addons,
            // we tag MODAL_ATTR, restore stashed #enhanced/Plugins immediately, and restore scroll once!
            const routesRoot = document.querySelector(".routes-container");
            if (routesRoot) {
                let routesSyncQueued = false;
                const runRoutesSync = () => {
                    routesSyncQueued = false;
                    if (!active || finishingClose) return;
                    const cur = getModalRouteType(location.hash);
                    if (!cur) return;
                    syncLiveBgClass();
                    markActiveModalRoute();
                    syncStremioSyncVisibility(true);
                    if (cur === "settings" || cur === "plugins") {
                        const root = findActiveModalRoot();
                        const content = root?.querySelector('[class*="settings-content-"]');
                        const needsRestore =
                            Boolean(content) &&
                            (!content.querySelector("#enhanced") ||
                                !content.querySelector("[data-enhanced-nav]") ||
                                (cur === "plugins" && !content.classList.contains("enhanced-open")));
                        if (needsRestore) {
                            restoreEnhancedDom();
                            if (cur === "plugins") ensurePluginsMounted();
                        }
                    }
                    if (pendingScrollRestoreTab === cur) {
                        restoreTabScroll(cur);
                    }
                };
                routesObserver = new MutationObserver(() => {
                    if (!active || finishingClose || routesSyncQueued) return;
                    routesSyncQueued = true;
                    Promise.resolve().then(runRoutesSync);
                });
                routesObserver.observe(routesRoot, { childList: true, subtree: true });
            }

            requestAnimationFrame(() => {
                if (!active || finishingClose || myScrollGen !== scrollRestoreGen) return;
                markActiveModalRoute();
                if (routeType === "settings" || routeType === "plugins") {
                    restoreEnhancedDom();
                    if (routeType === "plugins") ensurePluginsMounted();
                }
                restoreUnderlyingScroll();
                if (pendingScrollRestoreTab === routeType) {
                    restoreTabScroll(routeType);
                }
            });
            scrollRestoreTimer = setTimeout(() => {
                scrollRestoreTimer = null;
                if (!active || finishingClose || myScrollGen !== scrollRestoreGen) return;
                const cur = getModalRouteType(location.hash);
                if (cur) {
                    syncLiveBgClass();
                    markActiveModalRoute();
                    syncStremioSyncVisibility(true);
                    if (cur === "settings" || cur === "plugins") restoreEnhancedDom();
                    if (pendingScrollRestoreTab === cur) {
                        restoreTabScroll(cur);
                        pendingScrollRestoreTab = null;
                    }
                }
            }, 140);
        } else {
            // Leaving modal -> non-modal route
            clearPluginsRetry();
            if (wasModalOpen || finishingClose || document.documentElement.classList.contains("imberio-route-modal-active")) {
                const outgoing =
                    document.querySelector(`.route-container[${MODAL_ATTR}="1"]`) ||
                    document.querySelector(`.route-container:last-child:not([${BG_ATTR}="1"])`);
                if (currentRouteType === "settings" || currentRouteType === "plugins") {
                    saveTabScroll(currentRouteType);
                    stashEnhancedDom();
                }
                finishingClose = true;
                syncStremioSyncVisibility(false);
                document.documentElement.classList.add("imberio-rm-finishing");
                waitForModalUnmountThenFinalize(outgoing);
            } else {
                if (currentHash) lastNonModalHash = currentHash;
                const idx = getCurrentHistoryIdx();
                if (idx !== null) lastNonModalHistoryIdx = idx;
            }
        }
    }

    function handleNavigationEvent(fromPopstate) {
        if (!active || dispatchingNudge) return;
        const hash = location.hash || "";
        const now = performance.now();
        if (hash === lastProcessedHash && now - lastProcessedAt < 25) {
            return;
        }
        lastProcessedHash = hash;
        lastProcessedAt = now;
        syncState(fromPopstate);
    }

    function onHashChange() {
        handleNavigationEvent(false);
    }

    function onPopState() {
        handleNavigationEvent(true);
    }

    function onMouseDown(e) {
        if (!active || finishingClose || !document.documentElement.classList.contains("imberio-route-modal-active")) {
            downOnBackdrop = false;
            return;
        }
        const shell = document.getElementById(SHELL_HOST_ID);
        downOnBackdrop = Boolean(shell && e.target === shell);
    }

    function onClick(e) {
        if (!active) return;
        // Snapshot the underlying route right before opening the popup without blocking Stremio's native <a href>
        if (!getModalRouteType(location.hash)) {
            const targetEl = e.target;
            const link = targetEl && targetEl.closest ? targetEl.closest('a[href="#/addons"], a[href^="#/addons/"], a[href="#/settings"], a[href^="#/settings/"]') : null;
            const href = link ? link.getAttribute("href") || "" : "";
            if (link && href && getModalRouteType(href)) {
                if (location.hash) lastNonModalHash = location.hash;
                const idx = getCurrentHistoryIdx();
                if (idx !== null) lastNonModalHistoryIdx = idx;
                snapshotUnderlyingRoute();
                if (link.id === "imberio-menu-plugins") {
                    closeOpenStremioPortals();
                }
                if (pendingOpenCleanupTimer) clearTimeout(pendingOpenCleanupTimer);
                pendingOpenCleanupTimer = setTimeout(() => {
                    pendingOpenCleanupTimer = null;
                    if (active && !getModalRouteType(location.hash) && !wasModalOpen) {
                        document.querySelectorAll(`.route-container[${BG_ATTR}="1"]`).forEach((el) => el.removeAttribute(BG_ATTR));
                        clearFrozenBg();
                    }
                }, 450);
                return;
            }
        }

        if (finishingClose || !document.documentElement.classList.contains("imberio-route-modal-active")) return;
        // Concept 1 Addons Hub: click any 2-line clamped addon description to expand/collapse cleanly
        if (document.documentElement.dataset.imberioRouteModal === "addons") {
            const descEl = e.target && e.target.closest
                ? e.target.closest('[class*="addon-container-"] [class*="description-container-"], .imberio-at-disabled-card .imberio-at-desc')
                : null;
            if (descEl && !e.target.closest("a, button")) {
                descEl.classList.toggle("imberio-rm-desc-expanded");
                e.stopPropagation();
                return;
            }
        }
        // Track in-modal anchor clicks so forward navigation isn't mistaken for browser Back
        const modalLink = e.target && e.target.closest ? e.target.closest('a[href^="#/"]') : null;
        if (modalLink) {
            lastForwardIntentAt = performance.now();
        }
        if (hasOpenStremioInnerModal()) return;
        const shell = document.getElementById(SHELL_HOST_ID);
        if (downOnBackdrop && shell && e.target === shell) {
            e.preventDefault();
            e.stopPropagation();
            closeRouteModal();
        }
        downOnBackdrop = false;
    }

    function onKeyDown(e) {
        if (!active || finishingClose || e.key !== "Escape") return;
        if (e.defaultPrevented) return;
        if (!document.documentElement.classList.contains("imberio-route-modal-active")) return;
        if (hasOpenStremioInnerModal()) return;
        const el = getDeepActiveElement();
        if (el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.tagName === "SELECT" || el.isContentEditable)) {
            if (typeof el.blur === "function") el.blur();
            e.preventDefault();
            e.stopPropagation();
            return;
        }
        e.preventDefault();
        e.stopPropagation();
        closeRouteModal();
    }

    function onResize() {
        if (!active || !wasModalOpen) return;
        const host = document.getElementById(HEADER_HOST_ID);
        if (host?.shadowRoot && host.dataset.routeType) {
            positionHeaderMorphPill(host.shadowRoot, host.dataset.routeType, false);
        }
    }

    function onPrepareModalSwitch() {
        if (!active) return;
        if (finishingClose) {
            disconnectRoutesObserver();
            if (finishFallbackTimer) { clearTimeout(finishFallbackTimer); finishFallbackTimer = null; }
            finishingClose = false;
            closingModal = false;
            document.documentElement.classList.remove("imberio-rm-finishing", "imberio-route-modal-closing");
        }
        if (!getModalRouteType(location.hash)) {
            if (location.hash) lastNonModalHash = location.hash;
            const idx = getCurrentHistoryIdx();
            if (idx !== null) lastNonModalHistoryIdx = idx;
            snapshotUnderlyingRoute();
            if (pendingOpenCleanupTimer) clearTimeout(pendingOpenCleanupTimer);
            pendingOpenCleanupTimer = setTimeout(() => {
                pendingOpenCleanupTimer = null;
                if (active && !getModalRouteType(location.hash) && !wasModalOpen) {
                    document.querySelectorAll(`.route-container[${BG_ATTR}="1"]`).forEach((el) => el.removeAttribute(BG_ATTR));
                    clearFrozenBg();
                }
            }, 450);
        }
    }

    function onPluginsChanged(e) {
        if (e?.detail?.pluginName === "PopupPanels.plugin.js" && e.detail.loaded === false) {
            if (typeof window.__imberioPopupPanelsCleanup === "function") {
                window.__imberioPopupPanelsCleanup();
            }
        }
    }

    window.__imberioPopupPanelsEnabled = true;
    window.__imberioPopupPanelsCleanup = function () {
        active = false;
        wasModalOpen = false;
        closingModal = false;
        finishingClose = false;
        currentRouteType = null;
        modalHashStack = [];
        sawPopInSession = false;
        stashedEnhanced = null;
        clearTimers();
        disconnectRoutesObserver();
        window.__imberioPopupPanelsEnabled = false;
        window.removeEventListener("hashchange", onHashChange);
        window.removeEventListener("popstate", onPopState);
        window.removeEventListener("resize", onResize);
        window.removeEventListener("mousedown", onMouseDown, true);
        window.removeEventListener("click", onClick, true);
        window.removeEventListener("keydown", onKeyDown);
        window.removeEventListener("imberio:prepare-modal-switch", onPrepareModalSwitch);
        window.removeEventListener("imberio:plugins-changed", onPluginsChanged);
        removePersistentShell();
        clearFrozenBg();
        syncStremioSyncVisibility(false);
        const syncHost = document.getElementById("stremiosync-root");
        syncHost?.shadowRoot?.getElementById(SYNC_SHADOW_STYLE_ID)?.remove();
        document.getElementById(STYLE_ID)?.remove();
        document.documentElement.classList.remove(
            "imberio-route-modal-active",
            "imberio-route-modal-closing",
            "imberio-rm-entering",
            "imberio-rm-live-bg",
            "imberio-rm-finishing",
            "imberio-rm-plugins-pending"
        );
        delete document.documentElement.dataset.imberioRouteModal;
        document.querySelectorAll(`.route-container[${BG_ATTR}="1"]`).forEach((el) => el.removeAttribute(BG_ATTR));
        document.querySelectorAll(`.route-container[${MODAL_ATTR}="1"]`).forEach((el) => el.removeAttribute(MODAL_ATTR));
        try { window.dispatchEvent(new Event("imberio:popup-panels-changed")); } catch {}
    };

    if (!getModalRouteType(location.hash)) {
        if (location.hash) lastNonModalHash = location.hash;
        const idx = getCurrentHistoryIdx();
        if (idx !== null) lastNonModalHistoryIdx = idx;
    }
    syncState(false);

    window.addEventListener("hashchange", onHashChange);
    window.addEventListener("popstate", onPopState);
    window.addEventListener("resize", onResize);
    window.addEventListener("mousedown", onMouseDown, true);
    window.addEventListener("click", onClick, true);
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("imberio:prepare-modal-switch", onPrepareModalSwitch);
    window.addEventListener("imberio:plugins-changed", onPluginsChanged);
    window.dispatchEvent(new Event("imberio:popup-panels-changed"));
})();

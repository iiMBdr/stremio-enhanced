import { webFrame } from "electron";
import { getLogger } from "../../utils/logger";

const logger = getLogger("NavigationHistory");

const MAIN_WORLD_NAV_HISTORY_SCRIPT = `
(() => {
    if (window.__IMBERIO_NAV_HISTORY_INSTALLED__) return;
    window.__IMBERIO_NAV_HISTORY_INSTALLED__ = true;

    const MAX_STACK = 40;
    const navStack = [];
    const scrollByHash = new Map(); // normalizedHash -> { scrollTop, scrollerKind, ts }

    let lastHash = "";
    let lastHashAt = 0;
    let suppressNextHashPush = false;
    let activeRestore = null;
    let scrollSaveRaf = 0;

    function normalizeHash(raw) {
        const h = String(raw || "").trim();
        if (!h || h === "#" || h === "#/" || h.toLowerCase() === "#/board") return "#/";
        return h;
    }

    function isDetailHash(h) {
        return /^#\\/(?:detail|metadetails)(?:\\/|$)/i.test(h);
    }

    function isPlayerHash(h) {
        return /^#\\/player(?:\\/|$)/i.test(h);
    }

    function isPopupOverlayRoute(h) {
        if (!/^#\\/(?:settings|addons)(?:\\/|$)/i.test(h)) return false;
        return (
            Boolean(window.__imberioPopupPanelsEnabled) ||
            document.documentElement.classList.contains("imberio-route-modal-active") ||
            document.documentElement.classList.contains("imberio-rm-finishing")
        );
    }

    function isBrowseHash(h) {
        return !isDetailHash(h) && !isPlayerHash(h) && !isPopupOverlayRoute(h);
    }

    function isBareDiscoverHash(h) {
        return /^#\\/discover\\/?(?:\\?.*)?$/i.test(h);
    }

    function isVisibleElement(el) {
        if (!(el instanceof HTMLElement) || !el.isConnected) return false;
        const rect = el.getBoundingClientRect();
        if (rect.width < 120 || rect.height < 120) return false;
        const cs = window.getComputedStyle(el);
        return cs.display !== "none" && cs.visibility !== "hidden" && cs.opacity !== "0";
    }

    function findPrimaryScrollerForHash(hash) {
        const low = hash.toLowerCase();
        const selectors = [];
        if (low.startsWith("#/discover")) {
            selectors.push(
                '[data-imberio-dsf-grid="1"]',
                '[class*="discover-"] [class*="meta-items-container-"]:not([data-imberio-dsf-hidden="1"])',
                '[class*="meta-items-container-"]:not([data-imberio-dsf-hidden="1"])'
            );
        } else if (low.startsWith("#/library") || low.startsWith("#/continuewatching")) {
            selectors.push(
                '[class*="library-"] [class*="meta-items-container-"]',
                '[class*="library-content-"]',
                '[class*="meta-items-container-"]'
            );
        } else if (low === "#/" || low === "#/board") {
            selectors.push('[class*="board-content-"]:not([class*="board-content-container-"])');
        } else if (low.startsWith("#/search")) {
            selectors.push('[class*="search-content-"]', '[class*="search-"] [class*="meta-items-container-"]');
        } else if (low.startsWith("#/downloads")) {
            selectors.push('[class*="downloads-"] [class*="content-"]');
        }

        for (const sel of selectors) {
            const list = Array.from(document.querySelectorAll(sel));
            for (let i = list.length - 1; i >= 0; i--) {
                const el = list[i];
                if (isVisibleElement(el)) return { el, kind: sel };
            }
        }
        return null;
    }

    function captureCurrentScroll(explicitEl) {
        if (activeRestore) return;
        const cur = normalizeHash(window.location.hash);
        if (!isBrowseHash(cur)) return;

        let targetEl = null;
        let kind = "";
        if (explicitEl instanceof HTMLElement && isVisibleElement(explicitEl)) {
            const cls = typeof explicitEl.className === "string" ? explicitEl.className : "";
            const isKnown =
                explicitEl.getAttribute("data-imberio-dsf-grid") === "1" ||
                /meta-items-container-|board-content-|library-content-|search-content-/i.test(cls);
            if (isKnown && !/board-content-container-/i.test(cls)) {
                targetEl = explicitEl;
                kind = explicitEl.getAttribute("data-imberio-dsf-grid") === "1" ? '[data-imberio-dsf-grid="1"]' : cls;
            }
        }
        if (!targetEl) {
            const found = findPrimaryScrollerForHash(cur);
            if (found) {
                targetEl = found.el;
                kind = found.kind;
            }
        }
        if (!targetEl) return;
        const top = Math.max(0, Math.round(targetEl.scrollTop || 0));
        scrollByHash.set(cur, { scrollTop: top, scrollerKind: kind, ts: Date.now() });
    }

    function cancelActiveRestore() {
        if (!activeRestore) return;
        if (activeRestore.timer) clearTimeout(activeRestore.timer);
        if (activeRestore.interval) clearInterval(activeRestore.interval);
        if (activeRestore.observer) {
            try { activeRestore.observer.disconnect(); } catch {}
        }
        activeRestore = null;
    }

    function startScrollRestore(targetHash, snap) {
        cancelActiveRestore();
        if (!snap || !Number.isFinite(snap.scrollTop) || snap.scrollTop <= 2) return;
        // TVTimeCalendar handles its own Shadow DOM scroll & friend profile restoration cleanly
        if (/^#\\/calendar(?:\\/|$|\\?)/i.test(targetHash)) return;

        const targetTop = snap.scrollTop;
        const startedAt = Date.now();
        let settledSince = 0;

        const ctx = {
            hash: targetHash,
            targetTop,
            timer: 0,
            interval: 0,
            observer: null,
        };
        activeRestore = ctx;

        const attempt = () => {
            if (activeRestore !== ctx) return;
            if (normalizeHash(window.location.hash) !== targetHash) {
                cancelActiveRestore();
                return;
            }
            if (Date.now() - startedAt > 3600) {
                cancelActiveRestore();
                return;
            }

            const found = findPrimaryScrollerForHash(targetHash);
            if (!found) return;
            const el = found.el;
            const maxScroll = Math.max(0, el.scrollHeight - el.clientHeight);
            if (maxScroll <= 0) return;

            if (maxScroll >= targetTop - 4) {
                if (Math.abs(el.scrollTop - targetTop) > 3) {
                    el.scrollTop = targetTop;
                    settledSince = 0;
                } else {
                    if (!settledSince) settledSince = Date.now();
                    else if (Date.now() - settledSince >= 280) {
                        cancelActiveRestore();
                    }
                }
            } else {
                // Content is still loading more infinite-scroll pages (e.g. Discover page 2/3).
                // Nudging to bottom triggers Stremio's native infinite-scroll loader!
                if (el.scrollTop < maxScroll - 4) {
                    el.scrollTop = maxScroll;
                    try { el.dispatchEvent(new Event("scroll")); } catch {}
                }
                settledSince = 0;
            }
        };

        requestAnimationFrame(() => {
            attempt();
            requestAnimationFrame(attempt);
        });
        ctx.interval = setInterval(attempt, 90);
        ctx.timer = setTimeout(() => cancelActiveRestore(), 3700);
        if (document.body) {
            ctx.observer = new MutationObserver(() => attempt());
            ctx.observer.observe(document.body, { childList: true, subtree: true });
        }
    }

    function recordCurrentRoute() {
        const cur = normalizeHash(window.location.hash);
        const now = Date.now();

        if (suppressNextHashPush) {
            suppressNextHashPush = false;
            lastHash = cur;
            lastHashAt = now;
            return;
        }

        if (isPopupOverlayRoute(cur)) {
            return;
        }

        // If user triggered native browser back/popstate back to the previous stack entry
        if (navStack.length >= 2 && navStack[navStack.length - 2] === cur) {
            navStack.pop();
            lastHash = cur;
            lastHashAt = now;
            const snap = scrollByHash.get(cur);
            if (snap && snap.scrollTop > 0) startScrollRestore(cur, snap);
            return;
        }

        // If DiscoverSeriesNew redirected bare #/discover -> #/discover/.../series/year right away,
        // replace the bare entry so Back never bounces into a redirect loop!
        if (
            navStack.length >= 1 &&
            isBareDiscoverHash(navStack[navStack.length - 1]) &&
            /^#\\/discover\\/.+/i.test(cur) &&
            now - lastHashAt < 900
        ) {
            navStack[navStack.length - 1] = cur;
            lastHash = cur;
            lastHashAt = now;
            return;
        }

        if (navStack[navStack.length - 1] !== cur) {
            navStack.push(cur);
            if (navStack.length > MAX_STACK) {
                navStack.splice(0, navStack.length - MAX_STACK);
            }
        }
        lastHash = cur;
        lastHashAt = now;
    }

    function goBackFromDetail() {
        const cur = normalizeHash(window.location.hash);
        if (!isDetailHash(cur)) return false;

        // Ensure top reflects current route, then pop it to find the real previous route
        while (navStack.length > 0 && navStack[navStack.length - 1] === cur) {
            navStack.pop();
        }
        if (navStack.length === 0) return false;

        const targetHash = navStack[navStack.length - 1];
        if (!targetHash || targetHash === cur) return false;

        const snap = scrollByHash.get(targetHash) || null;
        suppressNextHashPush = true;
        window.location.hash = targetHash;
        if (snap && snap.scrollTop > 0) {
            startScrollRestore(targetHash, snap);
        }
        return true;
    }

    function isBackButtonClickTarget(target) {
        if (!(target instanceof Element)) return false;
        if (target.closest('[class*="back-button-container-"]')) return true;
        const floatBtn = target.closest('[class*="floating-nav-"] [class*="round-"][class*="brand-"]');
        if (floatBtn && floatBtn.getAttribute("aria-label")) return true;
        return false;
    }

    function isEditableTarget(el) {
        if (!(el instanceof HTMLElement)) return false;
        const tag = el.tagName;
        return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || el.isContentEditable;
    }

    // Initialize stack with landing route
    lastHash = normalizeHash(window.location.hash);
    lastHashAt = Date.now();
    navStack.push(lastHash);

    // 1. Track scroll positions continuously on browse tabs (passive, rAF-throttled)
    document.addEventListener(
        "scroll",
        (e) => {
            if (activeRestore) return;
            const target = e.target;
            if (scrollSaveRaf) return;
            scrollSaveRaf = requestAnimationFrame(() => {
                scrollSaveRaf = 0;
                captureCurrentScroll(target instanceof HTMLElement ? target : null);
            });
        },
        true
    );

    // 2. Capture exact scroll right before clicking any card/link & cancel restore on user interaction
    document.addEventListener(
        "pointerdown",
        () => {
            if (activeRestore) cancelActiveRestore();
            captureCurrentScroll(null);
        },
        true
    );
    document.addEventListener("wheel", () => { if (activeRestore) cancelActiveRestore(); }, { capture: true, passive: true });
    document.addEventListener("touchstart", () => { if (activeRestore) cancelActiveRestore(); }, { capture: true, passive: true });
    document.addEventListener(
        "keydown",
        (e) => {
            if (activeRestore && /^(ArrowUp|ArrowDown|PageUp|PageDown|Home|End|Space)$/.test(e.code)) {
                cancelActiveRestore();
            }
            if (e.altKey && !e.ctrlKey && !e.shiftKey && !e.metaKey && e.key === "ArrowLeft") {
                if (isEditableTarget(e.target)) return;
                if (goBackFromDetail()) {
                    e.preventDefault();
                    e.stopPropagation();
                    e.stopImmediatePropagation();
                }
            }
        },
        true
    );

    // 3. Intercept Stremio's Back button click on Detail pages so it returns to exact previous tab & scroll
    document.addEventListener(
        "click",
        (e) => {
            if (e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
            if (!isDetailHash(normalizeHash(window.location.hash))) return;
            if (
                document.documentElement.classList.contains("imberio-route-modal-active") &&
                e.target instanceof Element &&
                e.target.closest("#imberio-route-modal-host")
            ) {
                return;
            }
            if (!isBackButtonClickTarget(e.target)) return;
            if (goBackFromDetail()) {
                e.preventDefault();
                e.stopPropagation();
                e.stopImmediatePropagation();
            }
        },
        true
    );

    // 4. Support mouse side Back button (button === 3) on Detail pages
    window.addEventListener(
        "mouseup",
        (e) => {
            if (e.button !== 3) return;
            if (goBackFromDetail()) {
                e.preventDefault();
                e.stopPropagation();
                e.stopImmediatePropagation();
            }
        },
        true
    );

    // 5. Track every route change
    window.addEventListener("hashchange", recordCurrentRoute, true);

    window.__imberioNavHistory = {
        goBack: goBackFromDetail,
        getStack: () => navStack.slice(),
        getSavedScroll: (hash) => scrollByHash.get(normalizeHash(hash || window.location.hash)) || null,
        captureScroll: () => captureCurrentScroll(null),
    };
})();
`;

let installed = false;

export function setupNavigationHistory(): void {
    if (installed) return;
    installed = true;
    if (!webFrame || typeof webFrame.executeJavaScript !== "function") return;
    webFrame.executeJavaScript(MAIN_WORLD_NAV_HISTORY_SCRIPT).catch((err) => {
        logger.warn(`Failed to install navigation history bridge: ${err instanceof Error ? err.message : String(err)}`);
    });
}

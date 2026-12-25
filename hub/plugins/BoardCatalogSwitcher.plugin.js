/**
 * @name Board Catalog Switcher
 * @description Adds native Stremio < > arrows right next to the Home Series & Movie row titles to switch between New, Popular, and Featured using Stremio's own native cards (defaults to New).
 * @version 1.1.4
 * @author iiMBdr
 * @default false
 * @changelog Locked every cloned poster card to the exact uniform pixel width of Stremio's native cards (works seamlessly with PosterSize and every theme) with uniform 2:3 poster aspect ratio.
 * @updateUrl https://raw.githubusercontent.com/iiMBdr/stremio-enhanced/beta/hub/plugins/BoardCatalogSwitcher.plugin.js
 */

(function () {
    "use strict";

    const PLUGIN_ID = "BoardCatalogSwitcher.plugin.js";
    const STYLE_ID = "imberio-bcs-native-css";
    const CINEMETA_BASE = "https://v3-cinemeta.strem.io";
    const CINEMETA_MANIFEST_ENC = encodeURIComponent(`${CINEMETA_BASE}/manifest.json`);

    if (typeof window.__imberioBcsCleanup === "function") {
        try { window.__imberioBcsCleanup(); } catch {}
    }

    // Order: New (default, index 0) -> Popular (index 1) -> Featured (index 2)
    const MODES = [
        { id: "year", label: "New" },
        { id: "top", label: "Popular" },
        { id: "imdbRating", label: "Featured" },
    ];

    // Stremio-native minimal chevron SVGs (same weight & style as Stremio's "See All >")
    const CHEV_LEFT = `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="m15 18-6-6 6-6"/></svg>`;
    const CHEV_RIGHT = `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="m9 18 6-6-6-6"/></svg>`;

    let alive = true;
    let syncTimer = null;

    // Default ALWAYS starts on "New" (index 0)
    const modeIdx = {
        series: 0,
        movie: 0,
    };

    const catalogCache = new Map(); // "type:modeId" -> { ts, loading, metas }
    const attachedRows = {
        series: null, // { rowEl, titleEl, seeAllEl, itemsContainer, origSeeAllHref, controlsEl }
        movie: null,
    };

    function isBoardRoute() {
        const h = (location.hash || "").split("?")[0].toLowerCase();
        return h === "" || h === "#" || h === "#/" || h === "#/board";
    }

    function ensureStyle() {
        if (document.getElementById(STYLE_ID)) return;
        const st = document.createElement("style");
        st.id = STYLE_ID;
        st.textContent = `
            [data-imberio-bcs-custom="1"] > :not([data-imberio-bcs-clone="1"]),
            [data-imberio-bcs-orig="1"],
            [data-imberio-bcs-orig-nav="1"] {
                display: none !important;
            }
            [data-imberio-bcs-custom="1"] {
                display: flex !important;
                flex-direction: row !important;
                flex-wrap: nowrap !important;
                align-items: flex-start !important;
                gap: var(--bcs-card-gap, 16px) !important;
                overflow-x: auto !important;
                overflow-y: hidden !important;
                scroll-behavior: smooth !important;
                scrollbar-width: none !important;
                max-width: 100% !important;
            }
            [data-imberio-bcs-custom="1"]::-webkit-scrollbar {
                display: none !important;
            }
            [data-imberio-bcs-custom="1"] > [data-imberio-bcs-clone="1"] {
                flex: 0 0 var(--bcs-card-w, 170px) !important;
                width: var(--bcs-card-w, 170px) !important;
                min-width: var(--bcs-card-w, 170px) !important;
                max-width: var(--bcs-card-w, 170px) !important;
            }
            [data-imberio-bcs-custom="1"] > [data-imberio-bcs-clone="1"] img {
                width: 100% !important;
                aspect-ratio: 2 / 3 !important;
                object-fit: cover !important;
            }
            .imberio-bcs-scroll-nav {
                display: inline-flex;
                align-items: center;
                gap: 6px;
                margin-right: 10px;
                flex: none;
            }
            .imberio-bcs-scroll-btn {
                width: 30px;
                height: 30px;
                padding: 0;
                border-radius: 50%;
                border: 0;
                background: rgba(255, 255, 255, 0.08);
                color: rgba(255, 255, 255, 0.82);
                display: inline-flex;
                align-items: center;
                justify-content: center;
                cursor: pointer;
                transition: background 0.14s ease, color 0.14s ease, opacity 0.14s ease;
                outline: none;
            }
            .imberio-bcs-scroll-btn:hover:not(:disabled) {
                background: rgba(255, 255, 255, 0.18);
                color: #ffffff;
            }
            .imberio-bcs-scroll-btn:disabled {
                opacity: 0.28;
                cursor: default;
            }
            .imberio-bcs-scroll-btn svg {
                width: 15px;
                height: 15px;
                display: block;
                pointer-events: none;
            }
            .imberio-bcs-arrows {
                display: inline-flex;
                align-items: center;
                gap: 4px;
                margin-left: 8px;
                vertical-align: middle;
                flex: none;
            }
            .imberio-bcs-arrow {
                width: 28px;
                height: 28px;
                padding: 0;
                border-radius: 50%;
                border: 0;
                background: rgba(255, 255, 255, 0.08);
                color: rgba(255, 255, 255, 0.78);
                display: inline-flex;
                align-items: center;
                justify-content: center;
                cursor: pointer;
                transition: background 0.14s ease, color 0.14s ease, transform 0.1s ease;
                outline: none;
            }
            .imberio-bcs-arrow:hover {
                background: rgba(255, 255, 255, 0.18);
                color: #ffffff;
            }
            .imberio-bcs-arrow:active {
                transform: scale(0.92);
            }
            .imberio-bcs-arrow svg {
                width: 15px;
                height: 15px;
                display: block;
                pointer-events: none;
            }
        `;
        document.head.appendChild(st);
    }

    function getWatchedImdbSet() {
        const set = new Set();
        try {
            const raw = localStorage.getItem("library_recent");
            if (!raw) return set;
            const parsed = JSON.parse(raw);
            const list = Array.isArray(parsed?.items)
                ? parsed.items
                : parsed?.items && typeof parsed.items === "object"
                  ? Object.values(parsed.items)
                  : [];
            for (const it of list) {
                if (!it || !it._id || it.removed) continue;
                const st = it.state || {};
                if (st.flaggedWatched || Number(st.timesWatched || 0) > 0) {
                    set.add(String(it._id));
                }
            }
        } catch {}
        return set;
    }

    function isVisible(el) {
        if (!el || !el.isConnected) return false;
        const rect = el.getBoundingClientRect();
        if (rect.width === 0 && rect.height === 0) return false;
        const cs = window.getComputedStyle(el);
        return cs.display !== "none" && cs.visibility !== "hidden" && cs.opacity !== "0";
    }

    function findRowByType(type) {
        const typeRe = type === "series"
            ? /^(?:popular|new|featured)\s*[-–—]\s*series$/i
            : /^(?:popular|new|featured)\s*[-–—]\s*movies?$/i;

        // Walk all leaf/heading elements inside the active route to find exact "Popular - Series" / "Popular - Movie" title
        const root = document.querySelector(".route-container:last-child") || document.body;
        const candidates = root.querySelectorAll('div, span, h1, h2, h3, p');
        for (const el of candidates) {
            if (el.closest(".imberio-bcs-arrows")) continue;
            // Must be a leaf-ish text container (no nested block children except our own arrows)
            const hasOtherChildren = Array.from(el.children).some((c) => !c.classList.contains("imberio-bcs-arrows"));
            if (hasOtherChildren) continue;
            const ownText = Array.from(el.childNodes)
                .filter((n) => n.nodeType === Node.TEXT_NODE)
                .map((n) => n.textContent || "")
                .join("")
                .trim();
            if (!typeRe.test(ownText)) continue;
            if (!isVisible(el)) continue;

            // Climb up to find the row container that holds BOTH this title and the poster cards
            let rowEl = el.parentElement;
            let itemsContainer = null;
            let seeAllEl = null;
            for (let depth = 0; depth < 7 && rowEl && rowEl !== document.body; depth++, rowEl = rowEl.parentElement) {
                const cards = rowEl.querySelectorAll('a[href^="#/detail/"]');
                if (cards.length >= 2) {
                    // Exact Lowest Common Ancestor of cards[0] and cards[1] = the REAL horizontal meta-items-container!
                    let lca = cards[0].parentElement;
                    while (lca && !lca.contains(cards[1])) {
                        lca = lca.parentElement;
                    }
                    if (lca && rowEl.contains(lca)) {
                        itemsContainer = lca;
                        seeAllEl = rowEl.querySelector('a[href^="#/discover/"]');
                        break;
                    }
                }
            }
            if (rowEl && itemsContainer) {
                return { rowEl, titleEl: el, seeAllEl, itemsContainer };
            }
        }
        return null;
    }

    function getSeeAllHref(type, modeId, origHref) {
        if (modeId === "top" && origHref) return origHref;
        if (modeId === "year") {
            const yr = String(new Date().getFullYear());
            return `#/discover/${CINEMETA_MANIFEST_ENC}/${type}/year?genre=${encodeURIComponent(yr)}`;
        }
        return `#/discover/${CINEMETA_MANIFEST_ENC}/${type}/${encodeURIComponent(modeId)}`;
    }

    async function fetchCatalog(type, modeId) {
        const key = `${type}:${modeId}`;
        const cached = catalogCache.get(key);
        if (cached && !cached.loading && Date.now() - cached.ts < 15 * 60 * 1000 && cached.metas.length) {
            return cached.metas;
        }
        if (cached?.loading) return cached.metas || [];

        const entry = { ts: Date.now(), loading: true, metas: cached?.metas || [] };
        catalogCache.set(key, entry);
        try {
            const resp = await fetch(`${CINEMETA_BASE}/catalog/${type}/${encodeURIComponent(modeId)}.json`);
            if (resp.ok) {
                const data = await resp.json();
                entry.metas = Array.isArray(data?.metas) ? data.metas.slice(0, 50) : [];
                entry.ts = Date.now();
            }
        } catch {}
        entry.loading = false;
        catalogCache.set(key, entry);
        return entry.metas;
    }

    function setTitleText(titleEl, newText) {
        // Update ONLY the text node inside Stremio's native title element (leaving our arrows untouched)
        for (const n of Array.from(titleEl.childNodes)) {
            if (n.nodeType === Node.TEXT_NODE && (n.textContent || "").trim()) {
                if (n.textContent.trim() !== newText) n.textContent = newText;
                return;
            }
        }
        titleEl.insertBefore(document.createTextNode(newText), titleEl.firstChild);
    }

    function cloneNativeCard(templateCard, meta, type, watchedSet) {
        const card = templateCard.cloneNode(true);
        card.removeAttribute("data-imberio-bcs-orig");
        card.setAttribute("data-imberio-bcs-clone", "1");

        const id = meta.imdb_id || meta.id || "";
        const href = `#/detail/${type}/${encodeURIComponent(id)}`;
        const title = meta.name || id;
        const poster = meta.poster || (/^tt\d+$/i.test(id) ? `https://images.metahub.space/poster/medium/${id}/img` : "");

        if (card.tagName === "A") {
            card.setAttribute("href", href);
        }
        card.querySelectorAll("a[href]").forEach((a) => {
            a.setAttribute("href", href);
            a.setAttribute("title", title);
        });
        card.setAttribute("title", title);

        // Update poster image
        const img = card.querySelector("img");
        if (img && poster) {
            img.removeAttribute("srcset");
            img.src = poster;
            img.alt = title;
        }

        // Update title label inside Stremio's own native card markup
        const titleNode =
            card.querySelector('[class*="title-label-"]') ||
            card.querySelector('[class*="title-bar-container-"] div') ||
            card.querySelector('[class*="title-"]');
        if (titleNode) {
            titleNode.textContent = title;
        }

        // Sync watched checkmark badge if present in template
        card.querySelectorAll('[class*="watched-icon-"], [class*="watched-badge-"]').forEach((watchedEl) => {
            watchedEl.style.display = watchedSet.has(id) ? "" : "none";
        });

        card.addEventListener("click", (e) => {
            e.preventDefault();
            e.stopPropagation();
            location.hash = href;
        });

        return card;
    }

    function syncCustomScrollArrows(info, isCustomMode) {
        if (!info || !info.seeAllEl || !info.seeAllEl.parentElement) return;
        const headerRightParent = info.seeAllEl.parentElement;

        // Find Stremio's native scroll arrow buttons sitting beside See All
        const nativeNavBtns = Array.from(headerRightParent.children).filter(
            (el) =>
                el !== info.seeAllEl &&
                !el.classList.contains("imberio-bcs-scroll-nav") &&
                !el.contains(info.titleEl) &&
                !el.classList.contains("imberio-bcs-arrows") &&
                Boolean(el.querySelector("svg"))
        );

        if (!isCustomMode) {
            nativeNavBtns.forEach((el) => el.removeAttribute("data-imberio-bcs-orig-nav"));
            info.scrollNavEl?.remove();
            info.scrollNavEl = null;
            return;
        }

        nativeNavBtns.forEach((el) => el.setAttribute("data-imberio-bcs-orig-nav", "1"));

        if (!info.scrollNavEl || !info.scrollNavEl.isConnected) {
            const nav = document.createElement("span");
            nav.className = "imberio-bcs-scroll-nav";
            nav.innerHTML = `
                <button type="button" class="imberio-bcs-scroll-btn" data-bcs-scroll="-1" aria-label="Scroll left">${CHEV_LEFT}</button>
                <button type="button" class="imberio-bcs-scroll-btn" data-bcs-scroll="1" aria-label="Scroll right">${CHEV_RIGHT}</button>
            `;
            const updateDisabled = () => {
                const c = info.itemsContainer;
                const prevBtn = nav.querySelector('[data-bcs-scroll="-1"]');
                const nextBtn = nav.querySelector('[data-bcs-scroll="1"]');
                if (prevBtn) prevBtn.disabled = c.scrollLeft <= 4;
                if (nextBtn) nextBtn.disabled = c.scrollLeft + c.clientWidth >= c.scrollWidth - 8;
            };
            nav.querySelectorAll("[data-bcs-scroll]").forEach((btn) => {
                btn.addEventListener("click", (e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    const dir = Number(btn.getAttribute("data-bcs-scroll") || 1);
                    const c = info.itemsContainer;
                    const step = Math.max(360, Math.round(c.clientWidth * 0.82));
                    c.scrollBy({ left: dir * step, behavior: "smooth" });
                    setTimeout(updateDisabled, 350);
                });
            });
            info.itemsContainer.addEventListener("scroll", updateDisabled, { passive: true });
            info.seeAllEl.insertAdjacentElement("beforebegin", nav);
            info.scrollNavEl = nav;
            setTimeout(updateDisabled, 120);
        }
    }

    async function applyRowMode(type) {
        if (!alive) return;
        const info = attachedRows[type];
        if (!info || !info.rowEl.isConnected || !info.itemsContainer.isConnected) return;

        const idx = modeIdx[type];
        const mode = MODES[idx] || MODES[0];
        const typeLabel = type === "series" ? "Series" : "Movie";

        // 1. Update native title text
        setTitleText(info.titleEl, `${mode.label} - ${typeLabel}`);

        // 2. Render ONLY the needed native arrows right beside the title:
        //    - Left arrow (<) only if idx > 0
        //    - Right arrow (>) only if idx < MODES.length - 1
        if (info.controlsEl) {
            const prevMode = idx > 0 ? MODES[idx - 1] : null;
            const nextMode = idx < MODES.length - 1 ? MODES[idx + 1] : null;
            info.controlsEl.innerHTML = `
                ${prevMode ? `<button type="button" class="imberio-bcs-arrow" data-bcs-dir="-1" title="${prevMode.label} - ${typeLabel}" aria-label="${prevMode.label}">${CHEV_LEFT}</button>` : ""}
                ${nextMode ? `<button type="button" class="imberio-bcs-arrow" data-bcs-dir="1" title="${nextMode.label} - ${typeLabel}" aria-label="${nextMode.label}">${CHEV_RIGHT}</button>` : ""}
            `;
            info.controlsEl.querySelectorAll("[data-bcs-dir]").forEach((btn) => {
                btn.addEventListener("click", (e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    const dir = Number(btn.getAttribute("data-bcs-dir") || 0);
                    const nextIdx = Math.max(0, Math.min(MODES.length - 1, modeIdx[type] + dir));
                    if (nextIdx !== modeIdx[type]) {
                        modeIdx[type] = nextIdx;
                        void applyRowMode(type);
                    }
                });
            });
        }

        // 3. Update native "See All >" link to match active catalog
        if (info.seeAllEl) {
            info.seeAllEl.setAttribute("href", getSeeAllHref(type, mode.id, info.origSeeAllHref));
        }

        const container = info.itemsContainer;
        // Remove any previous cloned cards
        container.querySelectorAll('[data-imberio-bcs-clone="1"]').forEach((el) => el.remove());

        const origCards = Array.from(container.children).filter((el) => el.getAttribute("data-imberio-bcs-clone") !== "1");

        // 4. If mode is "Popular" (top), simply reveal Stremio's own untouched original cards!
        if (mode.id === "top") {
            container.removeAttribute("data-imberio-bcs-custom");
            origCards.forEach((el) => el.removeAttribute("data-imberio-bcs-orig"));
            syncCustomScrollArrows(info, false);
            container.scrollLeft = 0;
            return;
        }

        // 5. For "New" (year) or "Featured" (imdbRating), fetch from Cinemeta and clone Stremio's own native card!
        const templateCard = origCards.find((el) => el.tagName === "A" || el.querySelector('a[href^="#/detail/"]')) || origCards[0];
        if (!templateCard) return;

        // Measure Stremio's exact native card width (respects PosterSize & zoom!) BEFORE hiding original cards
        if (!info.cardWidth || info.cardWidth < 80) {
            const rectW = Math.round(templateCard.getBoundingClientRect().width);
            if (rectW >= 80 && rectW <= 420) info.cardWidth = rectW;
            const cs = window.getComputedStyle(container);
            const gapPx = parseFloat(cs.columnGap || cs.gap || "16");
            if (Number.isFinite(gapPx) && gapPx >= 4 && gapPx <= 48) info.cardGap = Math.round(gapPx);
        }

        const targetModeId = mode.id;
        const metas = await fetchCatalog(type, targetModeId);
        if (!alive) return;
        // Ensure mode didn't change while fetching
        if (MODES[modeIdx[type]]?.id !== targetModeId) return;
        if (!container.isConnected || !metas.length) return;

        // Re-clean in case of concurrent call
        container.querySelectorAll('[data-imberio-bcs-clone="1"]').forEach((el) => el.remove());
        container.style.setProperty("--bcs-card-w", `${info.cardWidth || 170}px`);
        container.style.setProperty("--bcs-card-gap", `${info.cardGap || 16}px`);
        container.setAttribute("data-imberio-bcs-custom", "1");
        const currentOrig = Array.from(container.children).filter((el) => el.getAttribute("data-imberio-bcs-clone") !== "1");
        currentOrig.forEach((el) => el.setAttribute("data-imberio-bcs-orig", "1"));

        const watchedSet = getWatchedImdbSet();
        const frag = document.createDocumentFragment();
        for (const m of metas) {
            const id = m?.imdb_id || m?.id;
            if (!id) continue;
            frag.appendChild(cloneNativeCard(templateCard, m, type, watchedSet));
        }
        container.appendChild(frag);
        container.scrollLeft = 0;
        syncCustomScrollArrows(info, true);
    }

    function attachRow(type) {
        const found = findRowByType(type);
        if (!found) return;

        const prev = attachedRows[type];
        if (prev && prev.rowEl === found.rowEl && prev.controlsEl?.isConnected) {
            return;
        }

        const controlsEl = document.createElement("span");
        controlsEl.className = "imberio-bcs-arrows";
        // Place arrows directly next to the native title text
        found.titleEl.style.display = "inline-flex";
        found.titleEl.style.alignItems = "center";
        found.titleEl.appendChild(controlsEl);

        attachedRows[type] = {
            rowEl: found.rowEl,
            titleEl: found.titleEl,
            seeAllEl: found.seeAllEl,
            itemsContainer: found.itemsContainer,
            origSeeAllHref: found.seeAllEl ? found.seeAllEl.getAttribute("href") || "" : "",
            controlsEl,
            scrollNavEl: null,
        };

        void applyRowMode(type);
    }

    function syncBoard() {
        if (!alive) return;
        ensureStyle();
        if (!isBoardRoute()) return;
        attachRow("series");
        attachRow("movie");
    }

    function scheduleSync() {
        if (!alive || syncTimer) return;
        syncTimer = setTimeout(() => {
            syncTimer = null;
            syncBoard();
        }, 180);
    }

    const observer = new MutationObserver(() => {
        if (!alive || !isBoardRoute()) return;
        const needSeries = !attachedRows.series?.rowEl?.isConnected || !attachedRows.series?.controlsEl?.isConnected;
        const needMovie = !attachedRows.movie?.rowEl?.isConnected || !attachedRows.movie?.controlsEl?.isConnected;
        if (needSeries || needMovie) {
            scheduleSync();
        }
    });

    function onPluginsChanged(e) {
        if (e?.detail?.pluginName === PLUGIN_ID && e.detail.loaded === false) {
            cleanup();
        }
    }

    function cleanup() {
        alive = false;
        if (syncTimer) { clearTimeout(syncTimer); syncTimer = null; }
        observer.disconnect();
        window.removeEventListener("hashchange", scheduleSync);
        window.removeEventListener("imberio:plugins-changed", onPluginsChanged);

        (["series", "movie"]).forEach((type) => {
            const info = attachedRows[type];
            if (!info) return;
            syncCustomScrollArrows(info, false);
            info.controlsEl?.remove();
            if (info.titleEl?.isConnected) {
                setTitleText(info.titleEl, type === "series" ? "Popular - Series" : "Popular - Movie");
                info.titleEl.style.display = "";
                info.titleEl.style.alignItems = "";
            }
            if (info.seeAllEl?.isConnected && info.origSeeAllHref) {
                info.seeAllEl.setAttribute("href", info.origSeeAllHref);
            }
            if (info.itemsContainer?.isConnected) {
                info.itemsContainer.removeAttribute("data-imberio-bcs-custom");
                info.itemsContainer.querySelectorAll('[data-imberio-bcs-clone="1"]').forEach((el) => el.remove());
                info.itemsContainer.querySelectorAll('[data-imberio-bcs-orig="1"]').forEach((el) => el.removeAttribute("data-imberio-bcs-orig"));
            }
            attachedRows[type] = null;
        });
        document.getElementById(STYLE_ID)?.remove();
    }

    window.__imberioBcsCleanup = cleanup;
    window.addEventListener("hashchange", scheduleSync);
    window.addEventListener("imberio:plugins-changed", onPluginsChanged);

    if (document.body) {
        observer.observe(document.body, { childList: true, subtree: true });
        syncBoard();
    } else {
        document.addEventListener("DOMContentLoaded", () => {
            if (!alive) return;
            observer.observe(document.body, { childList: true, subtree: true });
            syncBoard();
        }, { once: true });
    }
})();

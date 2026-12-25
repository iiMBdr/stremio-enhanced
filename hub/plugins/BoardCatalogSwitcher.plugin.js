/**
 * @name Board Catalog Switcher
 * @description Adds a native Stremio dropdown arrow next to the Home Series & Movie rows so you can switch between New, Popular, and Featured right on the Home screen — defaults to New automatically.
 * @version 1.0.0
 * @author iiMBdr
 * @default false
 * @changelog Initial release: native chevron switcher (New / Popular / Featured) on Home Series & Movie rows, defaulting to New with live Cinemeta posters, watched badges, and synced See All links.
 * @updateUrl https://raw.githubusercontent.com/iiMBdr/stremio-enhanced/beta/hub/plugins/BoardCatalogSwitcher.plugin.js
 */

(function () {
    "use strict";

    const PLUGIN_ID = "BoardCatalogSwitcher.plugin.js";
    const STYLE_ID = "imberio-bcs-global-css";
    const CINEMETA_BASE = "https://v3-cinemeta.strem.io";
    const CINEMETA_MANIFEST_ENC = encodeURIComponent(`${CINEMETA_BASE}/manifest.json`);

    if (typeof window.__imberioBcsCleanup === "function") {
        try { window.__imberioBcsCleanup(); } catch {}
    }

    const MODES = [
        { id: "year", label: "New", sub: "Latest releases" },
        { id: "top", label: "Popular", sub: "Trending now" },
        { id: "imdbRating", label: "Featured", sub: "Highest rated" },
    ];

    const ICON_CHEVRON_DOWN = `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="m6 9 6 6 6-6"/></svg>`;
    const ICON_CHEVRON_RIGHT = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="m9 18 6-6-6-6"/></svg>`;
    const ICON_CHECK = `<svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>`;

    let alive = true;
    let mountDebounce = null;
    // Always default to "New" ("year") on every launch
    const activeMode = {
        series: "year",
        movie: "year",
    };
    const openMenu = {
        series: false,
        movie: false,
    };
    const catalogCache = new Map(); // "type:mode" -> { ts, loading, metas }
    const hosts = {
        series: null,
        movie: null,
    };

    function escapeHtml(text) {
        return String(text || "")
            .replace(/&/g, "&amp;")
            .replace(/</g, "&lt;")
            .replace(/>/g, "&gt;")
            .replace(/"/g, "&quot;")
            .replace(/'/g, "&#39;");
    }

    function isBoardRoute() {
        const h = (location.hash || "").split("?")[0].toLowerCase();
        return h === "" || h === "#" || h === "#/" || h === "#/board";
    }

    function ensureGlobalStyle() {
        if (document.getElementById(STYLE_ID)) return;
        const st = document.createElement("style");
        st.id = STYLE_ID;
        st.textContent = `
            [data-imberio-bcs-hidden="1"] {
                display: none !important;
                visibility: hidden !important;
                height: 0 !important;
                min-height: 0 !important;
                max-height: 0 !important;
                margin: 0 !important;
                padding: 0 !important;
                overflow: hidden !important;
                pointer-events: none !important;
            }
            .imberio-bcs-host {
                display: block;
                width: 100%;
                flex: 0 0 auto;
                position: relative;
                z-index: 3;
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

    function findActiveBoardContent() {
        const containers = Array.from(document.querySelectorAll('[class*="board-content-"]'));
        for (let i = containers.length - 1; i >= 0; i--) {
            const el = containers[i];
            if (!el || !el.isConnected) continue;
            const cs = window.getComputedStyle(el);
            if (cs.display === "none" || cs.visibility === "hidden") continue;
            const rect = el.getBoundingClientRect();
            if (rect.width > 200 && rect.height > 100) return el;
        }
        return null;
    }

    function findNativeBoardRows(boardContent) {
        const result = { series: null, movie: null };
        if (!boardContent) return result;
        const rows = Array.from(boardContent.querySelectorAll('[class*="meta-row-container-"], [class*="row-container-"]'));
        for (const row of rows) {
            if (row.classList.contains("imberio-bcs-host")) continue;
            const titleEl = row.querySelector('[class*="title-container-"], [class*="header-container-"], h2, h3');
            const rawTitle = (titleEl?.textContent || "").trim().toLowerCase();
            if (!result.series && /^popular\s*[-–—]\s*series\b/i.test(rawTitle)) {
                result.series = row;
            } else if (!result.movie && /^popular\s*[-–—]\s*movies?\b/i.test(rawTitle)) {
                result.movie = row;
            }
        }
        return result;
    }

    async function loadCatalog(type, modeId) {
        const key = `${type}:${modeId}`;
        const cached = catalogCache.get(key);
        if (cached && !cached.loading && Date.now() - cached.ts < 15 * 60 * 1000 && cached.metas.length) {
            return cached;
        }
        if (cached?.loading) return cached;

        const entry = { ts: Date.now(), loading: true, metas: cached?.metas || [] };
        catalogCache.set(key, entry);
        renderRow(type);

        try {
            const url = `${CINEMETA_BASE}/catalog/${type}/${encodeURIComponent(modeId)}.json`;
            const resp = await fetch(url);
            if (resp.ok) {
                const data = await resp.json();
                const metas = Array.isArray(data?.metas) ? data.metas.slice(0, 24) : [];
                entry.metas = metas;
                entry.ts = Date.now();
            }
        } catch {}

        entry.loading = false;
        catalogCache.set(key, entry);
        renderRow(type);
        return entry;
    }

    function getSeeAllHref(type, modeId) {
        if (modeId === "year") {
            const yr = String(new Date().getFullYear());
            return `#/discover/${CINEMETA_MANIFEST_ENC}/${type}/year?genre=${encodeURIComponent(yr)}`;
        }
        return `#/discover/${CINEMETA_MANIFEST_ENC}/${type}/${encodeURIComponent(modeId)}`;
    }

    function getRowShadowStyles() {
        return `
            :host {
                all: initial;
                display: block;
                width: 100%;
                font-family: "Plus Jakarta Sans", "Segoe UI", -apple-system, BlinkMacSystemFont, Roboto, sans-serif;
                color: #ffffff;
                -webkit-font-smoothing: antialiased;
            }
            *, *::before, *::after { box-sizing: border-box; }
            .row {
                padding: 18px 40px 10px;
                position: relative;
            }
            .hd {
                display: flex;
                align-items: center;
                justify-content: space-between;
                gap: 14px;
                margin-bottom: 14px;
                position: relative;
            }
            .title-wrap {
                position: relative;
                display: inline-flex;
                align-items: center;
            }
            .title-btn {
                display: inline-flex;
                align-items: center;
                gap: 8px;
                padding: 4px 10px 4px 2px;
                margin-left: -2px;
                border-radius: 10px;
                border: 0;
                background: transparent;
                color: #ffffff;
                font-size: 20px;
                font-weight: 700;
                letter-spacing: -0.015em;
                font-family: inherit;
                cursor: pointer;
                transition: background 0.15s ease, color 0.15s ease;
                outline: none;
            }
            .title-btn:hover {
                background: rgba(255, 255, 255, 0.06);
            }
            .chev {
                display: inline-flex;
                align-items: center;
                justify-content: center;
                color: rgba(255, 255, 255, 0.72);
                transition: transform 0.18s cubic-bezier(0.16, 1, 0.3, 1), color 0.15s ease;
                margin-top: 2px;
            }
            .title-btn:hover .chev {
                color: #ffffff;
            }
            .title-btn.open .chev {
                transform: rotate(180deg);
                color: #c4b5fd;
            }
            @keyframes menuIn {
                from { opacity: 0; transform: translateY(-6px) scale(0.97); }
                to { opacity: 1; transform: translateY(0) scale(1); }
            }
            .menu {
                position: absolute;
                top: calc(100% + 6px);
                left: 0;
                min-width: 210px;
                padding: 6px;
                border-radius: 14px;
                background: rgba(18, 16, 34, 0.97);
                backdrop-filter: blur(18px);
                -webkit-backdrop-filter: blur(18px);
                border: 1px solid rgba(255, 255, 255, 0.12);
                box-shadow: 0 20px 54px rgba(0, 0, 0, 0.72);
                z-index: 40;
                display: flex;
                flex-direction: column;
                gap: 3px;
                animation: menuIn 140ms cubic-bezier(0.16, 1, 0.3, 1);
            }
            .menu-item {
                width: 100%;
                padding: 9px 12px;
                border-radius: 9px;
                border: 0;
                background: transparent;
                color: rgba(255, 255, 255, 0.85);
                font-family: inherit;
                cursor: pointer;
                display: flex;
                align-items: center;
                justify-content: space-between;
                gap: 10px;
                text-align: left;
                transition: background 0.14s ease, color 0.14s ease;
                outline: none;
            }
            .menu-item:hover {
                background: rgba(123, 91, 245, 0.18);
                color: #ffffff;
            }
            .menu-item.active {
                background: rgba(123, 91, 245, 0.26);
                color: #ffffff;
            }
            .mi-txt {
                display: flex;
                flex-direction: column;
                gap: 2px;
            }
            .mi-lbl {
                font-size: 13.5px;
                font-weight: 700;
                line-height: 1.2;
            }
            .mi-sub {
                font-size: 11px;
                color: rgba(255, 255, 255, 0.48);
                line-height: 1.2;
            }
            .mi-dot {
                width: 7px;
                height: 7px;
                border-radius: 50%;
                background: #a78bfa;
                box-shadow: 0 0 8px rgba(167, 139, 250, 0.8);
                flex: 0 0 auto;
            }
            .see-all {
                display: inline-flex;
                align-items: center;
                gap: 4px;
                color: rgba(255, 255, 255, 0.72);
                font-size: 13.5px;
                font-weight: 600;
                text-decoration: none;
                cursor: pointer;
                transition: color 0.15s ease;
            }
            .see-all:hover { color: #ffffff; }

            /* Poster strip — matches Stremio's official Home row */
            .strip {
                display: flex;
                gap: 16px;
                overflow-x: auto;
                overflow-y: hidden;
                padding: 4px 2px 14px;
                scroll-behavior: smooth;
            }
            .strip::-webkit-scrollbar { height: 6px; }
            .strip::-webkit-scrollbar-track { background: transparent; }
            .strip::-webkit-scrollbar-thumb {
                background: rgba(255, 255, 255, 0.12);
                border-radius: 99px;
            }
            .strip::-webkit-scrollbar-thumb:hover {
                background: rgba(255, 255, 255, 0.24);
            }
            .card {
                flex: 0 0 166px;
                width: 166px;
                display: flex;
                flex-direction: column;
                gap: 8px;
                text-decoration: none;
                color: inherit;
                cursor: pointer;
                outline: none;
            }
            .poster-wrap {
                position: relative;
                width: 166px;
                aspect-ratio: 2 / 3;
                border-radius: 10px;
                overflow: hidden;
                background: rgba(255, 255, 255, 0.05);
                border: 2px solid transparent;
                transition: transform 0.18s cubic-bezier(0.16, 1, 0.3, 1), border-color 0.18s ease, box-shadow 0.18s ease;
            }
            .card:hover .poster-wrap {
                transform: translateY(-3px);
                border-color: rgba(255, 255, 255, 0.72);
                box-shadow: 0 14px 32px rgba(0, 0, 0, 0.55);
            }
            .poster {
                width: 100%;
                height: 100%;
                object-fit: cover;
                display: block;
            }
            .watched-badge {
                position: absolute;
                top: 8px;
                left: 8px;
                width: 22px;
                height: 22px;
                border-radius: 50%;
                background: #facc15;
                color: #111827;
                display: flex;
                align-items: center;
                justify-content: center;
                box-shadow: 0 3px 10px rgba(0, 0, 0, 0.45);
            }
            .name {
                font-size: 13.5px;
                font-weight: 600;
                color: rgba(255, 255, 255, 0.9);
                text-align: center;
                line-height: 1.3;
                display: -webkit-box;
                -webkit-line-clamp: 2;
                -webkit-box-orient: vertical;
                overflow: hidden;
                padding: 0 4px;
            }
            .skel {
                flex: 0 0 166px;
                width: 166px;
                aspect-ratio: 2 / 3;
                border-radius: 10px;
                background: linear-gradient(90deg, rgba(255,255,255,0.04) 25%, rgba(255,255,255,0.09) 50%, rgba(255,255,255,0.04) 75%);
                background-size: 200% 100%;
                animation: shimmer 1.2s infinite linear;
            }
            @keyframes shimmer {
                0% { background-position: 200% 0; }
                100% { background-position: -200% 0; }
            }
        `;
    }

    function renderRow(type) {
        const host = hosts[type];
        if (!host || !host.shadowRoot) return;

        const modeId = activeMode[type] || "year";
        const modeObj = MODES.find((m) => m.id === modeId) || MODES[0];
        const typeLabel = type === "series" ? "Series" : "Movie";
        const key = `${type}:${modeId}`;
        const entry = catalogCache.get(key);
        const watchedSet = getWatchedImdbSet();
        const isMenuOpen = Boolean(openMenu[type]);
        const seeAllHref = getSeeAllHref(type, modeId);

        const cardsHtml =
            !entry || (entry.loading && !entry.metas.length)
                ? Array.from({ length: 10 }, () => `<div class="skel"></div>`).join("")
                : entry.metas
                      .map((m) => {
                          const id = m.imdb_id || m.id || "";
                          if (!id) return "";
                          const poster = m.poster || (/^tt\d+$/i.test(id) ? `https://images.metahub.space/poster/medium/${id}/img` : "");
                          const watched = watchedSet.has(id);
                          const href = `#/detail/${type}/${encodeURIComponent(id)}`;
                          return `
                              <a class="card" href="${escapeHtml(href)}" data-bcs-href="${escapeHtml(href)}">
                                  <div class="poster-wrap">
                                      ${poster ? `<img class="poster" src="${escapeHtml(poster)}" loading="lazy" alt="${escapeHtml(m.name || "")}" />` : ""}
                                      ${watched ? `<span class="watched-badge" title="Watched">${ICON_CHECK}</span>` : ""}
                                  </div>
                                  <div class="name" title="${escapeHtml(m.name || id)}">${escapeHtml(m.name || id)}</div>
                              </a>
                          `;
                      })
                      .join("");

        const menuHtml = isMenuOpen
            ? `<div class="menu">
                ${MODES.map(
                    (m) => `
                    <button type="button" class="menu-item ${m.id === modeId ? "active" : ""}" data-bcs-mode="${m.id}">
                        <span class="mi-txt">
                            <span class="mi-lbl">${escapeHtml(m.label)} - ${typeLabel}</span>
                            <span class="mi-sub">${escapeHtml(m.sub)}</span>
                        </span>
                        ${m.id === modeId ? `<span class="mi-dot"></span>` : ""}
                    </button>`
                ).join("")}
            </div>`
            : "";

        const shadow = host.shadowRoot;
        const prevScroll = shadow.querySelector(".strip")?.scrollLeft ?? 0;

        shadow.innerHTML = `
            <style>${getRowShadowStyles()}</style>
            <div class="row">
                <div class="hd">
                    <div class="title-wrap">
                        <button type="button" class="title-btn ${isMenuOpen ? "open" : ""}" data-bcs-toggle="1">
                            <span>${escapeHtml(modeObj.label)} - ${typeLabel}</span>
                            <span class="chev">${ICON_CHEVRON_DOWN}</span>
                        </button>
                        ${menuHtml}
                    </div>
                    <a class="see-all" href="${escapeHtml(seeAllHref)}" data-bcs-href="${escapeHtml(seeAllHref)}">
                        <span>See All</span>
                        ${ICON_CHEVRON_RIGHT}
                    </a>
                </div>
                <div class="strip">${cardsHtml}</div>
            </div>
        `;

        const strip = shadow.querySelector(".strip");
        if (strip && prevScroll > 0) strip.scrollLeft = prevScroll;

        shadow.querySelector("[data-bcs-toggle]")?.addEventListener("click", (e) => {
            e.preventDefault();
            e.stopPropagation();
            const next = !openMenu[type];
            openMenu.series = false;
            openMenu.movie = false;
            openMenu[type] = next;
            renderRow("series");
            renderRow("movie");
        });

        shadow.querySelectorAll("[data-bcs-mode]").forEach((btn) => {
            btn.addEventListener("click", (e) => {
                e.preventDefault();
                e.stopPropagation();
                const mId = btn.getAttribute("data-bcs-mode");
                if (mId && mId !== activeMode[type]) {
                    activeMode[type] = mId;
                    const stEl = shadow.querySelector(".strip");
                    if (stEl) stEl.scrollLeft = 0;
                    void loadCatalog(type, mId);
                }
                openMenu[type] = false;
                renderRow(type);
            });
        });

        shadow.querySelectorAll("[data-bcs-href]").forEach((a) => {
            a.addEventListener("click", (e) => {
                e.preventDefault();
                e.stopPropagation();
                const href = a.getAttribute("data-bcs-href");
                if (href) location.hash = href;
            });
        });
    }

    function syncRows() {
        if (!alive) return;
        ensureGlobalStyle();

        if (!isBoardRoute()) {
            openMenu.series = false;
            openMenu.movie = false;
            return;
        }

        const boardContent = findActiveBoardContent();
        if (!boardContent) return;

        const nativeRows = findNativeBoardRows(boardContent);
        (["series", "movie"]).forEach((type) => {
            const nativeRow = nativeRows[type];
            if (!nativeRow) return;

            nativeRow.setAttribute("data-imberio-bcs-hidden", "1");

            let host = hosts[type];
            if (!host || !host.isConnected) {
                host = document.createElement("div");
                host.id = `imberio-bcs-host-${type}`;
                host.className = "imberio-bcs-host";
                host.attachShadow({ mode: "open" });
                hosts[type] = host;
            }
            if (host.parentElement !== nativeRow.parentElement) {
                nativeRow.insertAdjacentElement("afterend", host);
                renderRow(type);
                void loadCatalog(type, activeMode[type]);
            }
        });
    }

    function scheduleSync() {
        if (!alive || mountDebounce) return;
        mountDebounce = setTimeout(() => {
            mountDebounce = null;
            syncRows();
        }, 160);
    }

    const observer = new MutationObserver(() => {
        if (!alive || !isBoardRoute()) return;
        const board = findActiveBoardContent();
        if (!board) return;
        const nativeRows = findNativeBoardRows(board);
        const needSeries = nativeRows.series && (nativeRows.series.getAttribute("data-imberio-bcs-hidden") !== "1" || !hosts.series?.isConnected);
        const needMovie = nativeRows.movie && (nativeRows.movie.getAttribute("data-imberio-bcs-hidden") !== "1" || !hosts.movie?.isConnected);
        if (needSeries || needMovie) {
            scheduleSync();
        }
    });

    function onGlobalClick(e) {
        if (!openMenu.series && !openMenu.movie) return;
        const path = typeof e.composedPath === "function" ? e.composedPath() : [];
        if ((hosts.series && path.includes(hosts.series)) || (hosts.movie && path.includes(hosts.movie))) return;
        openMenu.series = false;
        openMenu.movie = false;
        renderRow("series");
        renderRow("movie");
    }

    function onKeyDown(e) {
        if (e.key === "Escape" && (openMenu.series || openMenu.movie)) {
            openMenu.series = false;
            openMenu.movie = false;
            renderRow("series");
            renderRow("movie");
        }
    }

    function onPluginsChanged(e) {
        if (e?.detail?.pluginName === PLUGIN_ID && e.detail.loaded === false) {
            cleanup();
        }
    }

    function cleanup() {
        alive = false;
        if (mountDebounce) { clearTimeout(mountDebounce); mountDebounce = null; }
        observer.disconnect();
        window.removeEventListener("hashchange", scheduleSync);
        window.removeEventListener("imberio:plugins-changed", onPluginsChanged);
        document.removeEventListener("click", onGlobalClick);
        window.removeEventListener("keydown", onKeyDown);
        hosts.series?.remove();
        hosts.movie?.remove();
        hosts.series = null;
        hosts.movie = null;
        document.getElementById(STYLE_ID)?.remove();
        document.querySelectorAll('[data-imberio-bcs-hidden="1"]').forEach((el) => {
            el.removeAttribute("data-imberio-bcs-hidden");
        });
    }

    window.__imberioBcsCleanup = cleanup;
    window.addEventListener("hashchange", scheduleSync);
    window.addEventListener("imberio:plugins-changed", onPluginsChanged);
    document.addEventListener("click", onGlobalClick);
    window.addEventListener("keydown", onKeyDown);

    if (document.body) {
        observer.observe(document.body, { childList: true, subtree: true });
        syncRows();
    } else {
        document.addEventListener("DOMContentLoaded", () => {
            if (!alive) return;
            observer.observe(document.body, { childList: true, subtree: true });
            syncRows();
        }, { once: true });
    }
})();

/**
 * @name Continue Watching Spotlight
 * @description Replaces the Home Spotlight hero banner with your Continue Watching shows & movies, showing a Resume button and live progress bar whenever you are mid-episode or mid-movie.
 * @version 1.1.2
 * @author iiMBdr
 * @default false
 * @changelog Fixed Continue Watching list matching Stremio's exact Continue Watching row (no extra finished/old shows) and continuously syncs when Stremio finishes loading the row.
 * @updateUrl https://raw.githubusercontent.com/iiMBdr/stremio-enhanced/beta/hub/plugins/ContinueWatchingSpotlight.plugin.js
 */

(function () {
    "use strict";

    const PLUGIN_ID = "ContinueWatchingSpotlight.plugin.js";
    const HOST_ID = "imberio-cw-spotlight-host";
    const STYLE_ID = "imberio-cw-spotlight-global-css";
    const CINEMETA_BASE = "https://v3-cinemeta.strem.io";

    if (typeof window.__imberioCwSpotlightCleanup === "function") {
        try { window.__imberioCwSpotlightCleanup(); } catch {}
    }

    let alive = true;
    let items = [];
    let currentIdx = 0;
    let autoPaused = false;
    let hovered = false;
    let rotateTimer = null;
    let mountDebounce = null;
    let lastItemsSig = "";

    const metaCache = new Map(); // "type:imdb" -> { ts, meta }

    const ICON_PLAY = `<svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor"><polygon points="6 4 20 12 6 20 6 4"/></svg>`;
    const ICON_INFO = `<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><path d="M12 16v-4"/><path d="M12 8h.01"/></svg>`;
    const ICON_PREV = `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="m15 18-6-6 6-6"/></svg>`;
    const ICON_NEXT = `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="m9 18 6-6-6-6"/></svg>`;
    const ICON_PAUSE = `<svg width="13" height="13" viewBox="0 0 24 24" fill="currentColor"><rect x="6" y="4" width="4" height="16" rx="1"/><rect x="14" y="4" width="4" height="16" rx="1"/></svg>`;
    const ICON_RESUME_SMALL = `<svg width="13" height="13" viewBox="0 0 24 24" fill="currentColor"><polygon points="7 4 19 12 7 20 7 4"/></svg>`;

    function escapeHtml(text) {
        return String(text || "")
            .replace(/&/g, "&amp;")
            .replace(/</g, "&lt;")
            .replace(/>/g, "&gt;")
            .replace(/"/g, "&quot;")
            .replace(/'/g, "&#39;");
    }

    function pad2(n) {
        return String(Number(n || 0)).padStart(2, "0");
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
            [data-imberio-cw-hidden="1"],
            [class*="board-content-"] > [class*="spotlight" i]:not(#${HOST_ID}),
            [class*="board-container-"] [class*="spotlight-container" i]:not(#${HOST_ID}),
            [class*="board-content-"] > [class*="hero" i]:not(#${HOST_ID}) {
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
            #${HOST_ID} {
                display: block;
                width: 100%;
                flex: 0 0 auto;
                position: relative;
                z-index: 2;
                margin-bottom: -18px;
            }
        `;
        document.head.appendChild(st);
    }

    function readLibraryRecentMap() {
        const map = new Map();
        try {
            const raw = localStorage.getItem("library_recent");
            if (!raw) return map;
            const parsed = JSON.parse(raw);
            const list = Array.isArray(parsed?.items)
                ? parsed.items
                : parsed?.items && typeof parsed.items === "object"
                  ? Object.values(parsed.items)
                  : [];
            for (const it of list) {
                if (!it || !it._id || it.removed || it.temp) continue;
                map.set(String(it._id), it);
            }
        } catch {}
        return map;
    }

    function parseVideoId(videoId) {
        const raw = String(videoId || "");
        const parts = raw.split(":");
        if (parts.length >= 3) {
            const s = Number(parts[parts.length - 2]);
            const e = Number(parts[parts.length - 1]);
            if (Number.isFinite(s) && Number.isFinite(e) && e > 0) {
                return { season: s, episode: e };
            }
        }
        return null;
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

    function findContinueWatchingRow(boardContent) {
        if (!boardContent) return null;
        const rows = Array.from(boardContent.querySelectorAll('[class*="meta-row-container-"], [class*="row-container-"]'));
        for (const row of rows) {
            const titleEl = row.querySelector('[class*="title-container-"], [class*="header-container-"], h2, h3');
            const txt = (titleEl?.textContent || "").trim().toLowerCase();
            if (txt.includes("continue watching")) return row;
        }
        return null;
    }

    function findNativeSpotlights(boardContent, cwRow) {
        if (!boardContent) return [];
        const found = new Set();

        // 1. Any explicit spotlight/hero/featured/carousel container inside boardContent
        boardContent.querySelectorAll('[class*="spotlight" i], [class*="hero" i], [class*="featured" i], [class*="banner" i]').forEach((el) => {
            if (el.id === HOST_ID || el.closest(`#${HOST_ID}`)) return;
            if (cwRow && (el === cwRow || cwRow.contains(el) || el.contains(cwRow))) return;
            // Climb to the direct child of boardContent so we hide the entire Spotlight section cleanly
            let top = el;
            while (top.parentElement && top.parentElement !== boardContent) {
                top = top.parentElement;
            }
            if (top.parentElement === boardContent && top.id !== HOST_ID && top !== cwRow && !/meta-row/i.test(top.className || "")) {
                found.add(top);
            }
        });

        // 2. Structural check: any direct child of boardContent that is NOT our host, NOT a meta-row (no "See All" link),
        //    and looks like a large hero/spotlight banner (contains a Watch link/button or big artwork).
        Array.from(boardContent.children).forEach((child) => {
            if (child.id === HOST_ID || child === cwRow) return;
            if (/meta-row/i.test(child.className || "")) return;
            const text = (child.textContent || "").trim();
            if (/\bSee All\b/i.test(text)) return;
            const hasWatchOrMedia =
                /\bWatch\b/i.test(text) ||
                Boolean(child.querySelector('img[class*="background" i], [class*="logo" i], [class*="carousel" i], [class*="slide" i], [class*="indicator" i]'));
            if (hasWatchOrMedia) {
                found.add(child);
            }
        });

        return Array.from(found);
    }

    function buildItemFromData(id, type, libItem, domTitle, domHref) {
        const st = libItem?.state || {};
        const timeOffset = Number(st.timeOffset || 0);
        const duration = Number(st.duration || 0);
        const videoId = String(st.video_id || "");
        const epNums = type === "series" ? parseVideoId(videoId) : null;

        const progressRatio = duration > 0 ? timeOffset / duration : 0;
        const isPaused =
            (duration > 0 && timeOffset >= 15000 && progressRatio < 0.92) ||
            (duration === 0 && timeOffset >= 30000);
        const progressPct =
            duration > 0 && timeOffset > 0
                ? Math.min(99, Math.max(2, Math.round(progressRatio * 100)))
                : 0;
        const remainingMin =
            isPaused && duration > timeOffset
                ? Math.max(1, Math.round((duration - timeOffset) / 60000))
                : 0;

        const imdb = /^tt\d+$/i.test(id) ? id : "";
        let playHref = domHref || `#/detail/${type}/${encodeURIComponent(id)}`;
        if (type === "series" && videoId && !playHref.includes(videoId)) {
            playHref = `#/detail/series/${encodeURIComponent(id)}/${encodeURIComponent(videoId)}`;
        }
        const detailsHref = `#/detail/${type}/${encodeURIComponent(id)}`;

        return {
            id,
            imdb,
            type,
            name: libItem?.name || domTitle || id,
            poster: libItem?.poster || (imdb ? `https://images.metahub.space/poster/medium/${imdb}/img` : ""),
            background: libItem?.background || (imdb ? `https://images.metahub.space/background/large/${imdb}/img` : ""),
            logo: libItem?.logo || (imdb ? `https://images.metahub.space/logo/medium/${imdb}/img` : ""),
            videoId,
            season: epNums?.season || 0,
            episode: epNums?.episode || 0,
            timeOffset,
            duration,
            isPaused,
            progressPct,
            remainingMin,
            playHref,
            detailsHref,
            lastWatched: st.lastWatched || libItem?._mtime || "",
            meta: null,
        };
    }

    function collectContinueWatchingItems(boardContent) {
        const libMap = readLibraryRecentMap();
        const cwRow = findContinueWatchingRow(boardContent);
        const out = [];
        const seen = new Set();

        // 1. Prefer the exact ordered items currently in Stremio's "Continue watching" row
        if (cwRow) {
            const links = Array.from(cwRow.querySelectorAll('a[href^="#/detail/"], a[href^="#/player/"]'));
            for (const a of links) {
                const href = a.getAttribute("href") || "";
                const m = href.match(/^#\/detail\/(series|movie)\/([^/?#]+)(?:\/([^/?#]+))?/i);
                if (!m) continue;
                const type = m[1].toLowerCase();
                const id = decodeURIComponent(m[2]);
                if (!id || seen.has(id)) continue;
                seen.add(id);

                const libItem = libMap.get(id) || null;
                const titleEl = a.querySelector('[class*="title-"]') || a.closest('[class*="meta-item-"]')?.querySelector('[class*="title-"]');
                const domTitle = (titleEl?.textContent || a.getAttribute("title") || "").trim();

                const built = buildItemFromData(id, type, libItem, domTitle, href);
                // If DOM card shows a progress bar even when library_recent hasn't flushed yet
                const domProg = a.querySelector('[class*="progress-bar-"] [style*="width"]');
                if (domProg && !built.isPaused) {
                    const wm = String(domProg.getAttribute("style") || "").match(/width:\s*([\d.]+)%/i);
                    const pct = wm ? Math.round(Number(wm[1])) : 0;
                    if (pct > 1 && pct < 95) {
                        built.isPaused = true;
                        built.progressPct = pct;
                    }
                }
                out.push(built);
                if (out.length >= 10) break;
            }
        }

        // 2. Fallback to library_recent ONLY if cwRow doesn't exist in DOM yet (strictly active/unfinished items only)
        if (!out.length && !cwRow && libMap.size) {
            const candidates = Array.from(libMap.values())
                .filter((it) => {
                    if (!it || it.removed || it.temp) return false;
                    if (it.type !== "series" && it.type !== "movie") return false;
                    const st = it.state || {};
                    const offset = Number(st.timeOffset || 0);
                    const dur = Number(st.duration || 0);
                    const finished = dur > 0 && offset / dur >= 0.92;
                    if (offset > 15000 && !finished) return true;
                    return false;
                })
                .sort((a, b) => {
                    const ta = new Date(a?.state?.lastWatched || a?._mtime || 0).getTime() || 0;
                    const tb = new Date(b?.state?.lastWatched || b?._mtime || 0).getTime() || 0;
                    return tb - ta;
                })
                .slice(0, 6);

            for (const it of candidates) {
                const id = String(it._id);
                if (seen.has(id)) continue;
                seen.add(id);
                out.push(buildItemFromData(id, it.type, it, it.name, ""));
            }
        }

        return out;
    }

    async function enrichItemMeta(item) {
        if (!item || !item.imdb) return;
        const key = `${item.type}:${item.imdb}`;
        const cached = metaCache.get(key);
        if (cached && Date.now() - cached.ts < 30 * 60 * 1000) {
            item.meta = cached.meta;
            return;
        }
        try {
            const resp = await fetch(`${CINEMETA_BASE}/meta/${item.type}/${encodeURIComponent(item.imdb)}.json`);
            if (!resp.ok) return;
            const data = await resp.json();
            const meta = data?.meta || null;
            if (meta) {
                metaCache.set(key, { ts: Date.now(), meta });
                item.meta = meta;
                if (meta.background) item.background = meta.background;
                if (meta.logo) item.logo = meta.logo;
                if (meta.name && (!item.name || item.name === item.id)) item.name = meta.name;
                renderSpotlight();
            }
        } catch {}
    }

    function getShadowStyles() {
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
            .hero {
                position: relative;
                width: 100%;
                height: clamp(490px, 60vh, 620px);
                overflow: hidden;
                display: flex;
                align-items: flex-end;
                user-select: none;
                background: transparent;
            }
            .bg-stage {
                position: absolute;
                inset: 0;
                pointer-events: none;
                -webkit-mask-image:
                    linear-gradient(180deg, rgba(0, 0, 0, 0.72) 0%, #000 14%, #000 54%, rgba(0, 0, 0, 0.45) 78%, transparent 100%),
                    linear-gradient(90deg, transparent 0%, rgba(0, 0, 0, 0.45) 6%, #000 20%, #000 84%, rgba(0, 0, 0, 0.5) 94%, transparent 100%);
                -webkit-mask-composite: source-in;
                mask-image:
                    linear-gradient(180deg, rgba(0, 0, 0, 0.72) 0%, #000 14%, #000 54%, rgba(0, 0, 0, 0.45) 78%, transparent 100%),
                    linear-gradient(90deg, transparent 0%, rgba(0, 0, 0, 0.45) 6%, #000 20%, #000 84%, rgba(0, 0, 0, 0.5) 94%, transparent 100%);
                mask-composite: intersect;
            }
            .bg-img {
                position: absolute;
                inset: 0;
                width: 100%;
                height: 100%;
                object-fit: cover;
                object-position: center 22%;
                transform: scale(1.02);
                transition: opacity 0.45s ease;
                animation: bgFade 360ms ease-out;
            }
            @keyframes bgFade {
                from { opacity: 0.2; transform: scale(1.04); }
                to { opacity: 1; transform: scale(1.02); }
            }
            .scrim-left {
                position: absolute;
                inset: 0;
                background: radial-gradient(75% 90% at 14% 72%, rgba(10, 9, 20, 0.72) 0%, rgba(10, 9, 20, 0.35) 52%, transparent 82%);
                pointer-events: none;
            }
            .content {
                position: relative;
                z-index: 3;
                width: 100%;
                padding: 0 56px 56px;
                display: flex;
                align-items: flex-end;
                justify-content: space-between;
                gap: 32px;
            }
            .left {
                max-width: 580px;
                display: flex;
                flex-direction: column;
                gap: 14px;
                animation: slideIn 260ms cubic-bezier(0.16, 1, 0.3, 1);
            }
            @keyframes slideIn {
                from { opacity: 0; transform: translateY(8px); }
                to { opacity: 1; transform: translateY(0); }
            }
            .kicker-row {
                display: flex;
                align-items: center;
                gap: 8px;
                flex-wrap: wrap;
            }
            .kicker-pill {
                display: inline-flex;
                align-items: center;
                gap: 6px;
                padding: 4px 10px;
                border-radius: 999px;
                background: rgba(123, 91, 245, 0.24);
                border: 1px solid rgba(167, 139, 250, 0.45);
                color: #e9d5ff;
                font-size: 11px;
                font-weight: 700;
                letter-spacing: 0.04em;
                text-transform: uppercase;
            }
            .kicker-dot {
                width: 6px;
                height: 6px;
                border-radius: 50%;
                background: #a78bfa;
                box-shadow: 0 0 8px rgba(167, 139, 250, 0.85);
            }
            .kicker-ep {
                font-size: 12.5px;
                font-weight: 600;
                color: rgba(255, 255, 255, 0.82);
            }
            .logo {
                max-width: 340px;
                max-height: 92px;
                width: auto;
                height: auto;
                object-fit: contain;
                object-position: left center;
                filter: drop-shadow(0 6px 24px rgba(0, 0, 0, 0.65));
                display: block;
            }
            .title-fallback {
                font-size: clamp(30px, 3.6vw, 46px);
                font-weight: 800;
                letter-spacing: -0.025em;
                line-height: 1.08;
                color: #ffffff;
                text-shadow: 0 4px 20px rgba(0, 0, 0, 0.65);
            }
            .meta-row {
                display: flex;
                align-items: center;
                gap: 12px;
                flex-wrap: wrap;
                font-size: 13.5px;
                font-weight: 600;
                color: rgba(255, 255, 255, 0.86);
            }
            .imdb-badge {
                display: inline-flex;
                align-items: center;
                gap: 5px;
                font-weight: 700;
                color: #ffffff;
            }
            .imdb-tag {
                padding: 1px 6px;
                border-radius: 4px;
                background: #f5c518;
                color: #111111;
                font-size: 11px;
                font-weight: 900;
                letter-spacing: -0.02em;
            }
            .genres {
                color: rgba(255, 255, 255, 0.62);
                font-weight: 500;
            }
            .desc {
                font-size: 14px;
                line-height: 1.55;
                color: rgba(255, 255, 255, 0.78);
                display: -webkit-box;
                -webkit-line-clamp: 3;
                -webkit-box-orient: vertical;
                overflow: hidden;
                text-shadow: 0 2px 10px rgba(0, 0, 0, 0.55);
            }
            .prog-wrap {
                display: flex;
                align-items: center;
                gap: 12px;
                max-width: 340px;
            }
            .prog-track {
                flex: 1;
                height: 5px;
                border-radius: 99px;
                background: rgba(255, 255, 255, 0.18);
                overflow: hidden;
            }
            .prog-fill {
                height: 100%;
                border-radius: 99px;
                background: linear-gradient(90deg, #7b5bf5, #a78bfa);
                box-shadow: 0 0 10px rgba(123, 91, 245, 0.65);
            }
            .prog-lbl {
                font-size: 12px;
                font-weight: 600;
                color: rgba(255, 255, 255, 0.72);
                white-space: nowrap;
            }
            .acts {
                display: flex;
                align-items: center;
                gap: 12px;
                margin-top: 4px;
            }
            .btn-primary {
                height: 46px;
                padding: 0 28px;
                border-radius: 999px;
                border: 0;
                background: #7b5bf5;
                color: #ffffff;
                font-size: 15px;
                font-weight: 700;
                font-family: inherit;
                cursor: pointer;
                display: inline-flex;
                align-items: center;
                gap: 9px;
                box-shadow: 0 8px 26px rgba(123, 91, 245, 0.42);
                transition: background 0.16s ease, transform 0.12s ease;
                outline: none;
            }
            .btn-primary:hover {
                background: #8b6df7;
            }
            .btn-primary:active {
                transform: scale(0.97);
            }
            .btn-circle {
                width: 46px;
                height: 46px;
                border-radius: 50%;
                border: 1px solid rgba(255, 255, 255, 0.14);
                background: rgba(255, 255, 255, 0.1);
                backdrop-filter: blur(8px);
                color: #ffffff;
                cursor: pointer;
                display: inline-flex;
                align-items: center;
                justify-content: center;
                transition: background 0.16s ease, border-color 0.16s ease;
                outline: none;
            }
            .btn-circle:hover {
                background: rgba(255, 255, 255, 0.2);
                border-color: rgba(255, 255, 255, 0.28);
            }

            /* Carousel controls (bottom right — matches Stremio Spotlight) */
            .controls {
                display: flex;
                align-items: center;
                gap: 10px;
                flex: 0 0 auto;
                padding-bottom: 6px;
            }
            .ctrl-btn {
                width: 34px;
                height: 34px;
                border-radius: 50%;
                border: 1px solid rgba(255, 255, 255, 0.12);
                background: rgba(255, 255, 255, 0.08);
                backdrop-filter: blur(8px);
                color: rgba(255, 255, 255, 0.85);
                cursor: pointer;
                display: inline-flex;
                align-items: center;
                justify-content: center;
                transition: background 0.15s ease, color 0.15s ease;
                outline: none;
            }
            .ctrl-btn:hover {
                background: rgba(255, 255, 255, 0.2);
                color: #ffffff;
            }
            .dots {
                display: inline-flex;
                align-items: center;
                gap: 6px;
                padding: 0 4px;
            }
            .dot {
                width: 18px;
                height: 4px;
                border-radius: 99px;
                border: 0;
                padding: 0;
                background: rgba(255, 255, 255, 0.24);
                cursor: pointer;
                transition: width 0.2s ease, background 0.2s ease;
                outline: none;
            }
            .dot:hover {
                background: rgba(255, 255, 255, 0.5);
            }
            .dot.active {
                width: 28px;
                background: #ffffff;
            }
            @media (max-width: 820px) {
                .content { padding: 0 24px 32px; flex-direction: column; align-items: flex-start; }
            }
        `;
    }

    function renderSpotlight() {
        const host = document.getElementById(HOST_ID);
        if (!host || !host.shadowRoot) return;
        if (!items.length) {
            host.style.display = "none";
            return;
        }
        host.style.display = "block";
        if (currentIdx >= items.length) currentIdx = 0;
        const item = items[currentIdx];
        const meta = item.meta || {};

        const year = meta.releaseInfo ? String(meta.releaseInfo).slice(0, 9) : meta.year ? String(meta.year) : "";
        const runtime = meta.runtime || "";
        const imdbRating = meta.imdbRating ? String(meta.imdbRating) : "";
        const genres = Array.isArray(meta.genres) ? meta.genres.slice(0, 3).join(", ") : "";

        // Match exact episode metadata if paused on a specific series episode
        let epTitle = "";
        let epOverview = "";
        if (item.type === "series" && item.season > 0 && item.episode > 0 && Array.isArray(meta.videos)) {
            const vid = meta.videos.find((v) => Number(v.season) === item.season && Number(v.episode) === item.episode);
            if (vid) {
                epTitle = vid.name || vid.title || "";
                epOverview = vid.overview || "";
            }
        }
        const desc = epOverview || meta.description || "";
        const epCode = item.type === "series" && item.season > 0 && item.episode > 0 ? `S${pad2(item.season)}E${pad2(item.episode)}` : "";
        const primaryLabel = item.isPaused ? "Resume" : "Watch";
        const bgUrl = item.background || item.poster;

        const shadow = host.shadowRoot;
        shadow.innerHTML = `
            <style>${getShadowStyles()}</style>
            <div class="hero" id="cw-hero">
                <div class="bg-stage">
                    ${bgUrl ? `<img class="bg-img" src="${escapeHtml(bgUrl)}" alt="" />` : ""}
                    <div class="scrim-left"></div>
                </div>
                <div class="content">
                    <div class="left">
                        ${
                            epCode
                                ? `<div class="kicker-row"><span class="kicker-ep">${escapeHtml(epCode)}${epTitle ? ` · ${escapeHtml(epTitle)}` : ""}</span></div>`
                                : ""
                        }
                        ${
                            item.logo
                                ? `<img class="logo" id="cw-logo" src="${escapeHtml(item.logo)}" alt="${escapeHtml(item.name)}" />`
                                : `<div class="title-fallback">${escapeHtml(item.name)}</div>`
                        }
                        <div class="meta-row">
                            ${year ? `<span>${escapeHtml(year)}</span>` : ""}
                            ${runtime ? `<span>${escapeHtml(runtime)}</span>` : ""}
                            ${imdbRating ? `<span class="imdb-badge">${escapeHtml(imdbRating)} <span class="imdb-tag">IMDb</span></span>` : ""}
                            ${genres ? `<span class="genres">${escapeHtml(genres)}</span>` : ""}
                        </div>
                        ${desc ? `<div class="desc">${escapeHtml(desc)}</div>` : ""}
                        ${
                            item.isPaused && item.progressPct > 0
                                ? `<div class="prog-wrap">
                                    <div class="prog-track"><div class="prog-fill" style="width:${item.progressPct}%"></div></div>
                                    <span class="prog-lbl">${item.remainingMin > 0 ? `${item.remainingMin}m left` : `${item.progressPct}%`}</span>
                                </div>`
                                : ""
                        }
                        <div class="acts">
                            <button type="button" class="btn-primary" data-cw-play="1">${ICON_PLAY}<span>${primaryLabel}</span></button>
                            <button type="button" class="btn-circle" data-cw-details="1" title="Details">${ICON_INFO}</button>
                        </div>
                    </div>
                    ${
                        items.length > 1
                            ? `<div class="controls">
                                <button type="button" class="ctrl-btn" data-cw-prev="1" title="Previous">${ICON_PREV}</button>
                                <div class="dots">
                                    ${items
                                        .map(
                                            (it, idx) =>
                                                `<button type="button" class="dot ${idx === currentIdx ? "active" : ""}" data-cw-dot="${idx}" title="${escapeHtml(it.name)}"></button>`
                                        )
                                        .join("")}
                                </div>
                                <button type="button" class="ctrl-btn" data-cw-next="1" title="Next">${ICON_NEXT}</button>
                                <button type="button" class="ctrl-btn" data-cw-pause="1" title="${autoPaused ? "Resume auto-rotate" : "Pause auto-rotate"}">${autoPaused ? ICON_RESUME_SMALL : ICON_PAUSE}</button>
                            </div>`
                            : ""
                    }
                </div>
            </div>
        `;

        // Fallback to clean title text if logo image fails to load
        const logoImg = shadow.getElementById("cw-logo");
        if (logoImg) {
            logoImg.addEventListener("error", () => {
                const div = document.createElement("div");
                div.className = "title-fallback";
                div.textContent = item.name;
                logoImg.replaceWith(div);
            });
        }

        const hero = shadow.getElementById("cw-hero");
        if (hero) {
            hero.addEventListener("mouseenter", () => { hovered = true; });
            hero.addEventListener("mouseleave", () => { hovered = false; });
        }

        shadow.querySelector("[data-cw-play]")?.addEventListener("click", (e) => {
            e.preventDefault();
            e.stopPropagation();
            location.hash = item.playHref;
        });
        shadow.querySelector("[data-cw-details]")?.addEventListener("click", (e) => {
            e.preventDefault();
            e.stopPropagation();
            location.hash = item.detailsHref;
        });
        shadow.querySelector("[data-cw-prev]")?.addEventListener("click", (e) => {
            e.stopPropagation();
            currentIdx = (currentIdx - 1 + items.length) % items.length;
            renderSpotlight();
            void enrichItemMeta(items[currentIdx]);
        });
        shadow.querySelector("[data-cw-next]")?.addEventListener("click", (e) => {
            e.stopPropagation();
            currentIdx = (currentIdx + 1) % items.length;
            renderSpotlight();
            void enrichItemMeta(items[currentIdx]);
        });
        shadow.querySelector("[data-cw-pause]")?.addEventListener("click", (e) => {
            e.stopPropagation();
            autoPaused = !autoPaused;
            renderSpotlight();
        });
        shadow.querySelectorAll("[data-cw-dot]").forEach((dot) => {
            dot.addEventListener("click", (e) => {
                e.stopPropagation();
                const idx = Number(dot.getAttribute("data-cw-dot"));
                if (Number.isFinite(idx) && idx >= 0 && idx < items.length) {
                    currentIdx = idx;
                    renderSpotlight();
                    void enrichItemMeta(items[currentIdx]);
                }
            });
        });
    }

    function startAutoRotate() {
        if (rotateTimer) return;
        rotateTimer = setInterval(() => {
            if (!alive || autoPaused || hovered || !isBoardRoute() || items.length < 2) return;
            currentIdx = (currentIdx + 1) % items.length;
            renderSpotlight();
            void enrichItemMeta(items[currentIdx]);
        }, 8000);
    }

    function syncSpotlight() {
        if (!alive) return;
        ensureGlobalStyle();

        if (!isBoardRoute()) {
            document.getElementById(HOST_ID)?.remove();
            return;
        }

        const boardContent = findActiveBoardContent();
        if (!boardContent) return;

        const cwRow = findContinueWatchingRow(boardContent);
        const nativeSpots = findNativeSpotlights(boardContent, cwRow);
        const nextItems = collectContinueWatchingItems(boardContent);

        // If user has 0 Continue Watching items, leave Stremio's native Spotlight & row untouched
        if (!nextItems.length) {
            nativeSpots.forEach((el) => el.removeAttribute("data-imberio-cw-hidden"));
            if (cwRow) cwRow.removeAttribute("data-imberio-cw-hidden");
            document.getElementById(HOST_ID)?.remove();
            return;
        }

        nativeSpots.forEach((el) => el.setAttribute("data-imberio-cw-hidden", "1"));
        if (cwRow) cwRow.setAttribute("data-imberio-cw-hidden", "1");

        let host = document.getElementById(HOST_ID);
        if (!host) {
            host = document.createElement("div");
            host.id = HOST_ID;
            host.attachShadow({ mode: "open" });
        }
        if (host.parentElement !== boardContent || boardContent.firstElementChild !== host) {
            boardContent.insertBefore(host, boardContent.firstChild);
        }

        // Preserve already-fetched Cinemeta metadata across refreshes
        const sig = nextItems.map((x) => `${x.id}:${x.videoId}:${x.isPaused}:${x.progressPct}`).join("|");
        if (sig !== lastItemsSig || !host.shadowRoot?.querySelector(".hero")) {
            const oldById = new Map(items.map((x) => [x.id, x]));
            nextItems.forEach((it) => {
                const prev = oldById.get(it.id);
                if (prev?.meta) {
                    it.meta = prev.meta;
                    if (prev.background) it.background = prev.background;
                    if (prev.logo) it.logo = prev.logo;
                }
            });
            items = nextItems;
            lastItemsSig = sig;
            if (currentIdx >= items.length) currentIdx = 0;
            renderSpotlight();
            // Enrich active slide + preload next 2 slides from Cinemeta
            items.slice(0, 4).forEach((it) => { void enrichItemMeta(it); });
        }

        startAutoRotate();
    }

    function scheduleSync() {
        if (!alive || mountDebounce) return;
        mountDebounce = setTimeout(() => {
            mountDebounce = null;
            syncSpotlight();
        }, 160);
    }

    const observer = new MutationObserver(() => {
        if (!alive || !isBoardRoute()) return;
        const board = findActiveBoardContent();
        if (!board) return;
        const host = document.getElementById(HOST_ID);
        const cwRow = findContinueWatchingRow(board);
        const cwDomCount = cwRow ? cwRow.querySelectorAll('a[href^="#/detail/"]').length : 0;
        const hasUnhiddenNativeSpot = findNativeSpotlights(board, cwRow).some((el) => el.getAttribute("data-imberio-cw-hidden") !== "1");
        const hasUnhiddenCwRow = Boolean(cwRow && items.length > 0 && cwRow.getAttribute("data-imberio-cw-hidden") !== "1");
        const cwListChanged = cwDomCount > 0 && cwDomCount !== items.length;
        if (!host || host.parentElement !== board || hasUnhiddenNativeSpot || hasUnhiddenCwRow || cwListChanged) {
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
        if (rotateTimer) { clearInterval(rotateTimer); rotateTimer = null; }
        if (mountDebounce) { clearTimeout(mountDebounce); mountDebounce = null; }
        observer.disconnect();
        window.removeEventListener("hashchange", scheduleSync);
        window.removeEventListener("imberio:plugins-changed", onPluginsChanged);
        document.getElementById(HOST_ID)?.remove();
        document.getElementById(STYLE_ID)?.remove();
        document.querySelectorAll('[data-imberio-cw-hidden="1"]').forEach((el) => {
            el.removeAttribute("data-imberio-cw-hidden");
        });
    }

    window.__imberioCwSpotlightCleanup = cleanup;
    window.addEventListener("hashchange", scheduleSync);
    window.addEventListener("imberio:plugins-changed", onPluginsChanged);

    if (document.body) {
        observer.observe(document.body, { childList: true, subtree: true });
        syncSpotlight();
    } else {
        document.addEventListener("DOMContentLoaded", () => {
            if (!alive) return;
            observer.observe(document.body, { childList: true, subtree: true });
            syncSpotlight();
        }, { once: true });
    }
})();

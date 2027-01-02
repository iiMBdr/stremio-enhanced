/**
 * @name Discover Series Filters
 * @description Adds Ended and Ongoing filters to Discover's catalog dropdown plus a native Seasons count filter dropdown (1–10+ Seasons) for Series and Anime.
 * @version 1.0.5
 * @author iiMBdr
 * @default true
 * @updateUrl https://raw.githubusercontent.com/iiMBdr/iMBerio/main/hub/plugins/DiscoverSeriesFilters.plugin.js
 */

(function () {
    "use strict";

    if (typeof window.__imberioDiscoverSeriesFiltersCleanup === "function") {
        try { window.__imberioDiscoverSeriesFiltersCleanup(); } catch {}
    }

    const PLUGIN_ID = "DiscoverSeriesFilters.plugin.js";
    const TRAKT_API = "https://api.trakt.tv";
    const DEFAULT_TRAKT_CLIENT_ID = "d399c7f81878e196127c3ff0c18da513328bd730e2cf335d4234a546950c9107";
    const CINEMETA_BASE = "https://v3-cinemeta.strem.io";
    const CACHE_KEY = "imberio_dsf_meta_cache_v1";
    const STYLE_ID = "imberio-dsf-style";
    const TRAKT_CACHE_TTL_MS = 10 * 60_000;
    const TRAKT_CACHE_MAX_ENTRIES = 60;

    const SEASON_OPTIONS = [
        { value: "", label: "All Seasons", shortLabel: "Seasons" },
        { value: "1", label: "1 Season", shortLabel: "1 Season" },
        { value: "2", label: "2 Seasons", shortLabel: "2 Seasons" },
        { value: "3", label: "3 Seasons", shortLabel: "3 Seasons" },
        { value: "4", label: "4 Seasons", shortLabel: "4 Seasons" },
        { value: "5", label: "5 Seasons", shortLabel: "5 Seasons" },
        { value: "6", label: "6 Seasons", shortLabel: "6 Seasons" },
        { value: "7", label: "7 Seasons", shortLabel: "7 Seasons" },
        { value: "8", label: "8 Seasons", shortLabel: "8 Seasons" },
        { value: "9", label: "9 Seasons", shortLabel: "9 Seasons" },
        { value: "10+", label: "10+ Seasons", shortLabel: "10+ Seasons" },
    ];

    const STATUS_OPTIONS = [
        { value: "ended", label: "Ended" },
        { value: "ongoing", label: "Ongoing" },
    ];

    const GENRE_TO_TRAKT_SLUG = {
        action: "action",
        adventure: "adventure",
        animation: "animation",
        anime: "anime",
        biography: "biography",
        comedy: "comedy",
        crime: "crime",
        documentary: "documentary",
        drama: "drama",
        family: "family",
        fantasy: "fantasy",
        history: "history",
        horror: "horror",
        music: "music",
        musical: "musical",
        mystery: "mystery",
        news: "news",
        reality: "reality",
        "reality-tv": "reality",
        romance: "romance",
        "sci-fi": "science-fiction",
        "science fiction": "science-fiction",
        "sci-fi & fantasy": "science-fiction",
        sport: "sporting-event",
        sports: "sporting-event",
        superhero: "superhero",
        suspense: "suspense",
        talk: "talk-show",
        "talk-show": "talk-show",
        thriller: "thriller",
        war: "war",
        western: "western",
    };

    const TARGET_PAGE_MATCHES = 35;
    const WORKER_CONCURRENCY = 24;
    const MAX_TRAKT_WAVES_PER_LOAD = 3;
    const MAX_CINEMETA_SKIPS_PER_LOAD = 8;

    let alive = true;
    let observer = null;
    let syncTimer = null;
    let prewarmTimer = null;
    let autoChainTimer = null;
    let fetchGen = 0;
    let internalNavUntil = 0;
    let prewarmStarted = false;
    let prewarmRunning = false;
    let appendRafId = 0;
    let sentinelObserver = null;
    let activeAbortController = null;
    let prewarmAbortController = null;
    let lastStylesheetCount = -1;

    const traktPageCache = new Map(); // cacheKey -> { ts, items, pageCount }
    const inflightMeta = new Map(); // cacheKey -> Promise<compact | null>

    const state = {
        statusFilter: null, // null | "ended" | "ongoing"
        seasonFilter: "", // "" | "1".."9" | "10+"
        seasonsOpen: false,
        userPickedExtraAfterStatus: false,
        explicitGenrePicked: false,
        ignoreRouteGenre: false,
        lastRouteKey: "",
        lastType: "",
        lastCatalogKey: "",
        lastExtraVal: "",
        items: [],
        renderedCount: 0,
        seenIds: new Set(),
        selectedIndex: 0,
        loading: false,
        loadingMore: false,
        hasMore: true,
        traktPage: 1,
        cinemetaSkip: 0,
        scannedCount: 0,
        autoChainCount: 0,
        error: "",
        nativeLabel2: "",
        nativeLabel3: "",
        candidateQueue: [],
        activeRouteOverride: null,
        lastGridScrollTop: 0,
    };

    let cachedClasses = null;
    let metaCache = loadMetaCache();
    let metaCacheDirty = false;
    let cacheSaveTimer = null;

    function loadMetaCache() {
        try {
            const raw = localStorage.getItem(CACHE_KEY);
            const parsed = raw ? JSON.parse(raw) : null;
            if (parsed && typeof parsed === "object") return parsed;
        } catch {}
        return {};
    }

    function scheduleMetaCacheSave() {
        if (!metaCacheDirty || cacheSaveTimer) return;
        cacheSaveTimer = setTimeout(() => {
            cacheSaveTimer = null;
            metaCacheDirty = false;
            try {
                const keys = Object.keys(metaCache);
                if (keys.length > 900) {
                    keys.sort((a, b) => (metaCache[a]?.ts || 0) - (metaCache[b]?.ts || 0));
                    for (let i = 0; i < keys.length - 800; i++) {
                        delete metaCache[keys[i]];
                    }
                }
                localStorage.setItem(CACHE_KEY, JSON.stringify(metaCache));
            } catch {}
        }, 1200);
    }

    function getTraktClientId() {
        try {
            const raw = localStorage.getItem("tvtc_trakt_v1");
            const parsed = raw ? JSON.parse(raw) : null;
            if (parsed && typeof parsed.clientId === "string" && parsed.clientId.trim().length > 10) {
                return parsed.clientId.trim();
            }
        } catch {}
        return DEFAULT_TRAKT_CLIENT_ID;
    }

    function getStremioCoreTransport() {
        if (window.services?.core?.transport && typeof window.services.core.transport.dispatch === "function") {
            return window.services.core.transport;
        }
        if (window.core && typeof window.core.dispatch === "function") {
            return window.core;
        }
        return null;
    }

    function readLocalLibraryItem(id) {
        let best = null;
        let bestT = -1;
        for (const key of ["library", "library_recent"]) {
            try {
                const raw = localStorage.getItem(key);
                if (!raw) continue;
                const parsed = JSON.parse(raw);
                const item = parsed && parsed.items && parsed.items[id];
                if (!item || typeof item !== "object") continue;
                const t = item._mtime ? Date.parse(item._mtime) : 0;
                const safeT = Number.isFinite(t) ? t : 0;
                if (!best || safeT >= bestT) {
                    best = item;
                    bestT = safeT;
                }
            } catch {}
        }
        return best;
    }

    function isItemInLibrary(id) {
        const it = readLocalLibraryItem(id);
        return Boolean(it && !it.temp && !it.removed);
    }

    function isItemWatched(id, type = "series") {
        const it = readLocalLibraryItem(id);
        if (it && !it.removed && it.state && Number(it.state.flaggedWatched || 0) > 0) return true;
        try {
            const tp = window.TVTimeCalendarTraktDatePicker;
            if (tp && typeof tp.isConnected === "function" && tp.isConnected() && typeof tp.isTitleWatched === "function") {
                return Boolean(tp.isTitleWatched(id, type === "movie" ? "movie" : "series"));
            }
        } catch {}
        return false;
    }

    function createTimedSignal(parentSignal, timeoutMs) {
        const ctrl = new AbortController();
        const tid = setTimeout(() => ctrl.abort(), timeoutMs);
        const onParentAbort = () => ctrl.abort();
        if (parentSignal) {
            if (parentSignal.aborted) {
                clearTimeout(tid);
                ctrl.abort();
                return { signal: ctrl.signal, release: () => {} };
            }
            parentSignal.addEventListener("abort", onParentAbort, { once: true });
        }
        return {
            signal: ctrl.signal,
            release: () => {
                clearTimeout(tid);
                if (parentSignal) parentSignal.removeEventListener("abort", onParentAbort);
            },
        };
    }

    function abortActiveFetches() {
        if (activeAbortController) {
            try { activeAbortController.abort(); } catch {}
            activeAbortController = null;
        }
        if (autoChainTimer) {
            clearTimeout(autoChainTimer);
            autoChainTimer = null;
        }
    }

    function normalizeUrl(url) {
        return String(url || "").trim().replace(/\/+$/, "").toLowerCase();
    }

    function isCatalogGenreRequired(transportUrl, type, catalogId) {
        try {
            const raw = localStorage.getItem("profile");
            const profile = raw ? JSON.parse(raw) : null;
            const addons = Array.isArray(profile?.addons) ? profile.addons : [];
            const targetUrl = normalizeUrl(transportUrl);
            const addon = addons.find(
                (a) =>
                    normalizeUrl(a?.transportUrl) === targetUrl ||
                    (!targetUrl && a?.manifest?.id === "com.linvo.cinemeta")
            );
            if (!addon || !Array.isArray(addon.manifest?.catalogs)) {
                return { required: false, defaultGenre: "" };
            }
            const cat = addon.manifest.catalogs.find((c) => {
                if (!c || c.type !== type || c.id !== catalogId) return false;
                const extras = Array.isArray(c.extra) ? c.extra : [];
                const isSearchOnly =
                    (extras.length === 1 && extras[0]?.name === "search" && extras[0]?.isRequired) ||
                    (Array.isArray(c.extraRequired) && c.extraRequired.length === 1 && c.extraRequired[0] === "search" && extras.length <= 1);
                return !isSearchOnly;
            });
            if (!cat) return { required: false, defaultGenre: "" };
            const extras = Array.isArray(cat.extra) ? cat.extra : [];
            const genreExtra = extras.find((e) => e && e.name === "genre");
            const required =
                Boolean(genreExtra?.isRequired === true) ||
                Boolean(Array.isArray(cat.extraRequired) && cat.extraRequired.includes("genre"));
            const defaultGenre =
                Array.isArray(genreExtra?.options) && genreExtra.options.length
                    ? String(genreExtra.options[0])
                    : Array.isArray(cat.genres) && cat.genres.length
                      ? String(cat.genres[0])
                      : "";
            return { required, defaultGenre };
        } catch {
            return { required: false, defaultGenre: "" };
        }
    }

    function decodeHtmlEntities(str) {
        return String(str ?? "")
            .replace(/&apos;|&#0*39;|&#x0*27;/gi, "'")
            .replace(/&quot;|&#0*34;|&#x0*22;/gi, '"')
            .replace(/&lt;/gi, "<")
            .replace(/&gt;/gi, ">")
            .replace(/&amp;/gi, "&");
    }

    function escapeHtml(str) {
        return decodeHtmlEntities(str)
            .replace(/&/g, "&amp;")
            .replace(/</g, "&lt;")
            .replace(/>/g, "&gt;")
            .replace(/"/g, "&quot;")
            .replace(/'/g, "&#39;");
    }

    // -------------------- Dynamic Native Class Extraction (Zero Hardcoded Hashes) --------------------
    function extractNativeClasses(routeRoot) {
        const cls = cachedClasses || {
            multiselect: "",
            selectInput: "",
            activeMenu: "",
            button: "",
            btnContainer: "",
            buttonOpen: "",
            text: "",
            icon: "",
            dropdown: "",
            dropdownOpen: "",
            option: "",
            optionLabel: "",
            optionDot: "",
            metaItems: "",
            metaItem: "",
            posterShape: "",
            metaLink: "",
            posterContainer: "",
            posterImgLayer: "",
            posterImg: "",
            watchedLayer: "",
            watchedBadge: "",
            watchedIcon: "",
            titleBar: "",
            titleLabel: "",
            toggleOn: "",
        };

        // 1. Extract from live Discover dropdowns & cards (always fill in any still-missing keys!)
        if (routeRoot) {
            const firstMenu = routeRoot.querySelector('[class*="multiselect-menu-"]:not([data-imberio-dsf-seasons])');
            if (firstMenu) {
                for (const tok of firstMenu.classList) {
                    if (/^multiselect-menu-/.test(tok)) cls.multiselect = tok;
                    else if (/^select-input-/.test(tok)) cls.selectInput = tok;
                    else if (/^active-/.test(tok)) cls.activeMenu = tok;
                }
                const btn = firstMenu.querySelector('[role="button"]');
                if (btn) {
                    for (const tok of btn.classList) {
                        if (/^button-container-/.test(tok)) cls.btnContainer = tok;
                        else if (/^button-/.test(tok)) cls.button = tok;
                        else if (/^open-/.test(tok)) cls.buttonOpen = tok;
                    }
                    const txt = btn.querySelector('[class*="text-"]');
                    if (txt) cls.text = Array.from(txt.classList).find((t) => /^text-/.test(t)) || cls.text;
                    const svg = btn.querySelector("svg");
                    if (svg) cls.icon = Array.from(svg.classList).find((t) => /^icon-/.test(t)) || cls.icon;
                }
            }

            // If any native listbox is currently open, read its exact option/label/dot classes directly
            const openListbox = routeRoot.querySelector(
                '[class*="multiselect-menu-"]:not([data-imberio-dsf-seasons]) [role="listbox"]'
            );
            if (openListbox) {
                for (const tok of openListbox.classList) {
                    if (/^dropdown-/.test(tok)) cls.dropdown = tok;
                    else if (/^open-/.test(tok)) cls.dropdownOpen = tok;
                }
                const sampleOpt = openListbox.querySelector('[role="option"]:not([data-dsf-status])');
                if (sampleOpt) {
                    const optTok = Array.from(sampleOpt.classList).find((t) => /^option-/.test(t));
                    if (optTok) cls.option = optTok;
                    const lbl = sampleOpt.querySelector('[class*="label-"]');
                    if (lbl) {
                        const lblTok = Array.from(lbl.classList).find((t) => /^label-/.test(t));
                        if (lblTok) cls.optionLabel = lblTok;
                    }
                }
                const sampleDot = openListbox.querySelector('[role="option"]:not([data-dsf-status]) [class*="icon-"]');
                if (sampleDot) {
                    const dotTok = Array.from(sampleDot.classList).find((t) => /^icon-/.test(t));
                    if (dotTok) cls.optionDot = dotTok;
                }
            }

            const nativeGrid = routeRoot.querySelector('[class*="meta-items-container-"]:not([data-imberio-dsf-grid])');
            if (nativeGrid) {
                if (!cls.metaItems) cls.metaItems = nativeGrid.className;
                const card = nativeGrid.querySelector('[class*="meta-item-container-"]');
                if (card) {
                    for (const tok of card.classList) {
                        if (/^meta-item-container-/.test(tok)) cls.metaItem = tok;
                        else if (/^poster-shape-poster-/.test(tok)) cls.posterShape = tok;
                    }
                    const link = card.querySelector('a[class*="meta-item-link-"]');
                    if (link) cls.metaLink = link.className;
                    const pc = card.querySelector('[class*="poster-container-"]');
                    if (pc) cls.posterContainer = pc.className;
                    const pil = card.querySelector('[class*="poster-image-layer-"]');
                    if (pil) cls.posterImgLayer = pil.className;
                    const pi = card.querySelector('img[class*="poster-image-"]');
                    if (pi) cls.posterImg = pi.className;
                    const tb = card.querySelector('[class*="title-bar-container-"]');
                    if (tb) cls.titleBar = tb.className;
                    const tl = card.querySelector('[class*="title-label-"]');
                    if (tl) cls.titleLabel = tl.className;
                    const wl = card.querySelector('[class*="watched-icon-layer-"]');
                    if (wl) {
                        for (const tok of wl.classList) {
                            if (/^watched-icon-layer-/.test(tok)) cls.watchedLayer = tok;
                            else if (/^watched-badge-/.test(tok)) cls.watchedBadge = tok;
                        }
                        const wi = wl.querySelector("svg");
                        if (wi) cls.watchedIcon = wi.getAttribute("class") || cls.watchedIcon;
                    }
                }
            }
            const nativePreviewForOn = routeRoot.querySelector('[class*="meta-preview-"]:not([data-imberio-dsf-preview])');
            if (nativePreviewForOn && !cls.toggleOn) {
                const toggles = nativePreviewForOn.querySelectorAll('[role="group"] [aria-pressed]');
                for (const btn of toggles) {
                    const onTok = Array.from(btn.classList).find((t) => /^on-[A-Za-z0-9_-]+$/.test(t));
                    if (onTok) {
                        cls.toggleOn = onTok;
                        break;
                    }
                }
            }
        }

        // 2. Scan live stylesheets ONCE (or only if stylesheet count changes) for hashed dropdown/active/open/option/card/toggle classes
        const sheetList = Array.from(document.styleSheets || []);
        const needsSheetScan =
            sheetList.length !== lastStylesheetCount &&
            (!cls.activeMenu ||
                !cls.buttonOpen ||
                !cls.dropdown ||
                !cls.dropdownOpen ||
                !cls.option ||
                !cls.optionLabel ||
                !cls.optionDot ||
                !cls.metaItems ||
                !cls.metaItem ||
                !cls.posterContainer ||
                !cls.watchedLayer ||
                !cls.watchedIcon ||
                !cls.toggleOn);

        if (needsSheetScan) {
            lastStylesheetCount = sheetList.length;
            for (const sheet of sheetList) {
                let rules;
                try {
                    rules = sheet.cssRules;
                } catch {
                    continue;
                }
                if (!rules) continue;
                for (const rule of Array.from(rules)) {
                    const sel = rule.selectorText || "";
                    if (!sel) continue;
                    if (!cls.activeMenu && sel.includes(".multiselect-menu-")) {
                        const m = sel.match(/\.multiselect-menu-[A-Za-z0-9_-]+\.(active-[A-Za-z0-9_-]+)/);
                        if (m) cls.activeMenu = m[1];
                    }
                    if (!cls.buttonOpen && cls.icon && sel.includes(`.${cls.icon}.open-`)) {
                        const m = sel.match(/\.(open-[A-Za-z0-9_-]+)/);
                        if (m) cls.buttonOpen = m[1];
                    }
                    if ((!cls.dropdown || !cls.dropdownOpen) && /\.dropdown-[A-Za-z0-9_-]+\.open-[A-Za-z0-9_-]+/.test(sel)) {
                        const m = sel.match(/\.(dropdown-[A-Za-z0-9_-]+)\.(open-[A-Za-z0-9_-]+)/);
                        if (m) {
                            cls.dropdown = m[1];
                            cls.dropdownOpen = m[2];
                        }
                    }
                    // Exclude .segmented-control-* which also uses .option-* .label-*!
                    if (
                        !cls.optionLabel &&
                        !sel.includes("segmented-control-") &&
                        /^\.option-[A-Za-z0-9_-]+(?:,\s*\.option-[A-Za-z0-9_-]+)?\s+\.label-[A-Za-z0-9_-]+$/.test(sel.trim())
                    ) {
                        const m = sel.match(/\.(option-[A-Za-z0-9_-]+)\s+\.(label-[A-Za-z0-9_-]+)/);
                        if (m) {
                            cls.option = m[1];
                            cls.optionLabel = m[2];
                        }
                    }
                    if (!cls.optionDot && cls.option && sel.includes(`.${cls.option} .icon-`)) {
                        const m = sel.match(/\.(icon-[A-Za-z0-9_-]+)/);
                        if (m) cls.optionDot = m[1];
                    }
                    if (!cls.watchedLayer && /\.watched-icon-layer-[A-Za-z0-9_-]+/.test(sel)) {
                        const m = sel.match(/\.(watched-icon-layer-[A-Za-z0-9_-]+)/);
                        if (m) cls.watchedLayer = m[1];
                    }
                    if (!cls.watchedBadge && /\.watched-badge-[A-Za-z0-9_-]+/.test(sel)) {
                        const m = sel.match(/\.(watched-badge-[A-Za-z0-9_-]+)/);
                        if (m) cls.watchedBadge = m[1];
                    }
                    if (!cls.watchedIcon && cls.watchedLayer && sel.includes(`.${cls.watchedLayer} .icon-`)) {
                        const m = sel.match(/\.(icon-[A-Za-z0-9_-]+)/);
                        if (m) cls.watchedIcon = m[1];
                    }
                    if (!cls.metaItems && /\.discover-container-[^\s]+\s+.*\.meta-items-container-([A-Za-z0-9_-]+)/.test(sel)) {
                        const m = sel.match(/\.(meta-items-container-[A-Za-z0-9_-]+)/);
                        if (m) cls.metaItems = m[1];
                    }
                    if (!cls.metaItem && /\.meta-item-container-([A-Za-z0-9_-]+)/.test(sel)) {
                        const m = sel.match(/\.(meta-item-container-[A-Za-z0-9_-]+)/);
                        if (m) cls.metaItem = m[1];
                    }
                    if (!cls.posterShape && /\.poster-shape-poster-([A-Za-z0-9_-]+)/.test(sel)) {
                        const m = sel.match(/\.(poster-shape-poster-[A-Za-z0-9_-]+)/);
                        if (m) cls.posterShape = m[1];
                    }
                    if (!cls.metaLink && /\.meta-item-link-([A-Za-z0-9_-]+)/.test(sel)) {
                        const m = sel.match(/\.(meta-item-link-[A-Za-z0-9_-]+)/);
                        if (m) cls.metaLink = m[1];
                    }
                    if (!cls.posterContainer && /\.poster-container-([A-Za-z0-9_-]+)/.test(sel)) {
                        const m = sel.match(/\.(poster-container-[A-Za-z0-9_-]+)/);
                        if (m) cls.posterContainer = m[1];
                    }
                    if (!cls.posterImgLayer && /\.poster-image-layer-([A-Za-z0-9_-]+)/.test(sel)) {
                        const m = sel.match(/\.(poster-image-layer-[A-Za-z0-9_-]+)/);
                        if (m) cls.posterImgLayer = m[1];
                    }
                    if (!cls.posterImg && /\.poster-image-([A-Za-z0-9_-]+)/.test(sel)) {
                        const m = sel.match(/\.(poster-image-[A-Za-z0-9_-]+)/);
                        if (m) cls.posterImg = m[1];
                    }
                    if (!cls.titleBar && /\.title-bar-container-([A-Za-z0-9_-]+)/.test(sel)) {
                        const m = sel.match(/\.(title-bar-container-[A-Za-z0-9_-]+)/);
                        if (m) cls.titleBar = m[1];
                    }
                    if (!cls.titleLabel && /\.title-label-([A-Za-z0-9_-]+)/.test(sel)) {
                        const m = sel.match(/\.(title-label-[A-Za-z0-9_-]+)/);
                        if (m) cls.titleLabel = m[1];
                    }
                    if (
                        !cls.toggleOn &&
                        /\.(?:toggle-button-|action-button-|icon-button-|button-container-)[A-Za-z0-9_-]*.*\.on-([A-Za-z0-9_-]+)/.test(sel)
                    ) {
                        const m = sel.match(/\.(on-[A-Za-z0-9_-]+)/);
                        if (m) cls.toggleOn = m[1];
                    }
                }
            }
        }

        cachedClasses = cls;
        return cls;
    }

    function ensureStyle() {
        if (document.getElementById(STYLE_ID) || !document.head) return;
        const st = document.createElement("style");
        st.id = STYLE_ID;
        st.textContent = `
            /* Override Stremio's :nth-child(n+4) hide rule specifically for our Seasons dropdown */
            [class*="discover-container-"] [class*="selectable-inputs-container-"] [data-imberio-dsf-seasons="1"] {
                display: block !important;
                flex: 0 1 15rem !important;
                min-width: 9.5rem !important;
                margin-left: 1.5rem !important;
            }
            [data-imberio-dsf-seasons="1"] [role="listbox"] {
                z-index: 25;
                min-width: max(100%, 10.75rem);
            }
            [data-imberio-dsf-seasons="1"] [role="option"] {
                white-space: nowrap;
            }
            /* Prevent Stremio's desktop overflow filter button from appearing when only our 4th dropdown was added (keep visible on narrow viewports!) */
            @media (min-width: 1024px) {
                [class*="discover-container-"] [class*="selectable-inputs-container-"][data-dsf-native-count="3"] [class*="filter-container-"] [class*="filter-button-"] {
                    display: none !important;
                }
            }
            [data-imberio-dsf-hidden="1"],
            [class*="discover-content-"]:has([data-imberio-dsf-preview="1"]) > [class*="meta-preview-"]:not([data-imberio-dsf-preview="1"]),
            [class*="discover-content-"]:has([data-imberio-dsf-grid="1"]) [class*="meta-items-container-"]:not([data-imberio-dsf-grid="1"]) {
                display: none !important;
            }
            [data-imberio-dsf-status-bar="1"] {
                grid-column: 1 / -1;
                display: flex;
                align-items: center;
                justify-content: center;
                gap: 0.75rem;
                flex-wrap: wrap;
                padding: 1rem 0.5rem 1.75rem;
                color: color-mix(in srgb, var(--foreground-color-primary, #fff) 66%, transparent);
                font-size: 0.875rem;
                font-weight: 500;
                min-height: 2.5rem;
            }
            [data-imberio-dsf-status-bar="1"]:empty {
                padding: 0;
                min-height: 1px;
            }
            [data-imberio-dsf-status-bar="1"] .dsf-load-more-btn {
                border: 1px solid color-mix(in srgb, var(--accent-background-color, #7b5bf5) 45%, rgba(255, 255, 255, 0.16));
                background: color-mix(in srgb, var(--accent-background-color, #7b5bf5) 18%, rgba(255, 255, 255, 0.06));
                color: var(--foreground-color-primary, #ffffff);
                padding: 0.55rem 1.35rem;
                border-radius: 999px;
                font-size: 0.85rem;
                font-weight: 600;
                font-family: inherit;
                cursor: pointer;
                transition: background-color 140ms ease, border-color 140ms ease, transform 120ms ease;
            }
            [data-imberio-dsf-status-bar="1"] .dsf-load-more-btn:hover {
                background: color-mix(in srgb, var(--accent-background-color, #7b5bf5) 32%, rgba(255, 255, 255, 0.1));
                border-color: color-mix(in srgb, var(--accent-background-color, #7b5bf5) 72%, rgba(255, 255, 255, 0.25));
            }
            [data-imberio-dsf-status-bar="1"] .dsf-load-more-btn:active {
                transform: scale(0.97);
            }
            [data-imberio-dsf-preview="1"] [role="group"] [aria-pressed="true"] {
                color: var(--accent-foreground-color, #ffffff);
                background-color: color-mix(in srgb, var(--accent-background-color, #7b5bf5) 28%, transparent);
                border-color: color-mix(in srgb, var(--accent-background-color, #7b5bf5) 60%, transparent);
            }
            [data-imberio-dsf-preview="1"] [role="group"] [aria-pressed="true"] svg {
                color: var(--accent-background-color, #a78bfa);
            }
            [data-imberio-dsf-status-bar="1"] .dsf-spinner {
                width: 0.95rem;
                height: 0.95rem;
                border-radius: 50%;
                border: 2px solid color-mix(in srgb, var(--foreground-color-primary, #fff) 20%, transparent);
                border-top-color: var(--accent-background-color, #7b5bf5);
                animation: dsfSpin 0.7s linear infinite;
            }
            @keyframes dsfSpin {
                to { transform: rotate(360deg); }
            }
            @keyframes dsfShimmer {
                0% { opacity: 0.32; }
                50% { opacity: 0.62; }
                100% { opacity: 0.32; }
            }
            [data-dsf-skel="1"] {
                pointer-events: none;
            }
            [data-dsf-skel="1"] .dsf-skel-box {
                width: 100%;
                aspect-ratio: 2 / 3;
                border-radius: var(--border-radius, 0.75rem);
                background: color-mix(in srgb, var(--foreground-color-primary, #fff) 8%, transparent);
                animation: dsfShimmer 1.2s ease-in-out infinite;
            }
            [data-dsf-skel="1"] .dsf-skel-line {
                height: 0.85rem;
                width: 72%;
                margin: 0.65rem auto 0;
                border-radius: 999px;
                background: color-mix(in srgb, var(--foreground-color-primary, #fff) 7%, transparent);
                animation: dsfShimmer 1.2s ease-in-out infinite;
            }
            [data-imberio-dsf-preview="1"] .dsf-title-fallback {
                font-size: 2rem;
                font-weight: 800;
                line-height: 1.15;
                color: var(--foreground-color-primary, #fff);
                margin-bottom: 0.5rem;
            }
            [data-imberio-dsf-preview="1"] .dsf-fact-pill {
                color: var(--accent-foreground-color, #fff);
                background: color-mix(in srgb, var(--accent-background-color, #7b5bf5) 26%, transparent);
                border: 1px solid color-mix(in srgb, var(--accent-background-color, #7b5bf5) 45%, transparent);
                padding: 0.1rem 0.55rem;
                border-radius: 999px;
                font-size: 0.82rem;
                font-weight: 600;
            }
        `;
        document.head.appendChild(st);
    }

    // -------------------- Route & Eligibility Helpers --------------------
    function parseDiscoverRoute() {
        const hash = String(window.location.hash || "");
        if (!/^#\/discover(\/|\?|$)/i.test(hash)) return null;
        const [pathPart, queryPart] = hash.split("?");
        const segs = pathPart.replace(/^#\/discover\/?/i, "").split("/").filter(Boolean);
        let transportUrl = "";
        let type = "";
        let catalogId = "";
        try {
            if (segs[0]) transportUrl = decodeURIComponent(segs[0]);
            if (segs[1]) type = decodeURIComponent(segs[1]);
            if (segs[2]) catalogId = decodeURIComponent(segs[2]);
        } catch {
            transportUrl = segs[0] || "";
            type = segs[1] || "";
            catalogId = segs[2] || "";
        }
        const params = new URLSearchParams(queryPart || "");
        const genre = params.get("genre") || "";
        return { hash, transportUrl, type: type.toLowerCase(), catalogId, genre };
    }

    function getActiveDiscoverRoot() {
        const roots = Array.from(document.querySelectorAll('[class*="discover-container-"]'));
        for (let i = roots.length - 1; i >= 0; i--) {
            const st = window.getComputedStyle(roots[i]);
            if (st.display !== "none" && st.visibility !== "hidden") return roots[i];
        }
        return null;
    }

    function getNativeDropdowns(routeRoot) {
        if (!routeRoot) return [];
        const container = routeRoot.querySelector('[class*="selectable-inputs-container-"]');
        if (!container) return [];
        return Array.from(container.querySelectorAll('[class*="multiselect-menu-"]:not([data-imberio-dsf-seasons])'));
    }

    function isEligibleSeriesOrAnime(route, nativeMenus) {
        if (!route) return false;
        const firstBtnText = (nativeMenus[0]?.querySelector('[role="button"] [class*="text-"]')?.textContent || "").trim();
        if (route.type === "series" || route.type === "anime") return true;
        if (route.type && route.type !== "series" && route.type !== "anime") {
            return /^(series|tv\s*shows?|anime)$/i.test(firstBtnText);
        }
        return /^(series|tv\s*shows?|anime)$/i.test(firstBtnText);
    }

    function isAnimeContext(route, nativeMenus) {
        if (route?.type === "anime") return true;
        const firstBtnText = (nativeMenus[0]?.querySelector('[role="button"] [class*="text-"]')?.textContent || "").trim();
        if (/^anime$/i.test(firstBtnText)) return true;
        if (/^anime$/i.test(route?.genre || "")) return true;
        const thirdBtnText = (nativeMenus[2]?.querySelector('[role="button"] [class*="text-"]')?.textContent || "").trim();
        if (/^anime$/i.test(thirdBtnText)) return true;
        return false;
    }

    function hasActiveFilter() {
        return Boolean(state.statusFilter || state.seasonFilter);
    }

    function matchesSeasonFilter(seasonCount, filterVal) {
        if (!filterVal) return true;
        if (!Number.isFinite(seasonCount) || seasonCount <= 0) return false;
        if (filterVal === "10+") return seasonCount >= 10;
        const target = Number(filterVal);
        return Number.isFinite(target) && seasonCount === target;
    }

    function matchesStatusFilter(metaStatus, traktStatus, filterVal) {
        if (!filterVal) return true;
        const ms = String(metaStatus || "").trim().toLowerCase();
        const ts = String(traktStatus || "").trim().toLowerCase();
        if (filterVal === "ended") {
            if (ms === "ended" || ms === "canceled" || ms === "cancelled") return true;
            if (ms === "continuing" || ms === "returning series") return false;
            return ts === "ended" || ts === "canceled" || ts === "cancelled";
        }
        if (filterVal === "ongoing") {
            if (ms === "ended" || ms === "canceled" || ms === "cancelled") return false;
            if (ms === "continuing" || ms === "returning series" || ms === "in production") return true;
            return ts === "returning series" || ts === "continuing" || ts === "in production";
        }
        return true;
    }

    // -------------------- Season & Metadata Fetcher (Cinemeta + Active Addon + Trakt) --------------------
    function buildCompactMeta(m, fallbackId, fallbackType, now) {
        const seasonSet = new Set();
        let airedVideoCount = 0;
        const vids = Array.isArray(m.videos) ? m.videos : [];
        for (let i = 0; i < vids.length; i++) {
            const v = vids[i];
            if (!v) continue;
            if (v.released) {
                const relMs = Date.parse(v.released);
                if (!Number.isNaN(relMs) && relMs > now) continue;
            }
            airedVideoCount++;
            const sNum = Number(v.season ?? 0);
            if (sNum > 0) seasonSet.add(sNum);
        }
        // Single-season anime (e.g. Kitsu) often omit `season` or use season 0 on episodes
        const seasonsCount = seasonSet.size > 0 ? seasonSet.size : airedVideoCount > 0 ? 1 : 0;

        const id = String(m.id || fallbackId);
        const isImdb = /^tt\d+$/i.test(id);
        const statusNorm = String(m.status || "").trim().toLowerCase();
        return {
            s: seasonsCount,
            st:
                statusNorm === "ended" || statusNorm === "canceled" || statusNorm === "cancelled" || statusNorm === "finished"
                    ? "ended"
                    : statusNorm === "continuing" || statusNorm === "returning series" || statusNorm === "current" || statusNorm === "ongoing"
                      ? "ongoing"
                      : statusNorm,
            ts: now,
            m: {
                id,
                type: String(m.type || fallbackType || "series").toLowerCase(),
                name: m.name || fallbackId,
                poster: m.poster || (isImdb ? `https://images.metahub.space/poster/small/${id}/img` : ""),
                logo: m.logo || (isImdb ? `https://images.metahub.space/logo/medium/${id}/img` : ""),
                releaseInfo: String(m.releaseInfo || m.year || ""),
                runtime: String(m.runtime || ""),
                imdbRating: String(m.imdbRating || ""),
                description: String(m.description || ""),
                genres: Array.isArray(m.genres) ? m.genres.slice(0, 6) : [],
                cast: Array.isArray(m.cast) ? m.cast.slice(0, 6) : [],
                status: String(m.status || ""),
                trailerYt:
                    Array.isArray(m.trailers) && m.trailers[0]?.source
                        ? String(m.trailers[0].source)
                        : Array.isArray(m.trailerStreams) && m.trailerStreams[0]?.ytId
                          ? String(m.trailerStreams[0].ytId)
                          : "",
            },
        };
    }

    async function fetchItemMeta(id, type, transportUrl, parentSignal) {
        if (!id) return null;
        const isImdb = /^tt\d+$/i.test(id);
        const reqType = String(type || "series").toLowerCase();
        const key = isImdb ? String(id).toLowerCase() : `${reqType}:${String(id).toLowerCase()}`;
        const cached = metaCache[key];
        const now = Date.now();
        if (cached && cached.m) {
            const ttl = cached.st === "ended" ? 7 * 86400_000 : 24 * 3600_000;
            if (now - (cached.ts || 0) < ttl) {
                return cached;
            }
        }
        const existing = inflightMeta.get(key);
        if (existing) return existing;

        const addonBase = transportUrl ? String(transportUrl).replace(/\/manifest\.json$/i, "") : "";
        const isAddonCinemeta = !addonBase || /cinemeta\.strem\.io/i.test(addonBase);

        const tryFetchMetaUrl = async (url) => {
            const { signal, release } = createTimedSignal(parentSignal, 6500);
            try {
                const res = await fetch(url, { signal });
                if (!res.ok) return null;
                const json = await res.json();
                return json?.meta && json.meta.id ? json.meta : null;
            } catch {
                return null;
            } finally {
                release();
            }
        };

        const task = (async () => {
            try {
                let rawMeta = null;
                if (isImdb) {
                    const cmType = reqType === "anime" ? "series" : reqType;
                    rawMeta = await tryFetchMetaUrl(`${CINEMETA_BASE}/meta/${encodeURIComponent(cmType)}/${encodeURIComponent(id)}.json`);
                    if (!rawMeta && !isAddonCinemeta && !parentSignal?.aborted) {
                        rawMeta = await tryFetchMetaUrl(`${addonBase}/meta/${encodeURIComponent(reqType)}/${encodeURIComponent(id)}.json`);
                    }
                } else if (addonBase) {
                    rawMeta = await tryFetchMetaUrl(`${addonBase}/meta/${encodeURIComponent(reqType)}/${encodeURIComponent(id)}.json`);
                }
                if (!rawMeta) return null;

                const compact = buildCompactMeta(rawMeta, id, reqType, now);
                metaCache[key] = compact;
                metaCacheDirty = true;
                scheduleMetaCacheSave();
                return compact;
            } finally {
                inflightMeta.delete(key);
            }
        })();

        inflightMeta.set(key, task);
        return task;
    }

    function passesEpisodePreFilter(airedEps, seasonFilter) {
        // Only apply a safe lower bound so legitimate multi-episode soaps, telenovelas & anime are NEVER dropped
        if (!seasonFilter || !Number.isFinite(airedEps) || airedEps <= 0) return true;
        if (seasonFilter === "10+") return airedEps >= 10;
        const n = Number(seasonFilter);
        if (!Number.isFinite(n) || n <= 1) return true;
        return airedEps >= n;
    }

    function pruneTraktPageCache() {
        const now = Date.now();
        for (const [k, v] of traktPageCache.entries()) {
            if (!v || now - v.ts >= TRAKT_CACHE_TTL_MS) {
                traktPageCache.delete(k);
            }
        }
        while (traktPageCache.size > TRAKT_CACHE_MAX_ENTRIES) {
            const oldestKey = traktPageCache.keys().next().value;
            if (oldestKey === undefined) break;
            traktPageCache.delete(oldestKey);
        }
    }

    async function fetchTraktCandidates(statusFilter, page, opts, parentSignal) {
        const endpoint = opts.endpoint || "/shows/watched/all";
        const params = ["extended=full", "limit=100", `page=${page}`];
        if (statusFilter === "ended") {
            params.push("statuses=ended,canceled");
        } else if (statusFilter === "ongoing") {
            params.push("statuses=returning%20series,in%20production");
        }
        if (opts.isAnime) {
            params.push("genres=anime");
        } else if (opts.genreSlug) {
            params.push(`genres=${encodeURIComponent(opts.genreSlug)}`);
        }
        if (opts.yearFilter) {
            params.push(`years=${encodeURIComponent(opts.yearFilter)}`);
        }

        const queryKey = `${endpoint}?${params.join("&")}`;
        const hit = traktPageCache.get(queryKey);
        if (hit && Date.now() - hit.ts < TRAKT_CACHE_TTL_MS) {
            return { ok: true, items: hit.items, pageCount: hit.pageCount };
        }
        if (hit) traktPageCache.delete(queryKey);

        const cid = getTraktClientId();
        const { signal, release } = createTimedSignal(parentSignal, 9000);
        try {
            const res = await fetch(`${TRAKT_API}${queryKey}`, {
                headers: {
                    "Content-Type": "application/json",
                    "trakt-api-version": "2",
                    "trakt-api-key": cid,
                },
                signal,
            });
            if (!res.ok) return { ok: false, items: [], pageCount: 0 };
            const pageCount = Number(res.headers.get("x-pagination-page-count") || 1);
            const data = await res.json();
            const list = [];
            for (const row of Array.isArray(data) ? data : []) {
                const show = row?.show || row;
                const imdb = show?.ids?.imdb;
                if (!imdb || !/^tt\d+$/i.test(imdb)) continue;
                list.push({
                    imdb: imdb.toLowerCase(),
                    type: opts.routeType || "series",
                    title: String(show.title || imdb),
                    year: show.year ? String(show.year) : "",
                    traktStatus: String(show.status || ""),
                    airedEpisodes: Number(show.aired_episodes || 0),
                    rating: typeof show.rating === "number" ? show.rating.toFixed(1) : "",
                    runtime: show.runtime ? `${show.runtime} min` : "",
                    overview: String(show.overview || ""),
                    genres: Array.isArray(show.genres) ? show.genres : [],
                });
            }
            pruneTraktPageCache();
            traktPageCache.set(queryKey, { ts: Date.now(), items: list, pageCount });
            return { ok: true, items: list, pageCount };
        } catch {
            return { ok: false, items: [], pageCount: 0 };
        } finally {
            release();
        }
    }

    function scheduleIdlePrewarm() {
        if (prewarmStarted || prewarmRunning || !alive) return;
        prewarmStarted = true;
        prewarmTimer = setTimeout(() => {
            prewarmTimer = null;
            if (!alive || hasActiveFilter()) return;
            void runIdlePrewarm();
        }, 1200);
    }

    async function runIdlePrewarm() {
        if (prewarmRunning || !alive) return;
        prewarmRunning = true;
        prewarmAbortController = new AbortController();
        const sig = prewarmAbortController.signal;
        try {
            const [endedRes, ongoingRes] = await Promise.all([
                fetchTraktCandidates("ended", 1, { isAnime: false, genreSlug: "", yearFilter: "", routeType: "series" }, sig),
                fetchTraktCandidates("ongoing", 1, { isAnime: false, genreSlug: "", yearFilter: "", routeType: "series" }, sig),
            ]);
            if (!alive || sig.aborted) return;
            const ids = [];
            const seen = new Set();
            for (const item of [...(endedRes.items || []).slice(0, 60), ...(ongoingRes.items || []).slice(0, 40)]) {
                if (!item.imdb || seen.has(item.imdb) || metaCache[item.imdb]) continue;
                seen.add(item.imdb);
                ids.push(item.imdb);
            }
            let ptr = 0;
            const idleWorker = async () => {
                while (alive && !sig.aborted && !hasActiveFilter() && ptr < ids.length) {
                    const id = ids[ptr++];
                    await fetchItemMeta(id, "series", `${CINEMETA_BASE}/manifest.json`, sig);
                }
            };
            await Promise.all(Array.from({ length: 6 }, idleWorker));
        } catch {
            // Best-effort silent cache warmup
        } finally {
            prewarmRunning = false;
            prewarmAbortController = null;
        }
    }

    async function fetchAddonCatalogCandidates(route, skip, parentSignal) {
        const base = (route.transportUrl || `${CINEMETA_BASE}/manifest.json`).replace(/\/manifest\.json$/i, "");
        const type = route.type || "series";
        const catalogId = route.catalogId || "top";
        const extraParts = [];
        if (route.genre && !state.ignoreRouteGenre) extraParts.push(`genre=${encodeURIComponent(route.genre)}`);
        if (skip > 0) extraParts.push(`skip=${skip}`);
        const extraStr = extraParts.length ? `/${extraParts.join("&")}` : "";
        const url = `${base}/catalog/${encodeURIComponent(type)}/${encodeURIComponent(catalogId)}${extraStr}.json`;
        const { signal, release } = createTimedSignal(parentSignal, 8000);
        try {
            const res = await fetch(url, { signal });
            if (!res.ok) return { ok: false, items: [], hasMore: false };
            const data = await res.json();
            const metas = Array.isArray(data?.metas) ? data.metas : [];
            const items = metas
                .filter((m) => m && m.id)
                .map((m) => ({
                    imdb: String(m.id),
                    type: String(m.type || type || "series").toLowerCase(),
                    transportUrl: route.transportUrl || `${CINEMETA_BASE}/manifest.json`,
                    title: String(m.name || m.id),
                    year: String(m.releaseInfo || m.year || ""),
                    traktStatus: String(m.status || ""),
                    airedEpisodes: 0,
                    rating: String(m.imdbRating || ""),
                    runtime: String(m.runtime || ""),
                    overview: String(m.description || ""),
                    genres: Array.isArray(m.genres) ? m.genres : [],
                    poster: String(m.poster || ""),
                    logo: String(m.logo || ""),
                }));
            return { ok: true, items, hasMore: metas.length >= 20 };
        } catch {
            return { ok: false, items: [], hasMore: false };
        } finally {
            release();
        }
    }

    function resolveQueryExtras(route, nativeMenus) {
        const isAnime = isAnimeContext(route, nativeMenus);
        const rawExtra = state.ignoreRouteGenre ? "" : String(route?.genre || "").trim();
        let genreSlug = "";
        let yearFilter = "";
        if (rawExtra) {
            if (/^\d{4}(-\d{4})?$/.test(rawExtra)) {
                // Honor Year filter whenever filtering by Seasons ONLY, or after user picked an extra in Status mode
                if (!state.statusFilter || state.userPickedExtraAfterStatus) {
                    yearFilter = rawExtra;
                }
            } else if (!/^(all|none|select|all genres)$/i.test(rawExtra)) {
                const lower = rawExtra.toLowerCase();
                genreSlug = GENRE_TO_TRAKT_SLUG[lower] || lower.replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
            }
        }
        return { isAnime, genreSlug, yearFilter, routeType: route?.type || "series" };
    }

    function scheduleIncrementalFlush() {
        if (appendRafId || !alive) return;
        appendRafId = requestAnimationFrame(() => {
            appendRafId = 0;
            if (!alive || !hasActiveFilter()) return;
            syncFilteredGridIncremental(getActiveDiscoverRoot(), false);
        });
    }

    function pushMatchedShow(cand, cm, fallbackType) {
        const seasonsCount = cm ? cm.s : 0;
        const metaStatus = cm ? cm.m.status : "";
        if (state.statusFilter && !matchesStatusFilter(metaStatus, cand.traktStatus, state.statusFilter)) return false;
        if (state.seasonFilter && !matchesSeasonFilter(seasonsCount, state.seasonFilter)) return false;

        const isImdb = /^tt\d+$/i.test(cand.imdb);
        const itemType = cm?.m?.type || cand.type || fallbackType || "series";
        const m = cm?.m || {
            id: cand.imdb,
            type: itemType,
            name: cand.title,
            poster: cand.poster || (isImdb ? `https://images.metahub.space/poster/small/${cand.imdb}/img` : ""),
            logo: cand.logo || (isImdb ? `https://images.metahub.space/logo/medium/${cand.imdb}/img` : ""),
            releaseInfo: cand.year,
            runtime: cand.runtime,
            imdbRating: cand.rating,
            description: cand.overview,
            genres: cand.genres,
            cast: [],
            status: cand.traktStatus,
            trailerYt: "",
        };
        const statusLabel =
            state.statusFilter === "ended"
                ? "Ended"
                : state.statusFilter === "ongoing"
                  ? "Ongoing"
                  : /ended|canceled|finished/i.test(m.status || cand.traktStatus)
                    ? "Ended"
                    : /continuing|returning|current|ongoing/i.test(m.status || cand.traktStatus)
                      ? "Ongoing"
                      : m.status || "";

        state.seenIds.add(cand.imdb);
        state.items.push({
            id: m.id,
            type: itemType,
            name: m.name,
            poster: m.poster || cand.poster || "",
            logo: m.logo || "",
            releaseInfo: m.releaseInfo || cand.year,
            runtime: m.runtime || cand.runtime,
            imdbRating: m.imdbRating || cand.rating,
            description: m.description || cand.overview,
            genres: m.genres?.length ? m.genres : cand.genres,
            cast: m.cast || [],
            status: statusLabel,
            seasonsCount,
            trailerYt: m.trailerYt || "",
        });
        return true;
    }

    async function drainCandidatePool(candidates, targetCount, myGen, route, signal) {
        if (!candidates.length) return;
        const results = new Array(candidates.length);
        let cursor = 0;
        let flushIdx = 0;
        const defaultType = route?.type || "series";
        const defaultTransport = route?.transportUrl || `${CINEMETA_BASE}/manifest.json`;

        const flushInOrder = () => {
            while (
                flushIdx < candidates.length &&
                results[flushIdx] &&
                results[flushIdx].done &&
                state.items.length < targetCount &&
                myGen === fetchGen &&
                alive
            ) {
                const entry = results[flushIdx++];
                if (entry.skipped) continue;
                if (!state.seenIds.has(entry.cand.imdb)) {
                    if (pushMatchedShow(entry.cand, entry.cm, defaultType)) {
                        scheduleIncrementalFlush();
                    }
                }
            }
        };

        const worker = async () => {
            while (myGen === fetchGen && alive && !signal?.aborted && state.items.length < targetCount && cursor < candidates.length) {
                const idx = cursor++;
                const cand = candidates[idx];
                if (state.seenIds.has(cand.imdb)) {
                    results[idx] = { done: true, skipped: true, cand, cm: null };
                    flushInOrder();
                    continue;
                }
                state.scannedCount++;
                const cm = await fetchItemMeta(
                    cand.imdb,
                    cand.type || defaultType,
                    cand.transportUrl || defaultTransport,
                    signal
                );
                if (myGen !== fetchGen || !alive || signal?.aborted) return;
                results[idx] = { done: true, skipped: false, cand, cm };
                flushInOrder();
            }
        };

        await Promise.all(Array.from({ length: Math.min(WORKER_CONCURRENCY, Math.max(1, candidates.length)) }, worker));
        if (myGen !== fetchGen || !alive) return;

        flushInOrder();
        // Save any un-flushed candidates back to the front of candidateQueue in exact deterministic order!
        if (flushIdx < candidates.length) {
            const leftover = [];
            for (let i = flushIdx; i < candidates.length; i++) {
                if (!state.seenIds.has(candidates[i].imdb)) {
                    leftover.push(candidates[i]);
                }
            }
            if (leftover.length) {
                state.candidateQueue.unshift(...leftover);
            }
        }
    }

    async function loadFilteredBatch(reset, routeOverride) {
        const routeRoot = getActiveDiscoverRoot();
        const parsedRoute = parseDiscoverRoute();
        if (!routeRoot || !parsedRoute || !hasActiveFilter()) return;

        if (reset) {
            state.activeRouteOverride = routeOverride || null;
        } else if (routeOverride) {
            state.activeRouteOverride = routeOverride;
        } else if (state.activeRouteOverride && parsedRoute.catalogId === state.activeRouteOverride.catalogId) {
            state.activeRouteOverride = null;
        }
        const route = state.activeRouteOverride ? { ...parsedRoute, ...state.activeRouteOverride } : parsedRoute;
        const nativeMenus = getNativeDropdowns(routeRoot);

        let myGen;
        if (reset) {
            abortActiveFetches();
            activeAbortController = new AbortController();
            myGen = ++fetchGen;
            state.items = [];
            state.renderedCount = 0;
            state.seenIds = new Set();
            state.candidateQueue = [];
            state.selectedIndex = 0;
            state.traktPage = 1;
            state.cinemetaSkip = 0;
            state.scannedCount = 0;
            state.autoChainCount = 0;
            state.hasMore = true;
            state.error = "";
            state.loading = true;
            state.loadingMore = false;
        } else {
            if (state.loading || state.loadingMore || !state.hasMore) return;
            if (!activeAbortController || activeAbortController.signal.aborted) {
                activeAbortController = new AbortController();
            }
            myGen = fetchGen;
            state.loadingMore = true;
        }
        const signal = activeAbortController.signal;

        syncFilteredGridIncremental(routeRoot, reset);

        const targetCount = state.items.length + TARGET_PAGE_MATCHES;
        const extras = resolveQueryExtras(route, nativeMenus);
        // Only source from Trakt when browsing Cinemeta or Trakt catalogs (NEVER override third-party Netflix/TMDB/Kitsu catalogs!)
        const isCinemetaOrTrakt =
            !route.transportUrl || /cinemeta\.strem\.io|trakt/i.test(route.transportUrl);
        const traktEndpoint =
            !state.statusFilter && route.catalogId === "year" ? "/shows/popular" : "/shows/watched/all";

        try {
            if (isCinemetaOrTrakt) {
                let useCinemetaFallback = false;
                let waves = 0;
                while (state.items.length < targetCount && state.hasMore && waves < MAX_TRAKT_WAVES_PER_LOAD) {
                    if (myGen !== fetchGen || !alive || signal.aborted) return;

                    // 1. Drain leftover buffered candidates from previous page before hitting network!
                    if (state.candidateQueue.length > 0) {
                        const buffered = state.candidateQueue.splice(0, 120);
                        await drainCandidatePool(buffered, targetCount, myGen, route, signal);
                        if (myGen !== fetchGen || !alive || signal.aborted) return;
                        if (state.items.length >= targetCount) break;
                    }

                    waves++;
                    // Fetch 2 Trakt pages (200 shows) in parallel in 1 round-trip when filtering by seasons
                    const pagesToFetch = state.seasonFilter ? [state.traktPage, state.traktPage + 1] : [state.traktPage];
                    const pageResults = await Promise.all(
                        pagesToFetch.map((p) =>
                            fetchTraktCandidates(state.statusFilter, p, { ...extras, endpoint: traktEndpoint }, signal)
                        )
                    );
                    if (myGen !== fetchGen || !alive || signal.aborted) return;

                    const okResults = pageResults.filter((r) => r.ok);
                    if (okResults.length === 0) {
                        useCinemetaFallback = true;
                        break;
                    }

                    state.traktPage += pagesToFetch.length;
                    const maxPages = Math.max(...okResults.map((r) => r.pageCount || 1));
                    const merged = [];
                    const batchSeen = new Set();
                    for (const r of okResults) {
                        for (const item of r.items) {
                            if (state.seenIds.has(item.imdb) || batchSeen.has(item.imdb)) continue;
                            batchSeen.add(item.imdb);
                            if (passesEpisodePreFilter(item.airedEpisodes, state.seasonFilter)) {
                                merged.push(item);
                            }
                        }
                    }
                    if (state.traktPage > maxPages || okResults.every((r) => r.items.length === 0)) {
                        state.hasMore = false;
                    }
                    if (merged.length === 0) continue;

                    // Preserve Trakt sort order deterministically!
                    await drainCandidatePool(merged, targetCount, myGen, route, signal);
                }

                if (useCinemetaFallback && state.items.length < targetCount && !signal.aborted) {
                    const fallbackRoute = {
                        transportUrl: `${CINEMETA_BASE}/manifest.json`,
                        type: route.type || "series",
                        catalogId: "top",
                        genre: extras.isAnime
                            ? "Animation"
                            : !state.ignoreRouteGenre && route.genre && !/^\d{4}$/.test(route.genre)
                              ? route.genre
                              : "",
                    };
                    await scanAddonCatalogPages(fallbackRoute, targetCount, myGen, signal);
                }
            } else {
                await scanAddonCatalogPages(route, targetCount, myGen, signal);
            }
        } catch (err) {
            if (myGen === fetchGen && !signal.aborted) {
                state.error = err?.message || "Failed to load filtered series";
            }
        } finally {
            if (myGen === fetchGen && alive) {
                state.loading = false;
                state.loadingMore = false;
                const liveRoot = getActiveDiscoverRoot();
                syncFilteredGridIncremental(liveRoot, false);

                // Prevent infinite scroll deadlock on sparse filters: auto-trigger if sentinel is already intersecting
                if (state.hasMore && !state.error && state.autoChainCount < 2 && liveRoot) {
                    const grid = liveRoot.querySelector('[data-imberio-dsf-grid="1"]');
                    const statusBar = grid?.querySelector('[data-imberio-dsf-status-bar="1"]');
                    if (grid && statusBar) {
                        const gridRect = grid.getBoundingClientRect();
                        const barRect = statusBar.getBoundingClientRect();
                        const needsMoreToFill =
                            grid.scrollHeight <= grid.clientHeight + 160 ||
                            barRect.top <= gridRect.bottom + 200;
                        if (needsMoreToFill) {
                            state.autoChainCount++;
                            autoChainTimer = setTimeout(() => {
                                autoChainTimer = null;
                                if (alive && myGen === fetchGen && hasActiveFilter() && state.hasMore && !state.loading && !state.loadingMore) {
                                    void loadFilteredBatch(false);
                                }
                            }, 80);
                        }
                    }
                }
            }
        }
    }

    async function scanAddonCatalogPages(route, targetCount, myGen, signal) {
        let skipsFetched = 0;
        while (state.items.length < targetCount && state.hasMore && skipsFetched < MAX_CINEMETA_SKIPS_PER_LOAD) {
            if (myGen !== fetchGen || !alive || signal?.aborted) return;
            if (state.candidateQueue.length > 0) {
                const buffered = state.candidateQueue.splice(0, 120);
                await drainCandidatePool(buffered, targetCount, myGen, route, signal);
                if (myGen !== fetchGen || !alive || signal?.aborted) return;
                if (state.items.length >= targetCount) break;
            }
            skipsFetched++;
            const catRes = await fetchAddonCatalogCandidates(route, state.cinemetaSkip, signal);
            if (myGen !== fetchGen || !alive || signal?.aborted) return;
            if (!catRes.ok || catRes.items.length === 0) {
                state.hasMore = false;
                break;
            }
            state.cinemetaSkip += catRes.items.length;
            if (!catRes.hasMore) state.hasMore = false;

            const unseen = catRes.items.filter((c) => !state.seenIds.has(c.imdb));
            await drainCandidatePool(unseen, targetCount, myGen, route, signal);
        }
    }

    // -------------------- Native 4th Dropdown ("Seasons") --------------------
    function getSeasonButtonLabel() {
        const opt = SEASON_OPTIONS.find((o) => o.value === state.seasonFilter);
        return opt ? opt.shortLabel : "Seasons";
    }

    function closeSeasonsDropdown() {
        if (!state.seasonsOpen) return;
        state.seasonsOpen = false;
        const el = document.querySelector('[data-imberio-dsf-seasons="1"]');
        if (el) syncSeasonsDropdownElement(el, getActiveDiscoverRoot());
    }

    function closeOpenNativeDropdowns(routeRoot) {
        if (!routeRoot) return;
        const openNativeBtns = routeRoot.querySelectorAll(
            '[class*="multiselect-menu-"]:not([data-imberio-dsf-seasons]) [role="button"][aria-expanded="true"]'
        );
        openNativeBtns.forEach((btn) => {
            if (btn instanceof HTMLElement) btn.click();
        });
    }

    function syncSeasonsDropdownElement(el, routeRoot) {
        const cls = extractNativeClasses(routeRoot);
        if (cls.activeMenu) {
            const hasAct = el.classList.contains(cls.activeMenu);
            if (hasAct !== state.seasonsOpen) el.classList.toggle(cls.activeMenu, state.seasonsOpen);
        }

        const btn = el.querySelector('[role="button"]');
        if (btn) {
            const exp = state.seasonsOpen ? "true" : "false";
            if (btn.getAttribute("aria-expanded") !== exp) btn.setAttribute("aria-expanded", exp);
            if (cls.buttonOpen && btn.classList.contains(cls.buttonOpen) !== state.seasonsOpen) {
                btn.classList.toggle(cls.buttonOpen, state.seasonsOpen);
            }
            const txt = btn.querySelector('[class*="text-"]');
            const wantedLbl = getSeasonButtonLabel();
            if (txt && txt.textContent !== wantedLbl) txt.textContent = wantedLbl;
            const svg = btn.querySelector("svg");
            if (svg && cls.buttonOpen && svg.classList.contains(cls.buttonOpen) !== state.seasonsOpen) {
                svg.classList.toggle(cls.buttonOpen, state.seasonsOpen);
            }
        }

        let listbox = el.querySelector('[role="listbox"]');
        if (state.seasonsOpen) {
            const lbClass = [cls.dropdown, cls.dropdownOpen].filter(Boolean).join(" ");
            const optClass = [cls.option, cls.btnContainer].filter(Boolean).join(" ");
            const lblClass = cls.optionLabel || "";
            const dotClass = cls.optionDot || "";
            const renderKey = `${state.seasonFilter}|${optClass}|${lblClass}|${dotClass}`;

            if (!listbox) {
                listbox = document.createElement("div");
                listbox.setAttribute("role", "listbox");
                listbox.className = lbClass;
                el.appendChild(listbox);
            } else if (listbox.className !== lbClass) {
                listbox.className = lbClass;
            }

            // Only rebuild option DOM when filter/classes actually change (never wipe mid-click or mid-scroll!)
            if (listbox.dataset.dsfRenderKey !== renderKey) {
                listbox.dataset.dsfRenderKey = renderKey;
                listbox.innerHTML = SEASON_OPTIONS.map((opt) => {
                    const selected = opt.value === state.seasonFilter;
                    return `<div tabindex="0" role="option" aria-selected="${selected ? "true" : "false"}" data-dsf-season="${escapeHtml(opt.value)}" class="${escapeHtml(optClass)}"><div class="${escapeHtml(lblClass)}">${escapeHtml(opt.label)}</div>${selected && dotClass ? `<div class="${escapeHtml(dotClass)}"></div>` : ""}</div>`;
                }).join("");
            }
        } else if (listbox) {
            listbox.remove();
        }
    }

    function mountOrUpdateSeasonsDropdown(routeRoot, nativeMenus, eligible) {
        const existing = routeRoot.querySelector('[data-imberio-dsf-seasons="1"]');
        const container = routeRoot.querySelector('[class*="selectable-inputs-container-"]');
        if (container) {
            container.setAttribute("data-dsf-native-count", String(nativeMenus.length));
        }

        if (!eligible || nativeMenus.length < 2) {
            if (existing) existing.remove();
            state.seasonsOpen = false;
            return;
        }

        const cls = extractNativeClasses(routeRoot);
        const anchorMenu = nativeMenus[nativeMenus.length - 1];
        const parent = anchorMenu.parentElement;
        if (!parent) return;

        let el = existing;
        if (!el) {
            el = document.createElement("div");
            el.setAttribute("data-imberio-dsf-seasons", "1");
            el.className = [cls.multiselect, cls.selectInput].filter(Boolean).join(" ");

            const btn = document.createElement("div");
            btn.setAttribute("tabindex", "0");
            btn.setAttribute("aria-haspopup", "listbox");
            btn.setAttribute("aria-expanded", "false");
            btn.setAttribute("role", "button");
            btn.className = [cls.button, cls.btnContainer].filter(Boolean).join(" ");

            const txt = document.createElement("div");
            txt.className = cls.text || "";
            txt.textContent = getSeasonButtonLabel();
            btn.appendChild(txt);

            const nativeSvg = nativeMenus[0]?.querySelector("svg");
            if (nativeSvg) {
                const caret = nativeSvg.cloneNode(true);
                if (cls.buttonOpen && caret.classList) caret.classList.remove(cls.buttonOpen);
                btn.appendChild(caret);
            }
            el.appendChild(btn);

            const toggleOpen = (e) => {
                e.preventDefault();
                e.stopPropagation();
                const nextOpen = !state.seasonsOpen;
                if (nextOpen) closeOpenNativeDropdowns(getActiveDiscoverRoot());
                state.seasonsOpen = nextOpen;
                syncSeasonsDropdownElement(el, getActiveDiscoverRoot());
            };

            btn.addEventListener("click", toggleOpen);
            btn.addEventListener("keydown", (e) => {
                if (e.key === "Enter" || e.key === " ") {
                    toggleOpen(e);
                } else if (e.key === "ArrowDown" && !state.seasonsOpen) {
                    toggleOpen(e);
                } else if (e.key === "Escape" && state.seasonsOpen) {
                    e.preventDefault();
                    e.stopPropagation();
                    closeSeasonsDropdown();
                }
            });

            el.addEventListener("click", (e) => {
                const t = e.target instanceof Element ? e.target : null;
                const optEl = t?.closest("[data-dsf-season]");
                if (!optEl) return;
                e.preventDefault();
                e.stopPropagation();
                const nextVal = optEl.getAttribute("data-dsf-season") || "";
                state.seasonFilter = nextVal;
                state.seasonsOpen = false;
                syncSeasonsDropdownElement(el, getActiveDiscoverRoot());

                // If picking 2+ Seasons while on the "New -> 2026" year catalog, switch underlying catalog to "top"
                // so multi-season series actually match instead of filtering only current-year premieres.
                let routeOverride = null;
                if (nextVal && nextVal !== "1") {
                    const curRoute = parseDiscoverRoute();
                    if (curRoute && curRoute.catalogId === "year" && curRoute.transportUrl) {
                        const topType = curRoute.type || "series";
                        const genreReq = isCatalogGenreRequired(curRoute.transportUrl, topType, "top");
                        state.ignoreRouteGenre = genreReq.required;
                        internalNavUntil = Date.now() + 1200;
                        routeOverride = { catalogId: "top", genre: "" };
                        window.location.hash = `#/discover/${encodeURIComponent(curRoute.transportUrl)}/${encodeURIComponent(topType)}/top`;
                    }
                } else if (!nextVal && !state.statusFilter) {
                    state.ignoreRouteGenre = false;
                }
                applyFilterStateChange(routeOverride);
            });

            el.addEventListener("keydown", (e) => {
                if (!state.seasonsOpen) return;
                const t = e.target instanceof Element ? e.target : null;
                const optEl = t?.closest("[data-dsf-season]");
                if (e.key === "Escape") {
                    e.preventDefault();
                    e.stopPropagation();
                    closeSeasonsDropdown();
                    btn.focus();
                } else if ((e.key === "Enter" || e.key === " ") && optEl) {
                    e.preventDefault();
                    e.stopPropagation();
                    optEl.click();
                    btn.focus();
                } else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
                    e.preventDefault();
                    const opts = Array.from(el.querySelectorAll("[data-dsf-season]"));
                    if (!opts.length) return;
                    const idx = optEl ? opts.indexOf(optEl) : -1;
                    const nextIdx = e.key === "ArrowDown" ? (idx + 1) % opts.length : (idx - 1 + opts.length) % opts.length;
                    opts[nextIdx]?.focus();
                }
            });
        }

        if (el.parentElement !== parent || el.previousElementSibling !== anchorMenu) {
            anchorMenu.insertAdjacentElement("afterend", el);
        }
        syncSeasonsDropdownElement(el, routeRoot);
    }

    // -------------------- Native 3rd Dropdown Cooperation ("All Genres" when BoardCatalogs hides series:top) --------------------
    function syncThirdDropdown(routeRoot, nativeMenus, route, eligible) {
        const m3 = nativeMenus[2];
        if (!m3) return;
        const txtEl = m3.querySelector('[role="button"] [class*="text-"]');

        if (txtEl) {
            const curText = (txtEl.textContent || "").trim();
            if (!eligible || !hasActiveFilter() || !state.ignoreRouteGenre) {
                if (curText && curText !== "All Genres") {
                    state.nativeLabel3 = curText;
                } else if (curText === "All Genres" && state.nativeLabel3) {
                    txtEl.textContent = state.nativeLabel3;
                }
            } else {
                if (curText && curText !== "All Genres") {
                    state.nativeLabel3 = curText;
                }
                if (txtEl.textContent !== "All Genres") {
                    txtEl.textContent = "All Genres";
                }
            }
        }

        const listbox = m3.querySelector('[role="listbox"]');
        if (!listbox) return;

        const existingAll = listbox.querySelector('[data-dsf-all-genre="1"]');
        const nativeOpts = Array.from(listbox.querySelectorAll('[role="option"]:not([data-dsf-all-genre])'));

        if (!eligible || !hasActiveFilter()) {
            if (existingAll) existingAll.remove();
            for (const opt of nativeOpts) {
                const dot = opt.querySelector('[class*="icon-"]');
                if (dot && dot.style.display === "none") dot.style.display = "";
            }
            return;
        }

        const hasNativeNone = nativeOpts.some((o) => /^(none|all|all\s+genres|select\s+genre)$/i.test((o.textContent || "").trim()));
        const genreReq = route ? isCatalogGenreRequired(route.transportUrl, route.type || "series", route.catalogId || "top") : { required: false };
        const shouldInjectAll = !hasNativeNone && (genreReq.required || state.ignoreRouteGenre || Boolean(route?.genre));

        // Bind native 3rd dropdown options so explicitly clicking even the already-selected `?genre=Action`
        // disables `ignoreRouteGenre` and filters Trakt by Action!
        for (const opt of nativeOpts) {
            const dot = opt.querySelector('[class*="icon-"]');
            if (dot) dot.style.display = state.ignoreRouteGenre ? "none" : "";

            if (!opt.dataset.dsfGenreBound) {
                opt.dataset.dsfGenreBound = "1";
                const onPickNativeGenre = () => {
                    if (!alive || !hasActiveFilter()) return;
                    const lbl = (opt.textContent || "").trim();
                    const wasIgnoring = state.ignoreRouteGenre;
                    if (/^(none|all|all\s+genres)$/i.test(lbl)) {
                        state.ignoreRouteGenre = false;
                        state.explicitGenrePicked = false;
                        state.userPickedExtraAfterStatus = false;
                        if (wasIgnoring) setTimeout(() => { if (alive && hasActiveFilter()) void loadFilteredBatch(true); }, 90);
                        return;
                    }
                    state.ignoreRouteGenre = false;
                    state.explicitGenrePicked = true;
                    state.userPickedExtraAfterStatus = true;
                    state.nativeLabel3 = lbl;
                    // If user explicitly picked the exact genre that Stremio already had in the URL (?genre=Action),
                    // hashchange won't fire, so reload explicitly!
                    const curRoute = parseDiscoverRoute();
                    if (wasIgnoring && curRoute && curRoute.genre && curRoute.genre.toLowerCase() === lbl.toLowerCase()) {
                        setTimeout(() => {
                            if (alive && hasActiveFilter()) {
                                syncThirdDropdown(getActiveDiscoverRoot(), getNativeDropdowns(getActiveDiscoverRoot()), parseDiscoverRoute(), true);
                                void loadFilteredBatch(true);
                            }
                        }, 80);
                    }
                };
                opt.addEventListener("click", onPickNativeGenre, true);
                opt.addEventListener("keydown", (e) => {
                    if (e.key === "Enter" || e.key === " ") onPickNativeGenre();
                }, true);
            }
        }

        if (!shouldInjectAll) {
            if (existingAll) existingAll.remove();
            return;
        }

        const cls = extractNativeClasses(routeRoot);
        const sampleOpt = nativeOpts[0];
        const optClass = sampleOpt
            ? sampleOpt.className.replace(/\bundefined\b/g, "").trim()
            : [cls.option, cls.btnContainer].filter(Boolean).join(" ");
        const lblClass = sampleOpt?.querySelector('[class*="label-"]')?.className || cls.optionLabel || "";
        const dotClass =
            listbox.querySelector('[role="option"]:not([data-dsf-all-genre]) [class*="icon-"]')?.className ||
            cls.optionDot ||
            "";

        if (existingAll) {
            existingAll.setAttribute("aria-selected", state.ignoreRouteGenre ? "true" : "false");
            const existingDot = existingAll.querySelector("[data-dsf-dot]");
            if (state.ignoreRouteGenre && !existingDot && dotClass) {
                const d = document.createElement("div");
                d.className = dotClass;
                d.setAttribute("data-dsf-dot", "1");
                existingAll.appendChild(d);
            } else if (!state.ignoreRouteGenre && existingDot) {
                existingDot.remove();
            }
            return;
        }

        const opt = document.createElement("div");
        opt.setAttribute("tabindex", "0");
        opt.setAttribute("role", "option");
        opt.setAttribute("data-dsf-all-genre", "1");
        opt.setAttribute("aria-selected", state.ignoreRouteGenre ? "true" : "false");
        opt.className = optClass;

        const lbl = document.createElement("div");
        lbl.className = lblClass;
        lbl.textContent = "All Genres";
        opt.appendChild(lbl);

        if (state.ignoreRouteGenre && dotClass) {
            const dot = document.createElement("div");
            dot.className = dotClass;
            dot.setAttribute("data-dsf-dot", "1");
            opt.appendChild(dot);
        }

        const pickAllGenres = (e) => {
            if (!alive) return;
            e.preventDefault();
            e.stopPropagation();
            if (typeof e.stopImmediatePropagation === "function") e.stopImmediatePropagation();
            state.ignoreRouteGenre = true;
            state.explicitGenrePicked = false;
            state.userPickedExtraAfterStatus = false;
            const m3Btn = m3.querySelector('[role="button"]');
            if (m3Btn instanceof HTMLElement) m3Btn.click();
            syncThirdDropdown(getActiveDiscoverRoot(), getNativeDropdowns(getActiveDiscoverRoot()), parseDiscoverRoute(), true);
            void loadFilteredBatch(true);
        };

        opt.addEventListener("click", pickAllGenres, true);
        opt.addEventListener("keydown", (e) => {
            if (e.key === "Enter" || e.key === " ") pickAllGenres(e);
        }, true);

        listbox.insertBefore(opt, listbox.firstChild);
    }

    // -------------------- Native 2nd Dropdown Injection ("Ended" & "Ongoing") --------------------
    function syncSecondDropdownLabel(nativeMenus) {
        const m2 = nativeMenus[1];
        if (!m2) return;
        const txtEl = m2.querySelector('[role="button"] [class*="text-"]');
        if (!txtEl) return;

        const curText = (txtEl.textContent || "").trim();
        if (!state.statusFilter) {
            if (curText !== "Ended" && curText !== "Ongoing") {
                state.nativeLabel2 = curText;
            } else if (state.nativeLabel2) {
                txtEl.textContent = state.nativeLabel2;
            }
            return;
        }
        if (curText && curText !== "Ended" && curText !== "Ongoing") {
            state.nativeLabel2 = curText;
        }
        const wanted = state.statusFilter === "ended" ? "Ended" : "Ongoing";
        if (txtEl.textContent !== wanted) {
            txtEl.textContent = wanted;
        }
    }

    function injectStatusOptionsIntoSecondDropdown(routeRoot, nativeMenus, eligible) {
        const m2 = nativeMenus[1];
        if (!m2) return;
        const listbox = m2.querySelector('[role="listbox"]');
        if (!listbox) return;

        const allNativeOpts = Array.from(listbox.querySelectorAll('[role="option"]:not([data-dsf-status])'));
        const existingCustom = listbox.querySelectorAll("[data-dsf-status]");

        // Do NOT hide "Trakt Recommendations" or touch Movies / non-eligible routes!
        if (!eligible) {
            existingCustom.forEach((n) => n.remove());
            for (const opt of allNativeOpts) {
                if (opt.getAttribute("data-imberio-dsf-hidden") === "1") {
                    opt.removeAttribute("data-imberio-dsf-hidden");
                }
                const dot = opt.querySelector('[class*="icon-"]');
                if (dot && dot.style.display === "none") dot.style.display = "";
            }
            return;
        }

        // Only on eligible Series/Anime routes, hide "Trakt Recommendations" cleanly
        for (const opt of allNativeOpts) {
            const labelTxt = (opt.textContent || "").trim();
            if (/^trakt\s+recommendations?$/i.test(labelTxt)) {
                opt.setAttribute("data-imberio-dsf-hidden", "1");
            }
        }

        const cls = extractNativeClasses(routeRoot);
        const sampleOpt = allNativeOpts.find((o) => o.getAttribute("data-imberio-dsf-hidden") !== "1") || allNativeOpts[0];
        const optClass = sampleOpt
            ? sampleOpt.className.replace(/\bundefined\b/g, "").trim()
            : [cls.option, cls.btnContainer].filter(Boolean).join(" ");
        const lblClass = sampleOpt?.querySelector('[class*="label-"]')?.className || cls.optionLabel || "";
        const dotClass =
            listbox.querySelector('[role="option"]:not([data-dsf-status]) [class*="icon-"]')?.className ||
            cls.optionDot ||
            "";

        // Visually adjust native selected indicator when Ended/Ongoing is active, and support mouse + keyboard selection
        const nativeOpts = allNativeOpts.filter((o) => o.getAttribute("data-imberio-dsf-hidden") !== "1");
        for (const opt of nativeOpts) {
            const dot = opt.querySelector('[class*="icon-"]');
            if (dot) dot.style.display = state.statusFilter ? "none" : "";

            if (!opt.dataset.dsfNativeBound) {
                opt.dataset.dsfNativeBound = "1";
                const clearStatusFromNativePick = () => {
                    if (!alive) return;
                    if (state.statusFilter) {
                        state.statusFilter = null;
                        state.userPickedExtraAfterStatus = false;
                        state.ignoreRouteGenre = false;
                        setTimeout(() => { if (alive) applyFilterStateChange(); }, 120);
                    }
                };
                opt.addEventListener("click", clearStatusFromNativePick, true);
                opt.addEventListener(
                    "keydown",
                    (e) => {
                        if (e.key === "Enter" || e.key === " ") clearStatusFromNativePick();
                    },
                    true
                );
            }
        }

        if (existingCustom.length === STATUS_OPTIONS.length) {
            existingCustom.forEach((node) => {
                const val = node.getAttribute("data-dsf-status");
                const isSel = state.statusFilter === val;
                node.setAttribute("aria-selected", isSel ? "true" : "false");
                const existingDot = node.querySelector("[data-dsf-dot]");
                if (isSel && !existingDot && dotClass) {
                    const d = document.createElement("div");
                    d.className = dotClass;
                    d.setAttribute("data-dsf-dot", "1");
                    node.appendChild(d);
                } else if (!isSel && existingDot) {
                    existingDot.remove();
                }
            });
            return;
        }

        existingCustom.forEach((n) => n.remove());

        // Insert right after "Popular" / "New" (index 2) if available so they are visible without scrolling
        const insertBeforeNode = nativeOpts.length > 2 ? nativeOpts[2] : null;
        for (const item of STATUS_OPTIONS) {
            const opt = document.createElement("div");
            opt.setAttribute("tabindex", "0");
            opt.setAttribute("role", "option");
            opt.setAttribute("data-dsf-status", item.value);
            const isSel = state.statusFilter === item.value;
            opt.setAttribute("aria-selected", isSel ? "true" : "false");
            opt.className = optClass;

            const lbl = document.createElement("div");
            lbl.className = lblClass;
            lbl.textContent = item.label;
            opt.appendChild(lbl);

            if (isSel && dotClass) {
                const dot = document.createElement("div");
                dot.className = dotClass;
                dot.setAttribute("data-dsf-dot", "1");
                opt.appendChild(dot);
            }

            const pickStatus = (e) => {
                e.preventDefault();
                e.stopPropagation();
                if (typeof e.stopImmediatePropagation === "function") e.stopImmediatePropagation();
                state.statusFilter = item.value;
                state.userPickedExtraAfterStatus = false;
                // Close native 2nd dropdown cleanly via its own button
                const m2Btn = m2.querySelector('[role="button"]');
                if (m2Btn instanceof HTMLElement) m2Btn.click();

                // If currently on the "year" catalog (e.g. New -> 2026), switch underlying catalog to "top"
                // so the 3rd dropdown switches cleanly to Genre. If BoardCatalogs made `genre` required on `series:top`,
                // mark `ignoreRouteGenre = true` so Stremio's auto-redirect to `?genre=Action` doesn't lie or filter Trakt!
                let routeOverride = null;
                const curRoute = parseDiscoverRoute();
                if (curRoute && curRoute.catalogId === "year" && curRoute.transportUrl) {
                    const topType = curRoute.type || "series";
                    const genreReq = isCatalogGenreRequired(curRoute.transportUrl, topType, "top");
                    state.ignoreRouteGenre = genreReq.required;
                    state.explicitGenrePicked = false;
                    internalNavUntil = Date.now() + 1200;
                    routeOverride = { catalogId: "top", genre: "" };
                    const topHash = `#/discover/${encodeURIComponent(curRoute.transportUrl)}/${encodeURIComponent(topType)}/top`;
                    window.location.hash = topHash;
                } else if (curRoute && curRoute.catalogId === "top" && curRoute.transportUrl && !state.explicitGenrePicked) {
                    const genreReq = isCatalogGenreRequired(curRoute.transportUrl, curRoute.type || "series", "top");
                    if (
                        genreReq.required &&
                        curRoute.genre &&
                        genreReq.defaultGenre &&
                        curRoute.genre.toLowerCase() === genreReq.defaultGenre.toLowerCase()
                    ) {
                        state.ignoreRouteGenre = true;
                    }
                }
                const liveRoot = getActiveDiscoverRoot();
                const liveMenus = getNativeDropdowns(liveRoot);
                syncSecondDropdownLabel(liveMenus);
                syncThirdDropdown(liveRoot, liveMenus, parseDiscoverRoute(), true);
                applyFilterStateChange(routeOverride);
            };

            opt.addEventListener("click", pickStatus, true);
            opt.addEventListener(
                "keydown",
                (e) => {
                    if (e.key === "Enter" || e.key === " ") pickStatus(e);
                },
                true
            );

            if (insertBeforeNode && insertBeforeNode.parentElement === listbox) {
                listbox.insertBefore(opt, insertBeforeNode);
            } else {
                listbox.appendChild(opt);
            }
        }
    }

    // -------------------- Filtered Grid & Native MetaPreview Rendering --------------------
    function clearFilteredUI(routeRoot) {
        abortActiveFetches();
        if (appendRafId) {
            cancelAnimationFrame(appendRafId);
            appendRafId = 0;
        }
        if (sentinelObserver) {
            sentinelObserver.disconnect();
            sentinelObserver = null;
        }
        state.renderedCount = 0;
        state.activeRouteOverride = null;
        if (!routeRoot) return;
        const customGrid = routeRoot.querySelector('[data-imberio-dsf-grid="1"]');
        if (customGrid) customGrid.remove();
        const customPreview = routeRoot.querySelector('[data-imberio-dsf-preview="1"]');
        if (customPreview) customPreview.remove();
        routeRoot.querySelectorAll('[data-imberio-dsf-hidden="1"]').forEach((el) => {
            el.removeAttribute("data-imberio-dsf-hidden");
        });
    }

    function applyFilterStateChange(routeOverride = null) {
        const routeRoot = getActiveDiscoverRoot();
        if (!routeRoot) return;
        const nativeMenus = getNativeDropdowns(routeRoot);
        syncSecondDropdownLabel(nativeMenus);
        syncThirdDropdown(routeRoot, nativeMenus, parseDiscoverRoute(), true);

        if (!hasActiveFilter()) {
            fetchGen++;
            state.loading = false;
            state.loadingMore = false;
            state.ignoreRouteGenre = false;
            clearFilteredUI(routeRoot);
            return;
        }
        state.activeRouteOverride = routeOverride;
        void loadFilteredBatch(true, routeOverride);
    }

    function buildWatchedBadgeHtml(cls, watchedCls) {
        if (!watchedCls) return "";
        return `<div class="${escapeHtml(watchedCls)}" data-dsf-watched-badge="1"><svg class="${escapeHtml(cls.watchedIcon || "")}" viewBox="0 0 512 512"><path d="M421 128 197 384l-96-96" style="stroke: currentcolor; stroke-linecap: round; stroke-linejoin: round; stroke-width: 60; fill: none;"></path></svg></div>`;
    }

    function updateCardWatchedBadge(routeRoot, itemId, isWatched) {
        if (!routeRoot || !itemId) return;
        const grid = routeRoot.querySelector('[data-imberio-dsf-grid="1"]');
        if (!grid) return;
        const cards = grid.querySelectorAll("[data-dsf-id]");
        for (const card of cards) {
            if (card.getAttribute("data-dsf-id") !== itemId) continue;
            const posterContainer = card.querySelector('[class*="poster-container-"]');
            if (!posterContainer) continue;
            const existing = posterContainer.querySelector('[data-dsf-watched-badge="1"], [class*="watched-icon-layer-"]');
            if (isWatched) {
                if (!existing) {
                    const cls = extractNativeClasses(routeRoot);
                    const watchedCls = [cls.watchedLayer, cls.watchedBadge].filter(Boolean).join(" ");
                    if (watchedCls) {
                        posterContainer.insertAdjacentHTML("beforeend", buildWatchedBadgeHtml(cls, watchedCls));
                    }
                }
            } else if (existing) {
                existing.remove();
            }
        }
    }

    function buildCardElement(it, idx, cls, itemCls, linkCls, watchedCls) {
        const div = document.createElement("div");
        div.className = idx === state.selectedIndex ? `${itemCls} selected` : itemCls;
        div.setAttribute("data-dsf-idx", String(idx));
        div.setAttribute("data-dsf-id", String(it.id));
        const itemType = it.type || "series";
        const watched = isItemWatched(it.id, itemType);
        const watchedHtml = watched ? buildWatchedBadgeHtml(cls, watchedCls) : "";
        div.innerHTML = `<a tabindex="0" title="${escapeHtml(it.name)}" data-index="${idx}" class="${escapeHtml(linkCls)}" href="#/detail/${encodeURIComponent(itemType)}/${encodeURIComponent(it.id)}"><div class="${escapeHtml(cls.posterContainer)}"><div class="${escapeHtml(cls.posterImgLayer)}"><img class="${escapeHtml(cls.posterImg)}" src="${escapeHtml(it.poster)}" alt=" " loading="lazy" decoding="async"></div>${watchedHtml}</div><div class="${escapeHtml(cls.titleBar)}"><div class="${escapeHtml(cls.titleLabel)}">${escapeHtml(it.name)}</div></div></a>`;
        return div;
    }

    function syncFilteredGridIncremental(routeRoot, fullReset) {
        if (!routeRoot || !hasActiveFilter()) return;
        const cls = extractNativeClasses(routeRoot);
        const nativeGrid = routeRoot.querySelector('[class*="meta-items-container-"]:not([data-imberio-dsf-grid])');
        const catalogContainer =
            nativeGrid?.parentElement || routeRoot.querySelector('[class*="catalog-container-"]');
        if (!catalogContainer) return;

        if (nativeGrid && nativeGrid.getAttribute("data-imberio-dsf-hidden") !== "1") {
            nativeGrid.setAttribute("data-imberio-dsf-hidden", "1");
        }
        Array.from(catalogContainer.children).forEach((ch) => {
            if (
                ch.matches('[class*="selectable-inputs-container-"]') ||
                ch.hasAttribute("data-imberio-dsf-grid") ||
                ch === nativeGrid
            ) {
                return;
            }
            if (ch.matches('[class*="message-container-"], [class*="meta-items-container-"]')) {
                if (ch.getAttribute("data-imberio-dsf-hidden") !== "1") {
                    ch.setAttribute("data-imberio-dsf-hidden", "1");
                }
            }
        });

        let grid = catalogContainer.querySelector('[data-imberio-dsf-grid="1"]');
        if (!grid) {
            grid = document.createElement("div");
            grid.setAttribute("data-imberio-dsf-grid", "1");
            grid.className = (cls.metaItems || "").replace(/\banimation-fade-in\b/g, "").trim();
            catalogContainer.appendChild(grid);

            grid.addEventListener(
                "scroll",
                () => {
                    state.lastGridScrollTop = Math.max(0, Math.round(grid.scrollTop || 0));
                    state.autoChainCount = 0;
                    if (state.loading || state.loadingMore || !state.hasMore) return;
                    if (grid.scrollHeight - grid.scrollTop - grid.clientHeight < 950) {
                        void loadFilteredBatch(false);
                    }
                },
                { passive: true }
            );

            grid.addEventListener("click", (e) => {
                const t = e.target instanceof Element ? e.target : null;
                const loadMoreBtn = t?.closest('[data-dsf-load-more="1"]');
                if (loadMoreBtn) {
                    e.preventDefault();
                    e.stopPropagation();
                    state.autoChainCount = 0;
                    void loadFilteredBatch(false);
                    return;
                }
                const cardEl = t?.closest("[data-dsf-idx]");
                if (!cardEl) return;
                if (e.ctrlKey || e.metaKey || e.shiftKey) return;
                e.preventDefault();
                const idx = Number(cardEl.getAttribute("data-dsf-idx"));
                if (Number.isFinite(idx) && idx >= 0 && idx < state.items.length) {
                    if (state.selectedIndex === idx) {
                        const it = state.items[idx];
                        state.lastGridScrollTop = Math.max(0, Math.round(grid.scrollTop || 0));
                        if (it) window.location.hash = `#/detail/${encodeURIComponent(it.type || "series")}/${encodeURIComponent(it.id)}`;
                        return;
                    }
                    state.selectedIndex = idx;
                    grid.querySelectorAll("[data-dsf-idx].selected").forEach((n) => n.classList.remove("selected"));
                    cardEl.classList.add("selected");
                    renderFilteredPreview(routeRoot, true);
                }
            });

            grid.addEventListener("dblclick", (e) => {
                const t = e.target instanceof Element ? e.target : null;
                const cardEl = t?.closest("[data-dsf-idx]");
                if (!cardEl) return;
                const idx = Number(cardEl.getAttribute("data-dsf-idx"));
                const it = state.items[idx];
                if (it) {
                    e.preventDefault();
                    state.lastGridScrollTop = Math.max(0, Math.round(grid.scrollTop || 0));
                    window.location.hash = `#/detail/${encodeURIComponent(it.type || "series")}/${encodeURIComponent(it.id)}`;
                }
            });
        }

        const itemCls = [cls.metaItem, cls.posterShape].filter(Boolean).join(" ");
        const linkCls = cls.metaLink || cls.btnContainer || "";
        const watchedCls = [cls.watchedLayer, cls.watchedBadge].filter(Boolean).join(" ");

        if (fullReset) {
            if (sentinelObserver) {
                sentinelObserver.disconnect();
                sentinelObserver = null;
            }
            grid.innerHTML = "";
            grid.scrollTop = 0;
            state.lastGridScrollTop = 0;
            state.renderedCount = 0;
        }

        // Ensure persistent bottom status/infinite-scroll sentinel exists
        let statusBar = grid.querySelector('[data-imberio-dsf-status-bar="1"]');
        if (!statusBar) {
            statusBar = document.createElement("div");
            statusBar.setAttribute("data-imberio-dsf-status-bar", "1");
            grid.appendChild(statusBar);

            if (typeof IntersectionObserver === "function") {
                sentinelObserver = new IntersectionObserver(
                    (entries) => {
                        if (!alive || state.loading || state.loadingMore || !state.hasMore) return;
                        if (entries.some((ent) => ent.isIntersecting)) {
                            void loadFilteredBatch(false);
                        }
                    },
                    { root: grid, rootMargin: "900px 0px" }
                );
                sentinelObserver.observe(statusBar);
            }
        }

        // Show clean shimmer skeleton cards ONLY while waiting for the very first matches
        if (state.items.length === 0 && state.loading) {
            if (!grid.querySelector('[data-dsf-skel="1"]')) {
                const skelFrag = document.createDocumentFragment();
                for (let s = 0; s < 14; s++) {
                    const sk = document.createElement("div");
                    sk.className = itemCls;
                    sk.setAttribute("data-dsf-skel", "1");
                    sk.innerHTML = `<div class="dsf-skel-box"></div><div class="dsf-skel-line"></div>`;
                    skelFrag.appendChild(sk);
                }
                grid.insertBefore(skelFrag, statusBar);
            }
        } else if (state.items.length > 0) {
            const skels = grid.querySelectorAll('[data-dsf-skel="1"]');
            if (skels.length) skels.forEach((n) => n.remove());
        }

        // Append ONLY newly arrived items (zero destruction/re-decode of existing poster images!)
        if (state.items.length > state.renderedCount) {
            const frag = document.createDocumentFragment();
            for (let idx = state.renderedCount; idx < state.items.length; idx++) {
                frag.appendChild(buildCardElement(state.items[idx], idx, cls, itemCls, linkCls, watchedCls));
            }
            grid.insertBefore(frag, statusBar);
            state.renderedCount = state.items.length;
        }

        // Update bottom status sentinel + sleek "Load More" button whenever hasMore === true (eliminates sparse-filter deadlock!)
        const filterParts = [];
        if (state.statusFilter) filterParts.push(state.statusFilter === "ended" ? "Ended" : "Ongoing");
        if (state.seasonFilter) filterParts.push(getSeasonButtonLabel());
        const filterSummary = filterParts.join(" · ");

        let nextStatusHtml = "";
        if (state.loadingMore) {
            nextStatusHtml = `<div class="dsf-spinner"></div>`;
        } else if (state.error) {
            nextStatusHtml = `<span>${escapeHtml(state.error)}</span>${state.hasMore ? `<button type="button" class="dsf-load-more-btn" data-dsf-load-more="1">Retry</button>` : ""}`;
        } else if (!state.loading && state.hasMore) {
            nextStatusHtml =
                state.items.length === 0
                    ? `<span>No matches yet for ${escapeHtml(filterSummary)}.</span><button type="button" class="dsf-load-more-btn" data-dsf-load-more="1">Load More</button>`
                    : `<button type="button" class="dsf-load-more-btn" data-dsf-load-more="1">Load More</button>`;
        } else if (!state.loading && state.items.length === 0) {
            nextStatusHtml = `<span>No matching series found for ${escapeHtml(filterSummary)}.</span>`;
        }

        if (statusBar.innerHTML !== nextStatusHtml) {
            statusBar.innerHTML = nextStatusHtml;
        }

        renderFilteredPreview(routeRoot, false);
    }

    function renderFilteredPreview(routeRoot, force) {
        if (!routeRoot || !hasActiveFilter()) return;
        const nativePreviews = Array.from(routeRoot.querySelectorAll('[class*="meta-preview-"]:not([data-imberio-dsf-preview])'));
        const nativePreview = nativePreviews[nativePreviews.length - 1] || null;
        const contentHost = nativePreview?.parentElement || routeRoot.querySelector('[class*="discover-content-"]');
        if (!contentHost) return;

        for (const np of nativePreviews) {
            if (np.getAttribute("data-imberio-dsf-hidden") !== "1") {
                np.setAttribute("data-imberio-dsf-hidden", "1");
            }
        }

        const item = state.items[state.selectedIndex] || state.items[0] || null;
        let preview = contentHost.querySelector('[data-imberio-dsf-preview="1"]');
        if (!item) {
            if (preview) preview.remove();
            return;
        }
        // Skip redundant MetaPreview DOM rebuilds while streaming more cards into the grid!
        if (!force && preview && preview.dataset.dsfItemId === item.id) {
            return;
        }

        // Capture exact live MetaPreview classes from native preview element
        const pArtCls = nativePreview?.querySelector('[class*="art-"]')?.className || "";
        const pImgCls = nativePreview?.querySelector('[class*="image-"]')?.className || "";
        const pBodyCls = nativePreview?.querySelector('[class*="body-"]')?.className || "";
        const pLogoCls = nativePreview?.querySelector('[class*="logo-"]')?.className || "";
        const pFactsCls = nativePreview?.querySelector('[class*="facts-"]')?.className || "";
        const pFactCls = nativePreview?.querySelector('[class*="fact-"]')?.className || "";
        const pDescCls = nativePreview?.querySelector('[class*="description-"]')?.className || "";
        const pLinksCls = nativePreview?.querySelector('[class*="links-"]')?.className || "";
        const pLabelCls = nativePreview?.querySelector('[class*="label-"]')?.className || "";
        const pPillsCls = nativePreview?.querySelector('[class*="pills-"]')?.className || "";
        const pPillCls = nativePreview?.querySelector('[class*="pill-"]')?.className || "";
        const pActionsCls = nativePreview?.querySelector('[class*="actions-"]')?.className || "";

        if (!preview) {
            preview = document.createElement("div");
            preview.setAttribute("data-imberio-dsf-preview", "1");
            preview.className = nativePreview ? nativePreview.className : "";
            contentHost.appendChild(preview);
        }
        preview.dataset.dsfItemId = item.id;

        const itemType = item.type || "series";
        const inLib = isItemInLibrary(item.id);
        const watched = isItemWatched(item.id, itemType);
        const detailHref = `#/detail/${encodeURIComponent(itemType)}/${encodeURIComponent(item.id)}`;

        const factsParts = [];
        if (item.releaseInfo) factsParts.push(`<div class="${escapeHtml(pFactCls)}">${escapeHtml(item.releaseInfo)}</div>`);
        if (item.seasonsCount > 0) {
            const sLabel = item.seasonsCount === 1 ? "1 Season" : `${item.seasonsCount} Seasons`;
            factsParts.push(`<div class="${escapeHtml(pFactCls)} dsf-fact-pill">${escapeHtml(sLabel)}</div>`);
        }
        if (item.status) {
            factsParts.push(`<div class="${escapeHtml(pFactCls)} dsf-fact-pill">${escapeHtml(item.status)}</div>`);
        }
        if (item.runtime) factsParts.push(`<div class="${escapeHtml(pFactCls)}">${escapeHtml(item.runtime)}</div>`);
        if (item.imdbRating) factsParts.push(`<div class="${escapeHtml(pFactCls)}">★ ${escapeHtml(item.imdbRating)}</div>`);

        const genresHtml = item.genres?.length
            ? `<div class="${escapeHtml(pLinksCls)}"><div class="${escapeHtml(pLabelCls)}">Genres</div><div class="${escapeHtml(pPillsCls)}">${item.genres
                  .slice(0, 5)
                  .map((g) => `<a tabindex="0" title="${escapeHtml(g)}" class="${escapeHtml(pPillCls)}" href="#/discover/${encodeURIComponent(`${CINEMETA_BASE}/manifest.json`)}/${encodeURIComponent(itemType === "anime" ? "series" : itemType)}/top?genre=${encodeURIComponent(g)}">${escapeHtml(g)}</a>`)
                  .join("")}</div></div>`
            : "";

        const castHtml = item.cast?.length
            ? `<div class="${escapeHtml(pLinksCls)}"><div class="${escapeHtml(pLabelCls)}">Cast</div><div class="${escapeHtml(pPillsCls)}">${item.cast
                  .slice(0, 5)
                  .map((c) => `<a tabindex="0" title="${escapeHtml(c)}" class="${escapeHtml(pPillCls)}" href="#/search?search=${encodeURIComponent(c)}">${escapeHtml(c)}</a>`)
                  .join("")}</div></div>`
            : "";

        // Clone exact native action buttons (Library toggle, Eye watched toggle, Trailer, Show CTA) so 100% of CSS & TVTimeCalendar interception works natively!
        const cls = extractNativeClasses(routeRoot);
        const nativeActions = nativePreview?.querySelector('[class*="actions-"]');
        let actionsEl = null;
        if (nativeActions) {
            actionsEl = nativeActions.cloneNode(true);
            // Keep Trailer button wired when trailerYt exists; hide cleanly only when no trailer is available
            const trailerBtn = actionsEl.querySelector('a[aria-label="Trailer"], a[title="Trailer"], button[aria-label="Trailer"], button[title="Trailer"]');
            if (trailerBtn) {
                if (item.trailerYt) {
                    const ytUrl = `https://www.youtube.com/watch?v=${encodeURIComponent(item.trailerYt)}`;
                    trailerBtn.style.display = "";
                    if (trailerBtn.tagName === "A") {
                        trailerBtn.setAttribute("href", ytUrl);
                        trailerBtn.setAttribute("target", "_blank");
                        trailerBtn.setAttribute("rel", "noopener noreferrer");
                    } else {
                        trailerBtn.addEventListener("click", (e) => {
                            e.preventDefault();
                            e.stopPropagation();
                            window.open(ytUrl, "_blank", "noopener,noreferrer");
                        });
                    }
                } else {
                    trailerBtn.style.display = "none";
                }
            }

            // Wire Library & Watched ToggleButtons without any hardcoded class hashes
            const group = actionsEl.querySelector('[role="group"]');
            if (group) {
                const toggles = Array.from(group.querySelectorAll('[aria-pressed]'));
                const libBtn = toggles[0];
                const eyeBtn = toggles[1];
                const dynamicOnCls =
                    Array.from(libBtn?.classList || []).find((c) => /^on-[A-Za-z0-9_-]+$/.test(c)) ||
                    Array.from(eyeBtn?.classList || []).find((c) => /^on-[A-Za-z0-9_-]+$/.test(c)) ||
                    cls.toggleOn ||
                    "";

                if (libBtn) {
                    libBtn.setAttribute("aria-pressed", inLib ? "true" : "false");
                    libBtn.setAttribute("aria-label", inLib ? "Remove from Library" : "Add to Library");
                    if (dynamicOnCls) libBtn.classList.toggle(dynamicOnCls, inLib);
                    libBtn.addEventListener("click", (e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        const core = getStremioCoreTransport();
                        if (!core) return;
                        const currentlyInLib = libBtn.getAttribute("aria-pressed") === "true";
                        if (currentlyInLib) {
                            core.dispatch({ action: "Ctx", args: { action: "RemoveFromLibrary", args: item.id } });
                        } else {
                            core.dispatch({
                                action: "Ctx",
                                args: {
                                    action: "AddToLibrary",
                                    args: {
                                        id: item.id,
                                        type: itemType,
                                        name: item.name,
                                        poster: item.poster || null,
                                        posterShape: "poster",
                                    },
                                },
                            });
                        }
                        const nextInLib = !currentlyInLib;
                        libBtn.setAttribute("aria-pressed", nextInLib ? "true" : "false");
                        libBtn.setAttribute("aria-label", nextInLib ? "Remove from Library" : "Add to Library");
                        if (dynamicOnCls) libBtn.classList.toggle(dynamicOnCls, nextInLib);
                    });
                }
                if (eyeBtn) {
                    eyeBtn.setAttribute("aria-pressed", watched ? "true" : "false");
                    eyeBtn.setAttribute("aria-label", watched ? "Mark as unwatched" : "Mark as watched");
                    if (dynamicOnCls) eyeBtn.classList.toggle(dynamicOnCls, watched);
                    // Fallback click handler runs if TVTimeCalendar does not intercept; either way sync grid card watched badge!
                    eyeBtn.addEventListener("click", (e) => {
                        if (e.defaultPrevented) {
                            setTimeout(() => {
                                if (!alive) return;
                                const nowWatched = eyeBtn.getAttribute("aria-pressed") === "true" || isItemWatched(item.id, itemType);
                                updateCardWatchedBadge(getActiveDiscoverRoot(), item.id, nowWatched);
                            }, 250);
                            return;
                        }
                        e.preventDefault();
                        const core = getStremioCoreTransport();
                        if (!core) return;
                        const nextW = eyeBtn.getAttribute("aria-pressed") !== "true";
                        core.dispatch({
                            action: "Ctx",
                            args: {
                                action: "MetaItemMarkAsWatched",
                                args: {
                                    meta_item: { id: item.id, type: itemType, name: item.name, poster: item.poster || null, posterShape: "poster" },
                                    is_watched: nextW,
                                },
                            },
                        });
                        eyeBtn.setAttribute("aria-pressed", nextW ? "true" : "false");
                        eyeBtn.setAttribute("aria-label", nextW ? "Mark as unwatched" : "Mark as watched");
                        if (dynamicOnCls) eyeBtn.classList.toggle(dynamicOnCls, nextW);
                        updateCardWatchedBadge(getActiveDiscoverRoot(), item.id, nextW);
                    });
                }
            }

            // Update "Show" primary CTA link
            const showLink = actionsEl.querySelector('a[href*="#/detail/"], a[href*="#/metadetails/"], a[title="Show"]');
            if (showLink) {
                showLink.setAttribute("href", detailHref);
            }
        }

        const logoHtml = item.logo
            ? `<img title="${escapeHtml(item.name)}" class="${escapeHtml(pLogoCls)}" src="${escapeHtml(item.logo)}" alt="${escapeHtml(item.name)}" loading="lazy" data-dsf-logo="1"><div class="dsf-title-fallback" style="display:none">${escapeHtml(item.name)}</div>`
            : `<div class="dsf-title-fallback" style="display:block">${escapeHtml(item.name)}</div>`;

        preview.innerHTML = `
            <div class="${escapeHtml(pArtCls)}" aria-hidden="true">
                ${item.poster ? `<img class="${escapeHtml(pImgCls)}" src="${escapeHtml(item.poster)}" alt="" loading="lazy">` : ""}
            </div>
            <div class="${escapeHtml(pBodyCls)}">
                ${logoHtml}
                <div class="${escapeHtml(pFactsCls)}">${factsParts.join("")}</div>
                <p class="${escapeHtml(pDescCls)}">${escapeHtml(item.description || "No overview available.")}</p>
                ${genresHtml}
                ${castHtml}
            </div>
        `;

        const logoImg = preview.querySelector('[data-dsf-logo="1"]');
        if (logoImg) {
            logoImg.addEventListener("error", () => {
                logoImg.style.display = "none";
                const fb = preview.querySelector(".dsf-title-fallback");
                if (fb instanceof HTMLElement) fb.style.display = "block";
            });
        }

        if (actionsEl) {
            preview.appendChild(actionsEl);
        } else {
            const fallbackAct = document.createElement("div");
            fallbackAct.className = pActionsCls;
            fallbackAct.innerHTML = `<a tabindex="0" title="Show" class="button-container" href="${escapeHtml(detailHref)}">Show</a>`;
            preview.appendChild(fallbackAct);
        }
    }

    // -------------------- Main Sync Loop --------------------
    function syncDiscoverUI() {
        if (!alive) return;
        ensureStyle();

        const route = parseDiscoverRoute();
        const routeRoot = getActiveDiscoverRoot();
        if (!route || !routeRoot) {
            state.seasonsOpen = false;
            return;
        }

        const nativeMenus = getNativeDropdowns(routeRoot);
        if (nativeMenus.length < 2) return;

        const eligible = isEligibleSeriesOrAnime(route, nativeMenus);
        const typeKey = route.type || (nativeMenus[0]?.querySelector('[class*="text-"]')?.textContent || "").trim().toLowerCase();
        const catalogKey = `${route.transportUrl}|${route.type}|${route.catalogId}`;
        const extraVal = route.genre || "";

        if (!eligible) {
            if (hasActiveFilter()) {
                fetchGen++;
                state.statusFilter = null;
                state.seasonFilter = "";
                state.userPickedExtraAfterStatus = false;
                state.ignoreRouteGenre = false;
                state.loading = false;
                state.loadingMore = false;
            }
            mountOrUpdateSeasonsDropdown(routeRoot, nativeMenus, false);
            injectStatusOptionsIntoSecondDropdown(routeRoot, nativeMenus, false);
            syncThirdDropdown(routeRoot, nativeMenus, route, false);
            clearFilteredUI(routeRoot);
            state.lastType = typeKey;
            state.lastCatalogKey = catalogKey;
            state.lastExtraVal = extraVal;
            return;
        }

        // Detect route changes (type switch, native catalog switch, or genre/year switch)
        const typeChanged = Boolean(state.lastType && state.lastType !== typeKey);
        const catalogChanged = Boolean(state.lastCatalogKey && state.lastCatalogKey !== catalogKey);
        const extraChanged = Boolean(state.lastRouteKey && state.lastExtraVal !== extraVal);

        state.lastType = typeKey;
        state.lastCatalogKey = catalogKey;
        state.lastExtraVal = extraVal;
        state.lastRouteKey = route.hash;

        if (typeChanged) {
            state.statusFilter = null;
            state.seasonFilter = "";
            state.userPickedExtraAfterStatus = false;
            state.ignoreRouteGenre = false;
            state.activeRouteOverride = null;
            clearFilteredUI(routeRoot);
        } else if (Date.now() < internalNavUntil) {
            // Preserve active statusFilter, seasonFilter, & ignoreRouteGenre during our automatic year->top switch
            // (even if Stremio immediately auto-redirects to ?genre=Action because BoardCatalogs hid series:top!)
        } else if (catalogChanged) {
            // User switched 2nd dropdown natively (including simultaneous catalog + extra switch like Popular?genre=Drama -> New?genre=2026)
            state.statusFilter = null;
            state.userPickedExtraAfterStatus = false;
            state.ignoreRouteGenre = false;
            state.activeRouteOverride = null;
            if (hasActiveFilter()) {
                void loadFilteredBatch(true);
            } else {
                clearFilteredUI(routeRoot);
            }
        } else if (extraChanged) {
            // User picked a Genre or Year in 3rd dropdown
            state.activeRouteOverride = null;
            state.ignoreRouteGenre = false;
            state.explicitGenrePicked = Boolean(extraVal);
            if (state.statusFilter) state.userPickedExtraAfterStatus = true;
            if (hasActiveFilter()) {
                void loadFilteredBatch(true);
            }
        }

        mountOrUpdateSeasonsDropdown(routeRoot, nativeMenus, true);
        syncSecondDropdownLabel(nativeMenus);
        injectStatusOptionsIntoSecondDropdown(routeRoot, nativeMenus, true);
        syncThirdDropdown(routeRoot, nativeMenus, route, true);
        scheduleIdlePrewarm();

        if (hasActiveFilter()) {
            const hasCustomGrid = Boolean(routeRoot.querySelector('[data-imberio-dsf-grid="1"]'));
            if (!hasCustomGrid && !state.loading) {
                if (state.items.length > 0) {
                    // Returning from Details — remount already-loaded filtered items & restore exact scroll immediately!
                    state.renderedCount = 0;
                    syncFilteredGridIncremental(routeRoot, false);
                    renderFilteredPreview(routeRoot, false);
                    const restoredGrid = routeRoot.querySelector('[data-imberio-dsf-grid="1"]');
                    if (restoredGrid && state.lastGridScrollTop > 0) {
                        const targetTop = state.lastGridScrollTop;
                        restoredGrid.scrollTop = targetTop;
                        requestAnimationFrame(() => {
                            if (restoredGrid.isConnected) restoredGrid.scrollTop = targetTop;
                        });
                    }
                } else {
                    void loadFilteredBatch(true);
                }
            } else {
                const nativeGrid = routeRoot.querySelector('[class*="meta-items-container-"]:not([data-imberio-dsf-grid])');
                const unhiddenNativePreview = routeRoot.querySelector('[class*="meta-preview-"]:not([data-imberio-dsf-preview]):not([data-imberio-dsf-hidden="1"])');
                if ((nativeGrid && nativeGrid.getAttribute("data-imberio-dsf-hidden") !== "1") || unhiddenNativePreview) {
                    syncFilteredGridIncremental(routeRoot, false);
                }
            }
        }
    }

    function scheduleSync() {
        if (!alive || syncTimer) return;
        syncTimer = setTimeout(() => {
            syncTimer = null;
            syncDiscoverUI();
        }, 45);
    }

    function onDocumentMouseDown(e) {
        if (!state.seasonsOpen) return;
        const t = e.target instanceof Element ? e.target : null;
        if (t?.closest('[data-imberio-dsf-seasons="1"]')) return;
        closeSeasonsDropdown();
    }

    function onDocumentKeyDown(e) {
        if (e.key === "Escape" && state.seasonsOpen) {
            e.preventDefault();
            e.stopPropagation();
            closeSeasonsDropdown();
        }
    }

    function onHashChange() {
        closeSeasonsDropdown();
        scheduleSync();
    }

    function onDiscoverReset() {
        if (!alive) return;
        const hadFilters = hasActiveFilter();
        fetchGen++;
        abortActiveFetches();
        state.statusFilter = null;
        state.seasonFilter = "";
        state.seasonsOpen = false;
        state.lastGridScrollTop = 0;
        state.userPickedExtraAfterStatus = false;
        state.explicitGenrePicked = false;
        state.ignoreRouteGenre = false;
        state.loading = false;
        state.loadingMore = false;
        state.activeRouteOverride = null;

        document.querySelectorAll('[class*="discover-container-"]').forEach((root) => {
            clearFilteredUI(root);
            const nativeMenus = getNativeDropdowns(root);
            syncSecondDropdownLabel(nativeMenus);
            syncThirdDropdown(root, nativeMenus, parseDiscoverRoute(), true);
            const seasonsEl = root.querySelector('[data-imberio-dsf-seasons="1"]');
            if (seasonsEl) syncSeasonsDropdownElement(seasonsEl, root);
        });
        if (hadFilters) scheduleSync();
    }

    function onPluginsChanged(e) {
        if (e?.detail?.pluginName === PLUGIN_ID && e.detail.loaded === false) {
            cleanup();
        }
    }

    function cleanup() {
        alive = false;
        fetchGen++;
        abortActiveFetches();
        if (prewarmAbortController) {
            try { prewarmAbortController.abort(); } catch {}
            prewarmAbortController = null;
        }
        if (prewarmTimer) { clearTimeout(prewarmTimer); prewarmTimer = null; }
        if (autoChainTimer) { clearTimeout(autoChainTimer); autoChainTimer = null; }
        if (observer) { try { observer.disconnect(); } catch {} observer = null; }
        if (sentinelObserver) { try { sentinelObserver.disconnect(); } catch {} sentinelObserver = null; }
        if (appendRafId) { cancelAnimationFrame(appendRafId); appendRafId = 0; }
        if (syncTimer) { clearTimeout(syncTimer); syncTimer = null; }
        if (cacheSaveTimer) { clearTimeout(cacheSaveTimer); cacheSaveTimer = null; }

        document.removeEventListener("mousedown", onDocumentMouseDown, true);
        document.removeEventListener("keydown", onDocumentKeyDown, true);
        window.removeEventListener("hashchange", onHashChange);
        window.removeEventListener("imberio:discover-reset", onDiscoverReset);
        window.removeEventListener("imberio:plugins-changed", onPluginsChanged);

        // Clean up across ALL .route-container / discover-container nodes (even hidden background routes when disabled from Settings!)
        document.querySelectorAll('[data-imberio-dsf-seasons="1"]').forEach((n) => n.remove());
        document.querySelectorAll("[data-dsf-status]").forEach((n) => n.remove());
        document.querySelectorAll('[data-dsf-all-genre="1"]').forEach((n) => n.remove());
        document.querySelectorAll('[data-imberio-dsf-grid="1"]').forEach((n) => n.remove());
        document.querySelectorAll('[data-imberio-dsf-preview="1"]').forEach((n) => n.remove());
        document.querySelectorAll('[data-imberio-dsf-hidden="1"]').forEach((el) => {
            el.removeAttribute("data-imberio-dsf-hidden");
        });
        document.querySelectorAll("[data-dsf-native-count]").forEach((el) => {
            el.removeAttribute("data-dsf-native-count");
        });
        document.querySelectorAll('[class*="discover-container-"]').forEach((root) => {
            const nativeMenus = getNativeDropdowns(root);
            if (nativeMenus[1] && state.nativeLabel2) {
                const txt = nativeMenus[1].querySelector('[role="button"] [class*="text-"]');
                if (txt && (txt.textContent === "Ended" || txt.textContent === "Ongoing")) {
                    txt.textContent = state.nativeLabel2;
                }
            }
            if (nativeMenus[2] && state.nativeLabel3) {
                const txt = nativeMenus[2].querySelector('[role="button"] [class*="text-"]');
                if (txt && txt.textContent === "All Genres") {
                    txt.textContent = state.nativeLabel3;
                }
            }
            root.querySelectorAll('[role="option"] [class*="icon-"]').forEach((dot) => {
                if (dot instanceof HTMLElement && dot.style.display === "none") {
                    dot.style.display = "";
                }
            });
            root.querySelectorAll("[data-dsf-native-bound], [data-dsf-genre-bound]").forEach((opt) => {
                opt.removeAttribute("data-dsf-native-bound");
                opt.removeAttribute("data-dsf-genre-bound");
            });
        });

        document.getElementById(STYLE_ID)?.remove();
        delete window.__imberioDiscoverSeriesFiltersCleanup;
    }

    function init() {
        if (!alive) return;
        if (!document.body) {
            document.addEventListener("DOMContentLoaded", init, { once: true });
            return;
        }
        observer = new MutationObserver((mutations) => {
            if (!alive || !/^#\/discover(\/|\?|$)/i.test(window.location.hash || "")) return;
            // Ignore mutations originating solely inside our own injected controls/grid/preview
            const hasExternalMutation = mutations.some((m) => {
                const t = m.target instanceof Element ? m.target : m.target?.parentElement;
                return !t || !t.closest('[data-imberio-dsf-seasons="1"], [data-imberio-dsf-grid="1"], [data-imberio-dsf-preview="1"]');
            });
            if (hasExternalMutation) scheduleSync();
        });
        observer.observe(document.body, { childList: true, subtree: true });
        document.addEventListener("mousedown", onDocumentMouseDown, true);
        document.addEventListener("keydown", onDocumentKeyDown, true);
        window.addEventListener("hashchange", onHashChange);
        window.addEventListener("imberio:discover-reset", onDiscoverReset);
        window.addEventListener("imberio:plugins-changed", onPluginsChanged);
        syncDiscoverUI();
    }

    window.__imberioDiscoverSeriesFiltersCleanup = cleanup;

    init();
})();

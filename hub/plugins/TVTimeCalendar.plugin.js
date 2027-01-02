/**
 * @name TVTime Calendar
 * @description TV Time-style upcoming schedule, Trakt watch stats, and read-only friends' calendars through StremioSync.
 * @version 3.4.7
 * @author iiMBdr
 * @default true
 * @updateUrl https://raw.githubusercontent.com/iiMBdr/iMBerio/main/hub/plugins/TVTimeCalendar.plugin.js
 */

(function () {
    "use strict";

    const PLUGIN_FILENAME = "TVTimeCalendar.plugin.js";
    if (typeof window.__imberioTvTimeCalendarCleanup === "function") {
        try { window.__imberioTvTimeCalendarCleanup(); } catch {}
    }
    if (window.__tvTimeCalendarLoaded) return;
    window.__tvTimeCalendarLoaded = true;

    let alive = true;
    const _intervals = [];
    const _timeouts = new Set();
    const _globalListeners = [];
    const addInterval = (fn, ms) => {
        const id = setInterval(() => { if (alive) fn(); }, ms);
        _intervals.push(id);
        return id;
    };
    const addTimeout = (fn, ms) => {
        const id = setTimeout(() => {
            _timeouts.delete(id);
            if (alive) fn();
        }, ms);
        _timeouts.add(id);
        return id;
    };
    const onGlobal = (target, type, fn, opts) => {
        target.addEventListener(type, fn, opts);
        _globalListeners.push([target, type, fn, opts]);
    };

    const STORAGE_KEYS = {
        TRAKT: "tvtc_trakt_v1",
        PREFS: "tvtc_prefs_v2",
        HIDDEN_SHOWS: "tvtc_hidden_shows_v1",
        LOCAL_WATCHED: "tvtc_local_watched_v1",
        CUSTOM_LISTS: "tvtc_custom_lists_v1",
        FRIEND_CACHE: "tvtc_friend_cache_v1",
        FRIEND_TRAKT_MAP: "tvtc_friend_trakt_v1",
        LIKED_COMMENTS: "tvtc_liked_comments_v1",
        DROPPED_SHOWS: "tvtc_dropped_shows_v1",
        STREAK_CACHE: "tvtc_streak_v1",
        OFFLINE_QUEUE: "tvtc_offline_queue_v1",
        HIDDEN_RECENT: "tvtc_hidden_recent_v1",
        TIER_MEDIA_CLASS: "tvtc_tier_media_class_v1",
    };

    const VALID_TIER_TABS = new Set(["all", "series", "movie", "anime", "cartoon"]);
    const TIER_CAT_ORDER = ["series", "movie", "anime", "cartoon"];
    const TIER_CAT_LABELS = {
        all: "All",
        series: "Shows",
        movie: "Movies",
        anime: "Anime",
        cartoon: "Cartoons",
    };
    const TIER_CARD_TAG_LABELS = {
        series: "TV",
        movie: "Movie",
        anime: "Anime",
        cartoon: "Cartoon",
    };

    const DEFAULT_STATS_ORDER = [
        "hero",
        "lists",
        "kpis",
        "top_shows",
        "recent_networks_genres",
        "activity_charts",
        "milestones",
    ];

    const STATS_SECTION_LABELS = {
        hero: "Watch Time Summary",
        lists: "My Lists & Tiers",
        kpis: "Key Metrics",
        top_shows: "Most-Watched Series & Movies",
        recent_networks_genres: "Recently Logged, Networks & Genres",
        activity_charts: "Decades, Activity & Rhythm",
        milestones: "Milestones",
    };

    const TIER_COLORS = {
        S: "#f59e0b",
        A: "#8b5cf6",
        B: "#38bdf8",
        C: "#34d399",
        D: "#fb923c",
        F: "#fb7185",
    };

    const LIST_COLOR_PALETTE = [
        "#f59e0b",
        "#8b5cf6",
        "#38bdf8",
        "#34d399",
        "#fb7185",
        "#fb923c",
        "#c084fc",
        "#2dd4bf",
    ];

    const TRAKT_API = "https://api.trakt.tv";
    const TRAKT_AUTH = "https://auth.trakt.tv";
    const DEFAULT_TRAKT_CLIENT_ID = "XkIXTZ9J4UJqvTpLnXYMneW57CFrHFFmqsSz_MuAr8U";
    const DEFAULT_REDIRECT_URI = "https://web.stremio.com/";
    const CINEMETA_BASE = "https://v3-cinemeta.strem.io";
    const STREMIO_API = "https://api.strem.io/api";
    const STREMIO_TRAKT_VAULT_ID = "imberio:trakt:vault:v1";
    const STREMIO_TRAKT_VAULT_PREFIX = "imberio_trakt_v1:";

    // Fetch 180 days (~6 months) of upcoming Trakt releases in 30-day slices + all future Cinemeta dates
    const TRAKT_UPCOMING_DAYS = 180;
    const TRAKT_RECENT_DAYS = 14;

    // -------------------- Crisp Monochrome SVG Icons --------------------
    const ICONS = {
        refresh: `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12a9 9 0 1 1-2.64-6.36"/><polyline points="21 3 21 9 15 9"/></svg>`,
        search: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>`,
        play: `<svg width="13" height="13" viewBox="0 0 24 24" fill="currentColor"><polygon points="6 4 20 12 6 20 6 4"/></svg>`,
        check: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>`,
        close: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>`,
        eyeOff: `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94"/><path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19"/><line x1="1" y1="1" x2="23" y2="23"/></svg>`,
        chevron: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="9 18 15 12 9 6"/></svg>`,
        chevronDown: `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="6 9 12 15 18 9"/></svg>`,
        plus: `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>`,
        edit: `<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg>`,
        arrowUp: `<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><polyline points="18 15 12 9 6 15"/></svg>`,
        arrowDown: `<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><polyline points="6 9 12 15 18 9"/></svg>`,
        grip: `<svg width="13" height="13" viewBox="0 0 24 24" fill="currentColor"><circle cx="9" cy="6" r="1.6"/><circle cx="15" cy="6" r="1.6"/><circle cx="9" cy="12" r="1.6"/><circle cx="15" cy="12" r="1.6"/><circle cx="9" cy="18" r="1.6"/><circle cx="15" cy="18" r="1.6"/></svg>`,
        layout: `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="6" rx="1.5"/><rect x="3" y="13" width="8" height="8" rx="1.5"/><rect x="14" y="13" width="7" height="8" rx="1.5"/></svg>`,
        list: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="8" y1="6" x2="21" y2="6"/><line x1="8" y1="12" x2="21" y2="12"/><line x1="8" y1="18" x2="21" y2="18"/><line x1="3" y1="6" x2="3.01" y2="6"/><line x1="3" y1="12" x2="3.01" y2="12"/><line x1="3" y1="18" x2="3.01" y2="18"/></svg>`,
        heart: `<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"/></svg>`,
        comment: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M7.9 20A9 9 0 1 0 4 16.1L2 22Z"/><circle cx="8.5" cy="12" r="1" fill="currentColor" stroke="none"/><circle cx="12" cy="12" r="1" fill="currentColor" stroke="none"/><circle cx="15.5" cy="12" r="1" fill="currentColor" stroke="none"/></svg>`,
        commentsLip: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round"><path d="M7.9 20A9 9 0 1 0 4 16.1L2 22Z"/><circle cx="8.5" cy="12" r="1.05" fill="currentColor" stroke="none"/><circle cx="12" cy="12" r="1.05" fill="currentColor" stroke="none"/><circle cx="15.5" cy="12" r="1.05" fill="currentColor" stroke="none"/></svg>`,
        external: `<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><polyline points="15 3 21 3 21 9"/><line x1="10" y1="14" x2="21" y2="3"/></svg>`,
        clock: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>`,
        tv: `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="7" width="20" height="15" rx="2" ry="2"/><polyline points="17 2 12 7 7 2"/></svg>`,
        film: `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="2" width="20" height="20" rx="2.18" ry="2.18"/><line x1="7" y1="2" x2="7" y2="22"/><line x1="17" y1="2" x2="17" y2="22"/><line x1="2" y1="12" x2="22" y2="12"/></svg>`,
        star: `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg>`,
        flame: `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.38-.5-2-1-3-1.072-2.143-.224-4.054 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.153.433-2.294 1-3a2.5 2.5 0 0 0 2.5 2.5z"/></svg>`,
        award: `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="8" r="7"/><polyline points="8.21 13.89 7 23 12 20 17 23 15.79 13.88"/></svg>`,
        download: `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>`,
        sparkles: `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3l1.9 5.3L19 10l-5.1 1.7L12 17l-1.9-5.3L5 10l5.1-1.7L12 3z"/><path d="M19 15l.9 2.1L22 18l-2.1.9L19 21l-.9-2.1L16 18l2.1-.9L19 15z"/></svg>`,
    };

    // -------------------- Storage & State --------------------
    function readJSON(key, fallback) {
        try {
            const raw = localStorage.getItem(key);
            if (!raw) return fallback;
            return JSON.parse(raw);
        } catch {
            return fallback;
        }
    }

    function writeJSON(key, val) {
        try {
            localStorage.setItem(key, JSON.stringify(val));
        } catch (err) {
            console.warn("[TVTimeCalendar] Failed saving", key, err);
        }
    }

    function getStremioProfile() {
        return readJSON("profile", null);
    }

    const defaultPrefs = {
        tab: "upcoming", // "upcoming" | "recent" | "shows" | "stats"
        showSort: "next",
        upcomingView: "date", // "date" | "show"
        statsOrder: DEFAULT_STATS_ORDER.slice(),
    };

    const LEGACY_STATS_IDS = new Set([
        "monthly",
        "genres_rhythm",
        "networks_ratings",
        "history",
        "decades_ratings",
        "activity_rhythm",
    ]);
    function normalizeStatsOrder(order) {
        if (Array.isArray(order) && order.some((id) => LEGACY_STATS_IDS.has(id))) {
            return DEFAULT_STATS_ORDER.slice();
        }
        const out = [];
        if (Array.isArray(order)) {
            for (const id of order) {
                if (DEFAULT_STATS_ORDER.includes(id) && !out.includes(id)) out.push(id);
            }
        }
        for (const id of DEFAULT_STATS_ORDER) {
            if (!out.includes(id)) out.push(id);
        }
        return out;
    }

    function normalizeCustomLists(raw) {
        if (!Array.isArray(raw)) return [];
        const out = [];
        for (const item of raw.slice(0, 40)) {
            if (!item || typeof item !== "object") continue;
            const kind = item.kind === "tier" ? "tier" : "custom";
            const tier = kind === "tier" && TIER_COLORS[item.tier] ? item.tier : kind === "tier" ? "S" : "";
            const color = typeof item.color === "string" && /^#[0-9a-fA-F]{3,8}$/.test(item.color)
                ? item.color
                : (kind === "tier" ? TIER_COLORS[tier] : "#8b5cf6");
            const name = String(item.name || (kind === "tier" ? `${tier}-Tier` : "Custom List")).trim().slice(0, 48);
            const id = typeof item.id === "string" && item.id.trim()
                ? item.id.trim().slice(0, 48)
                : `lst_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
            const items = Array.isArray(item.items)
                ? item.items.slice(0, 200).filter((it) => it && typeof it.imdb === "string" && /^tt\d+$/i.test(it.imdb)).map((it) => ({
                      imdb: it.imdb,
                      type: it.type === "movie" ? "movie" : "series",
                      category: it.category === "anime" || it.category === "cartoon" ? it.category : "",
                      title: String(it.title || it.imdb).slice(0, 120),
                      year: String(it.year || "").slice(0, 12),
                      poster: typeof it.poster === "string" && /^https?:\/\//i.test(it.poster)
                          ? it.poster.slice(0, 320)
                          : `https://images.metahub.space/poster/small/${it.imdb}/img`,
                  }))
                : [];
            const defaultTab = typeof item.defaultTab === "string" && VALID_TIER_TABS.has(item.defaultTab) ? item.defaultTab : "";
            out.push({ id, name, kind, tier, color, defaultTab, items });
        }
        return out;
    }

    let prefs = Object.assign({}, defaultPrefs, readJSON(STORAGE_KEYS.PREFS, {}));
    prefs.statsOrder = normalizeStatsOrder(prefs.statsOrder);
    if (prefs.upcomingView !== "show") prefs.upcomingView = "date";
    let customLists = normalizeCustomLists(readJSON(STORAGE_KEYS.CUSTOM_LISTS, []));
    const tierMediaClassCache = (() => {
        const raw = readJSON(STORAGE_KEYS.TIER_MEDIA_CLASS, {});
        return raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {};
    })();
    const tierClassInFlight = new Set();

    function saveTierMediaClassCache() {
        const keys = Object.keys(tierMediaClassCache);
        if (keys.length > 3000) {
            for (const k of keys.slice(0, keys.length - 2500)) delete tierMediaClassCache[k];
        }
        writeJSON(STORAGE_KEYS.TIER_MEDIA_CLASS, tierMediaClassCache);
    }

    function classifyMediaBucket(type, genres, country, language) {
        const mediaType = type === "movie" ? "movie" : "series";
        const gList = Array.isArray(genres) ? genres.map((g) => String(g || "").trim().toLowerCase()) : [];
        const hasAnime = gList.includes("anime");
        const hasAnimation = gList.includes("animation");
        if (hasAnime) return "anime";
        if (hasAnimation) {
            const cStr = String(country || "").trim();
            const firstCountry = cStr.split(",")[0].trim().toLowerCase();
            const langStr = String(language || "").trim().toLowerCase();
            const isJapanese =
                /^(jp|jpn|japan)$/.test(firstCountry) ||
                /^(ja|jpn|japanese)$/.test(langStr);
            return isJapanese ? "anime" : "cartoon";
        }
        return mediaType;
    }

    function getTierItemCategory(it, showsByImdb = null, moviesByImdb = null) {
        const mediaType = it?.type === "movie" ? "movie" : "series";
        const imdb = String(it?.imdb || "").trim().toLowerCase();
        if (it?.category === "anime" || it?.category === "cartoon") return it.category;
        const k = imdb ? `${mediaType}:${imdb}` : "";
        if (k && VALID_TIER_TABS.has(tierMediaClassCache[k]) && tierMediaClassCache[k] !== "all") {
            return tierMediaClassCache[k];
        }
        const meta =
            mediaType === "movie"
                ? (moviesByImdb ? moviesByImdb.get(imdb) : state.movies.find((m) => String(m.imdb || "").toLowerCase() === imdb))
                : (showsByImdb ? showsByImdb.get(imdb) : state.shows.find((s) => String(s.imdb || "").toLowerCase() === imdb));
        if (meta && Array.isArray(meta.genres) && meta.genres.length > 0) {
            const bucket = classifyMediaBucket(mediaType, meta.genres, meta.country, meta.language);
            if (k) tierMediaClassCache[k] = bucket;
            return bucket;
        }
        return mediaType;
    }

    let tierHydrateRunning = false;
    async function hydrateMissingTierCategories(lists, readOnly = false) {
        if (tierHydrateRunning || !Array.isArray(lists) || !lists.length) return;
        const showsByImdb = new Map(state.shows.map((s) => [String(s.imdb || "").toLowerCase(), s]));
        const moviesByImdb = new Map(state.movies.map((m) => [String(m.imdb || "").toLowerCase(), m]));
        const pending = [];
        const queuedKeys = new Set();

        for (const list of lists) {
            if (!Array.isArray(list?.items)) continue;
            for (const it of list.items) {
                const imdb = String(it?.imdb || "").trim().toLowerCase();
                if (!/^tt\d+$/i.test(imdb)) continue;
                const mediaType = it.type === "movie" ? "movie" : "series";
                const k = `${mediaType}:${imdb}`;
                if (tierMediaClassCache[k] || tierClassInFlight.has(k) || queuedKeys.has(k)) continue;
                const meta = mediaType === "movie" ? moviesByImdb.get(imdb) : showsByImdb.get(imdb);
                if (meta && Array.isArray(meta.genres) && meta.genres.length > 0) {
                    const bucket = classifyMediaBucket(mediaType, meta.genres, meta.country, meta.language);
                    tierMediaClassCache[k] = bucket;
                    if (!readOnly && (bucket === "anime" || bucket === "cartoon") && it.category !== bucket) {
                        it.category = bucket;
                    }
                    continue;
                }
                queuedKeys.add(k);
                pending.push({ imdb, mediaType, key: k });
            }
        }

        if (!pending.length) return;
        tierHydrateRunning = true;
        let changed = false;
        let customListsMutated = false;
        try {
            const batchSize = 5;
            for (let i = 0; i < Math.min(pending.length, 40); i += batchSize) {
                const slice = pending.slice(i, i + batchSize);
                await Promise.all(
                    slice.map(async (job) => {
                        tierClassInFlight.add(job.key);
                        try {
                            const res = await fetch(`https://v3-cinemeta.strem.io/meta/${job.mediaType}/${encodeURIComponent(job.imdb)}.json`);
                            if (!res.ok) {
                                tierMediaClassCache[job.key] = job.mediaType;
                                return;
                            }
                            const json = await res.json();
                            const m = json?.meta;
                            const bucket = m
                                ? classifyMediaBucket(job.mediaType, m.genres, m.country, m.language)
                                : job.mediaType;
                            tierMediaClassCache[job.key] = bucket;
                            changed = true;
                            if (!readOnly) {
                                const tagCat = bucket === "anime" || bucket === "cartoon" ? bucket : "";
                                for (const cl of customLists) {
                                    if (!Array.isArray(cl.items)) continue;
                                    for (const it of cl.items) {
                                        if (String(it.imdb || "").toLowerCase() === job.imdb && (it.type === "movie" ? "movie" : "series") === job.mediaType) {
                                            if ((it.category || "") !== tagCat) {
                                                it.category = tagCat;
                                                customListsMutated = true;
                                            }
                                        }
                                    }
                                }
                            }
                        } catch {
                            // Leave uncached for next visit on transient network error
                        } finally {
                            tierClassInFlight.delete(job.key);
                        }
                    })
                );
            }
            if (changed) saveTierMediaClassCache();
            if (customListsMutated) saveCustomLists();
        } finally {
            tierHydrateRunning = false;
        }
        if (changed && isCalendarRoute() && !state.pickerModal) render();
    }
    let traktConfig = Object.assign(
        {
            clientId: "",
            redirectUri: DEFAULT_REDIRECT_URI,
            accessToken: "",
            refreshToken: "",
            expiresAt: 0,
            username: "",
            slug: "",
            name: "",
            updatedAt: 0,
        },
        readJSON(STORAGE_KEYS.TRAKT, {})
    );
    if (!traktConfig.redirectUri) traktConfig.redirectUri = DEFAULT_REDIRECT_URI;
    if (
        (!traktConfig.clientId ||
            (!traktConfig.accessToken && traktConfig.clientId === "VL9tCk5eRt1AUxmoAO52eurijy64uz2MQn1zO1LX3Ns")) &&
        DEFAULT_TRAKT_CLIENT_ID
    ) {
        traktConfig.clientId = DEFAULT_TRAKT_CLIENT_ID;
    }

    let hiddenShows = new Set(readJSON(STORAGE_KEYS.HIDDEN_SHOWS, []));
    let hiddenRecentItems = new Set(readJSON(STORAGE_KEYS.HIDDEN_RECENT, []));
    let droppedShows = new Set(readJSON(STORAGE_KEYS.DROPPED_SHOWS, []));
    let localWatched = new Set(readJSON(STORAGE_KEYS.LOCAL_WATCHED, []));
    let likedComments = new Set(readJSON(STORAGE_KEYS.LIKED_COMMENTS, []).map(Number).filter(Boolean));

    function saveHiddenRecentItems() {
        writeJSON(STORAGE_KEYS.HIDDEN_RECENT, Array.from(hiddenRecentItems).slice(-300));
        notifySnapshotUpdated();
    }

    function recentFeedTitleKey(f) {
        if (!f) return "";
        if (f.imdb) return `t:${f.imdb}`;
        if (f.link) return `t:${f.link}`;
        return f.title ? `t:${String(f.title).toLowerCase()}` : "";
    }

    function recentFeedEntryKey(f) {
        if (!f) return "";
        if (f.entryId) return `e:${f.entryId}`;
        const ts = f.watchedAt ? new Date(f.watchedAt).getTime() : 0;
        return `e:${f.imdb || f.title || ""}:${Number.isFinite(ts) ? ts : 0}`;
    }

    function isRecentFeedItemHidden(f) {
        if (!hiddenRecentItems.size || !f) return false;
        const tk = recentFeedTitleKey(f);
        const ek = recentFeedEntryKey(f);
        return Boolean((tk && hiddenRecentItems.has(tk)) || (ek && hiddenRecentItems.has(ek)));
    }

    function saveDroppedShows() {
        writeJSON(STORAGE_KEYS.DROPPED_SHOWS, Array.from(droppedShows));
        notifySnapshotUpdated();
    }

    function saveLikedComments() {
        writeJSON(STORAGE_KEYS.LIKED_COMMENTS, Array.from(likedComments).slice(-500));
    }

    const state = {
        loading: false,
        loadingWatchHistory: false,
        watchHistoryAt: 0,
        lastFetchedAt: 0,
        error: "",
        searchQuery: "",
        episodes: [],
        shows: [],
        traktWatchedSet: new Set(),
        watchedMoviesSet: new Set(),
        stats: null, // Computed rich stats payload
        openCurtains: new Map(), // epKey -> { scope: "episode"|"show", sort: "likes"|"newest"|"highest" }
        lightboxUrl: "",
        showTraktModal: false,
        traktAuthFlow: null,
        traktCloudStatus: "idle", // "idle" | "syncing" | "synced" | "error"
        traktCloudError: "",
        toast: null,
        toastTimer: null,
        countdownTimer: null,
        friendView: null, // Read-only snapshot received from a StremioSync friend
        watchedCatalog: [], // Combined deduplicated series + movies for list picker
        movies: [], // Watched & watchlisted movies from Trakt for My Shows tab
        showsTypeFilter: "series", // "series" | "movie"
        watchlistSet: new Set(), // "series:tt..." | "movie:tt..." synced with Trakt Watchlist
        editingStatsLayout: false,
        listModal: null,
        pickerModal: null,
        friendListTabs: {}, // listId -> "series" | "movie" (read-only friend view tab overrides)
        expandedUpcomingShows: new Set(),
        dragStatId: null,
        heroInsightsExpanded: false,
        originChartMode: "countries", // "countries" | "languages"
        topMediaTab: "series", // "series" | "movies"
        historySyncStatus: { syncing: false, complete: false, count: 0, page: 0, totalPages: 0, syncedAt: 0 },
        lastStatsRawInputs: null,
    };

    // -------------------- Incremental Local Trakt History Cache (IndexedDB) --------------------
    const HISTORY_IDB_NAME = "tvtc_history_cache_v1";
    const HISTORY_IDB_STORE = "users";
    let historyIdbPromise = null;
    let historySyncPromise = null;
    let liveStreakData = { count: 0, longest: 0, lastWatchedYmd: "", slug: "", updatedAt: 0 };

    function openHistoryIDB() {
        if (historyIdbPromise) return historyIdbPromise;
        historyIdbPromise = new Promise((resolve) => {
            if (typeof indexedDB === "undefined") {
                resolve(null);
                return;
            }
            try {
                const req = indexedDB.open(HISTORY_IDB_NAME, 1);
                req.onupgradeneeded = () => {
                    const db = req.result;
                    if (!db.objectStoreNames.contains(HISTORY_IDB_STORE)) {
                        db.createObjectStore(HISTORY_IDB_STORE, { keyPath: "slug" });
                    }
                };
                req.onsuccess = () => resolve(req.result);
                req.onerror = () => resolve(null);
            } catch {
                resolve(null);
            }
        });
        return historyIdbPromise;
    }

    async function idbGetHistory(slug) {
        const key = String(slug || "").trim().toLowerCase();
        if (!key) return null;
        const db = await openHistoryIDB();
        if (!db) return null;
        return new Promise((resolve) => {
            try {
                const tx = db.transaction(HISTORY_IDB_STORE, "readonly");
                const req = tx.objectStore(HISTORY_IDB_STORE).get(key);
                req.onsuccess = () => resolve(req.result || null);
                req.onerror = () => resolve(null);
            } catch {
                resolve(null);
            }
        });
    }

    async function idbPutHistory(record) {
        if (!record || !record.slug) return;
        const db = await openHistoryIDB();
        if (!db) return;
        return new Promise((resolve) => {
            try {
                const tx = db.transaction(HISTORY_IDB_STORE, "readwrite");
                tx.objectStore(HISTORY_IDB_STORE).put(record);
                tx.oncomplete = () => resolve();
                tx.onerror = () => resolve();
            } catch {
                resolve();
            }
        });
    }

    function normalizeCompactHistoryRow(h) {
        if (!h) return null;
        // Already compact format
        if ((h.t === "e" || h.t === "m") && typeof h.at === "number" && Number.isFinite(h.at)) {
            return h;
        }
        if (!h.watched_at) return null;
        const ms = Date.parse(h.watched_at);
        if (!Number.isFinite(ms)) return null;
        if (h.type === "episode" && h.show && h.episode) {
            if (Number(h.episode.season) === 0) return null;
            return {
                id: h.id ? String(h.id) : `e:${h.show.ids?.imdb || h.show.title || ""}:${h.episode.season}:${h.episode.number}:${ms}`,
                t: "e",
                at: ms,
                s: String(h.show.title || h.show.ids?.imdb || "Show"),
                im: String(h.show.ids?.imdb || ""),
                se: Number(h.episode.season || 0),
                ep: Number(h.episode.number || 0),
                et: String(h.episode.title || ""),
            };
        }
        if (h.type === "movie" && h.movie) {
            return {
                id: h.id ? String(h.id) : `m:${h.movie.ids?.imdb || h.movie.title || ""}:${ms}`,
                t: "m",
                at: ms,
                s: String(h.movie.title || h.movie.ids?.imdb || "Movie"),
                im: String(h.movie.ids?.imdb || ""),
                yr: Number(h.movie.year || 0),
            };
        }
        return null;
    }

    function mergeCompactHistory(existingItems, rawNewRows) {
        const byId = new Map();
        for (const it of existingItems || []) {
            const norm = normalizeCompactHistoryRow(it);
            if (norm) byId.set(norm.id, norm);
        }
        for (const raw of rawNewRows || []) {
            const norm = normalizeCompactHistoryRow(raw);
            if (norm) byId.set(norm.id, norm);
        }
        const merged = Array.from(byId.values());
        merged.sort((a, b) => b.at - a.at);
        return merged;
    }

    function localDayIndexFromYMD(ymd) {
        const parts = String(ymd || "").split("-");
        if (parts.length !== 3) return null;
        const y = Number(parts[0]);
        const m = Number(parts[1]);
        const d = Number(parts[2]);
        if (!y || !m || !d) return null;
        return Math.round(new Date(y, m - 1, d, 12, 0, 0, 0).getTime() / 86400000);
    }

    function computeStreakMetricsFromEvents(events, nowDate = new Date()) {
        const daySet = new Set();
        for (const ev of events || []) {
            const ms = typeof ev.at === "number" ? ev.at : Date.parse(ev.watched_at || "");
            if (!Number.isFinite(ms)) continue;
            if (ev.type === "episode" && Number(ev.episode?.season) === 0) continue;
            daySet.add(toLocalYMD(new Date(ms)));
        }

        const todayYmd = toLocalYMD(nowDate);
        const yest = new Date(nowDate.getFullYear(), nowDate.getMonth(), nowDate.getDate() - 1, 12);
        const yesterdayYmd = toLocalYMD(yest);

        // Current active streak: today or yesterday keeps streak alive; missing a full day resets to 0
        let currentStreak = 0;
        let lastActiveYmd = "";
        const cursor = new Date(nowDate.getFullYear(), nowDate.getMonth(), nowDate.getDate(), 12);
        if (daySet.has(todayYmd)) {
            lastActiveYmd = todayYmd;
        } else if (daySet.has(yesterdayYmd)) {
            lastActiveYmd = yesterdayYmd;
            cursor.setDate(cursor.getDate() - 1);
        }
        if (lastActiveYmd) {
            while (daySet.has(toLocalYMD(cursor))) {
                currentStreak++;
                cursor.setDate(cursor.getDate() - 1);
            }
        }

        // Longest consecutive-day binge streak across all cached history
        const sortedDays = Array.from(daySet)
            .map((ymd) => ({ ymd, idx: localDayIndexFromYMD(ymd) }))
            .filter((x) => x.idx !== null)
            .sort((a, b) => a.idx - b.idx);

        let longestStreak = 0;
        let longestStart = "";
        let longestEnd = "";
        let runLen = 0;
        let runStart = "";
        let prevIdx = null;
        for (const item of sortedDays) {
            if (prevIdx !== null && item.idx === prevIdx + 1) {
                runLen++;
            } else {
                runLen = 1;
                runStart = item.ymd;
            }
            prevIdx = item.idx;
            if (runLen >= longestStreak) {
                longestStreak = runLen;
                longestStart = runStart;
                longestEnd = item.ymd;
            }
        }

        return {
            currentStreak,
            lastActiveYmd,
            longestStreak,
            longestStart,
            longestEnd,
            activeDaysSet: daySet,
        };
    }

    function loadPersistedStreakSummary() {
        const saved = readJSON(STORAGE_KEYS.STREAK_CACHE, null);
        if (!saved || typeof saved !== "object") return;
        const slug = String(traktConfig.slug || traktConfig.username || "").trim().toLowerCase();
        if (!isTraktConnected() || (slug && saved.slug && saved.slug !== slug)) {
            liveStreakData = { count: 0, longest: 0, lastWatchedYmd: "", slug: "", updatedAt: 0 };
            return;
        }
        const now = new Date();
        const todayYmd = toLocalYMD(now);
        const yestYmd = toLocalYMD(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1, 12));
        const stillAlive = saved.lastWatchedYmd === todayYmd || saved.lastWatchedYmd === yestYmd;
        liveStreakData = {
            count: stillAlive ? Math.max(0, Number(saved.count) || 0) : 0,
            longest: Math.max(0, Number(saved.longest) || 0),
            lastWatchedYmd: saved.lastWatchedYmd || "",
            slug: saved.slug || slug,
            updatedAt: Number(saved.updatedAt) || 0,
        };
    }

    function updateLiveStreak(count, longest, lastWatchedYmd, slug) {
        const cleanSlug = String(slug || traktConfig.slug || traktConfig.username || "").trim().toLowerCase();
        liveStreakData = {
            count: isTraktConnected() ? Math.max(0, Number(count) || 0) : 0,
            longest: Math.max(0, Number(longest) || 0),
            lastWatchedYmd: String(lastWatchedYmd || ""),
            slug: cleanSlug,
            updatedAt: Date.now(),
        };
        writeJSON(STORAGE_KEYS.STREAK_CACHE, liveStreakData);
        syncNavbarStreakBadge();
    }

    async function traktFetchHistoryPageWithBackoff(path) {
        for (let attempt = 0; attempt < 3; attempt++) {
            try {
                return await traktFetchRaw(path);
            } catch (err) {
                const m = String(err?.message || "").match(/wait\s+(\d+)s/i);
                if (m && attempt < 2) {
                    const waitMs = Math.min(15000, (Number(m[1]) || 3) * 1000 + 350);
                    await new Promise((r) => setTimeout(r, waitMs));
                    continue;
                }
                throw err;
            }
        }
        return null;
    }

    async function syncTraktHistoryIncremental(userSlug, opts = {}) {
        const { forceFull = false, allowBackfill = true } = opts;
        const slug = String(userSlug || traktConfig.slug || traktConfig.username || "").trim().toLowerCase();
        if (!isTraktConnected() || !slug) return { items: [], complete: false, syncedAt: 0 };

        if (historySyncPromise && !forceFull) {
            return historySyncPromise;
        }

        const run = (async () => {
            let record = forceFull ? null : await idbGetHistory(slug);
            const existingItems = Array.isArray(record?.items) ? record.items : [];

            // Fast path: full history already cached -> pull ONLY newer entries using start_at!
            if (record && record.complete && record.lastWatchedAt && !forceFull) {
                state.historySyncStatus = {
                    syncing: true,
                    complete: true,
                    count: existingItems.length,
                    page: 1,
                    totalPages: 1,
                    syncedAt: record.syncedAt || 0,
                };
                try {
                    const startMs = Date.parse(record.lastWatchedAt);
                    const startIso = Number.isFinite(startMs)
                        ? new Date(startMs + 1000).toISOString()
                        : record.lastWatchedAt;
                    const newRows = await traktFetchAllPages(
                        `/sync/history?start_at=${encodeURIComponent(startIso)}`,
                        250,
                        10
                    ).catch(() => []);
                    const merged = newRows.length ? mergeCompactHistory(existingItems, newRows) : existingItems;
                    const newestAt = merged.length ? new Date(merged[0].at).toISOString() : record.lastWatchedAt;
                    const nextRecord = {
                        slug,
                        version: 1,
                        complete: true,
                        lastWatchedAt: newestAt,
                        syncedAt: Date.now(),
                        items: merged,
                    };
                    await idbPutHistory(nextRecord);
                    state.historySyncStatus = {
                        syncing: false,
                        complete: true,
                        count: merged.length,
                        page: 1,
                        totalPages: 1,
                        syncedAt: nextRecord.syncedAt,
                    };
                    const sm = computeStreakMetricsFromEvents(merged);
                    updateLiveStreak(sm.currentStreak, sm.longestStreak, sm.lastActiveYmd, slug);
                    return nextRecord;
                } catch {
                    state.historySyncStatus.syncing = false;
                    const sm = computeStreakMetricsFromEvents(existingItems);
                    updateLiveStreak(sm.currentStreak, sm.longestStreak, sm.lastActiveYmd, slug);
                    return record;
                }
            }

            // Initial one-time backfill (or manual full resync)
            state.historySyncStatus = {
                syncing: true,
                complete: false,
                count: existingItems.length,
                page: 1,
                totalPages: 1,
                syncedAt: record?.syncedAt || 0,
            };

            const limit = 500;
            const firstResp = await traktFetchHistoryPageWithBackoff(`/sync/history?page=1&limit=${limit}`);
            if (!firstResp || firstResp.status === 204) {
                const emptyRec = { slug, version: 1, complete: true, lastWatchedAt: "", syncedAt: Date.now(), items: [] };
                await idbPutHistory(emptyRec);
                state.historySyncStatus = { syncing: false, complete: true, count: 0, page: 1, totalPages: 1, syncedAt: emptyRec.syncedAt };
                updateLiveStreak(0, 0, "", slug);
                return emptyRec;
            }
            const firstRows = await firstResp.json().catch(() => []);
            const totalPages = Math.min(80, Math.max(1, parseInt(firstResp.headers.get("X-Pagination-Page-Count") || "1", 10) || 1));
            let merged = mergeCompactHistory(forceFull ? [] : existingItems, Array.isArray(firstRows) ? firstRows : []);
            const firstSm = computeStreakMetricsFromEvents(merged);
            updateLiveStreak(firstSm.currentStreak, firstSm.longestStreak, firstSm.lastActiveYmd, slug);

            const baseRec = {
                slug,
                version: 1,
                complete: totalPages <= 1,
                lastWatchedAt: merged.length ? new Date(merged[0].at).toISOString() : "",
                syncedAt: Date.now(),
                items: merged,
            };
            await idbPutHistory(baseRec);
            state.historySyncStatus = {
                syncing: totalPages > 1 && allowBackfill,
                complete: totalPages <= 1,
                count: merged.length,
                page: 1,
                totalPages,
                syncedAt: baseRec.syncedAt,
            };

            if (totalPages > 1 && allowBackfill) {
                // Continue full backfill politely in background (2 pages/batch + 220ms pause) so UI stays instant
                void (async () => {
                    let allMerged = merged;
                    let completed = true;
                    try {
                        for (let p = 2; p <= totalPages; p += 2) {
                            const pages = p + 1 <= totalPages ? [p, p + 1] : [p];
                            const batch = await Promise.all(
                                pages.map((pg) =>
                                    traktFetchHistoryPageWithBackoff(`/sync/history?page=${pg}&limit=${limit}`)
                                        .then((r) => (r && r.status !== 204 ? r.json().catch(() => []) : []))
                                        .catch(() => {
                                            completed = false;
                                            return [];
                                        })
                                )
                            );
                            const flat = [];
                            for (const chunk of batch) if (Array.isArray(chunk)) flat.push(...chunk);
                            allMerged = mergeCompactHistory(allMerged, flat);
                            state.historySyncStatus = {
                                syncing: true,
                                complete: false,
                                count: allMerged.length,
                                page: Math.min(totalPages, p + 1),
                                totalPages,
                                syncedAt: Date.now(),
                            };
                            if (p + 2 <= totalPages) await new Promise((r) => setTimeout(r, 220));
                        }
                    } catch {
                        completed = false;
                    }
                    const finalRec = {
                        slug,
                        version: 1,
                        complete: completed,
                        lastWatchedAt: allMerged.length ? new Date(allMerged[0].at).toISOString() : "",
                        syncedAt: Date.now(),
                        items: allMerged,
                    };
                    await idbPutHistory(finalRec);
                    state.historySyncStatus = {
                        syncing: false,
                        complete: completed,
                        count: allMerged.length,
                        page: totalPages,
                        totalPages,
                        syncedAt: finalRec.syncedAt,
                    };
                    const finalSm = computeStreakMetricsFromEvents(allMerged);
                    updateLiveStreak(finalSm.currentStreak, finalSm.longestStreak, finalSm.lastActiveYmd, slug);
                    if (state.lastStatsRawInputs) {
                        state.stats = buildTraktStats({
                            ...state.lastStatsRawInputs,
                            recentHistory: allMerged,
                        });
                        if (isCalendarRoute()) render();
                    }
                })();
            }

            return baseRec;
        })();

        historySyncPromise = run.finally(() => {
            if (historySyncPromise === run) historySyncPromise = null;
        });
        return historySyncPromise;
    }

    async function appendLocalHistoryWatchEvent(ep, markAsWatched) {
        const slug = String(traktConfig.slug || traktConfig.username || "").trim().toLowerCase();
        if (!slug) return;
        const rec = (await idbGetHistory(slug)) || {
            slug,
            version: 1,
            complete: false,
            lastWatchedAt: "",
            syncedAt: Date.now(),
            items: [],
        };
        let items = Array.isArray(rec.items) ? rec.items.slice() : [];
        if (markAsWatched) {
            const nowMs = Date.now();
            const ev = ep.type === "movie"
                ? { id: `local:m:${ep.imdb}:${nowMs}`, t: "m", at: nowMs, s: ep.showName || ep.title || ep.imdb, im: ep.imdb || "", yr: Number(ep.year || 0) }
                : { id: `local:e:${ep.imdb}:${ep.season}:${ep.episode}:${nowMs}`, t: "e", at: nowMs, s: ep.showName || ep.imdb, im: ep.imdb || "", se: Number(ep.season || 0), ep: Number(ep.episode || 0), et: ep.episodeTitle || "" };
            items = mergeCompactHistory(items, [ev]);
        } else {
            items = items.filter((it) => {
                if (ep.type === "movie") return !(it.t === "m" && it.im === ep.imdb);
                return !(it.t === "e" && it.im === ep.imdb && Number(it.se) === Number(ep.season) && Number(it.ep) === Number(ep.episode));
            });
        }
        rec.items = items;
        if (items.length) rec.lastWatchedAt = new Date(items[0].at).toISOString();
        rec.syncedAt = Date.now();
        await idbPutHistory(rec);
        const sm = computeStreakMetricsFromEvents(items);
        updateLiveStreak(sm.currentStreak, sm.longestStreak, sm.lastActiveYmd, slug);
        if (state.lastStatsRawInputs) {
            state.stats = buildTraktStats({ ...state.lastStatsRawInputs, recentHistory: items });
        }
    }

    const cinemetaCache = { ts: 0, key: "", metas: [] };
    const commentsCache = new Map(); // cacheKey -> { ts, comments, epInfo, loading, error }
    let pickerSearchTimer = null;

    function notifySnapshotUpdated() {
        try {
            window.dispatchEvent(new CustomEvent("tvtc:snapshot-updated"));
        } catch {}
    }

    function savePrefs() {
        writeJSON(STORAGE_KEYS.PREFS, prefs);
    }

    function saveCustomLists() {
        writeJSON(STORAGE_KEYS.CUSTOM_LISTS, customLists);
        notifySnapshotUpdated();
    }

    function loadFriendCacheMap() {
        const raw = readJSON(STORAGE_KEYS.FRIEND_CACHE, {});
        return raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {};
    }

    function getFriendCache(pub) {
        const map = loadFriendCacheMap();
        const entry = map[pub];
        if (!entry || !entry.snapshot || typeof entry.snapshot !== "object") return null;
        return entry;
    }

    function saveFriendCache(pub, snapshot, updatedAt) {
        if (!pub || !snapshot) return;
        const map = loadFriendCacheMap();
        map[pub] = { updatedAt: Number(updatedAt) || Date.now(), snapshot };
        const keys = Object.keys(map);
        if (keys.length > 20) {
            keys.sort((a, b) => Number(map[a]?.updatedAt || 0) - Number(map[b]?.updatedAt || 0));
            while (keys.length > 20) {
                delete map[keys.shift()];
            }
        }
        writeJSON(STORAGE_KEYS.FRIEND_CACHE, map);
    }

    function formatAgoShort(ts) {
        const diff = Math.max(0, Date.now() - Number(ts || 0));
        const mins = Math.floor(diff / 60000);
        if (mins < 1) return "just now";
        if (mins < 60) return `${mins}m ago`;
        const hrs = Math.floor(mins / 60);
        if (hrs < 24) return `${hrs}h ago`;
        const days = Math.floor(hrs / 24);
        return `${days}d ago`;
    }

    function saveTrakt(syncCloud = true) {
        traktConfig.updatedAt = Date.now();
        writeJSON(STORAGE_KEYS.TRAKT, traktConfig);
        if (syncCloud && isTraktConnected()) {
            void saveTraktToStremioCloud(false);
        }
    }

    // -------------------- Encrypted Stremio Account Trakt Cloud Vault --------------------
    // Stores AES-256-GCM encrypted Trakt credentials inside an invisible soft-deleted
    // Stremio libraryItem (removed: true, temp: true) so Trakt automatically restores
    // across reinstalls, PC formats, devices, and Stable <-> Beta while staying invisible in Stremio UI.
    let cloudVaultSyncInFlight = null;
    let lastCloudSyncedUserId = "";

    function getStremioAuthContext() {
        const profile = getStremioProfile();
        const authKey = profile?.auth?.key;
        const userId = profile?.auth?.user?._id;
        const dateRegistered = profile?.auth?.user?.dateRegistered || "";
        if (!authKey || !userId) return null;
        return { authKey: String(authKey), userId: String(userId), dateRegistered: String(dateRegistered) };
    }

    function base64UrlDecodeToBytes(str) {
        const pad = str.length % 4 === 0 ? "" : "=".repeat(4 - (str.length % 4));
        const b64 = str.replace(/-/g, "+").replace(/_/g, "/") + pad;
        const bin = atob(b64);
        const bytes = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
        return bytes;
    }

    async function deriveStremioVaultKey(userId, dateRegistered) {
        const enc = new TextEncoder();
        const keyMaterial = await crypto.subtle.importKey(
            "raw",
            enc.encode(`imberio-trakt-vault:${userId}:${dateRegistered}`),
            { name: "PBKDF2" },
            false,
            ["deriveKey"]
        );
        return crypto.subtle.deriveKey(
            {
                name: "PBKDF2",
                salt: enc.encode(`stremio-enhanced-vault-v1:${userId}`),
                iterations: 100000,
                hash: "SHA-256",
            },
            keyMaterial,
            { name: "AES-GCM", length: 256 },
            false,
            ["encrypt", "decrypt"]
        );
    }

    async function encryptTraktVaultPayload(payload, userId, dateRegistered) {
        const key = await deriveStremioVaultKey(userId, dateRegistered);
        const iv = crypto.getRandomValues(new Uint8Array(12));
        const plain = new TextEncoder().encode(JSON.stringify(payload));
        const cipherBuf = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, plain);
        const combined = new Uint8Array(iv.length + cipherBuf.byteLength);
        combined.set(iv, 0);
        combined.set(new Uint8Array(cipherBuf), iv.length);
        return `${STREMIO_TRAKT_VAULT_PREFIX}${base64UrlEncode(combined)}`;
    }

    async function decryptTraktVaultPayload(encoded, userId, dateRegistered) {
        if (typeof encoded !== "string" || !encoded.startsWith(STREMIO_TRAKT_VAULT_PREFIX)) return null;
        try {
            const raw = base64UrlDecodeToBytes(encoded.slice(STREMIO_TRAKT_VAULT_PREFIX.length));
            if (raw.length < 28) return null;
            const iv = raw.slice(0, 12);
            const cipher = raw.slice(12);
            const key = await deriveStremioVaultKey(userId, dateRegistered);
            const plainBuf = await crypto.subtle.decrypt({ name: "AES-GCM", iv }, key, cipher);
            const parsed = JSON.parse(new TextDecoder().decode(plainBuf));
            return parsed && typeof parsed === "object" ? parsed : null;
        } catch {
            return null;
        }
    }

    async function saveTraktToStremioCloud(clear = false) {
        const ctx = getStremioAuthContext();
        if (!ctx) return false;
        state.traktCloudStatus = "syncing";
        state.traktCloudError = "";
        try {
            let watchedField = "";
            if (!clear && isTraktConnected()) {
                watchedField = await encryptTraktVaultPayload(
                    {
                        v: 1,
                        clientId: traktConfig.clientId,
                        redirectUri: traktConfig.redirectUri || DEFAULT_REDIRECT_URI,
                        accessToken: traktConfig.accessToken,
                        refreshToken: traktConfig.refreshToken || "",
                        expiresAt: Number(traktConfig.expiresAt) || 0,
                        username: traktConfig.username || "",
                        slug: traktConfig.slug || "",
                        name: traktConfig.name || "",
                        updatedAt: Number(traktConfig.updatedAt) || Date.now(),
                    },
                    ctx.userId,
                    ctx.dateRegistered
                );
            }
            const nowIso = new Date().toISOString();
            const item = {
                _id: STREMIO_TRAKT_VAULT_ID,
                name: "",
                type: "other",
                poster: "",
                posterShape: "poster",
                removed: true,
                temp: true,
                _ctime: "2026-01-01T00:00:00.000Z",
                _mtime: nowIso,
                state: {
                    lastWatched: nowIso,
                    timeWatched: 0,
                    timeOffset: 0,
                    overallTimeWatched: 0,
                    timesWatched: 0,
                    flaggedWatched: 0,
                    duration: 0,
                    video_id: "",
                    watched: watchedField,
                    noNotif: true,
                },
            };
            const resp = await fetch(`${STREMIO_API}/datastorePut`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    authKey: ctx.authKey,
                    collection: "libraryItem",
                    changes: [item],
                }),
            });
            if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
            const data = await resp.json().catch(() => null);
            if (data?.error) throw new Error(data.error.message || "Stremio datastorePut rejected");
            state.traktCloudStatus = clear ? "idle" : "synced";
            if (state.showTraktModal) render();
            return true;
        } catch (err) {
            state.traktCloudStatus = "error";
            state.traktCloudError = err?.message || "Could not sync to Stremio account";
            console.warn("[TVTimeCalendar] Trakt cloud vault save failed:", err);
            if (state.showTraktModal) render();
            return false;
        }
    }

    async function loadTraktFromStremioCloud() {
        const ctx = getStremioAuthContext();
        if (!ctx) return null;
        try {
            const resp = await fetch(`${STREMIO_API}/datastoreGet`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    authKey: ctx.authKey,
                    collection: "libraryItem",
                    ids: [STREMIO_TRAKT_VAULT_ID],
                }),
            });
            if (!resp.ok) return null;
            const data = await resp.json().catch(() => null);
            const items = Array.isArray(data?.result) ? data.result : [];
            const hit = items.find((it) => it && (it._id === STREMIO_TRAKT_VAULT_ID || it.id === STREMIO_TRAKT_VAULT_ID));
            const encoded = hit?.state?.watched;
            if (!encoded) return null;
            return await decryptTraktVaultPayload(encoded, ctx.userId, ctx.dateRegistered);
        } catch (err) {
            console.warn("[TVTimeCalendar] Trakt cloud vault read failed:", err);
            return null;
        }
    }

    async function syncTraktCloudVault(force = false) {
        const ctx = getStremioAuthContext();
        if (!ctx) return false;
        if (!force && lastCloudSyncedUserId === ctx.userId) return false;
        if (cloudVaultSyncInFlight) return cloudVaultSyncInFlight;

        cloudVaultSyncInFlight = (async () => {
            try {
                const cloud = await loadTraktFromStremioCloud();
                lastCloudSyncedUserId = ctx.userId;

                const cloudValid = Boolean(cloud && cloud.clientId && (cloud.accessToken || cloud.refreshToken));
                const localConnected = isTraktConnected();

                if (!localConnected && cloudValid) {
                    traktConfig = {
                        clientId: String(cloud.clientId),
                        redirectUri: String(cloud.redirectUri || DEFAULT_REDIRECT_URI),
                        accessToken: String(cloud.accessToken || ""),
                        refreshToken: String(cloud.refreshToken || ""),
                        expiresAt: Number(cloud.expiresAt) || 0,
                        username: String(cloud.username || ""),
                        slug: String(cloud.slug || ""),
                        name: String(cloud.name || ""),
                        updatedAt: Number(cloud.updatedAt) || Date.now(),
                    };
                    writeJSON(STORAGE_KEYS.TRAKT, traktConfig);
                    state.traktCloudStatus = "synced";
                    if (traktConfig.refreshToken && (!traktConfig.accessToken || !traktConfig.expiresAt || Date.now() >= traktConfig.expiresAt - 3600 * 1000)) {
                        await refreshTraktTokenIfNeeded(true).catch(() => {});
                    }
                    if (!traktConfig.username) {
                        await fetchTraktProfile().catch(() => {});
                    }
                    showToast(`Restored Trakt (@${traktConfig.username || "connected"}) from Stremio account`, "success");
                    if (state.showTraktModal || isCalendarRoute()) render();
                    return true;
                }

                if (localConnected) {
                    const localUpdated = Number(traktConfig.updatedAt) || 0;
                    const cloudUpdated = Number(cloud?.updatedAt) || 0;
                    if (cloudValid && cloudUpdated > localUpdated + 60_000 && cloud.clientId === traktConfig.clientId) {
                        traktConfig.accessToken = String(cloud.accessToken || traktConfig.accessToken);
                        if (cloud.refreshToken) traktConfig.refreshToken = String(cloud.refreshToken);
                        if (cloud.expiresAt) traktConfig.expiresAt = Number(cloud.expiresAt);
                        if (cloud.username) traktConfig.username = String(cloud.username);
                        if (cloud.slug) traktConfig.slug = String(cloud.slug);
                        if (cloud.name) traktConfig.name = String(cloud.name);
                        traktConfig.updatedAt = cloudUpdated;
                        writeJSON(STORAGE_KEYS.TRAKT, traktConfig);
                        state.traktCloudStatus = "synced";
                    } else if (!cloudValid || localUpdated > cloudUpdated + 60_000) {
                        // Silently back up existing local Trakt login into the user's Stremio account
                        await saveTraktToStremioCloud(false);
                    } else {
                        state.traktCloudStatus = "synced";
                    }
                }
                return false;
            } finally {
                cloudVaultSyncInFlight = null;
            }
        })();

        return cloudVaultSyncInFlight;
    }

    function saveHiddenShows() {
        writeJSON(STORAGE_KEYS.HIDDEN_SHOWS, Array.from(hiddenShows));
    }

    function saveLocalWatched() {
        writeJSON(STORAGE_KEYS.LOCAL_WATCHED, Array.from(localWatched));
    }

    // StremioSync transports this read-only view through encrypted friend messages.
    // No Trakt credentials or Stremio auth data are included in the snapshot.
    async function getFriendSnapshot() {
        if (state.loading) {
            for (let i = 0; i < 240 && state.loading; i++) {
                await new Promise((resolve) => setTimeout(resolve, 250));
            }
        }
        if (state.loading) throw new Error("Calendar is still loading. Try again in a moment.");
        if (!state.loading && (!state.lastFetchedAt || Date.now() - state.lastFetchedAt > 3 * 60 * 1000)) {
            await loadCalendarData(false);
        }
        const episodes = state.episodes.map((ep) => ({
            key: ep.key, imdb: ep.imdb, type: ep.type, showName: ep.showName,
            episodeTitle: ep.episodeTitle, season: ep.season, episode: ep.episode,
            airDate: ep.airDate, watched: !!ep.watched, runtime: ep.runtime,
            network: ep.network, background: ep.background, poster: ep.poster,
            deepLink: ep.deepLink, showLink: ep.showLink,
        }));
        const shows = state.shows
            .filter((show) => show && show.imdb && !hiddenShows.has(show.imdb))
            .map((show) => ({
                imdb: show.imdb, name: show.name, poster: show.poster,
                network: show.network, status: show.status, watchedEpisodes: show.watchedEpisodes,
                airedEpisodes: show.airedEpisodes, firstWatchedAt: show.firstWatchedAt,
                lastWatchedAt: show.lastWatchedAt, lastAirDate: show.lastAirDate,
                dropped: Boolean(show.dropped || droppedShows.has(show.imdb)),
                nextEpisode: show.nextEpisode ? {
                    season: show.nextEpisode.season, episode: show.nextEpisode.episode,
                    airDate: show.nextEpisode.airDate, episodeTitle: show.nextEpisode.episodeTitle,
                } : null,
            }));
        const movies = (Array.isArray(state.movies) ? state.movies : [])
            .filter((m) => m && m.imdb && !hiddenShows.has(m.imdb))
            .map((m) => ({
                imdb: m.imdb,
                type: "movie",
                name: m.name || m.imdb,
                year: m.year ? String(m.year) : "",
                poster: m.poster || `https://images.metahub.space/poster/small/${m.imdb}/img`,
                watched: Boolean(m.watched),
                inWatchlist: Boolean(m.inWatchlist),
                plays: Number(m.plays || 0),
                lastWatchedAt: m.lastWatchedAt || "",
                firstWatchedAt: m.firstWatchedAt || "",
            }));
        const shareStats = state.stats
            ? {
                  ...state.stats,
                  recentFeed: Array.isArray(state.stats.recentFeed)
                      ? state.stats.recentFeed.filter((f) => !isRecentFeedItemHidden(f)).slice(0, 15)
                      : [],
              }
            : null;
        return {
            version: 1,
            fetchedAt: Date.now(),
            traktUsername: traktConfig.username || "",
            episodes,
            shows,
            movies,
            stats: shareStats,
            customLists: normalizeCustomLists(customLists),
            statsOrder: normalizeStatsOrder(prefs.statsOrder),
        };
    }

    function cleanFriendValue(value, depth = 0) {
        if (depth > 8) return null;
        if (typeof value === "string") return value.slice(0, 1000).replace(/[<>&"'`]/g, "");
        if (typeof value === "number") return Number.isFinite(value) ? value : 0;
        if (typeof value === "boolean" || value === null) return value;
        if (Array.isArray(value)) return value.slice(0, 1500).map((item) => cleanFriendValue(item, depth + 1));
        if (value && typeof value === "object") {
            const out = {};
            for (const [key, item] of Object.entries(value).slice(0, 70)) {
                if (/^[A-Za-z][A-Za-z0-9]*$/.test(key)) out[key] = cleanFriendValue(item, depth + 1);
            }
            return out;
        }
        return null;
    }

    function reviveFriendDate(value) {
        const date = new Date(value);
        return Number.isFinite(date.getTime()) ? date : null;
    }

    function reviveFriendSnapshot(snapshot) {
        if (!snapshot || snapshot.version !== 1 || !Array.isArray(snapshot.episodes) || !Array.isArray(snapshot.shows)) {
            throw new Error("Unsupported calendar data");
        }
        const data = cleanFriendValue(snapshot);
        data.episodes = data.episodes.filter((ep) => {
            ep.airDate = reviveFriendDate(ep.airDate);
            return ep.airDate && ep.type === "series" && typeof ep.key === "string";
        });
        data.shows = data.shows.filter((show) => {
            if (show.nextEpisode) show.nextEpisode.airDate = reviveFriendDate(show.nextEpisode.airDate);
            if (typeof show.imdb === "string" && !show.poster) {
                show.poster = `https://images.metahub.space/poster/small/${show.imdb}/img`;
            }
            return typeof show.name === "string" && typeof show.imdb === "string";
        });
        if (Array.isArray(data.movies)) {
            data.movies = data.movies
                .filter((m) => m && typeof m.imdb === "string" && typeof m.name === "string")
                .map((m) => ({
                    ...m,
                    type: "movie",
                    poster: m.poster || `https://images.metahub.space/poster/small/${m.imdb}/img`,
                    watched: Boolean(m.watched),
                    inWatchlist: Boolean(m.inWatchlist),
                    plays: Number(m.plays || 0),
                }));
        } else if (Array.isArray(data.stats?.topMovies)) {
            data.movies = data.stats.topMovies
                .filter((m) => m && typeof m.imdb === "string" && typeof m.name === "string")
                .map((m) => ({
                    imdb: m.imdb,
                    type: "movie",
                    name: m.name,
                    year: m.year ? String(m.year) : "",
                    poster: m.poster || `https://images.metahub.space/poster/small/${m.imdb}/img`,
                    watched: true,
                    inWatchlist: false,
                    plays: Number(m.plays || 1),
                    lastWatchedAt: "",
                    firstWatchedAt: "",
                }));
        } else {
            data.movies = [];
        }
        const statArrays = [
            "topGenres", "topNetworks", "weekdayBars", "monthBuckets",
            "decadeBars", "ratingBars", "recentFeed", "milestones", "topShows",
        ];
        if (data.stats && (!statArrays.every((key) => Array.isArray(data.stats[key])) ||
            !data.stats.funFacts || typeof data.stats.funFacts !== "object")) data.stats = null;
        if (data.stats) {
            for (const key of [
                "totalMinutes", "totalHours", "years", "months", "days", "hours",
                "epMinutes", "movieMinutes", "epPct", "moviePct", "episodesWatched",
                "episodePlays", "rewatches", "showsWatched", "completedShows", "droppedShowsCount",
                "showsWatchlist", "moviesWatched", "moviePlays", "moviesWatchlist",
                "listsCount", "followersCount", "followingCount", "friendsCount",
                "commentsTotal", "ratingsTotal", "avgRating", "last30Count",
                "thisYearCount", "currentStreak", "historySampleSize",
            ]) data.stats[key] = Number(data.stats[key]) || 0;
        }
        if (data.stats?.recentFeed) {
            data.stats.recentFeed.forEach((item) => { item.watchedAt = reviveFriendDate(item.watchedAt) || new Date(); });
        }
        data.customLists = normalizeCustomLists(data.customLists);
        data.statsOrder = normalizeStatsOrder(data.statsOrder);
        return data;
    }

    window.TVTimeCalendarFriendBridge = {
        getSnapshot: getFriendSnapshot,
        openFriend(pub, name) {
            const old = state.friendView;
            state.openCurtains.clear();
            let cachedData = null;
            let cachedAt = 0;
            const cached = getFriendCache(pub);
            if (cached) {
                try {
                    cachedData = reviveFriendSnapshot(cached.snapshot);
                    cachedAt = Number(cached.updatedAt) || cachedData.fetchedAt || 0;
                } catch {
                    cachedData = null;
                }
            }
            state.friendView = {
                pub,
                name: String(name || "Friend").slice(0, 48),
                tab: old?.pub === pub ? old.tab : "stats",
                showsTypeFilter: old?.pub === pub ? (old.showsTypeFilter || "series") : "series",
                searchQuery: "",
                loading: !cachedData,
                refreshing: Boolean(cachedData),
                error: "",
                notice: "",
                isOffline: Boolean(cachedData),
                updatedAt: cachedAt,
                data: cachedData,
            };
            location.hash = "#/calendar";
            render();
            if (!state.shows.length && !state.loading) {
                void loadCalendarData(false);
            }
        },
        cacheSnapshot(pub, snapshot, meta = {}) {
            try {
                const updatedAt = Number(meta.updatedAt) || Number(snapshot?.fetchedAt) || Date.now();
                const old = getFriendCache(pub);
                if (old && Number(old.updatedAt) >= updatedAt) return;
                const data = reviveFriendSnapshot(snapshot);
                saveFriendCache(pub, snapshot, updatedAt);
                if (data.traktUsername) rememberFriendTrakt(pub, data.traktUsername);
                const view = state.friendView;
                if (view && view.pub === pub && (!view.data || Number(view.updatedAt || 0) < updatedAt)) {
                    view.data = data;
                    view.updatedAt = updatedAt;
                    view.isOffline = true;
                    view.loading = false;
                    view.refreshing = false;
                    view.error = "";
                    view.notice = "";
                    render();
                }
            } catch {}
        },
        receiveSnapshot(pub, snapshot, meta = {}) {
            const view = state.friendView;
            if (!view || view.pub !== pub) return;
            try {
                const data = reviveFriendSnapshot(snapshot);
                const updatedAt = Number(meta.updatedAt) || Number(snapshot.fetchedAt) || Date.now();
                saveFriendCache(pub, snapshot, updatedAt);
                if (data.traktUsername) rememberFriendTrakt(pub, data.traktUsername);
                view.data = data;
                view.error = "";
                view.notice = "";
                view.updatedAt = updatedAt;
                view.isOffline = Boolean(meta.offline);
            } catch (err) {
                if (!view.data) view.error = err?.message || "Could not read friend's calendar";
                else view.notice = err?.message || "Could not refresh friend's calendar";
            }
            view.loading = false;
            view.refreshing = false;
            render();
        },
        showError(pub, message) {
            const view = state.friendView;
            if (!view || view.pub !== pub) return;
            const msg = String(message || "Friend's calendar is unavailable").slice(0, 180);
            const savedTrakt = getFriendTraktMap()[pub];
            if (!view.data && savedTrakt && traktConfig.clientId && !view.publicTraktTried) {
                startPublicTraktLoad(pub, savedTrakt);
                return;
            }
            if (view.data) {
                view.notice = msg;
                view.isOffline = true;
                view.error = "";
            } else {
                view.error = msg;
            }
            view.loading = false;
            view.refreshing = false;
            render();
        },
    };

    function isTraktConnected() {
        if ((!traktConfig || !traktConfig.accessToken) && STORAGE_KEYS.TRAKT) {
            const stored = readJSON(STORAGE_KEYS.TRAKT, null);
            if (stored && stored.accessToken) {
                traktConfig = Object.assign(traktConfig || {}, stored);
                if (!traktConfig.clientId && DEFAULT_TRAKT_CLIENT_ID) {
                    traktConfig.clientId = DEFAULT_TRAKT_CLIENT_ID;
                }
            }
        }
        return Boolean(traktConfig && traktConfig.clientId && traktConfig.accessToken);
    }

    function openExternalUrl(url) {
        try {
            window.open(url, "_blank", "noopener,noreferrer");
        } catch {}
    }

    function copyText(text) {
        if (navigator.clipboard && navigator.clipboard.writeText) {
            return navigator.clipboard.writeText(text).catch(() => fallbackCopy(text));
        }
        return Promise.resolve(fallbackCopy(text));
    }

    function fallbackCopy(text) {
        const ta = document.createElement("textarea");
        ta.value = text;
        ta.style.position = "fixed";
        ta.style.opacity = "0";
        document.body.appendChild(ta);
        ta.select();
        try { document.execCommand("copy"); } catch {}
        ta.remove();
    }

    function showToast(message, type = "info") {
        state.toast = { message, type };
        if (state.toastTimer) clearTimeout(state.toastTimer);
        state.toastTimer = setTimeout(() => {
            state.toast = null;
            renderToastOnly();
        }, 3000);
        renderToastOnly();
    }

    // -------------------- Date & Format Helpers --------------------
    function toLocalYMD(date) {
        const y = date.getFullYear();
        const m = String(date.getMonth() + 1).padStart(2, "0");
        const d = String(date.getDate()).padStart(2, "0");
        return `${y}-${m}-${d}`;
    }

    function toUTCYMD(date) {
        const y = date.getUTCFullYear();
        const m = String(date.getUTCMonth() + 1).padStart(2, "0");
        const d = String(date.getUTCDate()).padStart(2, "0");
        return `${y}-${m}-${d}`;
    }

    function startOfLocalDay(date) {
        return new Date(date.getFullYear(), date.getMonth(), date.getDate());
    }

    function diffLocalDays(dateA, dateB) {
        return Math.round((startOfLocalDay(dateA).getTime() - startOfLocalDay(dateB).getTime()) / 86400000);
    }

    function parseYMD(ymd) {
        const [y, m, d] = ymd.split("-").map(Number);
        return new Date(y, m - 1, d);
    }

    function formatDayParts(ymd) {
        const dt = parseYMD(ymd);
        const now = new Date();
        const diff = diffLocalDays(dt, now);
        const monthShort = new Intl.DateTimeFormat("en-US", { month: "short" }).format(dt).toUpperCase();
        const weekdayFull = new Intl.DateTimeFormat("en-US", { weekday: "long" }).format(dt);
        const monthLong = new Intl.DateTimeFormat("en-US", { month: "long" }).format(dt);
        const dayNum = dt.getDate();
        const yearStr = dt.getFullYear() !== now.getFullYear() ? `, ${dt.getFullYear()}` : "";

        let relative = "";
        let kind = "future";
        if (diff === 0) {
            relative = "Today";
            kind = "today";
        } else if (diff === 1) {
            relative = "Tomorrow";
            kind = "tomorrow";
        } else if (diff === -1) {
            relative = "Yesterday";
            kind = "past";
        } else if (diff > 1) {
            relative = diff >= 30 ? `In ${Math.round(diff / 30)} mo` : `In ${diff} days`;
            kind = "future";
        } else {
            relative = `${Math.abs(diff)} days ago`;
            kind = "past";
        }

        return {
            monthShort,
            dayNum,
            fullLabel: `${weekdayFull}, ${monthLong} ${dayNum}${yearStr}`,
            relative,
            kind,
        };
    }

    function formatLocalTime(date) {
        try {
            return new Intl.DateTimeFormat("en-US", {
                hour: "numeric",
                minute: "2-digit",
            }).format(date);
        } catch {
            return date.toTimeString().slice(0, 5);
        }
    }

    function formatCountdown(airDate) {
        const now = new Date();
        const diffMs = airDate.getTime() - now.getTime();
        if (diffMs <= 0) {
            const daysPast = diffLocalDays(now, airDate);
            if (daysPast === 0) return "Aired today";
            if (daysPast === 1) return "Yesterday";
            return `${daysPast}d ago`;
        }
        const totalMins = Math.floor(diffMs / 60000);
        if (totalMins < 60) return `In ${Math.max(1, totalMins)}m`;
        if (totalMins < 24 * 60) {
            const h = Math.floor(totalMins / 60);
            const m = totalMins % 60;
            return m > 0 ? `In ${h}h ${m}m` : `In ${h}h`;
        }
        const daysAhead = diffLocalDays(airDate, now);
        if (daysAhead <= 0) return "Today";
        if (daysAhead === 1) return "Tomorrow";
        if (daysAhead >= 60) return `In ${Math.round(daysAhead / 30)} mo`;
        return `In ${daysAhead} days`;
    }

    function formatNum(n) {
        return Number(n || 0).toLocaleString("en-US");
    }

    function pad2(n) {
        return String(n ?? 0).padStart(2, "0");
    }

    function escapeHtml(str) {
        return String(str ?? "")
            .replace(/&/g, "&amp;")
            .replace(/</g, "&lt;")
            .replace(/>/g, "&gt;")
            .replace(/"/g, "&quot;")
            .replace(/'/g, "&#39;");
    }

    function titleCase(str) {
        return String(str || "")
            .replace(/-/g, " ")
            .replace(/\b\w/g, (c) => c.toUpperCase());
    }

    // -------------------- Trakt API Client (PKCE) --------------------
    function traktHeaders(withAuth = false) {
        const h = {
            "Content-Type": "application/json",
            "trakt-api-version": "2",
            "trakt-api-key": traktConfig.clientId,
        };
        if (withAuth && traktConfig.accessToken) {
            h["Authorization"] = `Bearer ${traktConfig.accessToken}`;
        }
        return h;
    }

    let refreshTokenInFlightPromise = null;

    async function refreshTraktTokenIfNeeded(force = false) {
        if (!traktConfig.clientId || !traktConfig.refreshToken) return false;
        const bufferMs = 3600 * 1000;
        if (!force && traktConfig.accessToken && traktConfig.expiresAt && Date.now() < traktConfig.expiresAt - bufferMs) {
            return true;
        }
        if (refreshTokenInFlightPromise) {
            return refreshTokenInFlightPromise;
        }
        const refreshTokenSnap = traktConfig.refreshToken;
        const clientIdSnap = traktConfig.clientId;
        const redirectUriSnap = traktConfig.redirectUri || DEFAULT_REDIRECT_URI;
        const run = (async () => {
            try {
                const resp = await fetch(`${TRAKT_AUTH}/oauth/token`, {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({
                        refresh_token: refreshTokenSnap,
                        client_id: clientIdSnap,
                        redirect_uri: redirectUriSnap,
                        grant_type: "refresh_token",
                    }),
                });
                if (!resp.ok) return false;
                const data = await resp.json();
                if (!data.access_token) return false;
                if (!alive || traktConfig.refreshToken !== refreshTokenSnap) return false;
                traktConfig.accessToken = data.access_token;
                if (data.refresh_token) traktConfig.refreshToken = data.refresh_token;
                const createdSec = Number(data.created_at) || Math.floor(Date.now() / 1000);
                const expiresSec = Number(data.expires_in) || 7776000;
                traktConfig.expiresAt = (createdSec + expiresSec) * 1000;
                saveTrakt();
                return true;
            } catch (err) {
                console.warn("[TVTimeCalendar] Trakt token refresh failed:", err);
                return false;
            }
        })();
        refreshTokenInFlightPromise = run;
        try {
            return await run;
        } finally {
            if (refreshTokenInFlightPromise === run) {
                refreshTokenInFlightPromise = null;
            }
        }
    }

    // -------------------- Offline Trakt Write Queue --------------------
    const MAX_OFFLINE_QUEUE = 100;
    const MAX_QUEUE_AGE_MS = 14 * 24 * 60 * 60 * 1000;
    let offlineTraktQueue = (() => {
        const raw = readJSON(STORAGE_KEYS.OFFLINE_QUEUE, []);
        if (!Array.isArray(raw)) return [];
        const cutoff = Date.now() - MAX_QUEUE_AGE_MS;
        return raw.filter((item) => item && typeof item.path === "string" && typeof item.method === "string" && Number(item.queuedAt || 0) > cutoff).slice(-MAX_OFFLINE_QUEUE);
    })();
    let offlineQueueFlushing = false;

    function saveOfflineTraktQueue() {
        writeJSON(STORAGE_KEYS.OFFLINE_QUEUE, offlineTraktQueue.slice(-MAX_OFFLINE_QUEUE));
    }

    function isQueueableTraktWrite(path, method) {
        const m = String(method || "GET").toUpperCase();
        if (m !== "POST" && m !== "PUT" && m !== "DELETE") return false;
        return /^\/(sync|users\/hidden|scrobble)\b/i.test(path) || /^\/comments\/\d+\/like$/i.test(path);
    }

    function enqueueOfflineTraktWrite(path, options = {}) {
        const method = String(options.method || "POST").toUpperCase();
        const body = typeof options.body === "string" ? options.body : null;
        const sig = `${method}|${path}|${body || ""}`;
        const existingIdx = offlineTraktQueue.findIndex((it) => `${it.method}|${it.path}|${it.body || ""}` === sig);
        if (existingIdx !== -1) {
            offlineTraktQueue[existingIdx].queuedAt = Date.now();
        } else {
            offlineTraktQueue.push({
                id: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
                path,
                method,
                body,
                queuedAt: Date.now(),
                attempts: 0,
            });
            if (offlineTraktQueue.length > MAX_OFFLINE_QUEUE) {
                offlineTraktQueue = offlineTraktQueue.slice(-MAX_OFFLINE_QUEUE);
            }
        }
        saveOfflineTraktQueue();
        if (isCalendarRoute() && shadowRoot) render();
        return offlineTraktQueue.length;
    }

    async function flushOfflineTraktQueue(manual = false) {
        if (offlineQueueFlushing || !offlineTraktQueue.length || !isTraktConnected()) return 0;
        if (typeof navigator !== "undefined" && navigator.onLine === false) {
            if (manual) showToast("Still offline — Trakt updates will sync automatically when reconnected", "info");
            return 0;
        }
        offlineQueueFlushing = true;
        let flushed = 0;
        const cutoff = Date.now() - MAX_QUEUE_AGE_MS;
        try {
            const remaining = [];
            let stopBatch = false;
            for (const item of offlineTraktQueue) {
                if (Number(item.queuedAt || 0) < cutoff || Number(item.attempts || 0) >= 12) continue;
                if (stopBatch) {
                    remaining.push(item);
                    continue;
                }
                try {
                    await traktFetchRaw(
                        item.path,
                        { method: item.method, body: item.body ?? undefined },
                        false,
                        true
                    );
                    flushed++;
                } catch (err) {
                    const msg = String(err?.message || "");
                    if (/HTTP 4(00|04|09|22)\b/.test(msg)) {
                        // Drop permanently invalid requests so they never block newer scrobbles
                        continue;
                    }
                    item.attempts = Number(item.attempts || 0) + 1;
                    remaining.push(item);
                    stopBatch = true;
                }
            }
            offlineTraktQueue = remaining;
            saveOfflineTraktQueue();
            if (flushed > 0) {
                showToast(`Synced ${flushed} queued Trakt ${flushed === 1 ? "update" : "updates"}`, "success");
                void refreshBackgroundStreakFromTrakt();
                if (isCalendarRoute() && shadowRoot) render();
            } else if (manual && offlineTraktQueue.length > 0) {
                showToast("Could not reach Trakt right now — will retry automatically", "error");
            }
        } finally {
            offlineQueueFlushing = false;
        }
        return flushed;
    }

    async function traktFetchRaw(path, options = {}, retried = false, skipQueue = false) {
        if (!isTraktConnected()) throw new Error("Trakt not connected");
        const canQueue = !skipQueue && !options._skipOfflineQueue && isQueueableTraktWrite(path, options.method);
        if (canQueue && typeof navigator !== "undefined" && navigator.onLine === false) {
            const pendingCount = enqueueOfflineTraktWrite(path, options);
            showToast(`Offline — queued Trakt update (${pendingCount} pending)`, "info");
            return new Response(JSON.stringify({ queued: true }), {
                status: 202,
                headers: { "Content-Type": "application/json" },
            });
        }
        await refreshTraktTokenIfNeeded(false);
        const usedAccessToken = traktConfig.accessToken;
        let resp;
        try {
            resp = await fetch(`${TRAKT_API}${path}`, {
                ...options,
                headers: {
                    ...traktHeaders(true),
                    ...(options.headers || {}),
                },
            });
        } catch (netErr) {
            if (canQueue) {
                const pendingCount = enqueueOfflineTraktWrite(path, options);
                showToast(`Network issue — queued Trakt update (${pendingCount} pending)`, "info");
                return new Response(JSON.stringify({ queued: true }), {
                    status: 202,
                    headers: { "Content-Type": "application/json" },
                });
            }
            throw netErr;
        }
        if (resp.status === 401 && !retried && traktConfig.refreshToken) {
            // If another concurrent request already rotated the access token, retry immediately with it
            const ok =
                traktConfig.accessToken && traktConfig.accessToken !== usedAccessToken
                    ? true
                    : await refreshTraktTokenIfNeeded(true);
            if (ok) return traktFetchRaw(path, options, true, skipQueue);
        }
        if (resp.status === 429) {
            const retryAfterSec = Math.max(1, Number(resp.headers.get("Retry-After") || 5));
            if (!retried && retryAfterSec <= 4) {
                await new Promise((r) => setTimeout(r, retryAfterSec * 1000 + 250));
                return traktFetchRaw(path, options, true, skipQueue);
            }
            if (canQueue) {
                const pendingCount = enqueueOfflineTraktWrite(path, options);
                showToast(`Trakt rate-limited — queued update (${pendingCount} pending)`, "info");
                return new Response(JSON.stringify({ queued: true }), {
                    status: 202,
                    headers: { "Content-Type": "application/json" },
                });
            }
            throw new Error(`Trakt rate limit (HTTP 429) — wait ${retryAfterSec}s and click Refresh`);
        }
        if (resp.status >= 500 && canQueue) {
            const pendingCount = enqueueOfflineTraktWrite(path, options);
            showToast(`Trakt temporarily unavailable — queued update (${pendingCount} pending)`, "info");
            return new Response(JSON.stringify({ queued: true }), {
                status: 202,
                headers: { "Content-Type": "application/json" },
            });
        }
        if (!resp.ok) {
            let detail = "";
            try {
                const rawErr = (await resp.text()).trim();
                if (rawErr) {
                    try {
                        const j = JSON.parse(rawErr);
                        detail = j?.errors?.comment?.[0] || j?.error_description || j?.error || rawErr.slice(0, 120);
                    } catch {
                        detail = rawErr.slice(0, 120);
                    }
                }
            } catch {}
            throw new Error(detail ? `Trakt HTTP ${resp.status}: ${detail}` : `Trakt HTTP ${resp.status}`);
        }
        return resp;
    }

    async function traktFetch(path, options = {}) {
        const resp = await traktFetchRaw(path, options);
        if (resp.status === 204) return null;
        const txt = await resp.text();
        if (!txt || !txt.trim()) return null;
        try {
            return JSON.parse(txt);
        } catch {
            return null;
        }
    }

    // Fetches ALL pages of any paginated Trakt endpoint using X-Pagination-Page-Count (limit up to 250)
    async function traktFetchAllPages(basePath, limit = 250, maxPages = 20) {
        const sep = basePath.includes("?") ? "&" : "?";
        const firstResp = await traktFetchRaw(`${basePath}${sep}page=1&limit=${limit}`);
        if (firstResp.status === 204) return [];
        const firstData = await firstResp.json();
        if (!Array.isArray(firstData)) return [];

        const totalPages = Math.min(
            maxPages,
            Math.max(1, parseInt(firstResp.headers.get("X-Pagination-Page-Count") || "1", 10) || 1)
        );
        if (totalPages <= 1) return firstData;

        const all = firstData.slice();
        // Fetch remaining pages in polite batches of 4
        for (let start = 2; start <= totalPages; start += 4) {
            const batchNums = [];
            for (let p = start; p < start + 4 && p <= totalPages; p++) batchNums.push(p);
            const chunks = await Promise.all(
                batchNums.map((p) =>
                    traktFetch(`${basePath}${sep}page=${p}&limit=${limit}`).catch(() => [])
                )
            );
            for (const c of chunks) {
                if (Array.isArray(c)) all.push(...c);
            }
        }
        return all;
    }

    // -------------------- Public Trakt profile fallback (friends who are offline / on old plugins) --------------------
    function cleanTraktSlug(raw) {
        return String(raw || "").trim().replace(/^@+/, "").toLowerCase().replace(/[^a-z0-9._-]/g, "").slice(0, 40);
    }

    function getFriendTraktMap() {
        const raw = readJSON(STORAGE_KEYS.FRIEND_TRAKT_MAP, {});
        return raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {};
    }

    function rememberFriendTrakt(pub, slug) {
        const clean = cleanTraktSlug(slug);
        if (!pub || !clean) return;
        const map = getFriendTraktMap();
        if (map[pub] === clean) return;
        map[pub] = clean;
        writeJSON(STORAGE_KEYS.FRIEND_TRAKT_MAP, map);
    }

    async function traktPublicFetchRaw(path) {
        if (!traktConfig.clientId) throw new Error("Connect Trakt first so a Trakt Client ID is available");
        const resp = await fetch(`${TRAKT_API}${path}`, {
            headers: {
                "Content-Type": "application/json",
                "trakt-api-version": "2",
                "trakt-api-key": traktConfig.clientId,
            },
        });
        if (resp.status === 404) throw new Error("Trakt user not found");
        if (resp.status === 401 || resp.status === 403) throw new Error("This Trakt profile is private");
        if (!resp.ok) throw new Error(`Trakt HTTP ${resp.status}`);
        return resp;
    }

    async function traktPublicFetch(path) {
        const resp = await traktPublicFetchRaw(path);
        if (resp.status === 204) return null;
        return resp.json();
    }

    async function traktPublicFetchAllPages(basePath, limit = 250, maxPages = 3) {
        const sep = basePath.includes("?") ? "&" : "?";
        const first = await traktPublicFetchRaw(`${basePath}${sep}page=1&limit=${limit}`);
        if (first.status === 204) return [];
        const firstData = await first.json();
        if (!Array.isArray(firstData)) return [];
        const totalPages = Math.min(maxPages, Math.max(1, parseInt(first.headers.get("X-Pagination-Page-Count") || "1", 10) || 1));
        const all = firstData.slice();
        for (let p = 2; p <= totalPages; p++) {
            const more = await traktPublicFetch(`${basePath}${sep}page=${p}&limit=${limit}`).catch(() => []);
            if (Array.isArray(more)) all.push(...more);
        }
        return all;
    }

    async function loadPublicTraktFriendSnapshot(pub, rawUsername) {
        const slug = cleanTraktSlug(rawUsername);
        if (!slug) throw new Error("Enter a Trakt username");
        const u = encodeURIComponent(slug);
        const [stats, watchedShows, watchedMovies, watchlistShows, watchlistMovies, history, ratings, lists] = await Promise.all([
            traktPublicFetch(`/users/${u}/stats`),
            traktPublicFetchAllPages(`/users/${u}/watched/shows?extended=full`, 250, 8).catch(() => []),
            traktPublicFetchAllPages(`/users/${u}/watched/movies?extended=full`, 250, 8).catch(() => []),
            traktPublicFetchAllPages(`/users/${u}/watchlist/shows?extended=full`, 250, 4).catch(() => []),
            traktPublicFetchAllPages(`/users/${u}/watchlist/movies?extended=full`, 250, 4).catch(() => []),
            traktPublicFetchAllPages(`/users/${u}/history`, 250, 3).catch(() => []),
            traktPublicFetchAllPages(`/users/${u}/ratings`, 250, 4).catch(() => []),
            traktPublicFetch(`/users/${u}/lists`).catch(() => []),
        ]);
        const statsData = buildTraktStats({
            userStats: stats,
            watchedShows: Array.isArray(watchedShows) ? watchedShows : [],
            watchedMovies: Array.isArray(watchedMovies) ? watchedMovies : [],
            watchlistShows: Array.isArray(watchlistShows) ? watchlistShows : [],
            watchlistMovies: Array.isArray(watchlistMovies) ? watchlistMovies : [],
            recentHistory: Array.isArray(history) ? history : [],
            ratingsList: Array.isArray(ratings) ? ratings : [],
            userLists: Array.isArray(lists) ? lists : [],
        });
        const showsMap = new Map();
        for (const entry of Array.isArray(watchedShows) ? watchedShows : []) {
            const imdb = entry?.show?.ids?.imdb;
            if (!imdb) continue;
            let eps = 0;
            for (const s of entry.seasons || []) if (s.number > 0) eps += (s.episodes || []).length;
            showsMap.set(imdb, {
                imdb,
                name: entry.show.title || imdb,
                poster: `https://images.metahub.space/poster/small/${imdb}/img`,
                network: entry.show.network || "",
                status: entry.show.status || "",
                watchedEpisodes: eps || Number(entry.plays || 0),
                airedEpisodes: Number(entry.show.aired_episodes || 0),
                firstWatchedAt: entry.last_watched_at || "",
                lastWatchedAt: entry.last_watched_at || "",
                lastAirDate: null,
                nextEpisode: null,
            });
        }
        for (const entry of Array.isArray(watchlistShows) ? watchlistShows : []) {
            const imdb = entry?.show?.ids?.imdb;
            if (!imdb || showsMap.has(imdb)) continue;
            showsMap.set(imdb, {
                imdb,
                name: entry.show.title || imdb,
                poster: `https://images.metahub.space/poster/small/${imdb}/img`,
                network: entry.show.network || "",
                status: entry.show.status || "",
                watchedEpisodes: 0,
                airedEpisodes: Number(entry.show.aired_episodes || 0),
                firstWatchedAt: "",
                lastWatchedAt: "",
                lastAirDate: null,
                nextEpisode: null,
            });
        }
        const moviesMap = new Map();
        for (const entry of Array.isArray(watchedMovies) ? watchedMovies : []) {
            const mv = entry?.movie;
            const imdb = mv?.ids?.imdb;
            if (!imdb) continue;
            moviesMap.set(imdb, {
                imdb,
                type: "movie",
                name: mv.title || imdb,
                year: mv.year ? String(mv.year) : "",
                poster: `https://images.metahub.space/poster/small/${imdb}/img`,
                watched: true,
                inWatchlist: false,
                plays: Number(entry.plays || 1),
                lastWatchedAt: entry.last_watched_at || "",
                firstWatchedAt: entry.last_watched_at || "",
            });
        }
        for (const entry of Array.isArray(watchlistMovies) ? watchlistMovies : []) {
            const mv = entry?.movie;
            const imdb = mv?.ids?.imdb;
            if (!imdb) continue;
            const prev = moviesMap.get(imdb);
            if (prev) {
                prev.inWatchlist = true;
            } else {
                moviesMap.set(imdb, {
                    imdb,
                    type: "movie",
                    name: mv.title || imdb,
                    year: mv.year ? String(mv.year) : "",
                    poster: `https://images.metahub.space/poster/small/${imdb}/img`,
                    watched: false,
                    inWatchlist: true,
                    plays: 0,
                    lastWatchedAt: "",
                    firstWatchedAt: "",
                });
            }
        }
        const shows = Array.from(showsMap.values());
        const movies = Array.from(moviesMap.values());
        if (!statsData) throw new Error("This Trakt profile has no public stats");
        rememberFriendTrakt(pub, slug);
        return {
            version: 1,
            fetchedAt: Date.now(),
            traktUsername: slug,
            episodes: [],
            shows,
            movies,
            stats: statsData,
            customLists: [],
            statsOrder: DEFAULT_STATS_ORDER.slice(),
        };
    }

    function startPublicTraktLoad(pub, rawUsername) {
        const view = state.friendView;
        if (!view || view.pub !== pub) return;
        view.publicTraktTried = true;
        view.loading = true;
        view.error = "";
        render();
        loadPublicTraktFriendSnapshot(pub, rawUsername)
            .then((snap) => window.TVTimeCalendarFriendBridge.receiveSnapshot(pub, snap, { offline: true, updatedAt: Date.now() }))
            .catch((err) => {
                const v = state.friendView;
                if (!v || v.pub !== pub) return;
                v.loading = false;
                v.error = err?.message || "Could not load public Trakt profile";
                render();
            });
    }

    async function fetchTraktProfile() {
        const data = await traktFetch("/users/settings");
        if (data?.user) {
            traktConfig.username = data.user.username || data.user.ids?.slug || "";
            traktConfig.slug = data.user.ids?.slug || data.user.username || "";
            traktConfig.name = data.user.name || traktConfig.username;
            saveTrakt();
        }
        return data;
    }

    function showDateMs(value) {
        const ms = value ? new Date(value).getTime() : NaN;
        return Number.isFinite(ms) ? ms : 0;
    }

    function applyShowWatchHistory(showsMap, history) {
        for (const item of history) {
            const imdb = item?.t === "e" ? item.im : item?.show?.ids?.imdb;
            const show = imdb && showsMap.get(imdb);
            const watchedMs = typeof item?.at === "number" ? item.at : showDateMs(item?.watched_at);
            if (!show || !watchedMs) continue;
            const firstMs = showDateMs(show.firstWatchedAt);
            const lastMs = showDateMs(show.lastWatchedAt);
            if (!firstMs || watchedMs < firstMs) show.firstWatchedAt = new Date(watchedMs).toISOString();
            if (!lastMs || watchedMs > lastMs) show.lastWatchedAt = new Date(watchedMs).toISOString();
        }
    }

    async function loadFullShowWatchHistory() {
        if (!isTraktConnected() || state.loading || state.loadingWatchHistory ||
            Date.now() - state.watchHistoryAt < 10 * 60 * 1000) return;
        state.loadingWatchHistory = true;
        render();
        try {
            const slug = String(traktConfig.slug || traktConfig.username || "").trim().toLowerCase();
            const cached = slug ? await idbGetHistory(slug) : null;
            const history = cached?.complete && Array.isArray(cached.items) && cached.items.length
                ? cached.items
                : await traktFetchAllPages("/sync/history/shows", 250, 100);
            applyShowWatchHistory(new Map(state.shows.map((show) => [show.imdb, show])), history);
            state.watchHistoryAt = Date.now();
        } catch (err) {
            console.warn("[TVTimeCalendar] Could not load full show watch history:", err);
        } finally {
            state.loadingWatchHistory = false;
            render();
        }
    }

    async function fetchTraktAllData() {
        if (!isTraktConnected()) {
            return { episodes: [], shows: [], watchedSet: new Set(), statsData: null };
        }

        const now = new Date();
        // Trakt caps each calendar call at 33 days -> slice past 14d + next 180d in parallel 30-day windows
        const slices = [];
        const pastStart = new Date(now.getTime() - TRAKT_RECENT_DAYS * 86400000);
        slices.push({ start: toUTCYMD(pastStart), days: TRAKT_RECENT_DAYS });

        let offset = 0;
        while (offset < TRAKT_UPCOMING_DAYS) {
            const chunk = Math.min(30, TRAKT_UPCOMING_DAYS - offset);
            const d = new Date(now.getTime() + offset * 86400000);
            slices.push({ start: toUTCYMD(d), days: chunk });
            offset += chunk;
        }

        const showCalPromises = slices.map((s) =>
            traktFetch(`/calendars/my/shows/${s.start}/${s.days}?extended=full`).catch(() => [])
        );

        // Ensure we have the canonical lowercase Trakt slug from /users/settings
        if (!traktConfig.slug) {
            await fetchTraktProfile().catch(() => {});
        }
        const userSlug = String(traktConfig.slug || traktConfig.username || "").trim().toLowerCase();

        let primaryTraktErr = null;
        const [
            showCalChunks,
            watchedShowsRaw,
            watchedShowsProgressRaw,
            watchedMoviesRaw,
            watchlistShowsRaw,
            watchlistMoviesRaw,
            userStatsRaw,
            recentHistoryRaw,
            ratingsRaw,
            userListsRaw,
            droppedRaw,
            hiddenProgressRaw,
            likedCommentsRaw,
        ] = await Promise.all([
            Promise.all(showCalPromises),
            traktFetchAllPages("/sync/watched/shows?extended=full", 250, 20).catch((err) => {
                primaryTraktErr = err;
                return null;
            }),
            traktFetchAllPages("/sync/watched/shows?extended=progress", 250, 20).catch(() => []),
            traktFetchAllPages("/sync/watched/movies?extended=full", 250, 20).catch(() => []),
            traktFetchAllPages("/sync/watchlist/shows?extended=full", 250, 10).catch(() => []),
            traktFetchAllPages("/sync/watchlist/movies?extended=full", 250, 10).catch(() => []),
            (userSlug
                ? traktFetch(`/users/${encodeURIComponent(userSlug)}/stats`).catch(() => null)
                : Promise.resolve(null)
            ).then((r) => r || traktFetch("/users/me/stats").catch(() => null)),
            syncTraktHistoryIncremental(userSlug, { allowBackfill: true })
                .then((rec) => (Array.isArray(rec?.items) ? rec.items : []))
                .catch(() => traktFetchAllPages("/sync/history", 250, 4).catch(() => [])),
            traktFetchAllPages("/sync/ratings", 250, 10).catch(() => []),
            userSlug
                ? traktFetch(`/users/${encodeURIComponent(userSlug)}/lists`).catch(() => [])
                : Promise.resolve([]),
            traktFetchAllPages("/users/hidden/dropped?type=show", 100, 5).catch(() => []),
            traktFetchAllPages("/users/hidden/progress_watched?type=show", 100, 5).catch(() => []),
            traktFetch("/users/likes/comments?limit=250").catch(() => []),
        ]);
        if (primaryTraktErr && !Array.isArray(watchedShowsRaw)) {
            throw primaryTraktErr;
        }
        if (Array.isArray(likedCommentsRaw) && likedCommentsRaw.length) {
            for (const row of likedCommentsRaw) {
                const cid = Number(row?.comment?.id || row?.id);
                if (cid) likedComments.add(cid);
            }
            saveLikedComments();
        }
        const traktDroppedSet = new Set();
        const droppedShowObjects = [];
        for (const item of [...(Array.isArray(droppedRaw) ? droppedRaw : []), ...(Array.isArray(hiddenProgressRaw) ? hiddenProgressRaw : [])]) {
            const imdb = item?.show?.ids?.imdb;
            if (imdb) {
                traktDroppedSet.add(imdb);
                droppedShowObjects.push(item.show);
            }
        }
        const watchlistRaw = watchlistShowsRaw;

        const watchedSet = new Set();
        const showsMap = new Map();
        const seasonsByImdb = new Map();

        function isTraktEpWatched(ep) {
            if (!ep) return false;
            if (typeof ep.completed === "boolean") return ep.completed;
            return Number(ep.plays || 0) > 0;
        }

        // Populate episode-level watchedSet strictly for completed/watched episodes only
        if (Array.isArray(watchedShowsProgressRaw)) {
            for (const entry of watchedShowsProgressRaw) {
                const imdb = entry?.show?.ids?.imdb;
                if (!imdb || !Array.isArray(entry.seasons)) continue;
                seasonsByImdb.set(imdb, entry.seasons);
                for (const s of entry.seasons) {
                    if (Number(s.number) === 0 || !Array.isArray(s.episodes)) continue;
                    for (const ep of s.episodes) {
                        if (!isTraktEpWatched(ep)) continue;
                        watchedSet.add(`${imdb}:${s.number}:${ep.number}`);
                    }
                }
            }
        }

        if (Array.isArray(watchedShowsRaw)) {
            for (const entry of watchedShowsRaw) {
                const imdb = entry?.show?.ids?.imdb;
                if (!imdb) continue;
                const seasons = Array.isArray(entry.seasons) && entry.seasons.length
                    ? entry.seasons
                    : (seasonsByImdb.get(imdb) || []);
                if (seasons.length && !entry.seasons) entry.seasons = seasons;

                let watchedEpCount = 0;
                let firstWatchedMs = showDateMs(entry.first_watched_at);
                for (const s of seasons) {
                    if (Number(s.number) === 0 || !Array.isArray(s.episodes)) continue;
                    for (const ep of s.episodes) {
                        if (!isTraktEpWatched(ep)) continue;
                        watchedSet.add(`${imdb}:${s.number}:${ep.number}`);
                        watchedEpCount++;
                        const epFirst = showDateMs(ep.first_watched_at || ep.last_watched_at);
                        if (epFirst && (!firstWatchedMs || epFirst < firstWatchedMs)) firstWatchedMs = epFirst;
                    }
                }
                const plays = watchedEpCount;

                showsMap.set(imdb, {
                    imdb,
                    name: entry.show.title || imdb,
                    poster: `https://images.metahub.space/poster/small/${imdb}/img`,
                    background: `https://images.metahub.space/background/medium/${imdb}/img`,
                    status: entry.show.status || "",
                    network: entry.show.network || "",
                    runtime: Number(entry.show.runtime || 42),
                    airedEpisodes: Number(entry.show.aired_episodes || 0),
                    watchedEpisodes: watchedEpCount,
                    plays,
                    genres: Array.isArray(entry.show.genres) ? entry.show.genres : [],
                    firstWatchedAt: firstWatchedMs ? new Date(firstWatchedMs).toISOString() : entry.last_watched_at || "",
                    lastWatchedAt: entry.last_watched_at || "",
                });
            }
        }

        // History may contain an earlier play than the watched summary, including rewatches.
        if (Array.isArray(recentHistoryRaw)) applyShowWatchHistory(showsMap, recentHistoryRaw);

        if (Array.isArray(watchlistRaw)) {
            for (const entry of watchlistRaw) {
                const imdb = entry?.show?.ids?.imdb;
                if (!imdb) continue;
                const existing = showsMap.get(imdb);
                if (!existing) {
                    showsMap.set(imdb, {
                        imdb,
                        name: entry.show.title || imdb,
                        poster: `https://images.metahub.space/poster/small/${imdb}/img`,
                        background: `https://images.metahub.space/background/medium/${imdb}/img`,
                        status: entry.show.status || "",
                        network: entry.show.network || "",
                        runtime: Number(entry.show.runtime || 42),
                        airedEpisodes: Number(entry.show.aired_episodes || 0),
                        watchedEpisodes: 0,
                        plays: 0,
                        genres: Array.isArray(entry.show.genres) ? entry.show.genres : [],
                        inWatchlist: true,
                    });
                } else {
                    existing.inWatchlist = true;
                }
            }
        }

        // Ensure every show dropped/hidden on Trakt is always visible in My Shows so it can be resumed anytime
        for (const dShow of droppedShowObjects) {
            const imdb = dShow?.ids?.imdb;
            if (!imdb || showsMap.has(imdb)) continue;
            showsMap.set(imdb, {
                imdb,
                name: dShow.title || imdb,
                poster: `https://images.metahub.space/poster/small/${imdb}/img`,
                background: `https://images.metahub.space/background/medium/${imdb}/img`,
                status: dShow.status || "",
                network: dShow.network || "",
                runtime: Number(dShow.runtime || 42),
                airedEpisodes: Number(dShow.aired_episodes || 0),
                watchedEpisodes: 0,
                plays: 0,
                genres: Array.isArray(dShow.genres) ? dShow.genres : [],
                dropped: true,
            });
        }

        const episodes = [];
        for (const chunk of showCalChunks) {
            if (!Array.isArray(chunk)) continue;
            for (const item of chunk) {
                const show = item?.show;
                const ep = item?.episode;
                const imdb = show?.ids?.imdb;
                if (!imdb || !ep || !item.first_aired) continue;
                const airDate = new Date(item.first_aired);
                if (Number.isNaN(airDate.getTime())) continue;

                const season = Number(ep.season ?? 0);
                const number = Number(ep.number ?? 0);
                const key = `${imdb}:${season}:${number}`;

                if (!showsMap.has(imdb)) {
                    showsMap.set(imdb, {
                        imdb,
                        name: show.title || imdb,
                        poster: `https://images.metahub.space/poster/small/${imdb}/img`,
                        background: `https://images.metahub.space/background/medium/${imdb}/img`,
                        status: show.status || "",
                        network: show.network || "",
                        runtime: Number(show.runtime || 42),
                        airedEpisodes: Number(show.aired_episodes || 0),
                        watchedEpisodes: 0,
                        plays: 0,
                        genres: Array.isArray(show.genres) ? show.genres : [],
                    });
                } else {
                    const sRef = showsMap.get(imdb);
                    if (!sRef.network && show.network) sRef.network = show.network;
                    if (!sRef.status && show.status) sRef.status = show.status;
                }

                episodes.push({
                    key,
                    type: "series",
                    imdb,
                    showName: show.title || imdb,
                    season,
                    episode: number,
                    episodeTitle: ep.title || `Episode ${number}`,
                    overview: ep.overview || "",
                    runtime: ep.runtime || show.runtime || 0,
                    network: show.network || "",
                    airDate,
                    poster: `https://images.metahub.space/poster/small/${imdb}/img`,
                    background: `https://images.metahub.space/background/medium/${imdb}/img`,
                    thumbnail: `https://episodes.metahub.space/${imdb}/${season}/${number}/w780.jpg`,
                    deepLink: `#/detail/series/${imdb}/${imdb}:${season}:${number}`,
                    showLink: `#/detail/series/${imdb}`,
                    watched: watchedSet.has(key) || localWatched.has(key),
                });
            }
        }

        const statsInputs = {
            userStats: userStatsRaw,
            watchedShows: Array.isArray(watchedShowsRaw) ? watchedShowsRaw : [],
            watchedMovies: Array.isArray(watchedMoviesRaw) ? watchedMoviesRaw : [],
            watchlistShows: Array.isArray(watchlistShowsRaw) ? watchlistShowsRaw : [],
            watchlistMovies: Array.isArray(watchlistMoviesRaw) ? watchlistMoviesRaw : [],
            recentHistory: Array.isArray(recentHistoryRaw) ? recentHistoryRaw : [],
            ratingsList: Array.isArray(ratingsRaw) ? ratingsRaw : [],
            userLists: Array.isArray(userListsRaw) ? userListsRaw : [],
            traktDroppedSet,
        };
        state.lastStatsRawInputs = statsInputs;
        const statsData = buildTraktStats(statsInputs);

        const watchlistSet = new Set();
        for (const item of Array.isArray(watchlistShowsRaw) ? watchlistShowsRaw : []) {
            const imdb = item?.show?.ids?.imdb;
            if (imdb) watchlistSet.add(`series:${imdb}`);
        }
        for (const item of Array.isArray(watchlistMoviesRaw) ? watchlistMoviesRaw : []) {
            const imdb = item?.movie?.ids?.imdb;
            if (imdb) watchlistSet.add(`movie:${imdb}`);
        }

        return {
            episodes,
            shows: Array.from(showsMap.values()),
            watchedMovies: [
                ...(Array.isArray(watchedMoviesRaw) ? watchedMoviesRaw : []),
                ...(Array.isArray(watchlistMoviesRaw) ? watchlistMoviesRaw : []),
            ],
            watchedSet,
            watchlistSet,
            traktDroppedSet,
            statsData,
        };
    }

    function buildTraktStats({
        userStats,
        watchedShows,
        watchedMovies,
        watchlistShows = [],
        watchlistMovies = [],
        recentHistory = [],
        ratingsList = [],
        userLists = [],
        traktDroppedSet = new Set(),
    }) {
        if (!userStats && !watchedShows.length && !watchedMovies.length) return null;

        // Compute complete totals across ALL paginated watched shows & movies
        let calcEpWatched = 0;
        let calcEpPlays = 0;
        let calcEpMinutes = 0;
        let completedShows = 0;
        const allDroppedIds = new Set([...(traktDroppedSet instanceof Set ? traktDroppedSet : []), ...droppedShows]);

        for (const entry of watchedShows) {
            const imdb = entry?.show?.ids?.imdb;
            const rt = Number(entry?.show?.runtime || 42);
            const aired = Number(entry?.show?.aired_episodes || 0);
            let showEps = 0;
            let showPlays = 0;
            if (Array.isArray(entry.seasons)) {
                for (const sea of entry.seasons) {
                    if (Number(sea.number) === 0 || !Array.isArray(sea.episodes)) continue;
                    for (const ep of sea.episodes) {
                        const isWatched = typeof ep?.completed === "boolean" ? ep.completed : Number(ep?.plays || 0) > 0;
                        if (!isWatched) continue;
                        showEps += 1;
                        showPlays += Number(ep.plays || 1);
                    }
                }
            }
            const plays = showPlays;
            const uniqueEps = showEps;
            if (aired > 0 && uniqueEps >= aired && (!imdb || !allDroppedIds.has(imdb))) completedShows++;
            calcEpWatched += uniqueEps;
            calcEpPlays += plays;
            calcEpMinutes += plays * rt;
        }
        const droppedShowsCount = allDroppedIds.size;

        let calcMoviePlays = 0;
        let calcMovieMinutes = 0;
        for (const entry of watchedMovies) {
            const plays = Number(entry?.plays || 1);
            const rt = Number(entry?.movie?.runtime || 105);
            calcMoviePlays += plays;
            calcMovieMinutes += plays * rt;
        }

        // Prefer official Trakt /users/{slug}/stats totals when > 0, else full paginated calculations
        const epMinutes = Number(userStats?.episodes?.minutes ?? userStats?.shows?.episodes?.minutes ?? 0) || calcEpMinutes;
        const movieMinutes = Number(userStats?.movies?.minutes ?? 0) || calcMovieMinutes;
        const totalMinutes = epMinutes + movieMinutes;

        const episodesWatched =
            Number(userStats?.episodes?.watched ?? userStats?.shows?.episodes?.watched ?? 0) ||
            calcEpWatched;
        const episodePlays =
            Number(userStats?.episodes?.plays ?? userStats?.shows?.episodes?.plays ?? 0) ||
            calcEpPlays ||
            episodesWatched;
        const showsWatched = Math.max(Number(userStats?.shows?.watched ?? 0), watchedShows.length);
        const showsWatchlist = Math.max(Number(userStats?.shows?.watchlist ?? 0), watchlistShows.length);
        const moviesWatched = Math.max(Number(userStats?.movies?.watched ?? 0), watchedMovies.length);
        const moviePlays = Math.max(Number(userStats?.movies?.plays ?? 0), calcMoviePlays, moviesWatched);
        const moviesWatchlist = Math.max(Number(userStats?.movies?.watchlist ?? 0), watchlistMovies.length);

        const listsCount = Number(userStats?.lists?.total ?? 0) || userLists.length;
        const followersCount = Number(userStats?.network?.followers ?? 0);
        const followingCount = Number(userStats?.network?.following ?? 0);
        const friendsCount = Number(userStats?.network?.friends ?? 0);
        const commentsTotal = Number(userStats?.comments?.total ?? 0);

        // Time breakdown (years, months, days, hours)
        const totalHours = Math.floor(totalMinutes / 60);
        const years = Math.floor(totalHours / (24 * 365));
        const remAfterYears = totalHours - years * 24 * 365;
        const months = Math.floor(remAfterYears / (24 * 30));
        const remAfterMonths = remAfterYears - months * 24 * 30;
        const days = Math.floor(remAfterMonths / 24);
        const hours = remAfterMonths % 24;

        // Ratings distribution & average (from /users/{slug}/stats or full paginated /sync/ratings)
        const dist = Object.assign({}, userStats?.ratings?.distribution || {});
        if (Object.keys(dist).length === 0 && ratingsList.length > 0) {
            for (const r of ratingsList) {
                const sc = String(r?.rating || "");
                if (sc) dist[sc] = (Number(dist[sc]) || 0) + 1;
            }
        }
        let ratingWeightedSum = 0;
        let ratingCountCheck = 0;
        const ratingBars = [];
        for (let score = 1; score <= 10; score++) {
            const count = Number(dist[String(score)] || 0);
            ratingWeightedSum += score * count;
            ratingCountCheck += count;
            ratingBars.push({ score, count });
        }
        const ratingsTotal = Math.max(Number(userStats?.ratings?.total || 0), ratingCountCheck);
        const avgRating = ratingCountCheck > 0 ? ratingWeightedSum / ratingCountCheck : 0;

        // Genres, Networks & Decades across ALL watched shows + movies
        const genreCounts = new Map();
        const networkCounts = new Map();
        const decadeCounts = new Map();

        const topShows = [];
        for (const entry of watchedShows) {
            const s = entry?.show;
            if (!s) continue;
            if (Array.isArray(s.genres)) {
                for (const g of s.genres) {
                    const key = String(g).toLowerCase();
                    genreCounts.set(key, (genreCounts.get(key) || 0) + 1);
                }
            }
            if (s.network) {
                networkCounts.set(s.network, (networkCounts.get(s.network) || 0) + 1);
            }
            if (s.year) {
                const dec = Math.floor(Number(s.year) / 10) * 10;
                if (dec >= 1950 && dec <= 2030) decadeCounts.set(dec, (decadeCounts.get(dec) || 0) + 1);
            }

            let eps = 0;
            if (Array.isArray(entry.seasons)) {
                for (const sea of entry.seasons) {
                    if (sea.number === 0 || !Array.isArray(sea.episodes)) continue;
                    for (const ep of sea.episodes) {
                        const isWatched = typeof ep?.completed === "boolean" ? ep.completed : Number(ep?.plays || 0) > 0;
                        if (isWatched) eps += 1;
                    }
                }
            }
            const plays = Number(entry.plays || eps || 0);
            const effectiveEps = eps || plays;
            const imdb = s.ids?.imdb;
            if (imdb && effectiveEps > 0) {
                const estMins = effectiveEps * Number(s.runtime || 42);
                const aired = Number(s.aired_episodes || 0);
                topShows.push({
                    imdb,
                    name: s.title || imdb,
                    poster: `https://images.metahub.space/poster/small/${imdb}/img`,
                    episodes: effectiveEps,
                    airedEpisodes: aired,
                    hours: Math.round(estMins / 60),
                    plays,
                    network: s.network || "",
                    completion: aired > 0 ? Math.min(100, Math.round((effectiveEps / aired) * 100)) : 0,
                });
            }
        }

        const topMovies = [];
        for (const entry of watchedMovies) {
            const m = entry?.movie;
            if (!m) continue;
            if (Array.isArray(m.genres)) {
                for (const g of m.genres) {
                    const key = String(g).toLowerCase();
                    genreCounts.set(key, (genreCounts.get(key) || 0) + 1);
                }
            }
            if (m.year) {
                const dec = Math.floor(Number(m.year) / 10) * 10;
                if (dec >= 1950 && dec <= 2030) decadeCounts.set(dec, (decadeCounts.get(dec) || 0) + 1);
            }
            const imdb = m.ids?.imdb;
            if (imdb) {
                const plays = Math.max(1, Number(entry.plays || 1));
                const rt = Number(m.runtime || 105);
                topMovies.push({
                    imdb,
                    name: m.title || imdb,
                    year: m.year || "",
                    poster: `https://images.metahub.space/poster/small/${imdb}/img`,
                    plays,
                    minutes: plays * rt,
                    hours: Math.round((plays * rt / 60) * 10) / 10,
                    lastWatchedMs: showDateMs(entry.last_watched_at) || 0,
                });
            }
        }

        topShows.sort((a, b) => b.episodes - a.episodes || b.hours - a.hours);
        topMovies.sort((a, b) => b.plays - a.plays || b.minutes - a.minutes || b.lastWatchedMs - a.lastWatchedMs);

        const topGenres = Array.from(genreCounts.entries())
            .sort((a, b) => b[1] - a[1])
            .slice(0, 8)
            .map(([genre, count]) => ({ genre: titleCase(genre), raw: genre, count }));

        const topNetworks = Array.from(networkCounts.entries())
            .sort((a, b) => b[1] - a[1])
            .slice(0, 8)
            .map(([name, count]) => ({ name, count }));

        const decadeBars = Array.from(decadeCounts.entries())
            .sort((a, b) => a[0] - b[0])
            .map(([dec, count]) => ({ label: `${dec}s`, count }));

        // Weekly rhythm, 12-month timeline, streak, peak binge 24h window, graveyard & origin charts
        const now = new Date();
        const nowMs = now.getTime();
        const currentYear = now.getFullYear();
        const weekdayLabels = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
        const weekdayCounts = [0, 0, 0, 0, 0, 0, 0];
        const hourBuckets = [0, 0, 0, 0];
        let last30Count = 0;
        let thisYearCount = 0;
        const thirtyDaysAgo = nowMs - 30 * 86400000;
        const recentFeed = [];

        // Runtime lookup for accurate 24h peak binge hours + Countries/Languages tallies
        const showRuntimeByImdb = new Map();
        const movieRuntimeByImdb = new Map();
        const countryCounts = new Map();
        const languageCounts = new Map();

        for (const entry of watchedShows) {
            const s = entry?.show;
            if (!s) continue;
            if (s.ids?.imdb) showRuntimeByImdb.set(s.ids.imdb, Number(s.runtime || 42));
            if (typeof s.country === "string" && s.country.trim()) {
                const c = s.country.trim().toUpperCase();
                countryCounts.set(c, (countryCounts.get(c) || 0) + 1);
            }
            if (typeof s.language === "string" && s.language.trim()) {
                const l = s.language.trim().toLowerCase();
                languageCounts.set(l, (languageCounts.get(l) || 0) + 1);
            }
        }
        for (const entry of watchedMovies) {
            const m = entry?.movie;
            if (!m) continue;
            if (m.ids?.imdb) movieRuntimeByImdb.set(m.ids.imdb, Number(m.runtime || 105));
            if (typeof m.country === "string" && m.country.trim()) {
                const c = m.country.trim().toUpperCase();
                countryCounts.set(c, (countryCounts.get(c) || 0) + 1);
            }
            if (typeof m.language === "string" && m.language.trim()) {
                const l = m.language.trim().toLowerCase();
                languageCounts.set(l, (languageCounts.get(l) || 0) + 1);
            }
        }

        const regionFmt = (() => {
            try { return new Intl.DisplayNames(["en"], { type: "region" }); } catch { return null; }
        })();
        const langFmt = (() => {
            try { return new Intl.DisplayNames(["en"], { type: "language" }); } catch { return null; }
        })();
        const totalCountryTitles = Math.max(1, Array.from(countryCounts.values()).reduce((a, b) => a + b, 0));
        const totalLangTitles = Math.max(1, Array.from(languageCounts.values()).reduce((a, b) => a + b, 0));

        const topCountries = Array.from(countryCounts.entries())
            .sort((a, b) => b[1] - a[1])
            .slice(0, 7)
            .map(([code, count]) => {
                let name = code;
                try { name = regionFmt?.of(code) || code; } catch {}
                return { code, name, count, pct: Math.round((count / totalCountryTitles) * 100) };
            });

        const topLanguages = Array.from(languageCounts.entries())
            .sort((a, b) => b[1] - a[1])
            .slice(0, 7)
            .map(([code, count]) => {
                let name = code.toUpperCase();
                try { name = langFmt?.of(code) || code.toUpperCase(); } catch {}
                return { code: code.toUpperCase(), name: titleCase(name), count, pct: Math.round((count / totalLangTitles) * 100) };
            });

        // Build last 12 months buckets
        const monthBuckets = [];
        const monthIndexByKey = new Map();
        const monthShortFmt = new Intl.DateTimeFormat("en-US", { month: "short" });
        for (let i = 11; i >= 0; i--) {
            const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
            const mk = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
            monthIndexByKey.set(mk, monthBuckets.length);
            monthBuckets.push({ key: mk, label: monthShortFmt.format(d), count: 0 });
        }

        const normalizedHistory = [];
        const latestShowHistoryMs = new Map();
        for (const rawH of recentHistory) {
            const h = normalizeCompactHistoryRow(rawH);
            if (!h) continue;
            normalizedHistory.push(h);
            const dt = new Date(h.at);
            weekdayCounts[dt.getDay()]++;
            const hr = dt.getHours();
            if (hr < 6) hourBuckets[0]++;
            else if (hr < 12) hourBuckets[1]++;
            else if (hr < 18) hourBuckets[2]++;
            else hourBuckets[3]++;
            if (h.at >= thirtyDaysAgo) last30Count++;
            if (dt.getFullYear() === currentYear) thisYearCount++;

            if (h.t === "e" && h.im) {
                const prev = latestShowHistoryMs.get(h.im) || 0;
                if (h.at > prev) latestShowHistoryMs.set(h.im, h.at);
            }

            const mk = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}`;
            if (monthIndexByKey.has(mk)) {
                monthBuckets[monthIndexByKey.get(mk)].count++;
            }

            if (recentFeed.length < 60) {
                if (h.t === "e") {
                    recentFeed.push({
                        entryId: h.id || "",
                        imdb: h.im || "",
                        mediaType: "series",
                        title: h.s,
                        sub: `S${pad2(h.se)}E${pad2(h.ep)} · ${h.et || ""}`,
                        poster: h.im ? `https://images.metahub.space/poster/small/${h.im}/img` : "",
                        link: h.im ? `#/detail/series/${h.im}` : "",
                        watchedAt: dt,
                    });
                } else {
                    recentFeed.push({
                        entryId: h.id || "",
                        imdb: h.im || "",
                        mediaType: "movie",
                        title: h.s,
                        sub: `Movie · ${h.yr || ""}`,
                        poster: h.im ? `https://images.metahub.space/poster/small/${h.im}/img` : "",
                        link: h.im ? `#/detail/movie/${h.im}` : "",
                        watchedAt: dt,
                    });
                }
            }
        }

        // Current & Longest consecutive-day watch streaks
        const streakMetrics = computeStreakMetricsFromEvents(normalizedHistory, now);
        const currentStreak = streakMetrics.currentStreak;
        const longestStreak = {
            days: streakMetrics.longestStreak,
            start: streakMetrics.longestStart,
            end: streakMetrics.longestEnd,
        };

        // Peak Binge Day: highest episode/play & hour count in any single 24-hour sliding window
        let peakBinge = null;
        if (normalizedHistory.length > 0) {
            const asc = normalizedHistory.slice().sort((a, b) => a.at - b.at);
            const showWinCounts = new Map();
            let left = 0;
            let winMins = 0;
            let winEps = 0;
            let winMovies = 0;
            let bestScore = -1;
            let bestMins = -1;
            let bestSlice = null;

            const minsOf = (ev) =>
                ev.t === "m"
                    ? (movieRuntimeByImdb.get(ev.im) || 105)
                    : (showRuntimeByImdb.get(ev.im) || 42);

            for (let right = 0; right < asc.length; right++) {
                const rEv = asc[right];
                winMins += minsOf(rEv);
                if (rEv.t === "e") winEps++;
                else winMovies++;
                const sk = rEv.im || rEv.s;
                const prevS = showWinCounts.get(sk) || { title: rEv.s, imdb: rEv.im, type: rEv.t, count: 0 };
                prevS.count++;
                showWinCounts.set(sk, prevS);

                while (left < right && rEv.at - asc[left].at > 86400000) {
                    const lEv = asc[left];
                    winMins -= minsOf(lEv);
                    if (lEv.t === "e") winEps--;
                    else winMovies--;
                    const lk = lEv.im || lEv.s;
                    const curS = showWinCounts.get(lk);
                    if (curS) {
                        curS.count--;
                        if (curS.count <= 0) showWinCounts.delete(lk);
                    }
                    left++;
                }

                const count = right - left + 1;
                if (count > bestScore || (count === bestScore && winMins > bestMins)) {
                    bestScore = count;
                    bestMins = winMins;
                    let topItem = null;
                    for (const v of showWinCounts.values()) {
                        if (!topItem || v.count > topItem.count) topItem = v;
                    }
                    bestSlice = {
                        count,
                        episodes: winEps,
                        movies: winMovies,
                        hours: Math.round((winMins / 60) * 10) / 10,
                        dateMs: rEv.at,
                        topTitle: topItem?.title || "",
                        topImdb: topItem?.imdb || "",
                        topType: topItem?.type || "e",
                        topCount: topItem?.count || 0,
                        otherTitles: Math.max(0, showWinCounts.size - 1),
                    };
                }
            }
            peakBinge = bestSlice;
        }

        // Dropout Rate / Graveyard (started >=1 ep, incomplete, 6+ months inactive) & Active Completion %
        const SIX_MONTHS_MS = 180 * 86400000;
        const graveyardCutoff = nowMs - SIX_MONTHS_MS;
        let startedShowsCount = 0;
        const graveyardShows = [];
        let activeWatchedEps = 0;
        let activeAiredEps = 0;
        let activeSeriesCount = 0;

        for (const entry of watchedShows) {
            const s = entry?.show;
            const imdb = s?.ids?.imdb;
            if (!s || !imdb) continue;
            let uniqueEps = 0;
            let latestEpMs = showDateMs(entry.last_watched_at) || 0;
            if (Array.isArray(entry.seasons)) {
                for (const sea of entry.seasons) {
                    if (Number(sea.number) === 0 || !Array.isArray(sea.episodes)) continue;
                    for (const ep of sea.episodes) {
                        const isW = typeof ep?.completed === "boolean" ? ep.completed : Number(ep?.plays || 0) > 0;
                        if (!isW) continue;
                        uniqueEps++;
                        const epMs = showDateMs(ep.last_watched_at);
                        if (epMs > latestEpMs) latestEpMs = epMs;
                    }
                }
            }
            if (uniqueEps < 1) continue;
            startedShowsCount++;

            const histMs = latestShowHistoryMs.get(imdb) || 0;
            if (histMs > latestEpMs) latestEpMs = histMs;

            const aired = Number(s.aired_episodes || 0);
            const isCompleted = aired > 0 && uniqueEps >= aired;
            const isDropped = allDroppedIds.has(imdb);

            if (!isDropped && aired > 0) {
                activeSeriesCount++;
                activeWatchedEps += Math.min(uniqueEps, aired);
                activeAiredEps += aired;
            }

            if (!isCompleted && latestEpMs > 0 && latestEpMs <= graveyardCutoff) {
                const monthsIdle = Math.max(6, Math.floor((nowMs - latestEpMs) / (30 * 86400000)));
                graveyardShows.push({
                    imdb,
                    name: s.title || imdb,
                    poster: `https://images.metahub.space/poster/small/${imdb}/img`,
                    watched: uniqueEps,
                    aired,
                    lastWatchedMs: latestEpMs,
                    monthsIdle,
                    dropped: isDropped,
                });
            }
        }
        graveyardShows.sort((a, b) => b.watched - a.watched || a.lastWatchedMs - b.lastWatchedMs);
        const dropoutStats = {
            count: graveyardShows.length,
            startedShows: startedShowsCount,
            rate: startedShowsCount > 0 ? Math.round((graveyardShows.length / startedShowsCount) * 1000) / 10 : 0,
            shows: graveyardShows.slice(0, 8),
        };
        const completionStats = {
            pct: activeAiredEps > 0 ? Math.round((activeWatchedEps / activeAiredEps) * 1000) / 10 : 0,
            watchedEps: activeWatchedEps,
            airedEps: activeAiredEps,
            activeSeries: activeSeriesCount,
        };

        const weekdayBars = weekdayLabels.map((label, idx) => ({ label, count: weekdayCounts[idx] }));
        const peakWeekdayIdx = weekdayCounts.indexOf(Math.max(...weekdayCounts));
        const timeOfDayNames = ["Late-Night Owl", "Morning Watcher", "Afternoon Binger", "Prime-Time Viewer"];
        const peakBucketIdx = hourBuckets.indexOf(Math.max(...hourBuckets));

        const g1 = topGenres[0]?.genre || "";
        const g2 = topGenres[1]?.genre || "";
        const persona = g1 && g2 ? `${g1} & ${g2} Devotee` : g1 ? `${g1} Enthusiast` : "Screen Explorer";

        const lotrMarathons = Math.max(1, Math.round(totalHours / 11.4));
        const flightsAroundWorld = Math.max(1, Math.round(totalHours / 45));
        const workWeeks = Math.max(1, Math.round(totalHours / 40));

        const rewatches = Math.max(0, episodePlays - episodesWatched) + Math.max(0, moviePlays - moviesWatched);
        const milestones = [
            { label: "100 Episodes", current: episodesWatched, target: 100 },
            { label: "1,000 Episodes", current: episodesWatched, target: 1000 },
            { label: "5,000 Episodes", current: episodesWatched, target: 5000 },
            { label: "10,000 Episodes", current: episodesWatched, target: 10000 },
            { label: "2,500 Hours", current: totalHours, target: 2500 },
            { label: "5,000 Hours", current: totalHours, target: 5000 },
            { label: "10,000 Hours", current: totalHours, target: 10000 },
            { label: "50 Series", current: showsWatched, target: 50 },
            { label: "150 Series", current: showsWatched, target: 150 },
            { label: "300 Series", current: showsWatched, target: 300 },
            { label: "50 Finished", current: completedShows, target: 50 },
            { label: "150 Finished", current: completedShows, target: 150 },
            { label: "50 Movies", current: moviesWatched, target: 50 },
            { label: "150 Movies", current: moviesWatched, target: 150 },
            { label: "100 Rewatches", current: rewatches, target: 100 },
            { label: "14-Day Streak", current: longestStreak.days, target: 14 },
            { label: "10-Play Binge", current: peakBinge?.count || 0, target: 10 },
            { label: "15 Countries", current: countryCounts.size, target: 15 },
        ];

        return {
            totalMinutes,
            totalHours,
            years,
            months,
            days,
            hours,
            epMinutes,
            movieMinutes,
            epPct: totalMinutes > 0 ? Math.round((epMinutes / totalMinutes) * 100) : 50,
            moviePct: totalMinutes > 0 ? Math.round((movieMinutes / totalMinutes) * 100) : 50,
            episodesWatched,
            episodePlays,
            rewatches,
            showsWatched,
            completedShows,
            droppedShowsCount,
            showsWatchlist,
            moviesWatched,
            moviePlays,
            moviesWatchlist,
            listsCount,
            followersCount,
            followingCount,
            friendsCount,
            commentsTotal,
            ratingsTotal,
            avgRating,
            ratingBars,
            topGenres,
            topNetworks,
            decadeBars,
            monthBuckets,
            topShows: topShows.slice(0, 12),
            topMovies: topMovies.slice(0, 12),
            weekdayBars,
            peakDay: weekdayLabels[peakWeekdayIdx] || "Fri",
            viewerRhythm: timeOfDayNames[peakBucketIdx] || "Prime-Time Viewer",
            last30Count,
            thisYearCount,
            currentStreak,
            longestStreak,
            peakBinge,
            dropoutStats,
            completionStats,
            topCountries,
            topLanguages,
            historySampleSize: normalizedHistory.length,
            recentFeed,
            persona,
            funFacts: { lotrMarathons, flightsAroundWorld, workWeeks },
            milestones,
        };
    }

    async function toggleEpisodeWatchedOnTrakt(ep, markAsWatched) {
        if (!isTraktConnected()) return true;
        const endpoint = markAsWatched ? "/sync/history" : "/sync/history/remove";
        const body =
            ep.type === "movie"
                ? { movies: [{ ids: { imdb: ep.imdb } }] }
                : {
                      shows: [
                          {
                              ids: { imdb: ep.imdb },
                              seasons: [{ number: ep.season, episodes: [{ number: ep.episode }] }],
                          },
                      ],
                  };
        await traktFetch(endpoint, { method: "POST", body: JSON.stringify(body) });
        void appendLocalHistoryWatchEvent(ep, markAsWatched);
        return true;
    }

    // -------------------- Full Trakt Show & Movie Status Controls --------------------
    const detailLiveStatusCache = new Map(); // imdb -> { ts, dropped, watched, aired, completed, movieWatched }
    let softRefreshTimer = null;

    function scheduleSoftRefresh(delayMs = 8000) {
        if (softRefreshTimer) clearTimeout(softRefreshTimer);
        softRefreshTimer = setTimeout(() => {
            softRefreshTimer = null;
            void loadCalendarData(true);
        }, delayMs);
    }

    function buildTraktIdsPayload(id) {
        const s = String(id || "").trim();
        if (!s) return null;
        if (/^tt\d+$/i.test(s)) return { imdb: s };
        if (/^\d+$/.test(s)) return { trakt: Number(s) };
        return { slug: s };
    }

    async function traktResumeShow(imdb) {
        const ids = buildTraktIdsPayload(imdb);
        if (!ids) throw new Error("Missing show ID");
        if (isTraktConnected()) {
            const body = JSON.stringify({ shows: [{ ids }] });
            const results = await Promise.allSettled([
                traktFetch("/users/hidden/dropped/remove", { method: "POST", body }),
                traktFetch("/users/hidden/progress_watched/remove", { method: "POST", body }),
                traktFetch("/users/hidden/calendar/remove", { method: "POST", body }),
            ]);
            if (results.every((r) => r.status === "rejected")) {
                throw results[0].reason || new Error("Could not resume show on Trakt");
            }
        }
        droppedShows.delete(imdb);
        hiddenShows.delete(imdb);
        saveDroppedShows();
        saveHiddenShows();
        const showObj = state.shows.find((x) => x.imdb === imdb);
        if (showObj) showObj.dropped = false;
        const cached = detailLiveStatusCache.get(imdb);
        if (cached) cached.dropped = false;
        render();
        syncDetailStatusButton();
        scheduleSoftRefresh(8000);
        return true;
    }

    async function traktDropShow(imdb) {
        const ids = buildTraktIdsPayload(imdb);
        if (!ids) throw new Error("Missing show ID");
        if (isTraktConnected()) {
            const body = JSON.stringify({ shows: [{ ids }] });
            const results = await Promise.allSettled([
                traktFetch("/users/hidden/dropped", { method: "POST", body }),
                traktFetch("/users/hidden/progress_watched", { method: "POST", body }),
            ]);
            if (results.every((r) => r.status === "rejected")) {
                throw results[0].reason || new Error("Could not drop show on Trakt");
            }
        }
        droppedShows.add(imdb);
        saveDroppedShows();
        const showObj = state.shows.find((x) => x.imdb === imdb);
        if (showObj) showObj.dropped = true;
        const cached = detailLiveStatusCache.get(imdb);
        if (cached) cached.dropped = true;
        render();
        syncDetailStatusButton();
        return true;
    }

    function getStremioCoreTransport() {
        if (window.services?.core?.transport && (typeof window.services.core.transport.getState === "function" || typeof window.services.core.transport.dispatch === "function")) {
            return window.services.core.transport;
        }
        if (window.core && (typeof window.core.getState === "function" || typeof window.core.dispatch === "function")) {
            return window.core;
        }
        if (window.services?.core && (typeof window.services.core.getState === "function" || typeof window.services.core.dispatch === "function")) {
            return window.services.core;
        }
        if (window.__permanentCore && (typeof window.__permanentCore.getState === "function" || typeof window.__permanentCore.dispatch === "function")) {
            return window.__permanentCore;
        }
        return null;
    }

    function readStremioLibraryMap(ctx) {
        const merged = {};
        for (const key of ["library", "library_recent"]) {
            const parsed = readJSON(key, null);
            const items = parsed && parsed.items && typeof parsed.items === "object" ? parsed.items : null;
            if (!items) continue;
            for (const [id, item] of Object.entries(items)) {
                if (!item || typeof item !== "object") continue;
                const prev = merged[id];
                if (!prev) {
                    merged[id] = item;
                } else {
                    const prevT = prev._mtime ? Date.parse(prev._mtime) : 0;
                    const nextT = item._mtime ? Date.parse(item._mtime) : 0;
                    if (!Number.isFinite(prevT) || (Number.isFinite(nextT) && nextT >= prevT)) {
                        merged[id] = item;
                    }
                }
            }
        }
        if (ctx && ctx.library && ctx.library.items && typeof ctx.library.items === "object") {
            for (const [id, item] of Object.entries(ctx.library.items)) {
                if (item && typeof item === "object") merged[id] = item;
            }
        }
        return merged;
    }

    async function syncStremioWatchedState(imdb, type, isWatched, metaHint = null) {
        const stremioId = String(metaHint?.rawId || imdb || "").trim();
        const imdbId = String(imdb || "").trim();
        const stremioCore = getStremioCoreTransport();
        if (!stremioId || !stremioCore || typeof stremioCore.dispatch !== "function") return false;
        try {
            // 1. If currently on this title's Detail page, dispatch MetaDetails actions directly
            //    so Stremio's Eye button AND series episode checkmarks update immediately.
            const route = parseDetailRoute();
            if (route && (route.rawId === stremioId || (imdbId && route.imdb === imdbId)) && typeof stremioCore.getState === "function") {
                const md = await stremioCore.getState("meta_details").catch(() => null);
                const mdMeta = md?.metaItem?.content?.type === "Ready" ? md.metaItem.content.content : null;
                if (mdMeta && (mdMeta.id === stremioId || (imdbId && mdMeta.id === imdbId))) {
                    stremioCore.dispatch({
                        action: "MetaDetails",
                        args: { action: "MarkAsWatched", args: Boolean(isWatched) },
                    });
                    if (type === "series" && Array.isArray(mdMeta.videos) && mdMeta.videos.length) {
                        const nowMs = Date.now();
                        const seasons = new Set();
                        for (const v of mdMeta.videos) {
                            const sNum = Number(v?.season ?? 0);
                            if (sNum <= 0) continue;
                            if (v.released) {
                                const relMs = Date.parse(v.released);
                                if (!Number.isNaN(relMs) && relMs > nowMs) continue;
                            }
                            seasons.add(sNum);
                        }
                        for (const sNum of seasons) {
                            stremioCore.dispatch({
                                action: "MetaDetails",
                                args: { action: "MarkSeasonAsWatched", args: [sNum, Boolean(isWatched)] },
                            });
                        }
                    }
                    if (!isWatched) {
                        stremioCore.dispatch({ action: "Ctx", args: { action: "RewindLibraryItem", args: mdMeta.id } });
                    }
                    return true;
                }
            }

            // 2. Otherwise update Ctx library (handles permanent AND temp LibraryItems in Stremio Web v4 & v5)
            const ctx = typeof stremioCore.getState === "function" ? await stremioCore.getState("ctx").catch(() => null) : null;
            const libItems = readStremioLibraryMap(ctx);
            const item = libItems[stremioId] || (imdbId ? libItems[imdbId] : null);
            const existsInCtx = Boolean(item && !item.removed);
            if (existsInCtx) {
                stremioCore.dispatch({
                    action: "Ctx",
                    args: {
                        action: "LibraryItemMarkAsWatched",
                        args: { id: stremioId, is_watched: Boolean(isWatched) },
                    },
                });
                if (!isWatched) {
                    stremioCore.dispatch({ action: "Ctx", args: { action: "RewindLibraryItem", args: stremioId } });
                }
                return true;
            }
            if (isWatched) {
                const showRef = type === "series" ? state.shows.find((x) => x.imdb === imdbId) : state.movies.find((x) => x.imdb === imdbId);
                const posterUrl = String(
                    metaHint?.poster || showRef?.poster || (imdbId ? `https://images.metahub.space/poster/small/${imdbId}/img` : "")
                ).trim();
                const metaItem = {
                    id: stremioId,
                    type: type === "movie" ? "movie" : "series",
                    name: String(metaHint?.title || showRef?.name || stremioId),
                    poster: posterUrl || null,
                    posterShape: "poster",
                };
                stremioCore.dispatch({
                    action: "Ctx",
                    args: {
                        action: "MetaItemMarkAsWatched",
                        args: { meta_item: metaItem, is_watched: true },
                    },
                });
                return true;
            }
        } catch (err) {
            console.warn("[TVTimeCalendar] Stremio watched sync failed:", err);
        }
        return false;
    }

    let lastReconcileAt = 0;
    const RECONCILE_CACHE_KEY = "tvtc_reconciled_ids_v1";
    const RECONCILE_ID_TTL_MS = 24 * 60 * 60 * 1000;

    function readReconcileCache() {
        try {
            const raw = localStorage.getItem(RECONCILE_CACHE_KEY);
            const parsed = raw ? JSON.parse(raw) : {};
            return parsed && typeof parsed === "object" ? parsed : {};
        } catch {
            return {};
        }
    }

    function saveReconcileCache(map) {
        try {
            const now = Date.now();
            const pruned = {};
            for (const [k, ts] of Object.entries(map || {})) {
                if (now - Number(ts || 0) < RECONCILE_ID_TTL_MS) pruned[k] = Number(ts);
            }
            localStorage.setItem(RECONCILE_CACHE_KEY, JSON.stringify(pruned));
        } catch {}
    }

    async function reconcileTraktToStremioLibrary() {
        if (!isTraktConnected()) return;
        if (Date.now() - lastReconcileAt < 30 * 60 * 1000) return;
        const stremioCore = getStremioCoreTransport();
        if (!stremioCore || typeof stremioCore.getState !== "function" || typeof stremioCore.dispatch !== "function") return;
        lastReconcileAt = Date.now();
        try {
            const ctx = await stremioCore.getState("ctx").catch(() => null);
            const items = readStremioLibraryMap(ctx);
            if (!items || !Object.keys(items).length) return;

            const completedSeries = new Set();
            for (const s of state.shows) {
                if (!s?.imdb || s.dropped || droppedShows.has(s.imdb)) continue;
                const aired = Number(s.airedEpisodes || 0);
                const watched = Number(s.watchedEpisodes || 0);
                if (aired > 0 && watched >= aired) completedSeries.add(s.imdb);
            }

            const now = Date.now();
            const attempted = readReconcileCache();
            const queue = [];

            for (const [id, item] of Object.entries(items)) {
                if (queue.length >= 3) break;
                if (!item || item.temp || item.removed || !/^tt\d+$/i.test(id)) continue;
                if (attempted[id] && now - Number(attempted[id]) < RECONCILE_ID_TTL_MS) continue;
                const st = item.state || {};
                const stremioMarked =
                    item.type === "series"
                        ? Number(st.flaggedWatched || 0) >= 1
                        : Number(st.flaggedWatched || 0) >= 1 || Number(st.timesWatched || 0) >= 1;
                if (item.type === "movie" && state.watchedMoviesSet.has(id) && !stremioMarked) {
                    queue.push(id);
                } else if (item.type === "series" && completedSeries.has(id) && !stremioMarked) {
                    queue.push(id);
                }
            }

            if (!queue.length) return;

            for (let i = 0; i < queue.length; i++) {
                const id = queue[i];
                attempted[id] = Date.now();
                saveReconcileCache(attempted);
                stremioCore.dispatch({
                    action: "Ctx",
                    args: { action: "LibraryItemMarkAsWatched", args: { id, is_watched: true } },
                });
                if (i + 1 < queue.length) {
                    await new Promise((r) => setTimeout(r, 1600));
                }
            }
        } catch (err) {
            console.warn("[TVTimeCalendar] Trakt->Stremio reconcile skipped:", err);
        }
    }

    async function traktMarkShowCompleted(imdb, watchedAt = "now", metaHint = null) {
        if (!isTraktConnected()) throw new Error("Connect Trakt first");
        const ids = buildTraktIdsPayload(imdb);
        if (!ids) throw new Error("Missing show ID");

        // 1. Un-drop / unhide on Trakt first so it returns to active progress
        const unhideBody = JSON.stringify({ shows: [{ ids }] });
        await Promise.allSettled([
            traktFetch("/users/hidden/dropped/remove", { method: "POST", body: unhideBody }),
            traktFetch("/users/hidden/progress_watched/remove", { method: "POST", body: unhideBody }),
            traktFetch("/users/hidden/calendar/remove", { method: "POST", body: unhideBody }),
        ]);

        // 2. Fetch all regular seasons (exclude Season 0 Specials!) and only already-aired episodes
        const seasonsRaw = await traktFetch(`/shows/${encodeURIComponent(imdb)}/seasons?extended=episodes`);
        const nowMs = Date.now();
        const seasonsPayload = [];
        let totalAired = 0;
        const explicitWatchedAt = watchedAt && watchedAt !== "now" ? watchedAt : null;
        if (Array.isArray(seasonsRaw)) {
            for (const s of seasonsRaw) {
                const sNum = Number(s?.number ?? 0);
                if (sNum <= 0 || !Array.isArray(s.episodes)) continue;
                const airedEps = [];
                for (const ep of s.episodes) {
                    const epNum = Number(ep?.number ?? 0);
                    if (epNum <= 0) continue;
                    if (ep.first_aired) {
                        const airMs = new Date(ep.first_aired).getTime();
                        if (!Number.isNaN(airMs) && airMs > nowMs) continue;
                    }
                    const epEntry = { number: epNum };
                    if (explicitWatchedAt) epEntry.watched_at = explicitWatchedAt;
                    airedEps.push(epEntry);
                }
                if (airedEps.length) {
                    seasonsPayload.push({ number: sNum, episodes: airedEps });
                    totalAired += airedEps.length;
                }
            }
        }
        if (!seasonsPayload.length) {
            throw new Error("No aired regular episodes found to mark completed");
        }

        await traktFetch("/sync/history", {
            method: "POST",
            body: JSON.stringify({ shows: [{ ids, seasons: seasonsPayload }] }),
        });

        droppedShows.delete(imdb);
        hiddenShows.delete(imdb);
        saveDroppedShows();
        saveHiddenShows();
        const showObj = state.shows.find((x) => x.imdb === imdb);
        if (showObj) {
            showObj.dropped = false;
            showObj.airedEpisodes = Math.max(Number(showObj.airedEpisodes || 0), totalAired);
            showObj.watchedEpisodes = showObj.airedEpisodes;
        }
        detailLiveStatusCache.set(imdb, {
            ts: Date.now(),
            dropped: false,
            watched: totalAired,
            aired: totalAired,
            completed: true,
        });
        void syncStremioWatchedState(metaHint?.rawId || imdb, "series", true, metaHint);
        render();
        syncDetailStatusButton();
        scheduleSoftRefresh(8000);
        return totalAired;
    }

    const showSeasonsPickerCache = new Map(); // imdb -> { ts, seasons }

    async function fetchShowSeasonsForPicker(imdb, rawId = "") {
        const key = String(imdb || rawId || "").trim().toLowerCase();
        if (!key) return [];
        const cached = showSeasonsPickerCache.get(key);
        if (cached && Date.now() - cached.ts < 10 * 60 * 1000 && cached.seasons.length) {
            return cached.seasons;
        }
        const nowMs = Date.now();
        let seasons = [];

        if (imdb && isTraktConnected()) {
            try {
                const raw = await traktFetch(`/shows/${encodeURIComponent(imdb)}/seasons?extended=episodes`);
                if (Array.isArray(raw)) {
                    for (const s of raw) {
                        const sNum = Number(s?.number ?? 0);
                        if (sNum <= 0 || !Array.isArray(s.episodes)) continue;
                        const eps = [];
                        for (const ep of s.episodes) {
                            const epNum = Number(ep?.number ?? 0);
                            if (epNum <= 0) continue;
                            if (ep.first_aired) {
                                const airMs = new Date(ep.first_aired).getTime();
                                if (!Number.isNaN(airMs) && airMs > nowMs) continue;
                            }
                            eps.push({ number: epNum, title: String(ep.title || "").trim() });
                        }
                        eps.sort((a, b) => a.number - b.number);
                        if (eps.length) seasons.push({ number: sNum, episodes: eps });
                    }
                    seasons.sort((a, b) => a.number - b.number);
                }
            } catch {}
        }

        if (!seasons.length) {
            const lookupId = imdb || rawId;
            if (lookupId) {
                try {
                    const res = await fetch(`https://v3-cinemeta.strem.io/meta/series/${encodeURIComponent(lookupId)}.json`);
                    if (res.ok) {
                        const data = await res.json();
                        const vids = Array.isArray(data?.meta?.videos) ? data.meta.videos : [];
                        const bySeason = new Map();
                        for (const v of vids) {
                            const sNum = Number(v?.season ?? 0);
                            const epNum = Number(v?.episode ?? 0);
                            if (sNum <= 0 || epNum <= 0) continue;
                            if (v.released) {
                                const relMs = Date.parse(v.released);
                                if (!Number.isNaN(relMs) && relMs > nowMs) continue;
                            }
                            if (!bySeason.has(sNum)) bySeason.set(sNum, []);
                            bySeason.get(sNum).push({ number: epNum, title: String(v.name || v.title || "").trim() });
                        }
                        seasons = Array.from(bySeason.entries())
                            .sort((a, b) => a[0] - b[0])
                            .map(([number, episodes]) => ({
                                number,
                                episodes: episodes.sort((a, b) => a.number - b.number),
                            }));
                    }
                } catch {}
            }
        }

        if (seasons.length) {
            showSeasonsPickerCache.set(key, { ts: Date.now(), seasons });
        }
        return seasons;
    }

    async function syncStremioPartialProgress(imdb, rawId, targetSeason, targetEpisode, completed, metaHint = null) {
        if (completed) {
            return syncStremioWatchedState(rawId || imdb, "series", true, metaHint);
        }
        const stremioId = String(rawId || imdb || "").trim();
        const stremioCore = getStremioCoreTransport();
        if (!stremioId || !stremioCore || typeof stremioCore.dispatch !== "function") return false;
        try {
            const route = parseDetailRoute();
            if (route && (route.rawId === stremioId || (imdb && route.imdb === imdb)) && typeof stremioCore.getState === "function") {
                const md = await stremioCore.getState("meta_details").catch(() => null);
                const mdMeta = md?.metaItem?.content?.type === "Ready" ? md.metaItem.content.content : null;
                if (mdMeta && Array.isArray(mdMeta.videos)) {
                    for (let s = 1; s < targetSeason; s++) {
                        stremioCore.dispatch({
                            action: "MetaDetails",
                            args: { action: "MarkSeasonAsWatched", args: [s, true] },
                        });
                    }
                    for (const v of mdMeta.videos) {
                        if (Number(v?.season) === targetSeason && Number(v?.episode) >= 1 && Number(v?.episode) <= targetEpisode && v?.id) {
                            stremioCore.dispatch({
                                action: "MetaDetails",
                                args: { action: "MarkVideoAsWatched", args: [v, true] },
                            });
                        }
                    }
                }
            }
            return true;
        } catch {
            return false;
        }
    }

    async function traktMarkShowProgress(imdb, targetSeason, targetEpisode, watchedAt = "now", metaHint = null) {
        if (!isTraktConnected()) throw new Error("Connect Trakt first");
        const ids = buildTraktIdsPayload(imdb);
        if (!ids) throw new Error("Missing show ID");

        const unhideBody = JSON.stringify({ shows: [{ ids }] });
        await Promise.allSettled([
            traktFetch("/users/hidden/dropped/remove", { method: "POST", body: unhideBody }),
            traktFetch("/users/hidden/progress_watched/remove", { method: "POST", body: unhideBody }),
            traktFetch("/users/hidden/calendar/remove", { method: "POST", body: unhideBody }),
        ]);

        const seasons = await fetchShowSeasonsForPicker(imdb, metaHint?.rawId || imdb);
        const explicitWatchedAt = watchedAt && watchedAt !== "now" ? watchedAt : null;
        const seasonsPayload = [];
        let markedCount = 0;
        let totalAired = 0;

        for (const s of seasons) {
            totalAired += s.episodes.length;
            if (s.number > targetSeason) continue;
            const picked = [];
            for (const ep of s.episodes) {
                if (s.number < targetSeason || ep.number <= targetEpisode) {
                    const entry = { number: ep.number };
                    if (explicitWatchedAt) entry.watched_at = explicitWatchedAt;
                    picked.push(entry);
                }
            }
            if (picked.length) {
                seasonsPayload.push({ number: s.number, episodes: picked });
                markedCount += picked.length;
            }
        }

        if (!seasonsPayload.length) {
            throw new Error("No aired episodes found up to that point");
        }

        await traktFetch("/sync/history", {
            method: "POST",
            body: JSON.stringify({ shows: [{ ids, seasons: seasonsPayload }] }),
        });

        const completed = totalAired > 0 && markedCount >= totalAired;
        droppedShows.delete(imdb);
        hiddenShows.delete(imdb);
        saveDroppedShows();
        saveHiddenShows();

        const showObj = state.shows.find((x) => x.imdb === imdb);
        if (showObj) {
            showObj.dropped = false;
            showObj.airedEpisodes = Math.max(Number(showObj.airedEpisodes || 0), totalAired);
            showObj.watchedEpisodes = Math.max(Number(showObj.watchedEpisodes || 0), markedCount);
        }
        detailLiveStatusCache.set(imdb, {
            ts: Date.now(),
            dropped: false,
            watched: markedCount,
            aired: totalAired,
            completed,
        });

        void syncStremioPartialProgress(imdb, metaHint?.rawId || imdb, targetSeason, targetEpisode, completed, metaHint);
        render();
        syncDetailStatusButton();
        scheduleSoftRefresh(6000);
        return { markedCount, totalAired, completed };
    }

    async function traktMarkShowUnwatched(imdb, metaHint = null) {
        if (!isTraktConnected()) throw new Error("Connect Trakt first");
        const ids = buildTraktIdsPayload(imdb);
        if (!ids) throw new Error("Missing show ID");
        const body = JSON.stringify({ shows: [{ ids }] });
        await Promise.allSettled([
            traktFetch("/users/hidden/dropped/remove", { method: "POST", body }),
            traktFetch("/users/hidden/progress_watched/remove", { method: "POST", body }),
            traktFetch("/users/hidden/calendar/remove", { method: "POST", body }),
        ]);
        await traktFetch("/sync/history/remove", { method: "POST", body });

        droppedShows.delete(imdb);
        saveDroppedShows();
        const showObj = state.shows.find((x) => x.imdb === imdb);
        if (showObj) {
            showObj.dropped = false;
            showObj.watchedEpisodes = 0;
        }
        detailLiveStatusCache.set(imdb, {
            ts: Date.now(),
            dropped: false,
            watched: 0,
            aired: Number(showObj?.airedEpisodes || 0),
            completed: false,
        });
        void syncStremioWatchedState(metaHint?.rawId || imdb, "series", false, metaHint);
        render();
        syncDetailStatusButton();
        scheduleSoftRefresh(8000);
        return true;
    }

    async function traktToggleMovieWatched(imdb, markWatched, watchedAt = "now", metaHint = null) {
        if (!isTraktConnected()) throw new Error("Connect Trakt first");
        const ids = buildTraktIdsPayload(imdb);
        if (!ids) throw new Error("Missing movie ID");
        const endpoint = markWatched ? "/sync/history" : "/sync/history/remove";
        const movieEntry = { ids };
        if (markWatched && watchedAt && watchedAt !== "now") {
            movieEntry.watched_at = watchedAt;
        }
        await traktFetch(endpoint, {
            method: "POST",
            body: JSON.stringify({ movies: [movieEntry] }),
        });
        if (markWatched) state.watchedMoviesSet.add(imdb);
        else state.watchedMoviesSet.delete(imdb);
        const existingMv = state.movies.find((m) => m.imdb === imdb);
        if (existingMv) {
            existingMv.watched = Boolean(markWatched);
            existingMv.plays = markWatched ? Math.max(1, Number(existingMv.plays || 0)) : 0;
            if (markWatched) {
                if (!watchedAt || watchedAt === "now") {
                    existingMv.lastWatchedAt = new Date().toISOString();
                } else if (/^\d{4}-\d{2}-\d{2}T/.test(watchedAt)) {
                    existingMv.lastWatchedAt = watchedAt;
                }
            }
        }
        const prev = detailLiveStatusCache.get(imdb) || {};
        detailLiveStatusCache.set(imdb, {
            ...prev,
            ts: Date.now(),
            movieWatched: Boolean(markWatched),
        });
        void syncStremioWatchedState(metaHint?.rawId || imdb, "movie", Boolean(markWatched), metaHint);
        render();
        syncDetailStatusButton();
        scheduleSoftRefresh(2500);
        return true;
    }

    async function traktToggleWatchlist(imdb, type = "series", addToWatchlist = true) {
        if (!isTraktConnected()) throw new Error("Connect Trakt first");
        const ids = buildTraktIdsPayload(imdb);
        if (!ids) throw new Error("Missing title ID");
        const isMovie = type === "movie";
        const endpoint = addToWatchlist ? "/sync/watchlist" : "/sync/watchlist/remove";
        const payload = isMovie ? { movies: [{ ids }] } : { shows: [{ ids }] };
        await traktFetch(endpoint, {
            method: "POST",
            body: JSON.stringify(payload),
        });
        const wKey = `${isMovie ? "movie" : "series"}:${imdb}`;
        if (addToWatchlist) state.watchlistSet.add(wKey);
        else state.watchlistSet.delete(wKey);

        const prev = detailLiveStatusCache.get(imdb) || {};
        detailLiveStatusCache.set(imdb, {
            ...prev,
            ts: Date.now(),
            inWatchlist: Boolean(addToWatchlist),
        });

        if (!isMovie) {
            const showObj = state.shows.find((x) => x.imdb === imdb);
            if (showObj) {
                showObj.inWatchlist = Boolean(addToWatchlist);
            }
            if (addToWatchlist) {
                // Pull upcoming episodes from Trakt + Cinemeta into Upcoming Calendar
                scheduleSoftRefresh(2500);
            }
        }
        render();
        syncDetailStatusButton();
        return true;
    }

    function getCachedTraktTitleStatus(imdb, type = "series") {
        const isMovie = type === "movie";
        const live = detailLiveStatusCache.get(imdb);
        const inWatchlist = Boolean(
            (live && typeof live.inWatchlist === "boolean" ? live.inWatchlist : false) ||
            state.watchlistSet.has(`${isMovie ? "movie" : "series"}:${imdb}`) ||
            (!isMovie && state.shows.find((x) => x.imdb === imdb)?.inWatchlist)
        );
        if (isMovie) {
            const watched = live && typeof live.movieWatched === "boolean"
                ? live.movieWatched
                : state.watchedMoviesSet.has(imdb);
            if (watched) return { kind: "done", watched: true, inWatchlist, label: "Watched on Trakt" };
            if (inWatchlist) return { kind: "watchlist", watched: false, inWatchlist: true, label: "In Watchlist" };
            return { kind: "none", watched: false, inWatchlist: false, label: "Not watched" };
        }
        const s = state.shows.find((x) => x.imdb === imdb);
        const isDropped = Boolean(
            (live && typeof live.dropped === "boolean" ? live.dropped : false) ||
            s?.dropped ||
            droppedShows.has(imdb)
        );
        const watched = Number(live?.watched ?? s?.watchedEpisodes ?? 0);
        const aired = Number(live?.aired ?? s?.airedEpisodes ?? 0);
        const isDone = !isDropped && aired > 0 && watched >= aired;
        if (isDropped) return { kind: "dropped", dropped: true, inWatchlist, watched, aired, label: "Dropped on Trakt" };
        if (isDone) return { kind: "done", dropped: false, inWatchlist, watched, aired, label: `Completed · ${watched}/${aired}` };
        if (watched > 0) {
            const pct = aired > 0 ? Math.min(99, Math.round((watched / aired) * 100)) : 0;
            return {
                kind: "watching",
                dropped: false,
                inWatchlist,
                watched,
                aired,
                label: aired > 0 ? `Watching · ${watched}/${aired} (${pct}%)` : `Watching · ${watched} eps`,
            };
        }
        if (inWatchlist) {
            return { kind: "watchlist", dropped: false, inWatchlist: true, watched: 0, aired, label: "In Watchlist · Upcoming" };
        }
        return { kind: "none", dropped: false, inWatchlist: false, watched: 0, aired, label: "Not started on Trakt" };
    }

    async function fetchLiveTraktTitleStatus(imdb, type = "series", force = false) {
        if (!imdb || !isTraktConnected()) return getCachedTraktTitleStatus(imdb, type);
        const existing = detailLiveStatusCache.get(imdb);
        if (!force && existing && Date.now() - existing.ts < 60 * 1000) {
            return getCachedTraktTitleStatus(imdb, type);
        }
        try {
            if (type === "movie") {
                const [hist, wlMovies] = await Promise.all([
                    traktFetch(`/sync/history/movies/${encodeURIComponent(imdb)}?limit=1`).catch(() => []),
                    state.watchlistSet.size
                        ? Promise.resolve(null)
                        : traktFetch("/sync/watchlist/movies?limit=250").catch(() => []),
                ]);
                if (Array.isArray(wlMovies)) {
                    for (const item of wlMovies) {
                        const mid = item?.movie?.ids?.imdb;
                        if (mid) state.watchlistSet.add(`movie:${mid}`);
                    }
                }
                detailLiveStatusCache.set(imdb, {
                    ts: Date.now(),
                    movieWatched: Array.isArray(hist) && hist.length > 0,
                    inWatchlist: state.watchlistSet.has(`movie:${imdb}`),
                });
                return getCachedTraktTitleStatus(imdb, type);
            }
            const [prog, droppedList, hiddenList, wlShows] = await Promise.all([
                traktFetch(`/shows/${encodeURIComponent(imdb)}/progress/watched?hidden=false&specials=false&count_specials=false`).catch(() => null),
                traktFetch("/users/hidden/dropped?type=show&limit=100").catch(() => []),
                traktFetch("/users/hidden/progress_watched?type=show&limit=100").catch(() => []),
                state.watchlistSet.size
                    ? Promise.resolve(null)
                    : traktFetch("/sync/watchlist/shows?limit=250").catch(() => []),
            ]);
            if (Array.isArray(wlShows)) {
                for (const item of wlShows) {
                    const sid = item?.show?.ids?.imdb;
                    if (sid) state.watchlistSet.add(`series:${sid}`);
                }
            }
            const isDroppedOnTrakt = [...(Array.isArray(droppedList) ? droppedList : []), ...(Array.isArray(hiddenList) ? hiddenList : [])].some(
                (item) => item?.show?.ids?.imdb === imdb
            );
            if (isDroppedOnTrakt) droppedShows.add(imdb);
            else droppedShows.delete(imdb);
            saveDroppedShows();
            const watched = Number(prog?.completed ?? 0);
            const aired = Number(prog?.aired ?? 0);
            const inWl = state.watchlistSet.has(`series:${imdb}`);
            detailLiveStatusCache.set(imdb, {
                ts: Date.now(),
                dropped: isDroppedOnTrakt,
                inWatchlist: inWl,
                watched,
                aired,
                completed: !isDroppedOnTrakt && aired > 0 && watched >= aired,
            });
            const s = state.shows.find((x) => x.imdb === imdb);
            if (s) {
                s.dropped = isDroppedOnTrakt;
                s.inWatchlist = inWl;
                if (aired > 0) s.airedEpisodes = aired;
                if (watched >= 0) s.watchedEpisodes = watched;
            }
        } catch {}
        return getCachedTraktTitleStatus(imdb, type);
    }

    // -------------------- Trakt Episode & Show Comments + Media Parser --------------------
    const resolvedMediaCache = new Map(); // pageUrl -> direct media url or ""

    function isVideoMediaUrl(url) {
        return /\.(?:mp4|webm)(?:[?#]|$)/i.test(String(url || ""));
    }

    function normalizeMediaCandidate(rawUrl) {
        if (!rawUrl) return null;
        let u = String(rawUrl).trim().replace(/^<|>$/g, "").replace(/[).,;!?]+$/, "");
        if (!/^https?:\/\//i.test(u)) return null;

        // Imgur .gifv -> .mp4
        if (/^https?:\/\/i\.imgur\.com\/[^/?#]+\.gifv(?:[?#].*)?$/i.test(u)) {
            return { url: u.replace(/\.gifv([?#].*)?$/i, ".mp4"), needsResolve: false };
        }

        // Giphy page or embed URLs -> direct GIF
        const giphyPage = u.match(
            /^https?:\/\/(?:www\.)?giphy\.com\/(?:gifs|embed)\/(?:[^/?#]*-)?([A-Za-z0-9]+)(?:[/?#].*)?$/i
        );
        if (giphyPage) {
            return { url: `https://media.giphy.com/media/${giphyPage[1]}/giphy.gif`, needsResolve: false };
        }

        // Page URLs that need OpenGraph resolution (Tenor view, Klipy page, gph.is, imgur page)
        if (
            /^https?:\/\/(?:www\.)?(?:tenor\.com\/view\/|klipy\.com\/gifs\/|gph\.is\/|imgur\.com\/(?!a\/|gallery\/)[A-Za-z0-9]+(?:[/?#]|$))/i.test(
                u
            )
        ) {
            const cached = resolvedMediaCache.get(u);
            if (cached) return { url: cached, needsResolve: false };
            return { url: u, needsResolve: true };
        }

        return { url: u, needsResolve: false };
    }

    async function resolveExternalMediaPage(pageUrl) {
        if (resolvedMediaCache.has(pageUrl)) return resolvedMediaCache.get(pageUrl);
        try {
            const resp = await fetch(pageUrl, { method: "GET", credentials: "omit" });
            if (!resp.ok) {
                resolvedMediaCache.set(pageUrl, "");
                return "";
            }
            const ct = String(resp.headers.get("content-type") || "");
            if (/^(?:image|video)\//i.test(ct)) {
                resolvedMediaCache.set(pageUrl, resp.url || pageUrl);
                return resp.url || pageUrl;
            }
            const html = await resp.text();
            // Look for og:image / twitter:image / contentUrl (prefer .gif / .webp / .mp4)
            const patterns = [
                /<meta[^>]+property=["']og:image(?::secure_url)?["'][^>]+content=["'](https?:\/\/[^"']+)["']/i,
                /<meta[^>]+content=["'](https?:\/\/[^"']+)["'][^>]+property=["']og:image(?::secure_url)?["']/i,
                /<meta[^>]+name=["']twitter:image["'][^>]+content=["'](https?:\/\/[^"']+)["']/i,
                /<meta[^>]+content=["'](https?:\/\/[^"']+)["'][^>]+name=["']twitter:image["']/i,
                /"contentUrl"\s*:\s*"(https?:\/\/[^"]+)"/i,
            ];
            for (const re of patterns) {
                const m = html.match(re);
                if (m && m[1]) {
                    const resolved = m[1].replace(/&amp;/g, "&").replace(/\\\//g, "/");
                    resolvedMediaCache.set(pageUrl, resolved);
                    return resolved;
                }
            }
        } catch {}
        resolvedMediaCache.set(pageUrl, "");
        return "";
    }

    function hydratePendingCurtainMedia(rootEl) {
        if (!rootEl) return;
        const nodes = rootEl.querySelectorAll("[data-resolve-media]");
        nodes.forEach((node) => {
            const pageUrl = node.getAttribute("data-resolve-media");
            if (!pageUrl || node.dataset.resolving === "1") return;
            node.dataset.resolving = "1";
            resolveExternalMediaPage(pageUrl).then((directUrl) => {
                if (!node.isConnected) return;
                if (!directUrl) {
                    node.remove();
                    return;
                }
                if (isVideoMediaUrl(directUrl)) {
                    const vid = document.createElement("video");
                    vid.className = "c-media-video";
                    vid.src = directUrl;
                    vid.autoplay = true;
                    vid.loop = true;
                    vid.muted = true;
                    vid.playsInline = true;
                    vid.setAttribute("data-zoom-video", directUrl);
                    node.replaceWith(vid);
                } else {
                    const img = document.createElement("img");
                    img.className = "c-media-img";
                    img.src = directUrl;
                    img.referrerPolicy = "no-referrer";
                    img.loading = "lazy";
                    img.decoding = "async";
                    img.alt = "";
                    img.setAttribute("data-zoom-img", directUrl);
                    img.onerror = () => img.remove();
                    node.replaceWith(img);
                }
            });
        });
    }

    function parseTraktCommentBody(rawText, commentObj = null) {
        let text = String(rawText || "");
        const media = [];
        const seenUrls = new Set();

        const addMedia = (rawUrl) => {
            const cand = normalizeMediaCandidate(rawUrl);
            if (!cand || seenUrls.has(cand.url)) return;
            seenUrls.add(cand.url);
            media.push(cand);
        };

        // 0. Native Trakt API GIF / media fields (Trakt's official Klipy GIF picker stores it in comment.gif.url!)
        if (commentObj && typeof commentObj === "object") {
            if (commentObj.gif) {
                if (typeof commentObj.gif === "string") addMedia(commentObj.gif);
                else if (commentObj.gif.url) addMedia(commentObj.gif.url);
                else if (commentObj.gif.gif?.url) addMedia(commentObj.gif.gif.url);
            }
            if (Array.isArray(commentObj.gifs)) {
                for (const g of commentObj.gifs) addMedia(typeof g === "string" ? g : g?.url);
            }
            if (Array.isArray(commentObj.images)) {
                for (const im of commentObj.images) addMedia(typeof im === "string" ? im : im?.url || im?.full);
            }
            if (Array.isArray(commentObj.attachments)) {
                for (const at of commentObj.attachments) addMedia(typeof at === "string" ? at : at?.url);
            }
        }

        // 1. Linked Markdown images: [![alt](imgUrl)](linkUrl)
        text = text.replace(
            /\[!\[[^\]]*\]\(\s*<?(https?:\/\/[^\s)>]+)>?(?:\s+["'][^"']*["'])?\s*\)\]\(\s*https?:\/\/[^\s)]+\s*\)/gi,
            (_, url) => {
                addMedia(url);
                return "";
            }
        );

        // 2. Markdown images: ![alt](url) or ![alt](<url>) or ![alt](url "title")
        text = text.replace(
            /!\[[^\]]*\]\(\s*<?(https?:\/\/[^\s)>]+)>?(?:\s+["'][^"']*["'])?\s*\)/gi,
            (_, url) => {
                addMedia(url);
                return "";
            }
        );

        // 3. HTML <img src="..."> and <video src="...">
        text = text.replace(/<(?:img|video)[^>]+src=["'](https?:\/\/[^"']+)["'][^>]*>/gi, (_, url) => {
            addMedia(url);
            return "";
        });

        // 4. BBCode [img]url[/img]
        text = text.replace(/\[img\](https?:\/\/[^\s[\]]+)\[\/img\]/gi, (_, url) => {
            addMedia(url);
            return "";
        });

        // 5. Markdown links pointing directly to image/GIF hosts: [label](url)
        const mediaUrlPattern =
            /^(?:https?:\/\/(?:(?:www\.)?giphy\.com\/(?:gifs|embed)\/[^\s<>()]+|(?:media\d*|i)\.giphy\.com\/[^\s<>()]+|gph\.is\/[^\s<>()]+|static\.klipy\.com\/[^\s<>()]+|(?:www\.)?klipy\.com\/gifs\/[^\s<>()]+|(?:media\d*|c)\.tenor\.com\/[^\s<>()]+|(?:www\.)?tenor\.com\/view\/[^\s<>()]+|i\.imgur\.com\/[^\s<>()]+|(?:www\.)?imgur\.com\/(?!a\/|gallery\/)[A-Za-z0-9]+(?:[/?#][^\s<>()]*)?|i\.ibb\.co\/[^\s<>()]+|i\.postimg\.cc\/[^\s<>()]+|pbs\.twimg\.com\/media\/[^\s<>()]+|(?:i|preview)\.redd\.it\/[^\s<>()]+|image\.tmdb\.org\/t\/p\/[^\s<>()]+|(?:walter(?:-r2)?|images)\.trakt\.tv\/[^\s<>()]+|(?:cdn\.discordapp\.com|media\.discordapp\.net)\/attachments\/[^\s<>()]+|[^\s<>()]+\.(?:gif|gifv|jpe?g|png|webp|avif|mp4|webm)(?:\?[^\s<>()]*)?))$/i;

        text = text.replace(/\[([^\]]+)\]\(\s*<?(https?:\/\/[^\s)>]+)>?(?:\s+["'][^"']*["'])?\s*\)/gi, (full, label, url) => {
            if (mediaUrlPattern.test(url)) {
                addMedia(url);
                return "";
            }
            return full;
        });

        // 6. Bare image / GIF / Klipy / Giphy / Tenor / Imgur / Reddit / TMDB / Discord URLs
        text = text.replace(
            /https?:\/\/(?:(?:www\.)?giphy\.com\/(?:gifs|embed)\/[^\s<>()]+|(?:media\d*|i)\.giphy\.com\/[^\s<>()]+|gph\.is\/[^\s<>()]+|static\.klipy\.com\/[^\s<>()]+|(?:www\.)?klipy\.com\/gifs\/[^\s<>()]+|(?:media\d*|c)\.tenor\.com\/[^\s<>()]+|(?:www\.)?tenor\.com\/view\/[^\s<>()]+|i\.imgur\.com\/[^\s<>()]+|(?:www\.)?imgur\.com\/(?!a\/|gallery\/)[A-Za-z0-9]+(?:[/?#][^\s<>()]*)?|i\.ibb\.co\/[^\s<>()]+|i\.postimg\.cc\/[^\s<>()]+|pbs\.twimg\.com\/media\/[^\s<>()]+|(?:i|preview)\.redd\.it\/[^\s<>()]+|image\.tmdb\.org\/t\/p\/[^\s<>()]+|(?:walter(?:-r2)?|images)\.trakt\.tv\/[^\s<>()]+|(?:cdn\.discordapp\.com|media\.discordapp\.net)\/attachments\/[^\s<>()]+|[^\s<>()]+\.(?:gif|gifv|jpe?g|png|webp|avif|mp4|webm)(?:\?[^\s<>()]*)?)/gi,
            (match) => {
                addMedia(match);
                return "";
            }
        );

        // Escape remaining text safely, then apply clean formatting & inline [spoiler] pills
        let html = escapeHtml(text.trim());
        html = html.replace(/\[spoiler\]([\s\S]*?)\[\/spoiler\]/gi, (_, inner) => {
            return `<span class="c-inline-spoiler" data-reveal-inline="1" title="Click to reveal spoiler">${inner}</span>`;
        });
        html = html.replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/gi, (_, label, href) => {
            return `<a class="c-ext-link" href="${href}" data-open-ext="${href}">${label}</a>`;
        });
        html = html.replace(/(?:^|\n)&gt;\s?([^\n]+)/g, (_, q) => `\n<blockquote class="c-quote">${q}</blockquote>`);
        html = html.replace(/\*\*([^*\n]+)\*\*/g, "<strong>$1</strong>");
        html = html.replace(/(^|[^*])\*([^*\n]+)\*(?!\*)/g, "$1<em>$2</em>");
        html = html.replace(/\n{3,}/g, "\n\n").replace(/\n/g, "<br>");
        html = html.replace(/^(?:<br>)+|(?:<br>)+$/g, "");

        return { html, media };
    }

    function formatTimeAgo(isoStr) {
        if (!isoStr) return "";
        const dt = new Date(isoStr);
        if (Number.isNaN(dt.getTime())) return "";
        const sec = Math.max(0, Math.floor((Date.now() - dt.getTime()) / 1000));
        if (sec < 60) return "just now";
        if (sec < 3600) return `${Math.floor(sec / 60)}m ago`;
        if (sec < 86400) return `${Math.floor(sec / 3600)}h ago`;
        const days = Math.floor(sec / 86400);
        if (days < 30) return `${days}d ago`;
        if (days < 365) return `${Math.floor(days / 30)}mo ago`;
        return `${Math.floor(days / 365)}y ago`;
    }

    function getCommentCacheKey(ep, scope, sort) {
        return scope === "show"
            ? `show:${ep.imdb}:${sort}`
            : `ep:${ep.imdb}:${ep.season}:${ep.episode}:${sort}`;
    }

    async function loadEpisodeComments(ep, scope = "episode", sort = "likes") {
        const key = getCommentCacheKey(ep, scope, sort);
        const cached = commentsCache.get(key);
        if (cached && !cached.loading && Date.now() - cached.ts < 5 * 60 * 1000) {
            return cached;
        }

        const entry = { ts: Date.now(), comments: [], epInfo: cached?.epInfo || null, loading: true, error: "" };
        commentsCache.set(key, entry);
        updateCurtainDOM(ep.key);

        try {
            const commentsPath =
                scope === "show"
                    ? `/shows/${encodeURIComponent(ep.imdb)}/comments/${sort}?extended=full,images&limit=25`
                    : `/shows/${encodeURIComponent(ep.imdb)}/seasons/${ep.season}/episodes/${ep.episode}/comments/${sort}?extended=full,images&limit=25`;

            const epInfoPromise =
                !entry.epInfo
                    ? traktFetch(`/shows/${encodeURIComponent(ep.imdb)}/seasons/${ep.season}/episodes/${ep.episode}?extended=full`).catch(() => null)
                    : Promise.resolve(entry.epInfo);

            const [commentsRaw, epInfo] = await Promise.all([
                traktFetch(commentsPath).catch((err) => {
                    if (/\b404\b/.test(String(err?.message || ""))) return [];
                    throw err;
                }),
                epInfoPromise,
            ]);

            entry.comments = Array.isArray(commentsRaw) ? commentsRaw : [];
            entry.epInfo = epInfo;
            entry.loading = false;
            entry.ts = Date.now();
        } catch (err) {
            entry.loading = false;
            entry.error = err?.message || "Could not load Trakt comments";
        }

        commentsCache.set(key, entry);
        updateCurtainDOM(ep.key);
        return entry;
    }

    function isReallyWatchedStremioItem(it) {
        if (!it || it.removed || it.temp) return false;
        const st = it.state || {};
        const dur = Number(st.duration || 0);
        const off = Number(st.timeOffset || 0);
        if (it.type === "series") {
            // Strictly require real completion (never treat an empty/zeroed state.watched bitfield from a quick preview as watched)
            if (Number(st.timesWatched || 0) >= 1) return true;
            if (Number(st.flaggedWatched || 0) >= 1) return true;
            if (dur >= 300 && off / dur >= 0.85) return true;
            return false;
        }
        if (it.type === "movie") {
            // Movie: must be explicitly marked watched or >= 85% through a real-length movie (>= 10 min)
            if (Number(st.timesWatched || 0) >= 1) return true;
            if (Number(st.flaggedWatched || 0) >= 1) return true;
            if (dur >= 600 && off / dur >= 0.85) return true;
            return false;
        }
        return false;
    }

    // -------------------- Stremio Library + Cinemeta Fetcher --------------------
    async function fetchStremioLibrarySeries() {
        const profile = getStremioProfile();
        const authKey = profile?.auth?.key;
        let items = [];

        if (authKey) {
            try {
                const resp = await fetch(`${STREMIO_API}/datastoreGet`, {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ authKey, collection: "libraryItem", all: true }),
                });
                if (resp.ok) {
                    const data = await resp.json();
                    if (Array.isArray(data?.result)) items = data.result;
                }
            } catch (err) {
                console.warn("[TVTimeCalendar] Stremio datastoreGet error:", err);
            }
        }

        if (items.length === 0) {
            const recent = readJSON("library_recent", null);
            if (recent && recent.items && typeof recent.items === "object") {
                items = Object.values(recent.items);
            }
        }

        const seriesMap = new Map();
        for (const it of items) {
            if (!isReallyWatchedStremioItem(it)) continue;
            if (it.type !== "series") continue;
            const id = String(it._id || it.id || "");
            if (!id.startsWith("tt")) continue;
            seriesMap.set(id, {
                imdb: id,
                name: it.name || id,
                poster: it.poster || `https://images.metahub.space/poster/small/${id}/img`,
                background: `https://images.metahub.space/background/medium/${id}/img`,
                mtime: it._mtime || "",
            });
        }

        return Array.from(seriesMap.values())
            .sort((a, b) => String(b.mtime).localeCompare(String(a.mtime)))
            .slice(0, 200);
    }

    async function fetchCinemetaCalendar(imdbIds, force = false) {
        if (!imdbIds.length) return [];
        const cacheKey = imdbIds.slice().sort().join(",");
        if (!force && cinemetaCache.key === cacheKey && Date.now() - cinemetaCache.ts < 10 * 60 * 1000) {
            return cinemetaCache.metas;
        }

        const batchSize = 35;
        const batches = [];
        for (let i = 0; i < imdbIds.length; i += batchSize) {
            batches.push(imdbIds.slice(i, i + batchSize));
        }

        const results = await Promise.all(
            batches.map(async (batch) => {
                try {
                    const url = `${CINEMETA_BASE}/catalog/series/calendar-videos/calendarVideosIds=${encodeURIComponent(batch.join(","))}.json`;
                    const resp = await fetch(url);
                    if (!resp.ok) return [];
                    const data = await resp.json();
                    return Array.isArray(data?.metasDetailed) ? data.metasDetailed : [];
                } catch {
                    return [];
                }
            })
        );

        const metas = results.flat();
        cinemetaCache.ts = Date.now();
        cinemetaCache.key = cacheKey;
        cinemetaCache.metas = metas;
        return metas;
    }

    async function fetchStremioAllData(force = false) {
        const seriesList = await fetchStremioLibrarySeries();
        if (!seriesList.length) return { episodes: [], shows: [] };

        const ids = seriesList.map((s) => s.imdb);
        const metas = await fetchCinemetaCalendar(ids, force);
        const metaById = new Map(metas.map((m) => [m.id, m]));

        const episodes = [];
        const shows = seriesList.map((s) => {
            const meta = metaById.get(s.imdb);
            return {
                ...s,
                name: meta?.name || s.name,
                poster: meta?.poster || s.poster,
                background: meta?.background || s.background,
                status: meta?.status || s.status || "",
            };
        });

        for (const meta of metas) {
            if (!meta || !meta.id || !Array.isArray(meta.videos)) continue;
            const imdb = meta.id;
            for (const v of meta.videos) {
                const rawDate = v.released || v.firstAired;
                if (!rawDate) continue;
                const airDate = new Date(rawDate);
                if (Number.isNaN(airDate.getTime())) continue;

                const season = Number(v.season ?? 0);
                const episode = Number(v.episode ?? v.number ?? 0);
                const key = `${imdb}:${season}:${episode}`;

                episodes.push({
                    key,
                    type: "series",
                    imdb,
                    showName: meta.name || imdb,
                    season,
                    episode,
                    episodeTitle: v.name || v.title || `Episode ${episode}`,
                    overview: v.overview || "",
                    runtime: 0,
                    network: "",
                    airDate,
                    poster: meta.poster || `https://images.metahub.space/poster/small/${imdb}/img`,
                    background: meta.background || `https://images.metahub.space/background/medium/${imdb}/img`,
                    thumbnail: v.thumbnail || `https://episodes.metahub.space/${imdb}/${season}/${episode}/w780.jpg`,
                    deepLink: `#/detail/series/${imdb}/${imdb}:${season}:${episode}`,
                    showLink: `#/detail/series/${imdb}`,
                    watched: localWatched.has(key),
                });
            }
        }

        return { episodes, shows };
    }

    // -------------------- Unified Load & Merge --------------------
    async function loadCalendarData(force = false) {
        if (state.loading) return;
        if (!force && state.lastFetchedAt && Date.now() - state.lastFetchedAt < 3 * 60 * 1000 && state.episodes.length > 0) {
            render();
            return;
        }

        state.loading = true;
        state.error = "";
        render();

        try {
            // Ensure Stremio cloud vault restore runs BEFORE fetching Trakt data on fresh installs/Beta
            if (!isTraktConnected()) {
                await syncTraktCloudVault(false).catch(() => {});
            } else {
                void syncTraktCloudVault(false).catch(() => {});
            }
            let traktErr = null;
            const [stremioRes, traktRes] = await Promise.all([
                fetchStremioAllData(force).catch((err) => {
                    console.warn("[TVTimeCalendar] Stremio load failed:", err);
                    return { episodes: [], shows: [] };
                }),
                fetchTraktAllData().catch((err) => {
                    traktErr = err;
                    console.warn("[TVTimeCalendar] Trakt load failed:", err);
                    return null;
                }),
            ]);

            // Never wipe already-loaded Trakt shows/stats if Trakt temporarily failed (e.g. HTTP 429 rate limit)
            if (traktErr && !traktRes) {
                state.error = traktErr?.message || "Trakt temporarily unavailable — try refreshing shortly.";
                if (state.shows.length > 0) {
                    showToast(state.error, "error");
                    return;
                }
            }

            const safeTraktRes = traktRes || { episodes: [], shows: [], watchedSet: new Set(), watchlistSet: new Set(), statsData: null, traktDroppedSet: new Set(), watchedMovies: [] };
            state.traktWatchedSet = safeTraktRes.watchedSet || new Set();
            if (safeTraktRes.watchlistSet instanceof Set && safeTraktRes.watchlistSet.size) {
                state.watchlistSet = safeTraktRes.watchlistSet;
            }
            state.stats = safeTraktRes.statsData || state.stats || null;

            const epMap = new Map();
            for (const ep of stremioRes.episodes) {
                ep.watched = state.traktWatchedSet.has(ep.key) || localWatched.has(ep.key);
                epMap.set(ep.key, ep);
            }
            for (const ep of safeTraktRes.episodes) {
                const existing = epMap.get(ep.key);
                if (existing) {
                    existing.airDate = ep.airDate;
                    if (ep.network) existing.network = ep.network;
                    if (ep.runtime) existing.runtime = ep.runtime;
                    if (ep.overview) existing.overview = ep.overview;
                    if (ep.episodeTitle && ep.episodeTitle !== `Episode ${ep.episode}`) {
                        existing.episodeTitle = ep.episodeTitle;
                    }
                    existing.watched = existing.watched || ep.watched;
                } else {
                    epMap.set(ep.key, ep);
                }
            }

            // Also fetch future episode dates from Cinemeta for Trakt Watchlisted shows (covers unreleased shows > 180 days out!)
            const stremioImdbSet = new Set(stremioRes.shows.map((s) => s.imdb));
            const extraWlIds = safeTraktRes.shows
                .filter((s) => s.inWatchlist && s.imdb && /^tt\d+$/i.test(s.imdb) && !stremioImdbSet.has(s.imdb))
                .map((s) => s.imdb);
            if (extraWlIds.length) {
                const wlMetas = await fetchCinemetaCalendar(extraWlIds, force).catch(() => []);
                for (const meta of wlMetas) {
                    if (!meta || !meta.id || !Array.isArray(meta.videos)) continue;
                    const imdb = meta.id;
                    for (const v of meta.videos) {
                        const rawDate = v.released || v.firstAired;
                        if (!rawDate) continue;
                        const airDate = new Date(rawDate);
                        if (Number.isNaN(airDate.getTime())) continue;
                        const season = Number(v.season ?? 0);
                        const episode = Number(v.episode ?? v.number ?? 0);
                        if (season === 0) continue;
                        const key = `${imdb}:${season}:${episode}`;
                        if (epMap.has(key)) continue;
                        epMap.set(key, {
                            key,
                            type: "series",
                            imdb,
                            showName: meta.name || imdb,
                            season,
                            episode,
                            episodeTitle: v.name || v.title || `Episode ${episode}`,
                            overview: v.overview || "",
                            runtime: 0,
                            network: "",
                            airDate,
                            poster: meta.poster || `https://images.metahub.space/poster/small/${imdb}/img`,
                            background: meta.background || `https://images.metahub.space/background/medium/${imdb}/img`,
                            thumbnail: v.thumbnail || `https://episodes.metahub.space/${imdb}/${season}/${episode}/w780.jpg`,
                            deepLink: `#/detail/series/${imdb}/${imdb}:${season}:${episode}`,
                            showLink: `#/detail/series/${imdb}`,
                            watched: state.traktWatchedSet.has(key) || localWatched.has(key),
                        });
                    }
                }
            }

            const showsMap = new Map();
            for (const s of stremioRes.shows) {
                showsMap.set(s.imdb, s);
            }
            for (const s of safeTraktRes.shows) {
                const existing = showsMap.get(s.imdb);
                if (existing) {
                    if (s.network) existing.network = s.network;
                    if (s.status) existing.status = s.status;
                    if (s.watchedEpisodes) existing.watchedEpisodes = s.watchedEpisodes;
                    if (s.airedEpisodes) existing.airedEpisodes = s.airedEpisodes;
                    if (s.firstWatchedAt) existing.firstWatchedAt = s.firstWatchedAt;
                    if (s.lastWatchedAt) existing.lastWatchedAt = s.lastWatchedAt;
                } else {
                    showsMap.set(s.imdb, s);
                }
            }

            const allEpisodes = Array.from(epMap.values());
            const startOfTodayMs = startOfLocalDay(new Date()).getTime();

            const nextByShow = new Map();
            const lastAirByShow = new Map();
            for (const ep of allEpisodes) {
                if (ep.type !== "series") continue;
                if (ep.season === 0) continue;
                if (ep.airDate.getTime() < startOfTodayMs) {
                    const previous = lastAirByShow.get(ep.imdb);
                    if (!previous || ep.airDate > previous) lastAirByShow.set(ep.imdb, ep.airDate);
                }
                if (ep.watched) continue;
                if (ep.airDate.getTime() < startOfTodayMs) continue;
                const prev = nextByShow.get(ep.imdb);
                if (!prev || ep.airDate.getTime() < prev.airDate.getTime()) {
                    nextByShow.set(ep.imdb, ep);
                }
            }

            const traktDroppedSet = safeTraktRes.traktDroppedSet instanceof Set ? safeTraktRes.traktDroppedSet : new Set();
            const allShows = Array.from(showsMap.values()).map((s) => ({
                ...s,
                dropped: droppedShows.has(s.imdb) || traktDroppedSet.has(s.imdb),
                nextEpisode: nextByShow.get(s.imdb) || null,
                lastAirDate: lastAirByShow.get(s.imdb) || null,
            }));

            allShows.sort((a, b) => {
                const aNext = a.nextEpisode ? a.nextEpisode.airDate.getTime() : Infinity;
                const bNext = b.nextEpisode ? b.nextEpisode.airDate.getTime() : Infinity;
                if (aNext !== bNext) return aNext - bNext;
                return a.name.localeCompare(b.name);
            });

            state.episodes = allEpisodes;
            state.shows = allShows;

            // Build deduplicated catalog of genuinely watched shows + movies for the custom list picker + My Shows movies
            const catMap = new Map();
            const watchedMoviesSet = new Set();
            const moviesMap = new Map();
            for (const s of allShows) {
                if (!s?.imdb) continue;
                if (isTraktConnected() && Number(s.watchedEpisodes || 0) < 1) continue;
                catMap.set(`series:${s.imdb}`, {
                    imdb: s.imdb,
                    type: "series",
                    title: s.name || s.imdb,
                    year: "",
                    poster: s.poster || `https://images.metahub.space/poster/small/${s.imdb}/img`,
                });
            }
            if (Array.isArray(safeTraktRes.watchedMovies)) {
                for (const entry of safeTraktRes.watchedMovies) {
                    const mv = entry?.movie;
                    const imdb = mv?.ids?.imdb;
                    if (!imdb) continue;
                    const plays = Number(entry.plays || 0);
                    const isWatched = plays > 0;
                    const inWl = state.watchlistSet.has(`movie:${imdb}`);
                    if (isWatched) watchedMoviesSet.add(imdb);
                    const prevMv = moviesMap.get(imdb);
                    moviesMap.set(imdb, {
                        imdb,
                        type: "movie",
                        name: mv.title || prevMv?.name || imdb,
                        year: mv.year ? String(mv.year) : prevMv?.year || "",
                        poster: `https://images.metahub.space/poster/small/${imdb}/img`,
                        watched: Boolean(prevMv?.watched || isWatched),
                        inWatchlist: Boolean(prevMv?.inWatchlist || inWl),
                        plays: Math.max(Number(prevMv?.plays || 0), plays),
                        lastWatchedAt: entry.last_watched_at || prevMv?.lastWatchedAt || "",
                        firstWatchedAt: entry.last_watched_at || prevMv?.firstWatchedAt || "",
                    });
                    if (isTraktConnected() && plays <= 0) continue;
                    catMap.set(`movie:${imdb}`, {
                        imdb,
                        type: "movie",
                        title: mv.title || imdb,
                        year: mv.year ? String(mv.year) : "",
                        poster: `https://images.metahub.space/poster/small/${imdb}/img`,
                    });
                }
            }
            state.movies = Array.from(moviesMap.values());
            const libRecent = readJSON("library_recent", null);
            const libItems = Array.isArray(libRecent?.items)
                ? libRecent.items
                : libRecent?.items && typeof libRecent.items === "object"
                  ? Object.values(libRecent.items)
                  : [];
            for (const it of libItems) {
                if (!isReallyWatchedStremioItem(it)) continue;
                const imdb = it?._id;
                if (!imdb || !/^tt\d+$/i.test(imdb)) continue;
                const type = it.type === "movie" ? "movie" : it.type === "series" ? "series" : "";
                if (!type) continue;
                if (type === "movie") watchedMoviesSet.add(imdb);
                const k = `${type}:${imdb}`;
                if (catMap.has(k)) continue;
                catMap.set(k, {
                    imdb,
                    type,
                    title: it.name || imdb,
                    year: it.year ? String(it.year) : "",
                    poster: it.poster || `https://images.metahub.space/poster/small/${imdb}/img`,
                });
            }
            state.watchedMoviesSet = watchedMoviesSet;
            state.watchedCatalog = Array.from(catMap.values()).sort((a, b) => a.title.localeCompare(b.title));

            state.watchHistoryAt = 0;
            state.lastFetchedAt = Date.now();
            notifySnapshotUpdated();
        } catch (err) {
            state.error = err?.message || "Failed to load schedule";
        } finally {
            state.loading = false;
            render();
            if (prefs.tab === "shows" && prefs.showSort.startsWith("first-")) void loadFullShowWatchHistory();
        }
    }

    // -------------------- Filtering & Grouping (ALL Upcoming Days, Zero Empty Days) --------------------
    function getFilteredEpisodes(mode, episodes = state.episodes, query = state.searchQuery, ignoreHidden = false) {
        const now = new Date();
        const todayStart = startOfLocalDay(now).getTime();
        const pastCutoff = todayStart - TRAKT_RECENT_DAYS * 86400000;
        const q = query.trim().toLowerCase();

        const list = episodes.filter((ep) => {
            if (!ignoreHidden && hiddenShows.has(ep.imdb)) return false;
            if (ep.type !== "series") return false;
            if (ep.season === 0) return false; // Always hide specials (S0)

            if (q) {
                const hay = `${ep.showName} ${ep.episodeTitle} s${pad2(ep.season)}e${pad2(ep.episode)}`.toLowerCase();
                if (!hay.includes(q)) return false;
            }

            const ts = ep.airDate.getTime();
            if (mode === "upcoming") {
                // Never hide an unreleased future episode; only filter watched once aired
                if (ep.watched && ts <= now.getTime()) return false;
                return ts >= todayStart; // ALL future episodes — no day limit!
            }
            if (mode === "recent") {
                if (ep.watched) return false; // Always unwatched only
                return ts < now.getTime() && ts >= pastCutoff;
            }
            return !ep.watched;
        });

        list.sort((a, b) =>
            mode === "recent"
                ? b.airDate.getTime() - a.airDate.getTime()
                : a.airDate.getTime() - b.airDate.getTime()
        );

        return list;
    }

    function groupEpisodesByDay(episodes) {
        const map = new Map();
        for (const ep of episodes) {
            const ymd = toLocalYMD(ep.airDate);
            if (!map.has(ymd)) map.set(ymd, []);
            map.get(ymd).push(ep);
        }
        return Array.from(map.entries()).map(([ymd, items]) => ({ ymd, items }));
    }

    // -------------------- Trakt PKCE OAuth Flow --------------------
    function base64UrlEncode(bytes) {
        let bin = "";
        for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
        return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
    }

    async function generatePkcePair() {
        const rand = new Uint8Array(32);
        crypto.getRandomValues(rand);
        const codeVerifier = base64UrlEncode(rand);
        const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(codeVerifier));
        const codeChallenge = base64UrlEncode(new Uint8Array(digest));
        return { codeVerifier, codeChallenge };
    }

    function extractAuthCode(rawInput) {
        const raw = String(rawInput || "").trim();
        if (!raw) return "";
        try {
            if (/^https?:\/\//i.test(raw)) {
                const u = new URL(raw);
                const c = u.searchParams.get("code");
                if (c) return c.trim();
            }
        } catch {}
        const m = raw.match(/[?&]code=([^&#\s]+)/i);
        if (m && m[1]) return decodeURIComponent(m[1]).trim();
        return raw;
    }

    let devicePollTimer = null;

    function clearPkceFlow() {
        if (devicePollTimer) {
            clearTimeout(devicePollTimer);
            devicePollTimer = null;
        }
        state.traktAuthFlow = null;
    }

    async function connectTraktQuick(onConnected) {
        if (isTraktConnected()) {
            onConnected?.();
            return true;
        }
        // Try silent restore from Stremio cloud first before opening the browser.
        const restored = await syncTraktCloudVault(true).catch(() => false);
        if (restored && isTraktConnected()) {
            if (isCalendarRoute()) loadCalendarData(true);
            onConnected?.();
            return true;
        }
        await startTraktDeviceAuth(onConnected);
        return isTraktConnected();
    }

    async function startTraktDeviceAuth(onConnected) {
        clearPkceFlow();
        const cid = String(DEFAULT_TRAKT_CLIENT_ID).trim();
        state.showTraktModal = true;
        if (!isCalendarRoute()) location.hash = "#/calendar";
        state.traktAuthFlow = {
            step: "device_loading",
            error: "",
        };
        render();

        try {
            const resp = await fetch(`${TRAKT_API}/oauth/device/code`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ client_id: cid }),
            });
            if (!resp.ok) {
                throw new Error(`Trakt HTTP ${resp.status}`);
            }
            const data = await resp.json();
            const deviceCode = String(data?.device_code || "").trim();
            const userCode = String(data?.user_code || "").trim();
            const verificationUrl = String(data?.verification_url || `${TRAKT_AUTH}/activate`).trim();
            const intervalSec = Math.max(4, Number(data?.interval) || 5);
            const expiresAt = Date.now() + (Number(data?.expires_in) || 600) * 1000;
            if (!deviceCode || !userCode) throw new Error("Missing device code from Trakt");

            let copied = false;
            try {
                await copyText(userCode);
                copied = true;
            } catch {}

            const flow = {
                step: "device_pending",
                deviceCode,
                userCode,
                verificationUrl,
                intervalMs: intervalSec * 1000,
                expiresAt,
                copied,
                error: "",
            };
            state.traktAuthFlow = flow;
            render();
            openExternalUrl(verificationUrl);

            const pollOnce = async () => {
                if (state.traktAuthFlow !== flow) return;
                if (Date.now() >= flow.expiresAt) {
                    flow.step = "idle";
                    flow.error = "Activation code expired. Click Sign in with Trakt to try again.";
                    render();
                    return;
                }
                try {
                    const tokResp = await fetch(`${TRAKT_API}/oauth/device/token`, {
                        method: "POST",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({ code: flow.deviceCode, client_id: cid }),
                    });
                    if (state.traktAuthFlow !== flow) return;

                    if (tokResp.status === 200) {
                        const tok = await tokResp.json();
                        if (!tok?.access_token) throw new Error("Missing access_token");
                        traktConfig.clientId = cid;
                        traktConfig.redirectUri = "urn:ietf:wg:oauth:2.0:oob";
                        traktConfig.accessToken = tok.access_token;
                        traktConfig.refreshToken = tok.refresh_token || "";
                        const createdSec = Number(tok.created_at) || Math.floor(Date.now() / 1000);
                        const expiresSec = Number(tok.expires_in) || 7776000;
                        traktConfig.expiresAt = (createdSec + expiresSec) * 1000;
                        clearPkceFlow();
                        await fetchTraktProfile().catch(() => {});
                        saveTrakt(true);
                        state.showTraktModal = false;
                        showToast(
                            getStremioAuthContext() ? "Trakt connected & saved to Stremio account" : "Trakt connected",
                            "success"
                        );
                        if (isCalendarRoute()) loadCalendarData(true);
                        onConnected?.();
                        return;
                    }
                    if (tokResp.status === 400) {
                        devicePollTimer = setTimeout(pollOnce, flow.intervalMs);
                        return;
                    }
                    if (tokResp.status === 429) {
                        flow.intervalMs = Math.min(15000, flow.intervalMs + 2000);
                        devicePollTimer = setTimeout(pollOnce, flow.intervalMs);
                        return;
                    }
                    if (tokResp.status === 418) {
                        clearPkceFlow();
                        state.traktAuthFlow = { error: "Authorization was denied on Trakt." };
                        render();
                        return;
                    }
                    if (tokResp.status === 410 || tokResp.status === 404 || tokResp.status === 409) {
                        clearPkceFlow();
                        state.traktAuthFlow = { error: "Code expired or already used. Please try again." };
                        render();
                        return;
                    }
                    devicePollTimer = setTimeout(pollOnce, flow.intervalMs);
                } catch {
                    if (state.traktAuthFlow === flow) {
                        devicePollTimer = setTimeout(pollOnce, flow.intervalMs);
                    }
                }
            };

            devicePollTimer = setTimeout(pollOnce, Math.min(3000, flow.intervalMs));
        } catch (err) {
            state.traktAuthFlow = { error: `Failed to start Trakt sign-in (${err.message})` };
            render();
        }
    }

    async function startTraktPkceAuth(clientId, redirectUri, forceManual = false) {
        const cid = String(clientId || traktConfig.clientId || DEFAULT_TRAKT_CLIENT_ID).trim();
        const ruri = String(redirectUri || traktConfig.redirectUri || DEFAULT_REDIRECT_URI).trim();
        if (!cid || !ruri) {
            state.traktAuthFlow = { error: "Enter your Trakt Client ID first." };
            render();
            return;
        }

        traktConfig.clientId = cid;
        traktConfig.redirectUri = ruri;
        saveTrakt(false);

        try {
            const { codeVerifier, codeChallenge } = await generatePkcePair();
            const params = new URLSearchParams({
                response_type: "code",
                client_id: cid,
                redirect_uri: ruri,
                code_challenge: codeChallenge,
                code_challenge_method: "S256",
            });
            const authorizeUrl = `${TRAKT_AUTH}/oauth/authorize?${params.toString()}`;

            const canUsePopup = !forceManual && typeof StremioEnhancedAPI?.oauthAuthorize === "function";
            if (canUsePopup) {
                state.traktAuthFlow = {
                    step: "popup_open",
                    codeVerifier,
                    authorizeUrl,
                    exchanging: false,
                    error: "",
                };
                render();

                const res = await StremioEnhancedAPI.oauthAuthorize({
                    authorizeUrl,
                    redirectUri: ruri,
                    title: "Sign in with Trakt",
                });
                if (!state.traktAuthFlow || state.traktAuthFlow.codeVerifier !== codeVerifier) return;

                if (res?.ok && res.code) {
                    await completeTraktPkceAuth(res.code);
                    return;
                }
                if (res?.cancelled) {
                    clearPkceFlow();
                    render();
                    return;
                }
                state.traktAuthFlow = {
                    step: "awaiting_code",
                    codeVerifier,
                    authorizeUrl,
                    exchanging: false,
                    error: res?.error || "Popup sign-in could not complete. You can sign in via browser instead.",
                };
                state.showTraktModal = true;
                render();
                return;
            }

            state.traktAuthFlow = {
                step: "awaiting_code",
                codeVerifier,
                authorizeUrl,
                exchanging: false,
                error: "",
            };
            state.showTraktModal = true;
            render();
            openExternalUrl(authorizeUrl);
        } catch (err) {
            state.traktAuthFlow = { error: `Failed to start login (${err.message})` };
            state.showTraktModal = true;
            render();
        }
    }

    async function completeTraktPkceAuth(rawInput) {
        const flow = state.traktAuthFlow;
        if (!flow || !flow.codeVerifier) return;

        const code = extractAuthCode(rawInput);
        if (!code) {
            flow.error = "Paste the callback URL or authorization code first.";
            render();
            return;
        }

        flow.exchanging = true;
        flow.error = "";
        render();

        try {
            const resp = await fetch(`${TRAKT_AUTH}/oauth/token`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    code,
                    client_id: traktConfig.clientId,
                    redirect_uri: traktConfig.redirectUri || DEFAULT_REDIRECT_URI,
                    grant_type: "authorization_code",
                    code_verifier: flow.codeVerifier,
                }),
            });

            if (!resp.ok) {
                let errDetail = `HTTP ${resp.status}`;
                try {
                    const errBody = await resp.json();
                    if (errBody?.error_description) errDetail = errBody.error_description;
                    else if (errBody?.error) errDetail = errBody.error;
                } catch {}
                throw new Error(errDetail);
            }

            const tok = await resp.json();
            if (!tok.access_token) throw new Error("Missing access_token");

            traktConfig.accessToken = tok.access_token;
            traktConfig.refreshToken = tok.refresh_token || "";
            const createdSec = Number(tok.created_at) || Math.floor(Date.now() / 1000);
            const expiresSec = Number(tok.expires_in) || 7776000;
            traktConfig.expiresAt = (createdSec + expiresSec) * 1000;
            clearPkceFlow();
            await fetchTraktProfile().catch(() => {});
            saveTrakt(true);
            state.showTraktModal = false;
            showToast(getStremioAuthContext() ? "Trakt connected & saved to Stremio account" : "Trakt connected", "success");
            loadCalendarData(true);
        } catch (err) {
            flow.exchanging = false;
            flow.error = `Trakt login failed: ${err.message}`;
            state.showTraktModal = true;
            showToast(flow.error, "error");
            render();
        }
    }

    function disconnectTrakt() {
        clearPkceFlow();
        refreshTokenInFlightPromise = null;
        traktConfig = {
            clientId: DEFAULT_TRAKT_CLIENT_ID,
            redirectUri: DEFAULT_REDIRECT_URI,
            accessToken: "",
            refreshToken: "",
            expiresAt: 0,
            username: "",
            slug: "",
            name: "",
            updatedAt: Date.now(),
        };
        saveTrakt(false);
        void saveTraktToStremioCloud(true);
        detailLiveStatusCache.clear();
        showSeasonsPickerCache.clear();
        state.watchlistSet.clear();
        state.traktWatchedSet.clear();
        state.watchedMoviesSet.clear();
        state.movies = [];
        offlineTraktQueue = [];
        saveOfflineTraktQueue();
        traktLikesSynced = false;
        lastCloudSyncedUserId = "";
        resetStrictScrobbleState();
        state.stats = null;
        state.lastStatsRawInputs = null;
        state.showTraktModal = false;
        updateLiveStreak(0, 0, "", "");
        syncDetailStatusButton();
        loadCalendarData(true);
    }

    // -------------------- Shadow DOM Host & Editorial Styles --------------------
    let hostEl = null;
    let shadowRoot = null;
    let currentContainer = null;

    const GLOBAL_STYLE_ID = "tvtc-global-style";

    function ensureGlobalStyle() {
        if (document.getElementById(GLOBAL_STYLE_ID)) return;
        const st = document.createElement("style");
        st.id = GLOBAL_STYLE_ID;
        st.textContent = `
            .tvtc-active > *:not(#tvtc-host) {
                display: none !important;
            }
            #tvtc-host {
                position: relative;
                width: 100%;
                height: 100%;
                overflow: hidden;
                display: block;
            }
            /* Native-matched Detail Page Trakt Comments & Status Merged Pill Group */
            .tvtc-detail-pill-group {
                position: relative;
                flex: none;
                display: inline-flex;
                align-items: center;
                border-radius: 999px;
                overflow: visible;
                transform: none !important;
            }
            .tvtc-detail-pill-group.tvtc-fallback-group {
                height: 3.5rem;
                background-color: var(--surface-background-color, rgba(255, 255, 255, 0.05));
                backdrop-filter: blur(5px);
                -webkit-backdrop-filter: blur(5px);
            }
            .tvtc-detail-pill-item,
            .tvtc-detail-comments-btn,
            .tvtc-detail-status-btn {
                position: relative;
                flex: none;
                width: 3.5rem;
                height: 3.5rem;
                padding: 0;
                margin: 0;
                border: 0 !important;
                border-radius: 999px !important;
                background: transparent !important;
                backdrop-filter: none !important;
                -webkit-backdrop-filter: none !important;
                box-shadow: none !important;
                transform: none !important;
                display: inline-flex;
                align-items: center;
                justify-content: center;
                cursor: pointer;
                user-select: none;
                outline: none;
                color: var(--foreground-color-primary, rgba(255, 255, 255, 0.9));
                transition: background-color 0.15s cubic-bezier(0.2, 0.7, 0.2, 1), color 0.15s ease;
            }
            .tvtc-detail-pill-item:hover,
            .tvtc-detail-pill-item:focus-visible,
            .tvtc-detail-comments-btn:hover,
            .tvtc-detail-comments-btn:focus-visible,
            .tvtc-detail-status-btn:hover,
            .tvtc-detail-status-btn:focus-visible {
                background-color: color-mix(in srgb, var(--foreground-color-primary, #ffffff) 10%, transparent) !important;
                transform: none !important;
                box-shadow: none !important;
            }
            .tvtc-detail-comments-btn svg,
            .tvtc-detail-status-btn svg {
                flex: none;
                width: 1.375rem;
                height: 1.375rem;
                opacity: 0.82;
                pointer-events: none;
                transition: opacity 0.15s cubic-bezier(0.2, 0.7, 0.2, 1), transform 0.15s cubic-bezier(0.2, 0.7, 0.2, 1);
            }
            .tvtc-detail-comments-btn:hover svg,
            .tvtc-detail-comments-btn:focus-visible svg,
            .tvtc-detail-status-btn:hover svg,
            .tvtc-detail-status-btn:focus-visible svg {
                opacity: 1;
            }
            .tvtc-detail-comments-btn:active svg,
            .tvtc-detail-status-btn:active svg {
                transform: scale(0.86);
            }
            .tvtc-status-indicator {
                position: absolute;
                top: 10px;
                right: 10px;
                width: 9px;
                height: 9px;
                border-radius: 50%;
                border: 2px solid rgba(15, 14, 26, 0.95);
                background: rgba(255, 255, 255, 0.35);
                pointer-events: none;
            }
            .tvtc-status-indicator.is-done { background: #34d399; box-shadow: 0 0 8px rgba(52, 211, 153, 0.75); }
            .tvtc-status-indicator.is-watching { background: #a78bfa; box-shadow: 0 0 8px rgba(167, 139, 250, 0.75); }
            .tvtc-status-indicator.is-watchlist { background: #38bdf8; box-shadow: 0 0 8px rgba(56, 189, 248, 0.75); }
            .tvtc-status-indicator.is-dropped { background: #fb7185; box-shadow: 0 0 8px rgba(251, 113, 133, 0.75); }
            @media only screen and (max-width: 800px), only screen and (min-width: 801px) and (max-height: 500px) {
                .tvtc-detail-pill-group.tvtc-fallback-group {
                    height: 3rem;
                }
                .tvtc-detail-pill-item,
                .tvtc-detail-comments-btn,
                .tvtc-detail-status-btn {
                    width: 3rem;
                    height: 3rem;
                }
                .tvtc-status-indicator {
                    top: 8px;
                    right: 8px;
                }
            }
            #imberio-native-tooltip {
                position: fixed;
                top: -9999px;
                left: -9999px;
                display: flex;
                align-items: center;
                justify-content: center;
                height: 2.5rem;
                padding: 0 1.5rem;
                background-color: var(--modal-background-color, #0f0d20);
                border-radius: var(--border-radius, 0.75rem);
                box-shadow: var(--outer-glow, 0px 0px 15px color-mix(in srgb, var(--accent-background-color, #7b5bf5) 37%, transparent));
                color: var(--foreground-color-primary, rgba(255, 255, 255, 0.9));
                font-family: inherit;
                font-size: 1rem;
                font-weight: 400;
                line-height: 1;
                white-space: nowrap;
                pointer-events: none;
                user-select: none;
                z-index: 99990;
                opacity: 0;
                transition: opacity 0.1s ease-out;
            }
            #imberio-native-tooltip.is-active {
                opacity: 1;
            }
            @media only screen and (max-width: 1000px) {
                #imberio-native-tooltip {
                    display: none !important;
                }
            }
            #tvtc-status-popover-host {
                position: fixed;
                inset: 0;
                z-index: 2147483644;
                pointer-events: none;
            }
            #tvtc-global-toast {
                position: fixed;
                right: 20px;
                bottom: 22px;
                z-index: 2147483645;
                max-width: min(360px, calc(100vw - 40px));
                padding: 10px 15px;
                border-radius: 14px;
                background: rgba(15, 13, 30, 0.88);
                backdrop-filter: blur(18px) saturate(160%);
                -webkit-backdrop-filter: blur(18px) saturate(160%);
                border: 1px solid rgba(164, 128, 242, 0.42);
                box-shadow: 0 14px 36px rgba(0, 0, 0, 0.58);
                color: #f4f3fa;
                font-family: "Plus Jakarta Sans", "Segoe UI", -apple-system, sans-serif;
                font-size: 12.5px;
                font-weight: 600;
                pointer-events: none;
                opacity: 0;
                transform: translateY(8px);
                transition: opacity 0.16s ease, transform 0.16s ease;
            }
            #tvtc-global-toast.is-show {
                opacity: 1;
                transform: translateY(0);
            }
            #tvtc-global-toast.is-success {
                border-color: rgba(52, 211, 153, 0.55);
                color: #a7f3d0;
            }
            #tvtc-global-toast.is-error {
                border-color: rgba(251, 113, 133, 0.58);
                color: #fecdd3;
            }
            #tvtc-detail-modal-host {
                position: fixed;
                inset: 0;
                z-index: 99999;
                pointer-events: none;
            }
            #tvtc-detail-modal-host.is-open {
                pointer-events: auto;
            }
            /* Native-matched Right-Side Episode Comments Action Button inside Stremio Video Row */
            .tvtc-ep-comments-btn {
                position: relative;
                flex: none;
                width: 2.125rem;
                height: 2.125rem;
                border-radius: 999px;
                display: inline-flex;
                align-items: center;
                justify-content: center;
                background: rgba(255, 255, 255, 0.06);
                border: 1px solid rgba(255, 255, 255, 0.08);
                color: rgba(255, 255, 255, 0.62);
                cursor: pointer;
                transition: background-color 0.15s ease, border-color 0.15s ease, color 0.15s ease;
                outline: none;
            }
            .tvtc-ep-comments-btn svg {
                width: 1rem;
                height: 1rem;
                display: block;
            }
            div[class*="video-"]:hover .tvtc-ep-comments-btn {
                color: rgba(255, 255, 255, 0.85);
                background: rgba(255, 255, 255, 0.09);
            }
            .tvtc-ep-comments-btn:hover,
            .tvtc-ep-comments-btn:focus-visible {
                background: rgba(255, 255, 255, 0.18) !important;
                border-color: rgba(255, 255, 255, 0.24) !important;
                color: #ffffff !important;
            }
            /* Top-right navbar Fire Watch Streak Badge (borderless icon + count, left of fullscreen) */
            .tvtc-streak-badge {
                display: inline-flex;
                align-items: center;
                gap: 4px;
                height: 30px;
                padding: 0 6px;
                margin-right: 6px;
                border: 0;
                background: transparent;
                color: var(--foreground-color-primary, rgba(255, 255, 255, 0.9));
                opacity: 0.36;
                font-family: inherit;
                font-size: 13.5px;
                font-weight: 700;
                font-variant-numeric: tabular-nums;
                line-height: 1;
                cursor: pointer;
                user-select: none;
                flex: none;
                transition: transform 0.14s ease, opacity 0.14s ease;
                outline: none;
            }
            .tvtc-streak-badge:hover {
                opacity: 0.8;
                transform: scale(1.06);
            }
            .tvtc-streak-badge svg {
                width: 20px;
                height: 20px;
                display: block;
                flex: none;
            }
            @keyframes tvtcStreakPulse {
                0%, 100% { filter: drop-shadow(0 0 3px rgba(251, 191, 36, 0.45)); transform: scale(1); }
                50% { filter: drop-shadow(0 0 9px rgba(245, 158, 11, 0.92)); transform: scale(1.06); }
            }
            .tvtc-streak-badge.tvtc-streak-at-risk {
                color: #fbbf24 !important;
                opacity: 0.94 !important;
                animation: tvtcStreakPulse 2.1s ease-in-out infinite;
            }
            .tvtc-streak-badge.tvtc-streak-at-risk:hover {
                opacity: 1 !important;
            }
        `;
        document.head.appendChild(st);
    }

    const SHADOW_CSS = `
        :host {
            display: block;
            width: 100%;
            height: 100%;
            color: #f3f4f6;
            scrollbar-width: auto;
            scrollbar-color: auto;
            font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Inter, Roboto, sans-serif;
            -webkit-font-smoothing: antialiased;
            --surface: #19172C;
            --surface-shell: rgba(25, 23, 44, 0.34);
            --surface-mini: rgba(26, 24, 46, 0.76);
            --surface-2: rgba(255, 255, 255, 0.045);
            --surface-hover: #211F3A;
            --line: rgba(255, 255, 255, 0.055);
            --line-strong: rgba(255, 255, 255, 0.11);
            --text: #f3f4f6;
            --text-2: rgba(243, 244, 246, 0.7);
            --text-3: rgba(243, 244, 246, 0.46);
            --accent: #8b5cf6;
            --accent-light: #a78bfa;
            --accent-soft: rgba(139, 92, 246, 0.16);
            --emerald: #34d399;
            --emerald-soft: rgba(52, 211, 153, 0.14);
            --coral: #fb7185;
            --sky: #38bdf8;
        }
        * { box-sizing: border-box; }
        .wrap {
            height: 100%;
            overflow-y: auto;
            overflow-x: hidden;
            padding: 18px 34px 72px;
            scrollbar-width: auto;
            scrollbar-color: auto;
        }
        .wrap::-webkit-scrollbar { width: 6px; }
        .wrap::-webkit-scrollbar-button { display: none; width: 0; height: 0; }
        .wrap::-webkit-scrollbar-track { background: transparent; }
        .wrap::-webkit-scrollbar-thumb { background: rgba(255,255,255,0.16); border-radius: 999px; }
        .wrap::-webkit-scrollbar-thumb:hover { background: rgba(167, 139, 250, 0.45); }
        .container {
            width: 100%;
            max-width: none;
        }

        /* Header — Editorial, zero icon */
        .header {
            display: flex;
            align-items: flex-end;
            justify-content: space-between;
            gap: 16px;
            margin-bottom: 22px;
        }
        .title-block h1 {
            margin: 0;
            font-size: 28px;
            font-weight: 700;
            letter-spacing: -0.03em;
            color: var(--text);
            line-height: 1.15;
        }
        .title-meta {
            margin-top: 5px;
            font-size: 13px;
            color: var(--text-3);
            font-variant-numeric: tabular-nums;
        }
        .header-right {
            display: flex;
            align-items: center;
            gap: 8px;
        }

        .btn {
            display: inline-flex;
            align-items: center;
            justify-content: center;
            gap: 7px;
            height: 34px;
            padding: 0 14px;
            border-radius: 999px;
            border: 1px solid var(--line);
            background: var(--surface);
            color: var(--text-2);
            font-family: inherit;
            font-size: 12.5px;
            font-weight: 600;
            cursor: pointer;
            transition: background 0.15s, border-color 0.15s, color 0.15s;
            white-space: nowrap;
        }
        .btn:hover {
            background: var(--surface-hover);
            border-color: var(--line-strong);
            color: var(--text);
        }
        .btn-icon {
            width: 34px;
            padding: 0;
        }
        .btn-solid {
            background: #f3f4f6;
            border-color: #f3f4f6;
            color: #0b0e11;
            font-weight: 700;
        }
        .btn-solid:hover {
            background: #ffffff;
            border-color: #ffffff;
            color: #0b0e11;
        }
        .btn-trakt-off {
            border-color: rgba(251, 113, 133, 0.35);
            color: #fda4af;
        }
        .btn-trakt-off:hover {
            background: rgba(251, 113, 133, 0.12);
            border-color: rgba(251, 113, 133, 0.6);
            color: #fff;
        }
        .status-dot {
            width: 7px;
            height: 7px;
            border-radius: 50%;
            background: var(--emerald);
            box-shadow: 0 0 8px rgba(52, 211, 153, 0.65);
        }
        @keyframes spin { to { transform: rotate(360deg); } }
        .spinning svg { animation: spin 0.85s linear infinite; }

        /* Navigation Underline Bar */
        .nav-bar {
            display: flex;
            flex-wrap: wrap;
            align-items: center;
            justify-content: space-between;
            gap: 14px;
            border-bottom: 1px solid var(--line);
            margin-bottom: 24px;
        }
        .tabs {
            display: flex;
            align-items: center;
            gap: 4px;
        }
        .tab {
            position: relative;
            display: inline-flex;
            align-items: center;
            gap: 7px;
            padding: 10px 14px 12px;
            border: none;
            background: transparent;
            color: var(--text-3);
            font-family: inherit;
            font-size: 13.5px;
            font-weight: 600;
            cursor: pointer;
            transition: color 0.15s;
        }
        .tab:hover { color: var(--text-2); }
        .tab.active { color: var(--text); }
        .tab.active::after {
            content: "";
            position: absolute;
            left: 10px;
            right: 10px;
            bottom: -1px;
            height: 2px;
            border-radius: 2px;
            background: var(--accent);
            box-shadow: 0 0 10px rgba(139, 92, 246, 0.65);
        }
        .tab-num {
            font-size: 11.5px;
            font-weight: 600;
            font-variant-numeric: tabular-nums;
            color: var(--text-3);
        }
        .tab.active .tab-num { color: var(--accent-light); }

        .nav-controls {
            display: flex;
            align-items: center;
            gap: 10px;
            padding-bottom: 8px;
            flex-wrap: wrap;
        }
        .search-wrap {
            position: relative;
            width: 220px;
        }
        .search-wrap svg {
            position: absolute;
            left: 10px;
            top: 50%;
            transform: translateY(-50%);
            color: var(--text-3);
            pointer-events: none;
        }
        .search-input {
            width: 100%;
            height: 34px;
            padding: 0 12px 0 34px;
            border-radius: 999px;
            border: 1px solid var(--line);
            background: var(--surface);
            color: var(--text);
            font-family: inherit;
            font-size: 12.5px;
            outline: none;
            transition: border-color 0.15s, background 0.15s;
        }
        .search-input:focus {
            border-color: var(--line-strong);
            background: var(--surface-hover);
        }
        .search-input::placeholder { color: var(--text-3); }
        .show-sort {
            height: 34px;
            max-width: 205px;
            padding: 0 12px;
            border-radius: 999px;
            border: 1px solid var(--line);
            background: var(--surface);
            color: var(--text);
            font-family: inherit;
            font-size: 12.5px;
            cursor: pointer;
            outline: none;
        }
        .show-sort:focus { border-color: var(--line-strong); }
        .show-sort option { background: #19172C; color: #fff; }

        .toggle-btn {
            height: 32px;
            padding: 0 12px;
            border-radius: 999px;
            border: 1px solid transparent;
            background: transparent;
            color: var(--text-3);
            font-family: inherit;
            font-size: 12px;
            font-weight: 600;
            cursor: pointer;
            transition: all 0.15s;
        }
        .toggle-btn:hover { color: var(--text-2); background: var(--surface-2); }
        .toggle-btn.active {
            color: var(--text);
            background: var(--surface-2);
            border-color: var(--line-strong);
        }

        /* Unified Full-Width Cinematic Episode Banners */
        .banner-list {
            display: flex;
            flex-direction: column;
            gap: 14px;
        }
        .ep-banner {
            position: relative;
            border-radius: 16px;
            overflow: hidden;
            border: 1px solid var(--line);
            background: #19172C;
            min-height: 136px;
            display: flex;
            align-items: stretch;
            justify-content: space-between;
            gap: 24px;
            padding: 18px 24px;
            cursor: pointer;
            transition: border-color 0.18s ease, box-shadow 0.18s ease, transform 0.16s ease;
        }
        .ep-banner.is-next {
            min-height: 152px;
            border-color: rgba(139, 92, 246, 0.35);
        }
        .ep-banner:hover {
            border-color: rgba(139, 92, 246, 0.78);
            box-shadow: 0 0 0 1px rgba(139, 92, 246, 0.28), 0 12px 32px rgba(123, 91, 245, 0.18);
            transform: translateY(-1px);
        }
        .ep-banner-art {
            position: absolute;
            inset: 0;
            background-size: cover;
            background-position: center 24%;
            opacity: 0.42;
            transition: transform 0.45s ease, opacity 0.25s ease;
            pointer-events: none;
        }
        .ep-banner.is-next .ep-banner-art { opacity: 0.5; }
        .ep-banner:hover .ep-banner-art {
            transform: scale(1.03);
            opacity: 0.54;
        }
        .ep-banner-scrim {
            position: absolute;
            inset: 0;
            background: linear-gradient(90deg, rgba(20, 18, 36, 0.96) 0%, rgba(20, 18, 36, 0.78) 46%, rgba(20, 18, 36, 0.54) 78%, rgba(20, 18, 36, 0.88) 100%),
                        linear-gradient(0deg, rgba(20, 18, 36, 0.86) 0%, transparent 60%);
            pointer-events: none;
        }
        .ep-banner-left {
            position: relative;
            z-index: 2;
            display: flex;
            align-items: center;
            gap: 18px;
            min-width: 0;
            flex: 1;
        }
        .ep-banner-poster {
            width: 68px;
            height: 100px;
            border-radius: 8px;
            object-fit: cover;
            background: rgba(255, 255, 255, 0.06);
            box-shadow: 0 10px 26px rgba(0, 0, 0, 0.6);
            border: 1px solid rgba(255, 255, 255, 0.12);
            flex-shrink: 0;
        }
        .ep-banner.is-next .ep-banner-poster {
            width: 74px;
            height: 110px;
        }
        .ep-banner-info {
            min-width: 0;
            display: flex;
            flex-direction: column;
            justify-content: center;
            gap: 5px;
        }
        .ep-banner-kicker {
            display: inline-flex;
            align-items: center;
            gap: 8px;
            font-size: 11px;
            font-weight: 700;
            letter-spacing: 0.08em;
            text-transform: uppercase;
            color: var(--accent-light);
        }
        .ep-banner-kicker-sep { opacity: 0.45; }
        .ep-code-inline {
            color: var(--text-2);
            font-variant-numeric: tabular-nums;
        }
        .ep-premiere-tag {
            padding: 1px 6px;
            border-radius: 4px;
            background: var(--accent);
            color: #fff;
            font-size: 9.5px;
            font-weight: 800;
            letter-spacing: 0.06em;
        }
        .ep-banner-show {
            display: block;
            font-size: 21px;
            font-weight: 700;
            letter-spacing: -0.025em;
            color: #fff;
            text-decoration: none;
            white-space: nowrap;
            overflow: hidden;
            text-overflow: ellipsis;
            line-height: 1.2;
        }
        .ep-banner.is-next .ep-banner-show { font-size: 23px; }
        .ep-banner-show:hover { color: var(--accent-light); }
        .ep-banner-sub {
            font-size: 13.5px;
            color: var(--text-2);
            white-space: nowrap;
            overflow: hidden;
            text-overflow: ellipsis;
        }
        .ep-banner-meta {
            display: flex;
            align-items: center;
            gap: 7px;
            font-size: 12px;
            color: var(--text-3);
            font-variant-numeric: tabular-nums;
            margin-top: 1px;
        }
        .ep-meta-dot { opacity: 0.4; }

        /* Right Side: Date cleanly in the top corner right above Open in Stremio */
        .ep-banner-right {
            position: relative;
            z-index: 2;
            display: flex;
            flex-direction: column;
            align-items: flex-end;
            justify-content: space-between;
            gap: 14px;
            flex-shrink: 0;
        }
        .ep-banner-date-box {
            display: flex;
            flex-direction: column;
            align-items: flex-end;
            text-align: right;
            padding: 2px 0;
            background: transparent;
            border: none;
            text-shadow: 0 2px 10px rgba(0, 0, 0, 0.75);
        }
        .ep-banner-date-main {
            display: flex;
            align-items: baseline;
            gap: 6px;
            font-variant-numeric: tabular-nums;
        }
        .ep-banner-daynum {
            font-size: 18px;
            font-weight: 800;
            letter-spacing: -0.03em;
            color: #fff;
            line-height: 1;
        }
        .ep-banner.is-today .ep-banner-daynum { color: var(--accent-light); }
        .ep-banner-month {
            font-size: 11px;
            font-weight: 700;
            letter-spacing: 0.06em;
            color: var(--text-2);
        }
        .ep-banner-date-sub {
            margin-top: 3px;
            font-size: 11px;
            font-weight: 600;
            color: var(--text-3);
        }
        .ep-banner.is-today .ep-banner-date-sub { color: #e9d5ff; }
        .ep-banner.is-tomorrow .ep-banner-date-sub { color: var(--emerald); }

        .ep-banner-actions {
            display: flex;
            align-items: center;
            gap: 8px;
        }
        .btn-open {
            height: 36px;
            padding: 0 15px;
            border-radius: 9px;
            border: 1px solid rgba(255, 255, 255, 0.18);
            background: rgba(255, 255, 255, 0.94);
            color: #0b0e14;
            font-family: inherit;
            font-size: 12.5px;
            font-weight: 700;
            display: inline-flex;
            align-items: center;
            gap: 7px;
            cursor: pointer;
            transition: background 0.15s, border-color 0.15s, color 0.15s, transform 0.12s;
            white-space: nowrap;
        }
        .ep-banner:hover .btn-open {
            background: var(--accent);
            border-color: var(--accent);
            color: #fff;
        }
        .btn-open:hover { filter: brightness(1.08); }
        .circle-btn {
            width: 34px;
            height: 34px;
            border-radius: 50%;
            border: 1px solid var(--line);
            background: rgba(10, 10, 20, 0.55);
            color: var(--text-3);
            display: inline-flex;
            align-items: center;
            justify-content: center;
            cursor: pointer;
            transition: all 0.15s;
        }
        .circle-btn:hover {
            border-color: var(--line-strong);
            color: var(--text);
            background: var(--surface-hover);
        }
        .circle-btn.watched {
            background: var(--emerald-soft);
            border-color: rgba(52, 211, 153, 0.55);
            color: var(--emerald);
        }
        .circle-btn.subtle {
            opacity: 0;
            border-color: transparent;
            background: rgba(10, 10, 20, 0.45);
        }
        .ep-banner:hover .circle-btn.subtle { opacity: 0.78; }
        .ep-banner:hover .circle-btn.subtle:hover { opacity: 1; color: var(--coral); border-color: rgba(251, 113, 133, 0.45); }

        /* Hover-Reveal Dramatic Behind-Card Comments Lip + Blended Expanded Hero + Minimal Premium Square Comments */
        .banner-list {
            position: relative;
        }
        .ep-item-wrap {
            position: relative;
            border-radius: 16px;
            border: 1px solid transparent;
            transition:
                opacity 0.32s ease,
                filter 0.32s ease,
                transform 0.32s cubic-bezier(0.22, 1, 0.36, 1),
                box-shadow 0.34s ease,
                border-color 0.3s ease,
                background-color 0.3s ease;
        }
        .ep-item-wrap .ep-banner {
            position: relative;
            z-index: 3;
            transition:
                min-height 0.4s cubic-bezier(0.22, 1, 0.36, 1),
                padding 0.4s cubic-bezier(0.22, 1, 0.36, 1),
                border-color 0.22s ease,
                box-shadow 0.22s ease,
                transform 0.22s ease,
                background-color 0.3s ease;
        }
        .ep-banner-poster,
        .ep-banner-show {
            transition: width 0.38s cubic-bezier(0.22, 1, 0.36, 1), height 0.38s cubic-bezier(0.22, 1, 0.36, 1), font-size 0.34s cubic-bezier(0.22, 1, 0.36, 1), color 0.16s ease;
        }
        .ep-item-wrap:hover {
            z-index: 10;
        }
        .banner-list.has-focus .ep-item-wrap:not(.is-open) {
            opacity: 0.24;
            filter: saturate(0.5) blur(0.8px);
            transform: scale(0.992);
        }
        .banner-list.has-focus .ep-item-wrap:not(.is-open):hover {
            opacity: 0.78;
            filter: saturate(0.9) blur(0);
            transform: scale(1);
        }

        /* Shared seamless blended hero backdrop (extends from expanded header & dissolves smoothly into comments) */
        .ep-open-backdrop {
            position: absolute;
            top: 0;
            left: 0;
            right: 0;
            height: 360px;
            z-index: 1;
            background-size: cover;
            background-position: center 22%;
            opacity: 0;
            pointer-events: none;
            -webkit-mask-image: linear-gradient(180deg, rgba(0, 0, 0, 0.92) 0%, rgba(0, 0, 0, 0.72) 40%, rgba(0, 0, 0, 0.22) 72%, transparent 100%);
            mask-image: linear-gradient(180deg, rgba(0, 0, 0, 0.92) 0%, rgba(0, 0, 0, 0.72) 40%, rgba(0, 0, 0, 0.22) 72%, transparent 100%);
            transform: scale(1.04);
            transition: opacity 0.48s ease, transform 0.6s cubic-bezier(0.22, 1, 0.36, 1);
        }
        .ep-open-backdrop::after {
            content: "";
            position: absolute;
            inset: 0;
            background:
                linear-gradient(90deg, rgba(10, 9, 21, 0.92) 0%, rgba(10, 9, 21, 0.62) 46%, rgba(10, 9, 21, 0.42) 76%, rgba(10, 9, 21, 0.84) 100%),
                linear-gradient(180deg, rgba(10, 9, 21, 0.14) 0%, rgba(10, 9, 21, 0.65) 68%, rgba(10, 9, 21, 1) 100%);
        }

        /* Open state: ONE unified seamless cinematic surface */
        .ep-item-wrap.is-open {
            z-index: 30;
            overflow: hidden;
            background: #0a0915;
            border-color: rgba(139, 92, 246, 0.42);
            box-shadow: 0 30px 90px rgba(0, 0, 0, 0.72), 0 0 48px rgba(139, 92, 246, 0.14);
        }
        .ep-item-wrap.is-open .ep-open-backdrop {
            opacity: 0.78;
            transform: scale(1);
        }

        /* Keep rounded banner elevated in front so the lip emerges dramatically from BEHIND it */
        .ep-item-wrap:not(.is-open):hover .ep-banner {
            border-radius: 14px;
            border-color: rgba(139, 92, 246, 0.78);
            box-shadow: 0 16px 32px rgba(0, 0, 0, 0.78), 0 0 0 1px rgba(139, 92, 246, 0.32);
            transform: translateY(-2px);
        }

        /* Expanded hero header seamlessly melting into comments with ZERO seam line */
        .ep-item-wrap.is-open .ep-banner {
            min-height: 186px;
            padding: 26px 28px 18px;
            border-radius: 0;
            border-color: transparent;
            background: transparent;
            box-shadow: none;
            transform: none;
        }
        .ep-item-wrap.is-open .ep-banner:hover {
            transform: none;
            box-shadow: none;
            border-color: transparent;
        }
        .ep-item-wrap.is-open .ep-banner-art,
        .ep-item-wrap.is-open .ep-banner-scrim {
            opacity: 0 !important;
            transition: opacity 0.25s ease;
        }
        .ep-item-wrap.is-open .ep-banner-poster {
            width: 82px;
            height: 120px;
            box-shadow: 0 16px 36px rgba(0, 0, 0, 0.72);
            border-color: rgba(255, 255, 255, 0.18);
        }
        .ep-item-wrap.is-open .ep-banner-show {
            font-size: 26px;
        }
        .ep-item-wrap.is-open .ep-banner-sub {
            font-size: 14.5px;
            color: rgba(255, 255, 255, 0.84);
        }

        /* In-flow dramatic behind-card tray: pushes next episode smoothly down (ZERO overlap) */
        .ep-lip-tray {
            position: relative;
            z-index: 1;
            width: calc(100% - 28px);
            margin: 0 auto;
            display: grid;
            grid-template-rows: 0fr;
            opacity: 0;
            pointer-events: none;
            transition:
                grid-template-rows 0.36s cubic-bezier(0.22, 1, 0.36, 1),
                margin-top 0.36s cubic-bezier(0.22, 1, 0.36, 1),
                opacity 0.24s ease;
        }
        .ep-item-wrap:not(.is-open):hover .ep-lip-tray {
            margin-top: -12px;
            grid-template-rows: 1fr;
            opacity: 1;
            pointer-events: auto;
        }
        .ep-lip-tray-inner {
            min-height: 0;
            overflow: hidden;
        }
        .ep-comment-lip {
            display: flex;
            align-items: center;
            justify-content: center;
            gap: 14px;
            width: 100%;
            height: 48px;
            padding: 12px 18px 0;
            border: 1px solid rgba(139, 92, 246, 0.36);
            border-top: none;
            border-radius: 0 0 14px 14px;
            background:
                radial-gradient(ellipse 46% 100% at 50% 100%, rgba(139, 92, 246, 0.22), transparent 72%),
                linear-gradient(180deg, rgba(10, 9, 20, 0.98) 0%, rgba(20, 16, 40, 0.97) 100%);
            box-shadow:
                inset 0 14px 18px -10px rgba(0, 0, 0, 0.94),
                0 10px 22px rgba(0, 0, 0, 0.45);
            color: rgba(221, 214, 254, 0.86);
            cursor: pointer;
            transition: background 0.2s ease, border-color 0.2s ease, color 0.2s ease;
        }
        .ep-comment-lip::before,
        .ep-comment-lip::after {
            content: "";
            flex: 1;
            max-width: 180px;
            height: 1px;
            background: linear-gradient(90deg, transparent, rgba(139, 92, 246, 0.34), transparent);
            transition: opacity 0.2s ease;
        }
        .ep-lip-inner {
            display: inline-flex;
            align-items: center;
            justify-content: center;
            gap: 7px;
            font-family: inherit;
            font-size: 11.5px;
            font-weight: 600;
            letter-spacing: 0.04em;
            color: inherit;
            transform: translateY(-9px);
            transition: transform 0.38s cubic-bezier(0.22, 1, 0.36, 1), color 0.18s ease, filter 0.18s ease;
        }
        .ep-item-wrap:not(.is-open):hover .ep-lip-inner {
            transform: translateY(0);
        }
        .ep-comment-lip:hover {
            border-color: rgba(167, 139, 250, 0.72);
            background:
                radial-gradient(ellipse 52% 110% at 50% 100%, rgba(139, 92, 246, 0.36), transparent 72%),
                linear-gradient(180deg, rgba(13, 11, 26, 0.98) 0%, rgba(30, 22, 60, 0.98) 100%);
            color: #ffffff;
        }
        .ep-comment-lip:hover .ep-lip-inner {
            filter: drop-shadow(0 0 10px rgba(167, 139, 250, 0.65));
        }

        .ep-curtain {
            position: relative;
            z-index: 3;
            display: grid;
            grid-template-rows: 0fr;
            opacity: 0;
            transition: grid-template-rows 0.4s cubic-bezier(0.22, 1, 0.36, 1), opacity 0.28s ease;
            overflow: hidden;
            background: transparent;
            border: none;
        }
        .ep-item-wrap.is-open .ep-curtain {
            grid-template-rows: 1fr;
            opacity: 1;
        }
        .ep-curtain-inner {
            min-height: 0;
            overflow: hidden;
        }
        .ep-curtain-pad {
            padding: 4px 28px 22px;
            transform: translateY(-8px);
            transition: transform 0.36s cubic-bezier(0.22, 1, 0.36, 1);
        }
        .ep-item-wrap.is-open .ep-curtain-pad {
            transform: translateY(0);
        }

        /* Refined Minimal-Premium Controls Bar */
        .curtain-top {
            display: flex;
            flex-wrap: wrap;
            align-items: center;
            justify-content: space-between;
            gap: 12px;
            margin-bottom: 14px;
        }
        .curtain-top-left {
            display: flex;
            align-items: center;
            gap: 10px;
        }
        .curtain-heading {
            font-size: 13px;
            font-weight: 600;
            letter-spacing: 0.01em;
            color: rgba(255, 255, 255, 0.9);
            display: inline-flex;
            align-items: center;
            gap: 7px;
        }
        .curtain-count {
            font-size: 12px;
            font-weight: 600;
            color: var(--text-3);
            font-variant-numeric: tabular-nums;
        }
        .ep-rating-pill {
            display: inline-flex;
            align-items: center;
            gap: 4px;
            padding: 2px 9px;
            border-radius: 99px;
            background: rgba(139, 92, 246, 0.16);
            border: 1px solid rgba(139, 92, 246, 0.32);
            color: #e9d5ff;
            font-size: 11.5px;
            font-weight: 700;
            font-variant-numeric: tabular-nums;
        }
        .curtain-controls {
            display: flex;
            align-items: center;
            gap: 10px;
        }
        .seg-group {
            display: inline-flex;
            padding: 2px;
            border-radius: 9px;
            background: rgba(255, 255, 255, 0.04);
            border: 1px solid rgba(255, 255, 255, 0.06);
            gap: 2px;
        }
        .seg-btn {
            height: 26px;
            padding: 0 11px;
            border-radius: 7px;
            border: none;
            background: transparent;
            color: var(--text-3);
            font-family: inherit;
            font-size: 11.5px;
            font-weight: 600;
            cursor: pointer;
            transition: background 0.15s, color 0.15s;
        }
        .seg-btn:hover { color: var(--text-2); }
        .seg-btn.active {
            background: rgba(139, 92, 246, 0.28);
            color: #f5f3ff;
        }
        .curtain-close-btn {
            width: 28px;
            height: 28px;
            border-radius: 50%;
            border: 1px solid rgba(255, 255, 255, 0.08);
            background: rgba(255, 255, 255, 0.04);
            color: var(--text-3);
            display: inline-flex;
            align-items: center;
            justify-content: center;
            cursor: pointer;
            transition: all 0.16s ease;
        }
        .curtain-close-btn:hover {
            background: rgba(255, 255, 255, 0.12);
            border-color: rgba(255, 255, 255, 0.22);
            color: #fff;
        }

        /* Viewport-Fitted Uniform Square Comment Cards Grid (Zero Outer Page Scroll Needed) */
        .comments-grid {
            display: grid;
            grid-template-columns: repeat(auto-fill, minmax(285px, 1fr));
            gap: 13px;
            max-height: clamp(275px, 43vh, 375px);
            overflow-y: auto;
            padding: 2px 6px 2px 1px;
            scrollbar-width: auto;
            scrollbar-color: auto;
        }
        .comments-grid::-webkit-scrollbar { width: 5px; }
        .comments-grid::-webkit-scrollbar-button { display: none; width: 0; height: 0; }
        .comments-grid::-webkit-scrollbar-track { background: transparent; }
        .comments-grid::-webkit-scrollbar-thumb { background: rgba(139, 92, 246, 0.3); border-radius: 999px; }
        @media (max-width: 680px) { .comments-grid { grid-template-columns: 1fr; } }

        .c-card {
            position: relative;
            aspect-ratio: 1 / 1;
            display: flex;
            flex-direction: column;
            gap: 10px;
            padding: 15px 15px 12px;
            border-radius: 13px;
            border: 1px solid rgba(255, 255, 255, 0.07);
            background: rgba(16, 15, 30, 0.72);
            backdrop-filter: blur(10px);
            box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.045);
            transition: border-color 0.18s ease, background 0.18s ease, transform 0.18s ease;
            overflow: hidden;
        }
        .c-card:hover {
            border-color: rgba(139, 92, 246, 0.44);
            background: rgba(22, 19, 42, 0.82);
            transform: translateY(-1px);
        }
        .c-head {
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: 8px;
            flex-shrink: 0;
        }
        .c-user {
            display: flex;
            align-items: center;
            gap: 9px;
            min-width: 0;
        }
        .c-avatar {
            width: 30px;
            height: 30px;
            border-radius: 50%;
            object-fit: cover;
            background: rgba(139, 92, 246, 0.24);
            color: #ede9fe;
            font-size: 12px;
            font-weight: 700;
            display: flex;
            align-items: center;
            justify-content: center;
            flex-shrink: 0;
            border: 1px solid rgba(255, 255, 255, 0.12);
        }
        .c-user-meta { min-width: 0; }
        .c-name {
            font-size: 12.5px;
            font-weight: 650;
            color: rgba(255, 255, 255, 0.95);
            display: flex;
            align-items: center;
            gap: 5px;
            white-space: nowrap;
            overflow: hidden;
            text-overflow: ellipsis;
        }
        .c-vip {
            padding: 1px 4px;
            border-radius: 4px;
            background: rgba(251, 113, 133, 0.16);
            color: #fda4af;
            font-size: 8.5px;
            font-weight: 800;
            letter-spacing: 0.05em;
        }
        .c-when {
            font-size: 10.5px;
            color: var(--text-3);
            margin-top: 1px;
        }
        .c-score {
            padding: 2px 8px;
            border-radius: 99px;
            background: rgba(139, 92, 246, 0.15);
            border: 1px solid rgba(139, 92, 246, 0.34);
            color: #e9d5ff;
            font-size: 11px;
            font-weight: 700;
            font-variant-numeric: tabular-nums;
            flex-shrink: 0;
        }

        .c-body-wrap {
            position: relative;
            flex: 1;
            min-height: 0;
            display: flex;
            flex-direction: column;
            overflow: hidden;
        }
        .c-body-scroll {
            flex: 1;
            min-height: 0;
            overflow-y: auto;
            padding-right: 3px;
            display: flex;
            flex-direction: column;
            gap: 9px;
            scrollbar-width: auto;
            scrollbar-color: auto;
        }
        .c-body-scroll::-webkit-scrollbar { width: 3.5px; }
        .c-body-scroll::-webkit-scrollbar-button { display: none; width: 0; height: 0; }
        .c-body-scroll::-webkit-scrollbar-track { background: transparent; }
        .c-body-scroll::-webkit-scrollbar-thumb { background: rgba(255, 255, 255, 0.12); border-radius: 999px; }
        .c-body-scroll::-webkit-scrollbar-thumb:hover { background: rgba(139, 92, 246, 0.45); }

        .c-body {
            font-size: 12.8px;
            line-height: 1.56;
            color: rgba(243, 244, 246, 0.86);
            word-break: break-word;
            white-space: normal;
        }
        .c-body-wrap.is-spoiler .c-body-scroll {
            filter: blur(8px);
            user-select: none;
            pointer-events: none;
            opacity: 0.35;
            transition: filter 0.25s ease, opacity 0.25s ease;
        }
        .c-spoiler-veil {
            position: absolute;
            inset: 0;
            display: flex;
            align-items: center;
            justify-content: center;
            cursor: pointer;
            border-radius: 8px;
        }
        .c-spoiler-btn {
            padding: 6px 13px;
            border-radius: 99px;
            border: 1px solid rgba(139, 92, 246, 0.55);
            background: rgba(12, 11, 24, 0.92);
            color: #e9d5ff;
            font-family: inherit;
            font-size: 11px;
            font-weight: 700;
            cursor: pointer;
            box-shadow: 0 8px 20px rgba(0, 0, 0, 0.5);
            transition: all 0.16s ease;
        }
        .c-spoiler-btn:hover { background: var(--accent); color: #fff; }

        .c-inline-spoiler {
            background: rgba(139, 92, 246, 0.24);
            color: transparent;
            border-radius: 4px;
            padding: 0 5px;
            cursor: pointer;
            user-select: none;
            transition: background 0.2s, color 0.2s;
        }
        .c-inline-spoiler.revealed {
            background: rgba(139, 92, 246, 0.14);
            color: var(--text);
            user-select: text;
        }

        .c-media-strip {
            display: flex;
            flex-direction: column;
            align-items: center;
            gap: 8px;
            margin-top: auto;
        }
        .c-media-strip.media-only {
            margin: auto 0;
        }
        .c-media-img,
        .c-media-video {
            display: block;
            width: 100%;
            height: auto;
            max-height: 195px;
            border-radius: 9px;
            object-fit: contain;
            border: 1px solid rgba(255, 255, 255, 0.08);
            background: rgba(0, 0, 0, 0.34);
            cursor: zoom-in;
            transition: transform 0.18s ease, border-color 0.18s ease;
        }
        .c-media-strip.media-only .c-media-img,
        .c-media-strip.media-only .c-media-video {
            max-height: 225px;
        }
        .c-media-img:hover,
        .c-media-video:hover {
            transform: scale(1.015);
            border-color: var(--accent);
        }
        .c-media-loading {
            width: 100%;
            height: 150px;
            border-radius: 9px;
            border: 1px solid rgba(255, 255, 255, 0.06);
            background: linear-gradient(90deg, rgba(255,255,255,0.03) 25%, rgba(255,255,255,0.07) 50%, rgba(255,255,255,0.03) 75%);
            background-size: 200% 100%;
            animation: shimmer 1.2s infinite linear;
        }
        .c-quote {
            margin: 3px 0;
            padding: 3px 9px;
            border-left: 2px solid var(--accent);
            background: rgba(139, 92, 246, 0.08);
            border-radius: 0 6px 6px 0;
            color: var(--text-2);
            font-style: italic;
        }
        .c-ext-link {
            color: #c4b5fd;
            text-decoration: underline;
            text-underline-offset: 2px;
        }
        .c-ext-link:hover { color: #ede9fe; }

        .c-foot {
            display: flex;
            align-items: center;
            gap: 14px;
            margin-top: auto;
            padding-top: 8px;
            font-size: 11px;
            color: var(--text-3);
            font-variant-numeric: tabular-nums;
            flex-shrink: 0;
        }
        .c-foot-item {
            display: inline-flex;
            align-items: center;
            gap: 5px;
        }
        .curtain-empty {
            text-align: center;
            padding: 44px 16px;
            color: var(--text-3);
            font-size: 13px;
        }
        .curtain-loading {
            display: grid;
            grid-template-columns: repeat(auto-fill, minmax(285px, 1fr));
            gap: 13px;
            max-height: clamp(275px, 43vh, 375px);
            overflow: hidden;
        }
        @media (max-width: 680px) { .curtain-loading { grid-template-columns: 1fr; } }
        .curtain-skel {
            aspect-ratio: 1 / 1;
            border-radius: 13px;
            border: 1px solid rgba(255, 255, 255, 0.05);
            background: linear-gradient(90deg, rgba(255,255,255,0.03) 25%, rgba(255,255,255,0.07) 50%, rgba(255,255,255,0.03) 75%);
            background-size: 200% 100%;
            animation: shimmer 1.3s infinite linear;
        }

        /* Lightbox for zoomed Trakt comment images/GIFs */
        .lightbox {
            position: fixed;
            inset: 0;
            z-index: 100001;
            background: rgba(4, 5, 12, 0.88);
            backdrop-filter: blur(12px);
            display: flex;
            align-items: center;
            justify-content: center;
            padding: 28px;
            cursor: zoom-out;
        }
        .lightbox img,
        .lightbox video {
            max-width: 92vw;
            max-height: 88vh;
            border-radius: 12px;
            box-shadow: 0 24px 80px rgba(0, 0, 0, 0.75);
            border: 1px solid rgba(255, 255, 255, 0.16);
        }

        @media (max-width: 720px) {
            .ep-banner { flex-direction: column; gap: 14px; }
            .ep-banner-right { flex-direction: row; align-items: center; justify-content: space-between; }
            .ep-banner-date-box { align-items: flex-start; text-align: left; }
        }

        /* Shows Poster Grid */
        .shows-grid {
            display: grid;
            grid-template-columns: repeat(auto-fill, minmax(170px, 1fr));
            gap: 18px;
        }
        .show-card {
            border-radius: 14px;
            overflow: hidden;
            border: 1px solid var(--line);
            background: var(--surface);
            cursor: pointer;
            display: flex;
            flex-direction: column;
            transition: transform 0.16s, border-color 0.16s;
        }
        .show-card:hover {
            transform: translateY(-2px);
            border-color: rgba(139, 92, 246, 0.7);
            box-shadow: 0 8px 24px rgba(123, 91, 245, 0.16);
        }
        .show-card.status-done:hover {
            border-color: rgba(52, 211, 153, 0.65);
            box-shadow: 0 8px 24px rgba(16, 185, 129, 0.16);
        }
        .show-card.status-dropped {
            border-color: rgba(244, 63, 94, 0.28);
        }
        .show-card.status-dropped:hover {
            border-color: rgba(244, 63, 94, 0.65);
            box-shadow: 0 8px 24px rgba(244, 63, 94, 0.16);
        }
        .show-card.hidden-card { opacity: 0.42; }
        .show-prog-track {
            width: 100%;
            height: 4px;
            background: rgba(255, 255, 255, 0.08);
            overflow: hidden;
            flex-shrink: 0;
        }
        .show-prog-fill {
            height: 100%;
            border-radius: 0 99px 99px 0;
            transition: width 0.25s ease;
        }
        .show-prog-fill.is-done {
            background: linear-gradient(90deg, #10b981, #34d399);
            box-shadow: 0 0 10px rgba(52, 211, 153, 0.55);
        }
        .show-prog-fill.is-watching {
            background: linear-gradient(90deg, #7c3aed, #a78bfa);
            box-shadow: 0 0 10px rgba(139, 92, 246, 0.5);
        }
        .show-prog-fill.is-dropped {
            background: linear-gradient(90deg, #dc2626, #fb7185);
            box-shadow: 0 0 10px rgba(244, 63, 94, 0.55);
        }
        .show-stat-text {
            font-size: 11px;
            font-weight: 600;
            color: var(--text-3);
            font-variant-numeric: tabular-nums;
            white-space: nowrap;
        }
        .show-stat-text.is-done { color: #6ee7b7; }
        .show-stat-text.is-watching { color: #c4b5fd; }
        .show-stat-text.is-dropped { color: #fda4af; }
        .show-foot-acts {
            display: inline-flex;
            align-items: center;
            gap: 8px;
        }
        .show-poster-wrap {
            position: relative;
            aspect-ratio: 2 / 3;
            background: rgba(255,255,255,0.04);
            overflow: hidden;
        }
        .show-poster { width: 100%; height: 100%; object-fit: cover; display: block; }
        .show-next {
            position: absolute;
            left: 8px;
            right: 8px;
            bottom: 8px;
            padding: 4px 8px;
            border-radius: 6px;
            background: rgba(8, 10, 14, 0.86);
            backdrop-filter: blur(8px);
            border: 1px solid rgba(255,255,255,0.12);
            font-size: 11px;
            font-weight: 700;
            color: var(--text);
            text-align: center;
            font-variant-numeric: tabular-nums;
        }
        .show-next.today { color: var(--accent-light); border-color: rgba(139, 92, 246, 0.6); }
        .show-body {
            padding: 10px 11px;
            display: flex;
            flex-direction: column;
            gap: 4px;
            flex: 1;
        }
        .show-name {
            font-size: 13px;
            font-weight: 700;
            white-space: nowrap;
            overflow: hidden;
            text-overflow: ellipsis;
        }
        .show-sub {
            font-size: 11.5px;
            color: var(--text-3);
            white-space: nowrap;
            overflow: hidden;
            text-overflow: ellipsis;
        }
        .show-foot {
            margin-top: auto;
            padding-top: 6px;
            display: flex;
            flex-direction: column;
            align-items: flex-start;
            gap: 5px;
        }
        .mini-link {
            border: none;
            background: transparent;
            color: var(--text-3);
            font-family: inherit;
            font-size: 11px;
            font-weight: 600;
            padding: 0;
            cursor: pointer;
            white-space: nowrap;
        }
        .mini-link:hover { color: var(--text); }

        /* ==================== VISUAL STATS DASHBOARD ==================== */
        .stats-hero {
            position: relative;
            border-radius: 16px;
            border: 1px solid var(--line);
            background: radial-gradient(circle at 86% 18%, rgba(116, 82, 235, 0.08), transparent 52%),
                        radial-gradient(circle at 14% 86%, rgba(82, 54, 175, 0.06), transparent 54%),
                        #19172C;
            padding: 22px 24px 12px;
            margin-bottom: 12px;
            overflow: hidden;
        }
        .hero-expand-wrap {
            display: flex;
            justify-content: center;
            align-items: center;
            margin-top: 16px;
        }
        .hero-expand-handle {
            display: inline-flex;
            flex-direction: column;
            align-items: center;
            justify-content: center;
            gap: 3px;
            padding: 6px 36px 2px;
            border: 0;
            background: transparent;
            cursor: pointer;
            outline: none;
            color: rgba(196, 181, 253, 0.52);
            transition: color 0.18s ease;
        }
        .hero-expand-bar {
            width: 48px;
            height: 3.5px;
            border-radius: 999px;
            background: linear-gradient(90deg, rgba(139, 92, 246, 0.28), rgba(196, 181, 253, 0.72), rgba(139, 92, 246, 0.28));
            transition: width 0.2s cubic-bezier(0.22, 1, 0.36, 1), background 0.2s ease, box-shadow 0.2s ease;
        }
        .hero-expand-chev {
            display: inline-flex;
            align-items: center;
            justify-content: center;
            opacity: 0.55;
            transition: transform 0.22s ease, opacity 0.18s ease;
        }
        .hero-expand-chev svg {
            width: 13px;
            height: 13px;
            display: block;
        }
        .hero-expand-handle:hover .hero-expand-bar,
        .hero-expand-handle:focus-visible .hero-expand-bar {
            width: 76px;
            background: linear-gradient(90deg, rgba(139, 92, 246, 0.55), #ddd6fe, rgba(139, 92, 246, 0.55));
            box-shadow: 0 0 12px rgba(167, 139, 250, 0.5);
        }
        .hero-expand-handle:hover .hero-expand-chev,
        .hero-expand-handle:focus-visible .hero-expand-chev {
            opacity: 0.95;
            color: #e9d5ff;
        }
        .hero-expand-handle.is-open .hero-expand-chev {
            transform: rotate(180deg);
        }
        .hero-insights-body {
            margin-top: 18px;
            padding-top: 18px;
            border-top: 1px solid rgba(139, 92, 246, 0.14);
            display: flex;
            flex-direction: column;
            gap: 14px;
            animation: tvtcFadeIn 180ms ease;
        }
        @keyframes tvtcFadeIn {
            from { opacity: 0; transform: translateY(-4px); }
            to { opacity: 1; transform: translateY(0); }
        }
        .hi-top-grid {
            display: grid;
            grid-template-columns: repeat(3, minmax(0, 1fr));
            gap: 12px;
        }
        .hi-bot-grid {
            display: grid;
            grid-template-columns: repeat(2, minmax(0, 1fr));
            gap: 12px;
        }
        @media (max-width: 860px) {
            .hi-top-grid, .hi-bot-grid { grid-template-columns: 1fr; }
        }
        .hi-card {
            border-radius: 14px;
            border: 1px solid rgba(255, 255, 255, 0.06);
            background: rgba(13, 11, 26, 0.44);
            padding: 15px 16px;
            display: flex;
            flex-direction: column;
            gap: 8px;
            min-width: 0;
        }
        .hi-head {
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: 8px;
        }
        .hi-kicker {
            font-size: 10.5px;
            font-weight: 700;
            letter-spacing: 0.08em;
            text-transform: uppercase;
            color: var(--accent-light);
        }
        .hi-big {
            font-size: 24px;
            font-weight: 800;
            letter-spacing: -0.025em;
            color: #fff;
            line-height: 1.15;
            font-variant-numeric: tabular-nums;
        }
        .hi-sub {
            font-size: 12px;
            color: var(--text-2);
            line-height: 1.45;
        }
        .hi-link {
            color: #c4b5fd;
            cursor: pointer;
            font-weight: 600;
        }
        .hi-link:hover { text-decoration: underline; color: #fff; }
        .hi-prog-track {
            height: 7px;
            border-radius: 99px;
            background: rgba(255, 255, 255, 0.08);
            overflow: hidden;
            margin-top: 2px;
        }
        .hi-prog-fill {
            height: 100%;
            border-radius: 99px;
            background: linear-gradient(90deg, #6d28d9, #a78bfa);
        }
        .hi-grave-list {
            display: flex;
            flex-direction: column;
            gap: 6px;
            margin-top: 4px;
            max-height: 196px;
            overflow-y: auto;
            padding-right: 4px;
            scrollbar-width: auto;
            scrollbar-color: auto;
        }
        .hi-grave-list::-webkit-scrollbar { width: 4px; }
        .hi-grave-list::-webkit-scrollbar-button { display: none; width: 0; height: 0; }
        .hi-grave-list::-webkit-scrollbar-track { background: transparent; }
        .hi-grave-list::-webkit-scrollbar-thumb { background: rgba(167, 139, 250, 0.25); border-radius: 999px; }
        .hi-grave-list::-webkit-scrollbar-thumb:hover { background: rgba(167, 139, 250, 0.55); }
        .hi-grave-row {
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: 10px;
            padding: 6px 8px;
            border-radius: 8px;
            background: rgba(255, 255, 255, 0.03);
            border: 1px solid rgba(255, 255, 255, 0.05);
            cursor: pointer;
            transition: background 0.14s ease, border-color 0.14s ease;
        }
        .hi-grave-row:hover {
            background: rgba(139, 92, 246, 0.14);
            border-color: rgba(167, 139, 250, 0.32);
        }
        .hi-grave-name {
            font-size: 12.5px;
            font-weight: 600;
            color: #f3f4f6;
            white-space: nowrap;
            overflow: hidden;
            text-overflow: ellipsis;
            min-width: 0;
        }
        .hi-grave-meta {
            font-size: 11px;
            color: var(--text-3);
            white-space: nowrap;
            font-variant-numeric: tabular-nums;
            flex: none;
        }
        .hi-mode-tabs {
            display: inline-flex;
            padding: 2px;
            border-radius: 999px;
            background: rgba(255, 255, 255, 0.06);
            border: 1px solid rgba(255, 255, 255, 0.08);
            gap: 2px;
        }
        .hi-mode-btn {
            border: 0;
            background: transparent;
            color: var(--text-3);
            font-family: inherit;
            font-size: 11px;
            font-weight: 700;
            padding: 3px 9px;
            border-radius: 999px;
            cursor: pointer;
            transition: background 0.14s, color 0.14s;
        }
        .hi-mode-btn.active {
            background: rgba(124, 58, 237, 0.45);
            color: #fff;
        }
        .hi-origin-list {
            display: flex;
            flex-direction: column;
            gap: 7px;
            margin-top: 4px;
        }
        .hi-origin-row {
            display: flex;
            flex-direction: column;
            gap: 4px;
        }
        .hi-origin-top {
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: 8px;
            font-size: 12px;
        }
        .hi-origin-lbl {
            display: inline-flex;
            align-items: center;
            gap: 7px;
            color: #f3f4f6;
            font-weight: 600;
            min-width: 0;
        }
        .hi-code-chip {
            display: inline-flex;
            align-items: center;
            justify-content: center;
            min-width: 26px;
            height: 18px;
            padding: 0 5px;
            border-radius: 4px;
            background: rgba(124, 58, 237, 0.24);
            border: 1px solid rgba(167, 139, 250, 0.28);
            color: #ddd6fe;
            font-size: 10px;
            font-weight: 800;
            letter-spacing: 0.04em;
            flex-shrink: 0;
        }
        .hi-flag-img {
            width: 22px;
            height: 15px;
            border-radius: 3px;
            object-fit: cover;
            display: block;
            flex-shrink: 0;
            border: 1px solid rgba(255, 255, 255, 0.16);
            box-shadow: 0 1px 4px rgba(0, 0, 0, 0.4);
            background: rgba(255, 255, 255, 0.06);
        }
        .hi-origin-val {
            font-size: 11.5px;
            color: var(--text-3);
            font-variant-numeric: tabular-nums;
            white-space: nowrap;
        }
        .hi-origin-track {
            height: 6px;
            border-radius: 99px;
            background: rgba(255, 255, 255, 0.07);
            overflow: hidden;
        }
        .hi-origin-bar {
            height: 100%;
            border-radius: 99px;
            background: linear-gradient(90deg, #5b21b6, #8b5cf6);
        }
        .hi-cache-foot {
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: 10px;
            flex-wrap: wrap;
            padding-top: 6px;
            border-top: 1px solid rgba(255, 255, 255, 0.06);
            font-size: 11px;
            color: var(--text-3);
        }
        .hi-resync-btn {
            border: 1px solid rgba(139, 92, 246, 0.28);
            background: rgba(109, 40, 217, 0.14);
            color: #c4b5fd;
            border-radius: 999px;
            padding: 3px 10px;
            font-family: inherit;
            font-size: 11px;
            font-weight: 600;
            cursor: pointer;
        }
        .hi-resync-btn:hover { background: rgba(109, 40, 217, 0.28); color: #fff; }
        .stats-hero-top {
            display: flex;
            flex-wrap: wrap;
            align-items: flex-start;
            justify-content: space-between;
            gap: 20px;
        }
        .stats-eyebrow {
            font-size: 11px;
            font-weight: 700;
            letter-spacing: 0.1em;
            text-transform: uppercase;
            color: var(--accent-light);
            margin-bottom: 10px;
        }
        .time-odometer {
            display: flex;
            align-items: baseline;
            gap: 24px;
            flex-wrap: wrap;
        }
        .odo-unit {
            display: flex;
            align-items: baseline;
            gap: 7px;
        }
        .odo-val {
            font-size: 46px;
            font-weight: 800;
            letter-spacing: -0.04em;
            line-height: 1;
            font-variant-numeric: tabular-nums;
            color: #fff;
        }
        .odo-lbl {
            font-size: 13px;
            font-weight: 600;
            color: var(--text-3);
            text-transform: uppercase;
            letter-spacing: 0.05em;
        }
        .persona-pill {
            display: inline-flex;
            flex-direction: column;
            align-items: flex-end;
            gap: 4px;
            padding: 12px 16px;
            border-radius: 12px;
            border: 1px solid var(--line);
            background: rgba(13, 11, 26, 0.36);
        }
        .persona-kicker {
            font-size: 10.5px;
            font-weight: 700;
            letter-spacing: 0.08em;
            text-transform: uppercase;
            color: var(--text-3);
        }
        .persona-name {
            font-size: 15px;
            font-weight: 700;
            color: var(--accent-light);
        }
        .persona-sub {
            font-size: 12px;
            color: var(--text-2);
        }

        /* Split bar (TV vs Movies) */
        .split-wrap { margin-top: 22px; }
        .split-bar {
            height: 10px;
            border-radius: 99px;
            background: rgba(255,255,255,0.08);
            overflow: hidden;
            display: flex;
            gap: 2px;
        }
        .split-tv { background: var(--accent); height: 100%; border-radius: 99px 0 0 99px; transition: width 0.5s ease; }
        .split-mv { background: var(--emerald); height: 100%; border-radius: 0 99px 99px 0; transition: width 0.5s ease; }
        .split-legend {
            display: flex;
            align-items: center;
            justify-content: space-between;
            flex-wrap: wrap;
            gap: 12px;
            margin-top: 9px;
            font-size: 12.5px;
            color: var(--text-2);
            font-variant-numeric: tabular-nums;
        }
        .leg-item { display: inline-flex; align-items: center; gap: 7px; }
        .leg-dot { width: 8px; height: 8px; border-radius: 2px; }

        /* Fun Comparisons Strip */
        .fun-strip {
            display: grid;
            grid-template-columns: repeat(3, 1fr);
            gap: 12px;
            margin-top: 18px;
            padding-top: 18px;
            border-top: 1px solid var(--line);
        }
        @media (max-width: 720px) { .fun-strip { grid-template-columns: 1fr; } }
        .fun-fact {
            font-size: 12.5px;
            color: var(--text-2);
            line-height: 1.45;
        }
        .fun-fact strong {
            color: #fff;
            font-variant-numeric: tabular-nums;
        }

        /* Compact 6-card KPI Strip */
        .kpi-grid {
            display: grid;
            grid-template-columns: repeat(6, minmax(0, 1fr));
            gap: 10px;
            margin-bottom: 0;
        }
        @media (max-width: 1120px) { .kpi-grid { grid-template-columns: repeat(3, minmax(0, 1fr)); } }
        @media (max-width: 680px) { .kpi-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
        .kpi-card {
            padding: 13px 15px;
            border-radius: 14px;
            border: 1px solid var(--line);
            background: var(--surface);
            min-width: 0;
        }
        .kpi-head {
            display: flex;
            align-items: center;
            justify-content: space-between;
            color: var(--text-3);
            font-size: 11.5px;
            font-weight: 600;
            margin-bottom: 7px;
            gap: 6px;
        }
        .kpi-val {
            font-size: 24px;
            font-weight: 800;
            letter-spacing: -0.03em;
            line-height: 1.1;
            font-variant-numeric: tabular-nums;
            color: #fff;
        }
        .kpi-sub {
            margin-top: 5px;
            font-size: 11px;
            color: var(--text-3);
            font-variant-numeric: tabular-nums;
            white-space: nowrap;
            overflow: hidden;
            text-overflow: ellipsis;
        }

        /* Visual Charts Grids */
        .charts-grid {
            display: grid;
            grid-template-columns: repeat(2, minmax(0, 1fr));
            gap: 12px;
            margin-bottom: 0;
        }
        .charts-grid-3 {
            display: grid;
            grid-template-columns: minmax(0, 0.92fr) minmax(0, 1.38fr) minmax(0, 1fr);
            gap: 12px;
            margin-bottom: 0;
        }
        .charts-grid-4 {
            display: grid;
            grid-template-columns: repeat(2, minmax(0, 1fr));
            gap: 12px;
            margin-bottom: 0;
        }
        @media (min-width: 1540px) {
            .charts-grid-4 { grid-template-columns: repeat(4, minmax(0, 1fr)); }
        }
        .charts-grid-3 > .panel,
        .charts-grid-4 > .panel {
            min-width: 0;
            padding: 14px 16px;
        }
        .charts-grid-3 .vchart,
        .charts-grid-4 .vchart {
            height: 98px;
            gap: 4px;
            padding-top: 8px;
        }
        .charts-grid-3 .vbar,
        .charts-grid-4 .vbar { max-width: 24px; }
        .charts-grid-3 .vval,
        .charts-grid-4 .vval { font-size: 10px; }
        .charts-grid-3 .vlbl,
        .charts-grid-4 .vlbl { font-size: 10.5px; }
        @media (max-width: 1120px) {
            .charts-grid-3 { grid-template-columns: repeat(2, minmax(0, 1fr)); }
        }
        @media (max-width: 860px) {
            .charts-grid, .charts-grid-3, .charts-grid-4 { grid-template-columns: 1fr; }
        }

        /* 3-Panel Asymmetric Bento Grid: Left Recently Logged (wider) + Right Stack (Top Networks over Top Genres) */
        .stats-trio-grid {
            display: grid;
            grid-template-columns: minmax(0, 1.42fr) minmax(0, 1fr);
            gap: 12px;
            align-items: stretch;
        }
        .stats-trio-left {
            display: flex;
            flex-direction: column;
            min-width: 0;
        }
        .stats-trio-left > .panel {
            flex: 1;
            display: flex;
            flex-direction: column;
        }
        .stats-trio-left .feed-list {
            flex: 1;
            justify-content: space-between;
        }
        .stats-trio-right {
            display: flex;
            flex-direction: column;
            gap: 12px;
            min-width: 0;
        }
        .stats-trio-right > .panel {
            flex: 1;
            display: flex;
            flex-direction: column;
            justify-content: flex-start;
        }
        .stats-trio-right .hbar-list { gap: 7px; }
        .stats-trio-right .hbar-item { gap: 3px; }
        .stats-trio-right .hbar-track { height: 5px; }
        @media (max-width: 860px) {
            .stats-trio-grid { grid-template-columns: 1fr; }
        }

        .panel {
            padding: 16px 18px;
            border-radius: 16px;
            border: 1px solid var(--line);
            background: var(--surface);
        }
        .panel.panel-shell {
            background: var(--surface-shell);
            border-color: rgba(255, 255, 255, 0.055);
        }
        .panel-head {
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: 10px;
            margin-bottom: 12px;
            flex-wrap: wrap;
        }
        .panel-title {
            font-size: 14px;
            font-weight: 700;
            color: var(--text);
            letter-spacing: -0.01em;
        }
        .panel-sub {
            font-size: 11.5px;
            color: var(--text-3);
        }

        /* Horizontal Weighted Bars (Genres & Networks) */
        .hbar-list { display: flex; flex-direction: column; gap: 8px; }
        .hbar-item { display: flex; flex-direction: column; gap: 4px; }
        .hbar-top {
            display: flex;
            align-items: center;
            justify-content: space-between;
            font-size: 12px;
        }
        .hbar-name { font-weight: 600; color: var(--text-2); }
        .hbar-count { font-variant-numeric: tabular-nums; color: var(--text-3); font-size: 11.5px; }
        .hbar-track {
            height: 6px;
            border-radius: 99px;
            background: rgba(255,255,255,0.06);
            overflow: hidden;
        }
        .hbar-fill {
            height: 100%;
            border-radius: 99px;
            background: var(--accent);
            transition: width 0.5s ease;
        }

        /* Vertical Bar Charts (Weekly Rhythm & Rating Histogram) */
        .vchart {
            display: flex;
            align-items: flex-end;
            gap: 7px;
            height: 118px;
            padding-top: 12px;
        }
        .vcol {
            flex: 1;
            height: 100%;
            display: flex;
            flex-direction: column;
            align-items: center;
            justify-content: flex-end;
            gap: 6px;
        }
        .vval {
            font-size: 10.5px;
            color: var(--text-3);
            font-variant-numeric: tabular-nums;
            min-height: 14px;
        }
        .vbar-wrap {
            width: 100%;
            flex: 1;
            display: flex;
            align-items: flex-end;
            justify-content: center;
        }
        .vbar {
            width: 100%;
            max-width: 34px;
            min-height: 4px;
            border-radius: 5px 5px 2px 2px;
            background: rgba(255, 255, 255, 0.16);
            transition: height 0.4s ease, background 0.2s;
        }
        .vcol.peak .vbar { background: var(--accent); }
        .vcol.peak .vval, .vcol.peak .vlbl { color: var(--accent-light); font-weight: 700; }
        .vlbl {
            font-size: 11px;
            color: var(--text-3);
            font-variant-numeric: tabular-nums;
        }

        /* Top Most-Watched Shows / Movies Poster Leaderboard */
        .top-shows-grid {
            display: grid;
            grid-template-columns: repeat(auto-fill, minmax(122px, 1fr));
            gap: 10px;
        }
        .top-show {
            position: relative;
            border-radius: 12px;
            overflow: hidden;
            border: 1px solid var(--line);
            background: var(--surface-mini);
            cursor: pointer;
            transition: transform 0.15s, border-color 0.15s;
        }
        .top-show:hover { transform: translateY(-2px); border-color: var(--accent); }
        .top-show-poster-wrap {
            position: relative;
            aspect-ratio: 2 / 3;
            background: rgba(255,255,255,0.04);
        }
        .top-show-poster { width: 100%; height: 100%; object-fit: cover; display: block; }
        .rank-badge {
            position: absolute;
            top: 7px;
            left: 7px;
            width: 24px;
            height: 24px;
            border-radius: 6px;
            background: rgba(8, 10, 14, 0.86);
            border: 1px solid rgba(255,255,255,0.16);
            color: #fff;
            font-size: 11.5px;
            font-weight: 800;
            display: flex;
            align-items: center;
            justify-content: center;
        }
        .top-show:first-child .rank-badge {
            background: var(--accent);
            color: #fff;
            border-color: var(--accent);
        }
        .top-show-info { padding: 8px 9px; }
        .top-show-name {
            font-size: 12px;
            font-weight: 700;
            white-space: nowrap;
            overflow: hidden;
            text-overflow: ellipsis;
        }
        .top-show-stat {
            margin-top: 2px;
            font-size: 11px;
            color: var(--text-3);
            font-variant-numeric: tabular-nums;
        }

        /* Milestones Grid (Compact 6-column grid) */
        .milestones-grid {
            display: grid;
            grid-template-columns: repeat(6, minmax(0, 1fr));
            gap: 7px;
        }
        @media (max-width: 1180px) { .milestones-grid { grid-template-columns: repeat(4, minmax(0, 1fr)); } }
        @media (max-width: 860px) { .milestones-grid { grid-template-columns: repeat(3, minmax(0, 1fr)); } }
        @media (max-width: 560px) { .milestones-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
        .milestone {
            padding: 8px 10px;
            border-radius: 10px;
            border: 1px solid var(--line);
            background: var(--surface-mini);
            min-width: 0;
        }
        .milestone.done {
            border-color: rgba(52, 211, 153, 0.32);
            background: rgba(52, 211, 153, 0.06);
        }
        .ms-top {
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: 5px;
            font-size: 11.5px;
            font-weight: 700;
            margin-bottom: 5px;
        }
        .ms-top > span:first-child {
            white-space: nowrap;
            overflow: hidden;
            text-overflow: ellipsis;
            min-width: 0;
        }
        .ms-top svg { width: 12px; height: 12px; flex-shrink: 0; }
        .milestone.done .ms-top { color: var(--emerald); }
        .ms-bar {
            height: 4px;
            border-radius: 99px;
            background: rgba(255,255,255,0.08);
            overflow: hidden;
        }
        .ms-fill {
            height: 100%;
            border-radius: 99px;
            background: var(--text-3);
        }
        .milestone.done .ms-fill { background: var(--emerald); }
        .ms-sub {
            margin-top: 4px;
            font-size: 10px;
            color: var(--text-3);
            font-variant-numeric: tabular-nums;
            white-space: nowrap;
            overflow: hidden;
            text-overflow: ellipsis;
        }

        /* Recent Watch Feed */
        .feed-list { display: flex; flex-direction: column; gap: 6px; }
        .feed-row {
            display: flex;
            align-items: center;
            gap: 10px;
            padding: 5px 8px;
            border-radius: 10px;
            border: 1px solid transparent;
            background: rgba(26, 24, 46, 0.56);
            cursor: pointer;
            transition: background 0.15s, border-color 0.15s;
        }
        .feed-row:hover { background: var(--surface-hover); border-color: var(--line); }
        .feed-poster {
            width: 30px;
            height: 44px;
            border-radius: 5px;
            object-fit: cover;
            background: rgba(255,255,255,0.06);
            flex-shrink: 0;
        }
        .feed-info { flex: 1; min-width: 0; }
        .feed-title { font-size: 13px; font-weight: 700; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
        .feed-sub { font-size: 11.5px; color: var(--text-3); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; margin-top: 2px; }
        .feed-when { font-size: 11px; color: var(--text-3); white-space: nowrap; }

        /* Empty & Loading */
        .empty {
            text-align: center;
            padding: 68px 20px;
            border-radius: 16px;
            border: 1px solid var(--line);
            background: var(--surface);
        }
        .empty h3 { margin: 0 0 8px; font-size: 17px; font-weight: 700; }
        .empty p { margin: 0 auto 18px; max-width: 440px; font-size: 13px; color: var(--text-3); line-height: 1.6; }

        .skeleton-grid {
            display: grid;
            grid-template-columns: repeat(auto-fill, minmax(360px, 1fr));
            gap: 12px;
        }
        .skeleton {
            height: 98px;
            border-radius: 11px;
            background: linear-gradient(90deg, rgba(255,255,255,0.03) 25%, rgba(255,255,255,0.07) 50%, rgba(255,255,255,0.03) 75%);
            background-size: 200% 100%;
            animation: shimmer 1.4s infinite linear;
        }
        @keyframes shimmer {
            0% { background-position: 200% 0; }
            100% { background-position: -200% 0; }
        }

        /* Modal */
        .modal-backdrop {
            position: fixed;
            inset: 0;
            z-index: 99999;
            background: rgba(4, 7, 10, 0.78);
            backdrop-filter: blur(10px);
            display: flex;
            align-items: center;
            justify-content: center;
            padding: 20px;
        }
        .modal {
            width: 100%;
            max-width: 500px;
            max-height: 90vh;
            overflow-y: auto;
            border-radius: 16px;
            border: 1px solid var(--line-strong);
            background: #19172C;
            box-shadow: 0 24px 70px rgba(0,0,0,0.65);
            padding: 22px 24px;
        }
        .modal-head {
            display: flex;
            align-items: flex-start;
            justify-content: space-between;
            gap: 12px;
            margin-bottom: 16px;
        }
        .modal-title { font-size: 18px; font-weight: 700; }
        .modal-sub { font-size: 12.5px; color: var(--text-3); margin-top: 4px; line-height: 1.5; }
        .step-box {
            padding: 14px;
            border-radius: 10px;
            border: 1px solid var(--line);
            background: rgba(255,255,255,0.025);
            margin-bottom: 12px;
        }
        .step-title { font-size: 13px; font-weight: 700; margin-bottom: 7px; }
        .step-hint { font-size: 12px; color: var(--text-3); line-height: 1.5; margin-bottom: 9px; }
        .code-copy-row {
            display: flex;
            align-items: center;
            gap: 8px;
            background: rgba(0,0,0,0.35);
            border: 1px solid var(--line);
            border-radius: 7px;
            padding: 6px 10px;
            font-family: Consolas, monospace;
            font-size: 12px;
            color: var(--accent-light);
        }
        .code-copy-row span { flex: 1; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
        .field { margin-bottom: 10px; }
        .field label { display: block; font-size: 11.5px; color: var(--text-3); margin-bottom: 5px; font-weight: 600; }
        .field input {
            width: 100%;
            height: 36px;
            padding: 0 11px;
            border-radius: 7px;
            border: 1px solid var(--line-strong);
            background: rgba(0,0,0,0.35);
            color: #fff;
            font-family: Consolas, monospace;
            font-size: 12.5px;
            outline: none;
        }
        .field input:focus { border-color: var(--accent); }
        .err-box {
            padding: 10px 12px;
            border-radius: 8px;
            background: rgba(251, 113, 133, 0.14);
            border: 1px solid rgba(251, 113, 133, 0.4);
            color: #fda4af;
            font-size: 12.5px;
            margin-bottom: 10px;
        }
        .native-row {
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: 10px;
            flex-wrap: wrap;
            padding-top: 12px;
            margin-top: 12px;
            border-top: 1px solid var(--line);
            font-size: 12px;
            color: var(--text-3);
        }

        /* Toast */
        .toast {
            position: fixed;
            bottom: 24px;
            right: 24px;
            z-index: 100000;
            padding: 10px 15px;
            border-radius: 12px;
            background: #19172C;
            border: 1px solid var(--line-strong);
            color: var(--text);
            font-size: 12.5px;
            font-weight: 600;
            box-shadow: 0 12px 32px rgba(0,0,0,0.5);
        }
        .toast.success { border-color: rgba(52, 211, 153, 0.6); color: #a7f3d0; }
        .toast.error { border-color: rgba(251, 113, 133, 0.6); color: #fecdd3; }

        /* Upcoming Segmented View Toggle + Show Accordion Groups */
        .view-seg {
            display: inline-flex;
            align-items: center;
            padding: 3px;
            border-radius: 999px;
            background: var(--surface);
            border: 1px solid var(--line);
            gap: 2px;
        }
        .view-seg-btn {
            border: 0;
            background: transparent;
            color: var(--text-3);
            font-size: 12px;
            font-weight: 600;
            padding: 5px 12px;
            border-radius: 999px;
            cursor: pointer;
            transition: background 0.15s, color 0.15s;
            white-space: nowrap;
        }
        .view-seg-btn:hover { color: var(--text); }
        .view-seg-btn.active {
            background: rgba(139, 92, 246, 0.22);
            color: #f3efff;
            box-shadow: inset 0 0 0 1px rgba(139, 92, 246, 0.45);
        }

        .show-group-list {
            display: flex;
            flex-direction: column;
            gap: 12px;
        }
        .show-group {
            border-radius: 16px;
            border: 1px solid var(--line);
            background: var(--surface);
            overflow: hidden;
            transition: border-color 0.18s;
        }
        .show-group.is-expanded {
            border-color: rgba(139, 92, 246, 0.45);
        }
        .show-group-head {
            position: relative;
            width: 100%;
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: 14px;
            padding: 13px 16px;
            border: 0;
            background: transparent;
            color: var(--text);
            cursor: pointer;
            text-align: left;
            overflow: hidden;
        }
        .show-group-head:hover .show-group-scrim {
            background: linear-gradient(90deg, rgba(16, 18, 28, 0.90) 0%, rgba(16, 18, 28, 0.72) 55%, rgba(16, 18, 28, 0.86) 100%);
        }
        .show-group-art {
            position: absolute;
            inset: 0;
            background-size: cover;
            background-position: center 25%;
            opacity: 0.34;
            filter: saturate(1.1);
            pointer-events: none;
        }
        .show-group-scrim {
            position: absolute;
            inset: 0;
            background: linear-gradient(90deg, rgba(14, 16, 24, 0.94) 0%, rgba(14, 16, 24, 0.78) 55%, rgba(14, 16, 24, 0.90) 100%);
            transition: background 0.18s;
            pointer-events: none;
        }
        .show-group-left,
        .show-group-right {
            position: relative;
            z-index: 1;
            display: flex;
            align-items: center;
            gap: 14px;
            min-width: 0;
        }
        .show-group-poster {
            width: 44px;
            height: 64px;
            border-radius: 7px;
            object-fit: cover;
            flex-shrink: 0;
            border: 1px solid rgba(255, 255, 255, 0.12);
            background: rgba(0, 0, 0, 0.35);
        }
        .show-group-info {
            min-width: 0;
            display: flex;
            flex-direction: column;
            gap: 3px;
        }
        .show-group-title {
            font-size: 16px;
            font-weight: 700;
            color: #fff;
            letter-spacing: -0.015em;
            white-space: nowrap;
            overflow: hidden;
            text-overflow: ellipsis;
        }
        .show-group-sub {
            font-size: 12.5px;
            color: var(--text-2);
            white-space: nowrap;
            overflow: hidden;
            text-overflow: ellipsis;
        }
        .show-group-count {
            font-size: 11.5px;
            font-weight: 700;
            padding: 4px 10px;
            border-radius: 99px;
            background: rgba(139, 92, 246, 0.18);
            border: 1px solid rgba(139, 92, 246, 0.4);
            color: #ddd6fe;
            white-space: nowrap;
        }
        .show-group-chevron {
            width: 30px;
            height: 30px;
            border-radius: 50%;
            display: inline-flex;
            align-items: center;
            justify-content: center;
            background: rgba(255, 255, 255, 0.06);
            border: 1px solid rgba(255, 255, 255, 0.1);
            color: var(--text-2);
            transition: transform 0.22s ease, background 0.18s, color 0.18s;
            flex-shrink: 0;
        }
        .show-group.is-expanded .show-group-chevron {
            transform: rotate(180deg);
            background: rgba(139, 92, 246, 0.24);
            border-color: rgba(139, 92, 246, 0.5);
            color: #fff;
        }
        .show-group-body {
            display: none;
            padding: 12px;
            border-top: 1px solid var(--line);
            background: rgba(8, 10, 16, 0.45);
        }
        .show-group.is-expanded .show-group-body {
            display: block;
        }
        .show-group-body .banner-list {
            gap: 10px;
        }

        /* Stats Layout Reordering Toolbar & Handles */
        .stats-toolbar {
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: 10px;
            margin-bottom: 14px;
            flex-wrap: wrap;
        }
        .stats-toolbar-note {
            font-size: 12px;
            color: var(--text-3);
        }
        .stats-toolbar-acts {
            display: flex;
            align-items: center;
            gap: 8px;
        }
        .stats-sec-wrap {
            margin-bottom: 18px;
            border-radius: 16px;
            transition: transform 0.15s, border-color 0.15s, opacity 0.15s;
        }
        .stats-sec-wrap .charts-grid { margin-bottom: 0; }
        .stats-sec-wrap .stats-hero { margin-bottom: 0; }
        .stats-sec-wrap .kpi-grid { margin-bottom: 0; }
        .stats-sec-wrap.is-arranging {
            padding: 12px 14px;
            margin-bottom: 10px;
            border: 1px solid rgba(139, 92, 246, 0.35);
            background: rgba(139, 92, 246, 0.08);
            user-select: none;
            touch-action: none;
        }
        .stats-sec-wrap.is-arranging:hover {
            border-color: rgba(167, 139, 250, 0.65);
            background: rgba(139, 92, 246, 0.13);
        }
        .stats-sec-wrap.is-dragging {
            opacity: 0.92;
            border-color: #a78bfa;
            background: rgba(139, 92, 246, 0.24);
            box-shadow: 0 10px 28px rgba(0, 0, 0, 0.45);
            transform: scale(1.01);
        }
        .stats-sec-wrap.drag-over {
            border-style: solid;
            border-color: #c4b5fd;
            background: rgba(139, 92, 246, 0.16);
        }
        .stats-sec-bar {
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: 10px;
            padding: 2px 4px;
            cursor: grab;
        }
        .stats-sec-bar:active { cursor: grabbing; }
        .stats-sec-rank {
            width: 22px;
            height: 22px;
            border-radius: 6px;
            background: rgba(139, 92, 246, 0.25);
            color: #e9d5ff;
            font-size: 11px;
            font-weight: 800;
            display: inline-flex;
            align-items: center;
            justify-content: center;
            font-variant-numeric: tabular-nums;
        }
        .stats-sec-label {
            display: inline-flex;
            align-items: center;
            gap: 7px;
            font-size: 12px;
            font-weight: 700;
            color: #ddd6fe;
            letter-spacing: 0.01em;
        }
        .stats-sec-btns {
            display: inline-flex;
            align-items: center;
            gap: 5px;
        }
        .icon-sq {
            width: 28px;
            height: 28px;
            padding: 0;
            border-radius: 50%;
            border: 1px solid rgba(255, 255, 255, 0.1);
            background: rgba(255, 255, 255, 0.06);
            color: var(--text-2);
            display: inline-flex;
            align-items: center;
            justify-content: center;
            cursor: pointer;
            transition: background 0.15s, color 0.15s, border-color 0.15s;
        }
        .icon-sq:hover:not(:disabled) {
            background: rgba(139, 92, 246, 0.24);
            border-color: rgba(167, 139, 250, 0.55);
            color: #fff;
        }
        .icon-sq:disabled {
            opacity: 0.35;
            cursor: default;
        }
        .icon-sq.danger:hover:not(:disabled) {
            background: rgba(244, 63, 94, 0.22);
            border-color: rgba(244, 63, 94, 0.55);
            color: #fecdd3;
        }

        /* Custom Lists & Tier Lists */
        .clist-head-acts {
            display: inline-flex;
            align-items: center;
            gap: 8px;
            flex-wrap: wrap;
        }
        .clist-stack {
            display: flex;
            flex-direction: column;
            gap: 10px;
        }
        .clist-card {
            border-radius: 14px;
            border: 1px solid var(--line);
            background: var(--surface-mini);
            overflow: hidden;
        }
        .clist-card-head {
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: 12px;
            padding: 11px 14px 4px;
            flex-wrap: wrap;
        }
        .clist-add-btn {
            display: inline-flex;
            align-items: center;
            justify-content: center;
            gap: 5px;
            height: 28px;
            padding: 0 12px;
            border-radius: 999px;
            border: 1px solid rgba(167, 139, 250, 0.48);
            background: rgba(139, 92, 246, 0.24);
            color: #f5f3ff;
            font-family: inherit;
            font-size: 11.5px;
            font-weight: 700;
            cursor: pointer;
            transition: background 0.15s ease, border-color 0.15s ease, color 0.15s ease;
            white-space: nowrap;
        }
        .clist-add-btn:hover {
            background: var(--accent);
            border-color: var(--accent-light);
            color: #fff;
        }
        .clist-card-left {
            display: flex;
            align-items: center;
            gap: 10px;
            min-width: 0;
            flex-wrap: wrap;
        }
        .clist-type-tabs {
            display: inline-flex;
            align-items: center;
            gap: 2px;
            padding: 2px;
            border-radius: 999px;
            background: rgba(255, 255, 255, 0.05);
            border: 1px solid rgba(255, 255, 255, 0.09);
            flex-shrink: 0;
        }
        .clist-type-tab {
            display: inline-flex;
            align-items: center;
            gap: 5px;
            height: 24px;
            padding: 0 10px;
            border-radius: 999px;
            border: 0;
            background: transparent;
            color: rgba(255, 255, 255, 0.62);
            font-family: inherit;
            font-size: 11px;
            font-weight: 700;
            cursor: pointer;
            transition: background 0.14s ease, color 0.14s ease, box-shadow 0.14s ease;
            white-space: nowrap;
        }
        .clist-type-tab:hover:not(.active) {
            color: rgba(255, 255, 255, 0.92);
            background: rgba(255, 255, 255, 0.07);
        }
        .clist-type-tab.active {
            background: linear-gradient(135deg, #7b5bf5, #9f7aea);
            color: #ffffff;
            box-shadow: 0 2px 10px rgba(123, 91, 245, 0.36);
        }
        .clist-type-tab.is-drop-dest {
            background: rgba(52, 211, 153, 0.28);
            color: #a7f3d0;
            box-shadow: 0 0 0 1px rgba(52, 211, 153, 0.72);
        }
        .clist-type-tab-num {
            font-size: 10px;
            font-weight: 700;
            opacity: 0.78;
            font-variant-numeric: tabular-nums;
        }
        .clist-type-tab.active .clist-type-tab-num {
            opacity: 0.96;
        }
        .clist-tier-badge {
            min-width: 34px;
            height: 30px;
            padding: 0 9px;
            border-radius: 8px;
            display: inline-flex;
            align-items: center;
            justify-content: center;
            font-size: 14px;
            font-weight: 800;
            color: #0b0d12;
            flex-shrink: 0;
        }
        .clist-custom-dot {
            width: 11px;
            height: 11px;
            border-radius: 50%;
            flex-shrink: 0;
        }
        .clist-name {
            font-size: 14px;
            font-weight: 700;
            color: #fff;
        }
        .clist-count {
            font-size: 11.5px;
            color: var(--text-3);
            font-variant-numeric: tabular-nums;
        }
        .clist-acts {
            display: inline-flex;
            align-items: center;
            gap: 5px;
        }
        .clist-strip {
            display: flex;
            gap: 10px;
            padding: 6px 14px 10px;
            overflow-x: auto;
            align-items: flex-start;
            scrollbar-width: auto;
            scrollbar-color: auto;
        }
        .clist-strip::-webkit-scrollbar { height: 4px; }
        .clist-strip::-webkit-scrollbar-button { display: none; width: 0; height: 0; }
        .clist-strip::-webkit-scrollbar-track { background: transparent; margin: 0 14px; }
        .clist-strip::-webkit-scrollbar-thumb { background: rgba(167, 139, 250, 0.22); border-radius: 999px; }
        .clist-card:hover .clist-strip::-webkit-scrollbar-thumb { background: rgba(167, 139, 250, 0.42); }
        .clist-strip::-webkit-scrollbar-thumb:hover { background: rgba(167, 139, 250, 0.72); }
        .clist-strip::-webkit-scrollbar-corner { background: transparent; }
        .clist-item {
            position: relative;
            width: 96px;
            flex-shrink: 0;
            cursor: pointer;
        }
        .clist-item[data-clist-item] {
            cursor: grab;
            user-select: none;
            -webkit-user-select: none;
            touch-action: none;
        }
        .clist-item.is-drag-source {
            opacity: 0.24;
            transform: scale(0.94);
            transition: opacity 0.14s ease, transform 0.14s ease;
        }
        .clist-card {
            transition: border-color 0.16s ease, background-color 0.16s ease, box-shadow 0.16s ease;
        }
        .clist-card.is-drop-target {
            border-color: rgba(167, 139, 250, 0.72) !important;
            background: rgba(123, 91, 245, 0.12) !important;
            box-shadow: 0 0 0 1px rgba(167, 139, 250, 0.32), 0 12px 32px rgba(6, 5, 18, 0.45);
        }
        .clist-drag-ghost {
            position: fixed;
            top: 0;
            left: 0;
            width: 96px;
            pointer-events: none;
            z-index: 99999;
            will-change: transform;
            filter: drop-shadow(0 18px 34px rgba(0, 0, 0, 0.72));
        }
        .clist-drag-ghost .clist-poster-wrap {
            border: 1.5px solid rgba(196, 181, 253, 0.85);
            box-shadow: 0 0 22px rgba(123, 91, 245, 0.42);
            transform: scale(1.06) rotate(-2deg);
        }
        .clist-drag-ghost .clist-rm {
            display: none !important;
        }
        .clist-drop-caret {
            position: fixed;
            top: 0;
            left: 0;
            width: 3px;
            height: 140px;
            border-radius: 99px;
            background: linear-gradient(180deg, #ddd6fe, #7b5bf5);
            box-shadow: 0 0 14px rgba(167, 139, 250, 0.95);
            pointer-events: none;
            z-index: 99998;
            display: none;
        }
        .clist-poster-wrap {
            position: relative;
            width: 96px;
            height: 140px;
            border-radius: 8px;
            overflow: hidden;
            border: 1px solid rgba(255, 255, 255, 0.1);
            background: rgba(255, 255, 255, 0.04);
            transition: transform 0.15s, border-color 0.15s;
        }
        .clist-item:hover .clist-poster-wrap {
            transform: translateY(-2px);
            border-color: var(--accent);
        }
        .clist-poster {
            width: 100%;
            height: 100%;
            object-fit: cover;
            display: block;
            -webkit-user-drag: none;
            user-select: none;
            pointer-events: none;
        }
        .clist-type-tag {
            position: absolute;
            left: 5px;
            bottom: 8px;
            font-size: 9px;
            font-weight: 800;
            letter-spacing: 0.04em;
            text-transform: uppercase;
            padding: 2px 5px;
            border-radius: 4px;
            background: rgba(9, 11, 18, 0.85);
            color: #e5e7eb;
            border: 1px solid rgba(255, 255, 255, 0.14);
        }
        .clist-prog-track {
            position: absolute;
            left: 0;
            right: 0;
            bottom: 0;
            height: 3.5px;
            background: rgba(0, 0, 0, 0.55);
            overflow: hidden;
        }
        .clist-prog-fill {
            height: 100%;
            border-radius: 0 99px 99px 0;
        }
        .clist-prog-fill.is-done {
            background: linear-gradient(90deg, #10b981, #34d399);
            box-shadow: 0 0 8px rgba(52, 211, 153, 0.65);
        }
        .clist-prog-fill.is-watching {
            background: linear-gradient(90deg, #7c3aed, #a78bfa);
            box-shadow: 0 0 8px rgba(139, 92, 246, 0.6);
        }
        .clist-prog-fill.is-dropped {
            background: linear-gradient(90deg, #dc2626, #fb7185);
            box-shadow: 0 0 8px rgba(244, 63, 94, 0.65);
        }
        .clist-rm {
            position: absolute;
            top: 4px;
            right: 4px;
            width: 20px;
            height: 20px;
            border-radius: 50%;
            border: 1px solid rgba(255, 255, 255, 0.2);
            background: rgba(9, 11, 18, 0.86);
            color: #fca5a5;
            font-size: 11px;
            display: none;
            align-items: center;
            justify-content: center;
            cursor: pointer;
            padding: 0;
        }
        .clist-item:hover .clist-rm { display: inline-flex; }
        .clist-rm:hover { background: #e11d48; color: #fff; border-color: #e11d48; }
        .clist-item-title {
            margin-top: 5px;
            font-size: 11.5px;
            font-weight: 600;
            color: var(--text-2);
            white-space: nowrap;
            overflow: hidden;
            text-overflow: ellipsis;
        }
        .clist-empty-row {
            padding: 16px 14px;
            font-size: 12.5px;
            color: var(--text-3);
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: 10px;
        }
        .clist-empty-all {
            padding: 22px 14px;
            text-align: center;
            color: var(--text-3);
            font-size: 13px;
        }

        /* List / Picker Modals */
        .tier-pills, .swatch-row {
            display: flex;
            gap: 7px;
            flex-wrap: wrap;
        }
        .tier-pill {
            min-width: 40px;
            height: 34px;
            border-radius: 8px;
            border: 1px solid var(--line-strong);
            background: rgba(255, 255, 255, 0.04);
            color: var(--text-2);
            font-weight: 800;
            font-size: 13px;
            cursor: pointer;
        }
        .tier-pill.active {
            color: #0b0d12;
            border-color: transparent;
        }
        .swatch-btn {
            width: 26px;
            height: 26px;
            border-radius: 50%;
            border: 2px solid transparent;
            cursor: pointer;
            padding: 0;
        }
        .swatch-btn.active {
            border-color: #fff;
            transform: scale(1.1);
        }
        .modal.picker-modal {
            width: min(1520px, 84vw);
            max-width: min(1520px, 84vw);
            height: min(900px, 84vh);
            max-height: 86vh;
            display: flex;
            flex-direction: column;
            overflow: hidden;
            border-radius: 20px;
            background:
                radial-gradient(680px 240px at 0% 0%, rgba(123, 91, 245, 0.14), transparent 70%),
                #110f1f;
            border: 1px solid rgba(255, 255, 255, 0.09);
            box-shadow:
                0 32px 96px rgba(0, 0, 0, 0.8),
                0 0 0 1px rgba(123, 91, 245, 0.12) inset;
            padding: 24px 28px;
        }
        .picker-grid {
            flex: 1 1 auto;
            min-height: 0;
            display: block;
            overflow-y: auto;
            margin-top: 14px;
            padding-right: 6px;
        }
        .picker-grid-inner {
            display: grid;
            grid-template-columns: repeat(auto-fill, minmax(144px, 1fr));
            grid-auto-rows: max-content;
            gap: 14px;
        }
        .picker-card {
            border-radius: 9px;
            border: 1px solid var(--line);
            background: rgba(255, 255, 255, 0.03);
            overflow: hidden;
            cursor: pointer;
            transition: border-color 0.14s, transform 0.14s;
            position: relative;
            content-visibility: auto;
            contain-intrinsic-size: 144px 258px;
        }
        .picker-card:hover { border-color: rgba(139, 92, 246, 0.5); transform: translateY(-1px); }
        .picker-card.selected { border-color: var(--emerald); background: rgba(52, 211, 153, 0.09); }
        .picker-tier-tag {
            position: absolute;
            top: 6px;
            left: 6px;
            padding: 2px 7px;
            border-radius: 99px;
            background: rgba(17, 15, 31, 0.86);
            border: 1px solid rgba(255, 255, 255, 0.18);
            color: #e9d5ff;
            font-size: 10px;
            font-weight: 700;
            backdrop-filter: blur(8px);
            pointer-events: none;
        }
        .picker-filter-select {
            height: 30px;
            padding: 0 10px;
            border-radius: 99px;
            border: 1px solid var(--line);
            background: rgba(16, 15, 30, 0.85);
            color: var(--text);
            font-size: 11.5px;
            font-weight: 600;
            font-family: inherit;
            cursor: pointer;
            outline: none;
        }
        .picker-filter-select:hover,
        .picker-filter-select:focus {
            border-color: rgba(139, 92, 246, 0.6);
        }
        .picker-filter-select option {
            background: #141226;
            color: #f5f3ff;
        }
        .picker-load-more-wrap {
            display: flex;
            justify-content: center;
            padding: 16px 0 8px;
        }
        .picker-load-more-btn {
            padding: 7px 18px;
            border-radius: 99px;
            border: 1px solid rgba(139, 92, 246, 0.42);
            background: rgba(123, 91, 245, 0.16);
            color: #ede9fe;
            font-size: 12px;
            font-weight: 700;
            font-family: inherit;
            cursor: pointer;
            transition: background 0.15s ease, border-color 0.15s ease;
        }
        .picker-load-more-btn:hover:not(:disabled) {
            background: rgba(123, 91, 245, 0.3);
            border-color: rgba(167, 139, 250, 0.72);
        }
        .picker-load-more-btn:disabled {
            opacity: 0.6;
            cursor: default;
        }
        .picker-poster-wrap {
            position: relative;
            width: 100%;
            aspect-ratio: 2 / 3;
            overflow: hidden;
            background: rgba(0, 0, 0, 0.35);
        }
        .picker-poster {
            width: 100%;
            height: 100%;
            object-fit: cover;
            display: block;
        }
        .picker-status-bar {
            display: flex;
            align-items: center;
            gap: 6px;
            margin-top: 8px;
            flex-wrap: wrap;
        }
        .picker-status-pill {
            display: inline-flex;
            align-items: center;
            gap: 6px;
            padding: 4px 10px;
            border-radius: 99px;
            border: 1px solid var(--line);
            background: rgba(255, 255, 255, 0.03);
            color: var(--text-3);
            font-size: 11.5px;
            font-weight: 600;
            font-family: inherit;
            cursor: pointer;
            transition: background 0.14s, color 0.14s, border-color 0.14s;
        }
        .picker-status-pill:hover { color: var(--text); border-color: var(--line-strong); }
        .picker-status-pill.active {
            color: #fff;
            background: rgba(139, 92, 246, 0.2);
            border-color: rgba(139, 92, 246, 0.55);
        }
        .picker-status-pill.is-done.active {
            background: rgba(16, 185, 129, 0.2);
            border-color: rgba(52, 211, 153, 0.6);
            color: #a7f3d0;
        }
        .picker-status-pill.is-watching.active {
            background: rgba(139, 92, 246, 0.22);
            border-color: rgba(167, 139, 250, 0.6);
            color: #ede9fe;
        }
        .picker-status-pill.is-dropped.active {
            background: rgba(244, 63, 94, 0.2);
            border-color: rgba(251, 113, 133, 0.6);
            color: #fecdd3;
        }
        .picker-dot {
            width: 7px;
            height: 7px;
            border-radius: 50%;
            flex-shrink: 0;
        }
        .picker-check {
            position: absolute;
            top: 6px;
            right: 6px;
            width: 22px;
            height: 22px;
            border-radius: 50%;
            background: var(--emerald);
            color: #052e16;
            display: inline-flex;
            align-items: center;
            justify-content: center;
        }
        .picker-meta {
            padding: 6px 7px;
        }
        .picker-title {
            font-size: 11.5px;
            font-weight: 600;
            color: var(--text);
            white-space: nowrap;
            overflow: hidden;
            text-overflow: ellipsis;
        }
        .picker-sub {
            font-size: 10px;
            color: var(--text-3);
            margin-top: 2px;
        }
        .friend-status-badge {
            display: inline-flex;
            align-items: center;
            gap: 6px;
            margin-left: 8px;
            padding: 2px 9px;
            border-radius: 99px;
            font-size: 11px;
            font-weight: 600;
            background: rgba(139, 92, 246, 0.14);
            border: 1px solid rgba(139, 92, 246, 0.32);
            color: #ddd6fe;
        }
        .profile-hero-row {
            display: flex;
            align-items: center;
            gap: 18px;
            min-width: 0;
        }
        .profile-spotlight-av {
            width: 88px;
            height: 88px;
            min-width: 88px;
            min-height: 88px;
            border-radius: 9999px;
            padding: 3.5px;
            border: 2px solid rgba(255, 255, 255, 0.22);
            background: var(--bg, #100e24);
            box-shadow: 0 12px 30px rgba(0, 0, 0, 0.52);
            position: relative;
            flex-shrink: 0;
            transition: transform 0.16s ease, border-color 0.16s ease, box-shadow 0.16s ease;
        }
        .profile-spotlight-av.is-clickable {
            cursor: pointer;
        }
        .profile-spotlight-av.is-clickable:hover {
            transform: scale(1.03);
            border-color: rgba(167, 139, 250, 0.62);
            box-shadow: 0 14px 34px rgba(0, 0, 0, 0.58), 0 0 22px rgba(123, 91, 245, 0.22);
        }
        .profile-spotlight-img,
        .profile-spotlight-fallback {
            width: 100%;
            height: 100%;
            border-radius: 9999px;
            display: block;
            object-fit: cover;
        }
        .profile-spotlight-fallback {
            display: flex;
            align-items: center;
            justify-content: center;
            background: linear-gradient(135deg, rgba(123, 91, 245, 0.55), rgba(56, 189, 248, 0.35));
            color: #f8fafc;
            font-size: 30px;
            font-weight: 800;
            letter-spacing: -0.02em;
            user-select: none;
        }
        .friend-status-badge.offline {
            background: rgba(245, 158, 11, 0.12);
            border-color: rgba(245, 158, 11, 0.32);
            color: #fde68a;
        }

        /* By Show cards — same scale as episode banners */
        .show-group { border-radius: 16px; }
        .show-group-head {
            min-height: 132px;
            padding: 18px 22px;
            align-items: center;
        }
        .show-group-left { gap: 18px; }
        .show-group-poster {
            width: 64px;
            height: 96px;
            border-radius: 9px;
        }
        .show-group-info { gap: 4px; }
        .show-group-kicker {
            display: flex;
            align-items: center;
            gap: 6px;
            font-size: 11px;
            font-weight: 700;
            letter-spacing: 0.06em;
            text-transform: uppercase;
            color: #a78bfa;
        }
        .show-group-title {
            font-size: 19px;
            font-weight: 700;
            letter-spacing: -0.02em;
            line-height: 1.2;
        }
        .show-group-sub {
            font-size: 14px;
            color: var(--text-2);
        }
        .show-group-meta {
            display: flex;
            align-items: center;
            gap: 6px;
            font-size: 12px;
            color: var(--text-3);
        }
        .show-group-right {
            flex-direction: column;
            align-items: flex-end;
            justify-content: space-between;
            align-self: stretch;
            gap: 14px;
        }
        .show-group-tail {
            display: flex;
            align-items: center;
            gap: 10px;
        }
        .show-group-right .ep-banner-date-box { text-align: right; align-items: flex-end; }

        /* Offline Trakt Sync Queue Pill */
        .btn-queue {
            border-color: rgba(251, 191, 36, 0.45) !important;
            background: rgba(251, 191, 36, 0.12) !important;
            color: #fde68a !important;
        }
        .btn-queue:hover {
            background: rgba(251, 191, 36, 0.22) !important;
            border-color: rgba(251, 191, 36, 0.72) !important;
        }
        .queue-dot {
            width: 7px;
            height: 7px;
            border-radius: 50%;
            background: #fbbf24;
            box-shadow: 0 0 8px rgba(251, 191, 36, 0.85);
            flex: none;
        }

        /* Friend Taste Match % Card */
        .tm-card {
            margin-bottom: 18px;
            padding: 18px 20px;
            border-radius: 18px;
            background: linear-gradient(135deg, rgba(139, 92, 246, 0.14), rgba(32, 30, 55, 0.94) 55%, rgba(25, 23, 44, 0.98));
            border: 1px solid rgba(164, 128, 242, 0.28);
            box-shadow: 0 12px 32px rgba(0, 0, 0, 0.34);
        }
        .tm-top {
            display: flex;
            align-items: center;
            gap: 18px;
            flex-wrap: wrap;
        }
        .tm-ring-wrap {
            position: relative;
            width: 74px;
            height: 74px;
            flex: none;
            display: grid;
            place-items: center;
        }
        .tm-ring-svg {
            width: 74px;
            height: 74px;
            transform: rotate(-90deg);
        }
        .tm-ring-bg {
            fill: none;
            stroke: rgba(255, 255, 255, 0.09);
            stroke-width: 6.5;
        }
        .tm-ring-fg {
            fill: none;
            stroke: #a78bfa;
            stroke-width: 6.5;
            stroke-linecap: round;
        }
        .tm-ring-val {
            position: absolute;
            font-size: 17px;
            font-weight: 800;
            color: #fff;
            font-variant-numeric: tabular-nums;
            letter-spacing: -0.02em;
        }
        .tm-summary {
            flex: 1;
            min-width: 220px;
        }
        .tm-kicker {
            display: inline-flex;
            align-items: center;
            gap: 6px;
            font-size: 11px;
            font-weight: 800;
            text-transform: uppercase;
            letter-spacing: 0.08em;
            color: #c4b5fd;
        }
        .tm-headline {
            margin-top: 4px;
            font-size: 18px;
            font-weight: 800;
            color: #fff;
            display: flex;
            align-items: center;
            gap: 9px;
            flex-wrap: wrap;
        }
        .tm-verdict {
            padding: 3px 10px;
            border-radius: 999px;
            font-size: 11.5px;
            font-weight: 700;
            background: rgba(139, 92, 246, 0.24);
            border: 1px solid rgba(164, 128, 242, 0.42);
            color: #ede9fe;
        }
        .tm-sub {
            margin-top: 5px;
            font-size: 12.5px;
            color: var(--text-3);
            line-height: 1.45;
        }
        .tm-cols {
            margin-top: 16px;
            padding-top: 14px;
            border-top: 1px solid rgba(255, 255, 255, 0.08);
            display: grid;
            grid-template-columns: repeat(auto-fit, minmax(280px, 1fr));
            gap: 16px;
        }
        .tm-col-title {
            font-size: 11.5px;
            font-weight: 700;
            text-transform: uppercase;
            letter-spacing: 0.06em;
            color: var(--text-3);
            margin-bottom: 9px;
        }
        .tm-strip {
            display: flex;
            gap: 9px;
            overflow-x: auto;
            padding-bottom: 3px;
            scrollbar-width: thin;
        }
        .tm-item {
            width: 72px;
            flex: none;
            cursor: pointer;
            transition: transform 0.14s ease;
        }
        .tm-item:hover { transform: translateY(-2px); }
        .tm-poster-box {
            position: relative;
            width: 72px;
            height: 106px;
            border-radius: 9px;
            overflow: hidden;
            background: rgba(255, 255, 255, 0.05);
            border: 1px solid rgba(255, 255, 255, 0.1);
        }
        .tm-poster-box img {
            width: 100%;
            height: 100%;
            object-fit: cover;
            display: block;
        }
        .tm-tier-pill {
            position: absolute;
            top: 5px;
            left: 5px;
            padding: 1px 6px;
            border-radius: 5px;
            font-size: 10px;
            font-weight: 800;
            color: #111;
            box-shadow: 0 2px 6px rgba(0, 0, 0, 0.45);
        }
        .tm-item-name {
            margin-top: 5px;
            font-size: 11px;
            font-weight: 600;
            color: var(--text-2);
            white-space: nowrap;
            overflow: hidden;
            text-overflow: ellipsis;
        }
        .feed-head-right {
            display: flex;
            align-items: center;
            gap: 8px;
        }
        .feed-restore-btn {
            border: 1px solid rgba(164, 128, 242, 0.34);
            background: rgba(139, 92, 246, 0.14);
            color: #d8ccff;
            font-size: 11px;
            font-weight: 600;
            padding: 3px 9px;
            border-radius: 999px;
            cursor: pointer;
            transition: background 0.14s, border-color 0.14s, color 0.14s;
        }
        .feed-restore-btn:hover {
            background: rgba(139, 92, 246, 0.28);
            border-color: rgba(164, 128, 242, 0.65);
            color: #fff;
        }
        .feed-ctx-menu {
            position: fixed;
            z-index: 2147483646;
            min-width: 232px;
            max-width: 278px;
            padding: 7px;
            border-radius: 16px;
            background: rgba(15, 13, 30, 0.88);
            backdrop-filter: blur(22px) saturate(160%);
            -webkit-backdrop-filter: blur(22px) saturate(160%);
            border: 1px solid rgba(164, 128, 242, 0.36);
            box-shadow: 0 20px 52px rgba(0, 0, 0, 0.72), inset 0 1px 0 rgba(255, 255, 255, 0.08);
            display: flex;
            flex-direction: column;
            gap: 2px;
            color: #f4f3fa;
        }
        .feed-ctx-head {
            padding: 6px 10px 7px;
            border-bottom: 1px solid rgba(255, 255, 255, 0.08);
            margin-bottom: 3px;
        }
        .feed-ctx-title {
            font-size: 12.5px;
            font-weight: 700;
            color: #fff;
            white-space: nowrap;
            overflow: hidden;
            text-overflow: ellipsis;
        }
        .feed-ctx-sub {
            font-size: 11px;
            color: rgba(255, 255, 255, 0.5);
            margin-top: 2px;
        }
        .feed-ctx-item {
            display: flex;
            align-items: center;
            gap: 9px;
            width: 100%;
            padding: 8px 10px;
            border: 0;
            border-radius: 10px;
            background: transparent;
            color: rgba(255, 255, 255, 0.9);
            font-size: 12.5px;
            font-weight: 600;
            font-family: inherit;
            text-align: left;
            cursor: pointer;
            transition: background 0.13s, color 0.13s;
        }
        .feed-ctx-item:hover {
            background: rgba(139, 92, 246, 0.28);
            color: #fff;
        }
        .feed-ctx-item svg { flex: none; opacity: 0.85; }
    `;

    // -------------------- Rendering Sections --------------------
    function renderCurtainContent(ep) {
        const openState = state.openCurtains.get(ep.key);
        if (!openState) return "";

        if (!isTraktConnected()) {
            return `
                <div class="ep-curtain-pad">
                    <div class="curtain-empty">
                        <div style="margin-bottom:10px;">Connect Trakt to read community comments, ratings, and GIFs for this episode.</div>
                        <button class="btn btn-solid" data-open-trakt="1">Connect Trakt</button>
                    </div>
                </div>
            `;
        }

        const { scope, sort } = openState;
        const cacheKey = getCommentCacheKey(ep, scope, sort);
        const entry = commentsCache.get(cacheKey);
        const epInfo = entry?.epInfo || null;
        const epRating = epInfo && Number(epInfo.rating) > 0 ? Number(epInfo.rating).toFixed(1) : "";
        const epVotes = epInfo && Number(epInfo.votes) > 0 ? formatNum(epInfo.votes) : "";
        const overview = (epInfo?.overview || ep.overview || "").trim();

        let body = "";
        if (!entry || entry.loading) {
            body = `
                <div class="curtain-loading">
                    <div class="curtain-skel"></div>
                    <div class="curtain-skel"></div>
                    <div class="curtain-skel"></div>
                    <div class="curtain-skel"></div>
                </div>
            `;
        } else if (entry.error) {
            body = `<div class="curtain-empty">${escapeHtml(entry.error)}</div>`;
        } else if (!entry.comments.length) {
            const isFuture = ep.airDate.getTime() > Date.now();
            body = `
                <div class="curtain-empty">
                    <div style="margin-bottom:10px;">
                        ${
                            scope === "episode"
                                ? isFuture
                                    ? `No episode comments yet — airs ${escapeHtml(formatCountdown(ep.airDate).toLowerCase())}.`
                                    : "No comments on this episode on Trakt yet."
                                : "No comments on this show on Trakt yet."
                        }
                    </div>
                    ${
                        scope === "episode"
                            ? `<button class="btn" data-curtain-scope="show" data-ep-key="${escapeHtml(ep.key)}">View Show Discussion</button>`
                            : ""
                    }
                </div>
            `;
        } else {
            body = `
                <div class="comments-grid">
                    ${entry.comments
                        .map((c) => {
                            const user = c.user || {};
                            const username = user.username || user.name || "Trakt User";
                            const avatar = user.images?.avatar?.full || "";
                            const initial = escapeHtml(String(username)[0]?.toUpperCase() || "?");
                            const parsed = parseTraktCommentBody(c.comment, c);
                            const isSpoiler = Boolean(c.spoiler);
                            const rawRating = c.user_stats?.rating ?? c.user_rating ?? 0;
                            const userRating = rawRating ? Number(rawRating) : 0;
                            const isExpandedCard =
                                detailState.replyOpenId === Number(c.id) ||
                                detailState.expandedReplies.has(Number(c.id));

                            return `
                                <div class="c-card ${isExpandedCard ? "is-expanded" : ""}">
                                    <div class="c-head">
                                        <div class="c-user">
                                            ${
                                                avatar
                                                    ? `<img class="c-avatar" src="${escapeHtml(avatar)}" referrerpolicy="no-referrer" loading="lazy" alt="" />`
                                                    : `<div class="c-avatar">${initial}</div>`
                                            }
                                            <div class="c-user-meta">
                                                <div class="c-name">
                                                    <span>${escapeHtml(username)}</span>
                                                    ${user.vip ? `<span class="c-vip">VIP</span>` : ""}
                                                </div>
                                                <div class="c-when">${escapeHtml(formatTimeAgo(c.created_at))}</div>
                                            </div>
                                        </div>
                                        ${userRating > 0 ? `<span class="c-score">★ ${userRating}/10</span>` : ""}
                                    </div>

                                    <div class="c-body-wrap ${isSpoiler ? "is-spoiler" : ""}">
                                        <div class="c-body-scroll">
                                            ${parsed.html ? `<div class="c-body">${parsed.html}</div>` : ""}
                                            ${
                                                parsed.media.length
                                                    ? `
                                                    <div class="c-media-strip ${!parsed.html ? "media-only" : ""}">
                                                        ${parsed.media
                                                            .map((m) => {
                                                                if (m.needsResolve) {
                                                                    return `<div class="c-media-loading" data-resolve-media="${escapeHtml(m.url)}" title="Loading GIF/image..."></div>`;
                                                                }
                                                                if (isVideoMediaUrl(m.url)) {
                                                                    return `<video class="c-media-video" src="${escapeHtml(m.url)}" data-zoom-video="${escapeHtml(m.url)}" autoplay loop muted playsinline></video>`;
                                                                }
                                                                return `<img class="c-media-img" src="${escapeHtml(m.url)}" data-zoom-img="${escapeHtml(m.url)}" referrerpolicy="no-referrer" loading="lazy" decoding="async" alt="" />`;
                                                            })
                                                            .join("")}
                                                    </div>
                                                    `
                                                    : ""
                                            }
                                        </div>
                                        ${
                                            isSpoiler
                                                ? `<div class="c-spoiler-veil" data-reveal-spoiler="1"><button class="c-spoiler-btn" type="button">Spoiler · Click to reveal</button></div>`
                                                : ""
                                        }
                                    </div>

                                    <div class="c-foot">
                                        <button type="button" class="c-act-btn ${likedComments.has(Number(c.id)) ? "liked" : ""}" data-dm-like="${Number(c.id) || 0}" title="${likedComments.has(Number(c.id)) ? "Unlike" : "Like comment"}">
                                            ${ICONS.heart}<span>${formatNum(c.likes || 0)}</span>
                                        </button>
                                        <button type="button" class="c-act-btn ${detailState.replyOpenId === Number(c.id) ? "active" : ""}" data-dm-reply-open="${Number(c.id) || 0}" title="Reply on Trakt">
                                            ${ICONS.comment}<span>Reply</span>
                                        </button>
                                        ${
                                            c.replies
                                                ? `<button type="button" class="c-act-btn ${detailState.expandedReplies.has(Number(c.id)) ? "active" : ""}" data-dm-view-replies="${Number(c.id) || 0}">
                                                    <span>${detailState.expandedReplies.has(Number(c.id)) ? "Hide" : "View"} ${formatNum(c.replies)} ${Number(c.replies) === 1 ? "reply" : "replies"}</span>
                                                </button>`
                                                : ""
                                        }
                                    </div>
                                    ${
                                        detailState.replyOpenId === Number(c.id)
                                            ? (() => {
                                                  const rwc = String(detailState.replyDraft || "").trim().split(/\s+/).filter(Boolean).length;
                                                  return `<div class="c-reply-box">
                                                      <textarea id="tvtc-dm-reply-input" class="c-reply-input" placeholder="Write a reply on Trakt (at least 5 words)...">${escapeHtml(detailState.replyDraft || "")}</textarea>
                                                      ${detailState.replyError ? `<div class="c-reply-err">${escapeHtml(detailState.replyError)}</div>` : ""}
                                                      <div class="c-reply-bar">
                                                          <div style="display:flex;align-items:center;gap:10px;">
                                                              <label class="c-reply-spoiler"><input id="tvtc-dm-reply-spoiler" type="checkbox" ${detailState.replySpoiler ? "checked" : ""} /> Spoiler</label>
                                                              <span data-dm-rwc="1" style="font-size:11px;color:${rwc >= 5 ? "#34d399" : "#9ca3af"};">${rwc} / 5 words min</span>
                                                          </div>
                                                          <div style="display:flex;gap:6px;">
                                                              <button type="button" class="c-act-btn" data-dm-reply-cancel="1">Cancel</button>
                                                              <button type="button" class="c-act-btn active" data-dm-reply-submit="${Number(c.id) || 0}" ${detailState.replySending ? "disabled" : ""}>${detailState.replySending ? "Posting…" : "Post Reply"}</button>
                                                          </div>
                                                      </div>
                                                  </div>`;
                                              })()
                                            : ""
                                    }
                                    ${
                                        detailState.expandedReplies.has(Number(c.id))
                                            ? (() => {
                                                  const repState = detailRepliesCache.get(Number(c.id));
                                                  if (!repState || repState.loading) return `<div class="c-replies-list"><div class="c-reply-item">Loading replies…</div></div>`;
                                                  if (repState.error) return `<div class="c-replies-list"><div class="c-reply-item">${escapeHtml(repState.error)}</div></div>`;
                                                  if (!repState.replies.length) return `<div class="c-replies-list"><div class="c-reply-item">No replies yet.</div></div>`;
                                                  return `<div class="c-replies-list">${repState.replies
                                                      .map((rp) => {
                                                          const rUser = rp.user || {};
                                                          const ru = rUser.username || rUser.name || "Trakt User";
                                                          const rAv = rUser.images?.avatar?.full || "";
                                                          const rInit = escapeHtml(String(ru)[0]?.toUpperCase() || "?");
                                                          const rParsed = parseTraktCommentBody(rp.comment || "", rp);
                                                          const rid = Number(rp.id) || 0;
                                                          const rLiked = rid && likedComments.has(rid);
                                                          return `<div class="c-reply-item">
                                                              <div class="c-reply-item-hd">
                                                                  <span class="c-reply-user">
                                                                      ${rAv ? `<img class="c-reply-avatar" src="${escapeHtml(rAv)}" referrerpolicy="no-referrer" alt="" />` : `<span class="c-reply-avatar">${rInit}</span>`}
                                                                      <strong>${escapeHtml(ru)}</strong>
                                                                      ${rUser.vip ? `<span class="c-vip">VIP</span>` : ""}
                                                                  </span>
                                                                  <span>${escapeHtml(formatTimeAgo(rp.created_at))}</span>
                                                              </div>
                                                              <div class="c-body-wrap ${rp.spoiler ? "is-spoiler" : ""}" style="min-height:0;">
                                                                  ${rParsed.html ? `<div class="c-body" style="font-size:12px;">${rParsed.html}</div>` : ""}
                                                                  ${
                                                                      rParsed.media.length
                                                                          ? `<div class="c-media-strip" style="margin-top:6px;">${rParsed.media
                                                                                .map((m) =>
                                                                                    m.needsResolve
                                                                                        ? `<div class="c-media-loading" data-resolve-media="${escapeHtml(m.url)}"></div>`
                                                                                        : isVideoMediaUrl(m.url)
                                                                                          ? `<video class="c-media-video" src="${escapeHtml(m.url)}" data-zoom-video="${escapeHtml(m.url)}" autoplay loop muted playsinline></video>`
                                                                                          : `<img class="c-media-img" src="${escapeHtml(m.url)}" data-zoom-img="${escapeHtml(m.url)}" referrerpolicy="no-referrer" loading="lazy" alt="" />`
                                                                                )
                                                                                .join("")}</div>`
                                                                          : ""
                                                                  }
                                                                  ${rp.spoiler ? `<div class="c-spoiler-veil" data-reveal-spoiler="1"><button class="c-spoiler-btn" type="button">Spoiler · Reveal</button></div>` : ""}
                                                              </div>
                                                              ${
                                                                  rid
                                                                      ? `<div class="c-reply-ft">
                                                                          <button type="button" class="c-act-btn ${rLiked ? "liked" : ""}" data-dm-like="${rid}" title="${rLiked ? "Unlike" : "Like reply"}">
                                                                              ${ICONS.heart}<span>${formatNum(rp.likes || 0)}</span>
                                                                          </button>
                                                                      </div>`
                                                                      : ""
                                                              }
                                                          </div>`;
                                                      })
                                                      .join("")}</div>`;
                                              })()
                                            : ""
                                    }
                                </div>
                            `;
                        })
                        .join("")}
                </div>
            `;
        }

        return `
            <div class="ep-curtain-pad">
                <div class="curtain-top">
                    <div class="curtain-top-left">
                        <span class="curtain-heading">
                            <span>Comments</span>
                            ${entry && !entry.loading ? `<span class="curtain-count">${entry.comments.length}</span>` : ""}
                        </span>
                        ${epRating ? `<span class="ep-rating-pill">★ ${epRating}</span>` : ""}
                    </div>
                    <div class="curtain-controls">
                        <div class="seg-group">
                            <button class="seg-btn ${scope === "episode" ? "active" : ""}" data-curtain-scope="episode" data-ep-key="${escapeHtml(ep.key)}">Episode</button>
                            <button class="seg-btn ${scope === "show" ? "active" : ""}" data-curtain-scope="show" data-ep-key="${escapeHtml(ep.key)}">Show</button>
                        </div>
                        <div class="seg-group">
                            <button class="seg-btn ${sort === "likes" ? "active" : ""}" data-curtain-sort="likes" data-ep-key="${escapeHtml(ep.key)}">Top</button>
                            <button class="seg-btn ${sort === "newest" ? "active" : ""}" data-curtain-sort="newest" data-ep-key="${escapeHtml(ep.key)}">Newest</button>
                        </div>
                        <button class="curtain-close-btn" data-close-curtain="${escapeHtml(ep.key)}" title="Close">${ICONS.close}</button>
                    </div>
                </div>
                ${body}
            </div>
        `;
    }

    function syncFocusListState() {
        if (!shadowRoot) return;
        const list = shadowRoot.querySelector(".banner-list");
        if (list) list.classList.toggle("has-focus", state.openCurtains.size > 0);
    }

    function centerFocusedEpisode(epKey) {
        if (!shadowRoot || !state.openCurtains.has(epKey)) return;
        const wrap = shadowRoot.querySelector(`.ep-item-wrap[data-ep-key="${CSS.escape(epKey)}"]`);
        if (!wrap) return;
        try {
            wrap.scrollIntoView({ behavior: "smooth", block: "center", inline: "nearest" });
        } catch {
            wrap.scrollIntoView(true);
        }
    }

    function updateCurtainDOM(epKey, shouldCenter = false) {
        if (!shadowRoot) return;
        const wrap = shadowRoot.querySelector(`.ep-item-wrap[data-ep-key="${CSS.escape(epKey)}"]`);
        if (!wrap) return;
        const isOpen = state.openCurtains.has(epKey);
        const inner = wrap.querySelector(".ep-curtain-inner");
        const ep = state.episodes.find((x) => x.key === epKey);
        if (isOpen && ep && inner) {
            inner.innerHTML = renderCurtainContent(ep);
            hydratePendingCurtainMedia(inner);
            // Force layout before adding is-open class so CSS grid-template-rows animates cleanly from 0fr -> 1fr
            requestAnimationFrame(() => {
                wrap.classList.add("is-open");
                syncFocusListState();
                if (shouldCenter) {
                    centerFocusedEpisode(epKey);
                    setTimeout(() => centerFocusedEpisode(epKey), 340);
                }
            });
        } else {
            wrap.classList.remove("is-open");
            syncFocusListState();
        }
    }

    function renderEpisodeBanner(ep, isNextUp, readOnly = false, allowComments = false) {
        const isAired = ep.airDate.getTime() <= Date.now();
        const code = `S${pad2(ep.season)} E${pad2(ep.episode)}`;
        const isPremiere = ep.episode === 1 && ep.season >= 1;
        const dp = formatDayParts(toLocalYMD(ep.airDate));
        const weekdayShort = dp.fullLabel.split(",")[0];
        const canComment = Boolean(allowComments && !readOnly);
        const isOpen = canComment && state.openCurtains.has(ep.key);

        const metaParts = [formatLocalTime(ep.airDate)];
        if (ep.runtime) metaParts.push(`${ep.runtime}m`);
        if (ep.network) metaParts.push(ep.network);

        const stateClass = [
            isNextUp ? "is-next" : "",
            dp.kind === "today" ? "is-today" : dp.kind === "tomorrow" ? "is-tomorrow" : "",
        ]
            .filter(Boolean)
            .join(" ");

        return `
            <div class="ep-item-wrap ${isOpen ? "is-open" : ""}" data-ep-key="${escapeHtml(ep.key)}">
                ${canComment ? `<div class="ep-open-backdrop" style="background-image:url('${escapeHtml(ep.background)}')"></div>` : ""}
                <article class="ep-banner ${stateClass}" data-open-link="${escapeHtml(ep.deepLink)}">
                    <div class="ep-banner-art" style="background-image:url('${escapeHtml(ep.background)}')"></div>
                    <div class="ep-banner-scrim"></div>

                    <div class="ep-banner-left">
                        <img
                            class="ep-banner-poster"
                            src="${escapeHtml(ep.poster)}"
                            data-fallback-1="${escapeHtml(ep.background)}"
                            loading="lazy"
                            alt=""
                        />
                        <div class="ep-banner-info">
                            <div class="ep-banner-kicker">
                                ${
                                    isNextUp
                                        ? `<span>NEXT UP</span><span class="ep-banner-kicker-sep">·</span><span data-live-countdown="${ep.airDate.getTime()}">${escapeHtml(formatCountdown(ep.airDate))}</span>`
                                        : `<span>${escapeHtml(formatCountdown(ep.airDate))}</span>`
                                }
                                <span class="ep-banner-kicker-sep">·</span>
                                <span class="ep-code-inline">${escapeHtml(code)}</span>
                                ${isPremiere ? `<span class="ep-premiere-tag">Premiere</span>` : ""}
                            </div>
                            <a class="ep-banner-show" href="${escapeHtml(ep.showLink)}" data-show-link="${escapeHtml(ep.showLink)}">${escapeHtml(ep.showName)}</a>
                            <div class="ep-banner-sub" title="${escapeHtml(ep.episodeTitle)}">${escapeHtml(ep.episodeTitle)}</div>
                            <div class="ep-banner-meta">${metaParts.map((p) => escapeHtml(p)).join(`<span class="ep-meta-dot">·</span>`)}</div>
                        </div>
                    </div>

                    <div class="ep-banner-right">
                        <div class="ep-banner-date-box">
                            <div class="ep-banner-date-main">
                                <span class="ep-banner-daynum">${dp.dayNum}</span>
                                <span class="ep-banner-month">${dp.monthShort}</span>
                            </div>
                            <div class="ep-banner-date-sub">${escapeHtml(weekdayShort)} · ${escapeHtml(dp.relative)}</div>
                        </div>

                        <div class="ep-banner-actions">
                            ${readOnly ? "" : `<button class="circle-btn subtle" data-hide-show="${escapeHtml(ep.imdb)}" title="Hide show">${ICONS.eyeOff}</button>`}
                            ${
                                isAired && !readOnly
                                    ? `<button class="circle-btn ${ep.watched ? "watched" : ""}" data-toggle-watched="${escapeHtml(ep.key)}" title="Mark as watched">${ICONS.check}</button>`
                                    : ""
                            }
                            <button class="btn-open" data-open-link="${escapeHtml(ep.deepLink)}">${ICONS.play}<span>Open in Stremio</span></button>
                        </div>
                    </div>
                </article>
                ${canComment ? `<div class="ep-lip-tray">
                    <div class="ep-lip-tray-inner">
                        <button type="button" class="ep-comment-lip" data-toggle-curtain="${escapeHtml(ep.key)}" title="View Trakt Comments &amp; Reactions">
                            <span class="ep-lip-inner">
                                ${ICONS.commentsLip}
                                <span>Comments</span>
                            </span>
                        </button>
                    </div>
                </div>
                <div class="ep-curtain">
                    <div class="ep-curtain-inner">
                        ${isOpen ? renderCurtainContent(ep) : ""}
                    </div>
                </div>` : ""}
            </div>
        `;
    }

    function renderUpcomingViewToggle(currentView = prefs.upcomingView) {
        const mode = currentView === "show" ? "show" : "date";
        return `<div class="view-seg" role="group" aria-label="Upcoming view mode">
            <button type="button" class="view-seg-btn ${mode === "date" ? "active" : ""}" data-upcoming-view="date">By Episode</button>
            <button type="button" class="view-seg-btn ${mode === "show" ? "active" : ""}" data-upcoming-view="show">By Show</button>
        </div>`;
    }

    function renderUpcomingByShow(list, readOnly = false) {
        const groups = [];
        const byImdb = new Map();
        for (const ep of list) {
            let g = byImdb.get(ep.imdb);
            if (!g) {
                g = {
                    imdb: ep.imdb,
                    showName: ep.showName,
                    poster: ep.poster,
                    background: ep.background,
                    network: ep.network,
                    episodes: [],
                };
                byImdb.set(ep.imdb, g);
                groups.push(g);
            }
            g.episodes.push(ep);
        }

        return `<div class="show-group-list">
            ${groups
                .map((g) => {
                    const expanded = state.expandedUpcomingShows.has(g.imdb);
                    const nextEp = g.episodes[0];
                    const nextCode = `S${pad2(nextEp.season)} E${pad2(nextEp.episode)}`;
                    const epCountLabel = g.episodes.length === 1 ? "1 upcoming" : `${g.episodes.length} upcoming`;
                    const ndp = formatDayParts(toLocalYMD(nextEp.airDate));
                    const nWeekday = ndp.fullLabel.split(",")[0];
                    const nMeta = [formatLocalTime(nextEp.airDate)];
                    if (nextEp.runtime) nMeta.push(`${nextEp.runtime}m`);
                    if (nextEp.network) nMeta.push(nextEp.network);
                    return `
                        <div class="show-group ${expanded ? "is-expanded" : ""}" data-show-group="${escapeHtml(g.imdb)}">
                            <button type="button" class="show-group-head" data-toggle-upcoming-show="${escapeHtml(g.imdb)}" aria-expanded="${expanded ? "true" : "false"}">
                                <div class="show-group-art" style="background-image:url('${escapeHtml(g.background)}')"></div>
                                <div class="show-group-scrim"></div>
                                <div class="show-group-left">
                                    <img class="show-group-poster" src="${escapeHtml(g.poster)}" data-fallback-1="${escapeHtml(g.background)}" loading="lazy" alt="" />
                                    <div class="show-group-info">
                                        <div class="show-group-kicker"><span>NEXT UP</span><span class="ep-banner-kicker-sep">·</span><span>${escapeHtml(formatCountdown(nextEp.airDate))}</span><span class="ep-banner-kicker-sep">·</span><span class="ep-code-inline">${escapeHtml(nextCode)}</span></div>
                                        <div class="show-group-title">${escapeHtml(g.showName)}</div>
                                        <div class="show-group-sub">${escapeHtml(nextEp.episodeTitle)}</div>
                                        <div class="show-group-meta">${nMeta.map((p) => escapeHtml(p)).join(`<span class="ep-meta-dot">·</span>`)}</div>
                                    </div>
                                </div>
                                <div class="show-group-right">
                                    <div class="ep-banner-date-box">
                                        <div class="ep-banner-date-main"><span class="ep-banner-daynum">${ndp.dayNum}</span><span class="ep-banner-month">${ndp.monthShort}</span></div>
                                        <div class="ep-banner-date-sub">${escapeHtml(nWeekday)} · ${escapeHtml(ndp.relative)}</div>
                                    </div>
                                    <div class="show-group-tail">
                                        <span class="show-group-count">${escapeHtml(epCountLabel)}</span>
                                        <span class="show-group-chevron">${ICONS.chevronDown}</span>
                                    </div>
                                </div>
                            </button>
                            <div class="show-group-body">
                                <div class="banner-list">
                                    ${g.episodes.map((ep) => renderEpisodeBanner(ep, false, readOnly, false)).join("")}
                                </div>
                            </div>
                        </div>
                    `;
                })
                .join("")}
        </div>`;
    }

    const SHOW_SORT_OPTIONS = [
        ["next", "Next episode"],
        ["first-old", "First watched · oldest"],
        ["first-new", "First watched · newest"],
        ["last-new", "Last watched · newest"],
        ["last-old", "Last watched · oldest"],
        ["ended", "Ended shows first"],
        ["ongoing", "Ongoing shows first"],
        ["completed", "Completed first"],
        ["dropped", "Dropped shows first"],
        ["aired-new", "Last aired · newest"],
        ["aired-old", "Last aired · oldest"],
        ["watched", "Most episodes watched"],
        ["title-asc", "Title A–Z"],
        ["title-desc", "Title Z–A"],
    ];

    function renderShowSort() {
        const selected = SHOW_SORT_OPTIONS.some(([key]) => key === prefs.showSort) ? prefs.showSort : "next";
        return `<select id="tvtc-show-sort" class="show-sort" aria-label="Sort shows" title="Sort shows">
            ${SHOW_SORT_OPTIONS.map(([key, label]) => `<option value="${key}" ${key === selected ? "selected" : ""}>${state.loadingWatchHistory && key === selected ? "Loading watch history…" : label}</option>`).join("")}
        </select>`;
    }

    function sortShows(shows, mode = prefs.showSort) {
        const sorted = shows.slice();
        const title = (a, b) => String(a.name || "").localeCompare(String(b.name || ""));
        const date = (a, b, key, oldestFirst) => {
            const aMs = showDateMs(a[key]);
            const bMs = showDateMs(b[key]);
            if (!aMs || !bMs) return aMs ? -1 : bMs ? 1 : 0;
            return oldestFirst ? aMs - bMs : bMs - aMs;
        };
        const status = (show) => {
            const value = String(show.status || "").toLowerCase();
            return !value ? 0 : /ended|cancelled|canceled/.test(value) ? 2 : 1;
        };
        const completed = (show) => Number(show.airedEpisodes) > 0 && Number(show.watchedEpisodes) >= Number(show.airedEpisodes);
        sorted.sort((a, b) => {
            let order = 0;
            if (mode === "first-old" || mode === "first-new") order = date(a, b, "firstWatchedAt", mode === "first-old");
            else if (mode === "last-old" || mode === "last-new") order = date(a, b, "lastWatchedAt", mode === "last-old");
            else if (mode === "aired-old" || mode === "aired-new") order = date(a, b, "lastAirDate", mode === "aired-old");
            else if (mode === "ended" || mode === "ongoing") {
                const aStatus = status(a), bStatus = status(b);
                order = mode === "ended" ? (aStatus === 2 ? 0 : aStatus === 1 ? 1 : 2) - (bStatus === 2 ? 0 : bStatus === 1 ? 1 : 2)
                    : (aStatus === 1 ? 0 : aStatus === 2 ? 1 : 2) - (bStatus === 1 ? 0 : bStatus === 2 ? 1 : 2);
            } else if (mode === "completed") order = Number(completed(b)) - Number(completed(a));
            else if (mode === "dropped") order = Number(Boolean(b.dropped || droppedShows.has(b.imdb))) - Number(Boolean(a.dropped || droppedShows.has(a.imdb)));
            else if (mode === "watched") order = Number(b.watchedEpisodes || 0) - Number(a.watchedEpisodes || 0);
            else if (mode === "title-desc") order = -title(a, b);
            else if (mode === "title-asc") order = title(a, b);
            else {
                const aNext = showDateMs(a.nextEpisode?.airDate) || Infinity;
                const bNext = showDateMs(b.nextEpisode?.airDate) || Infinity;
                order = aNext - bNext;
            }
            return order || title(a, b);
        });
        return sorted;
    }

    function renderShowsTab(shows = state.shows, readOnly = false, query = state.searchQuery, moviesOverride = null) {
        const q = query.trim().toLowerCase();
        const movies = readOnly
            ? (Array.isArray(moviesOverride) ? moviesOverride : [])
            : (Array.isArray(state.movies) ? state.movies : []);
        const rawFilter = readOnly ? (state.friendView?.showsTypeFilter || "series") : state.showsTypeFilter;
        const typeFilter = rawFilter === "movie" && movies.length > 0 ? "movie" : "series";

        const filteredSeries = shows.filter((s) => !q || String(s.name || "").toLowerCase().includes(q));
        const filteredMovies = movies.filter((m) => !q || String(m.name || "").toLowerCase().includes(q));
        const visSeriesCount = readOnly ? filteredSeries.length : filteredSeries.filter((s) => !hiddenShows.has(s.imdb)).length;
        const visMoviesCount = readOnly ? filteredMovies.length : filteredMovies.filter((m) => !hiddenShows.has(m.imdb)).length;

        const activeSource = typeFilter === "movie" ? filteredMovies : filteredSeries;
        const visibleItems = sortShows(readOnly ? activeSource : activeSource.filter((s) => !hiddenShows.has(s.imdb)));
        const hiddenList = readOnly ? [] : sortShows(activeSource.filter((s) => hiddenShows.has(s.imdb)));

        const filterBarHtml = movies.length > 0
            ? `<div style="display:flex;align-items:center;gap:8px;margin-bottom:16px;">
                <div class="view-seg">
                    <button type="button" class="view-seg-btn ${typeFilter === "series" ? "active" : ""}" data-shows-type="series">Series (${visSeriesCount})</button>
                    <button type="button" class="view-seg-btn ${typeFilter === "movie" ? "active" : ""}" data-shows-type="movie">Movies (${visMoviesCount})</button>
                </div>
            </div>`
            : "";

        if (!visibleItems.length && !hiddenList.length) {
            return `
                ${filterBarHtml}
                <div class="empty">
                    <h3>${q ? "No matching titles" : typeFilter === "movie" ? "No tracked movies yet" : "No tracked shows yet"}</h3>
                    <p>${q ? "Try another search term or switch between Series and Movies." : "Add ongoing series to your Stremio Library or connect Trakt to track every upcoming episode."}</p>
                </div>
            `;
        }

        const renderCard = (s, isHidden) => {
            if (s.type === "movie") {
                const isWatched = Boolean(readOnly ? s.watched : (s.watched || state.watchedMoviesSet.has(s.imdb)));
                const isWl = Boolean(readOnly ? s.inWatchlist : (s.inWatchlist || state.watchlistSet.has(`movie:${s.imdb}`)));
                const statusCls = isWatched ? "is-done" : "is-watching";
                const cardStatusCls = isWatched ? "status-done" : "status-watching";
                const pct = isWatched ? 100 : isWl ? 35 : 0;
                const statLabel = isWatched ? "Watched · 100%" : isWl ? "Watchlist" : "";
                return `
                    <div class="show-card ${cardStatusCls} ${isHidden ? "hidden-card" : ""}" data-open-link="#/detail/movie/${escapeHtml(s.imdb)}">
                        <div class="show-poster-wrap">
                            <img class="show-poster" src="${escapeHtml(s.poster)}" loading="lazy" alt="" />
                            <div class="show-next">MOVIE${s.year ? ` · ${escapeHtml(s.year)}` : ""}</div>
                        </div>
                        <div class="show-prog-track" title="${escapeHtml(statLabel || "Movie")}">
                            <div class="show-prog-fill ${statusCls}" style="width:${pct}%"></div>
                        </div>
                        <div class="show-body">
                            <div class="show-name" title="${escapeHtml(s.name)}">${escapeHtml(s.name)}</div>
                            <div class="show-sub">${escapeHtml(s.year || "Movie")}</div>
                            <div class="show-foot">
                                <span class="show-stat-text ${statusCls}">${escapeHtml(statLabel)}</span>
                                ${
                                    readOnly
                                        ? ""
                                        : `<span class="show-foot-acts">
                                            <button class="mini-link" data-toggle-movie-watched="${escapeHtml(s.imdb)}" title="${isWatched ? "Remove from Trakt watched history" : "Mark movie watched on Trakt"}">${isWatched ? "Unwatch" : "Watched"}</button>
                                            <button class="mini-link" data-toggle-hide-show="${escapeHtml(s.imdb)}">${isHidden ? "Restore" : "Hide"}</button>
                                        </span>`
                                }
                            </div>
                        </div>
                    </div>
                `;
            }

            const next = s.nextEpisode;
            const nextIsToday = next && diffLocalDays(next.airDate, new Date()) === 0;
            const watched = Number(s.watchedEpisodes || 0);
            const aired = Number(s.airedEpisodes || 0);
            const isDropped = Boolean(readOnly ? s.dropped : (s.dropped || droppedShows.has(s.imdb)));
            const isDone = !isDropped && aired > 0 && watched >= aired;
            const exactPct = aired > 0 && watched > 0 ? Math.min(100, Math.round((watched / aired) * 100)) : 0;
            const pct = isDone
                ? 100
                : isDropped
                  ? aired > 0 && watched > 0
                    ? Math.max(8, Math.min(100, exactPct))
                    : watched > 0
                      ? 25
                      : 8
                  : aired > 0 && watched > 0
                    ? Math.max(6, Math.min(99, exactPct))
                    : watched > 0
                      ? 25
                      : 0;
            const statusCls = isDropped ? "is-dropped" : isDone ? "is-done" : "is-watching";
            const cardStatusCls = isDropped ? "status-dropped" : isDone ? "status-done" : "status-watching";
            const statLabel = isDropped
                ? aired > 0 && watched > 0
                    ? `Dropped · ${watched}/${aired} (${exactPct}%)`
                    : watched > 0
                      ? `Dropped · ${watched} eps`
                      : "Dropped"
                : isDone
                  ? `${watched}/${aired} · 100%`
                  : aired > 0
                    ? `${watched}/${aired} · ${Math.min(99, exactPct)}%`
                    : watched > 0
                      ? `${watched} eps`
                      : "";
            return `
                <div class="show-card ${cardStatusCls} ${isHidden ? "hidden-card" : ""}" data-open-link="#/detail/series/${escapeHtml(s.imdb)}">
                    <div class="show-poster-wrap">
                        <img class="show-poster" src="${escapeHtml(s.poster)}" loading="lazy" alt="" />
                        ${
                            next && !isDropped
                                ? `<div class="show-next ${nextIsToday ? "today" : ""}">S${pad2(next.season)}E${pad2(next.episode)} · ${escapeHtml(formatCountdown(next.airDate))}</div>`
                                : ""
                        }
                    </div>
                    <div class="show-prog-track" title="${escapeHtml(statLabel || "Not started")}">
                        <div class="show-prog-fill ${statusCls}" style="width:${pct}%"></div>
                    </div>
                    <div class="show-body">
                        <div class="show-name" title="${escapeHtml(s.name)}">${escapeHtml(s.name)}</div>
                        <div class="show-sub">${escapeHtml(next && !isDropped ? next.episodeTitle : s.network || (isDone ? "Completed" : "Waiting for next season"))}</div>
                        <div class="show-foot">
                            <span class="show-stat-text ${statusCls}">${escapeHtml(statLabel)}</span>
                            ${
                                readOnly
                                    ? ""
                                    : `<span class="show-foot-acts">
                                        ${!isDone ? `<button class="mini-link" data-complete-show="${escapeHtml(s.imdb)}" title="Mark 100% completed on Trakt (excludes Specials)">Complete</button>` : ""}
                                        <button class="mini-link" data-toggle-drop-show="${escapeHtml(s.imdb)}" title="${isDropped ? "Move back to Continue Watching on Trakt" : "Mark as Dropped on Trakt"}">${isDropped ? "Continue" : "Drop"}</button>
                                        <button class="mini-link" data-toggle-hide-show="${escapeHtml(s.imdb)}">${isHidden ? "Restore" : "Hide"}</button>
                                    </span>`
                            }
                        </div>
                    </div>
                </div>
            `;
        };

        return `
            ${filterBarHtml}
            <div class="shows-grid">
                ${visibleItems.map((s) => renderCard(s, false)).join("")}
            </div>
            ${
                hiddenList.length
                    ? `
                    <div style="margin-top:32px;">
                        <div class="panel-head">
                            <div class="panel-title">Hidden Shows (${hiddenList.length})</div>
                            <button class="mini-link" data-unhide-all="1">Restore All</button>
                        </div>
                        <div class="shows-grid">
                            ${hiddenList.map((s) => renderCard(s, true)).join("")}
                        </div>
                    </div>
                    `
                    : ""
            }
        `;
    }

    const PICKER_GENRES = [
        "Action", "Adventure", "Animation", "Biography", "Comedy", "Crime",
        "Documentary", "Drama", "Family", "Fantasy", "History", "Horror",
        "Mystery", "Romance", "Sci-Fi", "Sport", "Thriller", "War", "Western",
    ];
    const PICKER_YEARS = (() => {
        const cur = new Date().getFullYear();
        const yrs = [];
        for (let y = Math.max(2026, cur); y >= 1970; y--) yrs.push(String(y));
        return yrs;
    })();
    const PICKER_CATALOG_CACHE = new Map();
    const MAX_PICKER_CACHE_KEYS = 24;
    let pickerCatalogReqSeq = 0;
    let pickerSearchReqSeq = 0;

    function getPickerCatalogCacheKey(pm) {
        return `${pm.typeFilter || "all"}|${pm.catalogSort || "top"}|${pm.genreFilter || ""}|${pm.yearFilter || ""}`;
    }

    function normalizeCinemetaCatalogMeta(m, fallbackType) {
        const imdb = m?.imdb_id || m?.id;
        if (!imdb || !/^tt\d+$/i.test(imdb)) return null;
        const type = m.type === "movie" ? "movie" : m.type === "series" ? "series" : fallbackType;
        const genres = Array.isArray(m.genres) ? m.genres.map((g) => String(g)) : [];
        return {
            imdb,
            type,
            title: m.name || imdb,
            year: m.releaseInfo ? String(m.releaseInfo).slice(0, 9) : "",
            poster: m.poster || `https://images.metahub.space/poster/small/${imdb}/img`,
            genres,
            _remote: true,
        };
    }

    function buildCinemetaCatalogUrl(type, sortId, genre, year, skip) {
        const catalogId = year ? "year" : (sortId === "imdbRating" ? "imdbRating" : "top");
        const extras = [];
        if (year) {
            extras.push(`genre=${encodeURIComponent(year)}`);
        } else if (genre) {
            extras.push(`genre=${encodeURIComponent(genre)}`);
        }
        if (skip > 0) extras.push(`skip=${skip}`);
        const extraPath = extras.length ? `/${extras.join("&")}` : "";
        return `${CINEMETA_BASE}/catalog/${type}/${catalogId}${extraPath}.json`;
    }

    async function loadPickerPublicCatalog(reset = false) {
        const pm = state.pickerModal;
        if (!pm || pm.source !== "public") return;
        const cacheKey = getPickerCatalogCacheKey(pm);

        if (reset) {
            const cached = PICKER_CATALOG_CACHE.get(cacheKey);
            if (cached && cached.items.length > 0) {
                pm.publicItems = cached.items.slice();
                pm.publicSkip = cached.skip;
                pm.publicHasMore = cached.hasMore;
                pm.loadingPublic = false;
                render();
                return;
            }
            pm.publicItems = [];
            pm.publicSkip = 0;
            pm.publicHasMore = true;
        } else if (pm.loadingPublic || !pm.publicHasMore) {
            return;
        }

        const reqId = ++pickerCatalogReqSeq;
        pm.loadingPublic = true;
        render();

        const skip = pm.publicSkip || 0;
        const sortId = pm.catalogSort || "top";
        const genre = pm.genreFilter || "";
        const year = pm.yearFilter || "";
        const types = pm.typeFilter === "series" ? ["series"] : pm.typeFilter === "movie" ? ["movie"] : ["series", "movie"];

        try {
            const responses = await Promise.all(
                types.map((t) =>
                    fetch(buildCinemetaCatalogUrl(t, sortId, genre, year, skip))
                        .then((r) => (r.ok ? r.json() : { metas: [] }))
                        .catch(() => ({ metas: [] }))
                )
            );
            if (!state.pickerModal || reqId !== pickerCatalogReqSeq || getPickerCatalogCacheKey(state.pickerModal) !== cacheKey) {
                return;
            }

            const existingKeys = new Set((state.pickerModal.publicItems || []).map((x) => `${x.type}:${x.imdb}`));
            const lists = responses.map((res, idx) => {
                const metas = Array.isArray(res?.metas) ? res.metas : [];
                return metas.map((m) => normalizeCinemetaCatalogMeta(m, types[idx])).filter(Boolean);
            });

            const interleaved = [];
            const maxLen = lists.reduce((m, arr) => Math.max(m, arr.length), 0);
            for (let i = 0; i < maxLen; i++) {
                for (const arr of lists) {
                    if (i < arr.length) interleaved.push(arr[i]);
                }
            }

            const added = [];
            for (const item of interleaved) {
                if (year && genre && item.genres.length > 0 && !item.genres.some((g) => g.toLowerCase() === genre.toLowerCase())) {
                    continue;
                }
                const k = `${item.type}:${item.imdb}`;
                if (existingKeys.has(k)) continue;
                existingKeys.add(k);
                added.push(item);
            }

            const rawFetchedMax = responses.reduce((m, r) => Math.max(m, Array.isArray(r?.metas) ? r.metas.length : 0), 0);
            const nextItems = [...(state.pickerModal.publicItems || []), ...added];
            const nextSkip = skip + Math.max(25, rawFetchedMax || 50);
            const hasMore = rawFetchedMax >= 20 && nextItems.length < 600;

            state.pickerModal.publicItems = nextItems;
            state.pickerModal.publicSkip = nextSkip;
            state.pickerModal.publicHasMore = hasMore;

            if (PICKER_CATALOG_CACHE.has(cacheKey)) {
                PICKER_CATALOG_CACHE.delete(cacheKey);
            } else if (PICKER_CATALOG_CACHE.size >= MAX_PICKER_CACHE_KEYS) {
                const oldest = PICKER_CATALOG_CACHE.keys().next().value;
                if (oldest) PICKER_CATALOG_CACHE.delete(oldest);
            }
            PICKER_CATALOG_CACHE.set(cacheKey, { items: nextItems.slice(), skip: nextSkip, hasMore });
        } catch (err) {
            console.warn("[TVTimeCalendar] Public catalog load failed:", err);
        } finally {
            if (state.pickerModal && reqId === pickerCatalogReqSeq) {
                state.pickerModal.loadingPublic = false;
                render();
            }
        }
    }

    async function searchPickerTitles(query) {
        const pm = state.pickerModal;
        if (!pm) return;
        const q = String(query || "").trim();
        if (q.length < 1) {
            pickerSearchReqSeq++;
            pm.remoteResults = [];
            pm.searching = false;
            render();
            return;
        }
        const reqId = ++pickerSearchReqSeq;
        pm.searching = true;
        render();
        const encoded = encodeURIComponent(q);
        const curQuery = q;
        try {
            const reqs = [
                fetch(`${CINEMETA_BASE}/catalog/series/top/search=${encoded}.json`).then((r) => (r.ok ? r.json() : { metas: [] })).catch(() => ({ metas: [] })),
                fetch(`${CINEMETA_BASE}/catalog/movie/top/search=${encoded}.json`).then((r) => (r.ok ? r.json() : { metas: [] })).catch(() => ({ metas: [] })),
            ];
            if (traktConfig?.clientId) {
                reqs.push(
                    fetch(`${TRAKT_API}/search/show,movie?query=${encoded}&limit=28`, {
                        headers: {
                            "trakt-api-version": "2",
                            "trakt-api-key": traktConfig.clientId,
                        },
                    })
                        .then((r) => (r.ok ? r.json() : []))
                        .catch(() => [])
                );
            }
            const [seriesRes, movieRes, traktSearchRes] = await Promise.all(reqs);
            if (!state.pickerModal || reqId !== pickerSearchReqSeq || state.pickerModal.query.trim() !== curQuery) return;
            const out = [];
            const seen = new Set();
            const sMetas = Array.isArray(seriesRes?.metas) ? seriesRes.metas : [];
            const mMetas = Array.isArray(movieRes?.metas) ? movieRes.metas : [];
            const interleaved = [];
            const maxLen = Math.max(sMetas.length, mMetas.length);
            for (let i = 0; i < maxLen; i++) {
                if (i < sMetas.length) interleaved.push(sMetas[i]);
                if (i < mMetas.length) interleaved.push(mMetas[i]);
            }
            for (const m of interleaved) {
                const norm = normalizeCinemetaCatalogMeta(m, "series");
                if (!norm) continue;
                const k = `${norm.type}:${norm.imdb}`;
                if (seen.has(k)) continue;
                seen.add(k);
                out.push(norm);
            }
            if (Array.isArray(traktSearchRes)) {
                for (const row of traktSearchRes) {
                    const isMovie = row?.type === "movie";
                    const obj = isMovie ? row?.movie : row?.show;
                    const imdb = obj?.ids?.imdb;
                    if (!imdb || !/^tt\d+$/i.test(imdb)) continue;
                    const type = isMovie ? "movie" : "series";
                    const k = `${type}:${imdb}`;
                    if (seen.has(k)) continue;
                    seen.add(k);
                    out.push({
                        imdb,
                        type,
                        title: obj.title || imdb,
                        year: obj.year ? String(obj.year) : "",
                        poster: `https://images.metahub.space/poster/small/${imdb}/img`,
                        genres: [],
                        _remote: true,
                    });
                }
            }
            state.pickerModal.remoteResults = out.slice(0, 80);
        } catch (err) {
            console.warn("[TVTimeCalendar] Picker search failed:", err);
        } finally {
            if (state.pickerModal && reqId === pickerSearchReqSeq && state.pickerModal.query.trim() === curQuery) {
                state.pickerModal.searching = false;
                render();
            }
        }
    }

    const LANG_TO_FLAG_CC = {
        en: "us", ja: "jp", ko: "kr", es: "es", fr: "fr", de: "de", it: "it",
        ar: "sa", zh: "cn", hi: "in", pt: "br", tr: "tr", ru: "ru", sv: "se",
        da: "dk", no: "no", nb: "no", nn: "no", nl: "nl", pl: "pl", th: "th",
        tl: "ph", he: "il", iw: "il", uk: "ua", cs: "cz", el: "gr", fi: "fi",
        id: "id", vi: "vn", fa: "ir", hu: "hu", ro: "ro", is: "is", ms: "my",
        ur: "pk", bn: "bd", ta: "in", te: "in", ml: "in", pa: "in", sr: "rs",
        hr: "hr", sk: "sk", bg: "bg", et: "ee", lv: "lv", lt: "lt", sl: "si",
        ka: "ge", sq: "al", mk: "mk", bs: "ba", ca: "es", eu: "es", gl: "es",
        cy: "gb", ga: "ie", af: "za", sw: "ke",
    };

    function renderOriginBadge(code, mode) {
        const raw = String(code || "").trim().toLowerCase();
        let cc = "";
        if (mode === "languages") {
            cc = LANG_TO_FLAG_CC[raw] || "";
        } else {
            const norm = raw === "uk" ? "gb" : raw;
            if (/^[a-z]{2}$/.test(norm)) cc = norm;
        }
        if (cc) {
            return `<img class="hi-flag-img" src="https://flagcdn.com/w40/${cc}.png" srcset="https://flagcdn.com/w80/${cc}.png 2x" width="22" height="15" loading="lazy" decoding="async" alt="" data-flag-fallback="${escapeHtml(String(code || "").toUpperCase())}" />`;
        }
        return `<span class="hi-code-chip">${escapeHtml(String(code || "").toUpperCase())}</span>`;
    }

    function resolveListTabState(list, readOnly = false, showsByImdb = null, moviesByImdb = null) {
        const items = Array.isArray(list?.items) ? list.items : [];
        const buckets = { series: [], movie: [], anime: [], cartoon: [] };
        for (const it of items) {
            const cat = getTierItemCategory(it, showsByImdb, moviesByImdb);
            if (buckets[cat]) buckets[cat].push(it);
            else buckets[it.type === "movie" ? "movie" : "series"].push(it);
        }
        const populated = TIER_CAT_ORDER.filter((cat) => buckets[cat].length > 0);
        if (populated.length <= 1) {
            return { buckets, populated, showTabs: false, activeTab: "all", visibleItems: items };
        }
        const saved = readOnly
            ? (state.friendListTabs[list.id] || list?.defaultTab || "")
            : (list?.defaultTab || "");
        const activeTab = saved === "all" || populated.includes(saved) ? saved : "all";
        const visibleItems = activeTab === "all" ? items : buckets[activeTab];
        return { buckets, populated, showTabs: true, activeTab, visibleItems };
    }

    function renderListsSection(lists = customLists, readOnly = false, username = "", showsRef = state.shows) {
        const safeLists = Array.isArray(lists) ? lists : [];
        const totalItems = safeLists.reduce((sum, l) => sum + (Array.isArray(l.items) ? l.items.length : 0), 0);
        const titleText = readOnly ? `${username ? `${username}'s ` : ""}Lists & Tiers` : "My Lists & Tiers";
        const showsByImdb = new Map((Array.isArray(showsRef) ? showsRef : []).map((s) => [String(s.imdb || "").toLowerCase(), s]));
        const moviesByImdb = readOnly
            ? new Map()
            : new Map((Array.isArray(state.movies) ? state.movies : []).map((m) => [String(m.imdb || "").toLowerCase(), m]));
        void hydrateMissingTierCategories(safeLists, readOnly);

        return `
            <div class="panel panel-shell">
                <div class="panel-head" style="align-items:center;flex-wrap:wrap;">
                    <div>
                        <div class="panel-title" style="display:inline-flex;align-items:center;gap:8px;">${ICONS.list}<span>${escapeHtml(titleText)}</span></div>
                        <div class="panel-sub" style="margin-top:2px;">${safeLists.length} ${safeLists.length === 1 ? "list" : "lists"} · ${totalItems} titles</div>
                    </div>
                    <div class="clist-head-acts">
                        ${totalItems > 0 ? `<button type="button" class="btn" data-export-tiers-png="${readOnly ? "friend" : "mine"}" title="Download &amp; copy Tier List PNG">${ICONS.download}<span>Export PNG</span></button>` : ""}
                        ${
                            readOnly
                                ? ""
                                : `<button type="button" class="btn" data-add-tier-preset="1" title="Create S, A, B, C tier lists">${ICONS.plus}<span>Tier Preset</span></button>
                                   <button type="button" class="btn btn-solid" data-open-list-modal="create">${ICONS.plus}<span>New List</span></button>`
                        }
                    </div>
                </div>
                ${
                    !safeLists.length
                        ? `<div class="clist-empty-all">${
                              readOnly
                                  ? "No lists or tier rankings shared yet."
                                  : "Create S-Tier / A-Tier rankings or custom lists for your favorite shows and movies."
                          }</div>`
                        : `<div class="clist-stack">
                            ${safeLists
                                .map((list, idx) => {
                                    const badge =
                                        list.kind === "tier"
                                            ? `<span class="clist-tier-badge" style="background:${escapeHtml(list.color)}">${escapeHtml(list.tier || "S")}</span>`
                                            : `<span class="clist-custom-dot" style="background:${escapeHtml(list.color)}"></span>`;
                                    const items = Array.isArray(list.items) ? list.items : [];
                                    const { buckets, populated, showTabs, activeTab, visibleItems } = resolveListTabState(
                                        list,
                                        readOnly,
                                        showsByImdb,
                                        moviesByImdb
                                    );
                                    const tabsHtml = showTabs
                                        ? `<div class="clist-type-tabs" role="tablist" aria-label="Tier categories">
                                            <button type="button" role="tab" aria-selected="${activeTab === "all" ? "true" : "false"}" class="clist-type-tab ${activeTab === "all" ? "active" : ""}" data-clist-tab="${escapeHtml(list.id)}|all|${readOnly ? "1" : "0"}" data-tab-type="all">
                                                <span>All</span><span class="clist-type-tab-num">${items.length}</span>
                                            </button>
                                            ${populated
                                                .map(
                                                    (cat) => `
                                                <button type="button" role="tab" aria-selected="${activeTab === cat ? "true" : "false"}" class="clist-type-tab ${activeTab === cat ? "active" : ""}" data-clist-tab="${escapeHtml(list.id)}|${cat}|${readOnly ? "1" : "0"}" data-tab-type="${cat}">
                                                    <span>${TIER_CAT_LABELS[cat]}</span><span class="clist-type-tab-num">${buckets[cat].length}</span>
                                                </button>`
                                                )
                                                .join("")}
                                        </div>`
                                        : "";
                                    return `
                                        <div class="clist-card" data-clist-key="${escapeHtml(list.id)}" data-active-tab="${activeTab}"${readOnly ? "" : ` data-clist-id="${escapeHtml(list.id)}"`}>
                                            <div class="clist-card-head">
                                                <div class="clist-card-left">
                                                    ${badge}
                                                    <span class="clist-name">${escapeHtml(list.name)}</span>
                                                    ${tabsHtml}
                                                    ${showTabs ? "" : `<span class="clist-count">${items.length} ${items.length === 1 ? "title" : "titles"}</span>`}
                                                </div>
                                                ${
                                                    readOnly
                                                        ? ""
                                                        : `<div class="clist-acts">
                                                            <button type="button" class="clist-add-btn" data-open-picker="${escapeHtml(list.id)}">${ICONS.plus}<span>Add</span></button>
                                                            <button type="button" class="icon-sq" data-move-list="${escapeHtml(list.id)}:up" aria-label="Move list up" ${idx === 0 ? "disabled" : ""}>${ICONS.arrowUp}</button>
                                                            <button type="button" class="icon-sq" data-move-list="${escapeHtml(list.id)}:down" aria-label="Move list down" ${idx === safeLists.length - 1 ? "disabled" : ""}>${ICONS.arrowDown}</button>
                                                            <button type="button" class="icon-sq" data-open-list-modal="rename:${escapeHtml(list.id)}" aria-label="Rename list">${ICONS.edit}</button>
                                                            <button type="button" class="icon-sq danger" data-delete-list="${escapeHtml(list.id)}" aria-label="Delete list">${ICONS.close}</button>
                                                        </div>`
                                                }
                                            </div>
                                            ${
                                                visibleItems.length
                                                    ? `<div class="clist-strip">
                                                        ${visibleItems
                                                            .map((it) => {
                                                                const itemCat = getTierItemCategory(it, showsByImdb, moviesByImdb);
                                                                const tagLabel = TIER_CARD_TAG_LABELS[itemCat] || (it.type === "movie" ? "Movie" : "TV");
                                                                let progHtml = "";
                                                                if (it.type === "movie") {
                                                                    if (!readOnly && state.watchedMoviesSet.has(it.imdb)) {
                                                                        progHtml = `<div class="clist-prog-track" title="Watched · 100%"><div class="clist-prog-fill is-done" style="width:100%"></div></div>`;
                                                                    }
                                                                } else {
                                                                    const s = showsByImdb.get(String(it.imdb || "").toLowerCase());
                                                                    const isDropped = Boolean(readOnly ? s?.dropped : (s?.dropped || droppedShows.has(it.imdb)));
                                                                    const watched = Number(s?.watchedEpisodes || 0);
                                                                    const aired = Number(s?.airedEpisodes || 0);
                                                                    const isDone = !isDropped && aired > 0 && watched >= aired;
                                                                    const exactPct = aired > 0 && watched > 0 ? Math.min(100, Math.round((watched / aired) * 100)) : 0;
                                                                    const pct = isDone
                                                                        ? 100
                                                                        : isDropped
                                                                          ? aired > 0 && watched > 0
                                                                            ? Math.max(8, Math.min(100, exactPct))
                                                                            : watched > 0
                                                                              ? 25
                                                                              : 8
                                                                          : aired > 0 && watched > 0
                                                                            ? Math.max(8, Math.min(99, exactPct))
                                                                            : watched > 0
                                                                              ? 25
                                                                              : 0;
                                                                    if (isDropped || pct > 0) {
                                                                        const cls = isDropped ? "is-dropped" : isDone ? "is-done" : "is-watching";
                                                                        const tip = isDropped
                                                                            ? aired > 0 && watched > 0
                                                                                ? `Dropped · ${watched}/${aired} (${exactPct}%)`
                                                                                : watched > 0
                                                                                  ? `Dropped · ${watched} eps`
                                                                                  : "Dropped"
                                                                            : isDone
                                                                              ? `Completed · 100%`
                                                                              : aired > 0
                                                                                ? `${watched}/${aired} · ${pct}%`
                                                                                : `${watched} eps`;
                                                                        progHtml = `<div class="clist-prog-track" title="${escapeHtml(tip)}"><div class="clist-prog-fill ${cls}" style="width:${pct}%"></div></div>`;
                                                                    }
                                                                }
                                                                return `
                                                                <div class="clist-item"${readOnly ? "" : ` data-clist-item="${escapeHtml(list.id)}|${escapeHtml(it.imdb)}|${escapeHtml(it.type)}|${itemCat}"`} data-open-link="#/detail/${it.type === "movie" ? "movie" : "series"}/${escapeHtml(it.imdb)}">
                                                                    <div class="clist-poster-wrap">
                                                                        <img class="clist-poster" src="${escapeHtml(it.poster)}" loading="lazy" draggable="false" alt="" />
                                                                        <span class="clist-type-tag">${tagLabel}</span>
                                                                        ${progHtml}
                                                                        ${readOnly ? "" : `<button type="button" class="clist-rm" data-remove-list-item="${escapeHtml(list.id)}|${escapeHtml(it.imdb)}|${escapeHtml(it.type)}" title="Remove">×</button>`}
                                                                    </div>
                                                                    <div class="clist-item-title" title="${escapeHtml(it.title)}">${escapeHtml(it.title)}</div>
                                                                </div>
                                                            `;
                                                            })
                                                            .join("")}
                                                    </div>`
                                                    : `<div class="clist-empty-row">
                                                        <span>No titles in this ${list.kind === "tier" ? "tier" : "list"} yet.</span>
                                                        ${readOnly ? "" : `<button type="button" class="mini-link" style="color:#c4b5fd" data-open-picker="${escapeHtml(list.id)}">+ Add show or movie</button>`}
                                                    </div>`
                                            }
                                        </div>
                                    `;
                                })
                                .join("")}
                        </div>`
                }
            </div>
        `;
    }

    function renderListModal() {
        const m = state.listModal;
        if (!m) return "";
        const isRename = m.mode === "rename";
        return `
            <div class="modal-backdrop" data-close-list-modal="1">
                <div class="modal" style="max-width:460px;">
                    <div class="modal-head">
                        <div>
                            <div class="modal-title">${isRename ? "Edit List" : "Create List"}</div>
                            <div class="modal-sub">Organize shows &amp; movies into tier rankings or custom collections.</div>
                        </div>
                        <button class="circle-btn" data-close-list-modal="1" title="Close">${ICONS.close}</button>
                    </div>

                    <div class="step-box">
                        <div class="field">
                            <label>List Type</label>
                            <div class="view-seg" style="width:100%;">
                                <button type="button" class="view-seg-btn ${m.kind === "tier" ? "active" : ""}" style="flex:1;" data-list-modal-kind="tier">Tier List</button>
                                <button type="button" class="view-seg-btn ${m.kind === "custom" ? "active" : ""}" style="flex:1;" data-list-modal-kind="custom">Custom List</button>
                            </div>
                        </div>
                        ${
                            m.kind === "tier"
                                ? `<div class="field" style="margin-top:12px;">
                                    <label>Tier</label>
                                    <div class="tier-pills">
                                        ${Object.keys(TIER_COLORS)
                                            .map((t) => {
                                                const active = m.tier === t;
                                                return `<button type="button" class="tier-pill ${active ? "active" : ""}" style="${active ? `background:${TIER_COLORS[t]};` : ""}" data-list-modal-tier="${t}">${t}</button>`;
                                            })
                                            .join("")}
                                    </div>
                                </div>`
                                : ""
                        }
                        <div class="field" style="margin-top:12px;">
                            <label>List Name</label>
                            <input id="tvtc-list-name" type="text" maxlength="48" value="${escapeHtml(m.name)}" placeholder="${m.kind === "tier" ? `${m.tier}-Tier` : "e.g. All-Time Favorites"}" />
                        </div>
                        <div class="field" style="margin-top:12px;">
                            <label>Accent Color</label>
                            <div class="swatch-row">
                                ${LIST_COLOR_PALETTE.map((c) => `<button type="button" class="swatch-btn ${m.color === c ? "active" : ""}" style="background:${c}" data-list-modal-color="${c}" aria-label="${c}"></button>`).join("")}
                            </div>
                        </div>
                        <div style="display:flex;gap:8px;margin-top:16px;">
                            <button type="button" class="btn" style="flex:1;" data-close-list-modal="1">Cancel</button>
                            <button type="button" class="btn btn-solid" style="flex:1;" data-save-list-modal="1">${isRename ? "Save Changes" : "Create List"}</button>
                        </div>
                    </div>
                </div>
            </div>
        `;
    }

    function renderListPickerModal() {
        const pm = state.pickerModal;
        if (!pm) return "";
        const list = customLists.find((l) => l.id === pm.listId);
        if (!list) return "";

        const selectedSet = new Set(list.items.map((it) => `${it.type}:${it.imdb}`));
        const rankedMap = new Map();
        for (const cl of customLists) {
            if (!Array.isArray(cl.items)) continue;
            const tag = cl.kind === "tier" && cl.tier ? `${cl.tier}-Tier` : cl.name;
            for (const it of cl.items) {
                const k = `${it.type}:${it.imdb}`;
                if (!rankedMap.has(k)) rankedMap.set(k, { listId: cl.id, label: tag, color: cl.color || "#8b5cf6" });
            }
        }

        const showsByImdb = new Map(state.shows.map((s) => [s.imdb, s]));
        const source = pm.source === "tracked" ? "tracked" : "public";
        const statusFilter = pm.statusFilter || "all";
        const catalogSort = pm.catalogSort || "top";
        const genreFilter = pm.genreFilter || "";
        const yearFilter = pm.yearFilter || "";
        const hideRanked = Boolean(pm.hideRanked);
        const q = pm.query.trim().toLowerCase();
        const combined = [];
        const seen = new Set();

        const getPickerStatus = (item) => {
            if (item.type === "movie") {
                if (state.watchedMoviesSet.has(item.imdb)) {
                    return { status: "done", pct: 100, cls: "is-done", tip: "Watched · 100%" };
                }
                return { status: "none", pct: 0, cls: "", tip: "" };
            }
            const s = showsByImdb.get(item.imdb);
            const isDropped = Boolean(s?.dropped || droppedShows.has(item.imdb));
            const watched = Number(s?.watchedEpisodes || 0);
            const aired = Number(s?.airedEpisodes || 0);
            const isDone = !isDropped && aired > 0 && watched >= aired;
            if (isDropped) {
                const dPct = aired > 0 && watched > 0 ? Math.max(8, Math.min(100, Math.round((watched / aired) * 100))) : watched > 0 ? 25 : 8;
                const dTip = aired > 0 && watched > 0 ? `Dropped · ${watched}/${aired} (${Math.min(100, Math.round((watched / aired) * 100))}%)` : watched > 0 ? `Dropped · ${watched} eps` : "Dropped";
                return { status: "dropped", pct: dPct, cls: "is-dropped", tip: dTip };
            }
            if (isDone) return { status: "done", pct: 100, cls: "is-done", tip: `Completed · ${watched}/${aired}` };
            if (watched > 0) {
                const pct = aired > 0 ? Math.max(8, Math.min(99, Math.round((watched / aired) * 100))) : 25;
                return { status: "watching", pct, cls: "is-watching", tip: aired > 0 ? `${watched}/${aired} · ${pct}%` : `${watched} eps` };
            }
            return { status: "none", pct: 0, cls: "", tip: "" };
        };

        const sourceItems = q.length >= 1
            ? (source === "tracked"
                ? [...state.watchedCatalog, ...(pm.remoteResults || [])]
                : [...(pm.remoteResults || []), ...(pm.publicItems || []), ...state.watchedCatalog])
            : (source === "public" ? (pm.publicItems || []) : state.watchedCatalog);

        for (const item of sourceItems) {
            if (pm.typeFilter !== "all" && item.type !== pm.typeFilter) continue;
            const isRemote = Boolean(item._remote);
            if (q && !(pm.remoteResults && pm.remoteResults.includes(item))) {
                const matchTitle = item.title.toLowerCase().includes(q) || item.imdb.toLowerCase().includes(q);
                if (!matchTitle) continue;
            }
            if (q && genreFilter && Array.isArray(item.genres) && item.genres.length > 0) {
                if (!item.genres.some((g) => g.toLowerCase() === genreFilter.toLowerCase())) continue;
            }
            if (q && yearFilter && item.year && !String(item.year).startsWith(yearFilter)) {
                continue;
            }
            const stInfo = getPickerStatus(item);
            if (source === "tracked" && statusFilter !== "all" && !isRemote && stInfo.status !== statusFilter) continue;
            const k = `${item.type}:${item.imdb}`;
            if (hideRanked && rankedMap.has(k) && !selectedSet.has(k)) continue;
            if (seen.has(k)) continue;
            seen.add(k);
            combined.push({ ...item, _st: stInfo, _rank: rankedMap.get(k) || null });
        }

        const displayItems = combined;
        const canLoadMore = source === "public" && !q && Boolean(pm.publicHasMore);

        const subSummary = q.length >= 1
            ? `${displayItems.length} ${displayItems.length === 1 ? "result" : "results"} across all shows & movies`
            : source === "public"
                ? `${displayItems.length} public ${displayItems.length === 1 ? "title" : "titles"} loaded · Scroll to browse more`
                : `${displayItems.length} tracked ${displayItems.length === 1 ? "title" : "titles"}`;

        return `
            <div class="modal-backdrop" data-close-picker="1">
                <div class="modal picker-modal">
                    <div class="modal-head" style="flex:0 0 auto;">
                        <div>
                            <div class="modal-title">Add Titles to ${escapeHtml(list.name)}</div>
                            <div class="modal-sub">${subSummary}</div>
                        </div>
                        <button class="circle-btn" data-close-picker="1" title="Close">${ICONS.close}</button>
                    </div>
                    <div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap;margin-top:4px;">
                        <div class="view-seg">
                            <button type="button" class="view-seg-btn ${source === "public" ? "active" : ""}" data-picker-source="public">Public Catalog</button>
                            <button type="button" class="view-seg-btn ${source === "tracked" ? "active" : ""}" data-picker-source="tracked">My Tracked</button>
                        </div>
                        <div class="search-wrap" style="flex:1;min-width:200px;">
                            ${ICONS.search}
                            <input id="tvtc-picker-search" class="search-input" style="width:100%;" type="search" value="${escapeHtml(pm.query)}" placeholder="Search any show or movie (instant)..." />
                        </div>
                        <div class="view-seg">
                            <button type="button" class="view-seg-btn ${pm.typeFilter === "all" ? "active" : ""}" data-picker-type="all">All</button>
                            <button type="button" class="view-seg-btn ${pm.typeFilter === "series" ? "active" : ""}" data-picker-type="series">Series</button>
                            <button type="button" class="view-seg-btn ${pm.typeFilter === "movie" ? "active" : ""}" data-picker-type="movie">Movies</button>
                        </div>
                    </div>
                    <div class="picker-status-bar">
                        ${
                            source === "public"
                                ? `
                                    <button type="button" class="picker-status-pill ${catalogSort === "top" ? "active" : ""}" data-picker-sort="top">Popular</button>
                                    <button type="button" class="picker-status-pill ${catalogSort === "imdbRating" ? "active" : ""}" data-picker-sort="imdbRating">Top Rated</button>
                                    <select id="tvtc-picker-genre" class="picker-filter-select" aria-label="Filter by genre">
                                        <option value="">All Genres</option>
                                        ${PICKER_GENRES.map((g) => `<option value="${escapeHtml(g)}" ${genreFilter === g ? "selected" : ""}>${escapeHtml(g)}</option>`).join("")}
                                    </select>
                                    <select id="tvtc-picker-year" class="picker-filter-select" aria-label="Filter by year">
                                        <option value="">Any Year</option>
                                        ${PICKER_YEARS.map((y) => `<option value="${y}" ${yearFilter === y ? "selected" : ""}>${y}</option>`).join("")}
                                    </select>
                                `
                                : `
                                    <button type="button" class="picker-status-pill ${statusFilter === "all" ? "active" : ""}" data-picker-status="all">All Status</button>
                                    <button type="button" class="picker-status-pill is-done ${statusFilter === "done" ? "active" : ""}" data-picker-status="done"><span class="picker-dot" style="background:#34d399"></span>Completed (100%)</button>
                                    <button type="button" class="picker-status-pill is-watching ${statusFilter === "watching" ? "active" : ""}" data-picker-status="watching"><span class="picker-dot" style="background:#a78bfa"></span>Watching</button>
                                    <button type="button" class="picker-status-pill is-dropped ${statusFilter === "dropped" ? "active" : ""}" data-picker-status="dropped"><span class="picker-dot" style="background:#fb7185"></span>Dropped</button>
                                `
                        }
                        <button type="button" class="picker-status-pill ${hideRanked ? "active" : ""}" data-picker-hide-ranked="1" style="margin-left:auto;">${hideRanked ? "Hiding Already Ranked" : "Hide Already Ranked"}</button>
                    </div>
                    ${pm.searching ? `<div style="margin-top:8px;font-size:12px;color:var(--text-3);">Searching catalog…</div>` : ""}
                    ${
                        displayItems.length
                            ? `<div class="picker-grid"><div class="picker-grid-inner">
                                ${displayItems
                                    .map((it) => {
                                        const isSel = selectedSet.has(`${it.type}:${it.imdb}`);
                                        const st = it._st;
                                        const otherRank = it._rank && it._rank.listId !== list.id ? it._rank : null;
                                        const cleanItem = { imdb: it.imdb, type: it.type, title: it.title, year: it.year, poster: it.poster };
                                        const payload = escapeHtml(JSON.stringify(cleanItem));
                                        return `
                                            <div class="picker-card ${isSel ? "selected" : ""}" data-toggle-picker-item="${payload}">
                                                <div class="picker-poster-wrap">
                                                    <img class="picker-poster" src="${escapeHtml(it.poster)}" loading="lazy" decoding="async" alt="" />
                                                    ${otherRank ? `<span class="picker-tier-tag" style="border-color:${escapeHtml(otherRank.color)}66;">${escapeHtml(otherRank.label)}</span>` : ""}
                                                    ${
                                                        st && st.pct > 0
                                                            ? `<div class="clist-prog-track" title="${escapeHtml(st.tip)}"><div class="clist-prog-fill ${st.cls}" style="width:${st.pct}%"></div></div>`
                                                            : ""
                                                    }
                                                </div>
                                                ${isSel ? `<span class="picker-check">${ICONS.check}</span>` : ""}
                                                <div class="picker-meta">
                                                    <div class="picker-title" title="${escapeHtml(it.title)}">${escapeHtml(it.title)}</div>
                                                    <div class="picker-sub">${it.type === "movie" ? "Movie" : "TV"}${it.year ? ` · ${escapeHtml(it.year)}` : ""}</div>
                                                </div>
                                            </div>
                                        `;
                                    })
                                    .join("")}
                            </div>
                            ${
                                canLoadMore
                                    ? `<div class="picker-load-more-wrap"><button type="button" class="picker-load-more-btn" data-picker-load-more="1" ${pm.loadingPublic ? "disabled" : ""}>${pm.loadingPublic ? "Loading more…" : "Load More"}</button></div>`
                                    : ""
                            }
                            </div>`
                            : `<div class="empty" style="flex:1;display:flex;flex-direction:column;justify-content:center;align-items:center;margin-top:14px;padding:28px 16px;"><h3>${pm.loadingPublic || pm.searching ? "Loading titles…" : "No matching titles"}</h3><p>${pm.loadingPublic || pm.searching ? "Fetching public shows and movies…" : "Try another filter, genre, year, or search term."}</p></div>`
                    }
                    <div style="flex:0 0 auto;display:flex;justify-content:flex-end;margin-top:14px;padding-top:14px;border-top:1px solid rgba(255,255,255,0.07);">
                        <button type="button" class="btn btn-solid" data-close-picker="1" data-picker-done-btn="1">Done (${list.items.length})</button>
                    </div>
                </div>
            </div>
        `;
    }

    function renderStatsTab(
        st = state.stats,
        readOnly = false,
        username = traktConfig.username,
        lists = customLists,
        statsOrder = prefs.statsOrder,
        showsRef = state.shows
    ) {
        const connected = readOnly ? !!st : isTraktConnected();
        const order = normalizeStatsOrder(statsOrder);
        const sections = {};

        // My Lists & Tiers is always available even before connecting Trakt
        sections.lists = renderListsSection(lists, readOnly, username, showsRef);

        if (!connected) {
            const connectHtml = `
                <div class="empty" style="margin-bottom:18px;">
                    <h3>${readOnly ? "Stats are unavailable" : "Connect Trakt to unlock your full Watch Stats"}</h3>
                    <p>${readOnly ? "Your friend has not connected Trakt or shared watch stats yet." : "See your total time watched, top genres, weekly watch rhythm, rating distribution, top shows leaderboard, and milestones."}</p>
                    ${readOnly ? "" : '<button class="btn btn-solid" data-open-trakt="1">Connect Trakt</button>'}
                </div>
            `;
            return `${connectHtml}${sections.lists}`;
        }

        if (!st) {
            return `
                <div class="empty" style="margin-bottom:18px;">
                    <h3>Crunching your Trakt stats...</h3>
                    <p>Click Refresh if this doesn't load automatically.</p>
                </div>
                ${sections.lists}
            `;
        }

        const genreColors = ["#8b5cf6", "#34d399", "#38bdf8", "#fb7185", "#c084fc", "#fb923c", "#2dd4bf", "#f472b6"];
        const maxGenre = Math.max(1, ...st.topGenres.map((g) => g.count));
        const maxNet = Math.max(1, ...st.topNetworks.map((n) => n.count));
        const maxWeekday = Math.max(1, ...st.weekdayBars.map((w) => w.count));
        const maxMonth = Math.max(1, ...(st.monthBuckets || []).map((m) => m.count));
        const maxDecade = Math.max(1, ...(st.decadeBars || []).map((d) => d.count));
        const maxRating = Math.max(1, ...st.ratingBars.map((r) => r.count));

        sections.hero = `
            <div class="stats-hero">
                <div class="stats-hero-top">
                    <div>
                        <div class="stats-eyebrow">Total Watch Time · @${escapeHtml(username || "trakt")}</div>
                        <div class="time-odometer">
                            ${
                                st.years > 0
                                    ? `<div class="odo-unit"><span class="odo-val">${st.years}</span><span class="odo-lbl">${st.years === 1 ? "Year" : "Years"}</span></div>`
                                    : ""
                            }
                            ${
                                st.months > 0 || st.years > 0
                                    ? `<div class="odo-unit"><span class="odo-val">${st.months}</span><span class="odo-lbl">${st.months === 1 ? "Month" : "Months"}</span></div>`
                                    : ""
                            }
                            <div class="odo-unit"><span class="odo-val">${st.days}</span><span class="odo-lbl">${st.days === 1 ? "Day" : "Days"}</span></div>
                            <div class="odo-unit"><span class="odo-val">${st.hours}</span><span class="odo-lbl">${st.hours === 1 ? "Hour" : "Hours"}</span></div>
                        </div>
                        <div style="margin-top:8px;font-size:12.5px;color:var(--text-3);font-variant-numeric:tabular-nums;">
                            ${formatNum(st.totalHours)} hours · ${formatNum(st.totalMinutes)} minutes across ${formatNum(st.episodesWatched)} episodes, ${formatNum(st.showsWatched)} series &amp; ${formatNum(st.moviesWatched)} movies
                        </div>
                    </div>

                    <div class="persona-pill">
                        <span class="persona-kicker">Viewer Profile</span>
                        <span class="persona-name">${escapeHtml(st.persona)}</span>
                        <span class="persona-sub">${escapeHtml(st.viewerRhythm)} · Peak: ${escapeHtml(st.peakDay)}${st.currentStreak >= 1 ? ` · ${st.currentStreak}d streak` : ""}</span>
                    </div>
                </div>

                <div class="split-wrap">
                    <div class="split-bar">
                        <div class="split-tv" style="width:${st.epPct}%"></div>
                        <div class="split-mv" style="width:${st.moviePct}%"></div>
                    </div>
                    <div class="split-legend">
                        <span class="leg-item"><span class="leg-dot" style="background:var(--accent)"></span>TV Shows · ${st.epPct}% (${formatNum(Math.round(st.epMinutes / 60))}h)</span>
                        <span class="leg-item"><span class="leg-dot" style="background:var(--emerald)"></span>Movies · ${st.moviePct}% (${formatNum(Math.round(st.movieMinutes / 60))}h)</span>
                    </div>
                </div>

                <div class="fun-strip">
                    <div class="fun-fact">Equivalent to <strong>${formatNum(st.funFacts.workWeeks)}</strong> full-time 40h work weeks on screen.</div>
                    <div class="fun-fact">You could have binged the entire Lord of the Rings extended trilogy <strong>${formatNum(st.funFacts.lotrMarathons)}×</strong>.</div>
                    <div class="fun-fact">Enough watch time to fly non-stop around the Earth <strong>${formatNum(st.funFacts.flightsAroundWorld)}×</strong>.</div>
                </div>

                ${(() => {
                    const fmtShortDate = (ymdOrMs) => {
                        if (!ymdOrMs) return "";
                        const d = typeof ymdOrMs === "number" ? new Date(ymdOrMs) : new Date(`${ymdOrMs}T12:00:00`);
                        if (Number.isNaN(d.getTime())) return String(ymdOrMs);
                        return d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
                    };
                    const expanded = Boolean(state.heroInsightsExpanded);
                    const pb = st.peakBinge;
                    const ls = st.longestStreak || { days: 0, start: "", end: "" };
                    const dr = st.dropoutStats || { count: 0, startedShows: 0, rate: 0, shows: [] };
                    const cp = st.completionStats || { pct: 0, watchedEps: 0, airedEps: 0, activeSeries: 0 };
                    const originMode = state.originChartMode === "languages" ? "languages" : "countries";
                    const originRows = originMode === "languages" ? (st.topLanguages || []) : (st.topCountries || []);
                    const maxOrigin = Math.max(1, ...originRows.map((x) => x.count));
                    const hs = state.historySyncStatus;
                    const cacheLabel = readOnly
                        ? `Computed from ${formatNum(st.historySampleSize || 0)} recent history plays`
                        : hs.syncing
                          ? `Syncing full Trakt history (page ${hs.page}/${hs.totalPages} · ${formatNum(hs.count)} cached)…`
                          : hs.complete
                            ? `${formatNum(hs.count || st.historySampleSize || 0)} Trakt history events cached locally · Instant mode`
                            : `${formatNum(st.historySampleSize || 0)} history events loaded`;

                    return `
                        ${
                            expanded
                                ? `
                            <div class="hero-insights-body">
                                <div class="hi-top-grid">
                                    <div class="hi-card">
                                        <div class="hi-head"><span class="hi-kicker">Peak Binge Day (24h)</span></div>
                                        ${
                                            pb
                                                ? `
                                            <div class="hi-big">${formatNum(pb.count)} ${pb.count === 1 ? "play" : "plays"} · ${pb.hours}h</div>
                                            <div class="hi-sub">
                                                ${pb.topTitle ? `<span class="hi-link" ${pb.topImdb ? `data-open-link="#/detail/${pb.topType === "m" ? "movie" : "series"}/${escapeHtml(pb.topImdb)}"` : ""}>${escapeHtml(pb.topTitle)}</span>${pb.otherTitles > 0 ? ` + ${pb.otherTitles} more` : ""}` : "Mixed session"}
                                                <br><span style="color:var(--text-3);">${escapeHtml(fmtShortDate(pb.dateMs))}</span>
                                            </div>
                                        `
                                                : `<div class="hi-big">—</div><div class="hi-sub">Sync history to detect your biggest 24h marathon.</div>`
                                        }
                                    </div>

                                    <div class="hi-card">
                                        <div class="hi-head"><span class="hi-kicker">Longest Binge Streak</span></div>
                                        <div class="hi-big">${formatNum(ls.days)} ${ls.days === 1 ? "day" : "days"}</div>
                                        <div class="hi-sub">
                                            ${ls.days > 0 ? `${escapeHtml(fmtShortDate(ls.start))}${ls.end && ls.end !== ls.start ? ` – ${escapeHtml(fmtShortDate(ls.end))}` : ""}` : "No consecutive streak yet"}
                                            <br><span style="color:var(--text-3);">Current streak: ${st.currentStreak > 0 ? `${st.currentStreak}d active` : "Inactive"}</span>
                                        </div>
                                    </div>

                                    <div class="hi-card">
                                        <div class="hi-head"><span class="hi-kicker">Active Completion</span></div>
                                        <div class="hi-big">${cp.pct}%</div>
                                        <div class="hi-prog-track"><div class="hi-prog-fill" style="width:${Math.min(100, cp.pct)}%"></div></div>
                                        <div class="hi-sub">${formatNum(cp.watchedEps)} / ${formatNum(cp.airedEps)} aired eps across ${formatNum(cp.activeSeries)} active series</div>
                                    </div>
                                </div>

                                <div class="hi-bot-grid">
                                    <div class="hi-card">
                                        <div class="hi-head">
                                            <span class="hi-kicker">Dropout Rate / Graveyard</span>
                                            <span style="font-size:12px;font-weight:700;color:#fda4af;">${dr.rate}% (${formatNum(dr.count)}/${formatNum(dr.startedShows)})</span>
                                        </div>
                                        <div class="hi-sub">Started shows (≥1 ep) with no watch activity in 6+ months.</div>
                                        ${
                                            dr.shows.length
                                                ? `
                                            <div class="hi-grave-list">
                                                ${dr.shows
                                                    .map(
                                                        (g) => `
                                                    <div class="hi-grave-row" data-open-link="#/detail/series/${escapeHtml(g.imdb)}">
                                                        <span class="hi-grave-name">${escapeHtml(g.name)}</span>
                                                        <span class="hi-grave-meta">${g.watched}${g.aired ? `/${g.aired}` : ""} eps · ${g.monthsIdle >= 12 ? `${Math.floor(g.monthsIdle / 12)}y+ idle` : `${g.monthsIdle}m idle`}</span>
                                                    </div>
                                                `
                                                    )
                                                    .join("")}
                                            </div>
                                        `
                                                : `<div class="hi-sub" style="color:var(--text-3);margin-top:4px;">No abandoned shows — everything started is either finished or active!</div>`
                                        }
                                    </div>

                                    <div class="hi-card">
                                        <div class="hi-head">
                                            <span class="hi-kicker">Top ${originMode === "languages" ? "Languages" : "Countries"}</span>
                                            <div class="hi-mode-tabs">
                                                <button type="button" class="hi-mode-btn ${originMode === "countries" ? "active" : ""}" data-origin-mode="countries">Countries</button>
                                                <button type="button" class="hi-mode-btn ${originMode === "languages" ? "active" : ""}" data-origin-mode="languages">Languages</button>
                                            </div>
                                        </div>
                                        ${
                                            originRows.length
                                                ? `
                                            <div class="hi-origin-list">
                                                ${originRows
                                                    .map((row) => {
                                                        const wPct = Math.max(6, Math.round((row.count / maxOrigin) * 100));
                                                        return `
                                                            <div class="hi-origin-row">
                                                                <div class="hi-origin-top">
                                                                    <span class="hi-origin-lbl">${renderOriginBadge(row.code, originMode)}<span>${escapeHtml(row.name)}</span></span>
                                                                    <span class="hi-origin-val">${formatNum(row.count)} · ${row.pct}%</span>
                                                                </div>
                                                                <div class="hi-origin-track"><div class="hi-origin-bar" style="width:${wPct}%"></div></div>
                                                            </div>
                                                        `;
                                                    })
                                                    .join("")}
                                            </div>
                                        `
                                                : `<div class="hi-sub" style="color:var(--text-3);">No origin metadata found yet.</div>`
                                        }
                                    </div>
                                </div>

                                <div class="hi-cache-foot">
                                    <span>${escapeHtml(cacheLabel)}</span>
                                    ${readOnly ? "" : `<button type="button" class="hi-resync-btn" data-resync-history="1" ${hs.syncing ? "disabled" : ""}>${hs.syncing ? "Syncing…" : "Resync Full History"}</button>`}
                                </div>
                            </div>
                        `
                                : ""
                        }
                        <div class="hero-expand-wrap">
                            <button type="button" class="hero-expand-handle ${expanded ? "is-open" : ""}" data-toggle-hero-insights="1" aria-expanded="${expanded ? "true" : "false"}" aria-label="${expanded ? "Collapse insights" : "Show more watch insights"}">
                                <span class="hero-expand-bar"></span>
                                <span class="hero-expand-chev">${ICONS.chevronDown}</span>
                            </button>
                        </div>
                    `;
                })()}
            </div>
        `;

        sections.kpis = `
            <div class="kpi-grid">
                <div class="kpi-card">
                    <div class="kpi-head"><span>Episodes Watched</span>${ICONS.tv}</div>
                    <div class="kpi-val">${formatNum(st.episodesWatched)}</div>
                    <div class="kpi-sub">${formatNum(st.episodePlays)} plays · ${formatNum(Math.round(st.epMinutes / 60))}h</div>
                </div>
                <div class="kpi-card">
                    <div class="kpi-head"><span>Series Tracked</span>${ICONS.award}</div>
                    <div class="kpi-val">${formatNum(st.showsWatched)}</div>
                    <div class="kpi-sub">${formatNum(st.completedShows)} done${Number(st.droppedShowsCount || 0) > 0 ? ` · ${formatNum(st.droppedShowsCount)} dropped` : ""} · ${formatNum(st.showsWatchlist)} saved</div>
                </div>
                <div class="kpi-card">
                    <div class="kpi-head"><span>Movies Watched</span>${ICONS.film}</div>
                    <div class="kpi-val">${formatNum(st.moviesWatched)}</div>
                    <div class="kpi-sub">${formatNum(st.moviePlays)} plays · ${formatNum(st.moviesWatchlist)} saved</div>
                </div>
                <div class="kpi-card">
                    <div class="kpi-head"><span>Activity &amp; Pace</span>${ICONS.flame}</div>
                    <div class="kpi-val">${formatNum(st.last30Count)}<span style="font-size:12px;color:var(--text-3);font-weight:600;"> / 30d</span></div>
                    <div class="kpi-sub">${formatNum(st.thisYearCount)} this yr · ${formatNum(st.rewatches)} rewatches</div>
                </div>
                <div class="kpi-card">
                    <div class="kpi-head"><span>Average Rating</span>${ICONS.star}</div>
                    <div class="kpi-val">${st.ratingsTotal > 0 ? st.avgRating.toFixed(1) : "—"}<span style="font-size:13px;color:var(--text-3);font-weight:600;">${st.ratingsTotal > 0 ? " / 10" : ""}</span></div>
                    <div class="kpi-sub">${st.ratingsTotal > 0 ? `${formatNum(st.ratingsTotal)} rated` : "No ratings yet"}</div>
                </div>
                <div class="kpi-card">
                    <div class="kpi-head"><span>Trakt Profile</span>${ICONS.clock}</div>
                    <div class="kpi-val">${formatNum(st.showsWatchlist + st.moviesWatchlist)}<span style="font-size:12px;color:var(--text-3);font-weight:600;"> saved</span></div>
                    <div class="kpi-sub">${formatNum(st.listsCount)} lists · ${formatNum(st.followersCount)} flwrs</div>
                </div>
            </div>
        `;

        const topMoviesList = Array.isArray(st.topMovies) ? st.topMovies : [];
        const activeMediaTab = state.topMediaTab === "movies" && topMoviesList.length ? "movies" : "series";
        sections.top_shows = st.topShows.length || topMoviesList.length
            ? `
                <div class="panel panel-shell">
                    <div class="panel-head">
                        <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;">
                            <div class="panel-title">Most-Watched ${activeMediaTab === "movies" ? "Movies" : "Series"}</div>
                            <div class="hi-mode-tabs">
                                <button type="button" class="hi-mode-btn ${activeMediaTab === "series" ? "active" : ""}" data-top-media-tab="series">Series</button>
                                <button type="button" class="hi-mode-btn ${activeMediaTab === "movies" ? "active" : ""}" data-top-media-tab="movies">Movies</button>
                            </div>
                        </div>
                        <div class="panel-sub">${activeMediaTab === "movies" ? `Top ${topMoviesList.length} by plays & runtime` : `Top ${st.topShows.length} by episodes watched`}</div>
                    </div>
                    <div class="top-shows-grid">
                        ${
                            activeMediaTab === "movies"
                                ? topMoviesList.length
                                    ? topMoviesList
                                          .map(
                                              (m, idx) => `
                                              <div class="top-show" data-open-link="#/detail/movie/${escapeHtml(m.imdb)}">
                                                  <div class="top-show-poster-wrap">
                                                      <img class="top-show-poster" src="${escapeHtml(m.poster)}" loading="lazy" alt="" />
                                                      <span class="rank-badge">${idx + 1}</span>
                                                  </div>
                                                  <div class="top-show-info">
                                                      <div class="top-show-name">${escapeHtml(m.name)}</div>
                                                      <div class="top-show-stat">${formatNum(m.plays)} ${m.plays === 1 ? "play" : "plays"} · ~${m.hours}h${m.year ? ` · ${escapeHtml(m.year)}` : ""}</div>
                                                  </div>
                                              </div>
                                          `
                                          )
                                          .join("")
                                    : `<div style="color:var(--text-3);font-size:12.5px;">No watched movies logged yet.</div>`
                                : st.topShows
                                      .map(
                                          (s, idx) => `
                                          <div class="top-show" data-open-link="#/detail/series/${escapeHtml(s.imdb)}">
                                              <div class="top-show-poster-wrap">
                                                  <img class="top-show-poster" src="${escapeHtml(s.poster)}" loading="lazy" alt="" />
                                                  <span class="rank-badge">${idx + 1}</span>
                                              </div>
                                              <div class="top-show-info">
                                                  <div class="top-show-name">${escapeHtml(s.name)}</div>
                                                  <div class="top-show-stat">${formatNum(s.episodes)} eps · ~${formatNum(s.hours)}h${s.completion ? ` · ${s.completion}%` : ""}</div>
                                                  ${
                                                      s.completion > 0
                                                          ? `<div class="ms-bar" style="margin-top:5px;height:3px;"><div class="ms-fill" style="width:${s.completion}%;background:${s.completion >= 100 ? "var(--emerald)" : "var(--accent)"}"></div></div>`
                                                          : ""
                                                  }
                                              </div>
                                          </div>
                                      `
                                      )
                                      .join("")
                        }
                    </div>
                </div>
            `
            : "";

        const topNetRows = (st.topNetworks || []).slice(0, 8);
        const topGenreRows = (st.topGenres || []).slice(0, 8);
        const visibleRecentFeed = (Array.isArray(st.recentFeed) ? st.recentFeed : [])
            .filter((f) => readOnly || !isRecentFeedItemHidden(f))
            .slice(0, 9);
        const hiddenRecentCount = !readOnly ? hiddenRecentItems.size : 0;
        sections.recent_networks_genres = `
            <div class="stats-trio-grid">
                <div class="stats-trio-left">
                    <div class="panel panel-shell">
                        <div class="panel-head">
                            <div class="panel-title">Recently Logged</div>
                            <div class="feed-head-right">
                                ${hiddenRecentCount > 0 ? `<button type="button" class="feed-restore-btn" data-restore-hidden-recent="1" title="Restore all hidden Recently Logged items">${hiddenRecentCount} hidden · Restore</button>` : ""}
                                <div class="panel-sub">Latest watch history</div>
                            </div>
                        </div>
                        <div class="feed-list">
                            ${
                                visibleRecentFeed.length
                                    ? visibleRecentFeed
                                          .map(
                                              (f) => `
                                              <div class="feed-row" ${f.link ? `data-open-link="${escapeHtml(f.link)}"` : ""}${!readOnly ? ` data-feed-key="${escapeHtml(recentFeedTitleKey(f))}" data-feed-entry="${escapeHtml(recentFeedEntryKey(f))}" data-feed-title="${escapeHtml(f.title)}" data-feed-type="${escapeHtml(f.mediaType || (String(f.sub || "").startsWith("Movie") ? "movie" : "series"))}"` : ""}>
                                                  <img class="feed-poster" src="${escapeHtml(f.poster)}" loading="lazy" alt="" />
                                                  <div class="feed-info">
                                                      <div class="feed-title">${escapeHtml(f.title)}</div>
                                                      <div class="feed-sub">${escapeHtml(f.sub)}</div>
                                                  </div>
                                                  <span class="feed-when">${escapeHtml(formatCountdown(f.watchedAt))}</span>
                                              </div>
                                          `
                                          )
                                          .join("")
                                    : `<div style="color:var(--text-3);font-size:12.5px;">${hiddenRecentCount > 0 ? "All recent items are hidden. Click Restore above to show them." : "No recent watch history yet."}</div>`
                            }
                        </div>
                    </div>
                </div>

                <div class="stats-trio-right">
                    <div class="panel">
                        <div class="panel-head">
                            <div class="panel-title">Top Networks</div>
                            <div class="panel-sub">Watched series</div>
                        </div>
                        <div class="hbar-list">
                            ${
                                topNetRows.length
                                    ? topNetRows
                                          .map((n) => {
                                              const pct = Math.max(8, Math.round((n.count / maxNet) * 100));
                                              return `
                                                  <div class="hbar-item">
                                                      <div class="hbar-top">
                                                          <span class="hbar-name">${escapeHtml(n.name)}</span>
                                                          <span class="hbar-count">${formatNum(n.count)} shows</span>
                                                      </div>
                                                      <div class="hbar-track"><div class="hbar-fill" style="width:${pct}%;background:var(--sky)"></div></div>
                                                  </div>
                                              `;
                                          })
                                          .join("")
                                    : `<div style="color:var(--text-3);font-size:12.5px;">No network data yet.</div>`
                            }
                        </div>
                    </div>

                    <div class="panel">
                        <div class="panel-head">
                            <div class="panel-title">Top Genres</div>
                            <div class="panel-sub">Shows &amp; movies</div>
                        </div>
                        <div class="hbar-list">
                            ${
                                topGenreRows.length
                                    ? topGenreRows
                                          .map((g, i) => {
                                              const pct = Math.max(6, Math.round((g.count / maxGenre) * 100));
                                              const color = genreColors[i % genreColors.length];
                                              return `
                                                  <div class="hbar-item">
                                                      <div class="hbar-top">
                                                          <span class="hbar-name">${escapeHtml(g.genre)}</span>
                                                          <span class="hbar-count">${formatNum(g.count)} titles</span>
                                                      </div>
                                                      <div class="hbar-track"><div class="hbar-fill" style="width:${pct}%;background:${color}"></div></div>
                                                  </div>
                                              `;
                                          })
                                          .join("")
                                    : `<div style="color:var(--text-3);font-size:12.5px;">No genre data yet.</div>`
                            }
                        </div>
                    </div>
                </div>
            </div>
        `;

        const decadesPanel = `
            <div class="panel">
                <div class="panel-head">
                    <div class="panel-title">Release Decades</div>
                    <div class="panel-sub">All watched titles</div>
                </div>
                <div class="vchart">
                    ${(st.decadeBars || [])
                        .map((d) => {
                            const hPct = d.count > 0 ? Math.max(10, Math.round((d.count / maxDecade) * 100)) : 4;
                            const isPeak = d.count > 0 && d.count === maxDecade;
                            return `
                                <div class="vcol ${isPeak ? "peak" : ""}">
                                    <span class="vval">${d.count || ""}</span>
                                    <div class="vbar-wrap"><div class="vbar" style="height:${hPct}%"></div></div>
                                    <span class="vlbl">${escapeHtml(d.label)}</span>
                                </div>
                            `;
                        })
                        .join("")}
                </div>
            </div>
        `;
        const ratingsPanel =
            st.ratingsTotal > 0
                ? `
                    <div class="panel">
                        <div class="panel-head">
                            <div class="panel-title">Rating Distribution</div>
                            <div class="panel-sub">Avg ${st.avgRating.toFixed(2)} / 10</div>
                        </div>
                        <div class="vchart">
                            ${st.ratingBars
                                .map((r) => {
                                    const hPct = r.count > 0 ? Math.max(10, Math.round((r.count / maxRating) * 100)) : 4;
                                    const isPeak = r.count > 0 && r.count === maxRating;
                                    return `
                                        <div class="vcol ${isPeak ? "peak" : ""}">
                                            <span class="vval">${r.count || ""}</span>
                                            <div class="vbar-wrap"><div class="vbar" style="height:${hPct}%"></div></div>
                                            <span class="vlbl">${r.score}</span>
                                        </div>
                                    `;
                                })
                                .join("")}
                        </div>
                    </div>
                `
                : "";
        const monthlyPanel =
            st.monthBuckets && st.monthBuckets.some((m) => m.count > 0)
                ? `
                    <div class="panel">
                        <div class="panel-head">
                            <div class="panel-title">Last 12 Months Activity</div>
                            <div class="panel-sub">${formatNum(st.thisYearCount)} plays in ${new Date().getFullYear()}</div>
                        </div>
                        <div class="vchart">
                            ${st.monthBuckets
                                .map((m) => {
                                    const hPct = m.count > 0 ? Math.max(10, Math.round((m.count / maxMonth) * 100)) : 4;
                                    const isPeak = m.count > 0 && m.count === maxMonth;
                                    return `
                                        <div class="vcol ${isPeak ? "peak" : ""}">
                                            <span class="vval">${m.count || ""}</span>
                                            <div class="vbar-wrap"><div class="vbar" style="height:${hPct}%"></div></div>
                                            <span class="vlbl">${escapeHtml(m.label)}</span>
                                        </div>
                                    `;
                                })
                                .join("")}
                        </div>
                    </div>
                `
                : "";
        const weeklyPanel = `
            <div class="panel">
                <div class="panel-head">
                    <div class="panel-title">Weekly Watch Rhythm</div>
                    <div class="panel-sub">Peak: ${escapeHtml(st.peakDay)} (${formatNum(st.historySampleSize)} plays)</div>
                </div>
                <div class="vchart">
                    ${st.weekdayBars
                        .map((w) => {
                            const hPct = w.count > 0 ? Math.max(10, Math.round((w.count / maxWeekday) * 100)) : 4;
                            const isPeak = w.count > 0 && w.count === maxWeekday;
                            return `
                                <div class="vcol ${isPeak ? "peak" : ""}">
                                    <span class="vval">${w.count || ""}</span>
                                    <div class="vbar-wrap"><div class="vbar" style="height:${hPct}%"></div></div>
                                    <span class="vlbl">${escapeHtml(w.label)}</span>
                                </div>
                            `;
                        })
                        .join("")}
                </div>
            </div>
        `;
        const chartPanels = [decadesPanel, monthlyPanel, weeklyPanel, ratingsPanel].filter(Boolean);
        const chartGridCls =
            chartPanels.length >= 4
                ? "charts-grid-4"
                : chartPanels.length === 3
                  ? "charts-grid-3"
                  : chartPanels.length === 2
                    ? "charts-grid"
                    : "";
        sections.activity_charts = chartGridCls
            ? `<div class="${chartGridCls}">${chartPanels.join("")}</div>`
            : chartPanels[0] || "";

        sections.milestones = `
            <div class="panel panel-shell">
                <div class="panel-head">
                    <div class="panel-title" style="display:inline-flex;align-items:center;gap:7px;">${ICONS.award}<span>Milestones</span></div>
                    <div class="panel-sub">${st.milestones.filter((m) => m.current >= m.target).length} / ${st.milestones.length} unlocked</div>
                </div>
                <div class="milestones-grid">
                    ${st.milestones
                        .map((m) => {
                            const done = m.current >= m.target;
                            const pct = Math.min(100, Math.round((m.current / m.target) * 100));
                            return `
                                <div class="milestone ${done ? "done" : ""}">
                                    <div class="ms-top">
                                        <span>${escapeHtml(m.label)}</span>
                                        <span>${done ? ICONS.check : `${pct}%`}</span>
                                    </div>
                                    <div class="ms-bar"><div class="ms-fill" style="width:${pct}%"></div></div>
                                    <div class="ms-sub">${formatNum(Math.min(m.current, m.target))} / ${formatNum(m.target)}</div>
                                </div>
                            `;
                        })
                        .join("")}
                </div>
            </div>
        `;

        const activeOrder = order.filter((id) => Boolean(sections[id]));
        const arranging = !readOnly && state.editingStatsLayout;

        const toolbar = readOnly
            ? ""
            : `<div class="stats-toolbar">
                <div class="stats-toolbar-note">${arranging ? "Drag sections or use ▲ / ▼ to reorder your Stats page." : ""}</div>
                <div class="stats-toolbar-acts">
                    ${arranging ? `<button type="button" class="btn" data-reset-stats-order="1">Reset Order</button>` : ""}
                    <button type="button" class="btn ${arranging ? "btn-solid" : ""}" data-toggle-stats-layout="1">${ICONS.layout}<span>${arranging ? "Done" : "Arrange Layout"}</span></button>
                </div>
            </div>`;

        const body = activeOrder
            .map((id, idx) => {
                if (arranging) {
                    return `<section class="stats-sec-wrap is-arranging ${state.dragStatId === id ? "is-dragging" : ""}" data-stat-sec="${id}">
                        <div class="stats-sec-bar">
                            <span class="stats-sec-label">${ICONS.grip}<span class="stats-sec-rank">${idx + 1}</span><span>${escapeHtml(STATS_SECTION_LABELS[id] || id)}</span></span>
                            <div class="stats-sec-btns">
                                <button type="button" class="btn" style="padding:3px 9px;font-size:11px;" data-move-stat-sec="${id}:top" title="Move to top" ${idx === 0 ? "disabled" : ""}>Top</button>
                                <button type="button" class="icon-sq" data-move-stat-sec="${id}:up" title="Move up" ${idx === 0 ? "disabled" : ""}>${ICONS.arrowUp}</button>
                                <button type="button" class="icon-sq" data-move-stat-sec="${id}:down" title="Move down" ${idx === activeOrder.length - 1 ? "disabled" : ""}>${ICONS.arrowDown}</button>
                            </div>
                        </div>
                    </section>`;
                }
                return `<section class="stats-sec-wrap" data-stat-sec="${id}">${sections[id]}</section>`;
            })
            .join("");

        return `${toolbar}${body}`;
    }

    function renderTraktModal() {
        if (!state.showTraktModal) return "";
        const connected = isTraktConnected();
        const flow = state.traktAuthFlow;
        const profile = getStremioProfile();
        const stremioSignedIn = Boolean(getStremioAuthContext());
        const nativeTrakt = profile?.auth?.user?.trakt;
        const nativeValid = Boolean(nativeTrakt && Date.now() / 1000 < nativeTrakt.created_at + nativeTrakt.expires_in);
        const stremioUserId = profile?.auth?.user?._id;

        const cloudBadge = !stremioSignedIn
            ? `<span style="font-size:11.5px;color:var(--text-3);">Sign in to Stremio to auto-sync across installs</span>`
            : state.traktCloudStatus === "synced"
              ? `<span style="font-size:11.5px;color:var(--emerald);font-weight:600;">● Encrypted backup synced to Stremio account</span>`
              : state.traktCloudStatus === "syncing"
                ? `<span style="font-size:11.5px;color:var(--accent-light);">Syncing backup to Stremio account…</span>`
                : state.traktCloudStatus === "error"
                  ? `<span style="font-size:11.5px;color:#fca5a5;">Backup retry needed (${escapeHtml(state.traktCloudError || "error")})</span>`
                  : `<span style="font-size:11.5px;color:var(--text-3);">Stremio cloud backup ready</span>`;

        return `
            <div class="modal-backdrop" data-close-modal="1">
                <div class="modal">
                    <div class="modal-head">
                        <div>
                            <div class="modal-title">Trakt.tv Sync</div>
                            <div class="modal-sub">Live upcoming schedule, watch stats, and encrypted Stremio-account sync.</div>
                        </div>
                        <button class="circle-btn" data-close-modal="1" title="Close">${ICONS.close}</button>
                    </div>

                    ${
                        connected
                            ? `
                            <div class="step-box">
                                <div class="step-title" style="display:flex;align-items:center;gap:8px;">
                                    <span class="status-dot"></span>
                                    <span>Connected as <strong>@${escapeHtml(traktConfig.username || "Trakt User")}</strong></span>
                                </div>
                                <div style="margin-top:6px;">${cloudBadge}</div>
                                <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:12px;">
                                    <button class="btn btn-solid" data-trakt-sync="1">${ICONS.refresh}<span>Sync Now</span></button>
                                    ${stremioSignedIn && state.traktCloudStatus === "error" ? `<button class="btn" data-trakt-cloud-backup="1">Retry Backup</button>` : ""}
                                    <button class="btn btn-trakt-off" data-trakt-disconnect="1">Disconnect</button>
                                </div>
                            </div>
                            `
                            : `
                            ${flow?.error ? `<div class="err-box">${escapeHtml(flow.error)}</div>` : ""}
                            ${
                                flow?.step === "device_loading"
                                    ? `
                                    <div class="step-box">
                                        <div class="step-title">Opening Trakt in your browser…</div>
                                        <div class="step-hint">Preparing activation code…</div>
                                    </div>
                                    `
                                    : flow?.step === "device_pending"
                                      ? `
                                      <div class="step-box">
                                          <div class="step-title">Approve in your browser</div>
                                          <div class="step-hint">${flow.copied ? "Code copied to your clipboard — paste (Ctrl+V) on Trakt and click Continue. iMBerio connects automatically." : "Enter this code on Trakt and click Continue. iMBerio connects automatically."}</div>
                                          <div class="code-copy-row" style="margin:12px 0;padding:12px 14px;">
                                              <span style="font-size:20px;font-weight:800;letter-spacing:0.18em;color:#fff;">${escapeHtml(flow.userCode)}</span>
                                              <button class="mini-link" style="color:var(--accent-light);font-weight:700;" data-copy-text="${escapeHtml(flow.userCode)}">Copy</button>
                                          </div>
                                          <div style="font-size:12px;color:var(--text-3);margin-bottom:10px;">Waiting for approval…</div>
                                          <div style="display:flex;gap:8px;flex-wrap:wrap;">
                                              <button class="btn btn-solid" style="flex:1;" data-open-ext="${escapeHtml(flow.verificationUrl)}">Open Trakt ${ICONS.external}</button>
                                              <button class="btn" data-cancel-auth="1">Cancel</button>
                                          </div>
                                      </div>
                                      `
                                      : `
                                      <div class="step-box">
                                          <div class="step-title">Connect your Trakt account</div>
                                          <div class="step-hint">Opens Trakt in your default browser using your existing browser login, and saves encrypted to your Stremio account.</div>
                                          <button class="btn btn-solid" style="width:100%;margin-top:12px;" data-start-trakt-auth="1">Sign in with Trakt ${ICONS.external}</button>
                                      </div>
                                      `
                            }
                            `
                    }

                    <div class="native-row">
                        <div>
                            <span>Stremio Scrobbling: </span>
                            <strong style="color:${nativeValid ? "var(--emerald)" : "var(--text-3)"};">${nativeValid ? "Active" : "Not linked"}</strong>
                        </div>
                        ${
                            !nativeValid && stremioUserId
                                ? `<button class="mini-link" style="color:var(--text-2)" data-open-ext="https://www.strem.io/trakt/auth/${encodeURIComponent(stremioUserId)}">Link in Stremio ${ICONS.external}</button>`
                                : ""
                        }
                    </div>
                </div>
            </div>
        `;
    }

    function renderToastOnly() {
        if (!shadowRoot) return;
        const old = shadowRoot.querySelector(".toast");
        if (old) old.remove();
        if (state.toast) {
            const el = document.createElement("div");
            el.className = `toast ${state.toast.type || "info"}`;
            el.textContent = state.toast.message;
            shadowRoot.appendChild(el);
        }
    }

    function resolveProfileAvatarUrl(code) {
        if (typeof code === "string") {
            const trimmed = code.trim();
            if (/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]{16,60000}$/i.test(trimmed)) return trimmed;
            if (/^https?:\/\//i.test(trimmed)) return trimmed;
            if (/^\d{1,2}$/.test(trimmed)) {
                const n = Number(trimmed);
                if (n >= 0 && n <= 11) return `https://www.stremio.com/images/avatars/avatar-${n}.png`;
            }
            return "";
        }
        if (Number.isInteger(code) && code >= 0 && code <= 11) {
            return `https://www.stremio.com/images/avatars/avatar-${code}.png`;
        }
        return "";
    }

    function readStremioSyncStore() {
        try {
            const raw = localStorage.getItem("stremiosync:v1");
            return raw ? JSON.parse(raw) : null;
        } catch {
            return null;
        }
    }

    function getMyHeaderAvatarUrl() {
        const ss = readStremioSyncStore();
        if (ss && typeof ss === "object") {
            const custom = resolveProfileAvatarUrl(ss.customAvatar);
            if (custom) return custom;
            const synced = resolveProfileAvatarUrl(ss.avatar);
            if (synced) return synced;
        }
        try {
            const navImg = document.querySelector(
                '[class*="trigger-avatar-"] img, [class*="menu-button-container-"] img, [class*="user-info-container-"] [class*="avatar-container-"] img'
            );
            const src = navImg?.getAttribute("src") || "";
            if (src && !/anonymous\.png$/i.test(src)) {
                const resolved = resolveProfileAvatarUrl(src);
                if (resolved) return resolved;
            }
        } catch {}
        const prof = getStremioProfile();
        const stremioAv = resolveProfileAvatarUrl(prof?.auth?.user?.avatar);
        if (stremioAv) return stremioAv;
        return "";
    }

    function getFriendHeaderAvatarUrl(view) {
        if (!view) return "";
        const ss = readStremioSyncStore();
        if (ss && Array.isArray(ss.friends)) {
            const hit = ss.friends.find((f) => f && f.pub === view.pub);
            if (hit) {
                const resolved = resolveProfileAvatarUrl(hit.avatar);
                if (resolved) return resolved;
            }
        }
        const direct = resolveProfileAvatarUrl(view.avatar || view.data?.avatar);
        if (direct) return direct;
        return "";
    }

    function renderSpotlightAvatar(avatarUrl, labelName) {
        const cleanName = String(labelName || "U").trim();
        const initial = escapeHtml((cleanName[0] || "U").toUpperCase());
        if (avatarUrl) {
            return `<div class="profile-spotlight-av is-clickable" data-zoom-img="${escapeHtml(avatarUrl)}" role="button" tabindex="0" aria-label="View profile photo"><img class="profile-spotlight-img" src="${escapeHtml(avatarUrl)}" alt="" data-av-fallback="${initial}" /></div>`;
        }
        return `<div class="profile-spotlight-av"><span class="profile-spotlight-fallback">${initial}</span></div>`;
    }

    const TIER_POINTS = {
        S: 5,
        A: 4,
        B: 3,
        C: 2,
        D: 1,
        F: 0,
    };

    function computeFriendTasteMatch(friendData) {
        if (!friendData) return null;
        const myMap = new Map();
        const addTitle = (map, imdb, name, poster, type, weight = 1, tier = "", tierColor = "", dropped = false) => {
            const id = String(imdb || "").trim();
            if (!id || !id.startsWith("tt")) return;
            const prev = map.get(id);
            const resolvedPoster = poster || `https://images.metahub.space/poster/small/${id}/img`;
            const normTier = tier && Object.prototype.hasOwnProperty.call(TIER_POINTS, tier) ? tier : "";
            if (!prev) {
                map.set(id, {
                    imdb: id,
                    name: name || id,
                    poster: resolvedPoster,
                    type: type === "movie" ? "movie" : "series",
                    weight,
                    tier: normTier,
                    tierColor: normTier ? (tierColor || TIER_COLORS[normTier] || "") : "",
                    watched: weight > 0 && !normTier,
                    dropped: Boolean(dropped),
                });
            } else {
                if (!normTier) {
                    prev.weight = Math.max(prev.weight, weight);
                    if (weight > 0) prev.watched = true;
                } else {
                    if (!prev.tier || TIER_POINTS[normTier] < TIER_POINTS[prev.tier]) {
                        prev.tier = normTier;
                        prev.tierColor = tierColor || TIER_COLORS[normTier] || "";
                    }
                }
                if (dropped) prev.dropped = true;
                if (name && prev.name === prev.imdb) prev.name = name;
            }
        };

        for (const s of Array.isArray(state.shows) ? state.shows : []) {
            if (hiddenShows.has(s.imdb)) continue;
            const isDropped = Boolean(s.dropped || droppedShows.has(s.imdb));
            addTitle(myMap, s.imdb, s.name, s.poster, "series", Math.max(1, Number(s.watchedEpisodes || 1)), "", "", isDropped);
        }
        for (const m of Array.isArray(state.movies) ? state.movies : []) {
            if (hiddenShows.has(m.imdb)) continue;
            addTitle(myMap, m.imdb, m.name || m.title, m.poster, "movie", Math.max(2, Number(m.plays || 1) * 2));
        }
        for (const m of Array.isArray(state.stats?.topMovies) ? state.stats.topMovies : []) {
            addTitle(myMap, m.imdb, m.name, m.poster, "movie", 3);
        }
        for (const list of Array.isArray(customLists) ? customLists : []) {
            const tierCode = list.kind === "tier" ? String(list.tier || "").toUpperCase() : "";
            const pts = tierCode && Object.prototype.hasOwnProperty.call(TIER_POINTS, tierCode) ? TIER_POINTS[tierCode] : 3;
            for (const it of Array.isArray(list.items) ? list.items : []) {
                addTitle(myMap, it.imdb, it.title, it.poster, it.type, pts * 10, tierCode, list.color || "");
            }
        }

        const friendMap = new Map();
        const friendPickCandidates = [];
        for (const s of Array.isArray(friendData.shows) ? friendData.shows : []) {
            addTitle(friendMap, s.imdb, s.name, s.poster, "series", Math.max(1, Number(s.watchedEpisodes || 1)), "", "", Boolean(s.dropped));
        }
        for (const m of Array.isArray(friendData.movies) ? friendData.movies : []) {
            addTitle(friendMap, m.imdb, m.name, m.poster, "movie", Math.max(2, Number(m.plays || 1) * 2));
        }
        for (const m of Array.isArray(friendData.stats?.topMovies) ? friendData.stats.topMovies : []) {
            addTitle(friendMap, m.imdb, m.name, m.poster, "movie", 3);
        }
        for (const list of Array.isArray(friendData.customLists) ? friendData.customLists : []) {
            const tierCode = list.kind === "tier" ? String(list.tier || "").toUpperCase() : "";
            const pts = tierCode && Object.prototype.hasOwnProperty.call(TIER_POINTS, tierCode) ? TIER_POINTS[tierCode] : 3;
            for (const it of Array.isArray(list.items) ? list.items : []) {
                addTitle(friendMap, it.imdb, it.title, it.poster, it.type, pts * 10, tierCode, list.color || "");
                if ((tierCode === "S" || tierCode === "A" || tierCode === "B") && it.imdb) {
                    friendPickCandidates.push({ id: it.imdb, pts });
                }
            }
        }

        if (myMap.size === 0 || friendMap.size === 0) return null;

        // Effective positive preference score (0..5) for any item
        const prefPoints = (item) => {
            if (item.tier) return TIER_POINTS[item.tier];
            if (item.dropped) return 1;
            return 3; // watched / saved without explicit tier rank
        };
        const isBadItem = (item) => item.tier === "F" || item.tier === "D" || item.dropped;

        const sharedFavorites = [];
        let positiveSharedCount = 0;
        let myPositiveTotal = 0;
        let frPositiveTotal = 0;
        for (const item of myMap.values()) {
            if (item.tier !== "F") myPositiveTotal++;
        }
        for (const item of friendMap.values()) {
            if (item.tier !== "F") frPositiveTotal++;
        }

        let tierEarnedPts = 0;
        let tierPossiblePts = 0;
        let tierClashPts = 0;
        let tierClashCount = 0;
        let tierRankedPairs = 0;

        for (const [id, fItem] of friendMap.entries()) {
            const mItem = myMap.get(id);
            if (!mItem) continue;

            const hasAnyTier = Boolean(mItem.tier || fItem.tier);
            const mPts = prefPoints(mItem);
            const fPts = prefPoints(fItem);
            const eitherF = mItem.tier === "F" || fItem.tier === "F";

            if (hasAnyTier) {
                tierRankedPairs++;
                if (eitherF) {
                    // F-tier adds ZERO points to match; if the other person liked/ranked it positively, it counts as a clash
                    const otherPts = Math.max(mPts, fPts);
                    if (otherPts > 0) {
                        tierPossiblePts += otherPts;
                        if (otherPts >= 3) {
                            tierClashPts += otherPts;
                            tierClashCount++;
                        }
                    }
                } else {
                    const maxPts = Math.max(mPts, fPts);
                    const diff = Math.abs(mPts - fPts);
                    const closeness = Math.max(0, 1 - diff / 4);
                    tierPossiblePts += maxPts;
                    tierEarnedPts += maxPts * closeness;
                    if (diff >= 3) {
                        tierClashPts += maxPts * 0.75;
                        tierClashCount++;
                    }
                }
            }

            // Never count F-tier titles as positive shared overlap
            if (eitherF) continue;
            positiveSharedCount++;

            // Only surface genuinely liked titles (no D/F/dropped and no severe rank mismatch) in Shared Favorites
            if (isBadItem(mItem) || isBadItem(fItem)) continue;
            if (hasAnyTier && Math.abs(mPts - fPts) >= 3) continue;

            const displayTier = fItem.tier || mItem.tier || "";
            const displayTierColor = fItem.tier ? fItem.tierColor : (mItem.tier ? mItem.tierColor : "");
            const favScore = (mPts + fPts) * 40 + (mItem.tier && fItem.tier ? 60 : 0) + Math.min(mItem.weight, fItem.weight);
            sharedFavorites.push({
                ...fItem,
                tier: displayTier,
                tierColor: displayTierColor,
                score: favScore,
            });
        }
        sharedFavorites.sort((a, b) => b.score - a.score);

        // Genre cosine similarity
        const myGenres = new Map((state.stats?.topGenres || []).map((g) => [String(g.genre || "").toLowerCase(), Number(g.count || 0)]));
        const frGenres = new Map((friendData.stats?.topGenres || []).map((g) => [String(g.genre || "").toLowerCase(), Number(g.count || 0)]));
        let dot = 0, normA = 0, normB = 0;
        const sharedGenreNames = [];
        for (const [g, va] of myGenres.entries()) {
            normA += va * va;
            const vb = frGenres.get(g) || 0;
            if (vb > 0) {
                dot += va * vb;
                sharedGenreNames.push({ name: g, weight: Math.min(va, vb) });
            }
        }
        for (const vb of frGenres.values()) normB += vb * vb;
        const genreSim = normA > 0 && normB > 0 ? dot / (Math.sqrt(normA) * Math.sqrt(normB)) : 0;
        sharedGenreNames.sort((a, b) => b.weight - a.weight);

        const minSize = Math.max(1, Math.min(Math.max(1, myPositiveTotal), Math.max(1, frPositiveTotal)));
        const unionSize = Math.max(1, myPositiveTotal + frPositiveTotal - positiveSharedCount);
        const overlapRatio = positiveSharedCount / minSize;
        const jaccardRatio = positiveSharedCount / unionSize;
        const titleSim = Math.min(1, overlapRatio * 0.72 + jaccardRatio * 0.28);

        const baseSim = normA > 0 && normB > 0
            ? titleSim * 0.64 + genreSim * 0.36
            : titleSim;

        let combinedSim = baseSim;
        if (tierPossiblePts > 0) {
            const tierSim = tierEarnedPts / tierPossiblePts;
            // Scale tier authority from 0.32 (1 ranked shared title) up to 0.65 (4+ ranked shared titles)
            const tierWeight = Math.min(0.65, 0.24 + Math.min(4, tierRankedPairs) * 0.1025);
            const clashRatio = Math.min(1, tierClashPts / tierPossiblePts);
            const clashDampener = 1 - clashRatio * 0.55;
            combinedSim = (tierSim * tierWeight + baseSim * (1 - tierWeight)) * clashDampener;
        } else if (tierRankedPairs > 0 && positiveSharedCount === 0) {
            // Only overlap was mutual F-tier trash -> zero positive points from F
            combinedSim = baseSim * 0.5;
        }

        const pct = Math.max(0, Math.min(99, Math.round(combinedSim * 100)));

        // Unseen recommendations from friend's S -> A -> B tiers first, then non-D/F topShows
        friendPickCandidates.sort((a, b) => b.pts - a.pts);
        const unseen = [];
        const seenRecIds = new Set();
        for (const cand of friendPickCandidates) {
            if (unseen.length >= 6) break;
            const id = cand.id;
            if (!myMap.has(id) && !seenRecIds.has(id)) {
                const it = friendMap.get(id);
                if (it && !isBadItem(it)) {
                    seenRecIds.add(id);
                    unseen.push(it);
                }
            }
        }
        for (const s of Array.isArray(friendData.stats?.topShows) ? friendData.stats.topShows : []) {
            if (unseen.length >= 6) break;
            if (s.imdb && !myMap.has(s.imdb) && !seenRecIds.has(s.imdb)) {
                const fExisting = friendMap.get(s.imdb);
                if (fExisting && isBadItem(fExisting)) continue;
                seenRecIds.add(s.imdb);
                unseen.push({
                    imdb: s.imdb,
                    name: s.name,
                    poster: s.poster || `https://images.metahub.space/poster/small/${s.imdb}/img`,
                    type: "series",
                    tier: fExisting?.tier || "",
                    tierColor: fExisting?.tierColor || "",
                });
            }
        }

        const verdict =
            pct >= 85 ? "Cinema Soulmates" :
            pct >= 70 ? "Strong Match" :
            pct >= 50 ? "Shared Vibe" :
            pct >= 25 ? "Curious Overlap" : "Opposite Tastes";

        return {
            pct,
            verdict,
            sharedCount: positiveSharedCount,
            clashCount: tierClashCount,
            sharedTop: sharedFavorites.slice(0, 6),
            unseenTop: unseen.slice(0, 6),
            topSharedGenres: sharedGenreNames.slice(0, 3).map((g) => g.name.replace(/\b\w/g, (c) => c.toUpperCase())),
        };
    }

    function renderFriendTasteMatchCard(view) {
        const tm = computeFriendTasteMatch(view?.data);
        if (!tm) return "";
        const r = 30;
        const circ = 2 * Math.PI * r;
        const dashOffset = circ * (1 - tm.pct / 100);
        const renderMiniStrip = (items) =>
            items
                .map(
                    (it) => `
                    <div class="tm-item" data-open-link="#/detail/${it.type === "movie" ? "movie" : "series"}/${escapeHtml(it.imdb)}">
                        <div class="tm-poster-box">
                            <img src="${escapeHtml(it.poster)}" loading="lazy" alt="" />
                            ${it.tier ? `<span class="tm-tier-pill" style="background:${escapeHtml(it.tierColor || "#fbbf24")}">${escapeHtml(it.tier)}</span>` : ""}
                        </div>
                        <div class="tm-item-name" title="${escapeHtml(it.name)}">${escapeHtml(it.name)}</div>
                    </div>`
                )
                .join("");

        return `
            <div class="tm-card">
                <div class="tm-top">
                    <div class="tm-ring-wrap">
                        <svg class="tm-ring-svg" viewBox="0 0 74 74">
                            <circle class="tm-ring-bg" cx="37" cy="37" r="${r}"></circle>
                            <circle class="tm-ring-fg" cx="37" cy="37" r="${r}" stroke-dasharray="${circ.toFixed(1)}" stroke-dashoffset="${dashOffset.toFixed(1)}"></circle>
                        </svg>
                        <div class="tm-ring-val">${tm.pct}%</div>
                    </div>
                    <div class="tm-summary">
                        <div class="tm-kicker">${ICONS.sparkles}<span>Taste Match with ${escapeHtml(view.name)}</span></div>
                        <div class="tm-headline"><span>${tm.pct}% Match</span><span class="tm-verdict">${escapeHtml(tm.verdict)}</span></div>
                        <div class="tm-sub">${tm.sharedCount} shared ${tm.sharedCount === 1 ? "title" : "titles"}${tm.clashCount ? ` · ${tm.clashCount} tier ${tm.clashCount === 1 ? "clash" : "clashes"}` : ""}${tm.topSharedGenres.length ? ` · Top shared genres: ${escapeHtml(tm.topSharedGenres.join(", "))}` : ""}</div>
                    </div>
                </div>
                ${
                    tm.sharedTop.length || tm.unseenTop.length
                        ? `<div class="tm-cols">
                            ${
                                tm.sharedTop.length
                                    ? `<div><div class="tm-col-title">Shared Favorites (${tm.sharedTop.length})</div><div class="tm-strip">${renderMiniStrip(tm.sharedTop)}</div></div>`
                                    : ""
                            }
                            ${
                                tm.unseenTop.length
                                    ? `<div><div class="tm-col-title">${escapeHtml(view.name)}'s Picks You Haven't Seen</div><div class="tm-strip">${renderMiniStrip(tm.unseenTop)}</div></div>`
                                    : ""
                            }
                        </div>`
                        : ""
                }
            </div>
        `;
    }

    async function loadBitmapForCanvas(url, timeoutMs = 4500) {
        if (!url || typeof url !== "string") return null;
        const ctrl = typeof AbortController !== "undefined" ? new AbortController() : null;
        const timer = setTimeout(() => { try { ctrl?.abort(); } catch {} }, timeoutMs);
        try {
            const resp = await fetch(url, { mode: "cors", signal: ctrl?.signal });
            if (!resp.ok) return null;
            const blob = await resp.blob();
            if (typeof createImageBitmap === "function") {
                return await createImageBitmap(blob);
            }
            return null;
        } catch {
            return null;
        } finally {
            clearTimeout(timer);
        }
    }

    function canvasRoundRect(ctx, x, y, w, h, r) {
        const rad = Math.min(r, w / 2, h / 2);
        ctx.beginPath();
        ctx.moveTo(x + rad, y);
        ctx.arcTo(x + w, y, x + w, y + h, rad);
        ctx.arcTo(x + w, y + h, x, y + h, rad);
        ctx.arcTo(x, y + h, x, y, rad);
        ctx.arcTo(x, y, x + w, y, rad);
        ctx.closePath();
    }

    async function exportTierListsToPng(lists, ownerLabel) {
        const nonEmpty = (Array.isArray(lists) ? lists : []).filter((l) => Array.isArray(l.items) && l.items.length > 0);
        if (!nonEmpty.length) {
            showToast("Add at least one title to export your Tier List", "info");
            return;
        }
        showToast("Rendering Tier List PNG…", "info");

        const W = 1280;
        const PAD_X = 44;
        const HEADER_H = 104;
        const FOOTER_H = 54;
        const CARD_PAD = 20;
        const CARD_HEAD_H = 44;
        const POSTER_W = 104;
        const POSTER_H = 152;
        const ITEM_GAP_X = 14;
        const ITEM_LABEL_H = 26;
        const ROW_STEP_Y = POSTER_H + ITEM_LABEL_H + 14;
        const INNER_W = W - PAD_X * 2 - CARD_PAD * 2;
        const PER_ROW = Math.max(1, Math.floor((INNER_W + ITEM_GAP_X) / (POSTER_W + ITEM_GAP_X)));

        let totalH = HEADER_H + FOOTER_H;
        const cardLayouts = nonEmpty.map((list) => {
            const rows = Math.max(1, Math.ceil(list.items.length / PER_ROW));
            const h = CARD_PAD + CARD_HEAD_H + rows * ROW_STEP_Y + CARD_PAD - 8;
            const y = totalH - FOOTER_H;
            totalH += h + 18;
            return { list, y, h, rows };
        });

        // Preload posters in parallel batches of 10 (never fails if a poster blocks CORS)
        const allItems = nonEmpty.flatMap((l) => l.items);
        const bitmapMap = new Map();
        for (let i = 0; i < allItems.length; i += 10) {
            const batch = allItems.slice(i, i + 10);
            const loaded = await Promise.all(
                batch.map((it) => loadBitmapForCanvas(it.poster || (it.imdb ? `https://images.metahub.space/poster/small/${it.imdb}/img` : "")))
            );
            batch.forEach((it, idx) => {
                if (loaded[idx]) bitmapMap.set(it.imdb + "|" + it.type, loaded[idx]);
            });
        }

        const scale = 1.5;
        const canvas = document.createElement("canvas");
        canvas.width = Math.round(W * scale);
        canvas.height = Math.round(totalH * scale);
        const ctx = canvas.getContext("2d");
        if (!ctx) {
            showToast("Canvas export unavailable", "error");
            return;
        }
        ctx.scale(scale, scale);

        // Background gradient
        const bgGrad = ctx.createLinearGradient(0, 0, W, totalH);
        bgGrad.addColorStop(0, "#100e20");
        bgGrad.addColorStop(0.5, "#151228");
        bgGrad.addColorStop(1, "#0d0b1a");
        ctx.fillStyle = bgGrad;
        ctx.fillRect(0, 0, W, totalH);

        // Ambient top glow
        const glow = ctx.createRadialGradient(260, 20, 10, 260, 20, 520);
        glow.addColorStop(0, "rgba(139, 92, 246, 0.24)");
        glow.addColorStop(1, "rgba(139, 92, 246, 0)");
        ctx.fillStyle = glow;
        ctx.fillRect(0, 0, W, 320);

        // Header
        const totalTitles = allItems.length;
        ctx.fillStyle = "#ffffff";
        ctx.font = '800 30px "Segoe UI", system-ui, -apple-system, sans-serif';
        ctx.fillText(ownerLabel ? `${ownerLabel}'s Tier List` : "My Tier List", PAD_X, 54);
        ctx.fillStyle = "rgba(216, 204, 255, 0.72)";
        ctx.font = '600 14px "Segoe UI", system-ui, -apple-system, sans-serif';
        ctx.fillText(`${nonEmpty.length} ${nonEmpty.length === 1 ? "list" : "lists"} · ${totalTitles} ${totalTitles === 1 ? "title" : "titles"}`, PAD_X, 80);

        // Subtle divider line
        const divGrad = ctx.createLinearGradient(PAD_X, 94, W - PAD_X, 94);
        divGrad.addColorStop(0, "rgba(164, 128, 242, 0.6)");
        divGrad.addColorStop(1, "rgba(164, 128, 242, 0.05)");
        ctx.fillStyle = divGrad;
        ctx.fillRect(PAD_X, 94, W - PAD_X * 2, 1.5);

        // Draw each tier / list card
        for (const { list, y, h } of cardLayouts) {
            const cardX = PAD_X;
            const cardW = W - PAD_X * 2;
            canvasRoundRect(ctx, cardX, y, cardW, h, 18);
            ctx.fillStyle = "#201E37";
            ctx.fill();
            ctx.strokeStyle = "rgba(164, 128, 242, 0.22)";
            ctx.lineWidth = 1.25;
            ctx.stroke();

            // Tier badge or color dot
            const headY = y + CARD_PAD;
            let nameX = cardX + CARD_PAD;
            if (list.kind === "tier") {
                canvasRoundRect(ctx, nameX, headY, 34, 30, 8);
                ctx.fillStyle = list.color || "#fbbf24";
                ctx.fill();
                ctx.fillStyle = "#11101d";
                ctx.font = '900 16px "Segoe UI", system-ui, sans-serif';
                ctx.textAlign = "center";
                ctx.fillText(String(list.tier || "S").slice(0, 2), nameX + 17, headY + 21);
                ctx.textAlign = "left";
                nameX += 46;
            } else {
                ctx.beginPath();
                ctx.arc(nameX + 7, headY + 15, 6, 0, Math.PI * 2);
                ctx.fillStyle = list.color || "#a78bfa";
                ctx.fill();
                nameX += 24;
            }

            ctx.fillStyle = "#ffffff";
            ctx.font = '700 18px "Segoe UI", system-ui, sans-serif';
            const listNameText = String(list.name || "List").slice(0, 46);
            ctx.fillText(listNameText, nameX, headY + 21);
            const nameW = ctx.measureText(listNameText).width;
            ctx.fillStyle = "rgba(255, 255, 255, 0.48)";
            ctx.font = '600 13px "Segoe UI", system-ui, sans-serif';
            ctx.fillText(`${list.items.length} ${list.items.length === 1 ? "title" : "titles"}`, nameX + nameW + 12, headY + 20);

            // Items grid
            const gridTop = headY + CARD_HEAD_H;
            list.items.forEach((it, idx) => {
                const col = idx % PER_ROW;
                const row = Math.floor(idx / PER_ROW);
                const ix = cardX + CARD_PAD + col * (POSTER_W + ITEM_GAP_X);
                const iy = gridTop + row * ROW_STEP_Y;

                const bmp = bitmapMap.get(it.imdb + "|" + it.type) || null;
                ctx.save();
                canvasRoundRect(ctx, ix, iy, POSTER_W, POSTER_H, 10);
                ctx.clip();
                if (bmp) {
                    const scaleCover = Math.max(POSTER_W / bmp.width, POSTER_H / bmp.height);
                    const dw = bmp.width * scaleCover;
                    const dh = bmp.height * scaleCover;
                    ctx.drawImage(bmp, ix + (POSTER_W - dw) / 2, iy + (POSTER_H - dh) / 2, dw, dh);
                } else {
                    const fg = ctx.createLinearGradient(ix, iy, ix + POSTER_W, iy + POSTER_H);
                    fg.addColorStop(0, "#2f2a54");
                    fg.addColorStop(1, "#18152e");
                    ctx.fillStyle = fg;
                    ctx.fillRect(ix, iy, POSTER_W, POSTER_H);
                    ctx.fillStyle = "rgba(255, 255, 255, 0.72)";
                    ctx.font = '700 22px "Segoe UI", system-ui, sans-serif';
                    ctx.textAlign = "center";
                    const initials = String(it.title || "?").split(/\s+/).slice(0, 2).map((w) => w[0] || "").join("").toUpperCase();
                    ctx.fillText(initials || "?", ix + POSTER_W / 2, iy + POSTER_H / 2 + 8);
                    ctx.textAlign = "left";
                }
                ctx.restore();

                canvasRoundRect(ctx, ix, iy, POSTER_W, POSTER_H, 10);
                ctx.strokeStyle = "rgba(255, 255, 255, 0.12)";
                ctx.lineWidth = 1;
                ctx.stroke();

                // Truncated title
                ctx.fillStyle = "rgba(244, 243, 250, 0.88)";
                ctx.font = '600 11.5px "Segoe UI", system-ui, sans-serif';
                let title = String(it.title || "");
                while (title.length > 3 && ctx.measureText(title).width > POSTER_W) {
                    title = title.slice(0, -2) + "…";
                }
                ctx.fillText(title, ix, iy + POSTER_H + 17);
            });
        }

        // Release bitmaps
        bitmapMap.forEach((b) => { try { b.close?.(); } catch {} });

        // Footer
        ctx.fillStyle = "rgba(255, 255, 255, 0.36)";
        ctx.font = '600 12.5px "Segoe UI", system-ui, sans-serif';
        ctx.fillText(`iMBerio · TVTime Calendar · ${new Date().toLocaleDateString()}`, PAD_X, totalH - 20);

        const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/png"));
        if (!blob) {
            showToast("Could not encode PNG image", "error");
            return;
        }

        let copied = false;
        try {
            if (navigator.clipboard && typeof navigator.clipboard.write === "function" && typeof ClipboardItem !== "undefined") {
                await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]);
                copied = true;
            }
        } catch {}

        const slug = String(ownerLabel || "imberio").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "imberio";
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = `${slug}-tier-list.png`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 5000);

        showToast(copied ? "Tier List PNG downloaded & copied to clipboard!" : "Tier List PNG downloaded!", "success");
    }

    function renderFriendPage(view) {
        const data = view.data;
        let body = "";
        let upcoming = [], recent = [];
        if (view.loading) {
            body = "<div class=\"empty\"><h3>Loading your friend's calendar…</h3><p>Checking live connection &amp; saved offline snapshot.</p></div>";
        } else if (view.error) {
            const prefill = getFriendTraktMap()[view.pub] || cleanTraktSlug(view.name);
            body = `<div class="empty"><h3>Calendar unavailable</h3><p>${escapeHtml(view.error)}</p>
                <div style="margin-top:18px;max-width:440px;margin-left:auto;margin-right:auto;text-align:left;">
                    <div style="font-size:12.5px;color:var(--text-3);margin-bottom:8px;text-align:center;">Or load their public Trakt profile directly (works even if they're offline):</div>
                    <div style="display:flex;gap:8px;">
                        <div class="search-wrap" style="flex:1;"><input id="tvtc-friend-trakt-input" class="search-input" style="width:100%;" type="text" value="${escapeHtml(prefill)}" placeholder="Trakt username" /></div>
                        <button class="btn btn-solid" data-load-friend-trakt="1">Load Public Trakt Stats</button>
                    </div>
                    ${traktConfig.clientId ? "" : `<div style="font-size:11.5px;color:var(--text-3);margin-top:8px;text-align:center;">Connect your own Trakt first (needed for a Client ID).</div>`}
                </div></div>`;
        } else if (data) {
            upcoming = getFilteredEpisodes("upcoming", data.episodes, view.searchQuery, true);
            recent = getFilteredEpisodes("recent", data.episodes, view.searchQuery, true);
            if (view.tab === "stats") body = `${renderFriendTasteMatchCard(view)}${renderStatsTab(data.stats, true, data.traktUsername, data.customLists, data.statsOrder, data.shows)}`;
            else if (view.tab === "shows") body = renderShowsTab(data.shows, true, view.searchQuery, data.movies);
            else {
                const list = view.tab === "recent" ? recent : upcoming;
                if (!list.length) {
                    body = `<div class="empty"><h3>No ${view.tab === "recent" ? "recent" : "upcoming"} episodes</h3><p>Nothing is scheduled from this friend's shows right now.</p></div>`;
                } else if (view.tab === "upcoming" && prefs.upcomingView === "show") {
                    body = renderUpcomingByShow(list, true);
                } else {
                    body = `<div class="banner-list">${list.map((ep, idx) => renderEpisodeBanner(ep, view.tab === "upcoming" && idx === 0, true, false)).join("")}</div>`;
                }
            }
        }
        const statusBadge = view.refreshing
            ? `<span class="friend-status-badge">Syncing latest…</span>`
            : view.isOffline && view.updatedAt
              ? `<span class="friend-status-badge offline">Last synced · ${escapeHtml(formatAgoShort(view.updatedAt))}</span>`
              : data && view.updatedAt
                ? `<span class="friend-status-badge">Updated ${escapeHtml(formatAgoShort(view.updatedAt))}</span>`
                : "";
        const friendAvatarUrl = getFriendHeaderAvatarUrl(view);
        const friendMoviesCount = Array.isArray(data?.movies) ? data.movies.length : 0;
        const friendTotalTitles = (Array.isArray(data?.shows) ? data.shows.length : 0) + friendMoviesCount;
        const friendCountLabel = friendMoviesCount > 0
            ? `${friendTotalTitles} titles (${data.shows.length} series · ${friendMoviesCount} movies)`
            : `${data?.shows?.length || 0} shows`;
        return `
            <div class="wrap">
                <div class="container">
                    <header class="header">
                        <div class="profile-hero-row">
                            ${renderSpotlightAvatar(friendAvatarUrl, view.name)}
                            <div class="title-block">
                                <button class="btn" data-friend-back="1" style="margin-bottom:8px">← My Calendar</button>
                                <h1>${escapeHtml(view.name)}'s Calendar</h1>
                                <div class="title-meta">${data ? (prefs.upcomingView === "show" ? `${friendCountLabel} · ${new Set(upcoming.map((e) => e.imdb)).size} upcoming shows` : `${friendCountLabel} · ${upcoming.length} upcoming episodes`) : "Shared privately through StremioSync"}${statusBadge}</div>
                            </div>
                        </div>
                        <div class="header-right"><button class="btn ${view.refreshing ? "spinning" : ""}" data-friend-refresh="1">${ICONS.refresh} Refresh</button></div>
                    </header>
                    <div class="nav-bar">
                        <nav class="tabs">
                            <button class="tab ${view.tab === "stats" ? "active" : ""}" data-friend-tab="stats">Stats</button>
                            <button class="tab ${view.tab === "shows" ? "active" : ""}" data-friend-tab="shows">Shows${data ? ` <span class="tab-num">${friendTotalTitles}</span>` : ""}</button>
                            <button class="tab ${view.tab === "upcoming" ? "active" : ""}" data-friend-tab="upcoming">Upcoming${data ? ` <span class="tab-num">${prefs.upcomingView === "show" ? new Set(upcoming.map((e) => e.imdb)).size : upcoming.length}</span>` : ""}</button>
                            <button class="tab ${view.tab === "recent" ? "active" : ""}" data-friend-tab="recent">Recently Aired</button>
                        </nav>
                        ${data && view.tab !== "stats" ? `<div class="nav-controls">${view.tab === "upcoming" ? renderUpcomingViewToggle() : ""}${view.tab === "shows" ? renderShowSort() : ""}<div class="search-wrap">${ICONS.search}<input id="tvtc-friend-search" class="search-input" type="search" value="${escapeHtml(view.searchQuery)}" placeholder="Filter shows..." /></div></div>` : ""}
                    </div>
                    ${body}
                </div>
            </div>`;
    }

    function captureStripScrolls() {
        const map = new Map();
        if (!shadowRoot) return map;
        shadowRoot.querySelectorAll(".clist-card").forEach((cardEl, idx) => {
            const stripEl = cardEl.querySelector(".clist-strip");
            if (!stripEl || stripEl.scrollLeft <= 0) return;
            const idKey = cardEl.getAttribute("data-clist-id") || cardEl.getAttribute("data-clist-key") || `idx:${idx}`;
            const tabKey = cardEl.getAttribute("data-active-tab") || "series";
            map.set(`${idKey}|${tabKey}`, stripEl.scrollLeft);
        });
        return map;
    }

    function restoreStripScrolls(map) {
        if (!shadowRoot || !map || map.size === 0) return;
        shadowRoot.querySelectorAll(".clist-card").forEach((cardEl, idx) => {
            const idKey = cardEl.getAttribute("data-clist-id") || cardEl.getAttribute("data-clist-key") || `idx:${idx}`;
            const tabKey = cardEl.getAttribute("data-active-tab") || "series";
            const savedLeft = map.get(`${idKey}|${tabKey}`);
            if (typeof savedLeft === "number" && savedLeft > 0) {
                const stripEl = cardEl.querySelector(".clist-strip");
                if (stripEl) stripEl.scrollLeft = savedLeft;
            }
        });
    }

    function render() {
        if (!shadowRoot) return;
        if (state.friendView) {
            const active = shadowRoot.activeElement;
            const focused = active && active.id === "tvtc-friend-search";
            const start = focused ? active.selectionStart : null;
            const end = focused ? active.selectionEnd : null;
            const prevFriendWrapScroll = shadowRoot.querySelector(".wrap")?.scrollTop ?? null;
            const prevFriendHostScroll = hostEl ? hostEl.scrollTop : null;
            const prevFriendStrips = captureStripScrolls();
            shadowRoot.innerHTML = `<style>${SHADOW_CSS}</style>${renderFriendPage(state.friendView)}`;
            if (prevFriendWrapScroll !== null) {
                const wr = shadowRoot.querySelector(".wrap");
                if (wr) wr.scrollTop = prevFriendWrapScroll;
            }
            if (prevFriendHostScroll !== null && hostEl) {
                hostEl.scrollTop = prevFriendHostScroll;
            }
            restoreStripScrolls(prevFriendStrips);
            if (focused) {
                const input = shadowRoot.getElementById("tvtc-friend-search");
                input?.focus();
                if (input && start !== null && end !== null) input.setSelectionRange(start, end);
            }
            return;
        }
        const profile = getStremioProfile();
        const hideSpoilers = Boolean(profile?.settings?.hideSpoilers);
        const connected = isTraktConnected();

        const upcomingList = getFilteredEpisodes("upcoming");
        const recentList = getFilteredEpisodes("recent");
        const visibleShowsCount = state.shows.filter((s) => !hiddenShows.has(s.imdb)).length;
        const visibleMoviesCount = (Array.isArray(state.movies) ? state.movies : []).filter((m) => !hiddenShows.has(m.imdb)).length;
        const totalMyTitlesCount = visibleShowsCount + visibleMoviesCount;
        const upcomingShowsCount = new Set(upcomingList.map((ep) => ep.imdb)).size;
        const showMode = prefs.upcomingView === "show";
        const upcomingBadge = showMode ? upcomingShowsCount : upcomingList.length;

        let bodyHtml = "";
        if (state.loading && state.episodes.length === 0 && prefs.tab !== "stats") {
            bodyHtml = `
                <div class="banner-list">
                    ${Array.from({ length: 4 }, () => `<div class="skeleton" style="height:136px;border-radius:14px;"></div>`).join("")}
                </div>
            `;
        } else if (prefs.tab === "shows") {
            bodyHtml = renderShowsTab();
        } else if (prefs.tab === "stats") {
            bodyHtml = renderStatsTab();
        } else {
            const list = prefs.tab === "recent" ? recentList : upcomingList;

            if (!list.length) {
                const isUp = prefs.tab === "upcoming";
                bodyHtml = `
                    <div class="empty">
                        <h3>${isUp ? "No upcoming episodes scheduled" : "No episodes aired in the last 14 days"}</h3>
                        <p>${
                            isUp
                                ? "Add ongoing series to your Stremio Library or connect Trakt to see every upcoming episode here."
                                : "Recently aired episodes from your shows will appear here so you never miss a drop."
                        }</p>
                        ${!connected ? `<button class="btn btn-solid" data-open-trakt="1">Connect Trakt</button>` : ""}
                    </div>
                `;
            } else if (prefs.tab === "upcoming" && prefs.upcomingView === "show") {
                bodyHtml = renderUpcomingByShow(list, false);
            } else {
                const allowComments = prefs.tab === "recent";
                bodyHtml = `
                    <div class="banner-list ${allowComments && state.openCurtains.size > 0 ? "has-focus" : ""}">
                        ${list.map((ep, idx) => renderEpisodeBanner(ep, prefs.tab === "upcoming" && idx === 0, false, allowComments)).join("")}
                    </div>
                `;
            }
        }

        const activeEl = shadowRoot.activeElement;
        const activeId = activeEl ? activeEl.id : "";
        const wasSearching = activeId === "tvtc-search" || activeId === "tvtc-picker-search" || activeId === "tvtc-list-name";
        const selStart = wasSearching ? activeEl.selectionStart : null;
        const selEnd = wasSearching ? activeEl.selectionEnd : null;
        const prevPickerScroll = shadowRoot.querySelector(".picker-grid")?.scrollTop ?? null;
        const prevWrapScroll = shadowRoot.querySelector(".wrap")?.scrollTop ?? null;
        const prevHostScroll = hostEl ? hostEl.scrollTop : null;
        const prevStripScrolls = captureStripScrolls();

        const myAvatarUrl = getMyHeaderAvatarUrl();
        const myDisplayName = (readStremioSyncStore()?.username || profile?.auth?.user?.fullname || profile?.auth?.user?.email || "Me");
        shadowRoot.innerHTML = `
            <style>${SHADOW_CSS}</style>
            <div class="wrap">
                <div class="container">
                    <header class="header">
                        <div class="profile-hero-row">
                            ${renderSpotlightAvatar(myAvatarUrl, myDisplayName)}
                            <div class="title-block">
                                <h1>Upcoming Calendar</h1>
                                <div class="title-meta">${
                                    totalMyTitlesCount > 0
                                        ? (showMode ? `${totalMyTitlesCount} titles · ${upcomingShowsCount} upcoming shows` : `${totalMyTitlesCount} titles · ${upcomingList.length} upcoming episodes`)
                                        : "Chronological episode schedule"
                                }</div>
                            </div>
                        </div>
                        <div class="header-right">
                            ${
                                offlineTraktQueue.length > 0
                                    ? `<button class="btn btn-queue" data-flush-queue="1" title="Sync queued offline Trakt updates"><span class="queue-dot"></span><span>Queued · ${offlineTraktQueue.length}</span></button>`
                                    : ""
                            }
                            <button class="btn ${connected ? "" : "btn-trakt-off"}" data-open-trakt="1">
                                ${
                                    connected
                                        ? `<span class="status-dot"></span><span>@${escapeHtml(traktConfig.username || "trakt")}</span>`
                                        : `<span>Connect Trakt</span>`
                                }
                            </button>
                            <button class="btn btn-icon ${state.loading ? "spinning" : ""}" data-refresh="1" title="Refresh">${ICONS.refresh}</button>
                        </div>
                    </header>

                    <div class="nav-bar">
                        <nav class="tabs">
                            <button class="tab ${prefs.tab === "upcoming" ? "active" : ""}" data-tab="upcoming">
                                <span>Upcoming</span>
                                <span class="tab-num">${upcomingBadge}</span>
                            </button>
                            <button class="tab ${prefs.tab === "recent" ? "active" : ""}" data-tab="recent">
                                <span>Recently Aired</span>
                                <span class="tab-num">${recentList.length}</span>
                            </button>
                            <button class="tab ${prefs.tab === "shows" ? "active" : ""}" data-tab="shows">
                                <span>My Shows</span>
                                <span class="tab-num">${totalMyTitlesCount}</span>
                            </button>
                            <button class="tab ${prefs.tab === "stats" ? "active" : ""}" data-tab="stats">
                                <span>Stats</span>
                            </button>
                        </nav>

                        ${
                            prefs.tab !== "stats"
                                ? `
                                <div class="nav-controls">
                                    ${prefs.tab === "upcoming" ? renderUpcomingViewToggle() : ""}
                                    ${prefs.tab === "shows" ? renderShowSort() : ""}
                                    <div class="search-wrap">
                                        ${ICONS.search}
                                        <input id="tvtc-search" class="search-input" type="search" value="${escapeHtml(state.searchQuery)}" placeholder="Filter shows..." />
                                    </div>
                                </div>
                                `
                                : ""
                        }
                    </div>

                    ${bodyHtml}
                </div>
            </div>
            ${renderTraktModal()}
            ${renderListModal()}
            ${renderListPickerModal()}
            ${state.lightboxUrl ? `<div class="lightbox" data-close-lightbox="1"><img src="${escapeHtml(state.lightboxUrl)}" alt="" /></div>` : ""}
            ${state.toast ? `<div class="toast ${state.toast.type || "info"}">${escapeHtml(state.toast.message)}</div>` : ""}
        `;

        shadowRoot.querySelectorAll("img[data-fallback-1]").forEach((img) => {
            img.addEventListener("error", function onErr() {
                const f1 = img.getAttribute("data-fallback-1");
                const f2 = img.getAttribute("data-fallback-2");
                if (f1 && img.src !== f1) {
                    img.removeAttribute("data-fallback-1");
                    img.src = f1;
                } else if (f2 && img.src !== f2) {
                    img.removeAttribute("data-fallback-2");
                    img.src = f2;
                } else {
                    img.style.opacity = "0";
                    img.removeEventListener("error", onErr);
                }
            });
        });

        hydratePendingCurtainMedia(shadowRoot);

        if (prevPickerScroll !== null) {
            const pg = shadowRoot.querySelector(".picker-grid");
            if (pg) pg.scrollTop = prevPickerScroll;
        }
        if (prevWrapScroll !== null) {
            const wr = shadowRoot.querySelector(".wrap");
            if (wr) wr.scrollTop = prevWrapScroll;
        }
        if (prevHostScroll !== null && hostEl) {
            hostEl.scrollTop = prevHostScroll;
        }
        restoreStripScrolls(prevStripScrolls);

        if (wasSearching && activeId) {
            const inp = shadowRoot.getElementById(activeId);
            if (inp) {
                inp.focus();
                if (selStart !== null && selEnd !== null) inp.setSelectionRange(selStart, selEnd);
            }
        }
    }

    // -------------------- Event Delegation --------------------
    function bindShadowEvents() {
        if (!shadowRoot || shadowRoot.__tvtcBound) return;
        shadowRoot.__tvtcBound = true;

        shadowRoot.addEventListener(
            "error",
            (e) => {
                const el = e.target;
                if (el instanceof HTMLImageElement && el.classList.contains("c-media-img")) {
                    el.style.display = "none";
                } else if (el instanceof HTMLImageElement && el.classList.contains("profile-spotlight-img")) {
                    const span = document.createElement("span");
                    span.className = "profile-spotlight-fallback";
                    span.textContent = el.getAttribute("data-av-fallback") || "U";
                    el.replaceWith(span);
                } else if (el instanceof HTMLImageElement && el.classList.contains("hi-flag-img")) {
                    const chip = document.createElement("span");
                    chip.className = "hi-code-chip";
                    chip.textContent = el.getAttribute("data-flag-fallback") || "";
                    el.replaceWith(chip);
                }
            },
            true
        );

        onGlobal(window, "keydown", (e) => {
            if (!alive || e.key !== "Escape" || !shadowRoot) return;
            const lb = shadowRoot.querySelector(".lightbox");
            if (lb) {
                e.preventDefault();
                e.stopPropagation();
                state.lightboxUrl = "";
                lb.remove();
                return;
            }
            if (state.pickerModal) {
                e.preventDefault();
                e.stopPropagation();
                state.pickerModal = null;
                render();
                return;
            }
            if (state.listModal) {
                e.preventDefault();
                e.stopPropagation();
                state.listModal = null;
                render();
                return;
            }
            if (state.showTraktModal) {
                e.preventDefault();
                e.stopPropagation();
                state.showTraktModal = false;
                render();
                return;
            }
            if (state.openCurtains.size > 0) {
                const openKeys = Array.from(state.openCurtains.keys());
                state.openCurtains.clear();
                for (const k of openKeys) updateCurtainDOM(k, false);
            }
        });

        shadowRoot.addEventListener("input", (e) => {
            if (e.target && e.target.id === "tvtc-friend-search" && state.friendView) {
                state.friendView.searchQuery = e.target.value;
                render();
                return;
            }
            if (e.target && e.target.id === "tvtc-search") {
                state.searchQuery = e.target.value;
                render();
                return;
            }
            if (e.target && e.target.id === "tvtc-list-name" && state.listModal) {
                state.listModal.name = e.target.value;
                return;
            }
            if (e.target && e.target.id === "tvtc-picker-search" && state.pickerModal) {
                state.pickerModal.query = e.target.value;
                if (pickerSearchTimer) clearTimeout(pickerSearchTimer);
                const qVal = e.target.value;
                render();
                pickerSearchTimer = setTimeout(() => {
                    void searchPickerTitles(qVal);
                }, 240);
            }
        });

        shadowRoot.addEventListener("change", (e) => {
            if (!state.pickerModal || !e.target) return;
            if (e.target.id === "tvtc-picker-genre") {
                state.pickerModal.genreFilter = e.target.value || "";
                const pg = shadowRoot.querySelector(".picker-grid");
                if (pg) pg.scrollTop = 0;
                if (state.pickerModal.source === "public" && !state.pickerModal.query.trim()) {
                    void loadPickerPublicCatalog(true);
                } else {
                    render();
                }
            } else if (e.target.id === "tvtc-picker-year") {
                state.pickerModal.yearFilter = e.target.value || "";
                const pg = shadowRoot.querySelector(".picker-grid");
                if (pg) pg.scrollTop = 0;
                if (state.pickerModal.source === "public" && !state.pickerModal.query.trim()) {
                    void loadPickerPublicCatalog(true);
                } else {
                    render();
                }
            }
        });

        shadowRoot.addEventListener(
            "scroll",
            (e) => {
                const target = e.target;
                if (!(target instanceof Element) || !target.classList.contains("picker-grid")) return;
                const pm = state.pickerModal;
                if (!pm || pm.source !== "public" || pm.query.trim() || pm.loadingPublic || !pm.publicHasMore) return;
                if (target.scrollHeight - target.scrollTop - target.clientHeight < 340) {
                    void loadPickerPublicCatalog(false);
                }
            },
            true
        );

        const stopInputKeyBubble = (e) => {
            const el = e.target;
            if (el instanceof Element && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.tagName === "SELECT" || el.isContentEditable)) {
                if (e.key === "Escape") {
                    if (state.pickerModal) {
                        state.pickerModal = null;
                        render();
                    } else if (state.listModal) {
                        state.listModal = null;
                        render();
                    } else if (state.showTraktModal) {
                        state.showTraktModal = false;
                        render();
                    }
                    e.stopPropagation();
                    return;
                }
                // Prevent Stremio's global hotkeys (e.g., Backspace -> history.back) from firing while typing in Shadow DOM inputs
                e.stopPropagation();
                if (e.type === "keydown" && e.key === "Enter") {
                    if (el.id === "tvtc-friend-trakt-input" && state.friendView) {
                        startPublicTraktLoad(state.friendView.pub, el.value);
                    } else if (el.id === "tvtc-list-name" && state.listModal) {
                        shadowRoot.querySelector("[data-save-list-modal]")?.click();
                    }
                }
            }
        };
        shadowRoot.addEventListener("keydown", stopInputKeyBubble);
        shadowRoot.addEventListener("keyup", stopInputKeyBubble);
        shadowRoot.addEventListener("keypress", stopInputKeyBubble);

        // Smooth pointer-based hold-and-drag for moving & reordering posters across Tier Lists
        let clistDragSuppressClickUntil = 0;
        shadowRoot.addEventListener("pointerdown", (e) => {
            if (e.button !== 0 || state.friendView) return;
            const target = e.target instanceof Element ? e.target : null;
            if (!target || target.closest("button")) return;
            const itemEl = target.closest(".clist-item[data-clist-item]");
            if (!itemEl) return;

            const rawMeta = itemEl.getAttribute("data-clist-item") || "";
            const parts = rawMeta.split("|");
            if (parts.length < 3) return;
            const srcListId = parts[0];
            const imdb = parts[1];
            const type = parts[2];
            const dragCat = parts[3] && VALID_TIER_TABS.has(parts[3]) && parts[3] !== "all"
                ? parts[3]
                : (type === "movie" ? "movie" : "series");

            const startX = e.clientX;
            const startY = e.clientY;
            let lastX = startX;
            let lastY = startY;
            let active = false;
            let ghostEl = null;
            let caretEl = null;
            let currentTargetCard = null;
            let currentTargetListId = null;
            let currentTargetTab = "all";
            let currentInsertIdx = 0;
            let autoScrollRaf = null;
            const itemRect = itemEl.getBoundingClientRect();
            const grabOffsetX = startX - itemRect.left;
            const grabOffsetY = startY - itemRect.top;

            const clearDropHighlights = (card) => {
                if (!card) return;
                card.classList.remove("is-drop-target");
                card.querySelectorAll(".clist-type-tab.is-drop-dest").forEach((t) => t.classList.remove("is-drop-dest"));
            };

            const updateDropTarget = (cx, cy) => {
                const cards = Array.from(shadowRoot.querySelectorAll(".clist-card[data-clist-id]"));
                let hitCard = null;
                for (const card of cards) {
                    const r = card.getBoundingClientRect();
                    if (cy >= r.top - 6 && cy <= r.bottom + 6 && cx >= r.left - 12 && cx <= r.right + 12) {
                        hitCard = card;
                        break;
                    }
                }

                if (currentTargetCard && currentTargetCard !== hitCard) {
                    clearDropHighlights(currentTargetCard);
                }
                currentTargetCard = hitCard;
                if (!hitCard) {
                    currentTargetListId = null;
                    if (caretEl) caretEl.style.display = "none";
                    return;
                }

                hitCard.classList.add("is-drop-target");
                currentTargetListId = hitCard.getAttribute("data-clist-id");

                const dstTab = hitCard.getAttribute("data-active-tab") || "all";
                currentTargetTab = dstTab;
                if (dstTab !== "all" && dstTab !== dragCat) {
                    currentInsertIdx = -1;
                    if (caretEl) caretEl.style.display = "none";
                    hitCard.querySelector(`.clist-type-tab[data-tab-type="${dragCat}"]`)?.classList.add("is-drop-dest");
                    return;
                }

                const strip = hitCard.querySelector(".clist-strip");
                if (!strip) {
                    currentInsertIdx = 0;
                    if (caretEl) caretEl.style.display = "none";
                    return;
                }

                const stripItems = Array.from(strip.querySelectorAll(".clist-item"));
                let idx = stripItems.length;
                let caretX = 0;
                let caretTop = strip.getBoundingClientRect().top + 4;
                let caretHeight = 140;

                if (stripItems.length === 0) {
                    const sr = strip.getBoundingClientRect();
                    caretX = sr.left + 12;
                } else {
                    for (let i = 0; i < stripItems.length; i++) {
                        const r = stripItems[i].getBoundingClientRect();
                        const midX = r.left + r.width / 2;
                        if (cx < midX) {
                            idx = i;
                            caretX = r.left - 6;
                            caretTop = r.top;
                            caretHeight = Math.min(140, r.height || 140);
                            break;
                        }
                    }
                    if (idx === stripItems.length) {
                        const lastR = stripItems[stripItems.length - 1].getBoundingClientRect();
                        caretX = lastR.right + 5;
                        caretTop = lastR.top;
                        caretHeight = Math.min(140, lastR.height || 140);
                    }
                }

                currentInsertIdx = idx;
                if (caretEl) {
                    const sr = strip.getBoundingClientRect();
                    const clampedX = Math.max(sr.left + 2, Math.min(sr.right - 4, caretX));
                    caretEl.style.display = "block";
                    caretEl.style.transform = `translate3d(${Math.round(clampedX)}px, ${Math.round(caretTop)}px, 0)`;
                    caretEl.style.height = `${Math.round(caretHeight)}px`;
                }
            };

            const tickAutoScroll = () => {
                if (!active) return;
                const scroller = hostEl || shadowRoot.querySelector(".wrap");
                if (scroller) {
                    const rect = scroller.getBoundingClientRect();
                    const edge = 76;
                    if (lastY < rect.top + edge) {
                        const factor = Math.max(0.2, (rect.top + edge - lastY) / edge);
                        scroller.scrollTop -= Math.round(14 * factor);
                    } else if (lastY > rect.bottom - edge) {
                        const factor = Math.max(0.2, (lastY - (rect.bottom - edge)) / edge);
                        scroller.scrollTop += Math.round(14 * factor);
                    }
                }
                if (currentTargetCard) {
                    const strip = currentTargetCard.querySelector(".clist-strip");
                    if (strip && strip.scrollWidth > strip.clientWidth) {
                        const sr = strip.getBoundingClientRect();
                        const hEdge = 64;
                        if (lastX < sr.left + hEdge) {
                            strip.scrollLeft -= 12;
                        } else if (lastX > sr.right - hEdge) {
                            strip.scrollLeft += 12;
                        }
                    }
                }
                autoScrollRaf = requestAnimationFrame(tickAutoScroll);
            };

            const activateDrag = () => {
                if (active) return;
                active = true;
                itemEl.classList.add("is-drag-source");
                document.body.style.cursor = "grabbing";

                ghostEl = itemEl.cloneNode(true);
                ghostEl.className = "clist-drag-ghost";
                ghostEl.removeAttribute("data-open-link");
                ghostEl.removeAttribute("data-clist-item");
                ghostEl.style.transform = `translate3d(${Math.round(lastX - grabOffsetX)}px, ${Math.round(lastY - grabOffsetY)}px, 0)`;
                shadowRoot.appendChild(ghostEl);

                caretEl = document.createElement("div");
                caretEl.className = "clist-drop-caret";
                shadowRoot.appendChild(caretEl);

                updateDropTarget(lastX, lastY);
                autoScrollRaf = requestAnimationFrame(tickAutoScroll);
            };

            const holdTimer = setTimeout(activateDrag, 180);

            const cleanup = () => {
                clearTimeout(holdTimer);
                if (autoScrollRaf) {
                    cancelAnimationFrame(autoScrollRaf);
                    autoScrollRaf = null;
                }
                window.removeEventListener("pointermove", onMove, true);
                window.removeEventListener("pointerup", onUp, true);
                window.removeEventListener("pointercancel", onCancel, true);
                window.removeEventListener("keydown", onEscCancel, true);
                itemEl.classList.remove("is-drag-source");
                clearDropHighlights(currentTargetCard);
                ghostEl?.remove();
                caretEl?.remove();
                if (active) {
                    document.body.style.cursor = "";
                    clistDragSuppressClickUntil = Date.now() + 360;
                }
            };

            const onMove = (ev) => {
                lastX = ev.clientX;
                lastY = ev.clientY;
                if (!active) {
                    if (Math.hypot(lastX - startX, lastY - startY) >= 8) {
                        clearTimeout(holdTimer);
                        activateDrag();
                    }
                    return;
                }
                ev.preventDefault();
                if (ghostEl) {
                    ghostEl.style.transform = `translate3d(${Math.round(lastX - grabOffsetX)}px, ${Math.round(lastY - grabOffsetY)}px, 0)`;
                }
                updateDropTarget(lastX, lastY);
            };

            const onCancel = () => {
                cleanup();
            };

            const onEscCancel = (ev) => {
                if (ev.key === "Escape" && active) {
                    ev.preventDefault();
                    ev.stopPropagation();
                    cleanup();
                }
            };

            const onUp = () => {
                const wasActive = active;
                const dstListId = currentTargetListId;
                const dstTab = currentTargetTab;
                const insertIdx = currentInsertIdx;
                cleanup();
                if (!wasActive || !dstListId) return;

                const srcList = customLists.find((l) => l.id === srcListId);
                const dstList = customLists.find((l) => l.id === dstListId);
                if (!srcList || !dstList || !Array.isArray(srcList.items) || !Array.isArray(dstList.items)) return;

                const fromIdx = srcList.items.findIndex((x) => x.imdb === imdb && x.type === type);
                if (fromIdx === -1) return;

                const countCatBefore = (arr, rawIdx, cat) => {
                    let count = 0;
                    for (let i = 0; i < rawIdx && i < arr.length; i++) {
                        if (getTierItemCategory(arr[i]) === cat) count++;
                    }
                    return count;
                };

                const insertIntoCatSlot = (arr, item, cat, slotIdx) => {
                    if (slotIdx < 0) {
                        arr.push(item);
                        return;
                    }
                    let seen = 0;
                    for (let i = 0; i < arr.length; i++) {
                        if (getTierItemCategory(arr[i]) !== cat) continue;
                        if (seen === slotIdx) {
                            arr.splice(i, 0, item);
                            return;
                        }
                        seen++;
                    }
                    arr.push(item);
                };

                if (srcListId === dstListId) {
                    if (dstTab === "all") {
                        const adjustedIdx = insertIdx > fromIdx ? insertIdx - 1 : insertIdx;
                        if (insertIdx < 0 || adjustedIdx === fromIdx) return;
                        const [moved] = srcList.items.splice(fromIdx, 1);
                        srcList.items.splice(Math.max(0, Math.min(srcList.items.length, adjustedIdx)), 0, moved);
                    } else {
                        const fromCatIdx = countCatBefore(srcList.items, fromIdx, dragCat);
                        const adjustedSlot = insertIdx > fromCatIdx ? insertIdx - 1 : insertIdx;
                        if (insertIdx < 0 || adjustedSlot === fromCatIdx) return;
                        const [moved] = srcList.items.splice(fromIdx, 1);
                        insertIntoCatSlot(srcList.items, moved, dragCat, Math.max(0, adjustedSlot));
                    }
                    saveCustomLists();
                    render();
                    notifySnapshotUpdated();
                    return;
                }

                const [moved] = srcList.items.splice(fromIdx, 1);
                const dupIdx = dstList.items.findIndex((x) => x.imdb === moved.imdb && x.type === moved.type);
                let targetSlot = insertIdx;
                if (dupIdx !== -1) {
                    if (dstTab === "all") {
                        dstList.items.splice(dupIdx, 1);
                        if (targetSlot >= 0 && dupIdx < targetSlot) targetSlot -= 1;
                    } else {
                        const dupCatIdx = countCatBefore(dstList.items, dupIdx, dragCat);
                        dstList.items.splice(dupIdx, 1);
                        if (targetSlot >= 0 && dupCatIdx < targetSlot) targetSlot -= 1;
                    }
                }
                if (dstTab === "all") {
                    const pos = targetSlot < 0 ? dstList.items.length : Math.max(0, Math.min(dstList.items.length, targetSlot));
                    dstList.items.splice(pos, 0, moved);
                } else {
                    insertIntoCatSlot(dstList.items, moved, dragCat, targetSlot);
                }
                saveCustomLists();
                render();
                notifySnapshotUpdated();
                const tabLabel = TIER_CAT_LABELS[dragCat] || "All";
                showToast(`Moved "${moved.title}" → ${dstList.name} (${tabLabel})`, "info");
            };

            window.addEventListener("pointermove", onMove, true);
            window.addEventListener("pointerup", onUp, true);
            window.addEventListener("pointercancel", onCancel, true);
            window.addEventListener("keydown", onEscCancel, true);
        });

        // Smooth pointer-based drag-and-drop for compact Stats Arrange rows
        shadowRoot.addEventListener("pointerdown", (e) => {
            if (e.button !== 0 || !state.editingStatsLayout) return;
            const target = e.target instanceof Element ? e.target : null;
            if (!target || target.closest("button")) return;
            const sec = target.closest(".stats-sec-wrap.is-arranging");
            if (!sec) return;
            const dragId = sec.getAttribute("data-stat-sec");
            if (!dragId) return;
            e.preventDefault();
            state.dragStatId = dragId;
            sec.classList.add("is-dragging");

            const onMove = (ev) => {
                if (!state.dragStatId) return;
                const rows = Array.from(shadowRoot.querySelectorAll(".stats-sec-wrap.is-arranging"));
                const targetRow = rows.find((row) => {
                    const r = row.getBoundingClientRect();
                    return ev.clientY >= r.top && ev.clientY <= r.bottom;
                });
                if (!targetRow) return;
                const overId = targetRow.getAttribute("data-stat-sec");
                if (!overId || overId === state.dragStatId) return;
                const next = normalizeStatsOrder(prefs.statsOrder);
                const fromIdx = next.indexOf(state.dragStatId);
                const toIdx = next.indexOf(overId);
                if (fromIdx === -1 || toIdx === -1) return;
                next.splice(fromIdx, 1);
                next.splice(toIdx, 0, state.dragStatId);
                prefs.statsOrder = next;
                savePrefs();
                render();
            };

            const onUp = () => {
                window.removeEventListener("pointermove", onMove);
                window.removeEventListener("pointerup", onUp);
                window.removeEventListener("pointercancel", onUp);
                if (state.dragStatId) {
                    state.dragStatId = null;
                    notifySnapshotUpdated();
                    render();
                }
            };

            window.addEventListener("pointermove", onMove);
            window.addEventListener("pointerup", onUp);
            window.addEventListener("pointercancel", onUp);
        });

        shadowRoot.addEventListener("change", (e) => {
            if (e.target?.id !== "tvtc-show-sort") return;
            const value = e.target.value;
            if (!SHOW_SORT_OPTIONS.some(([key]) => key === value)) return;
            prefs.showSort = value;
            savePrefs();
            render();
            if (value.startsWith("first-")) void loadFullShowWatchHistory();
        });

        let shadowDownTarget = null;
        shadowRoot.addEventListener("mousedown", (e) => {
            shadowDownTarget = e.target;
        });

        shadowRoot.addEventListener("click", async (e) => {
            const target = e.target;
            if (!(target instanceof Element)) return;

            if (target.closest("[data-friend-back]")) {
                state.friendView = null;
                render();
                return;
            }
            const friendTab = target.closest("[data-friend-tab]");
            if (friendTab && state.friendView) {
                state.friendView.tab = friendTab.getAttribute("data-friend-tab");
                render();
                return;
            }
            if (target.closest("[data-load-friend-trakt]") && state.friendView) {
                const val = shadowRoot.getElementById("tvtc-friend-trakt-input")?.value || "";
                startPublicTraktLoad(state.friendView.pub, val);
                return;
            }
            if (target.closest("[data-friend-refresh]") && state.friendView) {
                state.friendView.refreshing = true;
                render();
                window.StremioSyncCalendarBridge?.request(state.friendView.pub);
                return;
            }

            const upViewBtn = target.closest("[data-upcoming-view]");
            if (upViewBtn) {
                const mode = upViewBtn.getAttribute("data-upcoming-view") === "show" ? "show" : "date";
                prefs.upcomingView = mode;
                savePrefs();
                render();
                return;
            }

            const toggleShowGroup = target.closest("[data-toggle-upcoming-show]");
            if (toggleShowGroup) {
                e.stopPropagation();
                const imdb = toggleShowGroup.getAttribute("data-toggle-upcoming-show");
                if (imdb) {
                    if (state.expandedUpcomingShows.has(imdb)) state.expandedUpcomingShows.delete(imdb);
                    else state.expandedUpcomingShows.add(imdb);
                    const grp = toggleShowGroup.closest(".show-group");
                    if (grp) {
                        const expanded = state.expandedUpcomingShows.has(imdb);
                        grp.classList.toggle("is-expanded", expanded);
                        toggleShowGroup.setAttribute("aria-expanded", expanded ? "true" : "false");
                    } else {
                        render();
                    }
                }
                return;
            }

            if (target.closest("[data-toggle-stats-layout]")) {
                state.editingStatsLayout = !state.editingStatsLayout;
                render();
                return;
            }

            if (target.closest("[data-reset-stats-order]")) {
                prefs.statsOrder = DEFAULT_STATS_ORDER.slice();
                savePrefs();
                notifySnapshotUpdated();
                showToast("Stats layout reset", "info");
                render();
                return;
            }

            const moveStatBtn = target.closest("[data-move-stat-sec]");
            if (moveStatBtn) {
                e.stopPropagation();
                const [secId, dir] = String(moveStatBtn.getAttribute("data-move-stat-sec") || "").split(":");
                const order = normalizeStatsOrder(prefs.statsOrder);
                if (dir === "top") {
                    const idx = order.indexOf(secId);
                    if (idx > 0) {
                        order.splice(idx, 1);
                        order.unshift(secId);
                        prefs.statsOrder = order;
                        savePrefs();
                        notifySnapshotUpdated();
                        render();
                    }
                    return;
                }
                const visibleIds = Array.from(shadowRoot.querySelectorAll(".stats-sec-wrap")).map((el) => el.getAttribute("data-stat-sec")).filter(Boolean);
                const vIdx = visibleIds.indexOf(secId);
                const swapId = dir === "up" ? visibleIds[vIdx - 1] : visibleIds[vIdx + 1];
                if (vIdx !== -1 && swapId) {
                    const a = order.indexOf(secId);
                    const b = order.indexOf(swapId);
                    if (a !== -1 && b !== -1) {
                        [order[a], order[b]] = [order[b], order[a]];
                        prefs.statsOrder = order;
                        savePrefs();
                        notifySnapshotUpdated();
                        render();
                    }
                }
                return;
            }

            if (target.closest("[data-flush-queue]")) {
                e.stopPropagation();
                void flushOfflineTraktQueue(true);
                return;
            }

            const exportPngBtn = target.closest("[data-export-tiers-png]");
            if (exportPngBtn) {
                e.stopPropagation();
                const scope = exportPngBtn.getAttribute("data-export-tiers-png");
                if (scope === "friend" && state.friendView?.data) {
                    void exportTierListsToPng(state.friendView.data.customLists || [], state.friendView.name || state.friendView.data.traktUsername || "Friend");
                } else {
                    void exportTierListsToPng(customLists, traktConfig.username || readStremioSyncStore()?.username || "");
                }
                return;
            }

            if (target.closest("[data-add-tier-preset]")) {
                e.stopPropagation();
                const presets = ["S", "A", "B", "C"];
                let added = 0;
                for (const t of presets) {
                    if (customLists.some((l) => l.kind === "tier" && l.tier === t)) continue;
                    customLists.push({
                        id: `tier_${t}_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
                        name: `${t}-Tier`,
                        kind: "tier",
                        tier: t,
                        color: TIER_COLORS[t],
                        items: [],
                    });
                    added++;
                }
                if (added > 0) {
                    saveCustomLists();
                    showToast(`Created ${added} tier ${added === 1 ? "list" : "lists"}`, "success");
                    render();
                } else {
                    showToast("S, A, B, and C tier lists already exist", "info");
                }
                return;
            }

            const openListModalBtn = target.closest("[data-open-list-modal]");
            if (openListModalBtn) {
                e.stopPropagation();
                const spec = String(openListModalBtn.getAttribute("data-open-list-modal") || "create");
                if (spec.startsWith("rename:")) {
                    const id = spec.slice(7);
                    const existing = customLists.find((l) => l.id === id);
                    if (existing) {
                        state.listModal = {
                            mode: "rename",
                            listId: existing.id,
                            kind: existing.kind,
                            tier: existing.tier || "S",
                            name: existing.name,
                            color: existing.color,
                        };
                    }
                } else {
                    state.listModal = {
                        mode: "create",
                        kind: "tier",
                        tier: "S",
                        name: "S-Tier",
                        color: TIER_COLORS.S,
                    };
                }
                render();
                return;
            }

            if (target.closest("[data-close-list-modal]")) {
                const isBackdropClick = target.classList.contains("modal-backdrop") && shadowDownTarget === target;
                const isCloseBtn = Boolean(target.closest("button[data-close-list-modal]"));
                if (isBackdropClick || isCloseBtn) {
                    state.listModal = null;
                    render();
                    return;
                }
            }

            const modalKindBtn = target.closest("[data-list-modal-kind]");
            if (modalKindBtn && state.listModal) {
                const kind = modalKindBtn.getAttribute("data-list-modal-kind") === "custom" ? "custom" : "tier";
                const prevDefault = `${state.listModal.tier}-Tier`;
                state.listModal.kind = kind;
                if (kind === "tier") {
                    state.listModal.color = TIER_COLORS[state.listModal.tier] || TIER_COLORS.S;
                    if (!state.listModal.name.trim()) state.listModal.name = prevDefault;
                } else if (state.listModal.name === prevDefault) {
                    state.listModal.name = "";
                }
                render();
                return;
            }

            const modalTierBtn = target.closest("[data-list-modal-tier]");
            if (modalTierBtn && state.listModal) {
                const oldTier = state.listModal.tier;
                const tier = modalTierBtn.getAttribute("data-list-modal-tier");
                if (TIER_COLORS[tier]) {
                    state.listModal.tier = tier;
                    state.listModal.color = TIER_COLORS[tier];
                    if (!state.listModal.name.trim() || state.listModal.name === `${oldTier}-Tier`) {
                        state.listModal.name = `${tier}-Tier`;
                    }
                    render();
                }
                return;
            }

            const modalColorBtn = target.closest("[data-list-modal-color]");
            if (modalColorBtn && state.listModal) {
                state.listModal.color = modalColorBtn.getAttribute("data-list-modal-color") || "#8b5cf6";
                render();
                return;
            }

            if (target.closest("[data-save-list-modal]") && state.listModal) {
                const m = state.listModal;
                const nameInput = shadowRoot.getElementById("tvtc-list-name");
                const rawName = nameInput ? nameInput.value : m.name;
                const finalName = String(rawName || (m.kind === "tier" ? `${m.tier}-Tier` : "Custom List")).trim().slice(0, 48);
                if (m.mode === "rename" && m.listId) {
                    const existing = customLists.find((l) => l.id === m.listId);
                    if (existing) {
                        existing.name = finalName;
                        existing.kind = m.kind;
                        existing.tier = m.kind === "tier" ? m.tier : "";
                        existing.color = m.color;
                    }
                } else {
                    customLists.push({
                        id: `lst_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
                        name: finalName,
                        kind: m.kind,
                        tier: m.kind === "tier" ? m.tier : "",
                        color: m.color,
                        items: [],
                    });
                }
                state.listModal = null;
                saveCustomLists();
                render();
                return;
            }

            const delListBtn = target.closest("[data-delete-list]");
            if (delListBtn) {
                e.stopPropagation();
                const id = delListBtn.getAttribute("data-delete-list");
                customLists = customLists.filter((l) => l.id !== id);
                saveCustomLists();
                render();
                return;
            }

            const moveListBtn = target.closest("[data-move-list]");
            if (moveListBtn) {
                e.stopPropagation();
                const [id, dir] = String(moveListBtn.getAttribute("data-move-list") || "").split(":");
                const idx = customLists.findIndex((l) => l.id === id);
                const toIdx = dir === "up" ? idx - 1 : idx + 1;
                if (idx !== -1 && toIdx >= 0 && toIdx < customLists.length) {
                    [customLists[idx], customLists[toIdx]] = [customLists[toIdx], customLists[idx]];
                    saveCustomLists();
                    render();
                }
                return;
            }

            const clistTabBtn = target.closest("[data-clist-tab]");
            if (clistTabBtn) {
                e.stopPropagation();
                const [listId, nextTab, isRo] = String(clistTabBtn.getAttribute("data-clist-tab") || "").split("|");
                if (listId && VALID_TIER_TABS.has(nextTab)) {
                    if (isRo === "1") {
                        state.friendListTabs[listId] = nextTab;
                        render();
                    } else {
                        const list = customLists.find((l) => l.id === listId);
                        if (list) {
                            list.defaultTab = nextTab;
                            saveCustomLists();
                            render();
                        }
                    }
                }
                return;
            }

            const openPickerBtn = target.closest("[data-open-picker]");
            if (openPickerBtn) {
                e.stopPropagation();
                const listId = openPickerBtn.getAttribute("data-open-picker");
                const defaultType = openPickerBtn.getAttribute("data-picker-default-type");
                state.pickerModal = {
                    listId,
                    source: "public",
                    catalogSort: "top",
                    genreFilter: "",
                    yearFilter: "",
                    hideRanked: false,
                    query: "",
                    typeFilter: defaultType === "movie" || defaultType === "series" ? defaultType : "all",
                    statusFilter: "all",
                    publicItems: [],
                    publicSkip: 0,
                    publicHasMore: true,
                    loadingPublic: false,
                    remoteResults: [],
                    searching: false,
                };
                render();
                void loadPickerPublicCatalog(true);
                return;
            }

            if (target.closest("[data-close-picker]")) {
                const isBackdropClick = target.classList.contains("modal-backdrop") && shadowDownTarget === target;
                const isCloseBtn = Boolean(target.closest("button[data-close-picker]"));
                if (isBackdropClick || isCloseBtn) {
                    state.pickerModal = null;
                    render();
                    return;
                }
            }

            const pickerSourceBtn = target.closest("[data-picker-source]");
            if (pickerSourceBtn && state.pickerModal) {
                const nextSrc = pickerSourceBtn.getAttribute("data-picker-source") === "tracked" ? "tracked" : "public";
                if (state.pickerModal.source !== nextSrc) {
                    state.pickerModal.source = nextSrc;
                    const pg = shadowRoot.querySelector(".picker-grid");
                    if (pg) pg.scrollTop = 0;
                    if (nextSrc === "public" && !state.pickerModal.query.trim()) {
                        void loadPickerPublicCatalog(true);
                    } else {
                        render();
                    }
                }
                return;
            }

            const pickerSortBtn = target.closest("[data-picker-sort]");
            if (pickerSortBtn && state.pickerModal) {
                const nextSort = pickerSortBtn.getAttribute("data-picker-sort") === "imdbRating" ? "imdbRating" : "top";
                if (state.pickerModal.catalogSort !== nextSort) {
                    state.pickerModal.catalogSort = nextSort;
                    state.pickerModal.yearFilter = "";
                    const pg = shadowRoot.querySelector(".picker-grid");
                    if (pg) pg.scrollTop = 0;
                    void loadPickerPublicCatalog(true);
                }
                return;
            }

            const pickerHideRankedBtn = target.closest("[data-picker-hide-ranked]");
            if (pickerHideRankedBtn && state.pickerModal) {
                state.pickerModal.hideRanked = !state.pickerModal.hideRanked;
                render();
                return;
            }

            const pickerLoadMoreBtn = target.closest("[data-picker-load-more]");
            if (pickerLoadMoreBtn && state.pickerModal) {
                e.stopPropagation();
                void loadPickerPublicCatalog(false);
                return;
            }

            const pickerTypeBtn = target.closest("[data-picker-type]");
            if (pickerTypeBtn && state.pickerModal) {
                const t = pickerTypeBtn.getAttribute("data-picker-type");
                state.pickerModal.typeFilter = t === "series" || t === "movie" ? t : "all";
                const pg = shadowRoot.querySelector(".picker-grid");
                if (pg) pg.scrollTop = 0;
                if (state.pickerModal.source === "public" && !state.pickerModal.query.trim()) {
                    void loadPickerPublicCatalog(true);
                } else {
                    render();
                }
                return;
            }

            const pickerStatusBtn = target.closest("[data-picker-status]");
            if (pickerStatusBtn && state.pickerModal) {
                const st = pickerStatusBtn.getAttribute("data-picker-status");
                state.pickerModal.statusFilter = ["done", "watching", "dropped"].includes(st) ? st : "all";
                render();
                return;
            }

            const togglePickerItem = target.closest("[data-toggle-picker-item]");
            if (togglePickerItem && state.pickerModal) {
                e.stopPropagation();
                try {
                    const item = JSON.parse(togglePickerItem.getAttribute("data-toggle-picker-item") || "null");
                    const list = customLists.find((l) => l.id === state.pickerModal.listId);
                    if (item && list && item.imdb) {
                        const existingIdx = list.items.findIndex((x) => x.imdb === item.imdb && x.type === item.type);
                        let isSelectedNow = false;
                        if (existingIdx !== -1) {
                            list.items.splice(existingIdx, 1);
                            isSelectedNow = false;
                        } else {
                            const inferredCat = getTierItemCategory({ imdb: item.imdb, type: item.type === "movie" ? "movie" : "series" });
                            list.items.push({
                                imdb: item.imdb,
                                type: item.type === "movie" ? "movie" : "series",
                                category: inferredCat === "anime" || inferredCat === "cartoon" ? inferredCat : "",
                                title: String(item.title || item.imdb).slice(0, 120),
                                year: String(item.year || "").slice(0, 12),
                                poster: item.poster || `https://images.metahub.space/poster/small/${item.imdb}/img`,
                            });
                            isSelectedNow = true;
                            void hydrateMissingTierCategories([list], false);
                        }
                        saveCustomLists();
                        // Update card & Done button in place so scroll never resets!
                        togglePickerItem.classList.toggle("selected", isSelectedNow);
                        const existingCheck = togglePickerItem.querySelector(".picker-check");
                        if (isSelectedNow && !existingCheck) {
                            const badge = document.createElement("span");
                            badge.className = "picker-check";
                            badge.innerHTML = ICONS.check;
                            togglePickerItem.appendChild(badge);
                        } else if (!isSelectedNow && existingCheck) {
                            existingCheck.remove();
                        }
                        const doneBtn = shadowRoot.querySelector("[data-picker-done-btn]");
                        if (doneBtn) doneBtn.textContent = `Done (${list.items.length})`;
                    }
                } catch {}
                return;
            }

            const rmListItemBtn = target.closest("[data-remove-list-item]");
            if (rmListItemBtn) {
                e.stopPropagation();
                const [listId, imdb, type] = String(rmListItemBtn.getAttribute("data-remove-list-item") || "").split("|");
                const list = customLists.find((l) => l.id === listId);
                if (list) {
                    list.items = list.items.filter((x) => !(x.imdb === imdb && x.type === type));
                    saveCustomLists();
                    render();
                }
                return;
            }

            if (target.closest("[data-close-lightbox]")) {
                e.stopPropagation();
                state.lightboxUrl = "";
                const lb = shadowRoot.querySelector(".lightbox");
                if (lb) lb.remove();
                return;
            }

            const zoomImg = target.closest("[data-zoom-img]");
            if (zoomImg) {
                e.stopPropagation();
                const url = zoomImg.getAttribute("data-zoom-img");
                if (url) {
                    state.lightboxUrl = url;
                    const old = shadowRoot.querySelector(".lightbox");
                    if (old) old.remove();
                    const lb = document.createElement("div");
                    lb.className = "lightbox";
                    lb.setAttribute("data-close-lightbox", "1");
                    lb.innerHTML = `<img src="${escapeHtml(url)}" referrerpolicy="no-referrer" alt="" />`;
                    shadowRoot.appendChild(lb);
                }
                return;
            }

            const zoomVideo = target.closest("[data-zoom-video]");
            if (zoomVideo) {
                e.stopPropagation();
                const url = zoomVideo.getAttribute("data-zoom-video");
                if (url) {
                    state.lightboxUrl = url;
                    const old = shadowRoot.querySelector(".lightbox");
                    if (old) old.remove();
                    const lb = document.createElement("div");
                    lb.className = "lightbox";
                    lb.setAttribute("data-close-lightbox", "1");
                    lb.innerHTML = `<video src="${escapeHtml(url)}" autoplay loop muted playsinline controls></video>`;
                    shadowRoot.appendChild(lb);
                }
                return;
            }

            const revealVeil = target.closest("[data-reveal-spoiler]");
            if (revealVeil) {
                e.stopPropagation();
                const bodyWrap = revealVeil.closest(".c-body-wrap");
                if (bodyWrap) bodyWrap.classList.remove("is-spoiler");
                revealVeil.remove();
                return;
            }

            const inlineSpoiler = target.closest("[data-reveal-inline]");
            if (inlineSpoiler) {
                e.stopPropagation();
                inlineSpoiler.classList.toggle("revealed");
                return;
            }

            const closeCurtainBtn = target.closest("[data-close-curtain]");
            if (closeCurtainBtn) {
                e.stopPropagation();
                const epKey = closeCurtainBtn.getAttribute("data-close-curtain");
                if (epKey && state.openCurtains.has(epKey)) {
                    state.openCurtains.delete(epKey);
                    updateCurtainDOM(epKey, false);
                }
                return;
            }

            const curtainBtn = target.closest("[data-toggle-curtain]");
            if (curtainBtn) {
                e.stopPropagation();
                const epKey = curtainBtn.getAttribute("data-toggle-curtain");
                const ep = state.episodes.find((x) => x.key === epKey);
                if (!ep) return;
                if (state.openCurtains.has(epKey)) {
                    state.openCurtains.delete(epKey);
                    updateCurtainDOM(epKey, false);
                } else {
                    // Single-focus mode: smoothly close any previously opened curtain
                    const prevKeys = Array.from(state.openCurtains.keys());
                    state.openCurtains.clear();
                    for (const pk of prevKeys) updateCurtainDOM(pk, false);

                    state.openCurtains.set(epKey, { scope: "episode", sort: "likes" });
                    updateCurtainDOM(epKey, true);
                    if (isTraktConnected()) {
                        loadEpisodeComments(ep, "episode", "likes").then(() => {
                            if (state.openCurtains.has(epKey)) {
                                setTimeout(() => centerFocusedEpisode(epKey), 120);
                            }
                        });
                    }
                }
                return;
            }

            const scopeBtn = target.closest("[data-curtain-scope]");
            if (scopeBtn) {
                e.stopPropagation();
                const epKey = scopeBtn.getAttribute("data-ep-key");
                const scope = scopeBtn.getAttribute("data-curtain-scope");
                const ep = state.episodes.find((x) => x.key === epKey);
                const cur = state.openCurtains.get(epKey);
                if (!ep || !cur || !scope) return;
                cur.scope = scope;
                updateCurtainDOM(epKey);
                if (isTraktConnected()) loadEpisodeComments(ep, cur.scope, cur.sort);
                return;
            }

            const sortBtn = target.closest("[data-curtain-sort]");
            if (sortBtn) {
                e.stopPropagation();
                const epKey = sortBtn.getAttribute("data-ep-key");
                const sort = sortBtn.getAttribute("data-curtain-sort");
                const ep = state.episodes.find((x) => x.key === epKey);
                const cur = state.openCurtains.get(epKey);
                if (!ep || !cur || !sort) return;
                cur.sort = sort;
                updateCurtainDOM(epKey);
                if (isTraktConnected()) loadEpisodeComments(ep, cur.scope, cur.sort);
                return;
            }

            if (target.closest("[data-close-modal]")) {
                const isBackdropClick = target.classList.contains("modal-backdrop") && shadowDownTarget === target;
                const isCloseBtn = Boolean(target.closest("button[data-close-modal]"));
                if (isBackdropClick || isCloseBtn) {
                    clearPkceFlow();
                    state.showTraktModal = false;
                    render();
                    return;
                }
            }

            const copyBtn = target.closest("[data-copy-text]");
            if (copyBtn) {
                e.stopPropagation();
                await copyText(copyBtn.getAttribute("data-copy-text") || "");
                showToast("Copied to clipboard", "success");
                return;
            }

            const extBtn = target.closest("[data-open-ext]");
            if (extBtn) {
                e.preventDefault();
                e.stopPropagation();
                openExternalUrl(extBtn.getAttribute("data-open-ext"));
                return;
            }

            if (target.closest("[data-start-trakt-auth]")) {
                e.stopPropagation();
                void startTraktDeviceAuth();
                return;
            }

            if (target.closest("[data-open-manual-trakt]")) {
                e.stopPropagation();
                const flow = state.traktAuthFlow;
                if (flow?.authorizeUrl) {
                    flow.step = "awaiting_code";
                    flow.error = "";
                    render();
                    openExternalUrl(flow.authorizeUrl);
                } else {
                    void startTraktPkceAuth(traktConfig.clientId || DEFAULT_TRAKT_CLIENT_ID, traktConfig.redirectUri || DEFAULT_REDIRECT_URI, true);
                }
                return;
            }

            if (target.closest("[data-trakt-cloud-backup]")) {
                e.stopPropagation();
                const ok = await saveTraktToStremioCloud(false);
                showToast(ok ? "Trakt backup saved to Stremio account" : "Could not save backup to Stremio", ok ? "success" : "error");
                return;
            }

            if (target.closest("[data-complete-pkce]")) {
                e.stopPropagation();
                const rawCallback = shadowRoot.getElementById("tvtc-pkce-callback")?.value || "";
                completeTraktPkceAuth(rawCallback);
                return;
            }

            if (target.closest("[data-cancel-auth]")) {
                e.stopPropagation();
                clearPkceFlow();
                render();
                return;
            }

            if (target.closest("[data-trakt-sync]")) {
                e.stopPropagation();
                state.showTraktModal = false;
                loadCalendarData(true);
                return;
            }

            if (target.closest("[data-trakt-disconnect]")) {
                e.stopPropagation();
                disconnectTrakt();
                return;
            }

            if (target.closest("[data-open-trakt]")) {
                e.stopPropagation();
                if (!isTraktConnected()) {
                    void connectTraktQuick();
                } else {
                    state.showTraktModal = true;
                    render();
                }
                return;
            }

            if (target.closest("[data-toggle-hero-insights]")) {
                e.stopPropagation();
                state.heroInsightsExpanded = !state.heroInsightsExpanded;
                render();
                return;
            }

            const originBtn = target.closest("[data-origin-mode]");
            if (originBtn) {
                e.stopPropagation();
                state.originChartMode = originBtn.getAttribute("data-origin-mode") === "languages" ? "languages" : "countries";
                render();
                return;
            }

            const topMediaBtn = target.closest("[data-top-media-tab]");
            if (topMediaBtn) {
                e.stopPropagation();
                state.topMediaTab = topMediaBtn.getAttribute("data-top-media-tab") === "movies" ? "movies" : "series";
                render();
                return;
            }

            if (target.closest("[data-resync-history]")) {
                e.stopPropagation();
                const userSlug = String(traktConfig.slug || traktConfig.username || "").trim().toLowerCase();
                if (userSlug && isTraktConnected()) {
                    showToast("Refreshing full Trakt history cache…", "info");
                    void syncTraktHistoryIncremental(userSlug, { forceFull: true, allowBackfill: true }).then((rec) => {
                        if (state.lastStatsRawInputs && rec?.items) {
                            state.stats = buildTraktStats({ ...state.lastStatsRawInputs, recentHistory: rec.items });
                        }
                        render();
                    });
                }
                return;
            }

            if (target.closest("[data-refresh]")) {
                loadCalendarData(true);
                return;
            }

            const tabBtn = target.closest("[data-tab]");
            if (tabBtn) {
                prefs.tab = tabBtn.getAttribute("data-tab");
                state.heroInsightsExpanded = false;
                savePrefs();
                render();
                if (prefs.tab === "shows" && prefs.showSort.startsWith("first-")) void loadFullShowWatchHistory();
                return;
            }

            const watchBtn = target.closest("[data-toggle-watched]");
            if (watchBtn) {
                e.stopPropagation();
                const epKey = watchBtn.getAttribute("data-toggle-watched");
                const ep = state.episodes.find((x) => x.key === epKey);
                if (!ep) return;
                const nextWatched = !ep.watched;
                ep.watched = nextWatched;
                if (nextWatched) {
                    localWatched.add(epKey);
                    state.traktWatchedSet.add(epKey);
                } else {
                    localWatched.delete(epKey);
                    state.traktWatchedSet.delete(epKey);
                }
                saveLocalWatched();
                render();

                if (isTraktConnected()) {
                    try {
                        await toggleEpisodeWatchedOnTrakt(ep, nextWatched);
                        showToast(nextWatched ? "Marked watched on Trakt" : "Removed from Trakt history", "success");
                    } catch (err) {
                        ep.watched = !nextWatched;
                        render();
                        showToast(`Trakt sync error: ${err.message}`, "error");
                    }
                }
                return;
            }

            const showsTypeBtn = target.closest("[data-shows-type]");
            if (showsTypeBtn) {
                e.stopPropagation();
                const tf = showsTypeBtn.getAttribute("data-shows-type");
                if (tf === "series" || tf === "movie") {
                    if (state.friendView) {
                        state.friendView.showsTypeFilter = tf;
                    } else {
                        state.showsTypeFilter = tf;
                    }
                    render();
                }
                return;
            }

            const mvWatchBtn = target.closest("[data-toggle-movie-watched]");
            if (mvWatchBtn) {
                e.stopPropagation();
                const imdb = mvWatchBtn.getAttribute("data-toggle-movie-watched");
                if (!imdb) return;
                if (!isTraktConnected()) {
                    showToast("Connect Trakt first", "error");
                    return;
                }
                const wasWatched = state.watchedMoviesSet.has(imdb);
                try {
                    await traktToggleMovieWatched(imdb, !wasWatched);
                    showToast(!wasWatched ? "Marked movie watched on Trakt" : "Removed movie from Trakt history", "success");
                } catch (err) {
                    showToast(`Trakt error: ${err?.message || "Could not update movie"}`, "error");
                }
                return;
            }

            const completeBtn = target.closest("[data-complete-show]");
            if (completeBtn) {
                e.stopPropagation();
                const imdb = completeBtn.getAttribute("data-complete-show");
                if (!imdb) return;
                if (!isTraktConnected()) {
                    showToast("Connect Trakt first to mark completed", "error");
                    return;
                }
                showToast("Marking 100% completed on Trakt…", "info");
                try {
                    const count = await traktMarkShowCompleted(imdb);
                    showToast(`Marked ${count} aired episodes watched on Trakt (100%)`, "success");
                } catch (err) {
                    showToast(`Trakt error: ${err?.message || "Could not mark completed"}`, "error");
                }
                return;
            }

            const dropBtn = target.closest("[data-toggle-drop-show]");
            if (dropBtn) {
                e.stopPropagation();
                const imdb = dropBtn.getAttribute("data-toggle-drop-show");
                if (!imdb) return;
                const showObj = state.shows.find((x) => x.imdb === imdb);
                const currentlyDropped = Boolean(showObj?.dropped || droppedShows.has(imdb));
                try {
                    if (currentlyDropped) {
                        await traktResumeShow(imdb);
                        showToast("Moved back to Continue Watching on Trakt", "success");
                    } else {
                        await traktDropShow(imdb);
                        showToast("Moved show to Dropped on Trakt", "info");
                    }
                } catch (err) {
                    showToast(`Trakt error: ${err?.message || "Status update failed"}`, "error");
                }
                return;
            }

            const hideBtn = target.closest("[data-hide-show], [data-toggle-hide-show]");
            if (hideBtn) {
                e.stopPropagation();
                const imdb = hideBtn.getAttribute("data-hide-show") || hideBtn.getAttribute("data-toggle-hide-show");
                if (!imdb) return;
                if (hiddenShows.has(imdb)) hiddenShows.delete(imdb);
                else hiddenShows.add(imdb);
                saveHiddenShows();
                render();
                return;
            }

            if (target.closest("[data-unhide-all]")) {
                e.stopPropagation();
                hiddenShows.clear();
                saveHiddenShows();
                render();
                return;
            }

            const showLink = target.closest("[data-show-link]");
            if (showLink) {
                e.preventDefault();
                e.stopPropagation();
                const dest = showLink.getAttribute("data-show-link");
                if (dest && (!state.friendView || /^#\/detail\/(series|movie)\/tt\d+/i.test(dest))) location.hash = dest;
                return;
            }

            if (target.closest("[data-restore-hidden-recent]")) {
                e.stopPropagation();
                shadowRoot.getElementById("tvtc-feed-ctx-menu")?.remove();
                hiddenRecentItems.clear();
                saveHiddenRecentItems();
                showToast("Restored all hidden Recently Logged items", "success");
                render();
                return;
            }

            const hideRecentBtn = target.closest("[data-hide-recent-key]");
            if (hideRecentBtn) {
                e.stopPropagation();
                const key = hideRecentBtn.getAttribute("data-hide-recent-key");
                const title = hideRecentBtn.getAttribute("data-hide-recent-title") || "Item";
                shadowRoot.getElementById("tvtc-feed-ctx-menu")?.remove();
                if (key) {
                    hiddenRecentItems.add(key);
                    saveHiddenRecentItems();
                    showToast(`Hidden "${title}" from Recently Logged (still counts as watched)`, "info");
                    render();
                }
                return;
            }

            const openEl = target.closest("[data-open-link]");
            if (openEl) {
                shadowRoot.getElementById("tvtc-feed-ctx-menu")?.remove();
                if (Date.now() < clistDragSuppressClickUntil) {
                    e.preventDefault();
                    e.stopPropagation();
                    return;
                }
                e.stopPropagation();
                const dest = openEl.getAttribute("data-open-link");
                if (dest && (!state.friendView || /^#\/detail\/(series|movie)\/tt\d+/i.test(dest))) {
                    captureCalendarScrollSnapshot();
                    location.hash = dest;
                }
            }
        });

        shadowRoot.addEventListener(
            "scroll",
            () => {
                if (isCalendarRoute()) captureCalendarScrollSnapshot();
            },
            { capture: true, passive: true }
        );

        const closeFeedCtxMenu = () => {
            shadowRoot?.getElementById("tvtc-feed-ctx-menu")?.remove();
        };

        shadowRoot.addEventListener("contextmenu", (e) => {
            if (state.friendView) return;
            const target = e.target;
            if (!(target instanceof Element)) return;
            const row = target.closest(".feed-row[data-feed-key]");
            if (!row) {
                closeFeedCtxMenu();
                return;
            }
            e.preventDefault();
            e.stopPropagation();
            closeFeedCtxMenu();

            const feedKey = row.getAttribute("data-feed-key") || "";
            const entryKey = row.getAttribute("data-feed-entry") || "";
            const title = row.getAttribute("data-feed-title") || "Title";
            const mediaType = row.getAttribute("data-feed-type") || "series";
            const link = row.getAttribute("data-open-link") || "";
            if (!feedKey && !entryKey) return;

            const menu = document.createElement("div");
            menu.id = "tvtc-feed-ctx-menu";
            menu.className = "feed-ctx-menu";
            menu.setAttribute("role", "menu");
            menu.innerHTML = `
                <div class="feed-ctx-head">
                    <div class="feed-ctx-title">${escapeHtml(title)}</div>
                    <div class="feed-ctx-sub">Hide from Recently Logged only · keeps plays</div>
                </div>
                ${
                    feedKey
                        ? `<button type="button" class="feed-ctx-item" data-hide-recent-key="${escapeHtml(feedKey)}" data-hide-recent-title="${escapeHtml(title)}">${ICONS.eyeOff}<span>${mediaType === "series" ? "Hide Show from Logged" : "Hide Movie from Logged"}</span></button>`
                        : ""
                }
                ${
                    mediaType === "series" && entryKey
                        ? `<button type="button" class="feed-ctx-item" data-hide-recent-key="${escapeHtml(entryKey)}" data-hide-recent-title="${escapeHtml(title)}">${ICONS.eyeOff}<span>Hide This Episode Only</span></button>`
                        : ""
                }
                ${
                    link
                        ? `<button type="button" class="feed-ctx-item" data-open-link="${escapeHtml(link)}">${ICONS.play}<span>Open Details</span></button>`
                        : ""
                }
            `;
            shadowRoot.appendChild(menu);
            const rect = menu.getBoundingClientRect();
            const pad = 10;
            const left = Math.max(pad, Math.min(e.clientX, window.innerWidth - rect.width - pad));
            const top = Math.max(pad, Math.min(e.clientY, window.innerHeight - rect.height - pad));
            menu.style.left = `${Math.round(left)}px`;
            menu.style.top = `${Math.round(top)}px`;
        });

        shadowRoot.addEventListener("mousedown", (e) => {
            const menu = shadowRoot.getElementById("tvtc-feed-ctx-menu");
            if (!menu) return;
            if (e.target instanceof Node && menu.contains(e.target)) return;
            closeFeedCtxMenu();
        });
        onGlobal(document, "mousedown", (e) => {
            if (!alive) return;
            const menu = shadowRoot?.getElementById("tvtc-feed-ctx-menu");
            if (!menu) return;
            const path = typeof e.composedPath === "function" ? e.composedPath() : [];
            if (path.includes(menu)) return;
            closeFeedCtxMenu();
        });
        onGlobal(window, "keydown", (e) => {
            if (!alive || e.key !== "Escape") return;
            const menu = shadowRoot?.getElementById("tvtc-feed-ctx-menu");
            if (menu) {
                e.preventDefault();
                e.stopImmediatePropagation();
                menu.remove();
            }
        }, true);
        onGlobal(window, "hashchange", closeFeedCtxMenu);
    }

    // -------------------- Detail Page Official Trakt Comments Button & Cinematic Modal --------------------
    let detailModalHost = null;
    let detailModalShadow = null;
    const detailCommentsCache = new Map(); // cacheKey -> { ts, comments, info, loading, error }
    const detailRepliesCache = new Map(); // commentId -> { loading, error, replies }
    let traktLikesSynced = false;

    function detailCacheKey(route, scope = "show", sort = "likes") {
        if (!route) return "";
        return scope === "episode" && route.type === "series" && route.episode > 0
            ? `detail:ep:${route.rawId}:${route.season}:${route.episode}:${sort}`
            : `detail:${route.type}:${route.rawId}:${sort}`;
    }

    async function syncTraktLikedCommentsOnce() {
        if (traktLikesSynced || !isTraktConnected()) return;
        traktLikesSynced = true;
        try {
            const rows = await traktFetch("/users/likes/comments?limit=250");
            if (Array.isArray(rows) && rows.length) {
                let changed = false;
                for (const row of rows) {
                    const cid = Number(row?.comment?.id || row?.id);
                    if (cid && !likedComments.has(cid)) {
                        likedComments.add(cid);
                        changed = true;
                    }
                }
                if (changed) {
                    saveLikedComments();
                    if (detailState.open) renderDetailModal();
                }
            }
        } catch {
            traktLikesSynced = false;
        }
    }
    const detailState = {
        open: false,
        route: null, // { type, rawId, traktId, season, episode, title, backdrop, poster }
        scope: "show", // "show" | "episode"
        sort: "likes", // "likes" | "newest"
        replyOpenId: null, // commentId currently replying to
        replyDraft: "",
        replySpoiler: false,
        replySending: false,
        replyError: "",
        expandedReplies: new Set(), // commentIds whose replies are expanded
        composerOpen: false,
        composerText: "",
        composerImage: "",
        composerSpoiler: false,
        composerSending: false,
        composerError: "",
        actionError: "",
    };

    const DETAIL_MODAL_CSS = `
        :host {
            display: block;
            width: 100%;
            height: 100%;
            color: #f3f4f6;
            scrollbar-width: auto;
            scrollbar-color: auto;
            font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Inter, Roboto, sans-serif;
            -webkit-font-smoothing: antialiased;
        }
        *, *::before, *::after { box-sizing: border-box; }
        :host {
            --accent: #8b5cf6;
            --accent-light: #a78bfa;
            --text: #f3f4f6;
            --text-2: rgba(243, 244, 246, 0.72);
            --text-3: rgba(243, 244, 246, 0.46);
        }

        .dm-backdrop {
            position: fixed;
            inset: 0;
            display: flex;
            align-items: center;
            justify-content: center;
            padding: 28px;
            background: rgba(5, 5, 13, 0.72);
            backdrop-filter: blur(12px);
            opacity: 0;
            transition: opacity 0.24s ease;
        }
        .dm-backdrop.visible { opacity: 1; }

        .dm-sheet {
            position: relative;
            width: min(1160px, 92vw);
            max-height: 84vh;
            display: flex;
            flex-direction: column;
            border-radius: 18px;
            background: #0a0915;
            border: 1px solid rgba(139, 92, 246, 0.36);
            box-shadow: 0 34px 96px rgba(0, 0, 0, 0.78), 0 0 54px rgba(139, 92, 246, 0.14);
            overflow: hidden;
            transform: translateY(14px) scale(0.975);
            transition: transform 0.32s cubic-bezier(0.22, 1, 0.36, 1);
        }
        .dm-backdrop.visible .dm-sheet {
            transform: translateY(0) scale(1);
        }

        /* Seamless faded hero backdrop melting into comments */
        .dm-hero-bg {
            position: absolute;
            top: 0;
            left: 0;
            right: 0;
            height: 310px;
            background-size: cover;
            background-position: center 22%;
            opacity: 0.68;
            pointer-events: none;
            -webkit-mask-image: linear-gradient(180deg, rgba(0, 0, 0, 0.92) 0%, rgba(0, 0, 0, 0.68) 42%, rgba(0, 0, 0, 0.18) 74%, transparent 100%);
            mask-image: linear-gradient(180deg, rgba(0, 0, 0, 0.92) 0%, rgba(0, 0, 0, 0.68) 42%, rgba(0, 0, 0, 0.18) 74%, transparent 100%);
        }
        .dm-hero-bg::after {
            content: "";
            position: absolute;
            inset: 0;
            background:
                linear-gradient(90deg, rgba(10, 9, 21, 0.92) 0%, rgba(10, 9, 21, 0.58) 50%, rgba(10, 9, 21, 0.84) 100%),
                linear-gradient(180deg, rgba(10, 9, 21, 0.14) 0%, rgba(10, 9, 21, 0.68) 72%, rgba(10, 9, 21, 1) 100%);
        }

        .dm-header {
            position: relative;
            z-index: 2;
            display: flex;
            align-items: flex-start;
            justify-content: space-between;
            gap: 16px;
            padding: 26px 28px 14px;
        }
        .dm-hero-left {
            display: flex;
            align-items: center;
            gap: 16px;
            min-width: 0;
        }
        .dm-poster {
            width: 56px;
            height: 84px;
            border-radius: 8px;
            object-fit: cover;
            background: rgba(255, 255, 255, 0.06);
            border: 1px solid rgba(255, 255, 255, 0.15);
            box-shadow: 0 12px 28px rgba(0, 0, 0, 0.65);
            flex-shrink: 0;
        }
        .dm-title-col { min-width: 0; }
        .dm-kicker {
            font-size: 11px;
            font-weight: 700;
            letter-spacing: 0.08em;
            text-transform: uppercase;
            color: var(--accent-light);
            margin-bottom: 4px;
        }
        .dm-title {
            font-size: 24px;
            font-weight: 750;
            letter-spacing: -0.025em;
            color: #fff;
            line-height: 1.18;
            white-space: nowrap;
            overflow: hidden;
            text-overflow: ellipsis;
        }
        .dm-meta {
            display: flex;
            align-items: center;
            gap: 10px;
            margin-top: 6px;
            font-size: 12px;
            color: var(--text-2);
        }
        .dm-rating-pill {
            display: inline-flex;
            align-items: center;
            gap: 4px;
            padding: 2px 9px;
            border-radius: 99px;
            background: rgba(139, 92, 246, 0.18);
            border: 1px solid rgba(139, 92, 246, 0.38);
            color: #e9d5ff;
            font-size: 11.5px;
            font-weight: 700;
            font-variant-numeric: tabular-nums;
        }
        .dm-close {
            width: 32px;
            height: 32px;
            border-radius: 50%;
            border: 1px solid rgba(255, 255, 255, 0.12);
            background: rgba(14, 13, 28, 0.65);
            color: var(--text-2);
            display: inline-flex;
            align-items: center;
            justify-content: center;
            cursor: pointer;
            flex-shrink: 0;
            transition: all 0.16s ease;
        }
        .dm-close:hover {
            background: rgba(255, 255, 255, 0.16);
            border-color: rgba(255, 255, 255, 0.28);
            color: #fff;
        }

        .dm-bar {
            position: relative;
            z-index: 2;
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: 12px;
            padding: 4px 28px 14px;
            flex-wrap: wrap;
        }
        .dm-bar-left {
            display: flex;
            align-items: center;
            gap: 8px;
            font-size: 13px;
            font-weight: 600;
            color: rgba(255, 255, 255, 0.9);
        }
        .dm-count {
            font-size: 12px;
            font-weight: 600;
            color: var(--text-3);
            font-variant-numeric: tabular-nums;
        }
        .dm-controls {
            display: flex;
            align-items: center;
            gap: 8px;
        }
        .seg-group {
            display: inline-flex;
            padding: 2px;
            border-radius: 9px;
            background: rgba(255, 255, 255, 0.045);
            border: 1px solid rgba(255, 255, 255, 0.07);
            gap: 2px;
        }
        .seg-btn {
            height: 26px;
            padding: 0 11px;
            border-radius: 7px;
            border: none;
            background: transparent;
            color: var(--text-3);
            font-family: inherit;
            font-size: 11.5px;
            font-weight: 600;
            cursor: pointer;
            transition: background 0.15s, color 0.15s;
        }
        .seg-btn:hover { color: var(--text-2); }
        .seg-btn.active {
            background: rgba(139, 92, 246, 0.3);
            color: #f5f3ff;
        }

        .dm-body {
            position: relative;
            z-index: 2;
            flex: 1;
            min-height: 0;
            overflow-y: auto;
            padding: 2px 28px 24px;
            scrollbar-width: auto;
            scrollbar-color: auto;
        }
        .dm-body::-webkit-scrollbar { width: 5px; }
        .dm-body::-webkit-scrollbar-button { display: none; width: 0; height: 0; }
        .dm-body::-webkit-scrollbar-track { background: transparent; }
        .dm-body::-webkit-scrollbar-thumb { background: rgba(139, 92, 246, 0.32); border-radius: 999px; }

        .comments-grid {
            display: grid;
            grid-template-columns: repeat(auto-fill, minmax(260px, 1fr));
            gap: 13px;
        }
        @media (max-width: 680px) { .comments-grid { grid-template-columns: 1fr; } }

        .c-card {
            position: relative;
            aspect-ratio: 1 / 1;
            display: flex;
            flex-direction: column;
            gap: 10px;
            padding: 15px 15px 12px;
            border-radius: 13px;
            border: 1px solid rgba(255, 255, 255, 0.07);
            background: rgba(16, 15, 30, 0.74);
            backdrop-filter: blur(10px);
            box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.045);
            transition: border-color 0.18s ease, background 0.18s ease, transform 0.18s ease;
            overflow: hidden;
        }
        .c-card:hover {
            border-color: rgba(139, 92, 246, 0.46);
            background: rgba(22, 19, 42, 0.84);
            transform: translateY(-1px);
        }
        .c-head {
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: 8px;
            flex-shrink: 0;
        }
        .c-user {
            display: flex;
            align-items: center;
            gap: 9px;
            min-width: 0;
        }
        .c-avatar {
            width: 30px;
            height: 30px;
            border-radius: 50%;
            object-fit: cover;
            background: rgba(139, 92, 246, 0.24);
            color: #ede9fe;
            font-size: 12px;
            font-weight: 700;
            display: flex;
            align-items: center;
            justify-content: center;
            flex-shrink: 0;
            border: 1px solid rgba(255, 255, 255, 0.12);
        }
        .c-user-meta { min-width: 0; }
        .c-name {
            font-size: 12.5px;
            font-weight: 650;
            color: rgba(255, 255, 255, 0.95);
            display: flex;
            align-items: center;
            gap: 5px;
            white-space: nowrap;
            overflow: hidden;
            text-overflow: ellipsis;
        }
        .c-vip {
            padding: 1px 4px;
            border-radius: 4px;
            background: rgba(251, 113, 133, 0.16);
            color: #fda4af;
            font-size: 8.5px;
            font-weight: 800;
            letter-spacing: 0.05em;
        }
        .c-when {
            font-size: 10.5px;
            color: var(--text-3);
            margin-top: 1px;
        }
        .c-score {
            padding: 2px 8px;
            border-radius: 99px;
            background: rgba(139, 92, 246, 0.15);
            border: 1px solid rgba(139, 92, 246, 0.34);
            color: #e9d5ff;
            font-size: 11px;
            font-weight: 700;
            font-variant-numeric: tabular-nums;
            flex-shrink: 0;
        }
        .c-body-wrap {
            position: relative;
            flex: 1;
            min-height: 0;
            display: flex;
            flex-direction: column;
            overflow: hidden;
        }
        .c-body-scroll {
            flex: 1;
            min-height: 0;
            overflow-y: auto;
            padding-right: 3px;
            display: flex;
            flex-direction: column;
            gap: 9px;
            scrollbar-width: auto;
            scrollbar-color: auto;
        }
        .c-body-scroll::-webkit-scrollbar { width: 3.5px; }
        .c-body-scroll::-webkit-scrollbar-button { display: none; width: 0; height: 0; }
        .c-body-scroll::-webkit-scrollbar-track { background: transparent; }
        .c-body-scroll::-webkit-scrollbar-thumb { background: rgba(255, 255, 255, 0.12); border-radius: 999px; }
        .c-body {
            font-size: 12.8px;
            line-height: 1.56;
            color: rgba(243, 244, 246, 0.86);
            word-break: break-word;
            white-space: normal;
        }
        .c-body-wrap.is-spoiler .c-body-scroll {
            filter: blur(8px);
            user-select: none;
            pointer-events: none;
            opacity: 0.35;
            transition: filter 0.25s ease, opacity 0.25s ease;
        }
        .c-spoiler-veil {
            position: absolute;
            inset: 0;
            display: flex;
            align-items: center;
            justify-content: center;
            cursor: pointer;
            border-radius: 8px;
        }
        .c-spoiler-btn {
            padding: 6px 13px;
            border-radius: 99px;
            border: 1px solid rgba(139, 92, 246, 0.55);
            background: rgba(12, 11, 24, 0.92);
            color: #e9d5ff;
            font-family: inherit;
            font-size: 11px;
            font-weight: 700;
            cursor: pointer;
            box-shadow: 0 8px 20px rgba(0, 0, 0, 0.5);
        }
        .c-spoiler-btn:hover { background: var(--accent); color: #fff; }
        .c-inline-spoiler {
            background: rgba(139, 92, 246, 0.24);
            color: transparent;
            border-radius: 4px;
            padding: 0 5px;
            cursor: pointer;
            user-select: none;
            transition: background 0.2s, color 0.2s;
        }
        .c-inline-spoiler.revealed {
            background: rgba(139, 92, 246, 0.14);
            color: var(--text);
            user-select: text;
        }
        .c-media-strip {
            display: flex;
            flex-direction: column;
            align-items: center;
            gap: 8px;
            margin-top: auto;
        }
        .c-media-strip.media-only { margin: auto 0; }
        .c-media-img,
        .c-media-video {
            display: block;
            width: 100%;
            height: auto;
            max-height: 185px;
            border-radius: 9px;
            object-fit: contain;
            border: 1px solid rgba(255, 255, 255, 0.08);
            background: rgba(0, 0, 0, 0.34);
            cursor: zoom-in;
            transition: transform 0.18s ease, border-color 0.18s ease;
        }
        .c-media-strip.media-only .c-media-img,
        .c-media-strip.media-only .c-media-video { max-height: 215px; }
        .c-media-img:hover,
        .c-media-video:hover { transform: scale(1.015); border-color: var(--accent); }
        .c-media-loading {
            width: 100%;
            height: 145px;
            border-radius: 9px;
            background: linear-gradient(90deg, rgba(255,255,255,0.03) 25%, rgba(255,255,255,0.08) 50%, rgba(255,255,255,0.03) 75%);
            background-size: 200% 100%;
            animation: dmShimmer 1.2s infinite linear;
        }
        .c-quote {
            margin: 3px 0;
            padding: 3px 9px;
            border-left: 2px solid var(--accent);
            background: rgba(139, 92, 246, 0.08);
            border-radius: 0 6px 6px 0;
            color: var(--text-2);
            font-style: italic;
        }
        .c-ext-link { color: #c4b5fd; text-decoration: underline; text-underline-offset: 2px; }
        .c-foot {
            display: flex;
            align-items: center;
            gap: 6px;
            margin-top: auto;
            padding-top: 8px;
            font-size: 11px;
            color: var(--text-3);
            font-variant-numeric: tabular-nums;
            flex-shrink: 0;
            flex-wrap: wrap;
        }
        .c-card.is-expanded {
            aspect-ratio: auto !important;
            height: auto !important;
            max-height: none !important;
            overflow: visible !important;
            min-height: 290px;
        }
        .c-foot-item { display: inline-flex; align-items: center; gap: 5px; }
        .c-act-btn {
            display: inline-flex;
            align-items: center;
            gap: 5px;
            padding: 4px 8px;
            border-radius: 99px;
            border: 1px solid rgba(255, 255, 255, 0.09);
            background: rgba(255, 255, 255, 0.04);
            color: var(--text-2, #b9c1d3);
            font-size: 11px;
            font-weight: 600;
            font-family: inherit;
            white-space: nowrap;
            flex-shrink: 0;
            cursor: pointer;
            transition: background 0.14s, color 0.14s, border-color 0.14s;
        }
        .dm-composer {
            margin-bottom: 16px;
            padding: 14px;
            border-radius: 13px;
            background: rgba(14, 16, 28, 0.82);
            border: 1px solid rgba(139, 92, 246, 0.42);
            display: flex;
            flex-direction: column;
            gap: 10px;
        }
        .dm-composer-img-row {
            display: flex;
            align-items: center;
            gap: 8px;
        }
        .dm-composer-url {
            flex: 1;
            border-radius: 8px;
            border: 1px solid rgba(255, 255, 255, 0.12);
            background: rgba(255, 255, 255, 0.04);
            color: #f3f4f6;
            padding: 7px 10px;
            font-size: 12px;
            font-family: inherit;
            outline: none;
        }
        .dm-composer-url:focus { border-color: rgba(139, 92, 246, 0.7); }
        .dm-composer-preview {
            max-height: 120px;
            max-width: 240px;
            border-radius: 8px;
            border: 1px solid rgba(255, 255, 255, 0.12);
            object-fit: contain;
            background: rgba(0, 0, 0, 0.3);
        }
        .dm-action-err {
            margin-bottom: 12px;
            padding: 9px 12px;
            border-radius: 9px;
            background: rgba(244, 63, 94, 0.14);
            border: 1px solid rgba(244, 63, 94, 0.42);
            color: #fecdd3;
            font-size: 12px;
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: 8px;
        }
        .c-act-btn:hover {
            background: rgba(139, 92, 246, 0.16);
            border-color: rgba(139, 92, 246, 0.45);
            color: #fff;
        }
        .c-act-btn.liked {
            background: rgba(244, 63, 94, 0.16);
            border-color: rgba(244, 63, 94, 0.5);
            color: #fda4af;
        }
        .c-act-btn.liked svg { fill: #fb7185; stroke: #fb7185; }
        .c-act-btn.active {
            background: rgba(139, 92, 246, 0.22);
            border-color: rgba(139, 92, 246, 0.55);
            color: #ede9fe;
        }
        .c-reply-box {
            margin-top: 10px;
            padding: 10px;
            border-radius: 10px;
            background: rgba(8, 10, 18, 0.72);
            border: 1px solid rgba(139, 92, 246, 0.35);
            display: flex;
            flex-direction: column;
            gap: 8px;
        }
        .c-reply-input {
            width: 100%;
            min-height: 62px;
            resize: vertical;
            border-radius: 8px;
            border: 1px solid rgba(255, 255, 255, 0.12);
            background: rgba(255, 255, 255, 0.04);
            color: #f3f4f6;
            padding: 8px 10px;
            font-size: 12.5px;
            font-family: inherit;
            outline: none;
        }
        .c-reply-input:focus { border-color: rgba(139, 92, 246, 0.7); }
        .c-reply-bar {
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: 8px;
            flex-wrap: wrap;
        }
        .c-reply-spoiler {
            display: inline-flex;
            align-items: center;
            gap: 6px;
            font-size: 11.5px;
            color: #b9c1d3;
            cursor: pointer;
            user-select: none;
        }
        .c-reply-err { font-size: 11.5px; color: #fda4af; }
        .c-replies-list {
            margin-top: 10px;
            padding-top: 9px;
            border-top: 1px solid rgba(255, 255, 255, 0.08);
            display: flex;
            flex-direction: column;
            gap: 8px;
            max-height: 260px;
            overflow-y: auto;
        }
        .c-reply-item {
            padding: 9px 10px;
            border-radius: 9px;
            background: rgba(255, 255, 255, 0.035);
            border: 1px solid rgba(255, 255, 255, 0.07);
            font-size: 12px;
            line-height: 1.48;
            color: #d8dce6;
        }
        .c-reply-item-hd {
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: 8px;
            margin-bottom: 5px;
            font-size: 11px;
            color: #9ca3af;
        }
        .c-reply-user {
            display: inline-flex;
            align-items: center;
            gap: 6px;
            min-width: 0;
        }
        .c-reply-avatar {
            width: 20px;
            height: 20px;
            border-radius: 50%;
            object-fit: cover;
            background: rgba(139, 92, 246, 0.25);
            color: #e9d5ff;
            display: inline-flex;
            align-items: center;
            justify-content: center;
            font-size: 10px;
            font-weight: 700;
            flex: none;
        }
        .c-reply-item-hd strong { color: #f3f4f6; font-weight: 700; }
        .c-reply-ft {
            margin-top: 6px;
            display: flex;
            align-items: center;
            gap: 6px;
        }
        .dm-empty {
            text-align: center;
            padding: 56px 20px;
            color: var(--text-3);
            font-size: 13.5px;
        }
        .dm-btn {
            margin-top: 12px;
            height: 36px;
            padding: 0 18px;
            border-radius: 9px;
            border: 1px solid var(--accent);
            background: var(--accent);
            color: #fff;
            font-family: inherit;
            font-size: 12.5px;
            font-weight: 700;
            cursor: pointer;
        }
        .dm-skel {
            aspect-ratio: 1 / 1;
            border-radius: 13px;
            border: 1px solid rgba(255, 255, 255, 0.05);
            background: linear-gradient(90deg, rgba(255,255,255,0.03) 25%, rgba(255,255,255,0.07) 50%, rgba(255,255,255,0.03) 75%);
            background-size: 200% 100%;
            animation: dmShimmer 1.3s infinite linear;
        }
        @keyframes dmShimmer {
            0% { background-position: 200% 0; }
            100% { background-position: -200% 0; }
        }
        .dm-lightbox {
            position: fixed;
            inset: 0;
            z-index: 100005;
            background: rgba(4, 5, 12, 0.9);
            backdrop-filter: blur(12px);
            display: flex;
            align-items: center;
            justify-content: center;
            padding: 28px;
            cursor: zoom-out;
        }
        .dm-lightbox img,
        .dm-lightbox video {
            max-width: 92vw;
            max-height: 88vh;
            border-radius: 12px;
            box-shadow: 0 24px 80px rgba(0, 0, 0, 0.78);
            border: 1px solid rgba(255, 255, 255, 0.16);
        }
    `;

    function parseDetailRoute() {
        const hash = location.hash || "";
        const m = hash.match(/^#\/(?:detail|metadetails)\/(series|movie)\/([^/?#]+)(?:\/([^/?#]+))?/i);
        if (!m) return null;
        const type = m[1].toLowerCase();
        const rawId = decodeURIComponent(m[2] || "");
        const videoId = m[3] ? decodeURIComponent(m[3]) : "";
        let season = 0;
        let episode = 0;
        if (type === "series" && videoId) {
            const parts = videoId.split(":");
            if (parts.length >= 3) {
                const s = Number(parts[parts.length - 2]);
                const e = Number(parts[parts.length - 1]);
                if (Number.isFinite(s) && Number.isFinite(e) && e > 0) {
                    season = s;
                    episode = e;
                }
            }
        }
        const imdb = /^tt\d+$/i.test(rawId) ? rawId : "";
        const tmdbMatch = rawId.match(/^tmdb:(\d+)$/i);
        return {
            type,
            rawId,
            imdb,
            tmdbId: tmdbMatch ? tmdbMatch[1] : "",
            season,
            episode,
            key: `${type}:${rawId}`,
        };
    }

    function isElementVisible(el) {
        if (!el || !el.isConnected) return false;
        const rect = el.getBoundingClientRect();
        if (rect.width === 0 && rect.height === 0) return false;
        let cur = el;
        while (cur && cur !== document.body) {
            const cs = window.getComputedStyle(cur);
            if (cs.display === "none" || cs.visibility === "hidden" || cs.opacity === "0") return false;
            cur = cur.parentElement;
        }
        return true;
    }

    function findActiveDetailActionsBar() {
        const candidates = Array.from(document.querySelectorAll('div[class*="secondary-"]'));
        for (let i = candidates.length - 1; i >= 0; i--) {
            const sec = candidates[i];
            if (!isElementVisible(sec)) continue;
            const groups = Array.from(sec.querySelectorAll(':scope > div[role="group"]:not(.tvtc-detail-pill-group)'));
            if (groups.length > 0) {
                // Find the rating group (the one containing heart/thumbs-up, or the last group)
                let heartGroup = groups.find((g) => {
                    const html = g.innerHTML.toLowerCase();
                    return html.includes("heart") || html.includes("love") || html.includes("thumbs");
                });
                if (!heartGroup) heartGroup = groups[groups.length - 1];
                const shareBtn =
                    sec.querySelector(':scope > [class*="round-"]:not(.tvtc-detail-comments-btn):not(.tvtc-detail-status-btn)') ||
                    sec.querySelector(':scope > [aria-label*="share" i]:not(.tvtc-detail-comments-btn):not(.tvtc-detail-status-btn)');
                return { container: sec, anchorGroup: heartGroup, shareBtn };
            }
        }
        return null;
    }

    function scrapeDetailVisualMeta(route) {
        let title = "";
        let backdrop = route.imdb ? `https://images.metahub.space/background/medium/${route.imdb}/img` : "";
        let poster = route.imdb ? `https://images.metahub.space/poster/small/${route.imdb}/img` : "";

        // Try matching cached show metadata first
        if (route.imdb) {
            const known = state.shows.find((s) => s.imdb === route.imdb);
            if (known) {
                title = known.name || "";
                if (known.background) backdrop = known.background;
                if (known.poster) poster = known.poster;
            }
        }

        // Scrape visible detail page logo alt or title & background image if available
        if (!title) {
            const logoImg = Array.from(document.querySelectorAll('img[class*="logo-"]')).find(isElementVisible);
            if (logoImg?.alt) title = logoImg.alt.trim();
        }
        if (!title) {
            const h = Array.from(document.querySelectorAll('div[class*="hero-"] h1, div[class*="title-"]')).find(isElementVisible);
            if (h?.textContent) title = h.textContent.trim();
        }
        if (!backdrop) {
            const bgImg = Array.from(document.querySelectorAll('img[class*="background-"], div[class*="background-"] img')).find(
                isElementVisible
            );
            if (bgImg?.src) backdrop = bgImg.src;
        }

        return { title, backdrop, poster };
    }

    async function resolveDetailTraktId(route) {
        if (route.imdb) return route.imdb;
        if (route.tmdbId) {
            const tType = route.type === "movie" ? "movie" : "show";
            const res = await traktFetch(`/search/tmdb/${encodeURIComponent(route.tmdbId)}?type=${tType}`).catch(() => []);
            const hit = Array.isArray(res) && res[0] ? res[0][tType] : null;
            if (hit?.ids?.imdb) return hit.ids.imdb;
            if (hit?.ids?.slug) return hit.ids.slug;
            if (hit?.ids?.trakt) return String(hit.ids.trakt);
        }
        if (route.title) {
            const tType = route.type === "movie" ? "movie" : "show";
            const res = await traktFetch(`/search/${tType}?query=${encodeURIComponent(route.title)}&limit=1`).catch(() => []);
            const hit = Array.isArray(res) && res[0] ? res[0][tType] : null;
            if (hit?.ids?.imdb) return hit.ids.imdb;
            if (hit?.ids?.slug) return hit.ids.slug;
        }
        return "";
    }

    async function loadDetailComments(route, scope = "show", sort = "likes") {
        const cacheKey =
            scope === "episode" && route.type === "series" && route.episode > 0
                ? `detail:ep:${route.rawId}:${route.season}:${route.episode}:${sort}`
                : `detail:${route.type}:${route.rawId}:${sort}`;
        const cached = detailCommentsCache.get(cacheKey);
        if (cached && !cached.loading && Date.now() - cached.ts < 5 * 60 * 1000) {
            renderDetailModal();
            return cached;
        }

        const entry = { ts: Date.now(), comments: [], info: cached?.info || null, loading: true, error: "" };
        detailCommentsCache.set(cacheKey, entry);
        renderDetailModal();

        try {
            const traktId = route.traktId || (await resolveDetailTraktId(route));
            route.traktId = traktId;
            if (!traktId) {
                throw new Error("Could not match this title on Trakt.");
            }

            const basePath = route.type === "movie" ? `/movies/${encodeURIComponent(traktId)}` : `/shows/${encodeURIComponent(traktId)}`;
            const isEpisodeScope = scope === "episode" && route.type === "series" && route.episode > 0;
            const commentsPath = isEpisodeScope
                ? `${basePath}/seasons/${route.season}/episodes/${route.episode}/comments/${sort}?extended=full,images&limit=25`
                : `${basePath}/comments/${sort}?extended=full,images&limit=25`;

            const infoPath = isEpisodeScope
                ? `${basePath}/seasons/${route.season}/episodes/${route.episode}?extended=full`
                : `${basePath}?extended=full`;

            const infoPromise = !entry.info
                ? traktFetch(infoPath).catch(() => null)
                : Promise.resolve(entry.info);

            const [commentsRaw, info] = await Promise.all([
                traktFetch(commentsPath).catch((err) => {
                    if (/\b404\b/.test(String(err?.message || ""))) return [];
                    throw err;
                }),
                infoPromise,
            ]);

            entry.comments = Array.isArray(commentsRaw) ? commentsRaw : [];
            entry.info = info;
            if (!isEpisodeScope && info?.title) route.title = info.title;
            if (isEpisodeScope && info?.title && !route.epTitle) route.epTitle = info.title;
            if (!route.imdb && info?.ids?.imdb) {
                route.imdb = info.ids.imdb;
                if (!route.backdrop) route.backdrop = `https://images.metahub.space/background/medium/${info.ids.imdb}/img`;
                if (!route.poster) route.poster = `https://images.metahub.space/poster/small/${info.ids.imdb}/img`;
            }
            entry.loading = false;
            entry.ts = Date.now();
        } catch (err) {
            entry.loading = false;
            entry.error = err?.message || "Could not load Trakt comments";
        }

        detailCommentsCache.set(cacheKey, entry);
        renderDetailModal();
        return entry;
    }

    function ensureDetailModalHost() {
        if (detailModalHost && detailModalShadow) return;
        detailModalHost = document.createElement("div");
        detailModalHost.id = "tvtc-detail-modal-host";
        detailModalShadow = detailModalHost.attachShadow({ mode: "open" });
        document.body.appendChild(detailModalHost);

        detailModalShadow.addEventListener(
            "error",
            (e) => {
                const el = e.target;
                if (el instanceof HTMLImageElement && el.classList.contains("c-media-img")) {
                    el.style.display = "none";
                } else if (el instanceof HTMLImageElement && el.classList.contains("profile-spotlight-img")) {
                    const span = document.createElement("span");
                    span.className = "profile-spotlight-fallback";
                    span.textContent = el.getAttribute("data-av-fallback") || "U";
                    el.replaceWith(span);
                } else if (el instanceof HTMLImageElement && el.classList.contains("hi-flag-img")) {
                    const chip = document.createElement("span");
                    chip.className = "hi-code-chip";
                    chip.textContent = el.getAttribute("data-flag-fallback") || "";
                    el.replaceWith(chip);
                }
            },
            true
        );

        let dmDownTarget = null;
        detailModalShadow.addEventListener("mousedown", (e) => {
            dmDownTarget = e.target;
        });

        const stopDmKeyBubble = (e) => {
            const el = e.target;
            if (el instanceof Element && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.tagName === "SELECT")) {
                if (e.key === "Escape") {
                    detailState.replyOpenId = null;
                    detailState.replyError = "";
                    renderDetailModal();
                    e.stopPropagation();
                    return;
                }
                e.stopPropagation();
            }
        };
        detailModalShadow.addEventListener("keydown", stopDmKeyBubble);
        detailModalShadow.addEventListener("keyup", stopDmKeyBubble);
        detailModalShadow.addEventListener("keypress", stopDmKeyBubble);

        detailModalShadow.addEventListener("input", (e) => {
            if (!e.target) return;
            if (e.target.id === "tvtc-dm-reply-input") {
                detailState.replyDraft = e.target.value;
                const rwc = detailModalShadow.querySelector("[data-dm-rwc]");
                if (rwc) {
                    const n = e.target.value.trim().split(/\s+/).filter(Boolean).length;
                    rwc.textContent = `${n} / 5 words min`;
                    rwc.style.color = n >= 5 ? "#34d399" : "#9ca3af";
                }
            } else if (e.target.id === "tvtc-dm-new-input") {
                detailState.composerText = e.target.value;
                const wc = detailModalShadow.querySelector("[data-dm-wc]");
                if (wc) {
                    const n = e.target.value.trim().split(/\s+/).filter(Boolean).length;
                    wc.textContent = `${n} / 5 words min`;
                    wc.style.color = n >= 5 ? "#34d399" : "#9ca3af";
                }
            } else if (e.target.id === "tvtc-dm-new-img") {
                detailState.composerImage = e.target.value;
            }
        });

        detailModalShadow.addEventListener("change", (e) => {
            if (!e.target) return;
            if (e.target.id === "tvtc-dm-reply-spoiler") {
                detailState.replySpoiler = Boolean(e.target.checked);
            } else if (e.target.id === "tvtc-dm-new-spoiler") {
                detailState.composerSpoiler = Boolean(e.target.checked);
            } else if (e.target.id === "tvtc-dm-new-img") {
                detailState.composerImage = e.target.value;
                renderDetailModal();
            }
        });

        detailModalShadow.addEventListener("click", async (e) => {
            const target = e.target;
            if (!(target instanceof Element)) return;

            if (target.closest("[data-dm-dismiss-err]")) {
                e.stopPropagation();
                detailState.actionError = "";
                renderDetailModal();
                return;
            }

            if (target.closest("[data-dm-toggle-composer]")) {
                e.stopPropagation();
                detailState.composerOpen = !detailState.composerOpen;
                detailState.composerError = "";
                renderDetailModal();
                if (detailState.composerOpen) detailModalShadow.getElementById("tvtc-dm-new-input")?.focus();
                return;
            }

            if (target.closest("[data-dm-new-submit]")) {
                e.stopPropagation();
                if (!isTraktConnected() || !detailState.route) return;
                const rawText = String(detailState.composerText || "").trim();
                const imgUrl = String(detailState.composerImage || "").trim();
                const words = rawText.split(/\s+/).filter(Boolean);
                if (words.length < 5) {
                    detailState.composerError = "Trakt requires at least 5 words for a comment.";
                    renderDetailModal();
                    return;
                }
                if (imgUrl && !/^https?:\/\//i.test(imgUrl)) {
                    detailState.composerError = "Image / GIF URL must start with http:// or https://";
                    renderDetailModal();
                    return;
                }
                const fullComment = imgUrl ? `${rawText}\n\n![](${imgUrl})` : rawText;
                detailState.composerSending = true;
                detailState.composerError = "";
                detailState.actionError = "";
                renderDetailModal();
                try {
                    const r = detailState.route;
                    const resolvedId = r.traktId || r.imdb || (await resolveDetailTraktId(r));
                    if (resolvedId) r.traktId = resolvedId;
                    const isEp = detailState.scope === "episode" && r.type === "series" && r.episode > 0;
                    const key = detailCacheKey(r, detailState.scope, detailState.sort);
                    let entry = detailCommentsCache.get(key);
                    const payload = { comment: fullComment, spoiler: Boolean(detailState.composerSpoiler) };
                    if (isEp) {
                        let epTraktId = entry?.info?.ids?.trakt;
                        if (!epTraktId && resolvedId) {
                            const epMeta = await traktFetch(`/shows/${encodeURIComponent(resolvedId)}/seasons/${r.season}/episodes/${r.episode}?extended=full`).catch(() => null);
                            epTraktId = epMeta?.ids?.trakt;
                        }
                        if (!epTraktId) throw new Error("Could not resolve Trakt episode ID.");
                        payload.episode = { ids: { trakt: Number(epTraktId) } };
                    } else if (r.type === "movie") {
                        const mIds = entry?.info?.ids?.trakt
                            ? { trakt: Number(entry.info.ids.trakt) }
                            : buildTraktIdsPayload(r.imdb || resolvedId);
                        if (!mIds) throw new Error("Could not resolve Trakt movie ID.");
                        payload.movie = { ids: mIds };
                    } else {
                        const sIds = entry?.info?.ids?.trakt
                            ? { trakt: Number(entry.info.ids.trakt) }
                            : buildTraktIdsPayload(r.imdb || resolvedId);
                        if (!sIds) throw new Error("Could not resolve Trakt show ID.");
                        payload.show = { ids: sIds };
                    }
                    const created = await traktFetch("/comments", {
                        method: "POST",
                        body: JSON.stringify(payload),
                    });
                    if (!entry) {
                        entry = { ts: Date.now(), comments: [], info: null, loading: false, error: "" };
                        detailCommentsCache.set(key, entry);
                    }
                    if (created && typeof created === "object") {
                        if (!created.user) created.user = { username: traktConfig.username || "You" };
                        if (!created.created_at) created.created_at = new Date().toISOString();
                        entry.comments.unshift(created);
                    }
                    detailState.composerOpen = false;
                    detailState.composerText = "";
                    detailState.composerImage = "";
                    detailState.composerSpoiler = false;
                } catch (err) {
                    detailState.composerError = err?.message || "Could not post comment on Trakt.";
                } finally {
                    detailState.composerSending = false;
                    renderDetailModal();
                }
                return;
            }

            const likeBtn = target.closest("[data-dm-like]");
            if (likeBtn) {
                e.stopPropagation();
                if (!isTraktConnected()) return;
                const cid = Number(likeBtn.getAttribute("data-dm-like"));
                if (!cid) return;
                const key = detailCacheKey(detailState.route, detailState.scope, detailState.sort);
                const entry = detailCommentsCache.get(key);
                let commentObj = entry?.comments?.find((x) => Number(x.id) === cid) || null;
                if (!commentObj) {
                    for (const repCache of detailRepliesCache.values()) {
                        const hit = repCache?.replies?.find((x) => Number(x.id) === cid);
                        if (hit) {
                            commentObj = hit;
                            break;
                        }
                    }
                }
                const wasLiked = likedComments.has(cid);
                detailState.actionError = "";
                if (wasLiked) {
                    likedComments.delete(cid);
                    if (commentObj) commentObj.likes = Math.max(0, Number(commentObj.likes || 0) - 1);
                } else {
                    likedComments.add(cid);
                    if (commentObj) commentObj.likes = Number(commentObj.likes || 0) + 1;
                }
                saveLikedComments();
                renderDetailModal();
                try {
                    await traktFetch(
                        `/comments/${cid}/like`,
                        { method: wasLiked ? "DELETE" : "POST" }
                    );
                } catch (err) {
                    if (wasLiked) {
                        likedComments.add(cid);
                        if (commentObj) commentObj.likes = Number(commentObj.likes || 0) + 1;
                    } else {
                        likedComments.delete(cid);
                        if (commentObj) commentObj.likes = Math.max(0, Number(commentObj.likes || 0) - 1);
                    }
                    saveLikedComments();
                    detailState.actionError = `Like failed: ${err?.message || "Unknown error"}`;
                    renderDetailModal();
                }
                return;
            }

            const replyOpenBtn = target.closest("[data-dm-reply-open]");
            if (replyOpenBtn) {
                e.stopPropagation();
                const cid = Number(replyOpenBtn.getAttribute("data-dm-reply-open"));
                if (!cid) return;
                if (detailState.replyOpenId === cid) {
                    detailState.replyOpenId = null;
                    detailState.replyError = "";
                } else {
                    detailState.replyOpenId = cid;
                    detailState.replyDraft = "";
                    detailState.replySpoiler = false;
                    detailState.replyError = "";
                }
                renderDetailModal();
                detailModalShadow.getElementById("tvtc-dm-reply-input")?.focus();
                return;
            }

            if (target.closest("[data-dm-reply-cancel]")) {
                e.stopPropagation();
                detailState.replyOpenId = null;
                detailState.replyDraft = "";
                detailState.replyError = "";
                renderDetailModal();
                return;
            }

            const replySubmitBtn = target.closest("[data-dm-reply-submit]");
            if (replySubmitBtn) {
                e.stopPropagation();
                const cid = Number(replySubmitBtn.getAttribute("data-dm-reply-submit"));
                const text = String(detailState.replyDraft || "").trim();
                const words = text.split(/\s+/).filter(Boolean);
                if (words.length < 5) {
                    detailState.replyError = "Trakt requires at least 5 words for a reply.";
                    renderDetailModal();
                    return;
                }
                detailState.replySending = true;
                detailState.replyError = "";
                renderDetailModal();
                try {
                    const created = await traktFetch(`/comments/${cid}/replies`, {
                        method: "POST",
                        body: JSON.stringify({ comment: text, spoiler: Boolean(detailState.replySpoiler) }),
                    });
                    const key = detailCacheKey(detailState.route, detailState.scope, detailState.sort);
                    const entry = detailCommentsCache.get(key);
                    const commentObj = entry?.comments?.find((x) => Number(x.id) === cid);
                    if (commentObj) commentObj.replies = Number(commentObj.replies || 0) + 1;
                    const cachedRep = detailRepliesCache.get(cid) || { loading: false, error: "", replies: [] };
                    if (created && typeof created === "object") {
                        if (!created.user) created.user = { username: traktConfig.username || "You" };
                        if (!created.created_at) created.created_at = new Date().toISOString();
                        cachedRep.replies.push(created);
                    }
                    detailRepliesCache.set(cid, cachedRep);
                    detailState.expandedReplies.add(cid);
                    detailState.replyOpenId = null;
                    detailState.replyDraft = "";
                    detailState.replySpoiler = false;
                } catch (err) {
                    detailState.replyError = err?.message || "Could not post reply on Trakt.";
                } finally {
                    detailState.replySending = false;
                    renderDetailModal();
                }
                return;
            }

            const viewRepliesBtn = target.closest("[data-dm-view-replies]");
            if (viewRepliesBtn) {
                e.stopPropagation();
                const cid = Number(viewRepliesBtn.getAttribute("data-dm-view-replies"));
                if (!cid) return;
                if (detailState.expandedReplies.has(cid)) {
                    detailState.expandedReplies.delete(cid);
                    renderDetailModal();
                    return;
                }
                detailState.expandedReplies.add(cid);
                const cached = detailRepliesCache.get(cid);
                if (!cached || (!cached.loading && !cached.replies.length)) {
                    detailRepliesCache.set(cid, { loading: true, error: "", replies: [] });
                    renderDetailModal();
                    try {
                        const reps = await traktFetch(`/comments/${cid}/replies?extended=full,images&limit=50`);
                        detailRepliesCache.set(cid, { loading: false, error: "", replies: Array.isArray(reps) ? reps : [] });
                    } catch (err) {
                        detailRepliesCache.set(cid, { loading: false, error: err?.message || "Failed to load replies", replies: [] });
                    }
                }
                renderDetailModal();
                return;
            }

            if (target.closest("[data-dm-close-lb]")) {
                e.stopPropagation();
                const lb = detailModalShadow.querySelector(".dm-lightbox");
                if (lb) lb.remove();
                return;
            }

            const zoomImg = target.closest("[data-zoom-img]");
            if (zoomImg) {
                e.stopPropagation();
                const url = zoomImg.getAttribute("data-zoom-img");
                if (url) {
                    const old = detailModalShadow.querySelector(".dm-lightbox");
                    if (old) old.remove();
                    const lb = document.createElement("div");
                    lb.className = "dm-lightbox";
                    lb.setAttribute("data-dm-close-lb", "1");
                    lb.innerHTML = `<img src="${escapeHtml(url)}" referrerpolicy="no-referrer" alt="" />`;
                    detailModalShadow.appendChild(lb);
                }
                return;
            }

            const zoomVideo = target.closest("[data-zoom-video]");
            if (zoomVideo) {
                e.stopPropagation();
                const url = zoomVideo.getAttribute("data-zoom-video");
                if (url) {
                    const old = detailModalShadow.querySelector(".dm-lightbox");
                    if (old) old.remove();
                    const lb = document.createElement("div");
                    lb.className = "dm-lightbox";
                    lb.setAttribute("data-dm-close-lb", "1");
                    lb.innerHTML = `<video src="${escapeHtml(url)}" autoplay loop muted playsinline controls></video>`;
                    detailModalShadow.appendChild(lb);
                }
                return;
            }

            const revealVeil = target.closest("[data-reveal-spoiler]");
            if (revealVeil) {
                e.stopPropagation();
                const bodyWrap = revealVeil.closest(".c-body-wrap");
                if (bodyWrap) bodyWrap.classList.remove("is-spoiler");
                revealVeil.remove();
                return;
            }

            const inlineSpoiler = target.closest("[data-reveal-inline]");
            if (inlineSpoiler) {
                e.stopPropagation();
                inlineSpoiler.classList.toggle("revealed");
                return;
            }

            const extLink = target.closest("[data-open-ext]");
            if (extLink) {
                e.preventDefault();
                e.stopPropagation();
                openExternalUrl(extLink.getAttribute("data-open-ext"));
                return;
            }

            if (target.closest("[data-dm-go-trakt]")) {
                e.stopPropagation();
                void connectTraktQuick(() => {
                    if (detailState.open && detailState.route) {
                        loadDetailComments(detailState.route, detailState.scope, detailState.sort);
                    }
                });
                return;
            }

            const scopeBtn = target.closest("[data-dm-scope]");
            if (scopeBtn) {
                e.stopPropagation();
                const sc = scopeBtn.getAttribute("data-dm-scope");
                if (sc && detailState.route) {
                    detailState.scope = sc;
                    if (isTraktConnected()) loadDetailComments(detailState.route, detailState.scope, detailState.sort);
                    else renderDetailModal();
                }
                return;
            }

            const sortBtn = target.closest("[data-dm-sort]");
            if (sortBtn) {
                e.stopPropagation();
                const so = sortBtn.getAttribute("data-dm-sort");
                if (so && detailState.route) {
                    detailState.sort = so;
                    if (isTraktConnected()) loadDetailComments(detailState.route, detailState.scope, detailState.sort);
                    else renderDetailModal();
                }
                return;
            }

            const isDmBackdrop = target.classList.contains("dm-backdrop") && dmDownTarget === target;
            const isDmCloseBtn = Boolean(target.closest("button[data-dm-close]"));
            if (isDmBackdrop || isDmCloseBtn) {
                e.stopPropagation();
                closeDetailCommentsModal();
            }
        });
    }

    function openDetailCommentsModal(route, initialScope = null) {
        ensureDetailModalHost();
        const meta = scrapeDetailVisualMeta(route);
        detailState.route = { ...meta, ...route };
        const hasEpisode = route.type === "series" && route.episode > 0;
        if (initialScope === "show") detailState.scope = "show";
        else if (initialScope === "episode" && hasEpisode) detailState.scope = "episode";
        else detailState.scope = hasEpisode ? "episode" : "show";
        detailState.sort = "likes";
        detailState.replyOpenId = null;
        detailState.composerOpen = false;
        detailState.actionError = "";
        detailState.open = true;
        detailModalHost.classList.add("is-open");
        renderDetailModal();
        if (isTraktConnected()) {
            void syncTraktLikedCommentsOnce();
            loadDetailComments(detailState.route, detailState.scope, detailState.sort);
        }
    }

    function closeDetailCommentsModal() {
        detailState.open = false;
        if (detailModalHost) detailModalHost.classList.remove("is-open");
        if (detailModalShadow) detailModalShadow.innerHTML = "";
    }

    function renderDetailModal() {
        if (!detailModalShadow) return;
        if (!detailState.open || !detailState.route) {
            detailModalShadow.innerHTML = "";
            return;
        }

        const r = detailState.route;
        const connected = isTraktConnected();
        const scope = detailState.scope;
        const sort = detailState.sort;
        const isEpisodeScope = scope === "episode" && r.type === "series" && r.episode > 0;
        const cacheKey = isEpisodeScope
            ? `detail:ep:${r.rawId}:${r.season}:${r.episode}:${sort}`
            : `detail:${r.type}:${r.rawId}:${sort}`;
        const entry = detailCommentsCache.get(cacheKey);
        const info = entry?.info || null;
        const rating = info && Number(info.rating) > 0 ? Number(info.rating).toFixed(1) : "";
        const year = !isEpisodeScope && info?.year ? String(info.year) : "";
        const hasEpToggle = r.type === "series" && r.episode > 0;
        const epCode = hasEpToggle ? `S${pad2(r.season)} E${pad2(r.episode)}` : "";
        const displayTitle = isEpisodeScope
            ? info?.title || r.epTitle || `${r.title || "Episode"} · ${epCode}`
            : info?.title || r.title || (r.type === "movie" ? "Movie" : "Series");
        const heroBg = isEpisodeScope && r.epThumb ? r.epThumb : r.backdrop;
        const kickerText = isEpisodeScope
            ? `Trakt · ${epCode}`
            : `Trakt · ${r.type === "movie" ? "Movie" : "Series"}`;

        let bodyHtml = "";
        if (!connected) {
            bodyHtml = `
                <div class="dm-empty">
                    <div>Connect your Trakt account in Upcoming Calendar to view community comments and GIFs.</div>
                    <button type="button" class="dm-btn" data-dm-go-trakt="1">Connect Trakt</button>
                </div>
            `;
        } else if (!entry || entry.loading) {
            bodyHtml = `
                <div class="comments-grid">
                    <div class="dm-skel"></div>
                    <div class="dm-skel"></div>
                    <div class="dm-skel"></div>
                    <div class="dm-skel"></div>
                </div>
            `;
        } else if (entry.error) {
            bodyHtml = `<div class="dm-empty">${escapeHtml(entry.error)}</div>`;
        } else if (!entry.comments.length) {
            bodyHtml = `
                <div class="dm-empty">
                    <div>${isEpisodeScope ? "No comments on this episode on Trakt yet." : "No comments on Trakt yet."}</div>
                    ${isEpisodeScope ? `<button type="button" class="dm-btn" data-dm-scope="show">View Show Comments</button>` : ""}
                </div>
            `;
        } else {
            bodyHtml = `
                <div class="comments-grid">
                    ${entry.comments
                        .map((c) => {
                            const user = c.user || {};
                            const username = user.username || user.name || "Trakt User";
                            const avatar = user.images?.avatar?.full || "";
                            const initial = escapeHtml(String(username)[0]?.toUpperCase() || "?");
                            const parsed = parseTraktCommentBody(c.comment, c);
                            const isSpoiler = Boolean(c.spoiler);
                            const rawRating = c.user_stats?.rating ?? c.user_rating ?? 0;
                            const userRating = rawRating ? Number(rawRating) : 0;
                            const isExpandedCard =
                                detailState.replyOpenId === Number(c.id) ||
                                detailState.expandedReplies.has(Number(c.id));

                            return `
                                <div class="c-card ${isExpandedCard ? "is-expanded" : ""}">
                                    <div class="c-head">
                                        <div class="c-user">
                                            ${
                                                avatar
                                                    ? `<img class="c-avatar" src="${escapeHtml(avatar)}" referrerpolicy="no-referrer" loading="lazy" alt="" />`
                                                    : `<div class="c-avatar">${initial}</div>`
                                            }
                                            <div class="c-user-meta">
                                                <div class="c-name">
                                                    <span>${escapeHtml(username)}</span>
                                                    ${user.vip ? `<span class="c-vip">VIP</span>` : ""}
                                                </div>
                                                <div class="c-when">${escapeHtml(formatTimeAgo(c.created_at))}</div>
                                            </div>
                                        </div>
                                        ${userRating > 0 ? `<span class="c-score">★ ${userRating}/10</span>` : ""}
                                    </div>

                                    <div class="c-body-wrap ${isSpoiler ? "is-spoiler" : ""}">
                                        <div class="c-body-scroll">
                                            ${parsed.html ? `<div class="c-body">${parsed.html}</div>` : ""}
                                            ${
                                                parsed.media.length
                                                    ? `
                                                    <div class="c-media-strip ${!parsed.html ? "media-only" : ""}">
                                                        ${parsed.media
                                                            .map((m) => {
                                                                if (m.needsResolve) {
                                                                    return `<div class="c-media-loading" data-resolve-media="${escapeHtml(m.url)}" title="Loading GIF/image..."></div>`;
                                                                }
                                                                if (isVideoMediaUrl(m.url)) {
                                                                    return `<video class="c-media-video" src="${escapeHtml(m.url)}" data-zoom-video="${escapeHtml(m.url)}" autoplay loop muted playsinline></video>`;
                                                                }
                                                                return `<img class="c-media-img" src="${escapeHtml(m.url)}" data-zoom-img="${escapeHtml(m.url)}" referrerpolicy="no-referrer" loading="lazy" decoding="async" alt="" />`;
                                                            })
                                                            .join("")}
                                                    </div>
                                                    `
                                                    : ""
                                            }
                                        </div>
                                        ${
                                            isSpoiler
                                                ? `<div class="c-spoiler-veil" data-reveal-spoiler="1"><button class="c-spoiler-btn" type="button">Spoiler · Click to reveal</button></div>`
                                                : ""
                                        }
                                    </div>

                                    <div class="c-foot">
                                        <button type="button" class="c-act-btn ${likedComments.has(Number(c.id)) ? "liked" : ""}" data-dm-like="${Number(c.id) || 0}" title="${likedComments.has(Number(c.id)) ? "Unlike" : "Like comment"}">
                                            ${ICONS.heart}<span>${formatNum(c.likes || 0)}</span>
                                        </button>
                                        <button type="button" class="c-act-btn ${detailState.replyOpenId === Number(c.id) ? "active" : ""}" data-dm-reply-open="${Number(c.id) || 0}" title="Reply on Trakt">
                                            ${ICONS.comment}<span>Reply</span>
                                        </button>
                                        ${
                                            c.replies
                                                ? `<button type="button" class="c-act-btn ${detailState.expandedReplies.has(Number(c.id)) ? "active" : ""}" data-dm-view-replies="${Number(c.id) || 0}">
                                                    <span>${detailState.expandedReplies.has(Number(c.id)) ? "Hide" : "View"} ${formatNum(c.replies)} ${Number(c.replies) === 1 ? "reply" : "replies"}</span>
                                                </button>`
                                                : ""
                                        }
                                    </div>
                                    ${
                                        detailState.replyOpenId === Number(c.id)
                                            ? (() => {
                                                  const rwc = String(detailState.replyDraft || "").trim().split(/\s+/).filter(Boolean).length;
                                                  return `<div class="c-reply-box">
                                                      <textarea id="tvtc-dm-reply-input" class="c-reply-input" placeholder="Write a reply on Trakt (at least 5 words)...">${escapeHtml(detailState.replyDraft || "")}</textarea>
                                                      ${detailState.replyError ? `<div class="c-reply-err">${escapeHtml(detailState.replyError)}</div>` : ""}
                                                      <div class="c-reply-bar">
                                                          <div style="display:flex;align-items:center;gap:10px;">
                                                              <label class="c-reply-spoiler"><input id="tvtc-dm-reply-spoiler" type="checkbox" ${detailState.replySpoiler ? "checked" : ""} /> Spoiler</label>
                                                              <span data-dm-rwc="1" style="font-size:11px;color:${rwc >= 5 ? "#34d399" : "#9ca3af"};">${rwc} / 5 words min</span>
                                                          </div>
                                                          <div style="display:flex;gap:6px;">
                                                              <button type="button" class="c-act-btn" data-dm-reply-cancel="1">Cancel</button>
                                                              <button type="button" class="c-act-btn active" data-dm-reply-submit="${Number(c.id) || 0}" ${detailState.replySending ? "disabled" : ""}>${detailState.replySending ? "Posting…" : "Post Reply"}</button>
                                                          </div>
                                                      </div>
                                                  </div>`;
                                              })()
                                            : ""
                                    }
                                    ${
                                        detailState.expandedReplies.has(Number(c.id))
                                            ? (() => {
                                                  const repState = detailRepliesCache.get(Number(c.id));
                                                  if (!repState || repState.loading) return `<div class="c-replies-list"><div class="c-reply-item">Loading replies…</div></div>`;
                                                  if (repState.error) return `<div class="c-replies-list"><div class="c-reply-item">${escapeHtml(repState.error)}</div></div>`;
                                                  if (!repState.replies.length) return `<div class="c-replies-list"><div class="c-reply-item">No replies yet.</div></div>`;
                                                  return `<div class="c-replies-list">${repState.replies
                                                      .map((rp) => {
                                                          const rUser = rp.user || {};
                                                          const ru = rUser.username || rUser.name || "Trakt User";
                                                          const rAv = rUser.images?.avatar?.full || "";
                                                          const rInit = escapeHtml(String(ru)[0]?.toUpperCase() || "?");
                                                          const rParsed = parseTraktCommentBody(rp.comment || "", rp);
                                                          const rid = Number(rp.id) || 0;
                                                          const rLiked = rid && likedComments.has(rid);
                                                          return `<div class="c-reply-item">
                                                              <div class="c-reply-item-hd">
                                                                  <span class="c-reply-user">
                                                                      ${rAv ? `<img class="c-reply-avatar" src="${escapeHtml(rAv)}" referrerpolicy="no-referrer" alt="" />` : `<span class="c-reply-avatar">${rInit}</span>`}
                                                                      <strong>${escapeHtml(ru)}</strong>
                                                                      ${rUser.vip ? `<span class="c-vip">VIP</span>` : ""}
                                                                  </span>
                                                                  <span>${escapeHtml(formatTimeAgo(rp.created_at))}</span>
                                                              </div>
                                                              <div class="c-body-wrap ${rp.spoiler ? "is-spoiler" : ""}" style="min-height:0;">
                                                                  ${rParsed.html ? `<div class="c-body" style="font-size:12px;">${rParsed.html}</div>` : ""}
                                                                  ${
                                                                      rParsed.media.length
                                                                          ? `<div class="c-media-strip" style="margin-top:6px;">${rParsed.media
                                                                                .map((m) =>
                                                                                    m.needsResolve
                                                                                        ? `<div class="c-media-loading" data-resolve-media="${escapeHtml(m.url)}"></div>`
                                                                                        : isVideoMediaUrl(m.url)
                                                                                          ? `<video class="c-media-video" src="${escapeHtml(m.url)}" data-zoom-video="${escapeHtml(m.url)}" autoplay loop muted playsinline></video>`
                                                                                          : `<img class="c-media-img" src="${escapeHtml(m.url)}" data-zoom-img="${escapeHtml(m.url)}" referrerpolicy="no-referrer" loading="lazy" alt="" />`
                                                                                )
                                                                                .join("")}</div>`
                                                                          : ""
                                                                  }
                                                                  ${rp.spoiler ? `<div class="c-spoiler-veil" data-reveal-spoiler="1"><button class="c-spoiler-btn" type="button">Spoiler · Reveal</button></div>` : ""}
                                                              </div>
                                                              ${
                                                                  rid
                                                                      ? `<div class="c-reply-ft">
                                                                          <button type="button" class="c-act-btn ${rLiked ? "liked" : ""}" data-dm-like="${rid}" title="${rLiked ? "Unlike" : "Like reply"}">
                                                                              ${ICONS.heart}<span>${formatNum(rp.likes || 0)}</span>
                                                                          </button>
                                                                      </div>`
                                                                      : ""
                                                              }
                                                          </div>`;
                                                      })
                                                      .join("")}</div>`;
                                              })()
                                            : ""
                                    }
                                </div>
                            `;
                        })
                        .join("")}
                </div>
            `;
        }

        const wasVisible = Boolean(detailModalShadow.querySelector(".dm-backdrop.visible"));
        const prevDmScroll = detailModalShadow.querySelector(".dm-body")?.scrollTop ?? null;
        detailModalShadow.innerHTML = `
            <style>${DETAIL_MODAL_CSS}</style>
            <div class="dm-backdrop ${wasVisible ? "visible" : ""}" data-dm-close="1">
                <div class="dm-sheet">
                    ${heroBg ? `<div class="dm-hero-bg" style="background-image:url('${escapeHtml(heroBg)}')"></div>` : ""}
                    <div class="dm-header">
                        <div class="dm-hero-left">
                            ${r.poster ? `<img class="dm-poster" src="${escapeHtml(r.poster)}" referrerpolicy="no-referrer" alt="" />` : ""}
                            <div class="dm-title-col">
                                <div class="dm-kicker">${escapeHtml(kickerText)}</div>
                                <div class="dm-title">${escapeHtml(displayTitle)}</div>
                                <div class="dm-meta">
                                    ${isEpisodeScope && r.title ? `<span>${escapeHtml(r.title)}</span>` : ""}
                                    ${year ? `<span>${escapeHtml(year)}</span>` : ""}
                                    ${rating ? `<span class="dm-rating-pill">★ ${rating}</span>` : ""}
                                </div>
                            </div>
                        </div>
                        <button type="button" class="dm-close" data-dm-close="1" title="Close">${ICONS.close}</button>
                    </div>

                    <div class="dm-bar">
                        <div class="dm-bar-left">
                            <span>Comments</span>
                            ${entry && !entry.loading ? `<span class="dm-count">${entry.comments.length}</span>` : ""}
                            ${
                                isTraktConnected()
                                    ? `<button type="button" class="c-act-btn ${detailState.composerOpen ? "active" : ""}" style="margin-left:8px;" data-dm-toggle-composer="1">${ICONS.plus}<span>Write Comment</span></button>`
                                    : ""
                            }
                        </div>
                        <div class="dm-controls">
                            ${
                                hasEpToggle
                                    ? `
                                    <div class="seg-group">
                                        <button type="button" class="seg-btn ${scope === "show" ? "active" : ""}" data-dm-scope="show">Show</button>
                                        <button type="button" class="seg-btn ${scope === "episode" ? "active" : ""}" data-dm-scope="episode">${escapeHtml(epCode)}</button>
                                    </div>
                                    `
                                    : ""
                            }
                            <div class="seg-group">
                                <button type="button" class="seg-btn ${sort === "likes" ? "active" : ""}" data-dm-sort="likes">Top</button>
                                <button type="button" class="seg-btn ${sort === "newest" ? "active" : ""}" data-dm-sort="newest">Newest</button>
                            </div>
                        </div>
                    </div>

                    <div class="dm-body">
                        ${
                            detailState.actionError
                                ? `<div class="dm-action-err"><span>${escapeHtml(detailState.actionError)}</span><button type="button" class="c-act-btn" data-dm-dismiss-err="1">✕</button></div>`
                                : ""
                        }
                        ${
                            detailState.composerOpen && isTraktConnected()
                                ? (() => {
                                      const wc = String(detailState.composerText || "").trim().split(/\s+/).filter(Boolean).length;
                                      const imgPreview = /^https?:\/\//i.test(String(detailState.composerImage || "").trim())
                                          ? String(detailState.composerImage || "").trim()
                                          : "";
                                      return `<div class="dm-composer">
                                          <textarea id="tvtc-dm-new-input" class="c-reply-input" placeholder="Write your comment on this ${isEpisodeScope ? "episode" : r.type === "movie" ? "movie" : "show"} (at least 5 words)...">${escapeHtml(detailState.composerText || "")}</textarea>
                                          <div class="dm-composer-img-row">
                                              <input id="tvtc-dm-new-img" class="dm-composer-url" type="url" value="${escapeHtml(detailState.composerImage || "")}" placeholder="Optional image or GIF URL (https://...)" />
                                          </div>
                                          ${imgPreview ? `<img class="dm-composer-preview" src="${escapeHtml(imgPreview)}" referrerpolicy="no-referrer" alt="" />` : ""}
                                          ${detailState.composerError ? `<div class="c-reply-err">${escapeHtml(detailState.composerError)}</div>` : ""}
                                          <div class="c-reply-bar">
                                              <div style="display:flex;align-items:center;gap:12px;">
                                                  <label class="c-reply-spoiler"><input id="tvtc-dm-new-spoiler" type="checkbox" ${detailState.composerSpoiler ? "checked" : ""} /> Spoiler</label>
                                                  <span data-dm-wc="1" style="font-size:11px;color:${wc >= 5 ? "#34d399" : "#9ca3af"};">${wc} / 5 words min</span>
                                              </div>
                                              <div style="display:flex;gap:6px;">
                                                  <button type="button" class="c-act-btn" data-dm-toggle-composer="1">Cancel</button>
                                                  <button type="button" class="c-act-btn active" data-dm-new-submit="1" ${detailState.composerSending ? "disabled" : ""}>${detailState.composerSending ? "Posting…" : "Post Comment"}</button>
                                              </div>
                                          </div>
                                      </div>`;
                                  })()
                                : ""
                        }
                        ${bodyHtml}
                    </div>
                </div>
            </div>
        `;

        hydratePendingCurtainMedia(detailModalShadow);
        if (prevDmScroll !== null) {
            const db = detailModalShadow.querySelector(".dm-body");
            if (db) db.scrollTop = prevDmScroll;
        }
        if (!wasVisible) {
            requestAnimationFrame(() => {
                const bd = detailModalShadow?.querySelector(".dm-backdrop");
                if (bd) bd.classList.add("visible");
            });
        }
    }

    function syncDetailCommentsButton() {
        ensureGlobalStyle();
        const route = parseDetailRoute();
        if (!route) {
            if (detailState.open) closeDetailCommentsModal();
            return;
        }

        // If user switched to a different show/movie while modal was open, close modal
        if (detailState.open && detailState.route && detailState.route.key !== route.key) {
            closeDetailCommentsModal();
        }

        const bar = findActiveDetailActionsBar();
        if (!bar) return;

        ensureFallbackNativeTooltip();
        const pillGroup = ensureDetailTraktPillGroup(bar);

        let btn = pillGroup.querySelector(".tvtc-detail-comments-btn");
        if (btn) {
            btn.dataset.routeKey = route.key;
            if (!btn.getAttribute("data-imberio-tooltip")) {
                btn.setAttribute("data-imberio-tooltip", "Trakt Comments");
            }
            syncDetailStatusButton();
            return;
        }

        // Remove any legacy standalone button outside the merged pill group
        bar.container.querySelectorAll(":scope > .tvtc-detail-comments-btn").forEach((el) => el.remove());

        btn = document.createElement("button");
        btn.type = "button";
        btn.className = "tvtc-detail-pill-item tvtc-detail-comments-btn";
        btn.setAttribute("aria-label", "Trakt Comments");
        btn.setAttribute("data-imberio-tooltip", "Trakt Comments");
        btn.dataset.routeKey = route.key;
        btn.innerHTML = ICONS.commentsLip;

        const triggerOpen = (e) => {
            e.preventDefault();
            e.stopPropagation();
            if (typeof window.__imberioHideTooltip === "function") window.__imberioHideTooltip();
            const cur = parseDetailRoute();
            if (cur) openDetailCommentsModal(cur);
        };
        btn.addEventListener("click", triggerOpen);

        const statusBtn = pillGroup.querySelector(".tvtc-detail-status-btn");
        if (statusBtn) pillGroup.insertBefore(btn, statusBtn);
        else pillGroup.appendChild(btn);
        syncDetailStatusButton();
    }

    function ensureDetailTraktPillGroup(bar) {
        let group = bar.container.querySelector(":scope > .tvtc-detail-pill-group");
        const baseGroupClass = (bar.anchorGroup && bar.anchorGroup.className ? bar.anchorGroup.className : "").trim();
        const expectedClass = baseGroupClass ? `${baseGroupClass} tvtc-detail-pill-group` : "tvtc-detail-pill-group tvtc-fallback-group";
        if (!group) {
            group = document.createElement("div");
            group.setAttribute("role", "group");
            group.className = expectedClass;
            if (bar.anchorGroup && bar.anchorGroup.parentElement === bar.container) {
                bar.anchorGroup.insertAdjacentElement("afterend", group);
            } else if (bar.shareBtn && bar.shareBtn.parentElement === bar.container) {
                bar.shareBtn.insertAdjacentElement("beforebegin", group);
            } else {
                bar.container.appendChild(group);
            }
        } else if (group.className !== expectedClass) {
            group.className = expectedClass;
        }
        return group;
    }

    let fallbackTooltipBound = false;
    function ensureFallbackNativeTooltip() {
        if (window.__imberioNativeTooltipReady || fallbackTooltipBound) return;
        fallbackTooltipBound = true;
        let activeEl = null;
        const getTip = () => {
            let el = document.getElementById("imberio-native-tooltip");
            if (!el && document.body) {
                el = document.createElement("div");
                el.id = "imberio-native-tooltip";
                el.setAttribute("role", "tooltip");
                el.setAttribute("aria-hidden", "true");
                document.body.appendChild(el);
            }
            return el;
        };
        const hide = () => {
            activeEl = null;
            const tip = document.getElementById("imberio-native-tooltip");
            if (tip) tip.classList.remove("is-active");
        };
        const show = (target) => {
            const label = (target.getAttribute("data-imberio-tooltip") || "").trim();
            if (!label) { hide(); return; }
            const tip = getTip();
            if (!tip) return;
            activeEl = target;
            tip.textContent = label;
            const r = target.getBoundingClientRect();
            const tr = tip.getBoundingClientRect();
            const top = Math.max(8, r.top - tr.height - 15);
            const left = Math.max(8, Math.min(window.innerWidth - tr.width - 8, r.left + r.width / 2 - tr.width / 2));
            tip.style.top = `${Math.round(top)}px`;
            tip.style.left = `${Math.round(left)}px`;
            tip.classList.add("is-active");
        };
        window.__imberioHideTooltip = hide;
        window.__imberioRefreshTooltip = (el) => { if (alive && activeEl && el === activeEl && activeEl.isConnected) show(activeEl); };
        onGlobal(document, "mouseover", (e) => {
            if (!alive) return;
            const t = e.target instanceof Element ? e.target.closest("[data-imberio-tooltip]") : null;
            if (t) show(t);
        }, true);
        onGlobal(document, "mouseout", (e) => {
            if (!alive || !activeEl) return;
            const t = e.target instanceof Element ? e.target.closest("[data-imberio-tooltip]") : null;
            if (t !== activeEl) return;
            if (e.relatedTarget instanceof Node && activeEl.contains(e.relatedTarget)) return;
            hide();
        }, true);
        onGlobal(document, "mousedown", hide, true);
        onGlobal(document, "scroll", hide, true);
        onGlobal(window, "hashchange", hide);
    }

    // -------------------- Detail Page Native Trakt Status Button & Popover --------------------
    let statusPopHost = null;
    let statusPopShadow = null;
    const statusMutationsInFlight = new Map(); // mutKey -> actionLabel
    const getStatusMutKey = (mediaType, imdb, rawId) => `${mediaType === "movie" ? "movie" : "series"}:${String(imdb || rawId || "").trim().toLowerCase()}`;
    const statusPopState = {
        open: false,
        route: null,
        imdb: "",
        rawId: "",
        anchorEl: null,
        anchorRect: null,
        anchorPoint: null,
        posterMeta: null,
        standalonePicker: false,
        busy: "",
        message: "",
        error: "",
        loading: false,
        dateStep: "", // "" | "movie-watch" | "series-scope" | "complete" | "progress"
        seasonsLoading: false,
        seasonsList: [],
        progressOpen: false,
        progressSeason: 1,
        progressEpisode: 1,
        customDateOpen: false,
        customDateVal: "",
        customTimeVal: "20:00",
    };

    const STATUS_BTN_ICON = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 11l3 3L22 4"/><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/></svg>`;

    function closeDetailStatusPopover() {
        statusPopState.open = false;
        statusPopState.busy = "";
        statusPopState.error = "";
        statusPopState.message = "";
        statusPopState.dateStep = "";
        statusPopState.seasonsLoading = false;
        statusPopState.seasonsList = [];
        statusPopState.progressOpen = false;
        statusPopState.progressSeason = 1;
        statusPopState.progressEpisode = 1;
        statusPopState.customDateOpen = false;
        statusPopState.standalonePicker = false;
        statusPopState.rawId = "";
        statusPopState.anchorEl = null;
        statusPopState.anchorRect = null;
        statusPopState.anchorPoint = null;
        statusPopState.posterMeta = null;
        if (statusPopHost) statusPopHost.classList.remove("is-open");
        if (statusPopShadow) statusPopShadow.innerHTML = "";
    }

    let globalToastTimer = null;
    function showGlobalTraktToast(message, type = "info", durationMs = 2800) {
        ensureGlobalStyle();
        let el = document.getElementById("tvtc-global-toast");
        if (!el && document.body) {
            el = document.createElement("div");
            el.id = "tvtc-global-toast";
            document.body.appendChild(el);
        }
        if (!el) return;
        if (globalToastTimer) clearTimeout(globalToastTimer);
        el.textContent = String(message || "");
        el.className = type === "success" ? "is-success" : type === "error" ? "is-error" : "";
        requestAnimationFrame(() => el.classList.add("is-show"));
        globalToastTimer = setTimeout(() => {
            el.classList.remove("is-show");
        }, durationMs);
    }

    function ensureStatusPopoverHost() {
        ensureGlobalStyle();
        if (statusPopHost && statusPopShadow) {
            if (!statusPopHost.isConnected && document.body) {
                document.body.appendChild(statusPopHost);
            }
            return;
        }
        statusPopHost = document.createElement("div");
        statusPopHost.id = "tvtc-status-popover-host";
        statusPopShadow = statusPopHost.attachShadow({ mode: "open" });
        document.body.appendChild(statusPopHost);

        onGlobal(document, "mousedown", (e) => {
            if (!alive || !statusPopState.open) return;
            const path = typeof e.composedPath === "function" ? e.composedPath() : [];
            if (path.includes(statusPopHost)) return;
            if (statusPopState.anchorEl && path.includes(statusPopState.anchorEl)) return;
            closeDetailStatusPopover();
        }, true);
        onGlobal(window, "wheel", (e) => {
            if (!alive || !statusPopState.open) return;
            const path = typeof e.composedPath === "function" ? e.composedPath() : [];
            if (path.includes(statusPopHost)) return;
            closeDetailStatusPopover();
        }, { passive: true, capture: true });
        onGlobal(window, "resize", () => {
            if (alive && statusPopState.open) renderDetailStatusPopover();
        });
        onGlobal(window, "hashchange", () => {
            if (alive && statusPopState.open) closeDetailStatusPopover();
        });

        statusPopShadow.addEventListener("input", (e) => {
            const t = e.target;
            if (!(t instanceof HTMLInputElement)) return;
            if (t.id === "sp-custom-date") statusPopState.customDateVal = t.value;
            else if (t.id === "sp-custom-time") statusPopState.customTimeVal = t.value || "20:00";
        });

        statusPopShadow.addEventListener("change", (e) => {
            const t = e.target;
            if (!(t instanceof HTMLSelectElement)) return;
            if (t.id === "sp-prog-season") {
                const nextS = Number(t.value) || 1;
                statusPopState.progressSeason = nextS;
                const sObj = statusPopState.seasonsList.find((x) => x.number === nextS);
                const lastEp = sObj && sObj.episodes.length ? sObj.episodes[sObj.episodes.length - 1].number : 1;
                statusPopState.progressEpisode = lastEp;
                renderDetailStatusPopover();
            } else if (t.id === "sp-prog-episode") {
                statusPopState.progressEpisode = Number(t.value) || 1;
                renderDetailStatusPopover();
            }
        });

        statusPopShadow.addEventListener("click", async (e) => {
            const target = e.target;
            if (!(target instanceof Element)) return;
            if (target.closest("[data-sp-close]")) {
                e.stopPropagation();
                closeDetailStatusPopover();
                return;
            }
            if (target.closest("[data-sp-connect]")) {
                e.stopPropagation();
                void connectTraktQuick(() => {
                    if (statusPopState.open) renderDetailStatusPopover();
                });
                return;
            }
            if (target.closest("[data-sp-date-back]")) {
                e.stopPropagation();
                if (statusPopState.busy) return;
                if (statusPopState.dateStep === "complete" || statusPopState.dateStep === "progress") {
                    statusPopState.dateStep = "series-scope";
                    statusPopState.customDateOpen = false;
                    statusPopState.error = "";
                    renderDetailStatusPopover();
                    return;
                }
                if (statusPopState.standalonePicker) {
                    closeDetailStatusPopover();
                    return;
                }
                statusPopState.dateStep = "";
                statusPopState.customDateOpen = false;
                statusPopState.error = "";
                renderDetailStatusPopover();
                return;
            }
            if (target.closest("[data-sp-scope-complete]")) {
                e.stopPropagation();
                if (statusPopState.busy) return;
                statusPopState.dateStep = "complete";
                statusPopState.customDateOpen = false;
                statusPopState.customDateVal = toLocalYMD(new Date());
                statusPopState.error = "";
                renderDetailStatusPopover();
                return;
            }
            if (target.closest("[data-sp-scope-progress]")) {
                e.stopPropagation();
                if (statusPopState.busy) return;
                statusPopState.progressOpen = !statusPopState.progressOpen;
                statusPopState.error = "";
                if (statusPopState.progressOpen && !statusPopState.seasonsList.length && !statusPopState.seasonsLoading) {
                    void loadSeasonsIntoStatusPopover();
                }
                renderDetailStatusPopover();
                return;
            }
            if (target.closest("[data-sp-progress-next]")) {
                e.stopPropagation();
                if (statusPopState.busy) return;
                if (!statusPopState.seasonsList.length) {
                    statusPopState.error = "Still loading episodes for this series…";
                    renderDetailStatusPopover();
                    return;
                }
                statusPopState.dateStep = "progress";
                statusPopState.customDateOpen = false;
                statusPopState.customDateVal = toLocalYMD(new Date());
                statusPopState.error = "";
                renderDetailStatusPopover();
                return;
            }
            if (target.closest("[data-sp-toggle-custom-date]")) {
                e.stopPropagation();
                if (statusPopState.busy) return;
                statusPopState.customDateOpen = !statusPopState.customDateOpen;
                if (!statusPopState.customDateVal) statusPopState.customDateVal = toLocalYMD(new Date());
                statusPopState.error = "";
                renderDetailStatusPopover();
                return;
            }

            const logModeBtn = target.closest("[data-sp-log-mode]");
            if (logModeBtn && statusPopState.dateStep && !statusPopState.busy) {
                e.stopPropagation();
                const mode = String(logModeBtn.getAttribute("data-sp-log-mode") || "now");
                let imdb = statusPopState.imdb;
                const rawId = statusPopState.rawId || imdb;
                const routeSnap = statusPopState.route;
                if (!imdb && !rawId) return;

                let watchedAtValue = mode;
                let suffix =
                    mode === "released"
                        ? (statusPopState.dateStep === "complete" ? "Air dates" : "Release date")
                        : mode === "unknown"
                          ? "Unknown date"
                          : "Just now";

                if (mode === "custom") {
                    const dateInput = statusPopShadow.getElementById("sp-custom-date");
                    const timeInput = statusPopShadow.getElementById("sp-custom-time");
                    const dStr = (dateInput && "value" in dateInput ? dateInput.value : statusPopState.customDateVal || "").trim();
                    const tStr = (timeInput && "value" in timeInput ? timeInput.value : statusPopState.customTimeVal || "20:00").trim() || "20:00";
                    if (!/^\d{4}-\d{2}-\d{2}$/.test(dStr)) {
                        statusPopState.error = "Pick a valid watch date first.";
                        renderDetailStatusPopover();
                        return;
                    }
                    const [yy, mm, dd] = dStr.split("-").map(Number);
                    const [hh, min] = tStr.split(":").map((v) => Number(v) || 0);
                    const dt = new Date(yy, mm - 1, dd, hh, min, 0, 0);
                    if (Number.isNaN(dt.getTime())) {
                        statusPopState.error = "Invalid date or time selected.";
                        renderDetailStatusPopover();
                        return;
                    }
                    if (dt.getTime() > Date.now() + 60 * 1000) {
                        statusPopState.error = "Watch date cannot be in the future.";
                        renderDetailStatusPopover();
                        return;
                    }
                    watchedAtValue = dt.toISOString();
                    suffix = dStr;
                }

                const stepAction = statusPopState.dateStep;
                const targetSeason = statusPopState.progressSeason;
                const targetEpisode = statusPopState.progressEpisode;
                const mediaType = stepAction === "complete" || stepAction === "progress" ? "series" : "movie";
                const metaHint = { ...(statusPopState.posterMeta || {}), rawId: rawId || imdb };
                const titlePrefix = metaHint?.title ? `${metaHint.title} · ` : "";
                const mutKey = getStatusMutKey(mediaType, imdb, rawId);
                if (statusMutationsInFlight.has(mutKey)) {
                    showGlobalTraktToast(`${titlePrefix}Sync already in progress…`, "info", 1800);
                    return;
                }
                const busyTag = `log:${mode}`;
                statusMutationsInFlight.set(mutKey, busyTag);
                statusPopState.busy = busyTag;

                // Close popup IMMEDIATELY so scrolling & browsing stay 100% responsive
                closeDetailStatusPopover();
                showGlobalTraktToast(`${titlePrefix}Syncing to Trakt & Stremio (${suffix})…`, "info", 2200);

                try {
                    if (!imdb) {
                        const tmdbMatch = String(rawId || "").match(/^tmdb:(\d+)$/i);
                        imdb = await resolveDetailTraktId({
                            type: mediaType,
                            rawId,
                            imdb: "",
                            tmdbId: routeSnap?.tmdbId || (tmdbMatch ? tmdbMatch[1] : ""),
                            title: metaHint.title || "",
                        }).catch(() => "");
                    }
                    if (!imdb) {
                        void syncStremioWatchedState(rawId, mediaType, true, metaHint);
                        showGlobalTraktToast(`${titlePrefix}Marked in Stremio (not matched on Trakt)`, "info", 3200);
                        return;
                    }
                    if (stepAction === "complete") {
                        const count = await traktMarkShowCompleted(imdb, watchedAtValue, metaHint);
                        showGlobalTraktToast(`${titlePrefix}Marked ${count} episodes watched (${suffix})`, "success", 3200);
                    } else if (stepAction === "progress") {
                        const res = await traktMarkShowProgress(imdb, targetSeason, targetEpisode, watchedAtValue, metaHint);
                        const sPad = String(targetSeason).padStart(2, "0");
                        const ePad = String(targetEpisode).padStart(2, "0");
                        showGlobalTraktToast(
                            `${titlePrefix}Marked up to S${sPad}E${ePad} (${res.markedCount} eps · ${suffix})`,
                            "success",
                            3400
                        );
                    } else {
                        await traktToggleMovieWatched(imdb, true, watchedAtValue, metaHint);
                        showGlobalTraktToast(`${titlePrefix}Marked watched on Trakt & Stremio (${suffix})`, "success", 2800);
                    }
                } catch (err) {
                    showGlobalTraktToast(err?.message || "Trakt action failed", "error", 3800);
                } finally {
                    statusMutationsInFlight.delete(mutKey);
                    if (statusPopState.open && getStatusMutKey(statusPopState.route?.type || mediaType, statusPopState.imdb, statusPopState.rawId) === mutKey) {
                        statusPopState.busy = "";
                        renderDetailStatusPopover();
                    }
                    syncDetailStatusButton();
                }
                return;
            }

            const actBtn = target.closest("[data-sp-action]");
            if (!actBtn || statusPopState.busy) return;
            e.stopPropagation();
            const action = actBtn.getAttribute("data-sp-action");
            const imdb = statusPopState.imdb;
            const rawId = statusPopState.rawId || imdb;
            const mediaType = statusPopState.route?.type || "series";
            if (!imdb) return;

            if (action === "movie-watch" || action === "complete") {
                statusPopState.dateStep = action === "complete" ? "series-scope" : "movie-watch";
                statusPopState.progressOpen = false;
                statusPopState.customDateOpen = false;
                statusPopState.customDateVal = toLocalYMD(new Date());
                statusPopState.error = "";
                statusPopState.message = "";
                if (action === "complete") void loadSeasonsIntoStatusPopover();
                renderDetailStatusPopover();
                return;
            }

            const mutKey = getStatusMutKey(mediaType, imdb, rawId);
            if (statusMutationsInFlight.has(mutKey)) {
                showGlobalTraktToast("Trakt update already in progress…", "info", 1800);
                return;
            }
            statusMutationsInFlight.set(mutKey, String(action || "busy"));
            statusPopState.busy = String(action || "busy");

            // Close immediately on one-click status actions too so scrolling is never locked
            closeDetailStatusPopover();
            showGlobalTraktToast("Updating Trakt…", "info", 1800);

            try {
                if (action === "watchlist-add") {
                    await traktToggleWatchlist(imdb, mediaType, true);
                    showGlobalTraktToast(
                        mediaType === "movie"
                            ? "Added to Trakt Watchlist"
                            : "Added to Watchlist · Upcoming episodes synced",
                        "success"
                    );
                } else if (action === "watchlist-remove") {
                    await traktToggleWatchlist(imdb, mediaType, false);
                    showGlobalTraktToast("Removed from Trakt Watchlist", "info");
                } else if (action === "resume") {
                    await traktResumeShow(imdb);
                    showGlobalTraktToast("Moved to Continue Watching on Trakt", "success");
                } else if (action === "drop") {
                    await traktDropShow(imdb);
                    showGlobalTraktToast("Moved to Dropped Shows on Trakt", "info");
                } else if (action === "unwatch") {
                    await traktMarkShowUnwatched(imdb, { rawId });
                    showGlobalTraktToast("Removed from Trakt watch history", "info");
                } else if (action === "movie-unwatch") {
                    await traktToggleMovieWatched(imdb, false, "now", { rawId });
                    showGlobalTraktToast("Removed movie from Trakt history", "info");
                }
            } catch (err) {
                showGlobalTraktToast(err?.message || "Trakt action failed", "error", 3600);
            } finally {
                statusMutationsInFlight.delete(mutKey);
                if (statusPopState.open && getStatusMutKey(statusPopState.route?.type || mediaType, statusPopState.imdb, statusPopState.rawId) === mutKey) {
                    statusPopState.busy = "";
                    renderDetailStatusPopover();
                }
                syncDetailStatusButton();
            }
        });
    }

    function renderDetailStatusPopover() {
        if (!statusPopShadow || !statusPopState.open || !statusPopState.route) return;
        const r = statusPopState.route;
        const rect =
            statusPopState.anchorEl && statusPopState.anchorEl.isConnected
                ? statusPopState.anchorEl.getBoundingClientRect()
                : statusPopState.anchorRect;
        const connected = isTraktConnected();
        const st = getCachedTraktTitleStatus(statusPopState.imdb || r.imdb, r.type);

        const popW = statusPopState.dateStep ? 314 : 290;
        const pt = statusPopState.anchorPoint;

        const pillColor =
            st.kind === "done"
                ? { bg: "rgba(52,211,153,0.16)", bd: "rgba(52,211,153,0.42)", fg: "#6ee7b7" }
                : st.kind === "watching"
                  ? { bg: "rgba(139,92,246,0.2)", bd: "rgba(167,139,250,0.45)", fg: "#ddd6fe" }
                  : st.kind === "watchlist"
                    ? { bg: "rgba(56,189,248,0.16)", bd: "rgba(56,189,248,0.45)", fg: "#7dd3fc" }
                    : st.kind === "dropped"
                      ? { bg: "rgba(251,113,133,0.16)", bd: "rgba(251,113,133,0.42)", fg: "#fda4af" }
                      : { bg: "rgba(255,255,255,0.06)", bd: "rgba(255,255,255,0.12)", fg: "rgba(255,255,255,0.72)" };

        const busy = Boolean(statusPopState.busy);
        const todayYmd = toLocalYMD(new Date());
        const isScopeStep = Boolean(statusPopState.dateStep === "series-scope" && connected);
        const isDateStep = Boolean(
            (statusPopState.dateStep === "movie-watch" ||
                statusPopState.dateStep === "complete" ||
                statusPopState.dateStep === "progress") &&
                connected
        );
        const wlAction = st.inWatchlist ? "watchlist-remove" : "watchlist-add";
        const wlLabel =
            statusPopState.busy === "watchlist-add"
                ? "Adding to Watchlist…"
                : statusPopState.busy === "watchlist-remove"
                  ? "Removing from Watchlist…"
                  : st.inWatchlist
                    ? "Remove from Watchlist"
                    : "Add to Watchlist";
        const wlBtnHtml = `
                <button type="button" class="sp-act ${st.inWatchlist ? "is-current" : ""}" data-sp-action="${wlAction}" ${busy ? "disabled" : ""}>
                    <span class="sp-dot" style="background:#38bdf8"></span>
                    <span>${wlLabel}</span>
                </button>`;

        let scopeHtml = "";
        if (isScopeStep) {
            const seasons = statusPopState.seasonsList || [];
            const totalAiredEps = seasons.reduce((acc, s) => acc + s.episodes.length, 0);
            const selSeason = seasons.find((s) => s.number === statusPopState.progressSeason) || seasons[0] || null;
            const selEps = selSeason ? selSeason.episodes : [];
            let upToCount = 0;
            if (selSeason) {
                for (const s of seasons) {
                    if (s.number < selSeason.number) upToCount += s.episodes.length;
                    else if (s.number === selSeason.number) {
                        upToCount += s.episodes.filter((ep) => ep.number <= statusPopState.progressEpisode).length;
                    }
                }
            }
            const sPad = String(statusPopState.progressSeason || 1).padStart(2, "0");
            const ePad = String(statusPopState.progressEpisode || 1).padStart(2, "0");

            scopeHtml = `
                <button type="button" class="sp-act sp-date-opt" data-sp-scope-complete="1" ${busy ? "disabled" : ""}>
                    <span class="sp-dot" style="background:#34d399"></span>
                    <span class="sp-opt-txt">
                        <span class="sp-opt-main">Watched Entire Series (100%)</span>
                        <span class="sp-opt-sub">${totalAiredEps > 0 ? `All ${totalAiredEps} aired episodes across ${seasons.length} ${seasons.length === 1 ? "season" : "seasons"}` : "Mark every aired episode completed"}</span>
                    </span>
                    <span class="sp-chev">›</span>
                </button>
                <button type="button" class="sp-act sp-date-opt ${statusPopState.progressOpen ? "is-current" : ""}" data-sp-scope-progress="1" ${busy ? "disabled" : ""}>
                    <span class="sp-dot" style="background:#a78bfa"></span>
                    <span class="sp-opt-txt">
                        <span class="sp-opt-main">Watched Up To Episode…</span>
                        <span class="sp-opt-sub">Pick the Season &amp; Episode you reached</span>
                    </span>
                    <span class="sp-chev">${statusPopState.progressOpen ? "⌄" : "›"}</span>
                </button>
                ${
                    statusPopState.progressOpen
                        ? `<div class="sp-custom-box">
                            ${
                                statusPopState.seasonsLoading
                                    ? `<div class="sp-opt-sub" style="padding:4px 2px;">Loading seasons &amp; episodes…</div>`
                                    : seasons.length
                                      ? `<div class="sp-prog-grid">
                                            <label class="sp-prog-lbl">
                                                <span>Season</span>
                                                <select id="sp-prog-season" class="sp-select">
                                                    ${seasons
                                                        .map(
                                                            (s) =>
                                                                `<option value="${s.number}" ${s.number === statusPopState.progressSeason ? "selected" : ""}>Season ${s.number} (${s.episodes.length} eps)</option>`
                                                        )
                                                        .join("")}
                                                </select>
                                            </label>
                                            <label class="sp-prog-lbl">
                                                <span>Up to Episode</span>
                                                <select id="sp-prog-episode" class="sp-select">
                                                    ${selEps
                                                        .map(
                                                            (ep) =>
                                                                `<option value="${ep.number}" ${ep.number === statusPopState.progressEpisode ? "selected" : ""}>E${ep.number}${ep.title ? ` · ${escapeHtml(ep.title.slice(0, 26))}` : ""}</option>`
                                                        )
                                                        .join("")}
                                                </select>
                                            </label>
                                        </div>
                                        <div class="sp-prog-summary">Marks S01E01 → S${sPad}E${ePad} (${upToCount} of ${totalAiredEps} eps)</div>
                                        <button type="button" class="sp-act primary" data-sp-progress-next="1" ${busy ? "disabled" : ""}>Continue to Watch Date ›</button>`
                                      : `<div class="sp-opt-sub" style="padding:4px 2px;">Could not load episodes for this series.</div>`
                            }
                        </div>`
                        : ""
                }
            `;
        }

        const actionsHtml = !connected
            ? `<button type="button" class="sp-act primary" data-sp-connect="1">Connect Trakt Account</button>`
            : isScopeStep
              ? scopeHtml
              : isDateStep
              ? `
                <button type="button" class="sp-act sp-date-opt" data-sp-log-mode="now" ${busy ? "disabled" : ""}>
                    <span class="sp-dot" style="background:#34d399"></span>
                    <span class="sp-opt-txt">
                        <span class="sp-opt-main">${statusPopState.busy === "log:now" ? "Logging…" : "Just Now"}</span>
                        <span class="sp-opt-sub">Logs to Recently Logged right now</span>
                    </span>
                </button>
                <button type="button" class="sp-act sp-date-opt" data-sp-log-mode="released" ${busy ? "disabled" : ""}>
                    <span class="sp-dot" style="background:#a78bfa"></span>
                    <span class="sp-opt-txt">
                        <span class="sp-opt-main">${statusPopState.busy === "log:released" ? "Logging…" : "Release Date"}</span>
                        <span class="sp-opt-sub">${statusPopState.dateStep === "complete" || statusPopState.dateStep === "progress" ? "Uses each episode's original air date" : "Uses the movie's release date"}</span>
                    </span>
                </button>
                <button type="button" class="sp-act sp-date-opt" data-sp-log-mode="unknown" ${busy ? "disabled" : ""}>
                    <span class="sp-dot" style="background:#fbbf24"></span>
                    <span class="sp-opt-txt">
                        <span class="sp-opt-main">${statusPopState.busy === "log:unknown" ? "Logging…" : "Unknown Date"}</span>
                        <span class="sp-opt-sub">Marks watched without adding to recent feed</span>
                    </span>
                </button>
                <button type="button" class="sp-act sp-date-opt ${statusPopState.customDateOpen ? "is-current" : ""}" data-sp-toggle-custom-date="1" ${busy ? "disabled" : ""}>
                    <span class="sp-dot" style="background:#38bdf8"></span>
                    <span class="sp-opt-txt">
                        <span class="sp-opt-main">Specific Date…</span>
                        <span class="sp-opt-sub">Pick an exact past date &amp; time</span>
                    </span>
                </button>
                ${
                    statusPopState.customDateOpen
                        ? `<div class="sp-custom-box">
                            <div class="sp-custom-inputs">
                                <input id="sp-custom-date" class="sp-date-input" type="date" max="${escapeHtml(todayYmd)}" value="${escapeHtml(statusPopState.customDateVal || todayYmd)}" />
                                <input id="sp-custom-time" class="sp-date-input sp-time-input" type="time" value="${escapeHtml(statusPopState.customTimeVal || "20:00")}" />
                            </div>
                            <button type="button" class="sp-act primary" data-sp-log-mode="custom" ${busy ? "disabled" : ""}>${statusPopState.busy === "log:custom" ? "Logging…" : "Log on Selected Date"}</button>
                        </div>`
                        : ""
                }
              `
            : r.type === "movie"
              ? `
                ${wlBtnHtml}
                <button type="button" class="sp-act ${st.watched ? "is-current" : ""}" data-sp-action="movie-watch" ${busy ? "disabled" : ""}>
                    <span class="sp-dot" style="background:#34d399"></span>
                    <span class="sp-act-grow">Mark Watched on Trakt</span>
                    <span class="sp-chev">›</span>
                </button>
                <button type="button" class="sp-act" data-sp-action="movie-unwatch" ${busy ? "disabled" : ""}>
                    <span class="sp-dot" style="background:#9ca3af"></span>
                    <span>${statusPopState.busy === "movie-unwatch" ? "Syncing…" : "Remove from History"}</span>
                </button>
              `
              : `
                ${wlBtnHtml}
                <button type="button" class="sp-act ${st.kind === "watching" ? "is-current" : ""}" data-sp-action="resume" ${busy ? "disabled" : ""}>
                    <span class="sp-dot" style="background:#a78bfa"></span>
                    <span>${statusPopState.busy === "resume" ? "Updating Trakt…" : "Continue Watching"}</span>
                </button>
                <button type="button" class="sp-act ${st.kind === "done" ? "is-current" : ""}" data-sp-action="complete" ${busy ? "disabled" : ""}>
                    <span class="sp-dot" style="background:#34d399"></span>
                    <span class="sp-act-grow">Mark Completed (100%)</span>
                    <span class="sp-chev">›</span>
                </button>
                <button type="button" class="sp-act ${st.kind === "dropped" ? "is-current" : ""}" data-sp-action="drop" ${busy ? "disabled" : ""}>
                    <span class="sp-dot" style="background:#fb7185"></span>
                    <span>${statusPopState.busy === "drop" ? "Updating Trakt…" : "Move to Dropped"}</span>
                </button>
                <button type="button" class="sp-act subtle" data-sp-action="unwatch" ${busy ? "disabled" : ""}>
                    <span class="sp-dot" style="background:#6b7280"></span>
                    <span>${statusPopState.busy === "unwatch" ? "Removing…" : "Remove Watch History"}</span>
                </button>
              `;

        const standaloneTitle = statusPopState.standalonePicker && statusPopState.posterMeta?.title
            ? `<div class="sp-sub-title">${escapeHtml(statusPopState.posterMeta.title)}</div>`
            : "";

        statusPopShadow.innerHTML = `
            <style>
                :host { all: initial; font-family: "Plus Jakarta Sans", "Segoe UI", -apple-system, sans-serif; color: #f4f4f8; pointer-events: none; }
                *, *::before, *::after { box-sizing: border-box; }
                @keyframes spIn { from { opacity: 0; transform: translateY(4px) scale(0.97); } to { opacity: 1; transform: translateY(0) scale(1); } }
                .sp-card {
                    position: fixed;
                    left: 14px;
                    top: 14px;
                    width: ${popW}px;
                    max-width: calc(100vw - 28px);
                    max-height: calc(100vh - 28px);
                    overflow-y: auto;
                    pointer-events: auto;
                    border-radius: 16px;
                    background: radial-gradient(280px 120px at 0% 0%, rgba(123, 91, 245, 0.16), transparent 70%), rgba(18, 16, 34, 0.94);
                    backdrop-filter: blur(22px) saturate(160%);
                    -webkit-backdrop-filter: blur(22px) saturate(160%);
                    border: 1px solid rgba(164, 128, 242, 0.34);
                    box-shadow: 0 24px 64px rgba(0, 0, 0, 0.78);
                    padding: 14px;
                    display: flex;
                    flex-direction: column;
                    gap: 10px;
                    animation: spIn 120ms cubic-bezier(0.16, 1, 0.3, 1);
                }
                .sp-hd { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
                .sp-hd-left { display: flex; align-items: center; gap: 7px; min-width: 0; }
                .sp-back {
                    height: 24px; padding: 0 8px; border-radius: 999px; border: 0;
                    background: rgba(255,255,255,0.08); color: #e2e8f0; cursor: pointer;
                    font-size: 11.5px; font-weight: 700; font-family: inherit;
                }
                .sp-back:hover { background: rgba(139,92,246,0.3); color: #fff; }
                .sp-title { font-size: 13px; font-weight: 700; color: #fff; }
                .sp-sub-title { font-size: 11.5px; font-weight: 600; color: #c4b5fd; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; margin-top: -4px; }
                .sp-x { width: 24px; height: 24px; border-radius: 50%; border: 0; background: rgba(255,255,255,0.06); color: #cbd5e1; cursor: pointer; display: grid; place-items: center; font-size: 12px; }
                .sp-x:hover { background: rgba(255,255,255,0.14); color: #fff; }
                .sp-pill {
                    display: inline-flex; align-items: center; gap: 6px; padding: 5px 10px; border-radius: 99px;
                    font-size: 11.5px; font-weight: 600; align-self: flex-start;
                    background: ${pillColor.bg}; border: 1px solid ${pillColor.bd}; color: ${pillColor.fg};
                }
                .sp-list { display: flex; flex-direction: column; gap: 6px; }
                .sp-act {
                    width: 100%; min-height: 36px; padding: 7px 12px; border-radius: 10px;
                    border: 1px solid rgba(255,255,255,0.08); background: rgba(255,255,255,0.04);
                    color: #f3f4f6; font-size: 12.5px; font-weight: 600; font-family: inherit;
                    display: flex; align-items: center; gap: 9px; cursor: pointer; text-align: left;
                    transition: background 0.14s, border-color 0.14s;
                }
                .sp-act:hover:not(:disabled) { background: rgba(123, 91, 245, 0.2); border-color: rgba(167, 139, 250, 0.5); }
                .sp-act.is-current { border-color: rgba(167, 139, 250, 0.45); background: rgba(123, 91, 245, 0.14); }
                .sp-act.subtle { color: rgba(255,255,255,0.68); }
                .sp-act.primary { justify-content: center; background: #7b5bf5; border-color: #8b6df7; color: #fff; }
                .sp-act:disabled { opacity: 0.55; cursor: default; }
                .sp-act-grow { flex: 1; }
                .sp-chev { opacity: 0.55; font-size: 15px; line-height: 1; }
                .sp-date-opt { padding: 8px 12px; }
                .sp-opt-txt { display: flex; flex-direction: column; gap: 1px; min-width: 0; }
                .sp-opt-main { font-size: 12.5px; font-weight: 700; color: #fff; line-height: 1.25; }
                .sp-opt-sub { font-size: 11px; font-weight: 500; color: rgba(255,255,255,0.55); line-height: 1.25; }
                .sp-custom-box {
                    display: flex; flex-direction: column; gap: 8px; padding: 9px;
                    border-radius: 11px; background: rgba(255,255,255,0.035); border: 1px solid rgba(167,139,250,0.28);
                }
                .sp-custom-inputs { display: flex; gap: 6px; }
                .sp-date-input {
                    flex: 1; min-width: 0; height: 34px; padding: 0 10px; border-radius: 999px;
                    border: 1px solid rgba(255,255,255,0.14); background: rgba(10,8,22,0.72);
                    color: #fff; font-size: 12px; font-family: inherit; outline: none; color-scheme: dark;
                }
                .sp-date-input:focus { border-color: #a78bfa; }
                .sp-time-input { flex: 0 0 98px; }
                .sp-prog-grid { display: flex; flex-direction: column; gap: 7px; }
                .sp-prog-lbl { display: flex; flex-direction: column; gap: 3px; font-size: 11px; font-weight: 600; color: rgba(255,255,255,0.62); }
                .sp-select {
                    width: 100%; height: 34px; padding: 0 10px; border-radius: 10px;
                    border: 1px solid rgba(255,255,255,0.14); background: rgba(10,8,22,0.85);
                    color: #fff; font-size: 12.5px; font-family: inherit; outline: none; cursor: pointer;
                }
                .sp-select:focus { border-color: #a78bfa; }
                .sp-prog-summary {
                    font-size: 11.5px; font-weight: 600; color: #c4b5fd;
                    padding: 4px 2px 2px;
                }
                .sp-dot { width: 8px; height: 8px; border-radius: 50%; flex: none; }
                .sp-msg { font-size: 11.5px; color: #6ee7b7; padding: 6px 9px; border-radius: 8px; background: rgba(52,211,153,0.12); border: 1px solid rgba(52,211,153,0.3); }
                .sp-err { font-size: 11.5px; color: #fecaca; padding: 6px 9px; border-radius: 8px; background: rgba(239,68,68,0.14); border: 1px solid rgba(239,68,68,0.35); }
            </style>
            <div class="sp-card">
                <div class="sp-hd">
                    <div class="sp-hd-left">
                        ${(isDateStep && (!statusPopState.standalonePicker || statusPopState.dateStep === "complete" || statusPopState.dateStep === "progress")) || (isScopeStep && !statusPopState.standalonePicker) ? `<button type="button" class="sp-back" data-sp-date-back="1">← Back</button>` : ""}
                        <span class="sp-title">${isScopeStep ? "How much did you watch?" : isDateStep ? (statusPopState.dateStep === "progress" ? `When? (S${String(statusPopState.progressSeason).padStart(2, "0")}E${String(statusPopState.progressEpisode).padStart(2, "0")})` : "When did you watch it?") : "Trakt Status"}</span>
                    </div>
                    <button type="button" class="sp-x" data-sp-close="1" data-close="1">✕</button>
                </div>
                ${standaloneTitle}
                ${isDateStep || isScopeStep ? "" : `<div class="sp-pill">${escapeHtml(statusPopState.loading ? "Checking Trakt…" : st.label)}</div>`}
                ${statusPopState.message ? `<div class="sp-msg">${escapeHtml(statusPopState.message)}</div>` : ""}
                ${statusPopState.error ? `<div class="sp-err">${escapeHtml(statusPopState.error)}</div>` : ""}
                <div class="sp-list">${actionsHtml}</div>
            </div>
        `;

        // Measure unscaled layout size and clamp strictly inside the viewport
        const card = statusPopShadow.querySelector(".sp-card");
        if (card instanceof HTMLElement) {
            const cw = card.offsetWidth || card.getBoundingClientRect().width || popW;
            const ch = card.offsetHeight || card.getBoundingClientRect().height || 240;
            const pad = 14;
            const vw = window.innerWidth;
            const vh = window.innerHeight;
            let x = pt
                ? pt.x
                : rect
                  ? rect.left + rect.width / 2 - cw / 2
                  : (vw - cw) / 2;
            let y;
            if (pt) {
                y = pt.y + ch + pad <= vh ? pt.y : pt.y - ch;
            } else if (rect) {
                y = rect.top - ch - 10 >= pad ? rect.top - ch - 10 : rect.bottom + 10;
            } else {
                y = (vh - ch) / 2;
            }
            x = Math.max(pad, Math.min(vw - cw - pad, x));
            y = Math.max(pad, Math.min(vh - ch - pad, y));
            card.style.left = `${Math.round(x)}px`;
            card.style.top = `${Math.round(y)}px`;
        }
    }

    async function openDetailStatusPopover(route, anchorBtn) {
        ensureStatusPopoverHost();
        statusPopState.open = true;
        statusPopState.route = route;
        statusPopState.imdb = route.imdb || "";
        statusPopState.rawId = route.rawId || route.imdb || "";
        statusPopState.anchorEl = anchorBtn;
        statusPopState.anchorRect = anchorBtn.getBoundingClientRect();
        statusPopState.busy = statusMutationsInFlight.get(getStatusMutKey(route.type, statusPopState.imdb, statusPopState.rawId)) || "";
        statusPopState.message = "";
        statusPopState.error = "";
        statusPopState.dateStep = "";
        statusPopState.customDateOpen = false;
        statusPopState.standalonePicker = false;
        statusPopState.anchorPoint = null;
        statusPopState.posterMeta = null;
        statusPopState.loading = isTraktConnected();
        statusPopHost.classList.add("is-open");
        renderDetailStatusPopover();

        if (!statusPopState.imdb && isTraktConnected()) {
            const resolved = await resolveDetailTraktId(route).catch(() => "");
            if (resolved) statusPopState.imdb = resolved;
        }
        if (statusPopState.imdb && isTraktConnected()) {
            await fetchLiveTraktTitleStatus(statusPopState.imdb, route.type, true);
        }
        statusPopState.loading = false;
        if (statusPopState.open) {
            renderDetailStatusPopover();
            syncDetailStatusButton();
        }
    }

    async function loadSeasonsIntoStatusPopover() {
        const imdb = statusPopState.imdb;
        const rawId = statusPopState.rawId || imdb;
        const routeSnap = statusPopState.route;
        if (!imdb && !rawId) return;
        statusPopState.seasonsLoading = true;
        renderDetailStatusPopover();
        try {
            let resolvedImdb = imdb;
            if (!resolvedImdb && routeSnap) {
                resolvedImdb = await resolveDetailTraktId({
                    type: "series",
                    rawId,
                    imdb: "",
                    tmdbId: routeSnap.tmdbId || "",
                    title: statusPopState.posterMeta?.title || "",
                }).catch(() => "");
                if (resolvedImdb && statusPopState.open) statusPopState.imdb = resolvedImdb;
            }
            const seasons = await fetchShowSeasonsForPicker(resolvedImdb || "", rawId);
            if (!statusPopState.open) return;
            statusPopState.seasonsList = seasons;
            if (seasons.length) {
                statusPopState.progressSeason = seasons[0].number;
                statusPopState.progressEpisode = seasons[0].episodes[seasons[0].episodes.length - 1]?.number || 1;
            }
        } finally {
            statusPopState.seasonsLoading = false;
            if (statusPopState.open) renderDetailStatusPopover();
        }
    }

    // Bridge for iMBerio Right-Click Poster Menu & Native Eye Button -> Trakt + Stremio Watch Date Picker
    window.TVTimeCalendarTraktDatePicker = {
        isConnected: () => isTraktConnected(),
        isTitleWatched: (imdb, type) => {
            if (!imdb || !isTraktConnected()) return false;
            const st = getCachedTraktTitleStatus(imdb, type === "movie" ? "movie" : "series");
            return Boolean(st.watched || st.kind === "done");
        },
        openWatchPicker: (opts) => {
            if (!opts || (!opts.imdb && !opts.rawId) || !isTraktConnected()) return false;
            const mediaType = opts.type === "movie" ? "movie" : "series";
            const rawId = String(opts.rawId || opts.imdb || "").trim();
            const imdb = String(opts.imdb || (/^tt\d+$/i.test(rawId) ? rawId : "")).trim();
            const tmdbMatch = rawId.match(/^tmdb:(\d+)$/i);
            ensureStatusPopoverHost();
            statusPopState.open = true;
            statusPopState.route = {
                key: `${mediaType}:${rawId}`,
                type: mediaType,
                rawId,
                imdb,
                tmdbId: tmdbMatch ? tmdbMatch[1] : "",
            };
            statusPopState.imdb = imdb;
            statusPopState.rawId = rawId;
            if (opts.anchorEl instanceof HTMLElement && opts.anchorEl.isConnected) {
                statusPopState.anchorEl = opts.anchorEl;
                statusPopState.anchorRect = opts.anchorEl.getBoundingClientRect();
                statusPopState.anchorPoint = null;
            } else {
                statusPopState.anchorEl = null;
                statusPopState.anchorRect = null;
                statusPopState.anchorPoint = {
                    x: Number.isFinite(opts.x) ? opts.x : window.innerWidth / 2 - 157,
                    y: Number.isFinite(opts.y) ? opts.y : window.innerHeight / 2 - 140,
                };
            }
            statusPopState.posterMeta = {
                title: String(opts.title || ""),
                poster: String(opts.poster || ""),
                rawId,
            };
            statusPopState.standalonePicker = true;
            statusPopState.dateStep = mediaType === "movie" ? "movie-watch" : "series-scope";
            statusPopState.seasonsList = [];
            statusPopState.seasonsLoading = false;
            statusPopState.progressOpen = false;
            statusPopState.progressSeason = 1;
            statusPopState.progressEpisode = 1;
            statusPopState.customDateOpen = false;
            statusPopState.customDateVal = toLocalYMD(new Date());
            statusPopState.busy = statusMutationsInFlight.get(getStatusMutKey(mediaType, imdb, rawId)) || "";
            statusPopState.message = "";
            statusPopState.error = "";
            statusPopState.loading = false;
            statusPopHost.classList.add("is-open");
            if (mediaType === "series") {
                void loadSeasonsIntoStatusPopover();
            } else {
                renderDetailStatusPopover();
            }
            return true;
        },
        unwatchTitle: async (opts) => {
            if (!opts || (!opts.imdb && !opts.rawId) || !isTraktConnected()) return false;
            const mediaType = opts.type === "movie" ? "movie" : "series";
            const rawId = String(opts.rawId || opts.imdb || "").trim();
            const metaHint = { title: String(opts.title || ""), poster: String(opts.poster || ""), rawId };
            let imdb = String(opts.imdb || (/^tt\d+$/i.test(rawId) ? rawId : "")).trim();
            const mutKey = getStatusMutKey(mediaType, imdb, rawId);
            if (statusMutationsInFlight.has(mutKey)) return false;
            statusMutationsInFlight.set(mutKey, "unwatch");
            try {
                if (!imdb) {
                    const tmdbMatch = rawId.match(/^tmdb:(\d+)$/i);
                    imdb = await resolveDetailTraktId({
                        type: mediaType,
                        rawId,
                        imdb: "",
                        tmdbId: tmdbMatch ? tmdbMatch[1] : "",
                        title: metaHint.title,
                    }).catch(() => "");
                }
                if (!imdb) {
                    void syncStremioWatchedState(rawId, mediaType, false, metaHint);
                    return true;
                }
                if (mediaType === "movie") {
                    await traktToggleMovieWatched(imdb, false, "now", metaHint);
                } else {
                    await traktMarkShowUnwatched(imdb, metaHint);
                }
                return true;
            } finally {
                statusMutationsInFlight.delete(mutKey);
            }
        },
    };

    // Bridge for iMBerio Right-Click Poster Menu -> "Add to Tier" submenu
    window.TVTimeCalendarTierBridge = {
        getTiersForTitle: (imdb, type) => {
            const mediaType = type === "movie" ? "movie" : "series";
            const normImdb = String(imdb || "").trim().toLowerCase();
            return customLists.map((l) => {
                const items = Array.isArray(l.items) ? l.items : [];
                const hasItem = Boolean(
                    normImdb && items.some((x) => String(x.imdb || "").toLowerCase() === normImdb && x.type === mediaType)
                );
                return {
                    id: l.id,
                    name: l.name,
                    kind: l.kind === "tier" ? "tier" : "custom",
                    tier: l.tier || "",
                    color: l.color || "#8b5cf6",
                    count: items.length,
                    hasItem,
                };
            });
        },
        createDefaultTiers: (imdb, type) => {
            const presets = ["S", "A", "B", "C"];
            let added = 0;
            for (const tier of presets) {
                if (customLists.some((l) => l.kind === "tier" && l.tier === tier)) continue;
                customLists.push({
                    id: `lst_${Date.now()}_${tier.toLowerCase()}_${Math.random().toString(36).slice(2, 5)}`,
                    name: `${tier}-Tier`,
                    kind: "tier",
                    tier,
                    color: TIER_COLORS[tier] || "#8b5cf6",
                    items: [],
                });
                added++;
            }
            if (added > 0) {
                saveCustomLists();
                render();
            }
            return window.TVTimeCalendarTierBridge.getTiersForTitle(imdb, type);
        },
        toggleItemInTier: async (opts) => {
            if (!opts || !opts.listId) return { ok: false, error: "Missing tier list" };
            const list = customLists.find((l) => l.id === opts.listId);
            if (!list) return { ok: false, error: "Tier list not found" };
            const mediaType = opts.type === "movie" ? "movie" : "series";
            const rawId = String(opts.rawId || opts.imdb || "").trim();
            let imdb = String(opts.imdb || (/^tt\d+$/i.test(rawId) ? rawId : "")).trim().toLowerCase();

            if (!/^tt\d+$/i.test(imdb)) {
                const tmdbMatch = rawId.match(/^tmdb:(\d+)$/i);
                if (isTraktConnected()) {
                    const resolved = await resolveDetailTraktId({
                        type: mediaType,
                        rawId,
                        imdb: "",
                        tmdbId: tmdbMatch ? tmdbMatch[1] : "",
                        title: String(opts.title || ""),
                    }).catch(() => "");
                    if (/^tt\d+$/i.test(resolved)) imdb = resolved.toLowerCase();
                }
                if (!/^tt\d+$/i.test(imdb) && opts.title) {
                    try {
                        const r = await fetch(
                            `https://v3-cinemeta.strem.io/catalog/${mediaType}/top/search=${encodeURIComponent(String(opts.title))}.json`
                        );
                        if (r.ok) {
                            const j = await r.json();
                            const hit = Array.isArray(j?.metas) ? j.metas.find((m) => m && /^tt\d+$/i.test(String(m.id || ""))) : null;
                            if (hit?.id) imdb = String(hit.id).toLowerCase();
                        }
                    } catch {}
                }
            }
            if (!/^tt\d+$/i.test(imdb)) {
                return { ok: false, error: "Could not match IMDb ID for this title" };
            }

            if (!Array.isArray(list.items)) list.items = [];
            const existingIdx = list.items.findIndex(
                (x) => String(x.imdb || "").toLowerCase() === imdb && x.type === mediaType
            );
            let added = false;
            if (existingIdx !== -1) {
                list.items.splice(existingIdx, 1);
                added = false;
            } else {
                const poster =
                    typeof opts.poster === "string" && /^https?:\/\//i.test(opts.poster)
                        ? opts.poster.slice(0, 320)
                        : `https://images.metahub.space/poster/small/${imdb}/img`;
                const inferredCat = getTierItemCategory({ imdb, type: mediaType });
                list.items.push({
                    imdb,
                    type: mediaType,
                    category: inferredCat === "anime" || inferredCat === "cartoon" ? inferredCat : "",
                    title: String(opts.title || imdb).slice(0, 120),
                    year: "",
                    poster,
                });
                added = true;
                void hydrateMissingTierCategories([list], false);
            }
            saveCustomLists();
            render();
            return {
                ok: true,
                added,
                imdb,
                listId: list.id,
                listName: list.name,
                tier: list.tier || "",
                count: list.items.length,
            };
        },
    };

    // Unified One-Button Interception for Stremio's Native "Mark as watched" triggers:
    // 1. Native Eye ToggleButton on Detail pages & Discover MetaPreview pane
    // 2. Native 3-dot ActionMenu "Mark as watched" / "Mark as unwatched" menuitem on posters
    let nativeWatchedInterceptBound = false;
    let lastTouchedMetaCard = null;

    function toElement(target) {
        if (target instanceof Element) return target;
        if (target instanceof Node) return target.parentElement;
        return null;
    }

    function extractCardInfoFromMetaItem(container) {
        if (!(container instanceof Element)) return null;
        const link = container.querySelector('a[href*="#/detail/"], a[href*="#/metadetails/"]');
        const href = link ? link.getAttribute("href") || "" : "";
        const hashIdx = href.indexOf("#/");
        const hashPart = hashIdx >= 0 ? href.slice(hashIdx) : href;
        const m = hashPart.match(/^#\/(?:detail|metadetails)\/(movie|series)\/([^/?#]+)/i);
        if (!m || !m[1] || !m[2]) return null;
        const type = m[1].toLowerCase() === "series" ? "series" : "movie";
        let rawId = m[2];
        try { rawId = decodeURIComponent(rawId); } catch {}
        const imdbMatch = rawId.match(/(tt\d{6,9})/i);
        const img = container.querySelector("img");
        const titleEl = container.querySelector('[class*="title-label-"], [class*="title-bar-"], [class*="name-"]');
        const title = (
            titleEl?.textContent ||
            link?.getAttribute("title") ||
            container.getAttribute("title") ||
            img?.getAttribute("alt") ||
            ""
        ).trim();
        return {
            type,
            rawId,
            imdb: imdbMatch ? imdbMatch[1].toLowerCase() : "",
            title,
            poster: img?.src || "",
        };
    }

    function findNativeWatchedToggleButton(target) {
        const el = toElement(target);
        if (!el) return null;
        if (
            el.closest(
                "#tvtc-host, #tvtc-status-popover-host, #tvtc-detail-modal-host, #imberio-poster-ctx-menu, #enhanced, .tvtc-detail-pill-group"
            )
        ) {
            return null;
        }
        const btn = el.closest('[aria-pressed][class*="toggle-button-"], [role="group"] > [aria-pressed]');
        if (!(btn instanceof HTMLElement)) return null;
        const lbl = (
            btn.getAttribute("aria-label") ||
            btn.getAttribute("data-orig-title") ||
            btn.getAttribute("title") ||
            ""
        ).trim();
        if (/^mark\s+as\s+(un)?watched$/i.test(lbl)) return btn;
        // Locale-independent fallback matching Stremio ToggleButton pair [library, watched]
        const group = btn.parentElement;
        if (group && group.getAttribute("role") === "group" && !group.classList.contains("tvtc-detail-pill-group")) {
            const toggles = Array.from(group.children).filter(
                (ch) => ch instanceof HTMLElement && ch.matches('[class*="toggle-button-"][aria-pressed]')
            );
            if (toggles.length === 2 && toggles[1] === btn) return btn;
        }
        return null;
    }

    function findNativeActionMenuWatchedItem(target) {
        const el = toElement(target);
        if (!el) return null;
        if (el.closest("#tvtc-host, #tvtc-status-popover-host, #tvtc-detail-modal-host, #imberio-poster-ctx-menu, #enhanced")) {
            return null;
        }
        const item = el.closest('[role="menuitem"][data-value="watched"]');
        if (!(item instanceof HTMLElement)) return null;
        return item;
    }

    function extractTargetForNativeWatchedButton(btn) {
        // 1. Discover / Board MetaPreview panel
        const preview = btn.closest('[class*="meta-preview-"]');
        if (preview) {
            const showLink = preview.querySelector('a[href*="#/detail/"], a[href*="#/metadetails/"]');
            const href = showLink ? showLink.getAttribute("href") || "" : "";
            const hashIdx = href.indexOf("#/");
            const hashPart = hashIdx >= 0 ? href.slice(hashIdx) : href;
            const m = hashPart.match(/^#\/(?:detail|metadetails)\/(movie|series)\/([^/?#]+)/i);
            if (m && m[1] && m[2]) {
                const type = m[1].toLowerCase() === "series" ? "series" : "movie";
                let rawId = m[2];
                try { rawId = decodeURIComponent(rawId); } catch {}
                const imdbMatch = rawId.match(/(tt\d{6,9})/i);
                const logoEl = preview.querySelector('img[class*="logo-"], [class*="logo-"] img');
                const titleEl = preview.querySelector('[class*="name-"], [class*="title-"]');
                const title = (logoEl?.getAttribute("alt") || titleEl?.textContent || "").trim();
                return { type, rawId, imdb: imdbMatch ? imdbMatch[1].toLowerCase() : "", title, poster: "" };
            }
        }
        // 2. Detail page
        const route = parseDetailRoute();
        if (route) {
            const logoEl = document.querySelector('[class*="hero-"] img[alt], [class*="logo-"] img[alt], img[class*="logo-"][alt]');
            const docTitle = String(document.title || "").replace(/\s*[-–|·]\s*(Stremio|iMBerio).*$/i, "").trim();
            const title = (logoEl?.getAttribute("alt") || docTitle || "").trim();
            return { type: route.type, rawId: route.rawId, imdb: route.imdb, title, poster: "" };
        }
        return null;
    }

    function bindNativeWatchedButtonIntercept() {
        if (nativeWatchedInterceptBound) return;
        nativeWatchedInterceptBound = true;

        const trackCard = (e) => {
            if (!alive) return;
            const el = toElement(e.target);
            const card = el ? el.closest('[class*="meta-item-container-"]') : null;
            if (card) lastTouchedMetaCard = card;
        };
        onGlobal(document, "mousedown", trackCard, true);
        onGlobal(document, "contextmenu", trackCard, true);
        onGlobal(document, "focusin", trackCard, true);

        const triggerUnwatchBoth = (info) => {
            closeDetailStatusPopover();
            const titlePrefix = info.title ? `${info.title} · ` : "";
            showGlobalTraktToast(`${titlePrefix}Removing from Trakt & Stremio…`, "info", 2000);
            void window.TVTimeCalendarTraktDatePicker
                .unwatchTitle({
                    imdb: info.imdb,
                    rawId: info.rawId,
                    type: info.type,
                    title: info.title,
                    poster: info.poster,
                })
                .then(() => {
                    showGlobalTraktToast(`${titlePrefix}Marked unwatched on Trakt & Stremio`, "info", 2600);
                    syncDetailStatusButton();
                })
                .catch((err) => {
                    showGlobalTraktToast(err?.message || "Failed to unmark on Trakt", "error", 3600);
                });
        };

        const handleTrigger = (e) => {
            if (!alive || !isTraktConnected()) return;

            // 1. Native Stremio 3-dot ActionMenu "Mark as watched" / "Mark as unwatched"
            const menuItem = findNativeActionMenuWatchedItem(e.target);
            if (menuItem) {
                let activeCard =
                    document.querySelector('[class*="meta-item-container-"].active') ||
                    (lastTouchedMetaCard && lastTouchedMetaCard.isConnected ? lastTouchedMetaCard : null);
                if (!activeCard) {
                    const menuLabel = (menuItem.closest('[role="menu"]')?.getAttribute("aria-label") || "").trim().toLowerCase();
                    if (menuLabel) {
                        activeCard =
                            Array.from(document.querySelectorAll('[class*="meta-item-container-"]')).find((c) => {
                                const a = c.querySelector('a[href*="#/detail/"], a[href*="#/metadetails/"]');
                                const t = (a?.getAttribute("title") || c.textContent || "").trim().toLowerCase();
                                return t === menuLabel;
                            }) || null;
                    }
                }
                const info = extractCardInfoFromMetaItem(activeCard);
                if (!info || (!info.rawId && !info.imdb)) return;

                e.preventDefault();
                e.stopPropagation();
                if (typeof e.stopImmediatePropagation === "function") e.stopImmediatePropagation();

                const itemText = `${menuItem.getAttribute("title") || ""} ${menuItem.textContent || ""}`;
                const isWatched =
                    /\bunwatched\b/i.test(itemText) ||
                    Boolean(activeCard && activeCard.querySelector('[class*="watched-icon-layer-"]'));

                // Dismiss Stremio's native ActionMenu popup before opening our picker
                document.body?.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, cancelable: true }));

                if (!isWatched) {
                    const mr = menuItem.getBoundingClientRect();
                    const px = typeof e.clientX === "number" && e.clientX > 0 ? e.clientX : mr.left;
                    const py = typeof e.clientY === "number" && e.clientY > 0 ? e.clientY : mr.top;
                    window.TVTimeCalendarTraktDatePicker.openWatchPicker({
                        imdb: info.imdb,
                        rawId: info.rawId,
                        type: info.type,
                        title: info.title,
                        poster: info.poster,
                        x: px,
                        y: py,
                    });
                } else {
                    triggerUnwatchBoth(info);
                }
                return;
            }

            // 2. Native Eye ToggleButton on Detail page or Discover MetaPreview
            const btn = findNativeWatchedToggleButton(e.target);
            if (!btn) return;
            const info = extractTargetForNativeWatchedButton(btn);
            if (!info || (!info.rawId && !info.imdb)) return;

            e.preventDefault();
            e.stopPropagation();
            if (typeof e.stopImmediatePropagation === "function") e.stopImmediatePropagation();
            if (typeof window.__imberioHideTooltip === "function") window.__imberioHideTooltip();

            const isWatched = btn.getAttribute("aria-pressed") === "true";
            if (!isWatched) {
                if (statusPopState.open && statusPopState.anchorEl === btn) {
                    closeDetailStatusPopover();
                    return;
                }
                window.TVTimeCalendarTraktDatePicker.openWatchPicker({
                    imdb: info.imdb,
                    rawId: info.rawId,
                    type: info.type,
                    title: info.title,
                    poster: info.poster,
                    anchorEl: btn,
                });
                return;
            }

            triggerUnwatchBoth(info);
        };

        onGlobal(document, "click", handleTrigger, true);
        onGlobal(
            document,
            "keydown",
            (e) => {
                if (!alive || (e.key !== "Enter" && e.key !== " ")) return;
                handleTrigger(e);
            },
            true
        );
    }

    // Strict Anti-Preview Trakt Completion Scrobbler:
    // Only marks an episode/movie watched on Trakt after >= 85% progress AND real accumulated watch time
    // (at least 4 minutes or 40% of duration), preventing brief stream checks or seeks from falsely tracking.
    const strictScrobble = {
        key: "",
        imdb: "",
        type: "",
        season: 0,
        episode: 0,
        lastTime: -1,
        actualPlayedSec: 0,
        scrobbled: false,
        inFlight: false,
    };

    function resetStrictScrobbleState() {
        strictScrobble.key = "";
        strictScrobble.imdb = "";
        strictScrobble.type = "";
        strictScrobble.season = 0;
        strictScrobble.episode = 0;
        strictScrobble.lastTime = -1;
        strictScrobble.actualPlayedSec = 0;
        strictScrobble.scrobbled = false;
    }

    async function tickStrictTraktScrobbler() {
        const onPlayer = /^#\/player(\/|$)/i.test(location.hash || "");
        if (!alive || !onPlayer || !isTraktConnected()) {
            resetStrictScrobbleState();
            return;
        }
        if (strictScrobble.inFlight) return;
        const vid = document.querySelector("video");
        if (!vid) return;
        const dur = Number(vid.duration || 0);
        const cur = Number(vid.currentTime || 0);
        if (!Number.isFinite(dur) || dur < 180 || !Number.isFinite(cur) || cur < 0) return;

        let imdb = "";
        let type = "";
        let season = 0;
        let episode = 0;
        let mediaTitle = "";
        let mediaYear = 0;
        let corePlaybackRate = 0;
        try {
            const stremioCore = getStremioCoreTransport();
            if (stremioCore && typeof stremioCore.getState === "function") {
                const p = await stremioCore.getState("player").catch(() => null);
                const meta = p?.metaItem?.type === "Ready" ? p.metaItem.content : null;
                const req = p?.selected?.metaRequest?.path || null;
                const rawId = String(meta?.id || req?.id || "");
                if (/^tt\d+$/i.test(rawId)) imdb = rawId;
                type = String(meta?.type || req?.type || "");
                mediaTitle = String(meta?.name || p?.title || "").trim();
                mediaYear = Number(String(meta?.releaseInfo || "").slice(0, 4)) || 0;
                const speedVal = Number(p?.streamState?.playbackSpeed || 0);
                if (Number.isFinite(speedVal) && speedVal > 0) corePlaybackRate = speedVal;
                const vidId = String(p?.selected?.streamRequest?.path?.id || "");
                const m = vidId.match(/^(tt\d+):(\d+):(\d+)$/i);
                if (m) {
                    imdb = m[1];
                    type = "series";
                    season = Number(m[2]);
                    episode = Number(m[3]);
                }
            }
        } catch {}
        if (!imdb || (type !== "movie" && type !== "series")) return;
        if (type === "series" && (season <= 0 || episode <= 0)) return;

        const key = type === "series" ? `${imdb}:${season}:${episode}` : `movie:${imdb}`;
        if (strictScrobble.key !== key) {
            strictScrobble.key = key;
            strictScrobble.imdb = imdb;
            strictScrobble.type = type;
            strictScrobble.season = season;
            strictScrobble.episode = episode;
            strictScrobble.lastTime = cur;
            strictScrobble.actualPlayedSec = 0;
            strictScrobble.scrobbled = false;
            return;
        }

        if (!vid.paused && strictScrobble.lastTime >= 0) {
            const delta = cur - strictScrobble.lastTime;
            const currentPlaybackRate = Math.max(corePlaybackRate, Number(vid.playbackRate || 0), 1);
            const rate = Math.max(1, Math.min(4, currentPlaybackRate || 1));
            const maxDelta = Math.max(6, rate * 2.8);
            // Count genuine contiguous playback scaled for 1x..4x playback speed while rejecting big seeks
            if (delta > 0 && delta <= maxDelta) {
                strictScrobble.actualPlayedSec += delta;
            }
        }
        strictScrobble.lastTime = cur;

        if (strictScrobble.scrobbled) return;
        const progress = (cur / dur) * 100;
        const minRealWatchSec = Math.min(240, dur * 0.4);
        if (progress < 85 || strictScrobble.actualPlayedSec < minRealWatchSec) return;

        strictScrobble.scrobbled = true;
        strictScrobble.inFlight = true;
        try {
            const payload =
                type === "movie"
                    ? { movie: { ids: { imdb } }, progress: Math.min(100, Math.round(progress)) }
                    : { show: { ids: { imdb } }, episode: { season, number: episode }, progress: Math.min(100, Math.round(progress)) };
            await traktFetch("/scrobble/stop", { method: "POST", body: JSON.stringify(payload) });
            const nowIso = new Date().toISOString();
            if (type === "movie") {
                state.watchedMoviesSet.add(imdb);
                const mvObj = state.movies.find((m) => m.imdb === imdb);
                if (mvObj) {
                    mvObj.watched = true;
                    mvObj.plays = Math.max(1, Number(mvObj.plays || 0));
                    mvObj.lastWatchedAt = nowIso;
                }
                const prevCache = detailLiveStatusCache.get(imdb) || {};
                detailLiveStatusCache.set(imdb, {
                    ...prevCache,
                    ts: Date.now(),
                    movieWatched: true,
                });
                void appendLocalHistoryWatchEvent(
                    { type: "movie", imdb, showName: mvObj?.name || mediaTitle || imdb, title: mvObj?.name || mediaTitle || imdb, year: mvObj?.year || mediaYear },
                    true
                );
                void syncStremioWatchedState(imdb, "movie", true);
            } else {
                const epKey = `${imdb}:${season}:${episode}`;
                const wasAlreadyWatched = state.traktWatchedSet.has(epKey);
                state.traktWatchedSet.add(epKey);
                localWatched.add(epKey);
                saveLocalWatched();
                let matchedEp = null;
                for (let i = 0; i < state.episodes.length; i++) {
                    const epItem = state.episodes[i];
                    if (epItem && epItem.imdb === imdb && Number(epItem.season) === season && Number(epItem.episode) === episode) {
                        epItem.watched = true;
                        if (!matchedEp) matchedEp = epItem;
                    }
                }
                const showObj = state.shows.find((x) => x.imdb === imdb);
                if (showObj) {
                    showObj.dropped = false;
                    if (!wasAlreadyWatched) {
                        const nextWatched = Number(showObj.watchedEpisodes || 0) + 1;
                        const airedCount = Number(showObj.airedEpisodes || 0);
                        showObj.watchedEpisodes = airedCount > 0 ? Math.min(airedCount, nextWatched) : nextWatched;
                    }
                }
                const prevCache = detailLiveStatusCache.get(imdb) || {};
                const baseWatched = Number(prevCache.watched ?? showObj?.watchedEpisodes ?? 0);
                const nextCacheWatched = wasAlreadyWatched ? baseWatched : Math.max(Number(showObj?.watchedEpisodes || 0), baseWatched + 1);
                const nextCacheAired = Math.max(Number(prevCache.aired || 0), Number(showObj?.airedEpisodes || 0), nextCacheWatched);
                detailLiveStatusCache.set(imdb, {
                    ...prevCache,
                    ts: Date.now(),
                    dropped: false,
                    watched: nextCacheWatched,
                    aired: nextCacheAired,
                    completed: nextCacheAired > 0 && nextCacheWatched >= nextCacheAired,
                });
                void appendLocalHistoryWatchEvent(
                    {
                        type: "series",
                        imdb,
                        season,
                        episode,
                        showName: showObj?.name || matchedEp?.showName || mediaTitle || imdb,
                        episodeTitle: matchedEp?.episodeTitle || "",
                    },
                    true
                );
            }
            notifySnapshotUpdated();
            syncDetailStatusButton();
            if (isCalendarRoute()) render();
            addTimeout(() => void refreshBackgroundStreakFromTrakt(), 2500);
        } catch (err) {
            strictScrobble.scrobbled = false;
            console.warn("[TVTimeCalendar] Strict Trakt scrobble failed:", err);
        } finally {
            strictScrobble.inFlight = false;
        }
    }

    function syncDetailStatusButton() {
        const route = parseDetailRoute();
        if (!route) {
            if (statusPopState.open && !statusPopState.standalonePicker) closeDetailStatusPopover();
            return;
        }
        if (statusPopState.open && !statusPopState.standalonePicker && statusPopState.route && statusPopState.route.key !== route.key) {
            closeDetailStatusPopover();
        }
        const bar = findActiveDetailActionsBar();
        if (!bar) return;

        ensureFallbackNativeTooltip();
        const pillGroup = ensureDetailTraktPillGroup(bar);

        const st = getCachedTraktTitleStatus(route.imdb, route.type);
        const dotCls = st.kind === "done" ? "is-done" : st.kind === "watching" ? "is-watching" : st.kind === "watchlist" ? "is-watchlist" : st.kind === "dropped" ? "is-dropped" : "";
        const tipLabel = `Trakt · ${st.label}`;
        let btn = pillGroup.querySelector(".tvtc-detail-status-btn");
        if (btn) {
            const dot = btn.querySelector(".tvtc-status-indicator");
            if (dot) dot.className = `tvtc-status-indicator ${dotCls}`;
            if (btn.getAttribute("data-imberio-tooltip") !== tipLabel) {
                btn.setAttribute("data-imberio-tooltip", tipLabel);
                if (typeof window.__imberioRefreshTooltip === "function") window.__imberioRefreshTooltip(btn);
            }
            return;
        }

        // Remove any legacy standalone button outside the merged pill group
        bar.container.querySelectorAll(":scope > .tvtc-detail-status-btn").forEach((el) => el.remove());

        btn = document.createElement("button");
        btn.type = "button";
        btn.className = "tvtc-detail-pill-item tvtc-detail-status-btn";
        btn.setAttribute("aria-label", "Trakt Status");
        btn.setAttribute("data-imberio-tooltip", tipLabel);
        btn.innerHTML = `
            ${STATUS_BTN_ICON}
            <span class="tvtc-status-indicator ${dotCls}"></span>
        `;

        const triggerStatus = (e) => {
            e.preventDefault();
            e.stopPropagation();
            if (typeof window.__imberioHideTooltip === "function") window.__imberioHideTooltip();
            const cur = parseDetailRoute();
            if (!cur) return;
            if (statusPopState.open) closeDetailStatusPopover();
            else void openDetailStatusPopover(cur, btn);
        };
        btn.addEventListener("click", triggerStatus);

        pillGroup.appendChild(btn);

        if (route.imdb && isTraktConnected() && !detailLiveStatusCache.has(route.imdb)) {
            void fetchLiveTraktTitleStatus(route.imdb, route.type, false).then(() => syncDetailStatusButton());
        }
    }

    function readSelectedSeasonFromDOM() {
        const pickers = Array.from(document.querySelectorAll('[class*="season-"], [class*="picker-"], [class*="select-"]'));
        for (const el of pickers) {
            if (!isElementVisible(el)) continue;
            const txt = (el.textContent || "").trim();
            if (/^specials$/i.test(txt)) return 0;
            const m = txt.match(/\bSeason\s+(\d+)\b/i);
            if (m) return Number(m[1]);
        }
        return 1;
    }

    function extractEpisodeMetaFromRow(videoEl) {
        // 1. Read exact live video props from React Fiber (100% accurate across seasons, anime, specials)
        const fiberKey = Object.keys(videoEl).find((k) => k.startsWith("__reactFiber$") || k.startsWith("__reactInternalInstance$"));
        if (fiberKey) {
            let fiber = videoEl[fiberKey];
            for (let i = 0; i < 12 && fiber; i++) {
                const v = fiber.memoizedProps?.video;
                if (v && (typeof v.episode === "number" || typeof v.season === "number")) {
                    return {
                        season: Number(v.season ?? 1),
                        episode: Number(v.episode ?? 0),
                        epTitle: String(v.title || ""),
                        epThumb: String(v.thumbnail || ""),
                    };
                }
                fiber = fiber.return;
            }
        }

        // 2. Fallback: parse DOM title ("8. Rule Number One") + SeasonPicker text
        const titleEl = videoEl.querySelector('[class*="title-"]');
        const rawTitle = (titleEl?.textContent || videoEl.getAttribute("title") || "").trim();
        const m = rawTitle.match(/^(\d+)\.\s*(.*)$/);
        const episode = m ? Number(m[1]) : 0;
        const epTitle = m ? m[2].trim() : rawTitle;
        const season = readSelectedSeasonFromDOM();
        const img = videoEl.querySelector('[class*="thumbnail-"] img');
        const epThumb = img?.src || "";
        return { season, episode, epTitle, epThumb };
    }

    function syncEpisodeRowCommentsButtons() {
        const route = parseDetailRoute();
        if (!route || route.type !== "series") return;

        const videoEls = Array.from(document.querySelectorAll('div[class*="row-"] [class*="video-"]'));
        for (const videoEl of videoEls) {
            if (!isElementVisible(videoEl)) continue;

            const epMeta = extractEpisodeMetaFromRow(videoEl);
            if (!epMeta.episode || epMeta.episode <= 0) continue;

            // Remove any legacy button inside thumbnail if present
            const oldThumbBtn = videoEl.querySelector('[class*="thumbnail-"] .tvtc-ep-comments-btn');
            if (oldThumbBtn) oldThumbBtn.remove();

            let btn = videoEl.querySelector(':scope > .tvtc-ep-comments-btn');
            if (!btn) {
                btn = document.createElement("div");
                btn.className = "tvtc-ep-comments-btn";
                btn.setAttribute("role", "button");
                btn.setAttribute("tabindex", "0");
                btn.setAttribute("aria-label", "Episode Comments");
                btn.innerHTML = ICONS.commentsLip;

                const stopOnly = (e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    if (typeof e.stopImmediatePropagation === "function") e.stopImmediatePropagation();
                };
                btn.addEventListener("pointerdown", stopOnly);
                btn.addEventListener("mousedown", stopOnly);
                btn.addEventListener("click", (e) => {
                    stopOnly(e);
                    const curRoute = parseDetailRoute();
                    if (!curRoute) return;
                    const hostVideo = btn.closest('[class*="video-"]') || videoEl;
                    const liveMeta = extractEpisodeMetaFromRow(hostVideo);
                    const season = Number(liveMeta.episode > 0 ? liveMeta.season : btn.dataset.season || 1);
                    const episode = Number(liveMeta.episode > 0 ? liveMeta.episode : btn.dataset.episode || 0);
                    if (!episode) return;
                    openDetailCommentsModal(
                        {
                            ...curRoute,
                            season,
                            episode,
                            epTitle: liveMeta.epTitle || btn.dataset.epTitle || "",
                            epThumb: liveMeta.epThumb || btn.dataset.epThumb || "",
                        },
                        "episode"
                    );
                });
                btn.addEventListener("keydown", (e) => {
                    if (e.key === "Enter" || e.key === " ") {
                        stopOnly(e);
                        btn.click();
                    }
                });
                videoEl.appendChild(btn);
            }

            btn.dataset.season = String(epMeta.season);
            btn.dataset.episode = String(epMeta.episode);
            btn.dataset.epTitle = epMeta.epTitle;
            btn.dataset.epThumb = epMeta.epThumb;
            btn.title = `Comments · S${pad2(epMeta.season)}E${pad2(epMeta.episode)}`;
        }
    }

    onGlobal(window, "keydown", (e) => {
        if (!alive || e.key !== "Escape") return;
        if (statusPopState.open) {
            closeDetailStatusPopover();
            return;
        }
        if (!detailState.open) return;
        const lb = detailModalShadow?.querySelector(".dm-lightbox");
        if (lb) {
            lb.remove();
            return;
        }
        closeDetailCommentsModal();
    });

    // -------------------- Mounting into Stremio's Calendar Route --------------------
    function isCalendarRoute() {
        return /^#\/calendar(\/|$|\?)/i.test(location.hash || "");
    }

    function findActiveCalendarContentContainer() {
        const roots = Array.from(document.querySelectorAll('div[class*="calendar-"][class*="main-nav-bars-container-"]'));
        for (let i = roots.length - 1; i >= 0; i--) {
            const root = roots[i];
            const style = window.getComputedStyle(root);
            if (style.display === "none" || style.visibility === "hidden") continue;
            const content = root.querySelector(':scope > div[class*="nav-content-container-"]');
            if (content) return content;
        }
        return null;
    }

    function startCountdownTicker() {
        if (state.countdownTimer) return;
        state.countdownTimer = setInterval(() => {
            if (!shadowRoot || !isCalendarRoute()) return;
            const el = shadowRoot.querySelector("[data-live-countdown]");
            if (!el) return;
            const ts = Number(el.getAttribute("data-live-countdown"));
            if (!ts) return;
            el.textContent = formatCountdown(new Date(ts));
        }, 30000);
    }

    let lastKnownCalendarScroll = null;
    let pendingCalendarScrollRestore = null;

    function captureCalendarScrollSnapshot() {
        if (!shadowRoot) return;
        const wrap = shadowRoot.querySelector(".wrap");
        const wrapTop = wrap ? Math.round(wrap.scrollTop || 0) : 0;
        const hostTop = hostEl ? Math.round(hostEl.scrollTop || 0) : 0;
        const tierScrolls = Array.from(shadowRoot.querySelectorAll(".clist-strip")).map((el) =>
            Math.round(el.scrollLeft || 0)
        );
        lastKnownCalendarScroll = { wrapTop, hostTop, tierScrolls };
    }

    function applyCalendarScrollRestore(snap) {
        if (!snap || !shadowRoot) return;
        let cancelled = false;
        const cancel = () => { cancelled = true; };
        shadowRoot.addEventListener("wheel", cancel, { once: true, passive: true });
        shadowRoot.addEventListener("pointerdown", cancel, { once: true, passive: true });
        const run = () => {
            if (cancelled || !shadowRoot || !isCalendarRoute()) return;
            const wrap = shadowRoot.querySelector(".wrap");
            if (wrap && snap.wrapTop > 0) wrap.scrollTop = snap.wrapTop;
            if (hostEl && snap.hostTop > 0) hostEl.scrollTop = snap.hostTop;
            if (Array.isArray(snap.tierScrolls) && snap.tierScrolls.length) {
                const strips = shadowRoot.querySelectorAll(".clist-strip");
                strips.forEach((el, idx) => {
                    const left = snap.tierScrolls[idx];
                    if (typeof left === "number" && left > 0) el.scrollLeft = left;
                });
            }
        };
        run();
        requestAnimationFrame(() => {
            run();
            requestAnimationFrame(run);
        });
        addTimeout(run, 140);
    }

    function syncCalendarMount() {
        ensureGlobalStyle();
        const onCalendar = isCalendarRoute();

        if (!onCalendar) {
            // Keep TVTimeCalendar live & intact behind PopupPanels (Settings/Addons/Plugins) so it never
            // resets to Stremio's old native calendar or loses the active Stats/My Shows tab!
            const popupModalOpen =
                document.documentElement.classList.contains("imberio-route-modal-active") ||
                document.documentElement.classList.contains("imberio-rm-finishing");
            if (popupModalOpen && hostEl && hostEl.isConnected && currentContainer && currentContainer.classList.contains("tvtc-active")) {
                return;
            }
            const isDrillDown = /^#\/(?:detail|metadetails|player)(?:\/|$)/i.test(location.hash || "");
            if (isDrillDown) {
                // Preserve friendView, active sub-tab, and exact scroll position when drilling into Details/Player
                // so clicking Back lands right back on the friend's profile / tier list / scroll position!
                if (lastKnownCalendarScroll) {
                    pendingCalendarScrollRestore = lastKnownCalendarScroll;
                }
            } else {
                state.friendView = null;
                state.heroInsightsExpanded = false;
                pendingCalendarScrollRestore = null;
                lastKnownCalendarScroll = null;
            }
            if (currentContainer) currentContainer.classList.remove("tvtc-active");
            if (hostEl && hostEl.parentElement) hostEl.style.display = "none";
            return;
        }

        const container = findActiveCalendarContentContainer();
        if (!container) return;

        if (!hostEl) {
            hostEl = document.createElement("div");
            hostEl.id = "tvtc-host";
            shadowRoot = hostEl.attachShadow({ mode: "open" });
            bindShadowEvents();
            bindTooltipSuppression(shadowRoot);
        }

        if (currentContainer && currentContainer !== container) {
            currentContainer.classList.remove("tvtc-active");
        }
        currentContainer = container;
        container.classList.add("tvtc-active");
        hostEl.style.display = "block";

        if (hostEl.parentElement !== container) {
            container.appendChild(hostEl);
        }

        startCountdownTicker();
        render();
        if (pendingCalendarScrollRestore) {
            const snap = pendingCalendarScrollRestore;
            pendingCalendarScrollRestore = null;
            applyCalendarScrollRestore(snap);
        }
        if (!state.friendView) {
            loadCalendarData(false);
        }
    }

    // -------------------- Top-Right Navbar Fire Streak Badge --------------------
    const STREAK_BADGE_CLASS = "tvtc-streak-badge";
    const STREAK_FLAME_SVG = `<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path fill="currentColor" d="M12.7 2.2c.3 2.5-.6 4.4-2.1 5.9-1.1 1.1-2.1 2.2-2.2 3.8-.8-.6-1.3-1.5-1.5-2.6C5 11.1 4 13.4 4 15.6 4 19.6 7.5 22 12 22s8-2.8 8-7.2c0-4.3-2.9-8.8-7.3-12.6zm-.7 16.9c-2 0-3.5-1.3-3.5-3.2 0-1.3.7-2.4 1.8-3.3.2 1.1.9 1.9 1.9 2.2.3-1.4 1.1-2.6 2.1-3.5.9 1.3 1.4 2.8 1.4 4.3 0 2.1-1.6 3.5-3.7 3.5z"/></svg>`;
    let wasOnPlayerRoute = /^#\/player(\/|$)/i.test(location.hash || "");
    let playerLeaveSyncTimer = null;

    function findAllFullscreenNavTargets() {
        const navbars = Array.from(document.querySelectorAll('[class*="horizontal-nav-bar-container-"]'));
        const targets = [];
        for (let i = navbars.length - 1; i >= 0; i--) {
            const nav = navbars[i];
            const btns = nav.querySelector('[class*="buttons-container-"]');
            if (!btns) continue;
            const fsBtn =
                btns.querySelector(
                    '[title="Enter fullscreen mode"], [title="Exit fullscreen mode"], [data-orig-title="Enter fullscreen mode"], [data-orig-title="Exit fullscreen mode"], [aria-label="Enter fullscreen mode"], [aria-label="Exit fullscreen mode"]'
                ) ||
                btns.querySelector(':scope > [class*="button-container-"]:has(svg path[d^="M406.5 311.9v95.8h-95"])') ||
                btns.querySelector(':scope > [class*="button-container-"]:has(svg path[d^="M310.7 407.7v-95.8h95"])');
            if (fsBtn && fsBtn.parentElement === btns) {
                targets.push({ container: btns, fsBtn });
            }
        }
        return targets;
    }

    const TOOLTIP_SUPPRESS_SELECTOR =
        'a[title], button[title], [role="button"][title], [class*="button-container"][title], [class*="nav-tab-button"][title], [class*="icon-"][title], .btn[title], .circle-btn[title], .icon-sq[title], .toggle-btn[title], .view-seg-btn[title]';
    const TVTC_LIGHT_TOOLTIP_SCOPE_SELECTOR =
        '#tvtc-host, #tvtc-status-popover-host, #tvtc-detail-modal-host, .tvtc-detail-pill-group, .tvtc-streak-badge, .tvtc-ep-comments-btn, [class*="tvtc-"]';

    function isTvtcScopedTooltipTarget(el, inOwnShadow) {
        if (inOwnShadow) return el.matches(TOOLTIP_SUPPRESS_SELECTOR);
        if (el.hasAttribute("data-imberio-tooltip")) return true;
        if (el.id && el.id.startsWith("tvtc-")) return true;
        if (typeof el.className === "string" && /\btvtc-/.test(el.className)) return true;
        return Boolean(el.closest(TVTC_LIGHT_TOOLTIP_SCOPE_SELECTOR));
    }

    function stripHoverTooltipFromTarget(event) {
        if (!alive) return;
        const inOwnShadow = Boolean(shadowRoot && event.currentTarget === shadowRoot);
        let el = event.target instanceof Element ? event.target : null;
        for (let depth = 0; depth < 6 && el; depth++, el = el.parentElement) {
            if (el.hasAttribute("title") && isTvtcScopedTooltipTarget(el, inOwnShadow)) {
                const t = el.getAttribute("title") || "";
                if (t) {
                    el.setAttribute("data-orig-title", t);
                    if (!el.hasAttribute("aria-label")) el.setAttribute("aria-label", t);
                }
                el.removeAttribute("title");
            }
        }
    }

    let globalTooltipSuppressBound = false;
    function bindTooltipSuppression(root) {
        if (!root) return;
        if (root === document) {
            onGlobal(document, "pointerover", stripHoverTooltipFromTarget, { capture: true, passive: true });
            onGlobal(document, "mouseover", stripHoverTooltipFromTarget, { capture: true, passive: true });
        } else {
            root.addEventListener("pointerover", stripHoverTooltipFromTarget, { capture: true, passive: true });
            root.addEventListener("mouseover", stripHoverTooltipFromTarget, { capture: true, passive: true });
        }
    }

    function syncNavbarStreakBadge() {
        ensureGlobalStyle();
        const onPlayer = /^#\/player(\/|$)/i.test(location.hash || "");
        // Validate live streak against today/yesterday so missing a full day immediately removes badge
        const now = new Date();
        const todayYmd = toLocalYMD(now);
        const yestYmd = toLocalYMD(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1, 12));
        const activeCount =
            isTraktConnected() &&
            liveStreakData.count >= 1 &&
            (liveStreakData.lastWatchedYmd === todayYmd || liveStreakData.lastWatchedYmd === yestYmd)
                ? liveStreakData.count
                : 0;

        if (onPlayer || activeCount < 1) {
            document.querySelectorAll(`.${STREAK_BADGE_CLASS}`).forEach((el) => el.remove());
            return;
        }

        const targets = findAllFullscreenNavTargets();
        if (targets.length === 0) return;

        const atRisk = activeCount >= 1 && liveStreakData.lastWatchedYmd === yestYmd && now.getHours() >= 21;
        const tip = atRisk
            ? `Streak at risk! Watch before midnight to keep your ${activeCount}-day streak`
            : `${activeCount}-day watch streak${liveStreakData.longest > activeCount ? ` · Best: ${liveStreakData.longest}d` : ""}`;
        const labelText = String(activeCount);

        // Keep a persistent streak badge mounted in EVERY stacked route navbar so switching tabs never flickers
        for (let i = 0; i < targets.length; i++) {
            const target = targets[i];
            let badge = target.container.querySelector(`:scope > .${STREAK_BADGE_CLASS}`);
            if (!badge) {
                badge = document.createElement("button");
                badge.type = "button";
                badge.className = STREAK_BADGE_CLASS;
                badge.addEventListener("click", (e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    prefs.tab = "stats";
                    state.heroInsightsExpanded = false;
                    savePrefs();
                    if (isCalendarRoute()) {
                        render();
                    } else {
                        location.hash = "#/calendar";
                    }
                });
                target.container.insertBefore(badge, target.fsBtn);
            } else if (badge.nextElementSibling !== target.fsBtn) {
                target.container.insertBefore(badge, target.fsBtn);
            }

            if (badge.dataset.count !== labelText) {
                badge.dataset.count = labelText;
                badge.innerHTML = `${STREAK_FLAME_SVG}<span>${labelText}</span>`;
            }
            badge.classList.toggle("tvtc-streak-at-risk", atRisk);
            badge.removeAttribute("title");
            badge.setAttribute("data-imberio-tooltip", tip);
            badge.setAttribute("aria-label", tip);
        }
    }

    let streakMicroQueued = false;
    function queueImmediateStreakSync() {
        if (streakMicroQueued) return;
        streakMicroQueued = true;
        Promise.resolve().then(() => {
            streakMicroQueued = false;
            syncNavbarStreakBadge();
        });
    }

    async function refreshBackgroundStreakFromTrakt() {
        if (!isTraktConnected()) {
            updateLiveStreak(0, 0, "", "");
            return;
        }
        if (!traktConfig.slug) {
            await fetchTraktProfile().catch(() => {});
        }
        const slug = String(traktConfig.slug || traktConfig.username || "").trim().toLowerCase();
        if (!slug) return;
        await syncTraktHistoryIncremental(slug, { allowBackfill: false }).catch(() => {});
    }

    let mountDebounce = null;
    function scheduleMountCheck() {
        if (!alive || mountDebounce) return;
        mountDebounce = setTimeout(() => {
            mountDebounce = null;
            if (!alive) return;
            syncCalendarMount();
            syncDetailCommentsButton();
            syncDetailStatusButton();
            syncEpisodeRowCommentsButtons();
            syncNavbarStreakBadge();
            bindNativeWatchedButtonIntercept();
        }, 120);
    }

    onGlobal(window, "hashchange", () => {
        if (!alive) return;
        if (!isCalendarRoute()) state.heroInsightsExpanded = false;
        const nowPlayer = /^#\/player(\/|$)/i.test(location.hash || "");
        if (!nowPlayer) {
            resetStrictScrobbleState();
        }
        if (wasOnPlayerRoute && !nowPlayer && isTraktConnected()) {
            clearTimeout(playerLeaveSyncTimer);
            playerLeaveSyncTimer = setTimeout(() => {
                playerLeaveSyncTimer = null;
                if (alive) void refreshBackgroundStreakFromTrakt();
            }, 6000);
        }
        wasOnPlayerRoute = nowPlayer;
        syncNavbarStreakBadge();
        queueImmediateStreakSync();
        scheduleMountCheck();
    });

    let observerDebounceTimer = null;
    let observerRafId = 0;

    function isTvtcInternalMutationTarget(node) {
        if (!(node instanceof Element)) return false;
        if (
            node.id === "tvtc-host" ||
            node.id === "tvtc-status-popover-host" ||
            node.id === "tvtc-detail-modal-host" ||
            node.id === "tvtc-global-toast" ||
            node.id === "imberio-native-tooltip" ||
            node.id === GLOBAL_STYLE_ID
        ) {
            return true;
        }
        return Boolean(
            node.closest(
                "#tvtc-host, #tvtc-status-popover-host, #tvtc-detail-modal-host, #tvtc-global-toast, #imberio-native-tooltip, .tvtc-streak-badge, .tvtc-detail-pill-group, .tvtc-ep-comments-btn"
            )
        );
    }

    function runCoalescedMutationWork() {
        if (!alive) return;
        const hash = location.hash || "";
        if (/^#\/player(\/|$)/i.test(hash)) return;

        if (liveStreakData.count >= 1) {
            const targets = findAllFullscreenNavTargets();
            if (targets.some((t) => !t.container.querySelector(`:scope > .${STREAK_BADGE_CLASS}`))) {
                queueImmediateStreakSync();
            }
        }
        if (isCalendarRoute()) {
            const container = findActiveCalendarContentContainer();
            if (container && (!hostEl || hostEl.parentElement !== container || !container.classList.contains("tvtc-active"))) {
                syncCalendarMount();
            }
        } else if (parseDetailRoute()) {
            const bar = findActiveDetailActionsBar();
            const pillGroup = bar && bar.container.querySelector(":scope > .tvtc-detail-pill-group");
            const needsActionBtn =
                bar &&
                (!pillGroup ||
                    !pillGroup.querySelector(".tvtc-detail-comments-btn") ||
                    !pillGroup.querySelector(".tvtc-detail-status-btn"));
            const needsEpBtns = Boolean(
                document.querySelector('div[class*="row-"] [class*="video-"]:not(:has(> .tvtc-ep-comments-btn))')
            );
            if (needsActionBtn || needsEpBtns) {
                syncDetailCommentsButton();
                syncDetailStatusButton();
                syncEpisodeRowCommentsButtons();
            }
        }
    }

    const observer = new MutationObserver((mutations) => {
        if (!alive) return;
        const hash = location.hash || "";
        if (/^#\/player(\/|$)/i.test(hash)) return;

        const onCalendar = isCalendarRoute();
        const onDetail = Boolean(parseDetailRoute());
        const onBoardOrNav = hash === "" || hash === "#/" || /^#\/(board|discover|library|search|addons|settings)(\/|$|\?)/i.test(hash);
        if (!onCalendar && !onDetail && !(onBoardOrNav && liveStreakData.count >= 1)) {
            return;
        }

        let hasExternalChange = false;
        for (let i = 0; i < mutations.length; i++) {
            const m = mutations[i];
            if (isTvtcInternalMutationTarget(m.target)) continue;
            if (m.addedNodes && m.addedNodes.length > 0) {
                for (let j = 0; j < m.addedNodes.length; j++) {
                    const n = m.addedNodes[j];
                    if (n instanceof Element && !isTvtcInternalMutationTarget(n)) {
                        hasExternalChange = true;
                        break;
                    }
                }
            } else if (m.removedNodes && m.removedNodes.length > 0) {
                hasExternalChange = true;
            }
            if (hasExternalChange) break;
        }
        if (!hasExternalChange) return;

        if (observerDebounceTimer || observerRafId) return;
        observerDebounceTimer = setTimeout(() => {
            observerDebounceTimer = null;
            if (!alive) return;
            observerRafId = requestAnimationFrame(() => {
                observerRafId = 0;
                runCoalescedMutationWork();
            });
        }, 120);
    });

    function handleStremioProfileVaultRestore() {
        if (!alive) return;
        if (!getStremioAuthContext()) {
            lastCloudSyncedUserId = "";
            return;
        }
        void syncTraktCloudVault(false).then((restored) => {
            if (!alive || !restored) return;
            void refreshBackgroundStreakFromTrakt();
            if (isCalendarRoute()) loadCalendarData(true);
            syncDetailStatusButton();
        });
    }

    function cleanup() {
        if (!alive) return;
        alive = false;
        window.__tvTimeCalendarLoaded = false;

        try { observer.disconnect(); } catch {}
        if (observerDebounceTimer) {
            clearTimeout(observerDebounceTimer);
            observerDebounceTimer = null;
        }
        if (observerRafId) {
            cancelAnimationFrame(observerRafId);
            observerRafId = 0;
        }
        if (mountDebounce) {
            clearTimeout(mountDebounce);
            mountDebounce = null;
        }
        if (playerLeaveSyncTimer) {
            clearTimeout(playerLeaveSyncTimer);
            playerLeaveSyncTimer = null;
        }
        if (state.countdownTimer) {
            clearInterval(state.countdownTimer);
            state.countdownTimer = null;
        }
        if (state.toastTimer) {
            clearTimeout(state.toastTimer);
            state.toastTimer = null;
        }
        if (pickerSearchTimer) {
            clearTimeout(pickerSearchTimer);
            pickerSearchTimer = null;
        }
        if (softRefreshTimer) {
            clearTimeout(softRefreshTimer);
            softRefreshTimer = null;
        }
        if (globalToastTimer) {
            clearTimeout(globalToastTimer);
            globalToastTimer = null;
        }
        for (const id of _intervals) clearInterval(id);
        _intervals.length = 0;
        for (const id of _timeouts) clearTimeout(id);
        _timeouts.clear();
        clearPkceFlow();

        for (const [target, type, fn, opts] of _globalListeners) {
            try { target.removeEventListener(type, fn, opts); } catch {}
        }
        _globalListeners.length = 0;

        closeDetailStatusPopover();
        closeDetailCommentsModal();
        resetStrictScrobbleState();
        refreshTokenInFlightPromise = null;
        statusMutationsInFlight.clear();
        nativeWatchedInterceptBound = false;
        globalTooltipSuppressBound = false;

        if (currentContainer) {
            currentContainer.classList.remove("tvtc-active");
            currentContainer = null;
        }
        document.querySelectorAll(".tvtc-active").forEach((el) => el.classList.remove("tvtc-active"));
        document.getElementById("tvtc-host")?.remove();
        document.getElementById("tvtc-status-popover-host")?.remove();
        document.getElementById("tvtc-detail-modal-host")?.remove();
        document.getElementById(GLOBAL_STYLE_ID)?.remove();
        document.getElementById("tvtc-global-toast")?.remove();
        document.querySelectorAll(".tvtc-streak-badge, .tvtc-detail-pill-group, .tvtc-ep-comments-btn, .tvtc-detail-status-btn, .tvtc-detail-comments-btn").forEach((el) => el.remove());

        hostEl = null;
        shadowRoot = null;
        statusPopHost = null;
        statusPopShadow = null;
        detailModalHost = null;
        detailModalShadow = null;

        delete window.TVTimeCalendarFriendBridge;
        delete window.TVTimeCalendarTierBridge;
        delete window.TVTimeCalendarTraktDatePicker;
        if (window.__imberioTvTimeCalendarCleanup === cleanup) {
            delete window.__imberioTvTimeCalendarCleanup;
        }
    }

    window.__imberioTvTimeCalendarCleanup = cleanup;
    onGlobal(window, "imberio:plugins-changed", (e) => {
        const d = e && e.detail;
        if (d && d.pluginName === PLUGIN_FILENAME && d.loaded === false) {
            cleanup();
        }
    });

    function init() {
        if (!alive) return;
        if (document.body) {
            if (!globalTooltipSuppressBound) {
                globalTooltipSuppressBound = true;
                bindTooltipSuppression(document);
            }
            loadPersistedStreakSummary();
            observer.observe(document.body, { childList: true, subtree: true });
            syncCalendarMount();
            syncDetailCommentsButton();
            syncDetailStatusButton();
            syncEpisodeRowCommentsButtons();
            syncNavbarStreakBadge();
            bindNativeWatchedButtonIntercept();
            addTimeout(() => void refreshBackgroundStreakFromTrakt(), 2500);
            addTimeout(() => { if (offlineTraktQueue.length) void flushOfflineTraktQueue(false); }, 4000);
            addInterval(() => syncNavbarStreakBadge(), 5 * 60 * 1000);
            addInterval(() => { if (offlineTraktQueue.length) void flushOfflineTraktQueue(false); }, 2 * 60 * 1000);
            addInterval(() => {
                if (/^#\/player(\/|$)/i.test(location.hash || "") || strictScrobble.key) {
                    void tickStrictTraktScrobbler();
                }
            }, 2000);
            onGlobal(window, "online", () => { if (alive && offlineTraktQueue.length) void flushOfflineTraktQueue(false); });
            onGlobal(window, "focus", () => { if (alive && offlineTraktQueue.length) void flushOfflineTraktQueue(false); });
            handleStremioProfileVaultRestore();
            onGlobal(window, "storage", (e) => {
                if (!e.key || e.key === "profile") {
                    handleStremioProfileVaultRestore();
                }
            });
            onGlobal(window, "stremio-enhanced-profile-changed", () => {
                handleStremioProfileVaultRestore();
            });
        } else {
            onGlobal(document, "DOMContentLoaded", init, { once: true });
        }
    }

    init();
})();

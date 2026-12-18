/**
 * @name TVTime Calendar
 * @description Clean TV Time-style upcoming schedule (zero empty days) with live Trakt.tv PKCE sync & visual watch stats.
 * @version 2.1.0
 * @author iiMBdr
 * @default true
 * @updateUrl https://raw.githubusercontent.com/iiMBdr/stremio-enhanced/main/hub/plugins/TVTimeCalendar.plugin.js
 */

(function () {
    "use strict";

    if (window.__tvTimeCalendarLoaded) return;
    window.__tvTimeCalendarLoaded = true;

    const STORAGE_KEYS = {
        TRAKT: "tvtc_trakt_v1",
        PREFS: "tvtc_prefs_v2",
        HIDDEN_SHOWS: "tvtc_hidden_shows_v1",
        LOCAL_WATCHED: "tvtc_local_watched_v1",
    };

    const TRAKT_API = "https://api.trakt.tv";
    const TRAKT_AUTH = "https://auth.trakt.tv";
    const DEFAULT_REDIRECT_URI = "https://web.stremio.com/";
    const CINEMETA_BASE = "https://v3-cinemeta.strem.io";
    const STREMIO_API = "https://api.strem.io/api";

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
        external: `<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><polyline points="15 3 21 3 21 9"/><line x1="10" y1="14" x2="21" y2="3"/></svg>`,
        clock: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>`,
        tv: `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="7" width="20" height="15" rx="2" ry="2"/><polyline points="17 2 12 7 7 2"/></svg>`,
        film: `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="2" width="20" height="20" rx="2.18" ry="2.18"/><line x1="7" y1="2" x2="7" y2="22"/><line x1="17" y1="2" x2="17" y2="22"/><line x1="2" y1="12" x2="22" y2="12"/></svg>`,
        star: `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg>`,
        flame: `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.38-.5-2-1-3-1.072-2.143-.224-4.054 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.153.433-2.294 1-3a2.5 2.5 0 0 0 2.5 2.5z"/></svg>`,
        award: `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="8" r="7"/><polyline points="8.21 13.89 7 23 12 20 17 23 15.79 13.88"/></svg>`,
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
    };

    let prefs = Object.assign({}, defaultPrefs, readJSON(STORAGE_KEYS.PREFS, {}));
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
        },
        readJSON(STORAGE_KEYS.TRAKT, {})
    );
    if (!traktConfig.redirectUri) traktConfig.redirectUri = DEFAULT_REDIRECT_URI;

    let hiddenShows = new Set(readJSON(STORAGE_KEYS.HIDDEN_SHOWS, []));
    let localWatched = new Set(readJSON(STORAGE_KEYS.LOCAL_WATCHED, []));

    const state = {
        loading: false,
        lastFetchedAt: 0,
        error: "",
        searchQuery: "",
        episodes: [],
        shows: [],
        traktWatchedSet: new Set(),
        stats: null, // Computed rich stats payload
        showTraktModal: false,
        traktAuthFlow: null,
        toast: null,
        toastTimer: null,
        countdownTimer: null,
    };

    const cinemetaCache = { ts: 0, key: "", metas: [] };

    function savePrefs() {
        writeJSON(STORAGE_KEYS.PREFS, prefs);
    }

    function saveTrakt() {
        writeJSON(STORAGE_KEYS.TRAKT, traktConfig);
    }

    function saveHiddenShows() {
        writeJSON(STORAGE_KEYS.HIDDEN_SHOWS, Array.from(hiddenShows));
    }

    function saveLocalWatched() {
        writeJSON(STORAGE_KEYS.LOCAL_WATCHED, Array.from(localWatched));
    }

    function isTraktConnected() {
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

    async function refreshTraktTokenIfNeeded(force = false) {
        if (!traktConfig.clientId || !traktConfig.refreshToken) return false;
        const bufferMs = 3600 * 1000;
        if (!force && traktConfig.accessToken && traktConfig.expiresAt && Date.now() < traktConfig.expiresAt - bufferMs) {
            return true;
        }
        try {
            const resp = await fetch(`${TRAKT_AUTH}/oauth/token`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    refresh_token: traktConfig.refreshToken,
                    client_id: traktConfig.clientId,
                    redirect_uri: traktConfig.redirectUri || DEFAULT_REDIRECT_URI,
                    grant_type: "refresh_token",
                }),
            });
            if (!resp.ok) return false;
            const data = await resp.json();
            if (!data.access_token) return false;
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
    }

    async function traktFetchRaw(path, options = {}, retried = false) {
        if (!isTraktConnected()) throw new Error("Trakt not connected");
        await refreshTraktTokenIfNeeded(false);
        const resp = await fetch(`${TRAKT_API}${path}`, {
            ...options,
            headers: {
                ...traktHeaders(true),
                ...(options.headers || {}),
            },
        });
        if (resp.status === 401 && !retried && traktConfig.refreshToken) {
            const ok = await refreshTraktTokenIfNeeded(true);
            if (ok) return traktFetchRaw(path, options, true);
        }
        if (!resp.ok) throw new Error(`Trakt HTTP ${resp.status}`);
        return resp;
    }

    async function traktFetch(path, options = {}) {
        const resp = await traktFetchRaw(path, options);
        if (resp.status === 204) return null;
        return resp.json();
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
        ] = await Promise.all([
            Promise.all(showCalPromises),
            traktFetchAllPages("/sync/watched/shows?extended=full", 250, 20).catch(() => []),
            traktFetchAllPages("/sync/watched/shows?extended=progress", 250, 20).catch(() => []),
            traktFetchAllPages("/sync/watched/movies?extended=full", 250, 20).catch(() => []),
            traktFetchAllPages("/sync/watchlist/shows?extended=full", 250, 10).catch(() => []),
            traktFetchAllPages("/sync/watchlist/movies?extended=full", 250, 10).catch(() => []),
            (userSlug
                ? traktFetch(`/users/${encodeURIComponent(userSlug)}/stats`).catch(() => null)
                : Promise.resolve(null)
            ).then((r) => r || traktFetch("/users/me/stats").catch(() => null)),
            traktFetchAllPages("/sync/history", 250, 8).catch(() => []),
            traktFetchAllPages("/sync/ratings", 250, 10).catch(() => []),
            userSlug
                ? traktFetch(`/users/${encodeURIComponent(userSlug)}/lists`).catch(() => [])
                : Promise.resolve([]),
        ]);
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
                    if (!Array.isArray(s.episodes)) continue;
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
                for (const s of seasons) {
                    if (!Array.isArray(s.episodes)) continue;
                    for (const ep of s.episodes) {
                        if (!isTraktEpWatched(ep)) continue;
                        watchedSet.add(`${imdb}:${s.number}:${ep.number}`);
                        if (s.number > 0) watchedEpCount++;
                    }
                }
                const plays = Number(entry.plays || watchedEpCount || 0);
                if (!watchedEpCount && plays > 0) watchedEpCount = plays;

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
                    lastWatchedAt: entry.last_watched_at || "",
                });
            }
        }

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

        const statsData = buildTraktStats({
            userStats: userStatsRaw,
            watchedShows: Array.isArray(watchedShowsRaw) ? watchedShowsRaw : [],
            watchedMovies: Array.isArray(watchedMoviesRaw) ? watchedMoviesRaw : [],
            watchlistShows: Array.isArray(watchlistShowsRaw) ? watchlistShowsRaw : [],
            watchlistMovies: Array.isArray(watchlistMoviesRaw) ? watchlistMoviesRaw : [],
            recentHistory: Array.isArray(recentHistoryRaw) ? recentHistoryRaw : [],
            ratingsList: Array.isArray(ratingsRaw) ? ratingsRaw : [],
            userLists: Array.isArray(userListsRaw) ? userListsRaw : [],
        });

        return { episodes, shows: Array.from(showsMap.values()), watchedSet, statsData };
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
    }) {
        if (!userStats && !watchedShows.length && !watchedMovies.length) return null;

        // Compute complete totals across ALL paginated watched shows & movies
        let calcEpWatched = 0;
        let calcEpPlays = 0;
        let calcEpMinutes = 0;
        let completedShows = 0;

        for (const entry of watchedShows) {
            const rt = Number(entry?.show?.runtime || 42);
            const aired = Number(entry?.show?.aired_episodes || 0);
            let showEps = 0;
            let showPlays = 0;
            if (Array.isArray(entry.seasons)) {
                for (const sea of entry.seasons) {
                    if (!Array.isArray(sea.episodes)) continue;
                    for (const ep of sea.episodes) {
                        const isWatched = typeof ep?.completed === "boolean" ? ep.completed : Number(ep?.plays || 0) > 0;
                        if (!isWatched) continue;
                        showEps += 1;
                        showPlays += Number(ep.plays || 1);
                    }
                }
            }
            const plays = Math.max(showPlays, Number(entry.plays || 0));
            const uniqueEps = showEps || plays;
            if (aired > 0 && uniqueEps >= aired) completedShows++;
            calcEpWatched += uniqueEps;
            calcEpPlays += plays;
            calcEpMinutes += plays * rt;
        }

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
        }

        topShows.sort((a, b) => b.episodes - a.episodes || b.hours - a.hours);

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

        // Weekly rhythm, 12-month timeline, streak & recent feed from full paginated history
        const now = new Date();
        const currentYear = now.getFullYear();
        const weekdayLabels = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
        const weekdayCounts = [0, 0, 0, 0, 0, 0, 0];
        const hourBuckets = [0, 0, 0, 0];
        let last30Count = 0;
        let thisYearCount = 0;
        const thirtyDaysAgo = Date.now() - 30 * 86400000;
        const recentFeed = [];
        const activeDaysSet = new Set();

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

        for (const h of recentHistory) {
            if (!h?.watched_at) continue;
            const dt = new Date(h.watched_at);
            if (Number.isNaN(dt.getTime())) continue;
            weekdayCounts[dt.getDay()]++;
            const hr = dt.getHours();
            if (hr < 6) hourBuckets[0]++;
            else if (hr < 12) hourBuckets[1]++;
            else if (hr < 18) hourBuckets[2]++;
            else hourBuckets[3]++;
            if (dt.getTime() >= thirtyDaysAgo) last30Count++;
            if (dt.getFullYear() === currentYear) thisYearCount++;
            activeDaysSet.add(toLocalYMD(dt));

            const mk = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}`;
            if (monthIndexByKey.has(mk)) {
                monthBuckets[monthIndexByKey.get(mk)].count++;
            }

            if (recentFeed.length < 8) {
                if (h.type === "episode" && h.show && h.episode) {
                    const imdb = h.show.ids?.imdb || "";
                    recentFeed.push({
                        title: h.show.title,
                        sub: `S${pad2(h.episode.season)}E${pad2(h.episode.number)} · ${h.episode.title || ""}`,
                        poster: imdb ? `https://images.metahub.space/poster/small/${imdb}/img` : "",
                        link: imdb ? `#/detail/series/${imdb}` : "",
                        watchedAt: dt,
                    });
                } else if (h.type === "movie" && h.movie) {
                    const imdb = h.movie.ids?.imdb || "";
                    recentFeed.push({
                        title: h.movie.title,
                        sub: `Movie · ${h.movie.year || ""}`,
                        poster: imdb ? `https://images.metahub.space/poster/small/${imdb}/img` : "",
                        link: imdb ? `#/detail/movie/${imdb}` : "",
                        watchedAt: dt,
                    });
                }
            }
        }

        // Calculate current daily watch streak (today or yesterday counts as active)
        let currentStreak = 0;
        const cursor = startOfLocalDay(now);
        if (!activeDaysSet.has(toLocalYMD(cursor))) {
            cursor.setDate(cursor.getDate() - 1);
        }
        while (activeDaysSet.has(toLocalYMD(cursor))) {
            currentStreak++;
            cursor.setDate(cursor.getDate() - 1);
        }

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

        const milestones = [
            { label: "100 Episodes", current: episodesWatched, target: 100 },
            { label: "1,000 Episodes", current: episodesWatched, target: 1000 },
            { label: "5,000 Episodes", current: episodesWatched, target: 5000 },
            { label: "10,000 Episodes", current: episodesWatched, target: 10000 },
            { label: "50 Series", current: showsWatched, target: 50 },
            { label: "150 Series", current: showsWatched, target: 150 },
            { label: "50 Movies", current: moviesWatched, target: 50 },
            { label: "2,500 Hours", current: totalHours, target: 2500 },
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
            rewatches: Math.max(0, episodePlays - episodesWatched) + Math.max(0, moviePlays - moviesWatched),
            showsWatched,
            completedShows,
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
            weekdayBars,
            peakDay: weekdayLabels[peakWeekdayIdx] || "Fri",
            viewerRhythm: timeOfDayNames[peakBucketIdx] || "Prime-Time Viewer",
            last30Count,
            thisYearCount,
            currentStreak,
            historySampleSize: recentHistory.length,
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
        return true;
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
            if (!it || it.removed || it.temp) continue;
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
            const [stremioRes, traktRes] = await Promise.all([
                fetchStremioAllData(force).catch((err) => {
                    console.warn("[TVTimeCalendar] Stremio load failed:", err);
                    return { episodes: [], shows: [] };
                }),
                fetchTraktAllData().catch((err) => {
                    console.warn("[TVTimeCalendar] Trakt load failed:", err);
                    return { episodes: [], shows: [], watchedSet: new Set(), statsData: null };
                }),
            ]);

            state.traktWatchedSet = traktRes.watchedSet || new Set();
            state.stats = traktRes.statsData || null;

            const epMap = new Map();
            for (const ep of stremioRes.episodes) {
                ep.watched = state.traktWatchedSet.has(ep.key) || localWatched.has(ep.key);
                epMap.set(ep.key, ep);
            }
            for (const ep of traktRes.episodes) {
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

            const showsMap = new Map();
            for (const s of stremioRes.shows) {
                showsMap.set(s.imdb, s);
            }
            for (const s of traktRes.shows) {
                const existing = showsMap.get(s.imdb);
                if (existing) {
                    if (s.network) existing.network = s.network;
                    if (s.status) existing.status = s.status;
                    if (s.watchedEpisodes) existing.watchedEpisodes = s.watchedEpisodes;
                    if (s.airedEpisodes) existing.airedEpisodes = s.airedEpisodes;
                } else {
                    showsMap.set(s.imdb, s);
                }
            }

            const allEpisodes = Array.from(epMap.values());
            const startOfTodayMs = startOfLocalDay(new Date()).getTime();

            const nextByShow = new Map();
            for (const ep of allEpisodes) {
                if (ep.type !== "series") continue;
                if (ep.season === 0) continue;
                if (ep.watched) continue;
                if (ep.airDate.getTime() < startOfTodayMs) continue;
                const prev = nextByShow.get(ep.imdb);
                if (!prev || ep.airDate.getTime() < prev.airDate.getTime()) {
                    nextByShow.set(ep.imdb, ep);
                }
            }

            const allShows = Array.from(showsMap.values()).map((s) => ({
                ...s,
                nextEpisode: nextByShow.get(s.imdb) || null,
            }));

            allShows.sort((a, b) => {
                const aNext = a.nextEpisode ? a.nextEpisode.airDate.getTime() : Infinity;
                const bNext = b.nextEpisode ? b.nextEpisode.airDate.getTime() : Infinity;
                if (aNext !== bNext) return aNext - bNext;
                return a.name.localeCompare(b.name);
            });

            state.episodes = allEpisodes;
            state.shows = allShows;
            state.lastFetchedAt = Date.now();
        } catch (err) {
            state.error = err?.message || "Failed to load schedule";
        } finally {
            state.loading = false;
            render();
        }
    }

    // -------------------- Filtering & Grouping (ALL Upcoming Days, Zero Empty Days) --------------------
    function getFilteredEpisodes(mode) {
        const now = new Date();
        const todayStart = startOfLocalDay(now).getTime();
        const pastCutoff = todayStart - TRAKT_RECENT_DAYS * 86400000;
        const q = state.searchQuery.trim().toLowerCase();

        const list = state.episodes.filter((ep) => {
            if (hiddenShows.has(ep.imdb)) return false;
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

    function clearPkceFlow() {
        state.traktAuthFlow = null;
    }

    async function startTraktPkceAuth(clientId, redirectUri) {
        const cid = String(clientId || "").trim();
        const ruri = String(redirectUri || DEFAULT_REDIRECT_URI).trim();
        if (!cid || !ruri) {
            state.traktAuthFlow = { error: "Enter both Client ID and Redirect URI." };
            render();
            return;
        }

        traktConfig.clientId = cid;
        traktConfig.redirectUri = ruri;
        saveTrakt();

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

            state.traktAuthFlow = {
                step: "awaiting_code",
                codeVerifier,
                authorizeUrl,
                exchanging: false,
                error: "",
            };
            render();
            openExternalUrl(authorizeUrl);
        } catch (err) {
            state.traktAuthFlow = { error: `Failed to start login (${err.message})` };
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
            saveTrakt();

            clearPkceFlow();
            await fetchTraktProfile().catch(() => {});
            state.showTraktModal = false;
            showToast("Trakt connected", "success");
            loadCalendarData(true);
        } catch (err) {
            flow.exchanging = false;
            flow.error = `Trakt login failed: ${err.message}`;
            render();
        }
    }

    function disconnectTrakt() {
        clearPkceFlow();
        traktConfig = {
            clientId: traktConfig.clientId || "",
            redirectUri: traktConfig.redirectUri || DEFAULT_REDIRECT_URI,
            accessToken: "",
            refreshToken: "",
            expiresAt: 0,
            username: "",
            name: "",
        };
        saveTrakt();
        state.stats = null;
        state.showTraktModal = false;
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
        `;
        document.head.appendChild(st);
    }

    const SHADOW_CSS = `
        :host {
            display: block;
            width: 100%;
            height: 100%;
            color: #f3f4f6;
            font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Inter, Roboto, sans-serif;
            -webkit-font-smoothing: antialiased;
            --surface: rgba(12, 16, 20, 0.44);
            --surface-2: rgba(255, 255, 255, 0.04);
            --surface-hover: rgba(255, 255, 255, 0.075);
            --line: rgba(255, 255, 255, 0.08);
            --line-strong: rgba(255, 255, 255, 0.16);
            --text: #f3f4f6;
            --text-2: rgba(243, 244, 246, 0.68);
            --text-3: rgba(243, 244, 246, 0.44);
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
            scrollbar-width: thin;
            scrollbar-color: rgba(255,255,255,0.16) transparent;
        }
        .wrap::-webkit-scrollbar { width: 7px; }
        .wrap::-webkit-scrollbar-thumb { background: rgba(255,255,255,0.16); border-radius: 99px; }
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
            padding: 0 13px;
            border-radius: 8px;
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
            height: 32px;
            padding: 0 10px 0 32px;
            border-radius: 7px;
            border: 1px solid var(--line);
            background: rgba(0, 0, 0, 0.22);
            color: var(--text);
            font-family: inherit;
            font-size: 12.5px;
            outline: none;
            transition: border-color 0.15s, background 0.15s;
        }
        .search-input:focus {
            border-color: var(--line-strong);
            background: rgba(0, 0, 0, 0.34);
        }
        .search-input::placeholder { color: var(--text-3); }

        .toggle-btn {
            height: 30px;
            padding: 0 10px;
            border-radius: 6px;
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
            border-radius: 14px;
            overflow: hidden;
            border: 1px solid var(--line);
            background: #0d1018;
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
            background: linear-gradient(90deg, rgba(10, 10, 20, 0.96) 0%, rgba(10, 10, 20, 0.78) 46%, rgba(10, 10, 20, 0.52) 78%, rgba(10, 10, 20, 0.86) 100%),
                        linear-gradient(0deg, rgba(10, 10, 20, 0.84) 0%, transparent 60%);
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
            border-radius: 10px;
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
        .show-card.hidden-card { opacity: 0.42; }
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
            align-items: center;
            justify-content: space-between;
            gap: 6px;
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
        }
        .mini-link:hover { color: var(--text); }

        /* ==================== VISUAL STATS DASHBOARD ==================== */
        .stats-hero {
            position: relative;
            border-radius: 16px;
            border: 1px solid var(--line-strong);
            background: radial-gradient(circle at 85% 20%, rgba(139, 92, 246, 0.16), transparent 48%),
                        radial-gradient(circle at 12% 85%, rgba(52, 211, 153, 0.08), transparent 45%),
                        rgba(10, 14, 18, 0.72);
            padding: 28px 30px;
            margin-bottom: 18px;
            overflow: hidden;
        }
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
            background: rgba(255, 255, 255, 0.03);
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

        /* 4 KPI Bento Cards */
        .kpi-grid {
            display: grid;
            grid-template-columns: repeat(4, 1fr);
            gap: 12px;
            margin-bottom: 18px;
        }
        @media (max-width: 860px) { .kpi-grid { grid-template-columns: repeat(2, 1fr); } }
        .kpi-card {
            padding: 18px 20px;
            border-radius: 13px;
            border: 1px solid var(--line);
            background: var(--surface);
        }
        .kpi-head {
            display: flex;
            align-items: center;
            justify-content: space-between;
            color: var(--text-3);
            font-size: 12px;
            font-weight: 600;
            margin-bottom: 10px;
        }
        .kpi-val {
            font-size: 30px;
            font-weight: 800;
            letter-spacing: -0.03em;
            line-height: 1.1;
            font-variant-numeric: tabular-nums;
            color: #fff;
        }
        .kpi-sub {
            margin-top: 6px;
            font-size: 12px;
            color: var(--text-3);
            font-variant-numeric: tabular-nums;
        }

        /* 2-Column Visual Charts Grid */
        .charts-grid {
            display: grid;
            grid-template-columns: repeat(2, 1fr);
            gap: 14px;
            margin-bottom: 18px;
        }
        @media (max-width: 860px) { .charts-grid { grid-template-columns: 1fr; } }

        .panel {
            padding: 20px 22px;
            border-radius: 14px;
            border: 1px solid var(--line);
            background: var(--surface);
        }
        .panel-head {
            display: flex;
            align-items: baseline;
            justify-content: space-between;
            gap: 10px;
            margin-bottom: 16px;
        }
        .panel-title {
            font-size: 14.5px;
            font-weight: 700;
            color: var(--text);
            letter-spacing: -0.01em;
        }
        .panel-sub {
            font-size: 12px;
            color: var(--text-3);
        }

        /* Horizontal Weighted Bars (Genres & Networks) */
        .hbar-list { display: flex; flex-direction: column; gap: 11px; }
        .hbar-item { display: flex; flex-direction: column; gap: 5px; }
        .hbar-top {
            display: flex;
            align-items: center;
            justify-content: space-between;
            font-size: 12.5px;
        }
        .hbar-name { font-weight: 600; color: var(--text-2); }
        .hbar-count { font-variant-numeric: tabular-nums; color: var(--text-3); font-size: 12px; }
        .hbar-track {
            height: 7px;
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
            gap: 8px;
            height: 154px;
            padding-top: 18px;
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

        /* Top Most-Watched Shows Poster Leaderboard */
        .top-shows-grid {
            display: grid;
            grid-template-columns: repeat(auto-fill, minmax(152px, 1fr));
            gap: 14px;
        }
        .top-show {
            position: relative;
            border-radius: 10px;
            overflow: hidden;
            border: 1px solid var(--line);
            background: rgba(0,0,0,0.28);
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

        /* Milestones Grid */
        .milestones-grid {
            display: grid;
            grid-template-columns: repeat(auto-fill, minmax(210px, 1fr));
            gap: 10px;
        }
        .milestone {
            padding: 12px 14px;
            border-radius: 10px;
            border: 1px solid var(--line);
            background: rgba(255,255,255,0.02);
        }
        .milestone.done {
            border-color: rgba(52, 211, 153, 0.35);
            background: rgba(52, 211, 153, 0.06);
        }
        .ms-top {
            display: flex;
            align-items: center;
            justify-content: space-between;
            font-size: 12.5px;
            font-weight: 700;
            margin-bottom: 8px;
        }
        .milestone.done .ms-top { color: var(--emerald); }
        .ms-bar {
            height: 5px;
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
            margin-top: 6px;
            font-size: 11px;
            color: var(--text-3);
            font-variant-numeric: tabular-nums;
        }

        /* Recent Watch Feed */
        .feed-list { display: flex; flex-direction: column; gap: 9px; }
        .feed-row {
            display: flex;
            align-items: center;
            gap: 11px;
            padding: 7px 9px;
            border-radius: 9px;
            border: 1px solid transparent;
            background: rgba(255,255,255,0.025);
            cursor: pointer;
            transition: background 0.15s, border-color 0.15s;
        }
        .feed-row:hover { background: var(--surface-hover); border-color: var(--line); }
        .feed-poster {
            width: 34px;
            height: 50px;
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
            border-radius: 14px;
            border: 1px dashed var(--line-strong);
            background: rgba(0, 0, 0, 0.16);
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
            border-radius: 14px;
            border: 1px solid var(--line-strong);
            background: #11161b;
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
            border-radius: 9px;
            background: #131920;
            border: 1px solid var(--line-strong);
            color: var(--text);
            font-size: 12.5px;
            font-weight: 600;
            box-shadow: 0 12px 32px rgba(0,0,0,0.5);
        }
        .toast.success { border-color: rgba(52, 211, 153, 0.6); color: #a7f3d0; }
        .toast.error { border-color: rgba(251, 113, 133, 0.6); color: #fecdd3; }
    `;

    // -------------------- Rendering Sections --------------------
    function renderEpisodeBanner(ep, isNextUp) {
        const isAired = ep.airDate.getTime() <= Date.now();
        const code = `S${pad2(ep.season)} E${pad2(ep.episode)}`;
        const isPremiere = ep.episode === 1 && ep.season >= 1;
        const dp = formatDayParts(toLocalYMD(ep.airDate));
        const weekdayShort = dp.fullLabel.split(",")[0];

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
                        <button class="circle-btn subtle" data-hide-show="${escapeHtml(ep.imdb)}" title="Hide show">${ICONS.eyeOff}</button>
                        ${
                            isAired
                                ? `<button class="circle-btn ${ep.watched ? "watched" : ""}" data-toggle-watched="${escapeHtml(ep.key)}" title="Mark as watched">${ICONS.check}</button>`
                                : ""
                        }
                        <button class="btn-open" data-open-link="${escapeHtml(ep.deepLink)}">${ICONS.play}<span>Open in Stremio</span></button>
                    </div>
                </div>
            </article>
        `;
    }

    function renderShowsTab() {
        const q = state.searchQuery.trim().toLowerCase();
        const filtered = state.shows.filter((s) => !q || s.name.toLowerCase().includes(q));
        const visibleShows = filtered.filter((s) => !hiddenShows.has(s.imdb));
        const hiddenList = filtered.filter((s) => hiddenShows.has(s.imdb));

        if (!visibleShows.length && !hiddenList.length) {
            return `
                <div class="empty">
                    <h3>No tracked shows yet</h3>
                    <p>Add ongoing series to your Stremio Library or connect Trakt to track every upcoming episode.</p>
                </div>
            `;
        }

        const renderCard = (s, isHidden) => {
            const next = s.nextEpisode;
            const nextIsToday = next && diffLocalDays(next.airDate, new Date()) === 0;
            return `
                <div class="show-card ${isHidden ? "hidden-card" : ""}" data-open-link="#/detail/series/${escapeHtml(s.imdb)}">
                    <div class="show-poster-wrap">
                        <img class="show-poster" src="${escapeHtml(s.poster)}" loading="lazy" alt="" />
                        ${
                            next
                                ? `<div class="show-next ${nextIsToday ? "today" : ""}">S${pad2(next.season)}E${pad2(next.episode)} · ${escapeHtml(formatCountdown(next.airDate))}</div>`
                                : ""
                        }
                    </div>
                    <div class="show-body">
                        <div class="show-name" title="${escapeHtml(s.name)}">${escapeHtml(s.name)}</div>
                        <div class="show-sub">${escapeHtml(next ? next.episodeTitle : s.network || "Waiting for next season")}</div>
                        <div class="show-foot">
                            <span style="font-size:11px;color:var(--text-3);">${s.watchedEpisodes ? `${s.watchedEpisodes} eps` : ""}</span>
                            <button class="mini-link" data-toggle-hide-show="${escapeHtml(s.imdb)}">${isHidden ? "Restore" : "Hide"}</button>
                        </div>
                    </div>
                </div>
            `;
        };

        return `
            <div class="shows-grid">
                ${visibleShows.map((s) => renderCard(s, false)).join("")}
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

    function renderStatsTab() {
        const connected = isTraktConnected();
        const st = state.stats;

        if (!connected) {
            return `
                <div class="empty">
                    <h3>Connect Trakt to unlock your full Watch Stats</h3>
                    <p>See your total time watched, top genres, weekly watch rhythm, rating distribution, top shows leaderboard, and milestones.</p>
                    <button class="btn btn-solid" data-open-trakt="1">Connect Trakt</button>
                </div>
            `;
        }

        if (!st) {
            return `
                <div class="empty">
                    <h3>Crunching your Trakt stats...</h3>
                    <p>Click Refresh if this doesn't load automatically.</p>
                </div>
            `;
        }

        const genreColors = ["#8b5cf6", "#34d399", "#38bdf8", "#fb7185", "#c084fc", "#fb923c", "#2dd4bf", "#f472b6"];
        const maxGenre = Math.max(1, ...st.topGenres.map((g) => g.count));
        const maxNet = Math.max(1, ...st.topNetworks.map((n) => n.count));
        const maxWeekday = Math.max(1, ...st.weekdayBars.map((w) => w.count));
        const maxMonth = Math.max(1, ...(st.monthBuckets || []).map((m) => m.count));
        const maxDecade = Math.max(1, ...(st.decadeBars || []).map((d) => d.count));
        const maxRating = Math.max(1, ...st.ratingBars.map((r) => r.count));

        return `
            <div class="stats-hero">
                <div class="stats-hero-top">
                    <div>
                        <div class="stats-eyebrow">Total Watch Time · @${escapeHtml(traktConfig.username || "trakt")}</div>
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
                        <span class="persona-sub">${escapeHtml(st.viewerRhythm)} · Peak: ${escapeHtml(st.peakDay)}${st.currentStreak > 1 ? ` · ${st.currentStreak}d streak` : ""}</span>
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
            </div>

            <div class="kpi-grid" style="grid-template-columns:repeat(auto-fit, minmax(210px, 1fr));">
                <div class="kpi-card">
                    <div class="kpi-head"><span>Episodes Watched</span>${ICONS.tv}</div>
                    <div class="kpi-val">${formatNum(st.episodesWatched)}</div>
                    <div class="kpi-sub">${formatNum(st.episodePlays)} plays · ${formatNum(Math.round(st.epMinutes / 60))}h total</div>
                </div>
                <div class="kpi-card">
                    <div class="kpi-head"><span>Series Tracked</span>${ICONS.award}</div>
                    <div class="kpi-val">${formatNum(st.showsWatched)}</div>
                    <div class="kpi-sub">${formatNum(st.completedShows)} completed · ${formatNum(st.showsWatchlist)} in watchlist</div>
                </div>
                <div class="kpi-card">
                    <div class="kpi-head"><span>Movies Watched</span>${ICONS.film}</div>
                    <div class="kpi-val">${formatNum(st.moviesWatched)}</div>
                    <div class="kpi-sub">${formatNum(st.moviePlays)} plays · ${formatNum(st.moviesWatchlist)} in watchlist</div>
                </div>
                <div class="kpi-card">
                    <div class="kpi-head"><span>Activity &amp; Pace</span>${ICONS.flame}</div>
                    <div class="kpi-val">${formatNum(st.last30Count)}<span style="font-size:13px;color:var(--text-3);font-weight:600;"> / 30d</span></div>
                    <div class="kpi-sub">${formatNum(st.thisYearCount)} this year · ${formatNum(st.rewatches)} rewatches</div>
                </div>
                <div class="kpi-card">
                    <div class="kpi-head"><span>Average Rating</span>${ICONS.star}</div>
                    <div class="kpi-val">${st.ratingsTotal > 0 ? st.avgRating.toFixed(1) : "—"}<span style="font-size:15px;color:var(--text-3);font-weight:600;">${st.ratingsTotal > 0 ? " / 10" : ""}</span></div>
                    <div class="kpi-sub">${st.ratingsTotal > 0 ? `${formatNum(st.ratingsTotal)} titles rated` : "No ratings on Trakt yet"}</div>
                </div>
                <div class="kpi-card">
                    <div class="kpi-head"><span>Trakt Profile</span>${ICONS.clock}</div>
                    <div class="kpi-val">${formatNum(st.showsWatchlist + st.moviesWatchlist)}<span style="font-size:13px;color:var(--text-3);font-weight:600;"> saved</span></div>
                    <div class="kpi-sub">${formatNum(st.listsCount)} lists · ${formatNum(st.followersCount)} followers · ${formatNum(st.followingCount)} following</div>
                </div>
            </div>

            ${
                st.monthBuckets && st.monthBuckets.some((m) => m.count > 0)
                    ? `
                    <div class="panel" style="margin-bottom:18px;">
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
                    : ""
            }

            <div class="charts-grid">
                <div class="panel">
                    <div class="panel-head">
                        <div class="panel-title">Top Genres</div>
                        <div class="panel-sub">All Shows &amp; Movies</div>
                    </div>
                    <div class="hbar-list">
                        ${
                            st.topGenres.length
                                ? st.topGenres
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
                                : `<div style="color:var(--text-3);font-size:12.5px;">Watch a few shows or movies to populate genres.</div>`
                        }
                    </div>
                </div>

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
            </div>

            ${
                st.topShows.length
                    ? `
                    <div class="panel" style="margin-bottom:18px;">
                        <div class="panel-head">
                            <div class="panel-title">Most-Watched Series</div>
                            <div class="panel-sub">Top ${st.topShows.length} by episodes watched</div>
                        </div>
                        <div class="top-shows-grid">
                            ${st.topShows
                                .map(
                                    (s, idx) => `
                                    <div class="top-show" data-open-link="#/detail/series/${escapeHtml(s.imdb)}">
                                        <div class="top-show-poster-wrap">
                                            <img class="top-show-poster" src="${escapeHtml(s.poster)}" loading="lazy" alt="" />
                                            <span class="rank-badge">${idx + 1}</span>
                                        </div>
                                        <div class="top-show-info">
                                            <div class="top-show-name" title="${escapeHtml(s.name)}">${escapeHtml(s.name)}</div>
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
                                .join("")}
                        </div>
                    </div>
                    `
                    : ""
            }

            <div class="charts-grid">
                <div class="panel">
                    <div class="panel-head">
                        <div class="panel-title">Top Networks</div>
                        <div class="panel-sub">All watched series</div>
                    </div>
                    <div class="hbar-list">
                        ${
                            st.topNetworks.length
                                ? st.topNetworks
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
                                : `<div style="color:var(--text-3);font-size:12.5px;">No network data available yet.</div>`
                        }
                    </div>
                </div>

                <div class="panel">
                    <div class="panel-head">
                        <div class="panel-title">${st.ratingsTotal > 0 ? "Rating Distribution" : "Release Decades"}</div>
                        <div class="panel-sub">${st.ratingsTotal > 0 ? `Avg ${st.avgRating.toFixed(2)} / 10` : "All watched titles"}</div>
                    </div>
                    <div class="vchart">
                        ${
                            st.ratingsTotal > 0
                                ? st.ratingBars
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
                                      .join("")
                                : (st.decadeBars || [])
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
                                      .join("")
                        }
                    </div>
                </div>
            </div>

            <div class="charts-grid">
                <div class="panel">
                    <div class="panel-head">
                        <div class="panel-title">Recently Logged</div>
                        <div class="panel-sub">Latest activity</div>
                    </div>
                    <div class="feed-list">
                        ${
                            st.recentFeed.length
                                ? st.recentFeed
                                      .map(
                                          (f) => `
                                          <div class="feed-row" ${f.link ? `data-open-link="${escapeHtml(f.link)}"` : ""}>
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
                                : `<div style="color:var(--text-3);font-size:12.5px;">No recent watch history yet.</div>`
                        }
                    </div>
                </div>

                <div class="panel">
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
            </div>
        `;
    }

    function renderTraktModal() {
        if (!state.showTraktModal) return "";
        const connected = isTraktConnected();
        const flow = state.traktAuthFlow;
        const profile = getStremioProfile();
        const nativeTrakt = profile?.auth?.user?.trakt;
        const nativeValid = Boolean(nativeTrakt && Date.now() / 1000 < nativeTrakt.created_at + nativeTrakt.expires_in);
        const stremioUserId = profile?.auth?.user?._id;

        return `
            <div class="modal-backdrop" data-close-modal="1">
                <div class="modal">
                    <div class="modal-head">
                        <div>
                            <div class="modal-title">Trakt.tv Sync</div>
                            <div class="modal-sub">Live upcoming schedule, watch stats, and 1-click watched sync via PKCE.</div>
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
                                <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:12px;">
                                    <button class="btn btn-solid" data-trakt-sync="1">${ICONS.refresh}<span>Sync Now</span></button>
                                    <button class="btn btn-trakt-off" data-trakt-disconnect="1">Disconnect</button>
                                </div>
                            </div>
                            `
                            : `
                            ${flow?.error ? `<div class="err-box">${escapeHtml(flow.error)}</div>` : ""}
                            ${
                                flow?.step === "awaiting_code"
                                    ? `
                                    <div class="step-box">
                                        <div class="step-title">Paste the redirected URL or code</div>
                                        <div class="step-hint">After approving on Trakt, copy the full URL from your browser (?code=...) and paste it below:</div>
                                        <div class="field">
                                            <input id="tvtc-pkce-callback" type="text" placeholder="https://web.stremio.com/?code=..." />
                                        </div>
                                        <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:10px;">
                                            <button class="btn btn-solid" style="flex:1;" data-complete-pkce="1">${flow.exchanging ? "Connecting..." : "Complete Sign-In"}</button>
                                            <button class="btn" data-open-ext="${escapeHtml(flow.authorizeUrl)}">Re-open ${ICONS.external}</button>
                                            <button class="btn" data-cancel-auth="1">Back</button>
                                        </div>
                                    </div>
                                    `
                                    : `
                                    <div class="step-box">
                                        <div class="step-title">1. Add Redirect URI in your Trakt app Settings</div>
                                        <div class="step-hint">In developer.trakt.tv → your app → Settings → Redirect URIs:</div>
                                        <div class="code-copy-row" style="margin-bottom:10px;">
                                            <span>${escapeHtml(traktConfig.redirectUri || DEFAULT_REDIRECT_URI)}</span>
                                            <button class="mini-link" style="color:var(--accent-light)" data-copy-text="${escapeHtml(traktConfig.redirectUri || DEFAULT_REDIRECT_URI)}">Copy</button>
                                        </div>
                                        <button class="btn" data-open-ext="https://developer.trakt.tv/apps">Open Trakt Developer Portal ${ICONS.external}</button>
                                    </div>

                                    <div class="step-box">
                                        <div class="step-title">2. Sign in with PKCE (Client ID only)</div>
                                        <div class="field">
                                            <label>Client ID</label>
                                            <input id="tvtc-client-id" type="text" value="${escapeHtml(traktConfig.clientId || "")}" placeholder="Paste your Trakt Client ID" />
                                        </div>
                                        <div class="field">
                                            <label>Redirect URI</label>
                                            <input id="tvtc-redirect-uri" type="text" value="${escapeHtml(traktConfig.redirectUri || DEFAULT_REDIRECT_URI)}" placeholder="https://web.stremio.com/" />
                                        </div>
                                        <button class="btn btn-solid" style="width:100%;" data-start-trakt-auth="1">Sign in with Trakt ${ICONS.external}</button>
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

    function render() {
        if (!shadowRoot) return;
        const profile = getStremioProfile();
        const hideSpoilers = Boolean(profile?.settings?.hideSpoilers);
        const connected = isTraktConnected();

        const upcomingList = getFilteredEpisodes("upcoming");
        const recentList = getFilteredEpisodes("recent");
        const visibleShowsCount = state.shows.filter((s) => !hiddenShows.has(s.imdb)).length;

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
            } else {
                bodyHtml = `
                    <div class="banner-list">
                        ${list.map((ep, idx) => renderEpisodeBanner(ep, prefs.tab === "upcoming" && idx === 0)).join("")}
                    </div>
                `;
            }
        }

        const activeEl = shadowRoot.activeElement;
        const wasSearching = activeEl && activeEl.id === "tvtc-search";
        const selStart = wasSearching ? activeEl.selectionStart : null;
        const selEnd = wasSearching ? activeEl.selectionEnd : null;

        shadowRoot.innerHTML = `
            <style>${SHADOW_CSS}</style>
            <div class="wrap">
                <div class="container">
                    <header class="header">
                        <div class="title-block">
                            <h1>Upcoming Calendar</h1>
                            <div class="title-meta">${
                                state.shows.length
                                    ? `${visibleShowsCount} shows · ${upcomingList.length} upcoming episodes`
                                    : "Chronological episode schedule"
                            }</div>
                        </div>
                        <div class="header-right">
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
                                <span class="tab-num">${upcomingList.length}</span>
                            </button>
                            <button class="tab ${prefs.tab === "recent" ? "active" : ""}" data-tab="recent">
                                <span>Recently Aired</span>
                                <span class="tab-num">${recentList.length}</span>
                            </button>
                            <button class="tab ${prefs.tab === "shows" ? "active" : ""}" data-tab="shows">
                                <span>My Shows</span>
                                <span class="tab-num">${visibleShowsCount}</span>
                            </button>
                            <button class="tab ${prefs.tab === "stats" ? "active" : ""}" data-tab="stats">
                                <span>Stats</span>
                            </button>
                        </nav>

                        ${
                            prefs.tab !== "stats"
                                ? `
                                <div class="nav-controls">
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

        if (wasSearching) {
            const inp = shadowRoot.getElementById("tvtc-search");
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

        shadowRoot.addEventListener("input", (e) => {
            if (e.target && e.target.id === "tvtc-search") {
                state.searchQuery = e.target.value;
                render();
            }
        });

        shadowRoot.addEventListener("click", async (e) => {
            const target = e.target;
            if (!(target instanceof Element)) return;

            if (target.closest("[data-close-modal]")) {
                if (target.hasAttribute("data-close-modal") || target.closest("button[data-close-modal]")) {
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
                e.stopPropagation();
                openExternalUrl(extBtn.getAttribute("data-open-ext"));
                return;
            }

            if (target.closest("[data-start-trakt-auth]")) {
                e.stopPropagation();
                const cid = shadowRoot.getElementById("tvtc-client-id")?.value || "";
                const ruri = shadowRoot.getElementById("tvtc-redirect-uri")?.value || DEFAULT_REDIRECT_URI;
                startTraktPkceAuth(cid, ruri);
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
                state.showTraktModal = true;
                render();
                return;
            }

            if (target.closest("[data-refresh]")) {
                loadCalendarData(true);
                return;
            }

            const tabBtn = target.closest("[data-tab]");
            if (tabBtn) {
                prefs.tab = tabBtn.getAttribute("data-tab");
                savePrefs();
                render();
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
                location.hash = showLink.getAttribute("data-show-link");
                return;
            }

            const openEl = target.closest("[data-open-link]");
            if (openEl) {
                e.stopPropagation();
                const dest = openEl.getAttribute("data-open-link");
                if (dest) location.hash = dest;
            }
        });
    }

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

    function syncCalendarMount() {
        ensureGlobalStyle();
        const onCalendar = isCalendarRoute();

        if (!onCalendar) {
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
        loadCalendarData(false);
    }

    let mountDebounce = null;
    function scheduleMountCheck() {
        if (mountDebounce) return;
        mountDebounce = setTimeout(() => {
            mountDebounce = null;
            syncCalendarMount();
        }, 120);
    }

    window.addEventListener("hashchange", scheduleMountCheck);
    const observer = new MutationObserver(() => {
        if (isCalendarRoute()) {
            const container = findActiveCalendarContentContainer();
            if (container && (!hostEl || hostEl.parentElement !== container || !container.classList.contains("tvtc-active"))) {
                scheduleMountCheck();
            }
        }
    });

    function init() {
        if (document.body) {
            observer.observe(document.body, { childList: true, subtree: true });
            syncCalendarMount();
        } else {
            document.addEventListener("DOMContentLoaded", init, { once: true });
        }
    }

    init();
})();

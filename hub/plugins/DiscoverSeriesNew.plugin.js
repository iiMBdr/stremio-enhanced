/**
 * @name Discover Series New
 * @description Opens Stremio Discover directly on Series → New (latest year) instead of Movie → Popular.
 * @version 1.0.0
 * @author iiMBdr
 * @default true
 * @updateUrl https://raw.githubusercontent.com/iiMBdr/stremio-enhanced/main/hub/plugins/DiscoverSeriesNew.plugin.js
 */

(function () {
    "use strict";

    if (window.__discoverSeriesNewLoaded) return;
    window.__discoverSeriesNewLoaded = true;

    const FALLBACK_TRANSPORT = "https://v3-cinemeta.strem.io/manifest.json";

    function resolveSeriesNewTarget() {
        let transportUrl = FALLBACK_TRANSPORT;
        let latestYear = String(new Date().getFullYear());

        try {
            const raw = localStorage.getItem("profile");
            const profile = raw ? JSON.parse(raw) : null;
            const addons = Array.isArray(profile?.addons) ? profile.addons : [];

            for (const addon of addons) {
                const catalogs = Array.isArray(addon?.manifest?.catalogs) ? addon.manifest.catalogs : [];
                const yearCat = catalogs.find(
                    (c) => c && c.type === "series" && c.id === "year"
                );
                if (yearCat && addon.transportUrl) {
                    transportUrl = addon.transportUrl;
                    const genreExtra = Array.isArray(yearCat.extra)
                        ? yearCat.extra.find((ex) => ex && ex.name === "genre" && Array.isArray(ex.options) && ex.options.length > 0)
                        : null;
                    if (genreExtra) {
                        latestYear = String(genreExtra.options[0]);
                    } else if (Array.isArray(yearCat.genres) && yearCat.genres.length > 0) {
                        latestYear = String(yearCat.genres[0]);
                    }
                    break;
                }
            }
        } catch {
            // fallback to default Cinemeta URL & current year
        }

        return (
            "#/discover/" +
            encodeURIComponent(transportUrl) +
            "/series/year?genre=" +
            encodeURIComponent(latestYear)
        );
    }

    function isBareDiscoverHash(hash) {
        return /^#\/discover\/?(\?.*)?$/i.test(String(hash || ""));
    }

    function redirectIfBareDiscover() {
        if (isBareDiscoverHash(window.location.hash)) {
            const target = resolveSeriesNewTarget();
            window.location.replace(target);
        }
    }

    // Intercept direct clicks on the Discover sidebar tab for zero-flicker navigation
    document.addEventListener(
        "click",
        (e) => {
            const target = e.target;
            if (!(target instanceof Element)) return;
            const link = target.closest('a[href="#/discover"], a[href="/discover"]');
            if (!link) return;
            e.preventDefault();
            e.stopPropagation();
            window.location.hash = resolveSeriesNewTarget();
        },
        true
    );

    window.addEventListener("hashchange", redirectIfBareDiscover);
    redirectIfBareDiscover();
})();

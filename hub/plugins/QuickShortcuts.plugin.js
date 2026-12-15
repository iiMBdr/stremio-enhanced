/**
 * @name QuickShortcuts
 * @description Press "/" anywhere in Stremio to focus the search bar instantly.
 * @version 1.0.0
 * @author iiMBdr
 * @updateUrl https://raw.githubusercontent.com/iiMBdr/stremio-enhanced/main/hub/plugins/QuickShortcuts.plugin.js
 */

(function () {
    if (window.__hubQuickShortcutsLoaded) return;
    window.__hubQuickShortcutsLoaded = true;

    document.addEventListener("keyup", (e) => {
        if (e.key !== "/") return;
        const tag = (e.target && e.target.tagName) ? e.target.tagName.toUpperCase() : "";
        if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
        const searchField = document.querySelector('input[type="text"][placeholder*="Search"], #global-search-field');
        if (searchField && typeof searchField.focus === "function") {
            searchField.focus();
        }
    });
})();

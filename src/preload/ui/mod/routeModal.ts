const POPUP_PLUGIN_ID = "PopupPanels.plugin.js";

let initialized = false;

export function isPopupPanelsEnabled(): boolean {
    if (Boolean(document.getElementById(POPUP_PLUGIN_ID))) return true;
    return Boolean((window as unknown as { __imberioPopupPanelsEnabled?: boolean }).__imberioPopupPanelsEnabled);
}

export function setupRouteModals(): void {
    if (initialized) return;
    initialized = true;

    // All Popup Panels CSS, header, and live blurred backdrop now live inside PopupPanels.plugin.js
    // so visual tweaks ship as instant plugin updates without rebuilding iMBerio.
    window.addEventListener("imberio:plugins-changed", (e: Event) => {
        const detail = (e as CustomEvent<{ pluginName?: string; loaded?: boolean }>).detail;
        if (detail?.pluginName === POPUP_PLUGIN_ID && detail.loaded === false) {
            const win = window as unknown as {
                __imberioPopupPanelsEnabled?: boolean;
                __imberioPopupPanelsCleanup?: () => void;
            };
            win.__imberioPopupPanelsEnabled = false;
            try {
                win.__imberioPopupPanelsCleanup?.();
            } catch { /* ignore */ }
        }
    });
}

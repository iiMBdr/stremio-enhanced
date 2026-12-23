/**
 * @name Popup Panels
 * @description Opens Settings, Addons, and Plugins as sleek standalone popup overlays (click outside or press Esc to close) and hides Addons & Settings from the left sidebar.
 * @version 1.0.0
 * @author iiMBdr
 * @default false
 * @changelog Initial release: standalone 84% popup overlays for Settings, Addons, and Plugins with a cleaner left sidebar.
 * @updateUrl https://raw.githubusercontent.com/iiMBdr/stremio-enhanced/main/hub/plugins/PopupPanels.plugin.js
 */

(function () {
    "use strict";
    window.__imberioPopupPanelsEnabled = true;
    window.dispatchEvent(new Event("imberio:popup-panels-changed"));
})();

/**
 * Styles for the Stremio Enhanced settings pages.
 *
 * Stremio's own class names carry a build hash (e.g. "option-vFOAS") that changes whenever Stremio
 * Web updates, which broke these pages before. The page layout copies Stremio's class names at
 * runtime (see settingsBuilder), and the option rows, buttons and links use the stable classes
 * below. Colours use Stremio Web 5.1's variable names, with the older names as fallbacks.
 */
export const SETTINGS_STYLE_ID = "enhanced-settings-style";

export const SETTINGS_STYLES = `
.enhanced-page-container { display: none; }
.enhanced-open .enhanced-page-container { display: block; }
.enhanced-open [class*="pane-"] > :not(.enhanced-page-container) { display: none !important; }

:where(.enhanced-page) {
    display: flex;
    flex-direction: column;
    gap: 1.5rem;
    width: 100%;
    max-width: 52rem;
    margin: 0 auto;
    padding: 1.5rem 1.25rem 3rem;
    box-sizing: border-box;
}
:where(.enhanced-head) {
    display: flex;
    flex-direction: column;
    gap: 0.25rem;
}
:where(.enhanced-title) {
    margin: 0;
    font-size: 1.75rem;
    font-weight: 700;
    color: var(--foreground-color-primary, var(--primary-foreground-color, #fff));
}
:where(.enhanced-category) {
    display: flex;
    flex-direction: column;
    gap: 0.75rem;
}
:where(.enhanced-category-heading) {
    display: flex;
    align-items: center;
}
:where(.enhanced-category-title) {
    margin: 0;
    font-size: 1.1rem;
    font-weight: 600;
    color: var(--foreground-color-primary, var(--primary-foreground-color, #fff));
}

.enhanced-back-link {
    display: none;
    align-items: center;
    gap: 0.35rem;
    align-self: flex-start;
    padding: 0.35rem 0.75rem 0.35rem 0.4rem;
    margin-bottom: 0.25rem;
    border-radius: var(--border-radius, 0.75rem);
    color: var(--foreground-color-secondary, rgba(255, 255, 255, 0.7));
    font-size: 0.95rem;
    font-weight: 600;
    text-decoration: none;
    cursor: pointer;
    transition: color 0.15s, background-color 0.15s;
}
.enhanced-back-link:hover {
    color: var(--foreground-color-primary, var(--primary-foreground-color, #fff));
    background: var(--surface-background-color, var(--overlay-color, rgba(255, 255, 255, 0.08)));
}
.enhanced-back-icon {
    width: 1.25rem;
    height: 1.25rem;
    flex-shrink: 0;
}
/* Hide relocated native Settings items in sidebar & hub (never inside search results) */
[class*="settings-content-"] > nav > div[class*="group-"]:not([data-enhanced-nav]) a[href="#/settings/content"],
[class*="settings-content-"] > nav > div[class*="group-"]:not([data-enhanced-nav]) a[href="#/settings/manage-profiles"],
[class*="settings-content-"] > nav > div[class*="group-"]:not([data-enhanced-nav]) a[href="#/settings/help"],
[class*="settings-content-"] > nav > div[class*="group-"]:not([data-enhanced-nav]) a[href="#/settings/shortcuts"]:not([data-enhanced-moved="shortcuts"]),
[class*="settings-content-"] [class*="hub-"] > div[class*="card-"]:not([data-enhanced-hub-nav]) a[href="#/settings/content"],
[class*="settings-content-"] [class*="hub-"] > div[class*="card-"]:not([data-enhanced-hub-nav]) a[href="#/settings/manage-profiles"],
[class*="settings-content-"] [class*="hub-"] > div[class*="card-"]:not([data-enhanced-hub-nav]) a[href="#/settings/help"],
[class*="settings-content-"] [class*="hub-"] > div[class*="card-"]:not([data-enhanced-hub-nav]) a[href="#/settings/shortcuts"]:not([data-enhanced-moved="shortcuts"]) {
    display: none !important;
}
[class*="settings-content-"] > nav > div[class*="group-"]:not([data-enhanced-nav]):not(:has(a:not([href="#/settings/content"]):not([href="#/settings/manage-profiles"]):not([href="#/settings/help"]):not([href="#/settings/shortcuts"]))),
[class*="settings-content-"] [class*="hub-"] > div[class*="card-"]:not([data-enhanced-hub-nav]):not(:has(a:not([href="#/settings/content"]):not([href="#/settings/manage-profiles"]):not([href="#/settings/help"]):not([href="#/settings/shortcuts"]))),
[class*="settings-content-"] [data-enhanced-hidden-empty="true"] {
    display: none !important;
}
[class*="settings-content-"] [class*="account-row-"] [class*="text-"],
[class*="settings-content-"] [class*="account-row-"] [class*="title-"],
[class*="settings-content-"] [class*="account-row-"] [class*="caption-"] {
    background: transparent !important;
    background-color: transparent !important;
    border: 0 !important;
    border-top: 0 !important;
    border-bottom: 0 !important;
    box-shadow: none !important;
    text-decoration: none !important;
}
[class*="settings-content-"] [class*="account-row-"] [class*="title-"]::after,
[class*="settings-content-"] [class*="account-row-"] [class*="caption-"]::before {
    display: none !important;
    content: none !important;
}

/* Account page: embedded Manage Profiles (expanded) & Help and about (collapsed) */
.enhanced-account-section {
    display: flex;
    flex-direction: column;
    gap: 0.7rem;
    margin-top: 0.5rem;
}
.enhanced-account-section-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.75rem;
    padding: 0 0.15rem;
}
.enhanced-account-section-title {
    margin: 0;
    font-size: 1.05rem;
    font-weight: 600;
    color: var(--foreground-color-primary, var(--primary-foreground-color, #fff));
}
.enhanced-account-head-actions {
    display: flex;
    align-items: center;
    gap: 0.65rem;
}
.enhanced-account-count {
    font-size: 0.85rem;
    color: var(--foreground-color-secondary, rgba(255, 255, 255, 0.55));
}
.enhanced-account-subhead {
    font-size: 0.8rem;
    font-weight: 700;
    letter-spacing: 0.05em;
    text-transform: uppercase;
    color: var(--foreground-color-secondary, rgba(255, 255, 255, 0.55));
    margin: 0.9rem 0 0.35rem 0.2rem;
}
.enhanced-account-card {
    display: flex;
    flex-direction: column;
    border-radius: var(--border-radius, 0.9rem);
    background: var(--surface-background-color, var(--overlay-color, rgba(255, 255, 255, 0.05)));
    border: 1px solid rgba(255, 255, 255, 0.06);
    overflow: hidden;
}
.enhanced-profiles-grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(170px, 1fr));
    gap: 0.65rem;
    padding: 0.9rem;
}
.enhanced-profile-card {
    display: flex;
    align-items: center;
    gap: 0.75rem;
    padding: 0.65rem 0.8rem;
    border-radius: 0.75rem;
    background: rgba(255, 255, 255, 0.045);
    border: 1px solid rgba(255, 255, 255, 0.07);
    color: var(--foreground-color-primary, #fff);
    text-decoration: none;
    cursor: pointer;
    transition: background-color 0.15s ease, border-color 0.15s ease;
    min-width: 0;
}
.enhanced-profile-card:hover {
    background: rgba(255, 255, 255, 0.09);
    border-color: rgba(255, 255, 255, 0.18);
}
.enhanced-profile-card.selected {
    border-color: rgba(123, 91, 245, 0.55);
    background: rgba(123, 91, 245, 0.12);
}
.enhanced-profile-avatar {
    width: 2.6rem;
    height: 2.6rem;
    border-radius: 50%;
    flex-shrink: 0;
    overflow: hidden;
    display: flex;
    align-items: center;
    justify-content: center;
    background: rgba(123, 91, 245, 0.22);
    color: #fff;
    font-size: 0.9rem;
    font-weight: 700;
}
.enhanced-profile-avatar img {
    width: 100%;
    height: 100%;
    object-fit: cover;
    display: block;
}
.enhanced-profile-add-icon {
    background: rgba(255, 255, 255, 0.08);
    color: rgba(255, 255, 255, 0.85);
}
.enhanced-profile-add-icon svg {
    width: 1.25rem;
    height: 1.25rem;
}
.enhanced-profile-meta {
    display: flex;
    flex-direction: column;
    gap: 0.22rem;
    min-width: 0;
    flex: 1;
}
.enhanced-profile-name {
    font-size: 0.95rem;
    font-weight: 600;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
}
.enhanced-profile-badges {
    display: flex;
    align-items: center;
    gap: 0.3rem;
    flex-wrap: wrap;
}
.enhanced-profile-badge {
    display: inline-flex;
    align-items: center;
    gap: 0.2rem;
    font-size: 0.7rem;
    font-weight: 600;
    padding: 0.1rem 0.42rem;
    border-radius: 999px;
    background: rgba(255, 255, 255, 0.1);
    color: rgba(255, 255, 255, 0.82);
}
.enhanced-profile-badge.admin {
    background: rgba(123, 91, 245, 0.25);
    color: #c4b5fd;
}
.enhanced-profile-badge.active {
    background: rgba(81, 207, 102, 0.2);
    color: #8ce99a;
}
.enhanced-profile-badge.locked svg {
    width: 0.72rem;
    height: 0.72rem;
}
.enhanced-account-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 1rem;
    padding: 0.95rem 1.2rem;
}
.enhanced-account-row + .enhanced-account-row {
    border-top: 1px solid rgba(255, 255, 255, 0.06);
}
.enhanced-account-row.compact {
    padding: 0.72rem 1.2rem;
}
.enhanced-account-row-info {
    display: flex;
    flex-direction: column;
    gap: 0.2rem;
    min-width: 0;
}
.enhanced-account-row-label {
    font-size: 0.96rem;
    font-weight: 500;
    color: var(--foreground-color-primary, #fff);
}
.enhanced-account-row-desc {
    font-size: 0.83rem;
    color: var(--foreground-color-secondary, rgba(255, 255, 255, 0.55));
}
.enhanced-account-row-value {
    font-size: 0.88rem;
    color: var(--foreground-color-secondary, rgba(255, 255, 255, 0.68));
    font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
    white-space: nowrap;
}
.enhanced-account-pill-btn {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 0.4rem;
    padding: 0.5rem 1.05rem;
    border-radius: 999px;
    border: 1px solid rgba(255, 255, 255, 0.08);
    background: rgba(255, 255, 255, 0.08);
    color: var(--foreground-color-primary, #fff);
    font: inherit;
    font-size: 0.88rem;
    font-weight: 600;
    text-decoration: none;
    cursor: pointer;
    white-space: nowrap;
    transition: background-color 0.15s ease, border-color 0.15s ease;
}
.enhanced-account-pill-btn:hover {
    background: rgba(255, 255, 255, 0.14);
    border-color: rgba(255, 255, 255, 0.18);
}
.enhanced-account-pill-btn svg {
    width: 0.9rem;
    height: 0.9rem;
    opacity: 0.8;
}
.enhanced-account-help {
    margin-top: 1.15rem;
    padding-bottom: 1.5rem;
}
.enhanced-account-help-toggle {
    padding: 0.65rem 0.85rem;
    border-radius: var(--border-radius, 0.75rem);
    background: var(--surface-background-color, var(--overlay-color, rgba(255, 255, 255, 0.04)));
    border: 1px solid rgba(255, 255, 255, 0.06);
}
.enhanced-account-help-inner {
    padding-top: 0.6rem;
    gap: 0;
}

.enhanced-nav-toggle {
    display: flex !important;
    align-items: center !important;
    justify-content: space-between !important;
    gap: 0.45rem !important;
    cursor: pointer !important;
    user-select: none !important;
    border-radius: var(--border-radius, 0.55rem);
    transition: color 0.15s ease, background-color 0.15s ease;
}
.enhanced-nav-toggle:hover,
.enhanced-nav-toggle:focus-visible {
    color: var(--foreground-color-primary, var(--primary-foreground-color, #fff)) !important;
    background: var(--surface-background-color, var(--overlay-color, rgba(255, 255, 255, 0.06)));
    outline: none;
}
.enhanced-nav-toggle:focus-visible {
    box-shadow: inset 0 0 0 2px var(--accent-color, var(--primary-accent-color, #7b5bf5));
}
.enhanced-nav-toggle-label {
    pointer-events: none;
}
.enhanced-nav-chevron {
    width: 0.95rem;
    height: 0.95rem;
    flex-shrink: 0;
    opacity: 0.72;
    transition: transform 0.2s ease, opacity 0.15s ease;
    pointer-events: none;
}
.enhanced-nav-toggle:hover .enhanced-nav-chevron,
.enhanced-nav-toggle.expanded .enhanced-nav-chevron {
    opacity: 1;
}
.enhanced-nav-toggle.expanded .enhanced-nav-chevron {
    transform: rotate(90deg);
}
.enhanced-nav-items {
    display: grid;
    grid-template-rows: 0fr;
    opacity: 0;
    pointer-events: none;
    transition: grid-template-rows 0.2s ease, opacity 0.16s ease;
}
.enhanced-nav-items.expanded {
    grid-template-rows: 1fr;
    opacity: 1;
    pointer-events: auto;
}
.enhanced-nav-items-inner {
    min-height: 0;
    overflow: hidden;
    display: flex;
    flex-direction: column;
    gap: 0.15rem;
}
.enhanced-hub-nav-items:not(.expanded) {
    margin-top: 0 !important;
    margin-bottom: 0 !important;
}
.enhanced-nav-footer-stack {
    display: flex !important;
    flex-direction: column !important;
    align-items: flex-start !important;
    gap: 3px !important;
    text-transform: none !important;
    line-height: 1.35 !important;
}
.enhanced-nav-footer-link,
.enhanced-nav-footer-name {
    display: block !important;
    width: auto !important;
    height: auto !important;
    min-height: 0 !important;
    overflow: visible !important;
    padding: 0 !important;
    margin: 0 !important;
    border: none !important;
    border-radius: 0 !important;
    background: transparent !important;
    color: inherit !important;
    font: inherit;
    letter-spacing: inherit;
    text-transform: none !important;
    text-decoration: none;
    white-space: nowrap !important;
}
.enhanced-nav-footer-link {
    cursor: pointer;
    transition: color 0.15s ease;
}
.enhanced-nav-footer-link:hover {
    color: var(--foreground-color-primary, #fff) !important;
    text-decoration: underline;
}
[class*="settings-content-"]:not(:has(> nav)) .enhanced-back-link {
    display: inline-flex;
}

#enhanced[data-show="themes"] > .enhanced-category:not([data-category="themes"]),
#enhanced[data-show="plugins"] > .enhanced-category:not([data-category="plugins"]),
#enhanced[data-show="player"] > .enhanced-category:not([data-category="player"]),
#enhanced[data-show="controller"] > .enhanced-category:not([data-category="controller"]),
#enhanced[data-show="general"] > .enhanced-category:not([data-category="general"]),
#enhanced[data-show="server"] > .enhanced-category:not([data-category="server"]),
#enhanced[data-show="updates"] > .enhanced-category:not([data-category="updates"]) { display: none; }

.enhanced-subsection-title {
    color: var(--foreground-color-secondary, rgba(255, 255, 255, 0.6));
    font-size: 0.85rem;
    font-weight: 700;
    letter-spacing: 0.06em;
    text-transform: uppercase;
    margin: 1.25rem 0 0.6rem 0.2rem;
}
.enhanced-subsection-title:first-of-type { margin-top: 0.25rem; }

.enhanced-option {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 1rem;
    padding: 0.9rem 1.1rem;
    margin-bottom: 0.5rem;
    border-radius: var(--border-radius, 0.75rem);
    background: var(--surface-background-color, var(--overlay-color, rgba(255, 255, 255, 0.05)));
}
.enhanced-option-heading { flex: 1; min-width: 0; }
.enhanced-option-label {
    color: var(--foreground-color-primary, var(--primary-foreground-color, rgba(255, 255, 255, 0.9)));
    font-size: 1rem;
}
.enhanced-option-description {
    font-size: 0.85rem;
    color: var(--foreground-color-secondary, rgba(255, 255, 255, 0.55));
    margin-top: 0.25rem;
    line-height: 1.4;
}
.enhanced-option-content { flex: none; display: flex; align-items: center; gap: 0.5rem; }
.enhanced-option-input-group {
    flex: 0 1 24rem;
    min-width: 14rem;
    display: flex;
    align-items: center;
    gap: 0.6rem;
}
.enhanced-text-input {
    flex: 1;
    min-width: 0;
    height: 2.4rem;
    padding: 0 0.85rem;
    border-radius: 0.45rem;
    border: 1px solid rgba(255, 255, 255, 0.12);
    background: rgba(255, 255, 255, 0.07);
    color: var(--foreground-color-primary, var(--primary-foreground-color, #fff));
    font-size: 0.9rem;
    outline: none;
    box-sizing: border-box;
}
.enhanced-text-input:focus {
    border-color: var(--accent-color, var(--primary-accent-color, #7b5bf5));
}

.enhanced-option-content .button,
.enhanced-button {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    padding: 0.55rem 1.2rem;
    border-radius: 2rem;
    background: var(--surface-background-color, var(--overlay-color, rgba(255, 255, 255, 0.08)));
    color: var(--foreground-color-primary, var(--primary-foreground-color, #fff));
    font-weight: 600;
    cursor: pointer;
    white-space: nowrap;
}
.enhanced-option-content .button:hover,
.enhanced-button:hover { background: var(--accent-color, var(--primary-accent-color, #7b5bf5)); }

.enhanced-link {
    display: block;
    padding: 0.8rem 1rem;
    border-radius: var(--border-radius, 0.75rem);
    background: var(--surface-background-color, var(--overlay-color, rgba(255, 255, 255, 0.05)));
    cursor: pointer;
}
.enhanced-link a { color: inherit; text-decoration: none; }
.enhanced-link-label { color: var(--foreground-color-primary, var(--primary-foreground-color, #fff)); font-weight: 600; }
.enhanced-link:hover { background: var(--accent-color, var(--primary-accent-color, #7b5bf5)); }

.marketplace-item-card {
    transition: border-color 0.2s, background-color 0.2s;
}
.marketplace-item-card:hover {
    border-color: rgba(255, 255, 255, 0.16) !important;
    background-color: rgba(255, 255, 255, 0.06) !important;
}
.marketplace-title {
    white-space: normal !important;
    overflow: visible !important;
    text-overflow: unset !important;
    word-break: break-word !important;
    max-width: none !important;
}
.marketplace-repo-btn:hover {
    background: rgba(255, 255, 255, 0.16) !important;
    color: #fff !important;
}
.modActionBtn {
    cursor: pointer;
    user-select: none;
    transition: all 0.2s ease-in-out;
}
.modActionBtn.install-button-container-yfcq5 {
    background-color: var(--action-background-color, var(--action-color, var(--accent-color, var(--primary-accent-color, #735bf2))));
    color: #fff;
}
.modActionBtn.install-button-container-yfcq5:hover {
    filter: brightness(1.1);
}
.modActionBtn.uninstall-button-container-oV4Yo {
    background-color: rgba(220, 38, 38, 0.78);
    color: #fff;
}
.modActionBtn.uninstall-button-container-oV4Yo:hover {
    background-color: rgba(220, 38, 38, 0.95);
}
.logo-WrsGF {
    max-width: 100%;
    max-height: 100%;
    object-fit: contain;
}
.enhanced-shader-group-title {
    color: var(--foreground-color-secondary, rgba(255, 255, 255, 0.6));
    font-size: 0.78rem;
    font-weight: 700;
    letter-spacing: 0.06em;
    text-transform: uppercase;
    margin: 0.9rem 0 0.45rem 0.2rem;
}
.enhanced-shader-grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(240px, 1fr));
    gap: 0.65rem;
    margin-bottom: 0.5rem;
}
.enhanced-shader-card {
    display: flex;
    flex-direction: column;
    align-items: stretch;
    gap: 0.35rem;
    padding: 0.85rem 1rem;
    border-radius: var(--border-radius, 0.75rem);
    border: 1px solid rgba(255, 255, 255, 0.08);
    background: var(--surface-background-color, var(--overlay-color, rgba(255, 255, 255, 0.05)));
    color: var(--foreground-color-primary, var(--primary-foreground-color, #fff));
    text-align: left;
    cursor: pointer;
    transition: border-color 0.2s, background-color 0.2s, opacity 0.2s;
}
.enhanced-shader-card:hover:not(:disabled) {
    border-color: rgba(255, 255, 255, 0.22);
    background: rgba(255, 255, 255, 0.09);
}
.enhanced-shader-card.active {
    border-color: var(--accent-color, var(--primary-accent-color, #7b5bf5));
    background: rgba(123, 91, 245, 0.18);
}
.enhanced-shader-card:disabled {
    opacity: 0.65;
    cursor: wait;
}
.enhanced-shader-card-top {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.5rem;
}
.enhanced-shader-card-name {
    font-weight: 600;
    font-size: 0.94rem;
}
.enhanced-shader-card-desc {
    font-size: 0.8rem;
    line-height: 1.35;
    color: var(--foreground-color-secondary, rgba(255, 255, 255, 0.58));
}
.enhanced-shader-badge {
    font-size: 0.72rem;
    font-weight: 700;
    padding: 0.14rem 0.5rem;
    border-radius: 999px;
    flex-shrink: 0;
}
.enhanced-shader-badge.ready {
    background: rgba(81, 207, 102, 0.18);
    color: #8ce99a;
}
.enhanced-shader-badge.download {
    background: rgba(255, 255, 255, 0.12);
    color: rgba(255, 255, 255, 0.82);
}
.enhanced-shader-badge.loading {
    background: rgba(252, 196, 25, 0.2);
    color: #ffe066;
}
#enhanced-plugins-list,
#enhanced-themes-list {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 1rem;
    width: 100%;
    box-sizing: border-box;
    align-items: stretch;
}
#enhanced-plugins-list > [name$="-box"],
#enhanced-themes-list > [name$="-box"] {
    display: flex;
    min-width: 0;
}
#enhanced-plugins-list > [name$="-box"] > .addon-container-lC5KN,
#enhanced-themes-list > [name$="-box"] > .addon-container-lC5KN {
    width: 100%;
    margin-bottom: 0 !important;
}
#enhanced-plugins-list > :not([name$="-box"]):not(.marketplace-item-card),
#enhanced-themes-list > :not([name$="-box"]):not(.marketplace-item-card) {
    grid-column: 1 / -1;
}
@media (max-width: 720px) {
    #enhanced-plugins-list,
    #enhanced-themes-list {
        grid-template-columns: 1fr;
    }
    .enhanced-option {
        flex-wrap: wrap;
    }
}
.enhanced-toolbar-row {
    flex-wrap: wrap;
}
.enhanced-layout-controls {
    margin-left: auto;
    display: flex;
    align-items: center;
    gap: 0.65rem;
    flex-wrap: wrap;
}
.enhanced-icon-button {
    width: 2.35rem;
    height: 2.35rem;
    padding: 0;
    border-radius: 50%;
    border: 1px solid rgba(255, 255, 255, 0.1);
    box-sizing: border-box;
}
.enhanced-icon-button.active {
    background: var(--accent-color, var(--primary-accent-color, #7b5bf5));
    border-color: transparent;
}
#enhanced[data-list-columns="1"] #enhanced-plugins-list,
#enhanced[data-list-columns="1"] #enhanced-themes-list {
    grid-template-columns: 1fr;
}
.enhanced-page-container.enhanced-wide-layout,
.enhanced-page-container.enhanced-wide-layout > #enhanced,
.enhanced-page-container.enhanced-wide-layout > #enhanced > .enhanced-category {
    max-width: none !important;
    width: 100% !important;
    flex: 1 1 100% !important;
    box-sizing: border-box;
}
#enhanced .enhanced-button:focus-visible,
#enhanced .enhanced-link:focus-visible,
#enhanced .enhanced-icon-button:focus-visible,
#enhanced .enhanced-shader-card:focus-visible,
#enhanced .modActionBtn:focus-visible,
#enhanced .marketplace-repo-btn:focus-visible,
#enhanced .toggle-container-lZfHP:focus-visible,
#enhanced .button-container-zVLH6:focus-visible,
#enhanced select:focus-visible,
#enhanced input:focus-visible {
    outline: 2px solid var(--accent-color, var(--primary-accent-color, #7b5bf5)) !important;
    outline-offset: 2px !important;
}
#enhanced .marketplace-item-card:focus-within,
#enhanced .enhanced-option:focus-within {
    border-color: var(--accent-color, var(--primary-accent-color, #7b5bf5)) !important;
}
.enhanced-catalog-controls {
    display: flex;
    flex-wrap: wrap;
    gap: 0.65rem;
    margin: 0.8rem 0 1rem;
}
.enhanced-catalog-controls input {
    flex: 1 1 15rem;
    min-width: 0;
}
.enhanced-catalog-controls input,
.enhanced-catalog-controls select,
.enhanced-catalog-controls button,
.enhanced-remove-mod {
    padding: 0.55rem 0.8rem;
    border: 1px solid rgba(255, 255, 255, 0.14);
    border-radius: 0.5rem;
    background: rgba(255, 255, 255, 0.08);
    color: #fff;
    font: inherit;
}
.enhanced-catalog-controls select,
.enhanced-catalog-controls button,
.enhanced-remove-mod { cursor: pointer; }
.enhanced-catalog-controls option { background: #202027; }
.enhanced-catalog-status {
    align-self: center;
    color: rgba(255, 255, 255, 0.55);
    font-size: 0.85rem;
}
.enhanced-remove-mod:hover { background: rgba(220, 60, 70, 0.3); }
#enhanced-plugins-list > [hidden],
#enhanced-themes-list > [hidden] { display: none !important; }
`;

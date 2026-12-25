import { shell } from "electron";
import { SELECTORS } from "../../../constants";
import Updater from "../../../core/Updater";
import Helpers from "../../../utils/Helpers";

interface RawUserProfile {
    _id?: string;
    name?: string;
    avatar?: number;
    gravatar?: string | null;
    isMaster?: boolean;
    locked?: boolean;
    selected?: boolean;
}

interface AccountCtxSnapshot {
    loggedIn: boolean;
    userProfiles: RawUserProfile[];
    maxProfiles: number;
    serverVersion: string | null;
}

const PROFILES_ATTR = "data-enhanced-account-profiles";
const HELP_ATTR = "data-enhanced-account-help";
const CHEVRON_SVG = `<svg class="enhanced-nav-chevron" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="9 6 15 12 9 18"></polyline></svg>`;
const LOCK_SVG = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="5" y="11" width="14" height="10" rx="2"></rect><path d="M8 11V7a4 4 0 0 1 8 0v4"></path></svg>`;
const PLUS_SVG = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="12" y1="5" x2="12" y2="19"></line><line x1="5" y1="12" x2="19" y2="12"></line></svg>`;
const EXTERNAL_SVG = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"></path><polyline points="15 3 21 3 21 9"></polyline><line x1="10" y1="14" x2="21" y2="3"></line></svg>`;
const GRAVATAR_RE = /^[0-9a-f]{64}$/i;

let helpExpanded = false;
let fetchInFlight = false;
let lastFetchAt = 0;
let lastRenderedSignature = "";
let lastAccountPageEl: Element | null = null;
let syncTimer: number | null = null;

function resolveProfileAvatarUrl(profile: RawUserProfile): string | null {
    if (typeof profile.gravatar === "string" && GRAVATAR_RE.test(profile.gravatar)) {
        return `https://gravatar.com/avatar/${profile.gravatar.toLowerCase()}?s=160&r=g&d=404`;
    }
    if (typeof profile.avatar === "number" && profile.avatar >= 0 && profile.avatar <= 11) {
        return `https://www.stremio.com/images/avatars/avatar-${profile.avatar}.png`;
    }
    return null;
}

function getProfileInitials(name: string): string {
    const trimmed = name.trim();
    if (!trimmed) return "?";
    return trimmed.slice(0, 2).toUpperCase();
}

async function fetchAccountSnapshot(): Promise<AccountCtxSnapshot | null> {
    try {
        const result = (await Helpers._eval(`(async () => {
            try {
                if (typeof core === "undefined" || !core || typeof core.getState !== "function") return null;
                const ctx = await core.getState("ctx");
                const ss = await core.getState("streaming_server").catch(() => null);
                const profile = ctx && ctx.profile ? ctx.profile : null;
                const user = profile && profile.auth ? profile.auth.user : null;
                const userProfiles = Array.isArray(ctx && ctx.userProfiles) ? ctx.userProfiles : [];
                const featureLimit = user && user.features && typeof user.features.profiles === "number"
                    ? user.features.profiles
                    : (profile && profile.hasPremium ? 6 : 1);
                const serverVersion = ss && ss.settings && ss.settings.type === "Ready" && ss.settings.content && ss.settings.content.serverVersion
                    ? String(ss.settings.content.serverVersion)
                    : null;
                return {
                    loggedIn: Boolean(user),
                    userProfiles: userProfiles.map((p) => ({
                        _id: p._id,
                        name: p.name,
                        avatar: p.avatar,
                        gravatar: p.gravatar || null,
                        isMaster: Boolean(p.isMaster),
                        locked: Boolean(p.locked),
                        selected: Boolean(p.selected),
                    })),
                    maxProfiles: featureLimit,
                    serverVersion,
                };
            } catch {
                return null;
            }
        })()`, 4000)) as AccountCtxSnapshot | null;
        if (!result || typeof result !== "object" || !("loggedIn" in result)) return null;
        return result;
    } catch {
        return null;
    }
}

function findAccountPage(): { page: HTMLElement; identityGroup: HTMLElement } | null {
    if (!location.hash.startsWith("#/settings/account")) return null;
    const identity = document.querySelector<HTMLElement>(`${SELECTORS.SETTINGS_PAGE} [class*="identity-"]`);
    if (!identity) return null;
    const page = identity.closest<HTMLElement>(SELECTORS.SETTINGS_PAGE);
    const identityGroup = identity.closest<HTMLElement>('section[class*="group-"]');
    if (!page || !identityGroup) return null;
    return { page, identityGroup };
}

function openExternalLink(url: string): void {
    shell.openExternal(url).catch(() => {});
}

function renderProfilesSection(
    page: HTMLElement,
    identityGroup: HTMLElement,
    snapshot: AccountCtxSnapshot
): void {
    const existing = page.querySelector<HTMLElement>(`[${PROFILES_ATTR}]`);
    if (!snapshot.loggedIn) {
        existing?.remove();
        return;
    }

    const profiles = snapshot.userProfiles;
    const signature = JSON.stringify({ profiles, max: snapshot.maxProfiles });
    if (existing && signature === lastRenderedSignature) return;
    lastRenderedSignature = signature;

    const section = existing ?? document.createElement("section");
    section.setAttribute(PROFILES_ATTR, "true");
    section.className = "enhanced-account-section enhanced-account-profiles";
    section.innerHTML = "";

    const header = document.createElement("div");
    header.className = "enhanced-account-section-head";
    const title = document.createElement("h2");
    title.className = "enhanced-account-section-title";
    title.textContent = "Manage profiles";
    header.appendChild(title);

    const headRight = document.createElement("div");
    headRight.className = "enhanced-account-head-actions";
    if (profiles.length > 0) {
        const count = document.createElement("span");
        count.className = "enhanced-account-count";
        count.textContent = snapshot.maxProfiles > 1
            ? `${profiles.length} / ${snapshot.maxProfiles}`
            : `${profiles.length}`;
        headRight.appendChild(count);
    }
    const manageAll = document.createElement("a");
    manageAll.className = "enhanced-account-pill-btn";
    manageAll.href = "#/settings/manage-profiles";
    manageAll.textContent = "Manage all";
    headRight.appendChild(manageAll);
    header.appendChild(headRight);
    section.appendChild(header);

    const card = document.createElement("div");
    card.className = "enhanced-account-card";

    const grid = document.createElement("div");
    grid.className = "enhanced-profiles-grid";

    for (const profile of profiles) {
        const id = typeof profile._id === "string" ? profile._id : "";
        const name = typeof profile.name === "string" && profile.name.trim() ? profile.name.trim() : "Profile";
        const item = document.createElement("a");
        item.className = `enhanced-profile-card${profile.selected ? " selected" : ""}`;
        item.href = id ? `#/settings/manage-profiles/${encodeURIComponent(id)}` : "#/settings/manage-profiles";
        item.title = `Edit ${name}`;

        const avatarWrap = document.createElement("div");
        avatarWrap.className = "enhanced-profile-avatar";
        const avatarUrl = resolveProfileAvatarUrl(profile);
        if (avatarUrl) {
            const img = document.createElement("img");
            img.src = avatarUrl;
            img.alt = name;
            img.loading = "lazy";
            img.addEventListener("error", () => {
                avatarWrap.textContent = getProfileInitials(name);
            }, { once: true });
            avatarWrap.appendChild(img);
        } else {
            avatarWrap.textContent = getProfileInitials(name);
        }
        item.appendChild(avatarWrap);

        const meta = document.createElement("div");
        meta.className = "enhanced-profile-meta";

        const nameEl = document.createElement("div");
        nameEl.className = "enhanced-profile-name";
        nameEl.textContent = name;
        meta.appendChild(nameEl);

        const badges = document.createElement("div");
        badges.className = "enhanced-profile-badges";
        if (profile.isMaster) {
            const admin = document.createElement("span");
            admin.className = "enhanced-profile-badge admin";
            admin.textContent = "Admin";
            badges.appendChild(admin);
        }
        if (profile.selected) {
            const active = document.createElement("span");
            active.className = "enhanced-profile-badge active";
            active.textContent = "Active";
            badges.appendChild(active);
        }
        if (profile.locked) {
            const lock = document.createElement("span");
            lock.className = "enhanced-profile-badge locked";
            lock.innerHTML = `${LOCK_SVG}PIN`;
            badges.appendChild(lock);
        }
        if (badges.childElementCount > 0) meta.appendChild(badges);
        item.appendChild(meta);
        grid.appendChild(item);
    }

    const canAdd = snapshot.maxProfiles <= 1 || profiles.length < snapshot.maxProfiles;
    if (canAdd) {
        const addCard = document.createElement("a");
        addCard.className = "enhanced-profile-card enhanced-profile-add";
        addCard.href = "#/settings/manage-profiles/add";
        addCard.title = "Add profile";

        const iconWrap = document.createElement("div");
        iconWrap.className = "enhanced-profile-avatar enhanced-profile-add-icon";
        iconWrap.innerHTML = PLUS_SVG;
        addCard.appendChild(iconWrap);

        const meta = document.createElement("div");
        meta.className = "enhanced-profile-meta";
        const label = document.createElement("div");
        label.className = "enhanced-profile-name";
        label.textContent = "Add profile";
        meta.appendChild(label);
        addCard.appendChild(meta);
        grid.appendChild(addCard);
    }

    card.appendChild(grid);
    section.appendChild(card);

    if (!existing) {
        identityGroup.after(section);
    }
}

function createExternalRow(label: string, description: string, url: string, btnLabel = "Open"): HTMLElement {
    const row = document.createElement("div");
    row.className = "enhanced-account-row";

    const info = document.createElement("div");
    info.className = "enhanced-account-row-info";
    const lbl = document.createElement("div");
    lbl.className = "enhanced-account-row-label";
    lbl.textContent = label;
    info.appendChild(lbl);
    if (description) {
        const desc = document.createElement("div");
        desc.className = "enhanced-account-row-desc";
        desc.textContent = description;
        info.appendChild(desc);
    }
    row.appendChild(info);

    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "enhanced-account-pill-btn";
    btn.innerHTML = `<span>${btnLabel}</span>${EXTERNAL_SVG}`;
    btn.addEventListener("click", (e) => {
        e.preventDefault();
        e.stopPropagation();
        openExternalLink(url);
    });
    row.appendChild(btn);
    return row;
}

function createVersionRow(label: string, value: string): HTMLElement {
    const row = document.createElement("div");
    row.className = "enhanced-account-row compact";
    const lbl = document.createElement("div");
    lbl.className = "enhanced-account-row-label";
    lbl.textContent = label;
    const val = document.createElement("div");
    val.className = "enhanced-account-row-value";
    val.textContent = value;
    val.title = value;
    row.appendChild(lbl);
    row.appendChild(val);
    return row;
}

function renderHelpSection(page: HTMLElement, serverVersion: string | null): void {
    const existing = page.querySelector<HTMLElement>(`[${HELP_ATTR}]`);
    if (existing) {
        const serverVal = existing.querySelector<HTMLElement>("[data-enhanced-server-ver]");
        if (serverVal) {
            serverVal.textContent = serverVersion || "Unavailable";
        }
        return;
    }

    const section = document.createElement("section");
    section.setAttribute(HELP_ATTR, "true");
    section.className = "enhanced-account-section enhanced-account-help";

    const toggle = document.createElement("div");
    toggle.className = `enhanced-account-help-toggle enhanced-nav-toggle${helpExpanded ? " expanded" : ""}`;
    toggle.setAttribute("role", "button");
    toggle.setAttribute("tabindex", "0");
    toggle.setAttribute("aria-expanded", helpExpanded ? "true" : "false");
    toggle.setAttribute("aria-controls", "enhanced-account-help-body");

    const title = document.createElement("h2");
    title.className = "enhanced-account-section-title";
    title.textContent = "Help and about";
    toggle.appendChild(title);
    toggle.insertAdjacentHTML("beforeend", CHEVRON_SVG);

    const body = document.createElement("div");
    body.id = "enhanced-account-help-body";
    body.className = `enhanced-nav-items${helpExpanded ? " expanded" : ""}`;
    body.setAttribute("aria-hidden", helpExpanded ? "false" : "true");

    const inner = document.createElement("div");
    inner.className = "enhanced-nav-items-inner enhanced-account-help-inner";

    const supportCard = document.createElement("div");
    supportCard.className = "enhanced-account-card";
    supportCard.appendChild(
        createExternalRow("Support", "Help center and troubleshooting on stremio.zendesk.com.", "https://stremio.zendesk.com/hc/en-us")
    );
    inner.appendChild(supportCard);

    const aboutLabel = document.createElement("div");
    aboutLabel.className = "enhanced-account-subhead";
    aboutLabel.textContent = "About";
    inner.appendChild(aboutLabel);

    const imberioVersion = `v${Updater.getCurrentVersion()}`;
    const electronVersion = process.versions.electron || "unknown";
    const chromeVersion = process.versions.chrome || "unknown";
    const aboutCard = document.createElement("div");
    aboutCard.className = "enhanced-account-card";
    aboutCard.appendChild(createVersionRow("iMBerio version", imberioVersion));
    aboutCard.appendChild(createVersionRow("Electron version", electronVersion));
    aboutCard.appendChild(createVersionRow("Chromium version", chromeVersion));
    const serverRow = createVersionRow("Server version", serverVersion || "Unavailable");
    const serverValEl = serverRow.querySelector<HTMLElement>(".enhanced-account-row-value");
    if (serverValEl) serverValEl.setAttribute("data-enhanced-server-ver", "true");
    aboutCard.appendChild(serverRow);

    const copyRow = document.createElement("div");
    copyRow.className = "enhanced-account-row compact";
    const copySpacer = document.createElement("div");
    copySpacer.className = "enhanced-account-row-desc";
    copySpacer.textContent = "Copy diagnostics for bug reports.";
    const copyBtn = document.createElement("button");
    copyBtn.type = "button";
    copyBtn.className = "enhanced-account-pill-btn";
    copyBtn.textContent = "Copy version details";
    copyBtn.addEventListener("click", () => {
        const curServer = aboutCard.querySelector<HTMLElement>("[data-enhanced-server-ver]")?.textContent || "Unavailable";
        const details = [
            `iMBerio: ${imberioVersion}`,
            `Electron: ${electronVersion}`,
            `Chromium: ${chromeVersion}`,
            `Server: ${curServer}`,
            `Platform: ${process.platform} (${process.arch})`,
        ].join("\n");
        navigator.clipboard.writeText(details).then(() => {
            copyBtn.textContent = "Copied!";
            Helpers.createToast("enhancedVersionsCopied", "Copied", "Version details copied to clipboard.", "info", 2500);
            window.setTimeout(() => { copyBtn.textContent = "Copy version details"; }, 1800);
        }).catch(() => {
            Helpers.createToast("enhancedVersionsCopied", "Copy Failed", "Could not access clipboard.", "fail", 2500);
        });
    });
    copyRow.appendChild(copySpacer);
    copyRow.appendChild(copyBtn);
    aboutCard.appendChild(copyRow);
    inner.appendChild(aboutCard);

    const legalLabel = document.createElement("div");
    legalLabel.className = "enhanced-account-subhead";
    legalLabel.textContent = "Legal";
    inner.appendChild(legalLabel);

    const legalCard = document.createElement("div");
    legalCard.className = "enhanced-account-card";
    legalCard.appendChild(createExternalRow("Terms of Service", "", "https://www.stremio.com/tos"));
    legalCard.appendChild(createExternalRow("Privacy Policy", "", "https://www.stremio.com/privacy"));
    legalCard.appendChild(createExternalRow("Stremio Web Source", "", "https://github.com/stremio/stremio-web"));
    inner.appendChild(legalCard);

    body.appendChild(inner);
    section.appendChild(toggle);
    section.appendChild(body);

    const setExpanded = (next: boolean) => {
        helpExpanded = next;
        toggle.classList.toggle("expanded", next);
        toggle.setAttribute("aria-expanded", next ? "true" : "false");
        body.classList.toggle("expanded", next);
        body.setAttribute("aria-hidden", next ? "false" : "true");
    };
    const onToggle = (e: Event) => {
        e.preventDefault();
        e.stopPropagation();
        setExpanded(!helpExpanded);
    };
    toggle.addEventListener("click", onToggle);
    toggle.addEventListener("keydown", (e) => {
        if (e.key === "Enter" || e.key === " ") onToggle(e);
    });

    page.appendChild(section);
}

function cleanupAccountInjections(): void {
    document.querySelectorAll(`[${PROFILES_ATTR}], [${HELP_ATTR}]`).forEach((el) => el.remove());
}

function runSyncAccountPage(): void {
    try {
        const found = findAccountPage();
        if (!found) {
            cleanupAccountInjections();
            lastAccountPageEl = null;
            lastRenderedSignature = "";
            lastFetchAt = 0;
            helpExpanded = false;
            return;
        }

        const { page } = found;
        if (lastAccountPageEl !== page) {
            lastAccountPageEl = page;
            lastRenderedSignature = "";
            lastFetchAt = 0;
            helpExpanded = false;
        }

        renderHelpSection(page, null);

        if (fetchInFlight || Date.now() - lastFetchAt < 1500) return;
        fetchInFlight = true;
        lastFetchAt = Date.now();
        void fetchAccountSnapshot()
            .then((snapshot) => {
                if (!snapshot) return;
                const current = findAccountPage();
                if (!current || current.page !== page) return;
                renderProfilesSection(current.page, current.identityGroup, snapshot);
                renderHelpSection(current.page, snapshot.serverVersion);
            })
            .catch(() => {})
            .finally(() => {
                fetchInFlight = false;
            });
    } catch {
        // Never disrupt Stremio's native Account page
    }
}

export function syncAccountPage(): void {
    if (!location.hash.startsWith("#/settings/account")) {
        if (syncTimer !== null) {
            window.clearTimeout(syncTimer);
            syncTimer = null;
        }
        cleanupAccountInjections();
        lastAccountPageEl = null;
        lastRenderedSignature = "";
        lastFetchAt = 0;
        helpExpanded = false;
        return;
    }
    if (syncTimer !== null) return;
    syncTimer = window.setTimeout(() => {
        syncTimer = null;
        runSyncAccountPage();
    }, 60);
}

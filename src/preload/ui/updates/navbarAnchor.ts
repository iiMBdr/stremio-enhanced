/**
 * Finds the currently visible top-right horizontal navbar anchor in Stremio Web.
 * Stremio keeps previous routes mounted in stacked `.route-container` nodes;
 * naive `document.querySelector` often matches an inactive/hidden route's navbar,
 * causing injected update pills to vanish until Ctrl+R.
 */
function isElementVisible(el: HTMLElement): boolean {
    if (!el.isConnected) return false;
    const rect = el.getBoundingClientRect();
    if (rect.width < 80 || rect.height < 16) return false;
    let cur: HTMLElement | null = el;
    while (cur && cur !== document.documentElement) {
        const style = window.getComputedStyle(cur);
        if (style.display === "none" || style.visibility === "hidden" || parseFloat(style.opacity) <= 0.01) {
            return false;
        }
        cur = cur.parentElement;
    }
    return true;
}

export function findVisibleNavbarAnchor(): HTMLElement | null {
    const navbars = Array.from(document.querySelectorAll<HTMLElement>('[class*="horizontal-nav-bar"]'));
    // Iterate from last to first because Stremio stacks active routes at the end of the DOM.
    for (let i = navbars.length - 1; i >= 0; i--) {
        const nav = navbars[i];
        if (!isElementVisible(nav)) continue;
        const buttonsContainer =
            nav.querySelector<HTMLElement>('[class*="buttons-container"]') ||
            nav.querySelector<HTMLElement>('[class*="menu-button-container"]')?.parentElement;
        if (buttonsContainer && isElementVisible(buttonsContainer)) {
            return buttonsContainer;
        }
        return nav;
    }
    return null;
}

export function isMountedInAnchor(el: HTMLElement | null, anchor: HTMLElement | null): boolean {
    return Boolean(el && el.isConnected && anchor && el.parentElement === anchor);
}

const listeners = new Set<() => void>();
let observerStarted = false;
let scheduledRaf: number | null = null;

function scheduleNotify(): void {
    if (scheduledRaf !== null) return;
    scheduledRaf = requestAnimationFrame(() => {
        scheduledRaf = null;
        for (const fn of listeners) {
            try {
                fn();
            } catch {
                // ignore listener error
            }
        }
    });
}

function ensureObserverStarted(): void {
    if (observerStarted) return;
    observerStarted = true;

    const attach = () => {
        if (!document.body) return;
        const obs = new MutationObserver(scheduleNotify);
        obs.observe(document.body, { childList: true, subtree: true });
    };

    if (document.body) attach();
    else window.addEventListener("DOMContentLoaded", attach, { once: true });

    window.addEventListener("hashchange", scheduleNotify);
    window.addEventListener("popstate", scheduleNotify);
    window.addEventListener("resize", scheduleNotify);
}

export function onNavbarChange(cb: () => void): () => void {
    listeners.add(cb);
    ensureObserverStarted();
    return () => {
        listeners.delete(cb);
    };
}

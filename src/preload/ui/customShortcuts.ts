import { webFrame } from 'electron';

let initialized = false;

const MAIN_WORLD_CUSTOM_SHORTCUTS_SCRIPT = `
(() => {
    'use strict';

    if (window.__STREMIO_ENHANCED_CUSTOM_SHORTCUTS__) return;
    window.__STREMIO_ENHANCED_CUSTOM_SHORTCUTS__ = true;

    const STORAGE_KEY = 'stremio_enhanced_custom_shortcuts_v1';
    const STYLE_ID = 'stremio-enhanced-custom-shortcuts-style';
    const MODIFIER_CODES = new Set([
        'ControlLeft', 'ControlRight',
        'ShiftLeft', 'ShiftRight',
        'AltLeft', 'AltRight',
        'MetaLeft', 'MetaRight',
    ]);
    const GENERAL_DEFAULT_SIGS = new Set([
        'Ctrl+Minus',
        'Ctrl+Equal',
        'Ctrl+Digit0',
        'Digit0',
        'Backspace',
        'Ctrl+Backspace',
        'KeyF',
        'Ctrl+Slash',
        'Ctrl+KeyG',
    ]);

    const KEYCODE_MAP = {
        Backspace: 8,
        Tab: 9,
        Enter: 13,
        Escape: 27,
        Space: 32,
        PageUp: 33,
        PageDown: 34,
        End: 35,
        Home: 36,
        ArrowLeft: 37,
        ArrowUp: 38,
        ArrowRight: 39,
        ArrowDown: 40,
        Insert: 45,
        Delete: 46,
        Semicolon: 186,
        Equal: 187,
        Comma: 188,
        Minus: 189,
        Period: 190,
        Slash: 191,
        Backquote: 192,
        BracketLeft: 219,
        Backslash: 220,
        BracketRight: 221,
        Quote: 222,
    };

    const CODE_TO_KEY = {
        Space: ' ',
        Escape: 'Escape',
        Backspace: 'Backspace',
        Tab: 'Tab',
        Enter: 'Enter',
        Delete: 'Delete',
        Insert: 'Insert',
        Home: 'Home',
        End: 'End',
        PageUp: 'PageUp',
        PageDown: 'PageDown',
        ArrowUp: 'ArrowUp',
        ArrowDown: 'ArrowDown',
        ArrowLeft: 'ArrowLeft',
        ArrowRight: 'ArrowRight',
        Minus: '-',
        Equal: '=',
        BracketLeft: '[',
        BracketRight: ']',
        Backslash: '\\u005c',
        Semicolon: ';',
        Quote: "'",
        Comma: ',',
        Period: '.',
        Slash: '/',
        Backquote: '\\u0060',
    };

    const CODE_TO_LABEL = {
        Space: 'Space',
        Escape: 'Esc',
        Backspace: 'Backspace',
        Tab: 'Tab',
        Enter: 'Enter',
        Delete: 'Del',
        Insert: 'Ins',
        Home: 'Home',
        End: 'End',
        PageUp: 'PgUp',
        PageDown: 'PgDn',
        ArrowUp: '↑',
        ArrowDown: '↓',
        ArrowLeft: '←',
        ArrowRight: '→',
        Minus: '-',
        Equal: '=',
        BracketLeft: '[',
        BracketRight: ']',
        Backslash: '\\u005c',
        Semicolon: ';',
        Quote: "'",
        Comma: ',',
        Period: '.',
        Slash: '/',
        Backquote: '\\u0060',
    };

    function getKeyCodeForCode(code) {
        if (KEYCODE_MAP[code]) return KEYCODE_MAP[code];
        if (/^Key[A-Z]$/.test(code)) return code.charCodeAt(3);
        if (/^Digit[0-9]$/.test(code)) return code.charCodeAt(5);
        if (/^F([1-9]|1[0-2])$/.test(code)) return 111 + parseInt(code.slice(1), 10);
        if (/^Numpad[0-9]$/.test(code)) return 96 + parseInt(code.slice(6), 10);
        return 0;
    }

    function getKeyForCode(code) {
        if (CODE_TO_KEY[code]) return CODE_TO_KEY[code];
        if (/^Key[A-Z]$/.test(code)) return code.slice(3).toLowerCase();
        if (/^Digit[0-9]$/.test(code)) return code.slice(5);
        if (/^F([1-9]|1[0-2])$/.test(code)) return code;
        if (/^Numpad[0-9]$/.test(code)) return code.slice(6);
        return code;
    }

    function getDisplayLabelForCode(code) {
        if (CODE_TO_LABEL[code]) return CODE_TO_LABEL[code];
        if (/^Key[A-Z]$/.test(code)) return code.slice(3);
        if (/^Digit[0-9]$/.test(code)) return code.slice(5);
        if (/^F([1-9]|1[0-2])$/.test(code)) return code;
        if (/^Numpad/.test(code)) return 'Num ' + code.slice(6);
        return code;
    }

    function makeSignature(spec) {
        const parts = [];
        if (spec.ctrl) parts.push('Ctrl');
        if (spec.alt) parts.push('Alt');
        if (spec.shift) parts.push('Shift');
        if (spec.meta) parts.push('Meta');
        parts.push(spec.code);
        return parts.join('+');
    }

    function specToDisplayTokens(spec) {
        const tokens = [];
        if (spec.ctrl) tokens.push('Ctrl');
        if (spec.alt) tokens.push('Alt');
        if (spec.shift) tokens.push('⇧ Shift');
        if (spec.meta) tokens.push('⌘');
        tokens.push(getDisplayLabelForCode(spec.code));
        return tokens;
    }

    function parseKbdTokenToSpecPart(rawText) {
        const t = String(rawText || '').trim();
        const lower = t.toLowerCase();
        if (lower === 'ctrl' || lower === 'control') return { mod: 'ctrl' };
        if (lower === 'alt' || lower === 'option') return { mod: 'alt' };
        if (lower.includes('shift') || t.includes('⇧')) return { mod: 'shift' };
        if (lower === 'meta' || lower === 'cmd' || lower === 'command' || t === '⌘') return { mod: 'meta' };

        if (lower.includes('space') || t.includes('المسافة')) return { code: 'Space' };
        if (lower === 'esc' || lower === 'escape') return { code: 'Escape' };
        if (lower === 'backspace') return { code: 'Backspace' };
        if (lower === 'tab') return { code: 'Tab' };
        if (lower === 'enter' || lower === 'return') return { code: 'Enter' };
        if (t === '↑' || lower === 'arrowup') return { code: 'ArrowUp' };
        if (t === '↓' || lower === 'arrowdown') return { code: 'ArrowDown' };
        if (t === '←' || lower === 'arrowleft') return { code: 'ArrowLeft' };
        if (t === '→' || lower === 'arrowright') return { code: 'ArrowRight' };
        if (t === '-') return { code: 'Minus' };
        if (t === '=' || t === '+') return { code: 'Equal' };
        if (t === '/') return { code: 'Slash' };
        if (t === '[') return { code: 'BracketLeft' };
        if (t === ']') return { code: 'BracketRight' };
        if (t === ';') return { code: 'Semicolon' };
        if (t === ',') return { code: 'Comma' };
        if (t === '.') return { code: 'Period' };
        if (/^[A-Za-z]$/.test(t)) return { code: 'Key' + t.toUpperCase() };
        if (/^[0-9]$/.test(t)) return { code: 'Digit' + t };
        if (/^F([1-9]|1[0-2])$/i.test(t)) return { code: t.toUpperCase() };
        return null;
    }

    function parseComboElementToSpec(comboEl) {
        const kbds = Array.from(comboEl.querySelectorAll('kbd'));
        if (kbds.length === 0) return null;

        // Skip range shortcuts like "1 to 6"
        const seps = Array.from(comboEl.children).filter(
            (el) => el.tagName !== 'KBD' && !el.classList.contains('se-kb-reset')
        );
        const hasRangeSep = seps.some((el) => {
            const txt = (el.textContent || '').trim().toLowerCase();
            return txt === 'to' || txt === 'إلى';
        });
        if (hasRangeSep) return null;

        const spec = { code: '', ctrl: false, alt: false, shift: false, meta: false };
        for (const kbd of kbds) {
            const parsed = parseKbdTokenToSpecPart(kbd.textContent);
            if (!parsed) return null;
            if (parsed.mod) {
                spec[parsed.mod] = true;
            } else if (parsed.code) {
                spec.code = parsed.code;
            }
        }
        if (!spec.code) return null;
        return spec;
    }

    function loadBindings() {
        try {
            const raw = localStorage.getItem(STORAGE_KEY);
            if (!raw) return {};
            const parsed = JSON.parse(raw);
            return parsed && typeof parsed === 'object' ? parsed : {};
        } catch {
            return {};
        }
    }

    function saveBindings(map) {
        try {
            localStorage.setItem(STORAGE_KEY, JSON.stringify(map));
        } catch (err) {
            console.warn('[CustomShortcuts] Failed to save bindings:', err);
        }
    }

    let bindings = loadBindings();
    let recordingTarget = null;
    let isReplaying = false;
    let recentlyRecordedCode = null;
    const activeRemaps = new Map();
    const activeSuppressed = new Set();

    function isPlayerRoute() {
        const h = window.location.hash || '';
        return h.startsWith('#/player') || h.includes('/player/');
    }

    function isTypingTarget(target) {
        if (!(target instanceof HTMLElement)) return false;
        const tag = target.tagName;
        if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
        if (target.isContentEditable) return true;
        return false;
    }

    function eventToSpec(e) {
        let code = e.code;
        if (!code || code === 'Unidentified') {
            if (e.key === ' ') code = 'Space';
            else if (e.key && e.key.length === 1 && /[a-zA-Z]/.test(e.key)) code = 'Key' + e.key.toUpperCase();
            else if (e.key && e.key.length === 1 && /[0-9]/.test(e.key)) code = 'Digit' + e.key;
            else code = e.key || '';
        }
        if (!code) return null;
        return {
            code,
            ctrl: Boolean(e.ctrlKey),
            alt: Boolean(e.altKey),
            shift: Boolean(e.shiftKey),
            meta: Boolean(e.metaKey),
        };
    }

    function dispatchSyntheticKey(type, spec, repeat) {
        const key = getKeyForCode(spec.code);
        const keyCode = getKeyCodeForCode(spec.code);
        const active = document.activeElement;
        const target =
            (active && active.isConnected && active !== document.body
                ? active
                : document.body) || window;

        const ev = new KeyboardEvent(type, {
            key,
            code: spec.code,
            ctrlKey: Boolean(spec.ctrl),
            altKey: Boolean(spec.alt),
            shiftKey: Boolean(spec.shift),
            metaKey: Boolean(spec.meta),
            repeat: type === 'keydown' ? Boolean(repeat) : false,
            bubbles: true,
            cancelable: true,
            composed: true,
        });
        try {
            Object.defineProperty(ev, 'keyCode', { value: keyCode });
            Object.defineProperty(ev, 'which', { value: keyCode });
        } catch {}

        isReplaying = true;
        try {
            target.dispatchEvent(ev);
        } finally {
            isReplaying = false;
        }
    }

    // Global capture-phase keydown interceptor: handles recording + custom key remapping
    window.addEventListener(
        'keydown',
        (e) => {
            if (isReplaying) return;

            // 1. Recording mode on the Shortcuts page
            if (recordingTarget) {
                if (MODIFIER_CODES.has(e.code)) return;
                e.preventDefault();
                e.stopImmediatePropagation();

                const newSpec = eventToSpec(e);
                const rec = recordingTarget;
                recentlyRecordedCode = e.code;
                stopRecording();
                if (!newSpec) return;

                const newSig = makeSignature(newSpec);
                const defaultSig = makeSignature(rec.defaultSpec);

                if (newSig === defaultSig) {
                    delete bindings[rec.id];
                } else {
                    bindings[rec.id] = {
                        scope: rec.scope,
                        defaultSpec: rec.defaultSpec,
                        customSpec: newSpec,
                    };
                }
                saveBindings(bindings);
                renderComboVisual(rec.comboEl, rec.id, rec.defaultSpec, rec.scope, true);
                updateResetAllVisibility();
                return;
            }

            // 2. Normal playback / navigation key remapping
            if (isTypingTarget(e.target)) return;
            if (MODIFIER_CODES.has(e.code)) return;

            // If key is already held in an active remap, continue forwarding repeats cleanly
            if (e.repeat && activeRemaps.has(e.code)) {
                const activeRemap = activeRemaps.get(e.code);
                e.preventDefault();
                e.stopImmediatePropagation();
                dispatchSyntheticKey('keydown', activeRemap.defaultSpec, true);
                return;
            }

            const entries = Object.values(bindings);
            if (entries.length === 0) return;

            const pressedSpec = eventToSpec(e);
            if (!pressedSpec) return;
            const pressedSig = makeSignature(pressedSpec);
            const inPlayer = isPlayerRoute();

            const activeScopes = inPlayer ? ['player', 'general'] : ['general'];

            // A) Check if pressed key matches a custom binding -> dispatch its target default key!
            for (const scope of activeScopes) {
                const match = entries.find(
                    (b) => b && b.scope === scope && b.customSpec && makeSignature(b.customSpec) === pressedSig
                );
                if (match) {
                    e.preventDefault();
                    e.stopImmediatePropagation();
                    activeRemaps.set(e.code, { defaultSpec: match.defaultSpec, scope: match.scope });
                    dispatchSyntheticKey('keydown', match.defaultSpec, e.repeat);
                    return;
                }
            }

            // B) If pressed key is an OLD default that was rebound away in this scope, suppress it
            //    so the old key doesn't also trigger the rebound action.
            for (const scope of activeScopes) {
                const reboundAway = entries.find(
                    (b) =>
                        b &&
                        b.scope === scope &&
                        b.defaultSpec &&
                        b.customSpec &&
                        makeSignature(b.defaultSpec) === pressedSig &&
                        makeSignature(b.customSpec) !== pressedSig
                );
                if (reboundAway) {
                    // Never block Escape outside player so modals/menus can still close
                    if (!inPlayer && pressedSig === 'Escape') return;
                    e.preventDefault();
                    e.stopImmediatePropagation();
                    activeSuppressed.add(e.code);
                    return;
                }
            }
        },
        true
    );

    // Global capture-phase keyup interceptor: required for Stremio's useKeyboardSeek (commit + stopHold),
    // Space play/pause & 2x speed hold, and KeyD statistics hold!
    window.addEventListener(
        'keyup',
        (e) => {
            if (isReplaying) return;

            if (recentlyRecordedCode && e.code === recentlyRecordedCode) {
                recentlyRecordedCode = null;
                e.preventDefault();
                e.stopImmediatePropagation();
                return;
            }

            if (recordingTarget) {
                if (!MODIFIER_CODES.has(e.code)) {
                    e.preventDefault();
                    e.stopImmediatePropagation();
                }
                return;
            }

            if (activeRemaps.has(e.code)) {
                const remap = activeRemaps.get(e.code);
                activeRemaps.delete(e.code);
                e.preventDefault();
                e.stopImmediatePropagation();
                dispatchSyntheticKey('keyup', remap.defaultSpec, false);
                return;
            }

            if (activeSuppressed.has(e.code)) {
                activeSuppressed.delete(e.code);
                e.preventDefault();
                e.stopImmediatePropagation();
                return;
            }
        },
        true
    );

    // Flush any held remapped keys if the window loses focus so seek/hold never gets stuck
    window.addEventListener('blur', () => {
        if (activeRemaps.size > 0) {
            const pending = Array.from(activeRemaps.values());
            activeRemaps.clear();
            for (const remap of pending) {
                dispatchSyntheticKey('keyup', remap.defaultSpec, false);
            }
        }
        activeSuppressed.clear();
        recentlyRecordedCode = null;
    });

    function startRecordingForCombo(comboEl) {
        const id = comboEl.dataset.seKbId;
        const scope = comboEl.dataset.seKbScope || 'general';
        let defaultSpec = null;
        try { defaultSpec = JSON.parse(comboEl.dataset.seKbDefault || 'null'); } catch {}
        if (!id || !defaultSpec) return;

        // Clicking the currently recording pill cancels recording cleanly
        if (recordingTarget && recordingTarget.id === id) {
            stopRecording();
            return;
        }
        if (recordingTarget) stopRecording();

        const pill = comboEl.querySelector(':scope > .se-kb-editable');
        if (!pill) return;

        const kbdClass = comboEl.dataset.seKbKbdClass || '';
        recordingTarget = { comboEl, id, defaultSpec, scope };
        pill.dataset.seKbRenderedKey = '__recording__';
        pill.classList.add('se-kb-recording');
        pill.innerHTML = '';
        const kbd = document.createElement('kbd');
        if (kbdClass) kbd.className = kbdClass;
        kbd.textContent = 'Press any key...';
        pill.appendChild(kbd);
    }

    // Capture-phase mousedown delegation: instant 1-click recording & reset (immune to DOM re-render click cancellation)
    document.addEventListener(
        'mousedown',
        (e) => {
            if (e.button !== 0) return;
            const target = e.target;
            if (!(target instanceof Element)) {
                if (recordingTarget) stopRecording();
                return;
            }

            const resetBtn = target.closest('.se-kb-reset');
            if (resetBtn) {
                const comboEl = resetBtn.closest('[data-se-kb-id]');
                if (comboEl) {
                    e.preventDefault();
                    e.stopImmediatePropagation();
                    const id = comboEl.dataset.seKbId;
                    const scope = comboEl.dataset.seKbScope || 'general';
                    let defaultSpec = null;
                    try { defaultSpec = JSON.parse(comboEl.dataset.seKbDefault || 'null'); } catch {}
                    if (recordingTarget && recordingTarget.id === id) stopRecording();
                    if (id) {
                        delete bindings[id];
                        saveBindings(bindings);
                        if (defaultSpec) renderComboVisual(comboEl, id, defaultSpec, scope, true);
                        updateResetAllVisibility();
                    }
                    return;
                }
            }

            const pill = target.closest('.se-kb-editable');
            if (pill) {
                const comboEl = pill.closest('[data-se-kb-id]');
                if (comboEl) {
                    e.preventDefault();
                    e.stopImmediatePropagation();
                    startRecordingForCombo(comboEl);
                    return;
                }
            }

            if (recordingTarget) {
                stopRecording();
            }
        },
        true
    );

    // Swallow trailing click events on editable pills/reset buttons so Stremio doesn't intercept them
    document.addEventListener(
        'click',
        (e) => {
            const target = e.target;
            if (!(target instanceof Element)) return;
            if (target.closest('.se-kb-editable') || target.closest('.se-kb-reset')) {
                e.preventDefault();
                e.stopImmediatePropagation();
            }
        },
        true
    );

    // Right-click on a modified pill resets it cleanly
    document.addEventListener(
        'contextmenu',
        (e) => {
            const target = e.target;
            if (!(target instanceof Element)) return;
            const pill = target.closest('.se-kb-editable');
            if (!pill) return;
            const comboEl = pill.closest('[data-se-kb-id]');
            if (!comboEl) return;
            const id = comboEl.dataset.seKbId;
            if (!id || !bindings[id]) return;
            e.preventDefault();
            e.stopImmediatePropagation();
            const scope = comboEl.dataset.seKbScope || 'general';
            let defaultSpec = null;
            try { defaultSpec = JSON.parse(comboEl.dataset.seKbDefault || 'null'); } catch {}
            if (recordingTarget && recordingTarget.id === id) stopRecording();
            delete bindings[id];
            saveBindings(bindings);
            if (defaultSpec) renderComboVisual(comboEl, id, defaultSpec, scope, true);
            updateResetAllVisibility();
        },
        true
    );

    function stopRecording() {
        if (!recordingTarget) return;
        const { comboEl, id, defaultSpec, scope } = recordingTarget;
        recordingTarget = null;
        if (comboEl && comboEl.isConnected) {
            const pill = comboEl.querySelector(':scope > .se-kb-editable');
            if (pill) pill.classList.remove('se-kb-recording');
            renderComboVisual(comboEl, id, defaultSpec, scope, true);
        }
    }

    function injectStyles() {
        if (document.getElementById(STYLE_ID)) return;
        const style = document.createElement('style');
        style.id = STYLE_ID;
        style.textContent = \`
            .se-kb-editable {
                cursor: pointer !important;
                border-radius: 6px;
                padding: 2px 5px;
                margin: -2px -5px;
                transition: background-color 0.15s ease, box-shadow 0.15s ease;
                display: inline-flex;
                align-items: center;
                gap: 4px;
            }
            .se-kb-editable:hover {
                background-color: rgba(123, 91, 245, 0.22) !important;
                box-shadow: 0 0 0 1px rgba(123, 91, 245, 0.55);
            }
            .se-kb-editable.se-kb-modified kbd {
                border-color: rgba(139, 108, 255, 0.85) !important;
                background: rgba(123, 91, 245, 0.25) !important;
                color: #ffffff !important;
            }
            .se-kb-editable.se-kb-recording {
                background-color: rgba(123, 91, 245, 0.35) !important;
                box-shadow: 0 0 0 2px #8b6cff !important;
                animation: seKbPulse 1.1s ease-in-out infinite;
            }
            @keyframes seKbPulse {
                0%, 100% { box-shadow: 0 0 0 2px rgba(139, 108, 255, 0.95); }
                50% { box-shadow: 0 0 0 4px rgba(139, 108, 255, 0.35); }
            }
            .se-kb-reset {
                display: inline-flex;
                align-items: center;
                justify-content: center;
                width: 20px;
                height: 20px;
                margin-left: 4px;
                border-radius: 4px;
                border: 1px solid rgba(255,255,255,0.18);
                background: rgba(255,255,255,0.08);
                color: rgba(255,255,255,0.85);
                font-size: 12px;
                line-height: 1;
                cursor: pointer;
                padding: 0;
            }
            .se-kb-reset:hover {
                background: rgba(239, 68, 68, 0.35);
                border-color: rgba(239, 68, 68, 0.7);
                color: #fff;
            }
            .se-kb-toolbar {
                display: flex;
                align-items: center;
                justify-content: space-between;
                flex-wrap: wrap;
                gap: 0.75rem;
                margin: 0.5rem 0 1rem 0;
                padding: 0.65rem 1rem;
                border-radius: 0.5rem;
                background: rgba(123, 91, 245, 0.12);
                border: 1px solid rgba(123, 91, 245, 0.32);
                color: rgba(255, 255, 255, 0.88);
                font-size: 0.88rem;
            }
            .se-kb-reset-all {
                cursor: pointer;
                padding: 0.4rem 0.9rem;
                border-radius: 0.4rem;
                border: 1px solid rgba(255, 255, 255, 0.18);
                background: rgba(255, 255, 255, 0.08);
                color: #fff;
                font-size: 0.82rem;
                font-weight: 600;
            }
            .se-kb-reset-all:hover {
                background: rgba(239, 68, 68, 0.35);
                border-color: rgba(239, 68, 68, 0.7);
            }
        \`;
        document.head.appendChild(style);
    }

    function renderComboVisual(comboEl, id, defaultSpec, _scope, force) {
        if (recordingTarget && recordingTarget.id === id) return;

        const entry = bindings[id];
        const activeSpec = entry && entry.customSpec ? entry.customSpec : defaultSpec;
        const isModified = Boolean(entry && entry.customSpec && makeSignature(entry.customSpec) !== makeSignature(defaultSpec));
        const renderKey = makeSignature(activeSpec) + '|' + (isModified ? '1' : '0');

        let pill = comboEl.querySelector(':scope > .se-kb-editable');
        if (pill && !force && pill.dataset.seKbRenderedKey === renderKey && !pill.classList.contains('se-kb-recording')) {
            return;
        }

        // Preserve trailing "or" separator if Stremio placed one inside this combo container
        const allChildren = Array.from(comboEl.children);
        const lastChild = allChildren[allChildren.length - 1];
        let trailingOr = null;
        if (lastChild && lastChild.tagName !== 'KBD' && !lastChild.classList.contains('se-kb-reset') && !lastChild.classList.contains('se-kb-editable')) {
            const txt = (lastChild.textContent || '').trim().toLowerCase();
            if (txt === 'or' || txt === 'أو') {
                trailingOr = lastChild;
            }
        }

        // Preserve existing kbd className & separator className for 100% native look
        const sampleKbd = comboEl.querySelector('kbd');
        const kbdClass = comboEl.dataset.seKbKbdClass || (sampleKbd ? sampleKbd.className : '');
        if (kbdClass && !comboEl.dataset.seKbKbdClass) {
            comboEl.dataset.seKbKbdClass = kbdClass;
        }
        const sepSample = allChildren.find(
            (el) => el !== trailingOr && el.tagName !== 'KBD' && !el.classList.contains('se-kb-reset') && !el.classList.contains('se-kb-editable')
        );
        const sepClass = comboEl.dataset.seKbSepClass || (sepSample ? sepSample.className : '');
        if (sepClass && !comboEl.dataset.seKbSepClass) {
            comboEl.dataset.seKbSepClass = sepClass;
        }

        // Create / reuse inner clickable key group so "or" stays outside the clickable pill
        if (!pill) {
            pill = document.createElement('span');
            pill.className = 'se-kb-editable';
            for (const ch of allChildren) {
                if (ch !== trailingOr) ch.remove();
            }
            comboEl.insertBefore(pill, trailingOr);
        }

        pill.dataset.seKbRenderedKey = renderKey;
        pill.innerHTML = '';
        pill.classList.toggle('se-kb-modified', isModified);
        pill.classList.remove('se-kb-recording');
        pill.title = isModified
            ? 'Click to change shortcut • Right-click or click ↺ to reset'
            : 'Click to change shortcut';

        const tokens = specToDisplayTokens(activeSpec);
        tokens.forEach((tok, idx) => {
            const kbd = document.createElement('kbd');
            if (kbdClass) kbd.className = kbdClass;
            kbd.textContent = tok;
            pill.appendChild(kbd);
            if (idx < tokens.length - 1) {
                const sep = document.createElement('span');
                if (sepClass) sep.className = sepClass;
                sep.textContent = '+';
                sep.style.margin = '0 2px';
                sep.style.opacity = '0.7';
                pill.appendChild(sep);
            }
        });

        if (isModified) {
            const resetBtn = document.createElement('button');
            resetBtn.type = 'button';
            resetBtn.className = 'se-kb-reset';
            resetBtn.textContent = '↺';
            resetBtn.title = 'Reset to default';
            pill.appendChild(resetBtn);
        }
    }

    function updateResetAllVisibility() {
        const btn = document.getElementById('se-kb-reset-all-btn');
        if (!btn) return;
        const count = Object.keys(bindings).length;
        btn.style.display = count > 0 ? '' : 'none';
        btn.textContent = 'Reset All (' + count + ')';
    }

    function enhanceShortcutsPage() {
        const hash = window.location.hash || '';
        if (!hash.includes('settings') && !hash.includes('shortcuts')) return;

        const comboNodes = Array.from(document.querySelectorAll('[class*="combos"] > [class*="combo"]'))
            .filter((el) => Boolean(el.querySelector('kbd')));
        if (comboNodes.length === 0) return;

        injectStyles();

        // Add subtle info banner + Reset All button above the first shortcut section
        const firstCombos = comboNodes[0];
        const pageContainer =
            firstCombos.closest('[class*="page-"]') ||
            firstCombos.closest('[class*="shortcuts-"]') ||
            firstCombos.parentElement?.parentElement?.parentElement;

        if (pageContainer && !pageContainer.querySelector('.se-kb-toolbar')) {
            const toolbar = document.createElement('div');
            toolbar.className = 'se-kb-toolbar';
            toolbar.innerHTML = \`
                <span>Click any shortcut button below and press your new key to rebind it (saved automatically).</span>
                <button type="button" id="se-kb-reset-all-btn" class="se-kb-reset-all" style="display:none;">Reset All</button>
            \`;
            const firstSection = pageContainer.querySelector('section, [class*="section-"], [class*="group-"]');
            if (firstSection && firstSection.parentElement) {
                firstSection.parentElement.insertBefore(toolbar, firstSection);
            } else {
                pageContainer.prepend(toolbar);
            }
            const resetAllBtn = toolbar.querySelector('#se-kb-reset-all-btn');
            resetAllBtn?.addEventListener('click', () => {
                if (recordingTarget) stopRecording();
                bindings = {};
                saveBindings(bindings);
                document.querySelectorAll('[data-se-kb-id]').forEach((el) => {
                    const id = el.dataset.seKbId;
                    const scope = el.dataset.seKbScope || 'general';
                    let defSpec = null;
                    try { defSpec = JSON.parse(el.dataset.seKbDefault || 'null'); } catch {}
                    if (id && defSpec) renderComboVisual(el, id, defSpec, scope, true);
                });
                updateResetAllVisibility();
            });
            updateResetAllVisibility();
        }

        for (const comboEl of comboNodes) {
            if (comboEl.dataset.seKbId) {
                const id = comboEl.dataset.seKbId;
                const scope = comboEl.dataset.seKbScope || 'general';
                let defSpec = null;
                try { defSpec = JSON.parse(comboEl.dataset.seKbDefault || 'null'); } catch {}
                if (defSpec && (!recordingTarget || recordingTarget.id !== id)) {
                    renderComboVisual(comboEl, id, defSpec, scope);
                }
                continue;
            }

            const defaultSpec = parseComboElementToSpec(comboEl);
            if (!defaultSpec) continue;

            const defaultSig = makeSignature(defaultSpec);
            const scope = GENERAL_DEFAULT_SIGS.has(defaultSig) ? 'general' : 'player';
            const id = scope + '::' + defaultSig;

            comboEl.dataset.seKbId = id;
            comboEl.dataset.seKbScope = scope;
            comboEl.dataset.seKbDefault = JSON.stringify(defaultSpec);

            renderComboVisual(comboEl, id, defaultSpec, scope);
        }

        updateResetAllVisibility();
    }

    let scanTimer = null;
    function scheduleEnhance() {
        if (scanTimer) return;
        scanTimer = setTimeout(() => {
            scanTimer = null;
            try { enhanceShortcutsPage(); } catch (err) {
                console.warn('[CustomShortcuts] Enhance failed:', err);
            }
        }, 120);
    }

    window.addEventListener('hashchange', scheduleEnhance);
    const observer = new MutationObserver(() => {
        const h = window.location.hash || '';
        if (h.includes('settings') || h.includes('shortcuts')) {
            scheduleEnhance();
        }
    });

    if (document.body) {
        observer.observe(document.body, { childList: true, subtree: true });
        scheduleEnhance();
    } else {
        document.addEventListener('DOMContentLoaded', () => {
            observer.observe(document.body, { childList: true, subtree: true });
            scheduleEnhance();
        }, { once: true });
    }
})();
`;

export function setupCustomShortcuts(): void {
    if (initialized) return;
    initialized = true;
    webFrame.executeJavaScript(MAIN_WORLD_CUSTOM_SHORTCUTS_SCRIPT).catch((err) => {
        console.error('[CustomShortcuts] Failed to inject custom shortcuts script:', err);
    });
}

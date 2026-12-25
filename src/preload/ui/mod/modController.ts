import { ipcRenderer, shell } from "electron";
import ModManager from "../../../core/ModManager";
import { settingsBuilder } from "../settings/settingsBuilder";
import Properties from "../../../core/Properties";
import helpers from '../../../utils/Helpers';
import { getLogger } from "../../../utils/logger";
import { IPC_CHANNELS, STORAGE_KEYS, SELECTORS, CLASSES, FILE_EXTENSIONS } from "../../../constants";
import { settingsAPI } from "../../api/settings";
import { pluginOptionsModal } from "../../../components/plugin-settings-modal/pluginSettingsModal";

const logger = getLogger("ModController");

function readEnabledPlugins(): string[] {
    try {
        const parsed = JSON.parse(localStorage.getItem(STORAGE_KEYS.ENABLED_PLUGINS) || "[]");
        return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === "string") : [];
    } catch {
        return [];
    }
}

export const modController = {
    loadPlugin: (pluginName: string): void => {
        if (document.getElementById(pluginName)) return;

        const pluginContent = ModManager.getPluginContent(pluginName);
        if (!pluginContent) {
            logger.error(`Plugin file not found or empty: ${pluginName}`);
            return;
        }

        const pluginBaseName = pluginName.split(FILE_EXTENSIONS.PLUGIN)[0];
        const pluginBaseJson = JSON.stringify(pluginBaseName);
        const pluginNameJson = JSON.stringify(pluginName);

        const scopedScript = `
        (function() {
            const _playerUnsubs = new Map();
            const _scopedPlayer = {
                on: (event, cb) => {
                    const unsub = window.StremioEnhancedAPI.player.on(event, cb);
                    let map = _playerUnsubs.get(event);
                    if (!map) {
                        map = new Map();
                        _playerUnsubs.set(event, map);
                    }
                    map.set(cb, unsub);
                    return () => {
                        map.delete(cb);
                        unsub();
                    };
                },
                once: (event, cb) => {
                    const unsub = window.StremioEnhancedAPI.player.once(event, (payload) => {
                        _playerUnsubs.get(event)?.delete(cb);
                        cb(payload);
                    });
                    let map = _playerUnsubs.get(event);
                    if (!map) {
                        map = new Map();
                        _playerUnsubs.set(event, map);
                    }
                    map.set(cb, unsub);
                    return () => {
                        map.delete(cb);
                        unsub();
                    };
                },
                off: (event, cb) => {
                    const map = _playerUnsubs.get(event);
                    const unsub = map && map.get(cb);
                    if (unsub) {
                        map.delete(cb);
                        unsub();
                    }
                },
                getState: () => window.StremioEnhancedAPI.player.getState()
            };

            const StremioEnhancedAPI = {
                logger: {
                    info: (message) => window.StremioEnhancedAPI.info(${pluginBaseJson}, message),
                    warn: (message) => window.StremioEnhancedAPI.warn(${pluginBaseJson}, message),
                    error: (message) => window.StremioEnhancedAPI.error(${pluginBaseJson}, message)
                },
                getSetting: (key) => window.StremioEnhancedAPI.getSetting(${pluginBaseJson}, key),
                saveSetting: (key, value) => window.StremioEnhancedAPI.saveSetting(${pluginBaseJson}, key, value),
                registerSettings: (schema) => window.StremioEnhancedAPI.registerSettings(${pluginBaseJson}, schema),
                onSettingsSaved: (callback) => window.StremioEnhancedAPI.onSettingsSaved(${pluginBaseJson}, callback),
                
                showAlert: window.StremioEnhancedAPI.showAlert,
                enqueueDownloads: window.StremioEnhancedAPI.enqueueDownloads,
                getDownloads: window.StremioEnhancedAPI.getDownloads,
                retryDownload: window.StremioEnhancedAPI.retryDownload,
                getAllDownloaded: window.StremioEnhancedAPI.getAllDownloaded,
                scanImportable: window.StremioEnhancedAPI.scanImportable,
                importDownloaded: window.StremioEnhancedAPI.importDownloaded,
                getDiskSpace: window.StremioEnhancedAPI.getDiskSpace,
                cancelDownload: window.StremioEnhancedAPI.cancelDownload,
                showDownload: window.StremioEnhancedAPI.showDownload,
                getDownloadsPath: window.StremioEnhancedAPI.getDownloadsPath,
                chooseDownloadFolder: window.StremioEnhancedAPI.chooseDownloadFolder,
                getDownloaded: window.StremioEnhancedAPI.getDownloaded,
                deleteDownloaded: window.StremioEnhancedAPI.deleteDownloaded,
                getLibraryServerUrl: window.StremioEnhancedAPI.getLibraryServerUrl,
                onDownloadProgress: window.StremioEnhancedAPI.onDownloadProgress,
                mpv: window.StremioEnhancedAPI.mpv,
                shell: window.StremioEnhancedAPI.shell,
                player: _scopedPlayer,
                captureBackdrop: window.StremioEnhancedAPI.captureBackdrop,
                oauthAuthorize: window.StremioEnhancedAPI.oauthAuthorize,
                showPrompt: (title, message, defaultValue) => window.StremioEnhancedAPI.showPrompt(${pluginBaseJson}, title, message, defaultValue)
            };

            try {
                ${pluginContent}
            } catch (err) {
                console.error('[ModController] Plugin crashed: ' + ${pluginNameJson}, err);
            }
        })();
        `;

        const script = document.createElement("script");
        script.innerHTML = scopedScript;
        script.id = pluginName;
        document.body.appendChild(script);
        
        const enabledPlugins = readEnabledPlugins();
        if (!enabledPlugins.includes(pluginName)) {
            enabledPlugins.push(pluginName);
            localStorage.setItem(STORAGE_KEYS.ENABLED_PLUGINS, JSON.stringify(enabledPlugins));
        }
        window.dispatchEvent(new CustomEvent("imberio:plugins-changed", { detail: { pluginName, loaded: true } }));
        logger.info(`Plugin ${pluginName} loaded!`);
    },
    
    unloadPlugin: (pluginName: string): void => {
        document.getElementById(pluginName)?.remove();
        
        let enabledPlugins = readEnabledPlugins();
        enabledPlugins = enabledPlugins.filter((x: string) => x !== pluginName);
        localStorage.setItem(STORAGE_KEYS.ENABLED_PLUGINS, JSON.stringify(enabledPlugins));
        
        window.dispatchEvent(new CustomEvent("imberio:plugins-changed", { detail: { pluginName, loaded: false } }));
        logger.info(`Plugin ${pluginName} unloaded!`);
    },

    removeModUI: (fileName: string, type: "plugin" | "theme"): void => {
        ModManager.deleteModFile(fileName, type);

        if (type === "plugin") {
            let enabledPlugins = readEnabledPlugins();
            if (enabledPlugins.includes(fileName)) {
                enabledPlugins = enabledPlugins.filter((x: string) => x !== fileName);
                localStorage.setItem(STORAGE_KEYS.ENABLED_PLUGINS, JSON.stringify(enabledPlugins));
            }
        } else if (type === "theme") {
            if (localStorage.getItem(STORAGE_KEYS.CURRENT_THEME) === fileName) {
                localStorage.setItem(STORAGE_KEYS.CURRENT_THEME, "Default");
                document.getElementById("activeTheme")?.remove();
            }
        }
    },

    bindTogglePluginListener: (): void => {
        helpers.waitForElm(SELECTORS.PLUGINS_CATEGORY).then(() => {
            const container = document.querySelector(SELECTORS.PLUGINS_CATEGORY);
            if (!container) return;

            container.addEventListener("click", (e) => {
                const checkbox = (e.target as HTMLElement).closest(".plugin") as HTMLElement | null;
                if (!checkbox) return;

                checkbox.classList.toggle(CLASSES.CHECKED);
                const pluginName = checkbox.getAttribute('name');
                if (!pluginName) return;

                if (checkbox.classList.contains(CLASSES.CHECKED)) {
                    modController.loadPlugin(pluginName);
                } else {
                    modController.unloadPlugin(pluginName);
                    settingsAPI.clearRegisteredSettings(pluginName.split(FILE_EXTENSIONS.PLUGIN)[0]);
                    modController._showReloadWarning();
                }
            });
        }).catch(err => logger.error(`Failed to setup plugin listeners: ${err}`));
    },

    bindPluginOptionsListeners: (): void => {
        helpers.waitForElm(SELECTORS.PLUGINS_CATEGORY).then(() => {
            const container = document.querySelector(SELECTORS.PLUGINS_CATEGORY);
            if (!container) return;

            container.addEventListener('click', async (e) => {
                const target = e.target as HTMLElement;
                const settingsBtn = target.closest('[id$="-settings"]');

                if (settingsBtn) {
                    const btnId = settingsBtn.getAttribute('id');
                    if (!btnId) return;

                    const pluginName = btnId.replace('-settings', '');
                    const pluginBaseName = pluginName.split(FILE_EXTENSIONS.PLUGIN)[0];

                    const schema = await settingsAPI.getRegisteredSettings(pluginBaseName);
                    if (!schema) {
                        logger.warn(`No schema found for ${pluginBaseName}`);
                        return;
                    }

                    const currentValues: Record<string, any> = {};
                    for (const setting of schema) {
                        let userValue = await settingsAPI.getSetting(pluginBaseName, setting.key);
                        if (userValue === undefined || userValue === null) userValue = setting.defaultValue;

                        currentValues[setting.key] = userValue;
                    }

                    const modalHtml = pluginOptionsModal.getTemplate(pluginName, schema, currentValues);
                    const modalId = `${pluginName.replace(/[^a-zA-Z0-9]/g, '')}-settings-modal`;
                    
                    document.getElementById(modalId)?.remove(); 

                    document.body.insertAdjacentHTML('beforeend', modalHtml);

                    const modalElement = document.getElementById(modalId);
                    if (!modalElement) return;

                    const toggles = modalElement.querySelectorAll('.plugin-setting-toggle');
                    toggles.forEach(toggle => {
                        toggle.addEventListener('click', () => {
                            toggle.classList.toggle(CLASSES.CHECKED);
                        });
                    });

                    const handleCloseAndSave = async () => {
                        const pendingValues: Array<{ key: string; value: any }> = [];
                        for (const setting of schema) {
                            let value: any;
                            const escapedKey = typeof CSS !== 'undefined' && typeof CSS.escape === 'function'
                                ? CSS.escape(setting.key)
                                : setting.key.replace(/["\\]/g, '\\$&');
                            const element = modalElement.querySelector(`[data-key="${escapedKey}"]`);
                            if (!element) continue;

                            if (setting.type === 'toggle') {
                                value = element.classList.contains(CLASSES.CHECKED);
                            } else if (setting.type === 'input' || setting.type === 'select') {
                                value = (element as HTMLInputElement | HTMLSelectElement).value;
                            }

                            if (value !== undefined) {
                                pendingValues.push({ key: setting.key, value });
                            }
                        }

                        modalElement.remove();

                        for (const { key, value } of pendingValues) {
                            try {
                                const currentValue = await settingsAPI.getSetting(pluginBaseName, key);
                                if (currentValue !== value) {
                                    await settingsAPI.saveSetting(pluginBaseName, key, value);
                                }
                            } catch (err) {
                                logger.error(`Failed to save setting '${key}' for ${pluginBaseName}: ${err}`);
                            }
                        }
                    };

                    modalElement.querySelector('.close-button-container-cmxAp')?.addEventListener('click', handleCloseAndSave);
                    document.getElementById(`${modalId}-close-btn`)?.addEventListener('click', handleCloseAndSave);
                }
            });
        }).catch(err => logger.error(`Failed to setup plugin options listeners: ${err}`));
    },

    bindFolderButtons: (): void => {
        helpers.waitForElm("#openthemesfolderBtn").then(() => {
            document.getElementById("openthemesfolderBtn")?.addEventListener("click", () => 
                ModManager.openFolder(Properties.themesPath));
        }).catch(() => {});

        helpers.waitForElm("#openpluginsfolderBtn").then(() => {
            document.getElementById("openpluginsfolderBtn")?.addEventListener("click", () => 
                ModManager.openFolder(Properties.pluginsPath));
        }).catch(() => {});
    },

    bindToggleAllPluginsButton: (): void => {
        helpers.waitForElm("#toggleallpluginsBtn").then(() => {
            document.getElementById("toggleallpluginsBtn")?.addEventListener("click", () => {
                const pluginCheckboxes = document.getElementsByClassName("plugin") as HTMLCollectionOf<HTMLElement>;
                let enabledPlugins: string[] = [];
                try {
                    const parsed = JSON.parse(localStorage.getItem(STORAGE_KEYS.ENABLED_PLUGINS) || "[]");
                    if (Array.isArray(parsed)) enabledPlugins = parsed;
                } catch {
                    enabledPlugins = [];
                }
                
                const shouldEnableAll = enabledPlugins.length === 0;
                
                for (let i = 0; i < pluginCheckboxes.length; i++) {
                    const pluginName = pluginCheckboxes[i].getAttribute('name');
                    if (!pluginName) continue;
                    
                    const isChecked = pluginCheckboxes[i].classList.contains(CLASSES.CHECKED);
                    
                    if (shouldEnableAll && !isChecked) {
                        pluginCheckboxes[i].classList.add(CLASSES.CHECKED);
                        modController.loadPlugin(pluginName);
                    } else if (!shouldEnableAll && isChecked) {
                        pluginCheckboxes[i].classList.remove(CLASSES.CHECKED);
                        modController.unloadPlugin(pluginName);
                        settingsAPI.clearRegisteredSettings(pluginName.split(FILE_EXTENSIONS.PLUGIN)[0]);
                    }
                }
                
                if (!shouldEnableAll) {
                    modController._showReloadWarning();
                }
            });
        }).catch(() => {});
    },
        
    checkForItemUpdatesUI: async (itemFile: string): Promise<boolean> => {
        const updateData = await ModManager.checkUpdateData(itemFile);
        if (!updateData) return false;

        const type = itemFile.endsWith(FILE_EXTENSIONS.THEME) ? "theme" : "plugin";
        const rawButton = document.getElementById(`${itemFile}-update`);

        if (updateData.hasUpdate && updateData.newMetaData && updateData.newContent && updateData.installedMetaData) {
            if (!rawButton) return true;
            // Clone to replace any previous click listener cleanly on repeated Refresh
            const updateButton = rawButton.cloneNode(true) as HTMLElement;
            rawButton.replaceWith(updateButton);

            const lbl = updateButton.querySelector(".label-OnWh2");
            if (lbl) lbl.textContent = `Update v${updateData.newMetaData.version}`;
            updateButton.style.display = "flex";
            updateButton.addEventListener("click", async () => {
                const name = updateData.installedMetaData!.name;
                const oldVer = updateData.installedMetaData!.version;
                const newVer = updateData.newMetaData!.version;
                const rawNotes = (updateData.changelog || updateData.newMetaData!.changelog || "").trim();
                const notesBlock = rawNotes
                    ? `\n\nWhat's New:\n${rawNotes.split(/\s*;\s*/).map((line) => `• ${line}`).join("\n")}`
                    : "\n\nNo changelog summary provided.";
                const isNonRegistry = type === "plugin" && updateData.registryVersion !== newVer;
                const warnLine = isNonRegistry
                    ? "\n\nNote: This version isn't listed in the official Community Marketplace yet."
                    : "";

                const buttons = isNonRegistry
                    ? ["Update & Reload", "Cancel", "View Source Code"]
                    : ["Update & Reload", "Cancel"];
                const result = await ipcRenderer.invoke(
                    "show-alert",
                    isNonRegistry ? "warning" : "info",
                    `Update ${name}`,
                    `${name}: v${oldVer} → v${newVer}${notesBlock}${warnLine}\n\niMBerio will refresh automatically to apply the update.`,
                    buttons
                );

                if (result === 0) {
                    modController._applyUpdate(type, itemFile, updateData.newContent!, updateData.newMetaData!);
                } else if (isNonRegistry && result === 2 && updateData.updateUrl) {
                    shell.openExternal(updateData.updateUrl);
                }
            });
            return true;
        }
        if (rawButton) rawButton.style.display = "none";
        return false;
    },

    _showReloadWarning: (): void => {
        if (document.getElementById("plugin-reload-warning")) return;
        
        const container = document.querySelector(SELECTORS.PLUGINS_CATEGORY);
        if (!container) return;

        const paragraph = document.createElement("p");
        paragraph.id = "plugin-reload-warning";
        paragraph.style.color = "white";
        
        const link = document.createElement("a");
        link.style.color = "var(--accent-color, var(--primary-accent-color))";
        link.style.cursor = "pointer";
        link.style.fontWeight = "bold";
        link.textContent = "here";
        link.addEventListener("click", () => { location.reload(); });
        
        paragraph.appendChild(document.createTextNode("Reload is required to disable plugins. Click "));
        paragraph.appendChild(link);
        paragraph.appendChild(document.createTextNode(" to reload."));
        
        container.appendChild(paragraph);
    },

    _applyUpdate: (type: "plugin" | "theme", itemFile: string, newContent: string, newMetaData: any): void => {
        ModManager.saveModFile(itemFile, type, newContent);
        settingsBuilder.removeItem(itemFile);
        settingsBuilder.addItem(type, itemFile, newMetaData);
        logger.info(`Update successful for ${itemFile}; clean-reloading UI to apply.`);
        ipcRenderer.invoke(IPC_CHANNELS.RELOAD_APP_CLEAN).catch(() => {
            location.reload();
        });
    }
};
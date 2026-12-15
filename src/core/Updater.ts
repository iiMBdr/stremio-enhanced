import { homedir } from "os";
import { shell } from "electron"
import { readFileSync, writeFileSync } from "fs";
import { getLogger } from "../utils/logger";
import { join } from "path";
import { getUpdateModalTemplate } from "../components/update-modal/updateModal";
import { URLS } from "../constants";
import Helpers from "../utils/Helpers";

class Updater {
    private static logger = getLogger("Updater");
    private static versionCache: string | null = null;

    /**
     * Check for updates and show update modal if available
     * @param showNoUpdatePrompt - Whether to show a message if no update is available
     */
    public static async checkForUpdates(showNoUpdatePrompt: boolean): Promise<boolean> {
        if (process.env.FLATPAK_ID) {
            if (showNoUpdatePrompt) {
                const currentVersion = this.getCurrentVersion();
                await Helpers.showAlert(
                    "info",
                    "Managed by Flatpak",
                    `You're running Stremio Enhanced v${currentVersion} as a Flatpak.\n\nUpdates are delivered through Flathub / your software center (or via: flatpak update io.github.revenge977.stremio-enhanced).`,
                    ["OK"]
                );
            }
            return false;
        }
        try {
            const latestVersion = await this.getLatestVersion();
            const currentVersion = this.getCurrentVersion();
            
            if (Helpers.isNewerVersion(latestVersion, currentVersion)) {
                this.logger.info(`Update available: v${latestVersion} (current: v${currentVersion})`);

                if (typeof document !== "undefined") {
                    const modalsContainer =
                        document.getElementsByClassName("modals-container")[0] || document.body;
                    if (modalsContainer) {
                        const modalHtml = await getUpdateModalTemplate(currentVersion, latestVersion);
                        if (modalsContainer === document.body) {
                            const wrap = document.createElement("div");
                            wrap.className = "modals-container";
                            wrap.innerHTML = modalHtml;
                            document.body.appendChild(wrap);
                        } else {
                            modalsContainer.innerHTML = modalHtml;
                        }

                        const downloadBtn = document.getElementById("download-update");
                        downloadBtn?.addEventListener("click", () => {
                            this.downloadAndExecuteUpdate(downloadBtn as HTMLElement);
                        });
                        return true;
                    }
                }

                // Main-process fallback (when document is not available)
                const choice = await Helpers.showAlert(
                    "info",
                    "Update Available",
                    `A new version of Stremio Enhanced (v${latestVersion}) is available! You are currently running v${currentVersion}.\n\nDo you want to download and install it now?`,
                    ["Download & Install", "Later"]
                );
                if (choice === 0) {
                    await this.downloadAndExecuteUpdate();
                }
                return true;
            } else if (showNoUpdatePrompt) {
                await Helpers.showAlert(
                    "info", 
                    "No update available!", 
                    `You're running the latest version (v${currentVersion}).`, 
                    ["OK"]
                );
            }
            return false;
        } catch (error) {
            this.logger.error(`Failed to check for updates: ${(error as Error).message}`);
            if (showNoUpdatePrompt) {
                await Helpers.showAlert(
                    "error",
                    "Update check failed",
                    "Could not check for updates. Please check your internet connection.",
                    ["OK"]
                );
            }
            return false;
        }
    }

    /**
     * Fetch the latest version from GitHub
     */
    public static async getLatestVersion(): Promise<string> {
        const response = await fetch(`${URLS.VERSION_CHECK}?_t=${Date.now()}`, { cache: "no-store" });
        
        if (!response.ok) {
            throw new Error(`HTTP ${response.status}: ${response.statusText}`);
        }
        
        const version = (await response.text()).trim();
        this.logger.info(`Latest version available: v${version}`);
        return version;
    }

    /**
     * Get the current installed version
     */
    public static getCurrentVersion(): string {
        if (this.versionCache) {
            return this.versionCache;
        }
        
        try {
            this.versionCache = readFileSync(
                join(__dirname, "../", "../", "version"), 
                "utf-8"
            ).trim();
            return this.versionCache;
        } catch (error) {
            this.logger.error(`Failed to read version file: ${(error as Error).message}`);
            return "0.0.0";
        }
    }

    /**
     * Fetch release notes from GitHub API
     */
    public static async getReleaseNotes(): Promise<string> {
        try {
            const response = await fetch(URLS.RELEASES_API);
            
            if (!response.ok) {
                throw new Error(`HTTP ${response.status}: ${response.statusText}`);
            }
            
            const data = await response.json();
            return data.body || "No release notes available.";
        } catch (error) {
            this.logger.error(`Failed to fetch release notes: ${(error as Error).message}`);
            return "Could not load release notes.";
        }
    }

    public static async downloadAndExecuteUpdate(btnElement?: HTMLElement): Promise<void> {
        try {
            if (btnElement) {
                btnElement.innerText = "Finding Download...";
                btnElement.style.pointerEvents = "none";
            }

            const asset = await this.getDownloadUrl();
            if (!asset) {
                throw new Error("Could not find a valid download for your Operating System.");
            }

            this.logger.info(`Downloading update: ${asset.name}...`);
            if (btnElement) btnElement.innerText = "Downloading...";
            
            const downloadsPath = join(homedir(), 'Downloads');
            const filePath = join(downloadsPath, asset.name);

            const response = await fetch(asset.url);
            if (!response.ok) throw new Error(`Download failed: ${response.statusText}`);
            
            const buffer = Buffer.from(await response.arrayBuffer());
            writeFileSync(filePath, buffer);

            this.logger.info(`Download complete: ${filePath}`);
            if (btnElement) btnElement.innerText = "Downloaded!";

            const isSetupOrMac = asset.name.includes("Setup") || asset.name.endsWith(".dmg");

            if (isSetupOrMac) {
                this.logger.info("Installer or DMG detected. Executing/Mounting...");
                shell.openPath(filePath); 
            } else {
                this.logger.info("Non-setup file detected. Highlighting in file explorer...");
                shell.showItemInFolder(filePath); 
            }

        } catch (error) {
            this.logger.error(`Update failed: ${(error as Error).message}`);
            if (btnElement) {
                btnElement.innerText = "Download Failed";
                btnElement.style.pointerEvents = "auto";
            }
        }
    }

    private static async getDownloadUrl(): Promise<{ url: string, name: string } | null> {
        try {
            const response = await fetch(URLS.RELEASES_API);
            if (!response.ok) throw new Error(`HTTP ${response.status}: ${response.statusText}`);
            
            const data = await response.json();
            const assets = data.assets;
            
            const currentPlatform = process.platform;
            const currentArch = process.arch;
            
            let targetAsset;

            if (currentPlatform === "win32") {
                targetAsset = assets.find((a: any) => a.name.includes("Setup") && a.name.endsWith(".exe")) 
                           || assets.find((a: any) => a.name.endsWith(".exe"));
            } 
            else if (currentPlatform === "darwin") {
                if (currentArch === "arm64") {
                    targetAsset = assets.find((a: any) => a.name.includes("arm64") && a.name.endsWith(".dmg"));
                } else {
                    targetAsset = assets.find((a: any) => !a.name.includes("arm64") && a.name.endsWith(".dmg"));
                }
            } 
            else if (currentPlatform === "linux") {
                if (currentArch === "arm64") {
                    targetAsset = assets.find((a: any) => a.name.includes("arm64") && a.name.endsWith(".AppImage"));
                } else {
                    targetAsset = assets.find((a: any) => !a.name.includes("arm64") && a.name.endsWith(".AppImage"));
                }
            }

            if (targetAsset) {
                return { url: targetAsset.browser_download_url, name: targetAsset.name };
            }
            return null;

        } catch (error) {
            this.logger.error(`Failed to fetch release assets: ${(error as Error).message}`);
            return null;
        }
    }
}

export default Updater;

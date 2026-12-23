import { homedir, tmpdir } from "os";
import https from "https";
import { ipcRenderer, shell } from "electron";
import { createWriteStream, existsSync, mkdirSync, readFileSync, statSync, unlinkSync } from "fs";
import { getLogger } from "../utils/logger";
import { join } from "path";
import { URLS } from "../constants";
import Helpers from "../utils/Helpers";

export interface GitHubReleaseAsset {
    name: string;
    browser_download_url: string;
}

export interface LatestClientRelease {
    version: string;
    releaseUrl: string;
    tagName?: string;
    releaseName?: string;
    publishedAt?: string;
    body?: string;
    assets?: GitHubReleaseAsset[];
}

class Updater {
    private static logger = getLogger("Updater");
    private static versionCache: string | null = null;
    private static latestReleaseCache: LatestClientRelease | null = null;

    public static getLatestClientRelease(): LatestClientRelease | null {
        return this.latestReleaseCache;
    }

    public static extractVersionToken(raw?: string | null): string | null {
        if (!raw) return null;
        const match = raw.trim().match(/\bv?(\d+\.\d+(?:\.\d+)?(?:-[a-zA-Z0-9._-]+)?)\b/i);
        return match && match[1] ? match[1] : null;
    }

    public static extractClientVersionFromRemote(content: string): string | null {
        const trimmed = content.trim();
        if (!trimmed) return null;

        if (trimmed.startsWith("{")) {
            try {
                const parsed = JSON.parse(trimmed);
                const fromVersion = this.extractVersionToken(typeof parsed.version === "string" ? parsed.version : null);
                if (fromVersion) return fromVersion;

                const fromReleaseName = this.extractVersionToken(typeof parsed.name === "string" ? parsed.name : null);
                if (fromReleaseName) return fromReleaseName;

                const fromTagName = this.extractVersionToken(typeof parsed.tag_name === "string" ? parsed.tag_name : null);
                if (fromTagName) return fromTagName;
            } catch {
                // Fall through to plain text parsing
            }
        }

        for (const line of trimmed.split(/\r?\n/)) {
            const l = line.trim();
            if (!l || l.startsWith("#")) continue;
            if (/^v?\d+\.\d+(?:\.\d+)?(?:-[a-zA-Z0-9._-]+)?$/.test(l)) {
                return l.replace(/^v/i, "");
            }
        }

        return null;
    }

    public static async fetchLatestClientRelease(): Promise<LatestClientRelease | null> {
        let bestCandidate: LatestClientRelease | null = null;
        let releaseCandidate: LatestClientRelease | null = null;

        try {
            const raw = await this.httpsGetText(`${URLS.RELEASES_API}?_t=${Date.now()}`);
            const data = JSON.parse(raw);
            if (data && !data.draft) {
                const version =
                    this.extractVersionToken(typeof data.name === "string" ? data.name : null) ||
                    this.extractVersionToken(typeof data.tag_name === "string" ? data.tag_name : null);
                if (version) {
                    const releaseUrl =
                        typeof data.html_url === "string" && data.html_url.trim()
                            ? data.html_url.trim()
                            : URLS.RELEASES_PAGE;
                    releaseCandidate = {
                        version,
                        releaseUrl,
                        tagName: typeof data.tag_name === "string" ? data.tag_name : undefined,
                        releaseName: typeof data.name === "string" ? data.name : undefined,
                        publishedAt: typeof data.published_at === "string" ? data.published_at : undefined,
                        body: typeof data.body === "string" ? data.body : undefined,
                        assets: Array.isArray(data.assets) ? data.assets : undefined,
                    };
                    bestCandidate = releaseCandidate;
                }
            }
        } catch (error) {
            this.logger.warn(`Failed to fetch latest release from API: ${(error as Error).message}`);
        }

        // Only fall back to raw version file when GitHub Releases API is unavailable;
        // never mix a newer repo version with older published release assets.
        if (!bestCandidate) {
            try {
                const text = await this.httpsGetText(`${URLS.VERSION_CHECK}?_t=${Date.now()}`);
                const version = this.extractClientVersionFromRemote(text);
                if (version) {
                    bestCandidate = {
                        version,
                        releaseUrl: URLS.RELEASES_PAGE,
                    };
                }
            } catch (error) {
                this.logger.warn(`Failed to fetch version file: ${(error as Error).message}`);
            }
        }

        if (bestCandidate) {
            this.latestReleaseCache = bestCandidate;
            this.logger.info(`Latest version available: v${bestCandidate.version}`);
        }
        return bestCandidate;
    }

    private static async notify(
        type: "info" | "error",
        title: string,
        message: string
    ): Promise<void> {
        if (typeof document !== "undefined") {
            try {
                const toastType = type === "error" ? "fail" : "info";
                Helpers.createToast("enhancedUpdateToast", title, message, toastType, 4500);
                return;
            } catch {
                // fallback below
            }
        }
        await Helpers.showAlert(type, title, message, ["OK"]);
    }

    private static async httpsGetText(url: string, maxRedirects = 8): Promise<string> {
        return new Promise((resolve, reject) => {
            const doReq = (targetUrl: string, redirectsLeft: number) => {
                https
                    .get(
                        targetUrl,
                        {
                            headers: {
                                "User-Agent": "Stremio-Enhanced",
                                Accept: "application/vnd.github+json, text/plain, */*",
                            },
                        },
                        (res) => {
                            const status = res.statusCode || 0;
                            if (status >= 300 && status < 400 && res.headers.location) {
                                res.resume();
                                if (redirectsLeft <= 0) {
                                    reject(new Error("Too many redirects"));
                                    return;
                                }
                                const nextUrl = new URL(res.headers.location, targetUrl).toString();
                                doReq(nextUrl, redirectsLeft - 1);
                                return;
                            }
                            if (status !== 200) {
                                res.resume();
                                reject(new Error(`HTTP ${status}: ${res.statusMessage || ""}`));
                                return;
                            }
                            let body = "";
                            res.setEncoding("utf8");
                            res.on("data", (chunk) => (body += chunk));
                            res.on("end", () => resolve(body));
                            res.on("error", reject);
                        }
                    )
                    .on("error", reject);
            };
            doReq(url, maxRedirects);
        });
    }

    private static async streamDownloadToFile(
        url: string,
        destPath: string,
        onProgress?: (percent: number) => void,
        maxRedirects = 10
    ): Promise<void> {
        return new Promise((resolve, reject) => {
            const doReq = (targetUrl: string, redirectsLeft: number) => {
                https
                    .get(
                        targetUrl,
                        {
                            headers: {
                                "User-Agent": "Stremio-Enhanced",
                                Accept: "application/octet-stream, */*",
                            },
                        },
                        (res) => {
                            const status = res.statusCode || 0;
                            if (status >= 300 && status < 400 && res.headers.location) {
                                res.resume();
                                if (redirectsLeft <= 0) {
                                    reject(new Error("Too many redirects while downloading update"));
                                    return;
                                }
                                const nextUrl = new URL(res.headers.location, targetUrl).toString();
                                doReq(nextUrl, redirectsLeft - 1);
                                return;
                            }
                            if (status !== 200) {
                                res.resume();
                                reject(new Error(`Download HTTP ${status}: ${res.statusMessage || ""}`));
                                return;
                            }

                            const totalBytes = parseInt(res.headers["content-length"] || "0", 10) || 0;
                            let receivedBytes = 0;
                            let lastPct = -1;

                            const fileStream = createWriteStream(destPath);
                            res.on("data", (chunk: Buffer) => {
                                receivedBytes += chunk.length;
                                if (totalBytes > 0 && onProgress) {
                                    const pct = Math.min(100, Math.floor((receivedBytes / totalBytes) * 100));
                                    if (pct !== lastPct) {
                                        lastPct = pct;
                                        onProgress(pct);
                                    }
                                }
                            });

                            res.pipe(fileStream);

                            fileStream.on("finish", () => {
                                fileStream.close((err) => {
                                    if (err) reject(err);
                                    else resolve();
                                });
                            });
                            fileStream.on("error", (err) => {
                                fileStream.close();
                                reject(err);
                            });
                            res.on("error", (err) => {
                                fileStream.close();
                                reject(err);
                            });
                        }
                    )
                    .on("error", reject);
            };
            doReq(url, maxRedirects);
        });
    }

    /**
     * Check for updates and show update modal if available
     * @param showNoUpdatePrompt - Whether to show a message if no update is available
     */
    public static async checkForUpdates(showNoUpdatePrompt: boolean): Promise<boolean> {
        if (process.env.FLATPAK_ID) {
            if (showNoUpdatePrompt) {
                const currentVersion = this.getCurrentVersion();
                await this.notify(
                    "info",
                    "Managed by Flatpak",
                    `You're running iMBerio v${currentVersion} as a Flatpak.`
                );
            }
            return false;
        }
        try {
            const latestVersion = await this.getLatestVersion();
            const currentVersion = this.getCurrentVersion();

            if (Helpers.isNewerVersion(latestVersion, currentVersion)) {
                this.logger.info(`Update available: v${latestVersion} (current: v${currentVersion})`);

                if (typeof document !== "undefined" && document.body) {
                    document.getElementById("updateModalContainer")?.remove();
                    const templatePath = join(__dirname, "../components/update-modal/update-modal.html");
                    const releaseNotes = await this.getReleaseNotes();
                    const safeNotes = releaseNotes
                        .replace(/&/g, "&amp;")
                        .replace(/</g, "&lt;")
                        .replace(/>/g, "&gt;")
                        .replace(/\r?\n/g, "<br>");
                    const modalHtml = existsSync(templatePath)
                        ? readFileSync(templatePath, "utf-8")
                            .replace(/\{\{\s*currentVersion\s*\}\}/g, currentVersion)
                            .replace(/\{\{\s*latestVersion\s*\}\}/g, latestVersion)
                            .replace(/\{\{\s*releaseNotes\s*\}\}/g, safeNotes)
                        : "";
                    const host = document.createElement("div");
                    host.innerHTML = modalHtml.trim();
                    const modalEl = host.firstElementChild as HTMLElement | null;
                    if (modalEl) {
                        modalEl.style.position = "fixed";
                        modalEl.style.inset = "0";
                        modalEl.style.zIndex = "999999";
                        modalEl.style.display = "flex";
                        modalEl.style.alignItems = "center";
                        modalEl.style.justifyContent = "center";
                        modalEl.style.background = "rgba(0, 0, 0, 0.65)";
                        document.body.appendChild(modalEl);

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
                    `A new version of iMBerio (v${latestVersion}) is available! You are currently running v${currentVersion}.\n\nDo you want to download and install it now?`,
                    ["Download & Install", "Later"]
                );
                if (choice === 0) {
                    await this.downloadAndExecuteUpdate();
                }
                return true;
            } else if (showNoUpdatePrompt) {
                await this.notify(
                    "info",
                    "No Update Available",
                    `You're running the latest version (v${currentVersion}).`
                );
            }
            return false;
        } catch (error) {
            this.logger.error(`Failed to check for updates: ${(error as Error).message}`);
            if (showNoUpdatePrompt) {
                await this.notify(
                    "error",
                    "Update Check Failed",
                    `Could not check for updates: ${(error as Error).message}`
                );
            }
            return false;
        }
    }

    /**
     * Fetch the latest version from GitHub
     */
    public static async getLatestVersion(): Promise<string> {
        const text = await this.httpsGetText(`${URLS.VERSION_CHECK}?_t=${Date.now()}`);
        const version = text.trim();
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
            const raw = await this.httpsGetText(`${URLS.RELEASES_API}?_t=${Date.now()}`);
            const data = JSON.parse(raw);
            return data.body || "No release notes available.";
        } catch (error) {
            this.logger.error(`Failed to fetch release notes: ${(error as Error).message}`);
            return "Could not load release notes.";
        }
    }

    private static setBtnLabel(btnElement: HTMLElement | undefined, text: string): void {
        if (!btnElement) return;
        const label = btnElement.querySelector<HTMLElement>(".label-wbfsE") || btnElement;
        label.innerText = text;
    }

    public static async downloadAndAutoInstall(
        cachedAssets?: GitHubReleaseAsset[],
        onProgress?: (pct: number, stage: "finding" | "downloading" | "installing") => void
    ): Promise<void> {
        let filePath = "";
        try {
            onProgress?.(0, "finding");
            const asset = await this.getDownloadUrl(cachedAssets);
            if (!asset) {
                throw new Error("Could not find a valid download for your Operating System.");
            }

            this.logger.info(`Background downloading update: ${asset.name} from ${asset.url}`);
            onProgress?.(0, "downloading");

            const targetDir = tmpdir();
            if (!existsSync(targetDir)) mkdirSync(targetDir, { recursive: true });
            filePath = join(targetDir, `imberio-update-${Date.now()}-${asset.name}`);

            await this.streamDownloadToFile(asset.url, filePath, (pct) => {
                onProgress?.(pct, "downloading");
            });

            if (!existsSync(filePath) || statSync(filePath).size < 100_000) {
                throw new Error("Downloaded installer file is incomplete.");
            }

            this.logger.info(`Background download complete: ${filePath}`);
            onProgress?.(100, "installing");

            if (process.platform === "win32" && asset.name.endsWith(".exe") && ipcRenderer) {
                const res = await ipcRenderer.invoke("install-client-update", filePath);
                if (res?.started) return;
            }

            const openErr = await shell.openPath(filePath);
            if (openErr) shell.showItemInFolder(filePath);
        } catch (error) {
            if (filePath && existsSync(filePath)) {
                try { unlinkSync(filePath); } catch { /* ignore */ }
            }
            throw error;
        }
    }

    public static async downloadAndExecuteUpdate(btnElement?: HTMLElement, cachedAssets?: GitHubReleaseAsset[]): Promise<void> {
        let filePath = "";
        try {
            this.setBtnLabel(btnElement, "Finding Download...");
            if (btnElement) btnElement.style.pointerEvents = "none";

            const asset = await this.getDownloadUrl(cachedAssets);
            if (!asset) {
                throw new Error("Could not find a valid download for your Operating System.");
            }

            this.logger.info(`Downloading update: ${asset.name} from ${asset.url}`);
            this.setBtnLabel(btnElement, "Downloading 0%...");

            let targetDir = join(homedir(), "Downloads");
            try {
                if (!existsSync(targetDir)) mkdirSync(targetDir, { recursive: true });
            } catch {
                targetDir = tmpdir();
            }
            filePath = join(targetDir, asset.name);
            if (existsSync(filePath)) {
                try {
                    unlinkSync(filePath);
                } catch {
                    // Use unique filename if old installer is locked
                    filePath = join(targetDir, `${Date.now()}-${asset.name}`);
                }
            }

            await this.streamDownloadToFile(asset.url, filePath, (pct) => {
                this.setBtnLabel(btnElement, `Downloading ${pct}%...`);
            });

            if (!existsSync(filePath) || statSync(filePath).size < 100_000) {
                throw new Error("Downloaded installer file is incomplete.");
            }

            this.logger.info(`Download complete: ${filePath}`);
            this.setBtnLabel(btnElement, "Launching Installer...");

            const isSetupOrMac = asset.name.includes("Setup") || asset.name.endsWith(".dmg");
            if (isSetupOrMac) {
                const openErr = await shell.openPath(filePath);
                if (openErr) {
                    this.logger.warn(`shell.openPath returned error: ${openErr}; revealing in folder.`);
                    shell.showItemInFolder(filePath);
                }
                this.setBtnLabel(btnElement, "Installer Opened!");
            } else {
                shell.showItemInFolder(filePath);
                this.setBtnLabel(btnElement, "Downloaded!");
            }
            if (btnElement) btnElement.style.pointerEvents = "auto";
        } catch (error) {
            const msg = (error as Error).message || String(error);
            this.logger.error(`Update download failed: ${msg}`);
            if (filePath && existsSync(filePath)) {
                try { unlinkSync(filePath); } catch { /* ignore */ }
            }
            this.setBtnLabel(btnElement, "Download Failed (Retry)");
            if (btnElement) btnElement.style.pointerEvents = "auto";
            await this.notify("error", "Update Download Failed", msg);
        }
    }

    private static async getDownloadUrl(cachedAssets?: GitHubReleaseAsset[]): Promise<{ url: string; name: string } | null> {
        try {
            let assets: GitHubReleaseAsset[] = cachedAssets ?? [];
            if (assets.length === 0) {
                const raw = await this.httpsGetText(`${URLS.RELEASES_API}?_t=${Date.now()}`);
                const data = JSON.parse(raw);
                assets = Array.isArray(data.assets) ? data.assets : [];
            }

            const currentPlatform = process.platform;
            const currentArch = process.arch;

            let targetAsset;

            if (currentPlatform === "win32") {
                targetAsset =
                    assets.find((a: any) => a.name.includes("Setup") && a.name.endsWith(".exe")) ||
                    assets.find((a: any) => a.name.endsWith(".exe"));
            } else if (currentPlatform === "darwin") {
                if (currentArch === "arm64") {
                    targetAsset = assets.find((a: any) => a.name.includes("arm64") && a.name.endsWith(".dmg"));
                } else {
                    targetAsset = assets.find((a: any) => !a.name.includes("arm64") && a.name.endsWith(".dmg"));
                }
            } else if (currentPlatform === "linux") {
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

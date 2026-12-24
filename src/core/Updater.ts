import { homedir, tmpdir } from "os";
import https from "https";
import { createHash } from "crypto";
import { createGunzip } from "zlib";
import { pipeline } from "stream/promises";
import { ipcRenderer, shell } from "electron";
import { createReadStream, createWriteStream, existsSync, mkdirSync, readFileSync, statSync, unlinkSync } from "fs";
import { getLogger } from "../utils/logger";
import { join } from "path";
import { BUILD_META, CHANNEL, IPC_CHANNELS, URLS } from "../constants";
import type { BuildMeta, UpdateChannelId } from "../constants/channel";
import Helpers from "../utils/Helpers";

export interface GitHubReleaseAsset {
    name: string;
    browser_download_url: string;
}

export interface AsarUpdateAsset {
    file: string;
    url: string;
    sha256: string;
    uncompressedSha256: string;
    size: number;
    uncompressedSize: number;
}

export interface InstallerUpdateAsset {
    file: string;
    url: string;
    sha256?: string;
    size?: number;
}

export interface LatestClientRelease {
    version: string;
    releaseUrl: string;
    channel?: UpdateChannelId;
    tagName?: string;
    releaseName?: string;
    buildNumber?: number;
    commitSha?: string;
    runtimeHash?: string;
    publishedAt?: string;
    body?: string;
    asar?: AsarUpdateAsset;
    installer?: InstallerUpdateAsset;
    assets?: GitHubReleaseAsset[];
}

export interface UpdateRuntimeInfo {
    isPackaged: boolean;
    isPortable: boolean;
    platform: string;
    arch: string;
    execPath: string;
    appAsarPath: string;
    resourcesWritable: boolean;
    buildMeta: BuildMeta;
}

export interface LastUpdateResult {
    status: "success" | "failed";
    mode: "asar" | "installer";
    fromVersion: string;
    toVersion: string;
    updatedPlugins?: string[];
    durationMs?: number;
    error?: string;
    finishedAt?: string;
}

export type UpdateStage = "finding" | "downloading" | "verifying" | "plugins" | "installing";

interface EtagCacheEntry {
    etag: string;
    body: string;
}

class Updater {
    private static logger = getLogger("Updater");
    private static versionCache: string | null = null;
    private static latestReleaseCache: LatestClientRelease | null = null;
    private static runtimeInfoCache: UpdateRuntimeInfo | null = null;
    private static etagCache = new Map<string, EtagCacheEntry>();

    public static getBuildMeta(): BuildMeta {
        return BUILD_META;
    }

    public static getLatestClientRelease(): LatestClientRelease | null {
        return this.latestReleaseCache;
    }

    public static isReleaseNewer(remote: LatestClientRelease): boolean {
        const currentVersion = this.getCurrentVersion();
        if (Helpers.isNewerVersion(remote.version, currentVersion)) {
            return true;
        }
        if (Helpers.isNewerVersion(currentVersion, remote.version)) {
            return false;
        }
        if (
            typeof remote.buildNumber === "number" &&
            remote.buildNumber > 0 &&
            BUILD_META.buildNumber > 0 &&
            remote.buildNumber > BUILD_META.buildNumber
        ) {
            return true;
        }
        return false;
    }

    public static async getRuntimeInfo(): Promise<UpdateRuntimeInfo | null> {
        if (this.runtimeInfoCache) return this.runtimeInfoCache;
        if (!ipcRenderer) return null;
        try {
            const info = (await ipcRenderer.invoke(IPC_CHANNELS.UPDATE_GET_RUNTIME_INFO)) as UpdateRuntimeInfo;
            this.runtimeInfoCache = info;
            return info;
        } catch {
            return null;
        }
    }

    public static async getLastUpdateResult(): Promise<LastUpdateResult | null> {
        if (!ipcRenderer) return null;
        try {
            return (await ipcRenderer.invoke(IPC_CHANNELS.UPDATE_GET_LAST_RESULT)) as LastUpdateResult | null;
        } catch {
            return null;
        }
    }

    public static canUseFastAsarUpdate(release: LatestClientRelease, info: UpdateRuntimeInfo | null): boolean {
        if (!info || info.platform !== "win32") return false;
        if (!info.isPackaged || info.isPortable || !info.resourcesWritable) return false;
        if (!release.asar?.url || !release.asar?.uncompressedSha256) return false;
        if (!info.buildMeta?.runtimeHash || !release.runtimeHash) return false;
        return info.buildMeta.runtimeHash === release.runtimeHash;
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

                const fromTagName = this.extractVersionToken(typeof parsed.tag_name === "string" ? parsed.tag_name : null);
                if (fromTagName) return fromTagName;

                const fromReleaseName = this.extractVersionToken(typeof parsed.name === "string" ? parsed.name : null);
                if (fromReleaseName) return fromReleaseName;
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

    private static parseManifestRelease(raw: string): LatestClientRelease | null {
        const data = JSON.parse(raw) as Record<string, unknown>;
        const version = this.extractVersionToken(typeof data.version === "string" ? data.version : null);
        if (!version) return null;

        const targetKey = `${process.platform}-${process.arch}`;
        const asarMap = (data.asar && typeof data.asar === "object" ? data.asar : null) as Record<string, AsarUpdateAsset> | null;
        const installerMap = (data.installer && typeof data.installer === "object" ? data.installer : null) as Record<string, InstallerUpdateAsset> | null;
        const asar = asarMap?.[targetKey];
        const installer = installerMap?.[targetKey];

        const assets: GitHubReleaseAsset[] = [];
        if (installer?.url && installer?.file) {
            assets.push({ name: installer.file, browser_download_url: installer.url });
        }

        const tag = typeof data.tag === "string" ? data.tag : `v${version}`;
        const releaseUrl =
            typeof data.releaseUrl === "string" && data.releaseUrl.trim()
                ? data.releaseUrl.trim()
                : URLS.RELEASES_PAGE;

        return {
            version,
            releaseUrl,
            channel: data.channel === "beta" ? "beta" : "stable",
            tagName: tag,
            releaseName: `${CHANNEL.appName} v${version}`,
            buildNumber: typeof data.buildNumber === "number" ? data.buildNumber : undefined,
            commitSha: typeof data.commitSha === "string" ? data.commitSha : undefined,
            runtimeHash: typeof data.runtimeHash === "string" ? data.runtimeHash : undefined,
            publishedAt: typeof data.publishedAt === "string" ? data.publishedAt : undefined,
            body: typeof data.notes === "string" ? data.notes : undefined,
            asar: asar?.url ? asar : undefined,
            installer: installer?.url ? installer : undefined,
            assets: assets.length > 0 ? assets : undefined,
        };
    }

    private static parseGitHubReleaseObject(data: Record<string, unknown>): LatestClientRelease | null {
        if (!data || data.draft) return null;
        const version =
            this.extractVersionToken(typeof data.tag_name === "string" ? data.tag_name : null) ||
            this.extractVersionToken(typeof data.name === "string" ? data.name : null);
        if (!version) return null;

        const releaseUrl =
            typeof data.html_url === "string" && data.html_url.trim()
                ? data.html_url.trim()
                : URLS.RELEASES_PAGE;
        const rawAssets = Array.isArray(data.assets) ? (data.assets as GitHubReleaseAsset[]) : undefined;

        return {
            version,
            releaseUrl,
            channel: data.prerelease ? "beta" : "stable",
            tagName: typeof data.tag_name === "string" ? data.tag_name : undefined,
            releaseName: typeof data.name === "string" ? data.name : undefined,
            publishedAt: typeof data.published_at === "string" ? data.published_at : undefined,
            body: typeof data.body === "string" ? data.body : undefined,
            assets: rawAssets,
        };
    }

    public static async fetchLatestClientRelease(): Promise<LatestClientRelease | null> {
        let bestCandidate: LatestClientRelease | null = null;

        // 1. Primary: atomic channel update-manifest.json (zero API rate limit, zero Fastly cache lag)
        try {
            const raw = await this.httpsGetText(`${URLS.UPDATE_MANIFEST}?_t=${Date.now()}`, 8, false);
            bestCandidate = this.parseManifestRelease(raw);
        } catch (error) {
            this.logger.info(`Manifest fetch unavailable, falling back to Releases API: ${(error as Error).message}`);
        }

        // 2. Fallback: GitHub Releases API with ETag conditional caching (304 costs 0 rate limit)
        if (!bestCandidate) {
            try {
                const raw = await this.httpsGetText(URLS.RELEASES_API, 8, true);
                const data = JSON.parse(raw) as unknown;
                if (CHANNEL.isBeta && Array.isArray(data)) {
                    const betaRelease = data.find((r) => {
                        const obj = r as Record<string, unknown>;
                        return Boolean(obj && !obj.draft && obj.prerelease && obj.tag_name !== "beta-latest");
                    }) as Record<string, unknown> | undefined;
                    if (betaRelease) {
                        bestCandidate = this.parseGitHubReleaseObject(betaRelease);
                    }
                } else if (data && typeof data === "object" && !Array.isArray(data)) {
                    bestCandidate = this.parseGitHubReleaseObject(data as Record<string, unknown>);
                }
            } catch (error) {
                this.logger.warn(`Failed to fetch latest release from API: ${(error as Error).message}`);
            }
        }

        // 3. Last-resort fallback: raw version file
        if (!bestCandidate) {
            try {
                const text = await this.httpsGetText(`${URLS.VERSION_CHECK}?_t=${Date.now()}`, 8, false);
                const version = this.extractClientVersionFromRemote(text);
                if (version) {
                    bestCandidate = {
                        version,
                        releaseUrl: URLS.RELEASES_PAGE,
                        channel: CHANNEL.id,
                    };
                }
            } catch (error) {
                this.logger.warn(`Failed to fetch version file: ${(error as Error).message}`);
            }
        }

        if (bestCandidate) {
            this.latestReleaseCache = bestCandidate;
            this.logger.info(`Latest ${CHANNEL.id} version available: v${bestCandidate.version}`);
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

    private static async httpsGetText(url: string, maxRedirects = 8, useEtag = false): Promise<string> {
        return new Promise((resolve, reject) => {
            const cacheKey = url;
            const cached = useEtag ? this.etagCache.get(cacheKey) : undefined;

            const doReq = (targetUrl: string, redirectsLeft: number) => {
                const headers: Record<string, string> = {
                    "User-Agent": "Stremio-Enhanced",
                    Accept: "application/vnd.github+json, application/json, text/plain, */*",
                    "Cache-Control": "no-cache",
                };
                if (cached?.etag && targetUrl === url) {
                    headers["If-None-Match"] = cached.etag;
                }

                const req = https.get(targetUrl, { headers, timeout: 15000 }, (res) => {
                    const status = res.statusCode || 0;
                    if (status === 304 && cached) {
                        res.resume();
                        resolve(cached.body);
                        return;
                    }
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
                    res.on("end", () => {
                        if (useEtag && typeof res.headers.etag === "string" && res.headers.etag) {
                            this.etagCache.set(cacheKey, { etag: res.headers.etag, body });
                        }
                        resolve(body);
                    });
                    res.on("error", reject);
                });
                req.on("timeout", () => {
                    req.destroy(new Error("Request timed out"));
                });
                req.on("error", reject);
            };
            doReq(url, maxRedirects);
        });
    }

    private static async streamDownloadToFile(
        url: string,
        destPath: string,
        onProgress?: (percent: number) => void,
        maxRedirects = 10
    ): Promise<{ sha256: string; bytes: number }> {
        return new Promise((resolve, reject) => {
            const doReq = (targetUrl: string, redirectsLeft: number) => {
                const req = https.get(
                    targetUrl,
                    {
                        headers: {
                            "User-Agent": "Stremio-Enhanced",
                            Accept: "application/octet-stream, */*",
                        },
                        timeout: 30000,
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
                        const hash = createHash("sha256");

                        const fileStream = createWriteStream(destPath);
                        res.on("data", (chunk: Buffer) => {
                            receivedBytes += chunk.length;
                            hash.update(chunk);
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
                                else resolve({ sha256: hash.digest("hex"), bytes: receivedBytes });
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
                );
                req.on("timeout", () => {
                    req.destroy(new Error("Download timed out"));
                });
                req.on("error", reject);
            };
            doReq(url, maxRedirects);
        });
    }

    private static async gunzipAndHash(srcGzPath: string, destStagedPath: string): Promise<{ sha256: string; bytes: number }> {
        const hash = createHash("sha256");
        let bytes = 0;
        const gunzip = createGunzip();
        gunzip.on("data", (chunk: Buffer) => {
            bytes += chunk.length;
            hash.update(chunk);
        });
        await pipeline(createReadStream(srcGzPath), gunzip, createWriteStream(destStagedPath));
        return { sha256: hash.digest("hex"), bytes };
    }

    public static async checkForUpdates(showNoUpdatePrompt: boolean): Promise<boolean> {
        if (process.env.FLATPAK_ID) {
            if (showNoUpdatePrompt) {
                const currentVersion = this.getCurrentVersion();
                await this.notify(
                    "info",
                    "Managed by Flatpak",
                    `You're running ${CHANNEL.appName} v${currentVersion} as a Flatpak.`
                );
            }
            return false;
        }
        try {
            const latest = await this.fetchLatestClientRelease();
            const currentVersion = this.getCurrentVersion();

            if (latest && this.isReleaseNewer(latest)) {
                this.logger.info(`Update available: v${latest.version} (current: v${currentVersion})`);

                if (typeof document !== "undefined" && document.body) {
                    document.getElementById("updateModalContainer")?.remove();
                    const templateCandidates = [
                        join(__dirname, "../components/update-modal/update-modal.html"),
                        join(__dirname, "components/update-modal/update-modal.html"),
                    ];
                    const templatePath = templateCandidates.find((p) => existsSync(p)) || templateCandidates[0];
                    const releaseNotes = latest.body || (await this.getReleaseNotes());
                    const safeNotes = releaseNotes
                        .replace(/&/g, "&amp;")
                        .replace(/</g, "&lt;")
                        .replace(/>/g, "&gt;")
                        .replace(/\r?\n/g, "<br>");
                    const modalHtml = existsSync(templatePath)
                        ? readFileSync(templatePath, "utf-8")
                            .replace(/\{\{\s*currentVersion\s*\}\}/g, currentVersion)
                            .replace(/\{\{\s*latestVersion\s*\}\}/g, latest.version)
                            .replace(/\{\{\s*newVersion\s*\}\}/g, latest.version)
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
                            void this.downloadAndExecuteUpdate(downloadBtn as HTMLElement, latest.assets);
                        });
                        return true;
                    }
                }

                const choice = await Helpers.showAlert(
                    "info",
                    "Update Available",
                    `A new version of ${CHANNEL.appName} (v${latest.version}) is available! You are currently running v${currentVersion}.\n\nDo you want to download and install it now?`,
                    ["Download & Install", "Later"]
                );
                if (choice === 0) {
                    await this.downloadAndExecuteUpdate(undefined, latest.assets);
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

    public static async getLatestVersion(): Promise<string> {
        const latest = await this.fetchLatestClientRelease();
        if (latest) return latest.version;
        const text = await this.httpsGetText(`${URLS.VERSION_CHECK}?_t=${Date.now()}`, 8, false);
        const version = text.trim();
        this.logger.info(`Latest version available: v${version}`);
        return version;
    }

    public static getCurrentVersion(): string {
        if (this.versionCache) {
            return this.versionCache;
        }
        if (BUILD_META.version && BUILD_META.version !== "0.0.0") {
            this.versionCache = BUILD_META.version;
            return this.versionCache;
        }

        try {
            const candidates = [
                join(__dirname, "version"),
                join(__dirname, "..", "version"),
                join(__dirname, "..", "..", "version"),
            ];
            const hit = candidates.find((p) => existsSync(p));
            if (hit) {
                this.versionCache = readFileSync(hit, "utf-8").trim();
                return this.versionCache;
            }
            return "0.0.0";
        } catch (error) {
            this.logger.error(`Failed to read version file: ${(error as Error).message}`);
            return "0.0.0";
        }
    }

    public static async getReleaseNotes(): Promise<string> {
        try {
            const latest = this.latestReleaseCache || (await this.fetchLatestClientRelease());
            return latest?.body || "No release notes available.";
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

    public static async downloadAndApplyUnifiedUpdate(
        release: LatestClientRelease,
        options?: {
            beforeApply?: () => Promise<string[]>;
            onProgress?: (pct: number, stage: UpdateStage, detail?: string) => void;
        }
    ): Promise<void> {
        const onProgress = options?.onProgress;
        const targetDir = tmpdir();
        if (!existsSync(targetDir)) mkdirSync(targetDir, { recursive: true });

        const cleanupFiles: string[] = [];
        const cleanupAll = () => {
            for (const f of cleanupFiles) {
                if (f && existsSync(f)) {
                    try { unlinkSync(f); } catch { /* ignore */ }
                }
            }
        };

        try {
            onProgress?.(0, "finding", "Checking fastest update path…");
            const runtimeInfo = await this.getRuntimeInfo();
            const currentVersion = this.getCurrentVersion();
            const stamp = Date.now();

            // Tier 1: Fast atomic app.asar hot-swap (~1-2s restart!)
            if (this.canUseFastAsarUpdate(release, runtimeInfo) && release.asar) {
                const gzPath = join(targetDir, `imberio-update-${stamp}.asar.gz`);
                const stagedPath = join(targetDir, `imberio-update-${stamp}.staged`);
                cleanupFiles.push(gzPath, stagedPath);

                try {
                    const sizeMb = (release.asar.size / 1024 / 1024).toFixed(1);
                    this.logger.info(`Downloading fast delta app.asar (${sizeMb} MB) from ${release.asar.url}`);
                    onProgress?.(0, "downloading", `Fast update (${sizeMb} MB)…`);

                    const dl = await this.streamDownloadToFile(release.asar.url, gzPath, (pct) => {
                        onProgress?.(Math.min(82, Math.round(pct * 0.82)), "downloading", `Fast update (${sizeMb} MB)…`);
                    });
                    if (dl.sha256.toLowerCase() !== release.asar.sha256.toLowerCase()) {
                        throw new Error("Compressed app.asar checksum mismatch");
                    }

                    onProgress?.(86, "verifying", "Extracting & verifying integrity…");
                    const extracted = await this.gunzipAndHash(gzPath, stagedPath);
                    try { unlinkSync(gzPath); } catch { /* ignore */ }

                    if (extracted.sha256.toLowerCase() !== release.asar.uncompressedSha256.toLowerCase()) {
                        throw new Error("Extracted app.asar checksum mismatch");
                    }
                    if (release.asar.uncompressedSize > 0 && extracted.bytes !== release.asar.uncompressedSize) {
                        throw new Error("Extracted app.asar size mismatch");
                    }

                    let updatedPlugins: string[] = [];
                    if (options?.beforeApply) {
                        onProgress?.(94, "plugins", "Applying plugin updates…");
                        updatedPlugins = await options.beforeApply();
                    }

                    onProgress?.(100, "installing", "Swapping & restarting…");
                    const res = await ipcRenderer.invoke(IPC_CHANNELS.UPDATE_APPLY, {
                        mode: "asar",
                        filePath: stagedPath,
                        expectedSha256: release.asar.uncompressedSha256,
                        expectedSize: release.asar.uncompressedSize,
                        fromVersion: currentVersion,
                        toVersion: release.version,
                        updatedPlugins,
                    });
                    if (res?.started) return;
                    throw new Error("Fast swap did not start");
                } catch (fastErr) {
                    this.logger.warn(`Fast app.asar update unavailable/failed (${(fastErr as Error).message}); falling back to full installer.`);
                    cleanupAll();
                    cleanupFiles.length = 0;
                }
            }

            // Tier 2: Full installer fallback (for Electron/libmpv upgrades or first migration)
            onProgress?.(0, "finding", "Locating installer…");
            const installerAsset = release.installer?.url
                ? { url: release.installer.url, name: release.installer.file, sha256: release.installer.sha256 }
                : await this.getDownloadUrl(release.assets);

            if (!installerAsset) {
                throw new Error("Could not find a valid download for your Operating System.");
            }

            this.logger.info(`Downloading full installer: ${installerAsset.name} from ${installerAsset.url}`);
            onProgress?.(0, "downloading", "Downloading full installer…");
            const filePath = join(targetDir, `imberio-update-${stamp}-${installerAsset.name}`);
            cleanupFiles.push(filePath);

            const dl = await this.streamDownloadToFile(installerAsset.url, filePath, (pct) => {
                onProgress?.(Math.min(92, Math.round(pct * 0.92)), "downloading", "Downloading full installer…");
            });

            if (!existsSync(filePath) || statSync(filePath).size < 100_000) {
                throw new Error("Downloaded installer file is incomplete.");
            }
            if ("sha256" in installerAsset && installerAsset.sha256) {
                onProgress?.(94, "verifying", "Verifying installer checksum…");
                if (dl.sha256.toLowerCase() !== installerAsset.sha256.toLowerCase()) {
                    throw new Error("Installer checksum verification failed.");
                }
            }

            let updatedPlugins: string[] = [];
            if (options?.beforeApply) {
                onProgress?.(96, "plugins", "Applying plugin updates…");
                updatedPlugins = await options.beforeApply();
            }

            onProgress?.(100, "installing", "Installing & restarting…");
            if (process.platform === "win32" && installerAsset.name.endsWith(".exe") && ipcRenderer) {
                const res = await ipcRenderer.invoke(IPC_CHANNELS.UPDATE_APPLY, {
                    mode: "installer",
                    filePath,
                    expectedSha256: "sha256" in installerAsset ? installerAsset.sha256 : undefined,
                    fromVersion: currentVersion,
                    toVersion: release.version,
                    updatedPlugins,
                });
                if (res?.started) return;
            }

            const openErr = await shell.openPath(filePath);
            if (openErr) shell.showItemInFolder(filePath);
        } catch (error) {
            cleanupAll();
            throw error;
        }
    }

    public static async downloadAndAutoInstall(
        cachedAssets?: GitHubReleaseAsset[],
        onProgress?: (pct: number, stage: "finding" | "downloading" | "installing") => void
    ): Promise<void> {
        const release: LatestClientRelease = this.latestReleaseCache || {
            version: "",
            releaseUrl: URLS.RELEASES_PAGE,
            assets: cachedAssets,
        };
        await this.downloadAndApplyUnifiedUpdate(release, {
            onProgress: (pct, stage) => {
                const mapped = stage === "verifying" || stage === "plugins" ? "downloading" : stage;
                onProgress?.(pct, mapped);
            },
        });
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
                const latest = await this.fetchLatestClientRelease();
                assets = latest?.assets ?? [];
            }

            const currentPlatform = process.platform;
            const currentArch = process.arch;

            let targetAsset: GitHubReleaseAsset | undefined;

            if (currentPlatform === "win32") {
                targetAsset =
                    assets.find((a) => /setup/i.test(a.name) && a.name.endsWith(".exe")) ||
                    assets.find((a) => a.name.endsWith(".exe"));
            } else if (currentPlatform === "darwin") {
                if (currentArch === "arm64") {
                    targetAsset = assets.find((a) => a.name.includes("arm64") && a.name.endsWith(".dmg"));
                } else {
                    targetAsset = assets.find((a) => !a.name.includes("arm64") && a.name.endsWith(".dmg"));
                }
            } else if (currentPlatform === "linux") {
                if (currentArch === "arm64") {
                    targetAsset = assets.find((a) => a.name.includes("arm64") && a.name.endsWith(".AppImage"));
                } else {
                    targetAsset = assets.find((a) => !a.name.includes("arm64") && a.name.endsWith(".AppImage"));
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

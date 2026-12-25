import { readFileSync, writeFileSync, readdirSync, renameSync, statSync, existsSync, mkdirSync, unlinkSync } from "fs";
import { shell } from "electron";
import { basename, isAbsolute, join, relative, resolve } from "path";
import Properties from "./Properties";
import { MetaData } from "../interfaces/MetaData";
import { getLogger } from "../utils/logger";
import { CHANNEL, FILE_EXTENSIONS, URLS } from "../constants";
import ExtractMetaData from "../utils/ExtractMetaData";
import RegistryMetaData from "../interfaces/RegistryMetaData";
import Helpers from "../utils/Helpers";
import Updater from "./Updater";

export interface PluginUpdateCheckResult {
    hasUpdate: boolean;
    newContent?: string;
    newMetaData?: MetaData;
    installedMetaData?: MetaData;
    registryVersion?: string | null;
    changelog?: string;
    updateUrl?: string;
}

export interface BatchPluginUpdateItem {
    fileName: string;
    name: string;
    currentVersion: string;
    newVersion: string;
    newContent: string;
    changelog: string;
    updateUrl?: string;
    registryVersion?: string | null;
}

const HUB_RAW_REGEX = /^https:\/\/raw\.githubusercontent\.com\/iiMBdr\/stremio-enhanced\/(?:refs\/heads\/)?(?:main|beta|[0-9a-f]{40})\/hub\/(.+?)(?:\?.*)?$/i;

class ModManager {
    private static logger = getLogger("ModManager");
    private static cachedCommitSha: string | null = null;
    private static cachedCommitEtag: string | null = null;
    private static lastCommitCheckAt = 0;
    private static commitShaInFlight: Promise<string | null> | null = null;

    private static resolveSafeModPath(fileName: string, type: "plugin" | "theme"): string | null {
        const expectedExt = type === "plugin" ? FILE_EXTENSIONS.PLUGIN : FILE_EXTENSIONS.THEME;
        if (
            typeof fileName !== "string" ||
            fileName.length === 0 ||
            fileName.includes("\0") ||
            fileName.includes("/") ||
            fileName.includes("\\") ||
            fileName.includes("..") ||
            !fileName.endsWith(expectedExt)
        ) {
            return null;
        }
        const base = resolve(type === "plugin" ? Properties.pluginsPath : Properties.themesPath);
        const candidate = resolve(base, fileName);
        const rel = relative(base, candidate);
        if (!rel || rel.startsWith("..") || isAbsolute(rel)) return null;
        return candidate;
    }

    public static getPluginContent(pluginName: string): string | null {
        const pluginPath = this.resolveSafeModPath(pluginName, "plugin");
        if (!pluginPath || !existsSync(pluginPath)) return null;
        return readFileSync(pluginPath, "utf-8");
    }

    public static getInstalledThemes(): string[] {
        const dirPath = Properties.themesPath;
        if (!existsSync(dirPath)) return [];
        return readdirSync(dirPath).filter((f) => {
            try { return statSync(join(dirPath, f)).isFile(); } catch { return false; }
        });
    }

    public static getInstalledPlugins(): string[] {
        const dirPath = Properties.pluginsPath;
        if (!existsSync(dirPath)) return [];
        return readdirSync(dirPath).filter((f) => {
            try { return statSync(join(dirPath, f)).isFile(); } catch { return false; }
        });
    }

    public static isThemeInstalled(fileName: string): boolean {
        return this.getInstalledThemes().includes(fileName);
    }

    public static isPluginInstalled(fileName: string): boolean {
        return this.getInstalledPlugins().includes(fileName);
    }

    public static openFolder(folderPath: string): void {
        shell.openPath(folderPath).then(error => {
            if (error) this.logger.error(`Failed to open folder ${folderPath}: ${error}`);
        });
    }

    /**
     * Resolves the latest commit SHA of the active channel branch (beta/main) using
     * ETag conditional requests (304 Not Modified consumes zero GitHub API rate limit).
     * Fetching raw.githubusercontent.com/<SHA>/... completely eliminates Fastly's 5-min branch cache!
     */
    public static async resolveHubCommitSha(forceRefresh = false): Promise<string | null> {
        if (!forceRefresh && this.cachedCommitSha && Date.now() - this.lastCommitCheckAt < 15_000) {
            return this.cachedCommitSha;
        }
        if (this.commitShaInFlight) {
            return this.commitShaInFlight;
        }

        const task = (async (): Promise<string | null> => {
            try {
                const headers: Record<string, string> = {
                    Accept: "application/vnd.github.sha",
                    "User-Agent": "Stremio-Enhanced",
                };
                if (this.cachedCommitEtag) {
                    headers["If-None-Match"] = this.cachedCommitEtag;
                }
                const res = await fetch(URLS.HUB_COMMITS_API, { headers, cache: "no-store" });
                if (res.status === 304 && this.cachedCommitSha) {
                    this.lastCommitCheckAt = Date.now();
                    return this.cachedCommitSha;
                }
                if (res.ok) {
                    const sha = (await res.text()).trim();
                    if (/^[0-9a-f]{40}$/i.test(sha)) {
                        this.cachedCommitSha = sha;
                        const etag = res.headers.get("etag");
                        if (etag) this.cachedCommitEtag = etag;
                        this.lastCommitCheckAt = Date.now();
                        return sha;
                    }
                }
            } catch (err) {
                this.logger.warn(`Commit SHA lookup failed: ${(err as Error).message}`);
            }

            const manifestSha = Updater.getLatestClientRelease()?.commitSha;
            if (manifestSha && /^[0-9a-f]{40}$/i.test(manifestSha)) {
                return manifestSha;
            }
            return this.cachedCommitSha;
        })();

        this.commitShaInFlight = task;
        try {
            return await task;
        } finally {
            if (this.commitShaInFlight === task) {
                this.commitShaInFlight = null;
            }
        }
    }

    /**
     * Rewrites repo Hub raw URLs to the active channel's exact commit SHA so both
     * beta/main channel isolation and zero-lag freshness work automatically.
     */
    public static rewriteHubRawUrl(rawUrl: string, commitSha: string | null): string {
        const match = rawUrl.match(HUB_RAW_REGEX);
        if (!match || !match[1]) return rawUrl;
        const ref = commitSha || CHANNEL.branch;
        return `https://raw.githubusercontent.com/${CHANNEL.repoSlug}/${ref}/hub/${match[1]}`;
    }

    public static async fetchCustomHubMods(commitSha?: string | null): Promise<{ plugins: unknown[]; themes: unknown[] }> {
        try {
            const sha = commitSha !== undefined ? commitSha : await this.resolveHubCommitSha(false);
            const targetUrl = this.rewriteHubRawUrl(URLS.CUSTOM_HUB_REGISTRY, sha);
            const sep = targetUrl.includes("?") ? "&" : "?";
            const url = sha ? targetUrl : `${targetUrl}${sep}_t=${Date.now()}`;
            const response = await fetch(url, { cache: "no-store" });
            if (!response.ok) return { plugins: [], themes: [] };
            const data = await response.json();
            const rewriteEntry = (entry: Record<string, unknown>) => {
                const copy: Record<string, unknown> = { ...entry, isHub: true };
                if (typeof copy.download === "string") {
                    copy.download = this.rewriteHubRawUrl(copy.download, sha);
                }
                return copy;
            };
            const plugins = Array.isArray(data?.plugins)
                ? data.plugins.map((p: Record<string, unknown>) => rewriteEntry(p))
                : [];
            const themes = Array.isArray(data?.themes)
                ? data.themes.map((t: Record<string, unknown>) => rewriteEntry(t))
                : [];
            return { plugins, themes };
        } catch (err) {
            this.logger.warn(`Failed to fetch custom hub registry: ${(err as Error).message}`);
            return { plugins: [], themes: [] };
        }
    }

    public static async fetchMods(commitSha?: string | null): Promise<{ plugins: unknown[]; themes: unknown[] }> {
        const [hubResult, officialResult] = await Promise.allSettled([
            this.fetchCustomHubMods(commitSha),
            fetch(URLS.REGISTRY, { cache: "no-store" }).then((r) => {
                if (!r.ok) throw new Error(`HTTP ${r.status}`);
                return r.json();
            }),
        ]);

        const hubData = hubResult.status === "fulfilled" ? hubResult.value : { plugins: [], themes: [] };
        const officialRaw = officialResult.status === "fulfilled" ? officialResult.value : { plugins: [], themes: [] };

        const mergeLists = (hubItems: unknown[], officialItems: unknown[]): unknown[] => {
            const seen = new Set<string>();
            const merged: unknown[] = [];
            for (const item of [...hubItems, ...officialItems]) {
                const mod = item as { download?: string; name?: string };
                const key = (mod?.download ? Helpers.getFileNameFromUrl(mod.download) : mod?.name || "").toLowerCase();
                if (key && seen.has(key)) continue;
                if (key) seen.add(key);
                merged.push(item);
            }
            return merged;
        };

        const officialPlugins = Array.isArray(officialRaw?.plugins) ? officialRaw.plugins : [];
        const officialThemes = Array.isArray(officialRaw?.themes) ? officialRaw.themes : [];

        return {
            plugins: mergeLists(hubData.plugins, officialPlugins),
            themes: mergeLists(hubData.themes, officialThemes),
        };
    }

    private static isSafeHttpUrl(rawUrl: string): boolean {
        try {
            const parsed = new URL(rawUrl);
            return parsed.protocol === 'https:' || parsed.protocol === 'http:';
        } catch {
            return false;
        }
    }

    public static async downloadMod(modLink: string, type: "plugin" | "theme"): Promise<string> {
        if (!this.isSafeHttpUrl(modLink)) {
            throw new Error(`Disallowed mod download URL protocol: ${modLink}`);
        }
        const sha = HUB_RAW_REGEX.test(modLink) ? await this.resolveHubCommitSha(false) : null;
        const resolvedUrl = this.rewriteHubRawUrl(modLink, sha);
        this.logger.info(`Downloading ${type} from: ${resolvedUrl}`);
        const response = await fetch(resolvedUrl, { cache: "no-store" });
        if (!response.ok) throw new Error(`Failed to download: ${response.status}`);

        const saveDir = type === "plugin" ? Properties.pluginsPath : Properties.themesPath;
        if (!existsSync(saveDir)) mkdirSync(saveDir, { recursive: true });

        const expectedExt = type === "plugin" ? FILE_EXTENSIONS.PLUGIN : FILE_EXTENSIONS.THEME;
        const filename = basename(new URL(resolvedUrl).pathname);
        if (!filename || filename.includes('..') || !filename.endsWith(expectedExt)) {
            throw new Error(`Invalid ${type} filename from URL: ${filename}`);
        }
        const filePath = join(saveDir, filename);
        const tmpPath = `${filePath}.tmp-${Date.now()}`;

        const buffer = Buffer.from(await response.arrayBuffer());
        try {
            writeFileSync(tmpPath, buffer);
            renameSync(tmpPath, filePath);
        } catch (err) {
            if (existsSync(tmpPath)) {
                try { unlinkSync(tmpPath); } catch { /* ignore */ }
            }
            throw err;
        }

        this.logger.info(`Downloaded ${type} saved to: ${filePath}`);
        return filePath;
    }

    public static deleteModFile(fileName: string, type: "plugin" | "theme"): void {
        const targetPath = this.resolveSafeModPath(fileName, type);
        if (!targetPath) {
            this.logger.warn(`Blocked unsafe ${type} delete filename: ${String(fileName)}`);
            return;
        }
        if (existsSync(targetPath)) {
            unlinkSync(targetPath);
            this.logger.info(`Deleted ${type} file: ${fileName}`);
        }
    }

    public static saveModFile(fileName: string, type: "plugin" | "theme", content: string): void {
        const targetPath = this.resolveSafeModPath(fileName, type);
        if (!targetPath) {
            this.logger.warn(`Blocked unsafe ${type} save filename: ${String(fileName)}`);
            return;
        }
        const dir = type === "plugin" ? Properties.pluginsPath : Properties.themesPath;
        if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
        const tmpPath = `${targetPath}.tmp-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
        try {
            writeFileSync(tmpPath, content, 'utf-8');
            renameSync(tmpPath, targetPath);
        } catch (err) {
            if (existsSync(tmpPath)) {
                try { unlinkSync(tmpPath); } catch { /* ignore */ }
            }
            throw err;
        }
    }

    private static async checkSingleItemUpdate(
        itemFile: string,
        commitSha: string | null,
        registryPluginsMap?: Map<string, RegistryMetaData>
    ): Promise<PluginUpdateCheckResult | null> {
        const type = itemFile.endsWith(FILE_EXTENSIONS.THEME) ? "theme" : "plugin";
        const itemPath = this.resolveSafeModPath(itemFile, type);
        if (!itemPath) return null;
        const installedMetaData = ExtractMetaData.extractMetadataFromFile(itemPath) as MetaData | null;
        if (!installedMetaData) return null;

        const registryEntry = type === "plugin" ? registryPluginsMap?.get(itemFile.toLowerCase()) : undefined;
        let rawUpdateUrl = installedMetaData.updateUrl;
        if ((!rawUpdateUrl || rawUpdateUrl === "none") && registryEntry?.download) {
            rawUpdateUrl = registryEntry.download;
        }
        if (!rawUpdateUrl || rawUpdateUrl === "none") return null;
        if (!this.isSafeHttpUrl(rawUpdateUrl)) {
            this.logger.warn(`Blocked unsafe updateUrl protocol for ${itemFile}: ${rawUpdateUrl}`);
            return null;
        }

        const resolvedUrl = this.rewriteHubRawUrl(rawUpdateUrl, commitSha);
        const fetchUrl = resolvedUrl !== rawUpdateUrl
            ? resolvedUrl
            : `${resolvedUrl}${resolvedUrl.includes("?") ? "&" : "?"}_t=${Date.now()}`;

        try {
            const request = await fetch(fetchUrl, { cache: "no-store" });
            if (request.status !== 200) return null;

            const responseText = await request.text();
            const extractedMetaData = ExtractMetaData.extractMetadataFromText(responseText) as MetaData | null;

            if (!extractedMetaData) {
                this.logger.warn(`Failed to check for updates for the ${type} ${installedMetaData.name}. The provided updateUrl leads to content with invalid metadata.`);
                return null;
            }

            if (Helpers.isNewerVersion(extractedMetaData.version, installedMetaData.version)) {
                this.logger.info(`New update found for ${type} ${installedMetaData.name} (v${installedMetaData.version} -> v${extractedMetaData.version})`);

                let registryVersion: string | null = null;
                if (type === "plugin") {
                    try {
                        registryVersion = registryEntry?.version ?? (registryPluginsMap ? null : await this.getRegistryPluginVersion(itemFile, commitSha));
                    } catch {
                        registryVersion = null;
                    }
                }

                return {
                    hasUpdate: true,
                    newContent: responseText,
                    newMetaData: extractedMetaData,
                    installedMetaData,
                    registryVersion,
                    changelog: extractedMetaData.changelog || "",
                    updateUrl: resolvedUrl,
                };
            }
            return { hasUpdate: false, installedMetaData };
        } catch (error) {
            this.logger.error(`Error checking updates for ${itemFile}: ${(error as Error).message}`);
            return null;
        }
    }

    public static async checkUpdateData(itemFile: string): Promise<PluginUpdateCheckResult | null> {
        const commitSha = await this.resolveHubCommitSha(false);
        return this.checkSingleItemUpdate(itemFile, commitSha);
    }

    /**
     * Batched, zero-stale-cache check for ALL installed plugins in parallel.
     * Resolves branch commit SHA once and fetches the registry once.
     */
    public static async checkAllInstalledPluginUpdates(forceRefresh = false): Promise<BatchPluginUpdateItem[]> {
        const installedFiles = this.getInstalledPlugins().filter((f) => f.endsWith(FILE_EXTENSIONS.PLUGIN));
        if (installedFiles.length === 0) return [];

        const commitSha = await this.resolveHubCommitSha(forceRefresh);
        const registryData = await this.fetchMods(commitSha).catch(() => ({ plugins: [], themes: [] }));
        const registryMap = new Map<string, RegistryMetaData>();
        for (const item of (registryData.plugins || []) as RegistryMetaData[]) {
            if (!item?.download) continue;
            const key = Helpers.getFileNameFromUrl(item.download).toLowerCase();
            if (key && !registryMap.has(key)) registryMap.set(key, item);
        }

        const results = await Promise.all(
            installedFiles.map(async (fileName): Promise<BatchPluginUpdateItem | null> => {
                try {
                    const u = await this.checkSingleItemUpdate(fileName, commitSha, registryMap);
                    if (u?.hasUpdate && u.newMetaData && u.newContent && u.installedMetaData) {
                        return {
                            fileName,
                            name: u.installedMetaData.name || u.newMetaData.name || fileName,
                            currentVersion: u.installedMetaData.version || "1.0.0",
                            newVersion: u.newMetaData.version,
                            newContent: u.newContent,
                            changelog: u.changelog || u.newMetaData.changelog || "",
                            updateUrl: u.updateUrl,
                            registryVersion: u.registryVersion,
                        };
                    }
                    return null;
                } catch {
                    return null;
                }
            })
        );

        return results.filter((x): x is BatchPluginUpdateItem => Boolean(x));
    }

    private static async getRegistryPluginVersion(itemFile: string, commitSha?: string | null): Promise<string | null> {
        const registryData = await this.fetchMods(commitSha);
        const registryPlugins = (registryData.plugins as unknown[]) || [];
        const plugin = registryPlugins.find(p => (p as RegistryMetaData).download?.toLowerCase().endsWith(itemFile.toLowerCase())) as RegistryMetaData | undefined;
        return plugin ? plugin.version : null;
    }
}

export default ModManager;

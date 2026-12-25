import { readFileSync, writeFileSync, readdirSync, statSync, existsSync, mkdirSync, unlinkSync } from "fs";
import { shell } from "electron";
import { basename, isAbsolute, join, relative, resolve } from "path";
import Properties from "./Properties";
import { MetaData } from "../interfaces/MetaData";
import { getLogger } from "../utils/logger";
import { FILE_EXTENSIONS, URLS } from "../constants";
import ExtractMetaData from "../utils/ExtractMetaData";
import RegistryMetaData from "../interfaces/RegistryMetaData";
import Helpers from "../utils/Helpers";

class ModManager {
    private static logger = getLogger("ModManager");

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

    public static async fetchCustomHubMods(): Promise<{ plugins: unknown[]; themes: unknown[] }> {
        try {
            const cacheBust = `?_t=${Date.now()}`;
            const response = await fetch(`${URLS.CUSTOM_HUB_REGISTRY}${cacheBust}`, { cache: "no-store" });
            if (!response.ok) return { plugins: [], themes: [] };
            const data = await response.json();
            const plugins = Array.isArray(data?.plugins)
                ? data.plugins.map((p: Record<string, unknown>) => ({ ...p, isHub: true }))
                : [];
            const themes = Array.isArray(data?.themes)
                ? data.themes.map((t: Record<string, unknown>) => ({ ...t, isHub: true }))
                : [];
            return { plugins, themes };
        } catch (err) {
            this.logger.warn(`Failed to fetch custom hub registry: ${(err as Error).message}`);
            return { plugins: [], themes: [] };
        }
    }

    public static async fetchMods(): Promise<{ plugins: unknown[]; themes: unknown[] }> {
        const [hubResult, officialResult] = await Promise.allSettled([
            this.fetchCustomHubMods(),
            fetch(URLS.REGISTRY).then((r) => {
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
        this.logger.info(`Downloading ${type} from: ${modLink}`);
        const response = await fetch(modLink);
        if (!response.ok) throw new Error(`Failed to download: ${response.status}`);
        
        const saveDir = type === "plugin" ? Properties.pluginsPath : Properties.themesPath;
        if (!existsSync(saveDir)) mkdirSync(saveDir, { recursive: true });
        
        const expectedExt = type === "plugin" ? FILE_EXTENSIONS.PLUGIN : FILE_EXTENSIONS.THEME;
        const filename = basename(new URL(modLink).pathname);
        if (!filename || filename.includes('..') || !filename.endsWith(expectedExt)) {
            throw new Error(`Invalid ${type} filename from URL: ${filename}`);
        }
        const filePath = join(saveDir, filename);

        const buffer = Buffer.from(await response.arrayBuffer());
        writeFileSync(filePath, buffer);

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
        writeFileSync(targetPath, content, 'utf-8');
    }

    public static async checkUpdateData(itemFile: string): Promise<{
        hasUpdate: boolean;
        newContent?: string;
        newMetaData?: MetaData;
        installedMetaData?: MetaData;
        registryVersion?: string | null;
        changelog?: string;
        updateUrl?: string;
    } | null> {
        const type = itemFile.endsWith(FILE_EXTENSIONS.THEME) ? "theme" : "plugin";
        const itemPath = this.resolveSafeModPath(itemFile, type);
        if (!itemPath) return null;
        
        const installedMetaData = ExtractMetaData.extractMetadataFromFile(itemPath) as MetaData | null;
        if (!installedMetaData?.updateUrl || installedMetaData.updateUrl === "none") return null;
        if (!this.isSafeHttpUrl(installedMetaData.updateUrl)) {
            this.logger.warn(`Blocked unsafe updateUrl protocol for ${itemFile}: ${installedMetaData.updateUrl}`);
            return null;
        }

        try {
            const sep = installedMetaData.updateUrl.includes("?") ? "&" : "?";
            const request = await fetch(`${installedMetaData.updateUrl}${sep}_t=${Date.now()}`, { cache: "no-store" });
            if (request.status !== 200) return null;

            const responseText = await request.text();
            const extractedMetaData = ExtractMetaData.extractMetadataFromText(responseText) as MetaData | null;
            
            if (!extractedMetaData) {
                this.logger.warn(`Failed to check for updates for the ${type} ${installedMetaData.name}. The provided updateUrl leads to content with invalid metadata.`);
                return null;
            }

            if (Helpers.isNewerVersion(extractedMetaData.version, installedMetaData.version)) {
                this.logger.info(`New update found for plugin ${installedMetaData.name} (v${installedMetaData.version} -> v${extractedMetaData.version})`)

                let registryVersion: string | null = null;
                if (type === "plugin") {
                    try {
                        registryVersion = await this.getRegistryPluginVersion(itemFile);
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
                    updateUrl: installedMetaData.updateUrl
                };
            }
            return { hasUpdate: false, installedMetaData };
        } catch (error) {
            this.logger.error(`Error checking updates for ${itemFile}: ${(error as Error).message}`);
            return null;
        }
    }

    private static async getRegistryPluginVersion(itemFile: string): Promise<string | null> {
        let registryData = await this.fetchMods();
        let registryPlugins = registryData.plugins as unknown[] || [];
        const plugin = registryPlugins.find(p => (p as RegistryMetaData).download?.endsWith(itemFile)) as RegistryMetaData | undefined;
        return plugin ? plugin.version : null;
    }
}
    
export default ModManager;
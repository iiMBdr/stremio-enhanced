import { existsSync, readFileSync } from "fs";
import { join } from "path";

export type UpdateChannelId = "stable" | "beta";

export interface BuildMeta {
    channel: UpdateChannelId;
    version: string;
    tag: string;
    buildNumber: number;
    commitSha: string;
    runtimeHash: string;
    builtAt: string;
}

export interface ChannelConfig {
    id: UpdateChannelId;
    isBeta: boolean;
    appName: string;
    userDataName: string;
    pluginsDirName: string;
    channelSuffix: string;
    branch: string;
    repoSlug: string;
    manifestUrl: string;
    releasesApi: string;
    releasesPage: string;
    versionCheck: string;
    customHubRegistry: string;
    customHubRepo: string;
    commitsApi: string;
}

const REPO_SLUG = "iiMBdr/stremio-enhanced";

function readFallbackVersion(): string {
    const candidates = [
        join(__dirname, "version"),
        join(__dirname, "..", "version"),
        join(__dirname, "..", "..", "version"),
    ];
    for (const filePath of candidates) {
        if (existsSync(filePath)) {
            try {
                const v = readFileSync(filePath, "utf8").trim();
                if (v) return v;
            } catch {
                // continue
            }
        }
    }
    return "0.0.0";
}

function loadBuildMeta(): BuildMeta {
    const candidates = [
        join(__dirname, "build-meta.json"),
        join(__dirname, "..", "build-meta.json"),
        join(__dirname, "..", "..", "dist", "build-meta.json"),
    ];
    for (const filePath of candidates) {
        if (existsSync(filePath)) {
            try {
                const raw = JSON.parse(readFileSync(filePath, "utf8")) as Partial<BuildMeta>;
                const version = typeof raw.version === "string" && raw.version.trim()
                    ? raw.version.trim()
                    : readFallbackVersion();
                const channel: UpdateChannelId = raw.channel === "beta" || version.toLowerCase().includes("-beta")
                    ? "beta"
                    : "stable";
                return {
                    channel,
                    version,
                    tag: typeof raw.tag === "string" && raw.tag.trim() ? raw.tag.trim() : `v${version}`,
                    buildNumber: typeof raw.buildNumber === "number" && Number.isFinite(raw.buildNumber) ? raw.buildNumber : 0,
                    commitSha: typeof raw.commitSha === "string" ? raw.commitSha.trim() : "",
                    runtimeHash: typeof raw.runtimeHash === "string" ? raw.runtimeHash.trim() : "",
                    builtAt: typeof raw.builtAt === "string" ? raw.builtAt : "",
                };
            } catch {
                // continue to fallback
            }
        }
    }

    const version = readFallbackVersion();
    const channel: UpdateChannelId = version.toLowerCase().includes("-beta") ? "beta" : "stable";
    return {
        channel,
        version,
        tag: `v${version}`,
        buildNumber: 0,
        commitSha: "",
        runtimeHash: "",
        builtAt: "",
    };
}

export const BUILD_META: BuildMeta = loadBuildMeta();

const isBeta = BUILD_META.channel === "beta";
const branch = isBeta ? "beta" : "main";

export const CHANNEL: ChannelConfig = {
    id: BUILD_META.channel,
    isBeta,
    appName: isBeta ? "iMBerio Beta" : "iMBerio",
    // Share the Chromium userData profile with stable so Stremio login, Trakt, Watch Together
    // friends, themes, and streaming server carry over with zero re-login; beta plugins stay isolated.
    userDataName: "stremio-enhanced",
    pluginsDirName: isBeta ? "plugins-beta" : "plugins",
    channelSuffix: isBeta ? "-beta" : "",
    branch,
    repoSlug: REPO_SLUG,
    manifestUrl: isBeta
        ? `https://github.com/${REPO_SLUG}/releases/download/beta-latest/update-manifest.json`
        : `https://github.com/${REPO_SLUG}/releases/latest/download/update-manifest.json`,
    releasesApi: isBeta
        ? `https://api.github.com/repos/${REPO_SLUG}/releases?per_page=15`
        : `https://api.github.com/repos/${REPO_SLUG}/releases/latest`,
    releasesPage: isBeta
        ? `https://github.com/${REPO_SLUG}/releases`
        : `https://github.com/${REPO_SLUG}/releases/latest`,
    versionCheck: `https://raw.githubusercontent.com/${REPO_SLUG}/${branch}/version`,
    customHubRegistry: `https://raw.githubusercontent.com/${REPO_SLUG}/${branch}/hub/registry.json`,
    customHubRepo: `https://github.com/${REPO_SLUG}/tree/${branch}/hub`,
    commitsApi: `https://api.github.com/repos/${REPO_SLUG}/commits/${branch}`,
};

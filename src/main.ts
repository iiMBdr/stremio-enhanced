import { dirname, join } from "path";
import { closeSync, copyFileSync, existsSync, mkdirSync, openSync, readdirSync, readFileSync, readSync, statSync, unlinkSync, writeFileSync } from "fs";
import { createHash } from "crypto";
import { tmpdir } from "os";
import { spawn } from "child_process";
import Updater from "./core/Updater";
import Properties from "./core/Properties";
import logger from "./utils/logger";
import { BUILD_META, CHANNEL, IPC_CHANNELS, URLS } from "./constants";

// Fix GTK 2/3 and GTK 4 conflict on Linux
import { app, session } from 'electron';
if (process.platform === 'linux') app.commandLine.appendSwitch('gtk-version', '3');

import { BrowserWindow, ipcMain, Menu, MenuItemConstructorOptions } from "electron";
import StreamingServer from "./utils/StreamingServer";
import StremioService from "./utils/StremioService";
import { WindowStateManager } from "./utils/WindowState";
import { configureWindowFullscreen, isWindowFullscreen, setWindowFullscreen } from "./utils/WindowFullscreen";
import { setupPluginSettingsAPI } from "./controllers/api/SettingsApiController";
import { setupPluginAlertAPI } from "./controllers/api/AlertApiController";
import { attachWindowControls, initWindowControlsIPC } from "./controllers/windowController";
import { setupWindowTransparency } from "./controllers/transparencyController";
import { gpuController } from "./controllers/gpuController";
import { externalPlayerController, openExternalUrlOrPlaylist } from "./controllers/externalPlayerController";
import { mpvPlayerController } from "./controllers/mpvPlayerController";
import { pipController } from "./controllers/pipController";
import { setupServiceController, isAutokillServiceEnabled, terminateStremioServiceIfEnabled } from "./controllers/serviceController";
import { downloadController } from "./controllers/downloadController";
import DownloadLibrary from "./utils/DownloadLibrary";
import { trayController, resolveAppIconPath } from "./controllers/trayController";
import { gamepadController } from "./controllers/gamepadController";
import { subtitleProxyController } from "./controllers/subtitleProxyController";

// Logs are written to stdout/stderr. When the app was started from a terminal or tool that has
// since gone away, those writes fail with EPIPE; that must not crash the app.
for (const stream of [process.stdout, process.stderr]) {
    stream?.on("error", (err: NodeJS.ErrnoException) => {
        if (err.code !== "EPIPE") throw err;
    });
}

app.setName(CHANNEL.userDataName);
const userDataPath = app.getPath('userData');

export let mainWindow: BrowserWindow | null;
const gotLock = app.requestSingleInstanceLock();
const transparencyFlagPath = join(app.getPath("userData"), "transparency");
const transparencyEnabled = existsSync(transparencyFlagPath);
let escExitFullscreenEnabled = true;

app.commandLine.appendSwitch('disable-features', 'BlockInsecurePrivateNetworkRequests,PrivateNetworkAccessSendPreflights,UseChromeOSDirectVideoDecoder');
app.commandLine.appendSwitch('ignore-connections-limit', 'localhost,127.0.0.1');
app.commandLine.appendSwitch('proxy-bypass-list', '127.0.0.1,localhost,::1');
app.commandLine.appendSwitch('disable-background-timer-throttling');
app.commandLine.appendSwitch('disable-renderer-backgrounding');
app.commandLine.appendSwitch('enable-quic');
app.commandLine.appendSwitch('enable-async-dns');

gpuController.setup(userDataPath);

if (!gotLock) {
    app.quit();
} else {
    app.on('second-instance', (_, argv) => {
        // Windows/Linux: protocol URL comes as a command line argument
        const url = argv.find(arg => arg.startsWith('stremio://'));
        if (url) handleStremioURL(url);

        if (mainWindow) {
            if (mainWindow.isMinimized()) mainWindow.restore();
            mainWindow.show();
            mainWindow.focus();
        }
    });
}

function setupMacApplicationMenu(): void {
    if (process.platform !== "darwin") return;

    const template: MenuItemConstructorOptions[] = [
        {
            label: app.name,
            submenu: [
                { role: "about" },
                { type: "separator" },
                { role: "services" },
                { type: "separator" },
                { role: "hide" },
                { role: "hideOthers" },
                { role: "unhide" },
                { type: "separator" },
                {
                    label: `Quit ${app.name}`,
                    accelerator: "Command+Q",
                    click: () => {
                        trayController.markQuitting();
                        app.quit();
                    },
                },
            ],
        },
        {
            label: "Edit",
            submenu: [
                { role: "undo" },
                { role: "redo" },
                { type: "separator" },
                { role: "cut" },
                { role: "copy" },
                { role: "paste" },
                { role: "pasteAndMatchStyle" },
                { role: "delete" },
                { role: "selectAll" },
            ],
        },
        {
            label: "View",
            submenu: [
                { role: "reload" },
                { role: "forceReload" },
                { role: "toggleDevTools" },
                { type: "separator" },
                { role: "resetZoom" },
                { role: "zoomIn" },
                { role: "zoomOut" },
                { type: "separator" },
                {
                    label: "Toggle Full Screen",
                    accelerator: "Ctrl+Command+F",
                    click: () => {
                        const target = BrowserWindow.getFocusedWindow() ?? mainWindow;
                        if (target && !target.isDestroyed()) {
                            setWindowFullscreen(target, !isWindowFullscreen(target));
                        }
                    },
                },
            ],
        },
        {
            label: "Window",
            submenu: [
                { role: "minimize" },
                { role: "zoom" },
                { type: "separator" },
                { role: "front" },
                { type: "separator" },
                { role: "close" },
            ],
        },
    ];

    Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

function applyNativeWinTitleBarColor(win: BrowserWindow, hexColor = "#19163A", textHex = "#FFFFFF"): void {
    if (process.platform !== "win32" || transparencyEnabled || win.isDestroyed()) return;
    try {
        const handleBuf = win.getNativeWindowHandle();
        if (!handleBuf || handleBuf.length < 4) return;
        const hwndStr = handleBuf.length >= 8
            ? handleBuf.readBigUInt64LE(0).toString()
            : String(handleBuf.readUInt32LE(0));
        const toColorRef = (hex: string, fallback: number): number => {
            const m = hex.trim().match(/^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i);
            if (!m) return fallback;
            return (parseInt(m[3], 16) << 16) | (parseInt(m[2], 16) << 8) | parseInt(m[1], 16);
        };
        const capRef = toColorRef(hexColor, 0x003A1619);
        const txtRef = toColorRef(textHex, 0x00FFFFFF);
        const ps = [
            'Add-Type -TypeDefinition \'using System; using System.Runtime.InteropServices; public static class Dwm { [DllImport("dwmapi.dll")] public static extern int DwmSetWindowAttribute(IntPtr hwnd, int attr, ref int val, int size); }\'',
            `$h = [IntPtr]::new([Int64]${hwndStr})`,
            `$c = ${capRef}`,
            `$t = ${txtRef}`,
            "[void][Dwm]::DwmSetWindowAttribute($h, 35, [ref]$c, 4)",
            "[void][Dwm]::DwmSetWindowAttribute($h, 36, [ref]$t, 4)",
        ].join("\n");
        const encoded = Buffer.from(ps, "utf16le").toString("base64");
        const child = spawn("powershell.exe", ["-NoProfile", "-NonInteractive", "-WindowStyle", "Hidden", "-EncodedCommand", encoded], {
            stdio: "ignore",
            windowsHide: true,
        });
        child.on("error", () => {});
    } catch {
        // Ignore on unsupported Windows versions
    }
}

async function createWindow() {
    const windowState = new WindowStateManager(() => pipController.isPipActive());
    const bounds = windowState.getBounds();
    // On macOS, native Spaces fullscreen on frameless transparent windows can crash AppKit (#145).
    // Keep native fullscreen enabled for standard opaque framed windows so the macOS green button
    // and in-app fullscreen both work (#151), and only fall back to simpleFullscreen with transparency.
    const useMacSimpleFullscreen = process.platform === "darwin" && transparencyEnabled;

    mainWindow = new BrowserWindow({
        webPreferences: {
            preload: join(__dirname, "//preload/index.js"),
            // Security Note: These settings are required for the plugin/theme system
            // to work properly. The app loads web.stremio.com and needs to:
            // 1. Make cross-origin requests to local streaming server (webSecurity: false)
            // 2. Access Node.js APIs for file operations (nodeIntegration: true)
            webSecurity: false,
            nodeIntegration: true,
            contextIsolation: true,
            // Additional security hardening/performance settings
            allowRunningInsecureContent: false,
            experimentalFeatures: false,
            spellcheck: false,
            backgroundThrottling: false
        },
        x: bounds.x,
        y: bounds.y,
        width: bounds.width || 1500,
        height: bounds.height || 850,
        resizable: true,
        maximizable: true,
        fullscreenable: !useMacSimpleFullscreen,
        simpleFullscreen: useMacSimpleFullscreen,
        useContentSize: true,
        title: CHANNEL.appName,
        icon: resolveAppIconPath(),
        frame: !transparencyEnabled,
        transparent: transparencyEnabled,
        hasShadow: !transparencyEnabled,
        accentColor: false,
        backgroundColor: transparencyEnabled ? "#00000000" : "#19163A",
    });

    applyNativeWinTitleBarColor(mainWindow, "#19163A", "#FFFFFF");
    mainWindow.on("show", () => {
        if (mainWindow && !mainWindow.isDestroyed()) {
            applyNativeWinTitleBarColor(mainWindow, "#19163A", "#FFFFFF");
        }
    });

    configureWindowFullscreen(mainWindow, { useSimpleFullscreen: useMacSimpleFullscreen });
    windowState.manage(mainWindow);
    pipController.attachWindow(mainWindow);
    mpvPlayerController.attachWindow(mainWindow);
    subtitleProxyController.installWebRequestHook(mainWindow.webContents.session);
    mainWindow.setMenu(null);
    mainWindow.setTitle(CHANNEL.appName);
    mainWindow.on('page-title-updated', (event) => {
        event.preventDefault();
        mainWindow?.setTitle(CHANNEL.appName);
    });
    mainWindow.loadURL(URLS.STREMIO_WEB);

    if (transparencyEnabled) {
        attachWindowControls(mainWindow);

        mainWindow.webContents.on('did-finish-load', () => {
            if (mainWindow && !mainWindow.isDestroyed()) {
                mainWindow.webContents.send(IPC_CHANNELS.FULLSCREEN_CHANGED, isWindowFullscreen(mainWindow));
            }
        });
    }

    // Opens links in external browser instead of opening them in the Electron app.
    mainWindow.webContents.setWindowOpenHandler((edata: any) => {
        if (typeof edata?.url === 'string' && edata.url.length > 0) {
            openExternalUrlOrPlaylist(edata.url);
        }
        return { action: "deny" };
    });

    // Devtools flag
    if (process.argv.includes("--devtools")) {
        logger.info("Developer tools flag detected. Opening DevTools in detached mode...");
        mainWindow.webContents.openDevTools({ mode: "detach" });
    }

    mainWindow.on('close', (event) => {
        if (!trayController.isAppQuitting() && trayController.isCloseToTrayEnabled()) {
            event.preventDefault();
            if (mainWindow && !mainWindow.isDestroyed()) {
                if (process.platform === 'darwin' && isWindowFullscreen(mainWindow)) {
                    const winToHide = mainWindow;
                    if (winToHide.isFullScreen()) {
                        let hidden = false;
                        const hideWindow = () => {
                            if (hidden) return;
                            hidden = true;
                            if (!winToHide.isDestroyed() && !trayController.isAppQuitting()) {
                                winToHide.hide();
                            }
                        };
                        const timer = setTimeout(hideWindow, 1000);
                        winToHide.once('leave-full-screen', () => {
                            clearTimeout(timer);
                            hideWindow();
                        });
                        setWindowFullscreen(winToHide, false);
                    } else {
                        setWindowFullscreen(winToHide, false);
                        winToHide.hide();
                    }
                } else {
                    mainWindow.hide();
                }
            }
        }
    });

    mainWindow.on('closed', () => {
        mainWindow = null;
        StreamingServer.stop();
        if (process.platform !== 'darwin') {
            terminateStremioServiceIfEnabled();
        }
    });
}

async function clearCacheIfBuildChanged(dataPath: string): Promise<void> {
    const markerPath = join(dataPath, `last-launched-build${CHANNEL.channelSuffix}.txt`);
    const currentKey = `${BUILD_META.channel}|${BUILD_META.version}|${BUILD_META.tag}|${BUILD_META.commitSha}`;
    try {
        const previousKey = existsSync(markerPath) ? readFileSync(markerPath, "utf8").trim() : "";
        if (previousKey && previousKey !== currentKey) {
            logger.info(`Build changed (${previousKey} -> ${currentKey}); clearing Chromium HTTP cache.`);
            await session.defaultSession.clearCache();
        }
        writeFileSync(markerPath, currentKey, "utf8");
    } catch (err) {
        logger.warn(`Post-update cache check skipped: ${(err as Error).message}`);
    }
}

function cleanupStaleUpdateTempFiles(): void {
    try {
        const tempRoot = tmpdir();
        const cutoff = Date.now() - 10 * 60 * 1000;
        for (const name of readdirSync(tempRoot)) {
            if (
                !name.startsWith("imberio-update-") &&
                !name.startsWith("imberio-apply-update-") &&
                !name.startsWith("imberio-launch-update-")
            ) {
                continue;
            }
            const full = join(tempRoot, name);
            try {
                const st = statSync(full);
                if (st.isFile() && st.mtimeMs < cutoff) {
                    unlinkSync(full);
                }
            } catch {
                // ignore locked temp file
            }
        }
    } catch {
        // ignore temp cleanup errors
    }
}

async function bootStreamingServerInBackground(): Promise<void> {
    if (process.argv.includes("--no-stremio-server")) {
        logger.info("Launching without Stremio streaming server.");
        return;
    }
    try {
        if (await StreamingServer.isOnline(400)) {
            logger.info("Streaming server is already online on 127.0.0.1:11470.");
            return;
        }
        if (StreamingServer.serverJsExists()) {
            const filesStatus = await StreamingServer.ensureStreamingServerFiles();
            if (filesStatus === "ready") {
                logger.info("Running embedded server.js directly (fast background boot)...");
                StreamingServer.start();
                void StreamingServer.checkServerJsUpdate({ deferIfRunning: true }).catch(() => {});
                return;
            }
        }
        if (!(await StremioService.isProcessRunning())) {
            await useServerJS();
        } else {
            logger.info("Stremio Service is already running.");
        }
    } catch (err) {
        logger.warn(`Background streaming server boot error: ${(err as Error).message}`);
    }
}

app.on("ready", async () => {
    if (!gotLock) return;
    logger.info(`${CHANNEL.appName} version: v${Updater.getCurrentVersion()} (channel: ${CHANNEL.id}, build #${BUILD_META.buildNumber})`);
    logger.info("Running on NodeJS version: " + process.version);
    logger.info("Running on Electron version: v" + process.versions.electron);
    logger.info("Running on Chromium version: v" + process.versions.chrome);

    logger.info("User data path: " + app.getPath("userData"));
    logger.info("Themes path: " + Properties.themesPath);
    logger.info("Plugins path: " + Properties.pluginsPath);

    try {
        const basePath = Properties.enhancedPath;

        if (!existsSync(basePath)) {
            mkdirSync(basePath, { recursive: true });
        }
        if (!existsSync(Properties.themesPath)) {
            mkdirSync(Properties.themesPath, { recursive: true });
        }
        if (!existsSync(Properties.pluginsPath)) {
            mkdirSync(Properties.pluginsPath, { recursive: true });
            // On first beta launch, seed plugins-beta from existing stable plugins & plugin settings
            if (CHANNEL.isBeta) {
                const stablePluginsDir = join(basePath, "plugins");
                if (existsSync(stablePluginsDir)) {
                    for (const file of readdirSync(stablePluginsDir)) {
                        if (!file.endsWith(".plugin.js") && !file.endsWith(".plugin.json")) continue;
                        const src = join(stablePluginsDir, file);
                        const dst = join(Properties.pluginsPath, file);
                        try {
                            if (statSync(src).isFile() && !existsSync(dst)) {
                                copyFileSync(src, dst);
                            }
                        } catch {
                            // ignore individual copy error
                        }
                    }
                    logger.info("Seeded beta plugins folder from existing stable plugins.");
                }
            }
        }
    } catch (err) {
        logger.error("Failed to create necessary directories: " + err);
    }

    // Run local startup tasks in parallel (zero blocking network calls before showing window)
    await Promise.all([
        subtitleProxyController.start(),
        mpvPlayerController.init(userDataPath),
        clearCacheIfBuildChanged(userDataPath),
    ]);
    mpvPlayerController.initIPC();

    setupPluginSettingsAPI();
    setupPluginAlertAPI();
    setupServiceController(userDataPath);
    trayController.setup(userDataPath, () => mainWindow, () => createWindow());
    ipcMain.on(IPC_CHANNELS.SET_ESC_EXIT_FULLSCREEN, (_, enabled: boolean) => {
        escExitFullscreenEnabled = Boolean(enabled);
    });
    setupMacApplicationMenu();
    pipController.initIPC();
    createWindow();
    if (transparencyEnabled) initWindowControlsIPC();
    setupWindowTransparency(transparencyFlagPath);
    gpuController.initIPC(userDataPath);
    externalPlayerController.initIPC();
    downloadController.initIPC();
    gamepadController.initIPC(() => mainWindow);

    // Boot embedded streaming server & prune stale updater files without delaying first paint
    void bootStreamingServerInBackground();
    setTimeout(cleanupStaleUpdateTempFiles, 5000);

    // macOS: protocol URLs are sent via 'open-url'
    app.on('open-url', (event, url) => {
        event.preventDefault();
        handleStremioURL(url);
    });

    if (!process.env.FLATPAK_ID && !app.isDefaultProtocolClient('stremio')) {
        app.setAsDefaultProtocolClient('stremio');
    }

    // Handle any URL passed on first launch (Windows/Linux)
    const launchUrl = process.argv.find(arg => arg.startsWith('stremio://'));
    if (launchUrl) handleStremioURL(launchUrl);

    app.on("activate", () => {
        if (mainWindow && !mainWindow.isDestroyed()) {
            mainWindow.show();
            mainWindow.focus();
        } else if (BrowserWindow.getAllWindows().length === 0) {
            createWindow();
        }
    });
});

// Single-app embedded streaming server: auto-downloads/updates server.js & ffmpeg silently
async function useServerJS() {
    await StreamingServer.checkServerJsUpdate();

    logger.info("Checking for embedded streaming server files...");
    const filesStatus = await StreamingServer.ensureStreamingServerFiles();

    if (filesStatus === "ready") {
        logger.info("Running embedded server.js directly (single-app mode)...");
        StreamingServer.start();
    } else {
        logger.error(`Embedded streaming server could not start (status: ${filesStatus}). Continuing without local server.`);
    }
}

let quitCleanupDone = false;
let updatingQuit = false;

interface ApplyUpdatePayload {
    mode: "asar" | "installer";
    filePath: string;
    expectedSha256?: string;
    expectedSize?: number;
    fromVersion?: string;
    toVersion?: string;
    updatedPlugins?: string[];
}

function isDirWritable(dirPath: string): boolean {
    if (!dirPath || !existsSync(dirPath)) return false;
    const probe = join(dirPath, `.imberio-write-test-${process.pid}-${Date.now()}`);
    try {
        writeFileSync(probe, "ok", "utf8");
        unlinkSync(probe);
        return true;
    } catch {
        return false;
    }
}

function verifyAsarMagicHeader(filePath: string): boolean {
    const fd = openSync(filePath, "r");
    try {
        const header = Buffer.alloc(4);
        const bytesRead = readSync(fd, header, 0, 4, 0);
        return bytesRead === 4 && header[0] === 0x04 && header[1] === 0x00 && header[2] === 0x00 && header[3] === 0x00;
    } finally {
        closeSync(fd);
    }
}

function computeFileSha256(filePath: string): string {
    const hash = createHash("sha256");
    const fd = openSync(filePath, "r");
    const buf = Buffer.allocUnsafe(1024 * 1024);
    try {
        let bytesRead: number;
        while ((bytesRead = readSync(fd, buf, 0, buf.length, null)) > 0) {
            hash.update(bytesRead === buf.length ? buf : buf.subarray(0, bytesRead));
        }
    } finally {
        closeSync(fd);
    }
    return hash.digest("hex");
}

function buildWindowsUpdaterPs1(): string {
    return [
        'param([Parameter(Mandatory=$true)][string]$JobPath)',
        '$ErrorActionPreference = "Stop"',
        '$sw = [System.Diagnostics.Stopwatch]::StartNew()',
        '$job = Get-Content -LiteralPath $JobPath -Raw -Encoding UTF8 | ConvertFrom-Json',
        '$logPath = $job.logPath',
        'function Write-Log([string]$msg) {',
        '    $ts = Get-Date -Format "yyyy-MM-dd HH:mm:ss.fff"',
        '    try { Add-Content -LiteralPath $logPath -Value "[$ts] $msg" -Encoding UTF8 } catch {}',
        '}',
        'function Save-Result([string]$status, [string]$errMsg) {',
        '    try {',
        '        $payload = [ordered]@{',
        '            status = $status',
        '            mode = $job.mode',
        '            fromVersion = $job.fromVersion',
        '            toVersion = $job.toVersion',
        '            updatedPlugins = @($job.updatedPlugins)',
        '            durationMs = [int]$sw.ElapsedMilliseconds',
        '            error = $errMsg',
        '            finishedAt = (Get-Date).ToString("o")',
        '        }',
        '        $dir = Split-Path -Parent $job.resultPath',
        '        if ($dir -and -not (Test-Path -LiteralPath $dir)) { New-Item -ItemType Directory -Path $dir -Force | Out-Null }',
        '        $payload | ConvertTo-Json -Depth 5 | Set-Content -LiteralPath $job.resultPath -Encoding UTF8',
        '    } catch {}',
        '}',
        'function Wait-PidExit([int]$targetPid, [int]$maxMs) {',
        '    if ($targetPid -le 0) { return }',
        '    $deadline = $sw.ElapsedMilliseconds + $maxMs',
        '    while ($sw.ElapsedMilliseconds -lt $deadline) {',
        '        $p = Get-Process -Id $targetPid -ErrorAction SilentlyContinue',
        '        if (-not $p) { return }',
        '        Start-Sleep -Milliseconds 50',
        '    }',
        '    Write-Log "PID $targetPid still alive after ${maxMs}ms; force-terminating tree"',
        '    & taskkill.exe /F /T /PID $targetPid 2>$null | Out-Null',
        '    Start-Sleep -Milliseconds 150',
        '}',
        'function Stop-InstallDirProcesses([string]$installDir) {',
        '    if (-not $installDir) { return }',
        '    $prefix = $installDir.TrimEnd("\\") + "\\"',
        '    try {',
        '        $procs = Get-CimInstance Win32_Process -ErrorAction SilentlyContinue | Where-Object {',
        '            $_.ExecutablePath -and $_.ExecutablePath.StartsWith($prefix, [System.StringComparison]::OrdinalIgnoreCase) -and $_.ProcessId -ne $PID',
        '        }',
        '        foreach ($p in $procs) {',
        '            Write-Log "Stopping lingering sibling process PID=$($p.ProcessId) ($($p.Name))"',
        '            & taskkill.exe /F /T /PID $p.ProcessId 2>$null | Out-Null',
        '        }',
        '    } catch {}',
        '}',
        'try {',
        '    Set-Content -LiteralPath $logPath -Value "" -Encoding UTF8 -ErrorAction SilentlyContinue',
        '    Write-Log "Updater started (mode=$($job.mode), $($job.fromVersion) -> $($job.toVersion), parentPid=$($job.parentPid))"',
        '    Wait-PidExit ([int]$job.parentPid) 6000',
        '    if ($job.serverPid) { Wait-PidExit ([int]$job.serverPid) 2000 }',
        '    Stop-InstallDirProcesses $job.installDir',
        '    $status = "success"',
        '    $errMsg = ""',
        '    if ($job.mode -eq "asar") {',
        '        $target = [string]$job.targetAsarPath',
        '        $staged = [string]$job.stagedFilePath',
        '        $backup = "$target.bak"',
        '        $swapped = $false',
        '        $lastErr = ""',
        '        if (-not (Test-Path -LiteralPath $staged)) {',
        '            $lastErr = "Staged app.asar file missing"',
        '        } elseif ($job.expectedSize -gt 0 -and (Get-Item -LiteralPath $staged).Length -ne [long]$job.expectedSize) {',
        '            $actualStagedLen = (Get-Item -LiteralPath $staged).Length',
        '            $lastErr = "Size mismatch before swap ($actualStagedLen != $($job.expectedSize))"',
        '        } else {',
        '            for ($attempt = 1; $attempt -le 30; $attempt++) {',
        '                try {',
        '                    if (Test-Path -LiteralPath $backup) { Remove-Item -LiteralPath $backup -Force -ErrorAction SilentlyContinue }',
        '                    if (Test-Path -LiteralPath $target) { Move-Item -LiteralPath $target -Destination $backup -Force }',
        '                    Move-Item -LiteralPath $staged -Destination $target -Force',
        '                    $newLen = (Get-Item -LiteralPath $target).Length',
        '                    if ($job.expectedSize -gt 0 -and $newLen -ne [long]$job.expectedSize) {',
        '                        Remove-Item -LiteralPath $target -Force -ErrorAction SilentlyContinue',
        '                        if (Test-Path -LiteralPath $backup) { Move-Item -LiteralPath $backup -Destination $target -Force }',
        '                        $lastErr = "Size mismatch after swap ($newLen != $($job.expectedSize))"',
        '                        break',
        '                    }',
        '                    $swapped = $true',
        '                    break',
        '                } catch {',
        '                    $lastErr = $_.Exception.Message',
        '                    if (Test-Path -LiteralPath $backup) {',
        '                        try {',
        '                            if (Test-Path -LiteralPath $target) { Remove-Item -LiteralPath $target -Force -ErrorAction SilentlyContinue }',
        '                            Move-Item -LiteralPath $backup -Destination $target -Force',
        '                        } catch {}',
        '                    }',
        '                    if ($attempt -eq 5 -or $attempt -eq 15) { Stop-InstallDirProcesses $job.installDir }',
        '                    Start-Sleep -Milliseconds 100',
        '                }',
        '            }',
        '        }',
        '        if ($swapped) {',
        '            if (Test-Path -LiteralPath $backup) { Remove-Item -LiteralPath $backup -Force -ErrorAction SilentlyContinue }',
        '            try {',
        '                $uninstKeys = Get-ChildItem "HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall" -ErrorAction SilentlyContinue',
        '                foreach ($k in $uninstKeys) {',
        '                    $props = Get-ItemProperty -LiteralPath $k.PSPath -ErrorAction SilentlyContinue',
        '                    if ($props.InstallLocation -and $props.InstallLocation.TrimEnd("\\").Equals($job.installDir.TrimEnd("\\"), [System.StringComparison]::OrdinalIgnoreCase)) {',
        '                        Set-ItemProperty -LiteralPath $k.PSPath -Name "DisplayVersion" -Value $job.toVersion -ErrorAction SilentlyContinue',
        '                    }',
        '                }',
        '            } catch {}',
        '            Write-Log "Atomic app.asar swap succeeded in $($sw.ElapsedMilliseconds)ms"',
        '        } else {',
        '            if (Test-Path -LiteralPath $staged) { Remove-Item -LiteralPath $staged -Force -ErrorAction SilentlyContinue }',
        '            $status = "failed"',
        '            $errMsg = "Could not replace app.asar: $lastErr"',
        '            Write-Log $errMsg',
        '        }',
        '    } else {',
        '        Write-Log "Running silent installer: $($job.stagedFilePath)"',
        '        $proc = Start-Process -FilePath $job.stagedFilePath -ArgumentList "/S" -PassThru -Wait',
        '        Write-Log "Installer finished with exit=$($proc.ExitCode) in $($sw.ElapsedMilliseconds)ms"',
        '        if ($proc.ExitCode -ne 0) {',
        '            $status = "failed"',
        '            $errMsg = "Installer exited with code $($proc.ExitCode)"',
        '        }',
        '        Remove-Item -LiteralPath $job.stagedFilePath -Force -ErrorAction SilentlyContinue',
        '    }',
        '    Save-Result $status $errMsg',
        '    if (Test-Path -LiteralPath $job.execPath) {',
        '        Write-Log "Relaunching $($job.execPath)"',
        '        Start-Process -FilePath $job.execPath -WorkingDirectory $job.installDir',
        '    }',
        '} catch {',
        '    $msg = $_.Exception.Message',
        '    Write-Log "Updater fatal error: $msg"',
        '    Save-Result "failed" $msg',
        '    if ($job -and $job.execPath -and (Test-Path -LiteralPath $job.execPath)) {',
        '        try { Start-Process -FilePath $job.execPath -WorkingDirectory $job.installDir } catch {}',
        '    }',
        '} finally {',
        '    if ($job -and $job.vbsPath) { Remove-Item -LiteralPath $job.vbsPath -Force -ErrorAction SilentlyContinue }',
        '    Remove-Item -LiteralPath $JobPath -Force -ErrorAction SilentlyContinue',
        '    Remove-Item -LiteralPath $PSCommandPath -Force -ErrorAction SilentlyContinue',
        '}',
    ].join("\r\n");
}

function launchWindowsUpdateJob(payload: ApplyUpdatePayload): { started: boolean } {
    const filePath = payload.filePath;
    if (typeof filePath !== "string" || !filePath || !existsSync(filePath)) {
        throw new Error("Update file not found");
    }
    const stat = statSync(filePath);
    if (stat.size < 100_000) {
        throw new Error("Update file is incomplete");
    }
    if (payload.mode === "asar") {
        if (!app.isPackaged || Boolean(process.env.PORTABLE_EXECUTABLE_FILE)) {
            throw new Error("Fast app.asar swap is only supported on installed builds");
        }
        if (!verifyAsarMagicHeader(filePath)) {
            throw new Error("Staged app.asar failed header integrity check");
        }
    }
    if (payload.expectedSha256) {
        const actualSha = computeFileSha256(filePath);
        if (actualSha.toLowerCase() !== payload.expectedSha256.toLowerCase()) {
            throw new Error(`Checksum mismatch (${actualSha.slice(0, 12)} != ${payload.expectedSha256.slice(0, 12)})`);
        }
    }

    const stamp = Date.now();
    const ps1Path = join(tmpdir(), `imberio-apply-update-${stamp}.ps1`);
    const jobPath = join(tmpdir(), `imberio-update-job-${stamp}.json`);
    const vbsPath = join(tmpdir(), `imberio-launch-update-${stamp}.vbs`);
    const installDir = dirname(process.execPath);
    const targetAsarPath = join(process.resourcesPath, "app.asar");
    const serverPid = StreamingServer.getManagedPid();

    const jobData = {
        mode: payload.mode,
        parentPid: process.pid,
        serverPid: serverPid || 0,
        execPath: process.execPath,
        installDir,
        targetAsarPath,
        stagedFilePath: filePath,
        expectedSize: payload.expectedSize || stat.size,
        resultPath: join(userDataPath, `update-result${CHANNEL.channelSuffix}.json`),
        logPath: join(tmpdir(), "imberio-updater.log"),
        vbsPath,
        fromVersion: payload.fromVersion || BUILD_META.version,
        toVersion: payload.toVersion || "",
        updatedPlugins: Array.isArray(payload.updatedPlugins) ? payload.updatedPlugins : [],
        startedAt: stamp,
    };

    writeFileSync(ps1Path, buildWindowsUpdaterPs1(), "utf8");
    writeFileSync(jobPath, JSON.stringify(jobData, null, 2), "utf8");
    const vbsScript = [
        'Dim sh',
        'Set sh = CreateObject("WScript.Shell")',
        'sh.Run "powershell.exe -NoProfile -NonInteractive -ExecutionPolicy Bypass -WindowStyle Hidden -File """ & WScript.Arguments(0) & """ """ & WScript.Arguments(1) & """", 0, False',
    ].join("\r\n") + "\r\n";
    writeFileSync(vbsPath, vbsScript, "utf8");

    const wscriptExe = join(process.env.SystemRoot || "C:\\Windows", "System32", "wscript.exe");
    const child = spawn(wscriptExe, ["//B", "//Nologo", vbsPath, ps1Path, jobPath], {
        detached: true,
        stdio: "ignore",
        windowsHide: true,
    });
    child.unref();

    logger.info(`Launched fast detached updater (${payload.mode}, ${jobPath}); exiting immediately.`);
    updatingQuit = true;
    trayController.markQuitting();
    StreamingServer.stop();
    app.releaseSingleInstanceLock();
    setImmediate(() => {
        app.quit();
    });
    setTimeout(() => {
        app.exit(0);
    }, 1500).unref();
    return { started: true };
}

ipcMain.handle(IPC_CHANNELS.UPDATE_GET_RUNTIME_INFO, () => {
    const isPortable = Boolean(process.env.PORTABLE_EXECUTABLE_FILE);
    const resourcesWritable = app.isPackaged && !isPortable && isDirWritable(process.resourcesPath);
    return {
        isPackaged: app.isPackaged,
        isPortable,
        platform: process.platform,
        arch: process.arch,
        execPath: process.execPath,
        appAsarPath: app.isPackaged ? join(process.resourcesPath, "app.asar") : "",
        resourcesWritable,
        buildMeta: BUILD_META,
    };
});

ipcMain.handle(IPC_CHANNELS.UPDATE_GET_LAST_RESULT, () => {
    const resultPath = join(userDataPath, `update-result${CHANNEL.channelSuffix}.json`);
    if (!existsSync(resultPath)) return null;
    try {
        const raw = readFileSync(resultPath, "utf8").replace(/^\uFEFF/, "");
        unlinkSync(resultPath);
        return JSON.parse(raw);
    } catch {
        try { unlinkSync(resultPath); } catch { /* ignore */ }
        return null;
    }
});

ipcMain.handle(IPC_CHANNELS.RELOAD_APP_CLEAN, async () => {
    if (!mainWindow || mainWindow.isDestroyed()) return false;
    try {
        await mainWindow.webContents.session.clearCache();
    } catch {
        // ignore cache clear error
    }
    mainWindow.webContents.reloadIgnoringCache();
    return true;
});

const ALLOWED_OAUTH_HOSTS = new Set(["auth.trakt.tv", "trakt.tv"]);

ipcMain.handle(
    IPC_CHANNELS.OAUTH_AUTHORIZE,
    async (_event, payload: { authorizeUrl?: string; redirectUri?: string; title?: string }) => {
        const authorizeUrl = String(payload?.authorizeUrl || "").trim();
        const redirectUri = String(payload?.redirectUri || "").trim();
        let parsedAuth: URL;
        let parsedRedirect: URL;
        try {
            parsedAuth = new URL(authorizeUrl);
            parsedRedirect = new URL(redirectUri);
        } catch {
            return { ok: false, error: "Invalid OAuth URL" };
        }
        if (parsedAuth.protocol !== "https:" || !ALLOWED_OAUTH_HOSTS.has(parsedAuth.hostname.toLowerCase())) {
            return { ok: false, error: "Disallowed OAuth provider host" };
        }
        if (parsedRedirect.protocol !== "https:" && parsedRedirect.hostname !== "localhost" && parsedRedirect.hostname !== "127.0.0.1") {
            return { ok: false, error: "Invalid OAuth redirect URI" };
        }

        const expectedOrigin = parsedRedirect.origin.toLowerCase();
        const expectedPath = parsedRedirect.pathname.replace(/\/+$/, "");

        return new Promise<{ ok: boolean; code?: string; callbackUrl?: string; error?: string; cancelled?: boolean }>((resolve) => {
            let settled = false;
            const authWin = new BrowserWindow({
                parent: mainWindow && !mainWindow.isDestroyed() ? mainWindow : undefined,
                width: 500,
                height: 680,
                center: true,
                show: false,
                resizable: true,
                minimizable: false,
                maximizable: false,
                autoHideMenuBar: true,
                title: payload?.title || "Sign in with Trakt",
                icon: resolveAppIconPath(),
                backgroundColor: "#0c0b11",
                webPreferences: {
                    nodeIntegration: false,
                    contextIsolation: true,
                    sandbox: true,
                    partition: "persist:imberio-oauth",
                },
            });
            authWin.setMenu(null);

            // Strip Electron/app tokens from User-Agent so Google/Apple/GitHub SSO inside Trakt works cleanly.
            const cleanChromeUa = authWin.webContents.userAgent
                .replace(/\s+Electron\/[^\s]+/gi, "")
                .replace(/\s+stremio-enhanced[^\s]*/gi, "")
                .replace(/\s+iMBerio[^\s]*/gi, "");
            authWin.webContents.setUserAgent(cleanChromeUa);
            authWin.webContents.session.setUserAgent(cleanChromeUa);

            authWin.once("ready-to-show", () => {
                if (!settled && !authWin.isDestroyed()) {
                    authWin.show();
                    authWin.focus();
                }
            });

            // Allow OAuth SSO sub-popups (e.g., Sign in with Google/Apple/GitHub) cleanly.
            authWin.webContents.setWindowOpenHandler(() => ({
                action: "allow",
                overrideBrowserWindowOptions: {
                    parent: authWin,
                    width: 480,
                    height: 640,
                    center: true,
                    autoHideMenuBar: true,
                    backgroundColor: "#0c0b11",
                    webPreferences: {
                        nodeIntegration: false,
                        contextIsolation: true,
                        sandbox: true,
                        partition: "persist:imberio-oauth",
                    },
                },
            }));

            const webReq = authWin.webContents.session.webRequest;
            const finish = (res: { ok: boolean; code?: string; callbackUrl?: string; error?: string; cancelled?: boolean }) => {
                if (settled) return;
                settled = true;
                clearTimeout(timeoutId);
                try {
                    webReq.onBeforeRequest(null);
                } catch {
                    // ignore cleanup error
                }
                if (!authWin.isDestroyed()) {
                    authWin.close();
                }
                resolve(res);
            };

            const timeoutId = setTimeout(() => {
                finish({ ok: false, error: "Sign-in timed out", cancelled: true });
            }, 5 * 60 * 1000);

            const checkCallbackUrl = (rawUrl: string, ev?: { preventDefault: () => void }): boolean => {
                try {
                    const u = new URL(rawUrl);
                    const sameOrigin = u.origin.toLowerCase() === expectedOrigin;
                    const normPath = u.pathname.replace(/\/+$/, "");
                    const pathMatches = !expectedPath || normPath === expectedPath || normPath.startsWith(`${expectedPath}/`);
                    if (!sameOrigin || !pathMatches) return false;

                    const code = u.searchParams.get("code");
                    const err = u.searchParams.get("error");
                    if (code) {
                        ev?.preventDefault();
                        finish({ ok: true, code: code.trim(), callbackUrl: rawUrl });
                        return true;
                    }
                    if (err) {
                        ev?.preventDefault();
                        const desc = u.searchParams.get("error_description") || err;
                        finish({ ok: false, error: desc, cancelled: err === "access_denied" });
                        return true;
                    }
                } catch {
                    // ignore malformed URLs
                }
                return false;
            };

            // Intercept callback BEFORE Stremio Web loads so popup closes instantly with zero flash.
            webReq.onBeforeRequest({ urls: [`${expectedOrigin}/*`] }, (details, callback) => {
                if (details.resourceType === "mainFrame" && checkCallbackUrl(details.url)) {
                    callback({ cancel: true });
                    return;
                }
                callback({});
            });

            authWin.webContents.on("will-redirect", (ev, url) => {
                checkCallbackUrl(url, ev);
            });
            authWin.webContents.on("will-navigate", (ev, url) => {
                checkCallbackUrl(url, ev);
            });
            authWin.webContents.on("did-navigate", (_ev, url) => {
                checkCallbackUrl(url);
            });
            authWin.webContents.on("did-navigate-in-page", (_ev, url) => {
                checkCallbackUrl(url);
            });
            authWin.on("closed", () => {
                finish({ ok: false, cancelled: true });
            });

            authWin.loadURL(authorizeUrl).catch((err: Error) => {
                if (!settled) {
                    finish({ ok: false, error: err?.message || "Failed to load Trakt sign-in page" });
                }
            });
        });
    }
);

ipcMain.handle(IPC_CHANNELS.UPDATE_APPLY, async (_event, payload: ApplyUpdatePayload) => {
    if (process.platform === "win32") {
        return launchWindowsUpdateJob(payload);
    }
    return { started: false };
});

ipcMain.handle("install-client-update", async (_event, installerPath: string) => {
    if (process.platform === "win32" && typeof installerPath === "string" && installerPath.toLowerCase().endsWith(".exe")) {
        return launchWindowsUpdateJob({
            mode: "installer",
            filePath: installerPath,
            fromVersion: BUILD_META.version,
        });
    }
    return { started: false };
});

app.on("before-quit", (event) => {
    if (process.platform !== "darwin" && !trayController.isAppQuitting() && trayController.isCloseToTrayEnabled() && mainWindow && !mainWindow.isDestroyed()) {
        event.preventDefault();
        mainWindow.hide();
        return;
    }
    trayController.markQuitting();
    trayController.destroy();
    mpvPlayerController.destroy();
    gamepadController.destroy();
    subtitleProxyController.stop();
    StreamingServer.stop();
    DownloadLibrary.stop();

    if (!updatingQuit && !quitCleanupDone && isAutokillServiceEnabled()) {
        event.preventDefault();
        quitCleanupDone = true;
        Promise.resolve(terminateStremioServiceIfEnabled()).finally(() => {
            app.exit(0);
        });
    }
});

app.on("window-all-closed", () => {
    logger.info("Closing app...");

    if (process.platform !== "darwin") {
        app.quit();
    }
});

app.on('browser-window-created', (_, window) => {
    window.webContents.on('before-input-event', (event: any, input: any) => {
        switch (true) {
            // Opens Devtools on Ctrl + Shift + I or F12
            case (input.control && input.shift && input.key.toLowerCase() === 'i' && input.type === 'keyDown') ||
                (input.key === 'F12' && !input.control && !input.shift && !input.alt && input.type === 'keyDown'):
                window.webContents.toggleDevTools();
                event.preventDefault();
                break;

            // Toggles fullscreen on F11
            case input.key === 'F11' && input.type === 'keyDown':
                setWindowFullscreen(window, !isWindowFullscreen(window));
                event.preventDefault();
                break;

            // macOS Cmd + Shift + F fullscreen toggle shortcut (Ctrl + Cmd + F is handled by the View menu item)
            case process.platform === 'darwin' && input.meta && input.shift && !input.control && !input.alt &&
                input.type === 'keyDown' && input.key.toLowerCase() === 'f':
                setWindowFullscreen(window, !isWindowFullscreen(window));
                event.preventDefault();
                break;

            case input.key === "Escape" && input.type === 'keyDown':
                if (isWindowFullscreen(window) && escExitFullscreenEnabled) {
                    setWindowFullscreen(window, false);
                    event.preventDefault();
                }
                break;

            // macOS Cmd + Q quits the app cleanly even from fullscreen
            case process.platform === 'darwin' && input.meta && !input.control && !input.alt && !input.shift &&
                input.key.toLowerCase() === 'q' && input.type === 'keyDown':
                trayController.markQuitting();
                app.quit();
                event.preventDefault();
                break;

            // Implements zooming in/out using shortcuts (Ctrl + =, Ctrl + -)
            case input.control && input.key === '=' && input.type === 'keyDown':
                if (mainWindow) mainWindow.webContents.zoomFactor += 0.1;
                event.preventDefault();
                break;
            case input.control && input.key === '-' && input.type === 'keyDown':
                if (mainWindow) mainWindow.webContents.zoomFactor -= 0.1;
                event.preventDefault();
                break;

            // Implements reload on Ctrl + R and cache-bypass reload on Ctrl + Shift + R
            case input.control && input.shift && input.key.toLowerCase() === 'r' && input.type === 'keyDown':
                mainWindow?.webContents.reloadIgnoringCache();
                event.preventDefault();
                break;
            case input.control && !input.shift && input.key.toLowerCase() === 'r' && input.type === 'keyDown':
                mainWindow?.reload();
                event.preventDefault();
                break;
        }
    });
});

ipcMain.handle("imberio-capture-backdrop", async () => {
    try {
        if (!mainWindow || mainWindow.isDestroyed()) return "";
        const img = await mainWindow.webContents.capturePage();
        const resized = img.resize({ width: 480, quality: "good" });
        return `data:image/jpeg;base64,${resized.toJPEG(68).toString("base64")}`;
    } catch {
        return "";
    }
});

function handleStremioURL(url: string) {
    try {
        console.log('Received stremio:// URL:', url);

        if (mainWindow && url.endsWith("/manifest.json")) {
            mainWindow.loadURL(URLS.STREMIO_WEB_ADD_ADDON + encodeURIComponent(url));
        } else if (mpvPlayerController.isAvailable()) {
            mpvPlayerController.setPendingDeeplink(url);
        }
    } catch (err) {
        console.error('Invalid stremio:// URL', err);
    }
}

import { join } from "path";
import { mkdirSync, existsSync, writeFileSync } from "fs";
import { tmpdir } from "os";
import { spawn } from "child_process";
import Updater from "./core/Updater";
import Properties from "./core/Properties";
import logger from "./utils/logger";
import { IPC_CHANNELS, URLS } from "./constants";

// Fix GTK 2/3 and GTK 4 conflict on Linux
import { app } from 'electron';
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

app.setName("stremio-enhanced");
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
        title: "iMBerio",
        icon: resolveAppIconPath(),
        frame: !transparencyEnabled,
        transparent: transparencyEnabled,
        hasShadow: !transparencyEnabled,
        accentColor: false,
        backgroundColor: transparencyEnabled ? "#00000000" : "#0c0b11",
    });

    configureWindowFullscreen(mainWindow, { useSimpleFullscreen: useMacSimpleFullscreen });
    windowState.manage(mainWindow);
    pipController.attachWindow(mainWindow);
    mpvPlayerController.attachWindow(mainWindow);
    subtitleProxyController.installWebRequestHook(mainWindow.webContents.session);
    mainWindow.setMenu(null);
    mainWindow.setTitle("iMBerio");
    mainWindow.on('page-title-updated', (event) => {
        event.preventDefault();
        mainWindow?.setTitle("iMBerio");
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

app.on("ready", async () => {
    if (!gotLock) return;
    logger.info("Enhanced version: v" + Updater.getCurrentVersion());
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
        }
    } catch (err) {
        logger.error("Failed to create necessary directories: " + err);
    }

    if (!process.argv.includes("--no-stremio-server")) {
        if (!await StremioService.isProcessRunning()) {
            // Single-app embedded mode: always run server.js directly inside iMBerio
            // (never launches a separate StremioService app or second tray icon!)
            await useServerJS();
        } else {
            logger.info("Stremio Service is already running.");
        }
    } else logger.info("Launching without Stremio streaming server.");

    // Start local subtitle encoding proxy before creating the window or mpv commands.
    await subtitleProxyController.start();

    // Initialize embedded libmpv & IPC BEFORE creating the BrowserWindow so preload detects ShellVideo immediately.
    await mpvPlayerController.init(userDataPath);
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

ipcMain.handle("install-client-update", async (_event, installerPath: string) => {
    if (typeof installerPath !== "string" || !installerPath || !existsSync(installerPath)) {
        throw new Error("Installer file not found");
    }
    if (process.platform === "win32" && installerPath.toLowerCase().endsWith(".exe")) {
        const stamp = Date.now();
        const cmdPath = join(tmpdir(), `imberio-apply-update-${stamp}.cmd`);
        const vbsPath = join(tmpdir(), `imberio-launch-update-${stamp}.vbs`);
        const cmdScript = [
            "@echo off",
            "setlocal",
            'set "LOG=%TEMP%\\imberio-updater.log"',
            'echo [%DATE% %TIME%] Updater started > "%LOG%"',
            "timeout /t 2 /nobreak >nul",
            'taskkill /F /IM "iMBerio.exe" >nul 2>&1',
            "timeout /t 1 /nobreak >nul",
            'echo [%DATE% %TIME%] Running silent installer: "%~1" >> "%LOG%"',
            '"%~1" /S',
            'echo [%DATE% %TIME%] Installer finished with exit=%ERRORLEVEL% >> "%LOG%"',
            "timeout /t 1 /nobreak >nul",
            'if exist "%~2" (',
            '    echo [%DATE% %TIME%] Relaunching "%~2" >> "%LOG%"',
            '    start "" "%~2"',
            ")",
            'del /f /q "%~1" >nul 2>&1',
            'del /f /q "%~3" >nul 2>&1',
            '(goto) 2>nul & del /f /q "%~f0"',
        ].join("\r\n");
        writeFileSync(cmdPath, cmdScript, "utf-8");

        const escVbs = (s: string) => s.replace(/"/g, '""');
        const cmdLine = `"${escVbs(cmdPath)}" "${escVbs(installerPath)}" "${escVbs(process.execPath)}" "${escVbs(vbsPath)}"`;
        const vbsScript = `CreateObject("WScript.Shell").Run "${cmdLine.replace(/"/g, '""')}", 0, False\r\n`;
        writeFileSync(vbsPath, vbsScript, "utf-8");

        const wscriptExe = join(process.env.SystemRoot || "C:\\Windows", "System32", "wscript.exe");
        const child = spawn(wscriptExe, ["//B", "//Nologo", vbsPath], {
            detached: true,
            stdio: "ignore",
            windowsHide: true,
        });
        child.unref();
        logger.info(`Launched detached silent updater (${cmdPath}); quitting iMBerio in 500ms.`);
        trayController.markQuitting();
        setTimeout(() => {
            app.quit();
        }, 500);
        return { started: true };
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

    if (!quitCleanupDone && isAutokillServiceEnabled()) {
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

'use strict';

const { app, BrowserWindow, ipcMain, dialog, Tray, Menu, nativeImage } = require('electron');
const path = require('path');
const fs = require('fs');
const { execFile } = require('child_process');
const store = require('./lib/store');
const clash = require('./lib/clash');
const scanner = require('./lib/scanner');
const { createEngine } = require('./lib/engine');

const captureDir = process.env.PROXYSWITCH_CAPTURE || '';
const isCapture = !!captureDir;
const e2eDir = process.env.PROXYSWITCH_E2E || '';
const isE2E = !!e2eDir;
const demoStatus = process.env.PROXYSWITCH_DEMO_STATUS === '1' || process.env.PROXYSWITCH_DEMO_STATUS === 'guard';

function demoStatusObj() {
  const s = store.get();
  const guard = process.env.PROXYSWITCH_DEMO_STATUS === 'guard';
  return {
    running: !guard,
    mode: guard ? 'unknown' : 'rule',
    tun: !guard,
    routingMode: clash.routingModeOf(s),
    hasExemptions: true,
    rulesOk: !guard,
    applied: !guard,
    autoDisabledProxy: guard,
    clashDir: true,
    lastApplied: Date.now(),
    exemptCount: (s.exemptApps || []).length,
    domainCount: (s.domains || []).filter((d) => d && d.enabled).length,
  };
}

app.setPath('userData', path.join(store.APP_DIR, 'electron'));

let win = null;
let tray = null;
let watcherTimer = null;
let clashWatcher = null;
let clashWatchTimer = null;
let isQuitting = false;
let balloonShown = false;
const iconCache = new Map();

const TRAY_TEXT = {
  'zh-CN': {
    show: '显示主窗口',
    reapply: '重新应用规则',
    quit: '退出',
    tooltip: 'ProxySwitch · 代理开关',
    balloonTitle: 'ProxySwitch 仍在后台运行',
    balloon: '窗口已最小化到托盘，豁免规则继续生效。右键托盘图标可退出。',
  },
  en: {
    show: 'Show window',
    reapply: 'Reapply rules',
    quit: 'Quit',
    tooltip: 'ProxySwitch',
    balloonTitle: 'ProxySwitch is still running',
    balloon: 'Minimized to tray — bypass rules stay active. Right-click the tray icon to quit.',
  },
};

function trayText() {
  const lang = (store.get().settings && store.get().settings.lang) === 'en' ? 'en' : 'zh-CN';
  return TRAY_TEXT[lang];
}

function showWindow() {
  if (!win || win.isDestroyed()) return;
  if (win.isMinimized()) win.restore();
  win.show();
  win.focus();
}

function updateTrayMenu() {
  if (!tray) return;
  const txt = trayText();
  tray.setToolTip(txt.tooltip);
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: txt.show, click: () => showWindow() },
    { label: txt.reapply, click: () => { engine.applyNow().catch(() => {}); } },
    { type: 'separator' },
    { label: txt.quit, click: () => { isQuitting = true; app.quit(); } },
  ]));
}

function createTray() {
  try {
    const iconPath = path.join(__dirname, '..', 'assets', 'icon.ico');
    const img = nativeImage.createFromPath(iconPath);
    tray = new Tray(img.isEmpty() ? iconPath : img);
    tray.on('click', () => showWindow());
    tray.on('double-click', () => showWindow());
    updateTrayMenu();
  } catch (e) {
    tray = null;
  }
}

function syncTray() {
  const enabled = store.get().settings.closeToTray !== false;
  if (enabled) {
    if (!tray) createTray();
  } else if (tray) {
    try { tray.destroy(); } catch (_) {}
    tray = null;
  }
}

function applyAutoLaunch(enabled) {
  if (!app.isPackaged) return;
  try {
    app.setLoginItemSettings({
      openAtLogin: !!enabled,
      path: process.execPath,
      args: ['--hidden'],
    });
  } catch (e) {}
}

function startClashWatch() {
  if (clashWatcher) return;
  try {
    clashWatcher = fs.watch(clash.CLASH_DIR, (_event, filename) => {
      const f = String(filename || '').toLowerCase();
      if (f !== 'clash-verge.yaml' && f !== 'config.yaml') return;
      if (clashWatchTimer) clearTimeout(clashWatchTimer);
      clashWatchTimer = setTimeout(() => {
        clashWatchTimer = null;
        engine.tick().catch(() => {});
      }, 250);
    });
    clashWatcher.on('error', () => {});
  } catch (e) {
    clashWatcher = null;
  }
}

function listRunningProcessPaths() {
  return new Promise((resolve) => {
    execFile(
      'powershell.exe',
      ['-NoProfile', '-Command', "Get-Process -ErrorAction SilentlyContinue | Where-Object { $_.Path } | ForEach-Object { $_.Path }"],
      { windowsHide: true, timeout: 8000 },
      (err, stdout) => {
        if (err) return resolve([]);
        resolve(String(stdout || '').split(/\r?\n/).map((s) => s.trim()).filter(Boolean));
      }
    );
  });
}

async function findRelatedProcesses(exePath) {
  try {
    if (!exePath) return [];
    const dir = path.dirname(exePath);
    const base = path.basename(exePath).replace(/\.exe$/i, '').toLowerCase();
    if (!dir || !base) return [];
    const dirLower = (dir.endsWith('\\') ? dir : dir + '\\').toLowerCase();
    const selfExe = path.basename(exePath).toLowerCase();
    const paths = await listRunningProcessPaths();
    const seen = new Set();
    const out = [];
    for (const p of paths) {
      const pl = p.toLowerCase();
      if (!pl.startsWith(dirLower)) continue;
      const exe = path.basename(p);
      const exeLower = exe.toLowerCase();
      if (exeLower === selfExe) continue;
      if (!exeLower.startsWith(base)) continue;
      if (scanner.isExcludedExe(exe)) continue;
      if (seen.has(exeLower)) continue;
      seen.add(exeLower);
      out.push({ exe, path: p });
    }
    return out;
  } catch (e) {
    return [];
  }
}

async function addRelatedProcesses(state, parentExe, exePath) {
  const related = [];
  if (!exePath) return related;
  const found = await findRelatedProcesses(exePath);
  for (const r of found) {
    const key = r.exe.toLowerCase();
    const existing = (state.exemptApps || []).find((a) => String(a.exe || '').toLowerCase() === key);
    if (existing) continue;
    const name = (await getExeName(r.path)) || r.exe.replace(/\.exe$/i, '');
    state.exemptApps.push({ exe: r.exe, name, path: r.path, autoFor: parentExe.toLowerCase() });
    const apps = state.scanCache && Array.isArray(state.scanCache.apps) ? state.scanCache.apps : [];
    const exists = apps.some((a) => String(a.exe || '').toLowerCase() === key || String(a.path || '').toLowerCase() === r.path.toLowerCase());
    if (!exists) {
      apps.push({ exe: r.exe, name, path: r.path, running: true });
      state.scanCache = { timestamp: state.scanCache ? state.scanCache.timestamp : Date.now(), apps };
    }
    related.push({ exe: r.exe, name, path: r.path });
  }
  return related;
}

const engine = createEngine({
  disabled: isCapture,
  onStatus: (status) => {
    if (win && !win.isDestroyed()) win.webContents.send('status:update', status);
  },
  onApplyResult: (res) => {
    if (win && !win.isDestroyed()) win.webContents.send('apply:result', res);
  },
});

function publicState() {
  const s = store.get();
  return {
    exemptApps: s.exemptApps,
    domains: s.domains,
    settings: s.settings,
    routingMode: clash.routingModeOf(s),
    lastApplied: s.lastApplied,
  };
}

async function getIcon(exePath) {
  if (!exePath) return null;
  const key = exePath.toLowerCase();
  if (iconCache.has(key)) return iconCache.get(key);
  try {
    const img = await app.getFileIcon(exePath, { size: 'large' });
    const url = img && !img.isEmpty() ? img.toDataURL() : null;
    iconCache.set(key, url);
    return url;
  } catch (e) {
    iconCache.set(key, null);
    return null;
  }
}

function getExeName(exePath) {
  return new Promise((resolve) => {
    const escaped = String(exePath).replace(/'/g, "''");
    const cmd = `(Get-Item -LiteralPath '${escaped}').VersionInfo.FileDescription`;
    execFile('powershell.exe', ['-NoProfile', '-Command', cmd], { windowsHide: true, timeout: 5000 }, (err, stdout) => {
      if (err) return resolve('');
      const s = String(stdout || '').trim();
      resolve(s && s.length <= 40 ? s : '');
    });
  });
}

async function attachIcons(apps) {
  const out = [];
  const batchSize = 12;
  for (let i = 0; i < apps.length; i += batchSize) {
    const batch = apps.slice(i, i + batchSize);
    const icons = await Promise.all(batch.map((a) => getIcon(a.path)));
    batch.forEach((a, idx) => out.push({ ...a, icon: icons[idx] }));
  }
  return out;
}

function createWindow() {
  const state = store.get();
  const isDark = state.settings.theme === 'dark';
  win = new BrowserWindow({
    width: 1140,
    height: 780,
    minWidth: 960,
    minHeight: 640,
    show: false,
    backgroundColor: isDark ? '#0d0f14' : '#f2f4f8',
    title: 'ProxySwitch',
    icon: path.join(__dirname, '..', 'assets', 'icon.ico'),
    titleBarStyle: 'hidden',
    titleBarOverlay: {
      color: isDark ? '#151821' : '#ffffff',
      symbolColor: isDark ? '#e9ecf3' : '#1f2430',
      height: 46,
    },
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      backgroundThrottling: false,
    },
  });
  win.loadFile(path.join(__dirname, 'renderer', 'index.html'));
  const startHidden = process.argv.includes('--hidden') && store.get().settings.closeToTray !== false;
  win.once('ready-to-show', () => {
    if (!isCapture && !isE2E && !startHidden) win.show();
  });
  win.on('close', (e) => {
    if (isQuitting || isCapture || isE2E) return;
    const closeToTray = store.get().settings.closeToTray !== false;
    if (closeToTray && tray) {
      e.preventDefault();
      win.hide();
      if (!balloonShown) {
        balloonShown = true;
        try {
          const txt = trayText();
          tray.displayBalloon({ iconType: 'info', title: txt.balloonTitle, content: txt.balloon });
        } catch (_) {}
      }
    }
  });
  win.on('closed', () => { win = null; });
}

function registerIpc() {
  ipcMain.handle('app:getState', async () => {
    const state = store.get();
    const cached = state.scanCache && Array.isArray(state.scanCache.apps) ? state.scanCache.apps : [];
    const apps = await attachIcons(cached);
    return {
      state: publicState(),
      status: demoStatus ? demoStatusObj() : await engine.computeStatus(),
      apps,
      scanTime: state.scanCache ? state.scanCache.timestamp : 0,
    };
  });

  ipcMain.handle('app:scan', async () => {
    const state = store.get();
    const apps = await scanner.scanApps();
    state.scanCache = { timestamp: Date.now(), apps };
    store.save();
    const withIcons = await attachIcons(apps);
    return { apps: withIcons, scanTime: state.scanCache.timestamp };
  });

  ipcMain.handle('app:setExempt', async (_e, payload) => {
    const state = store.get();
    const exe = String(payload.exe || '').trim();
    if (!exe) return { state: publicState(), status: await engine.computeStatus() };
    const key = exe.toLowerCase();
    state.exemptApps = (state.exemptApps || []).filter((a) => String(a.exe || '').toLowerCase() !== key);
    let related = [];
    if (payload.exempt) {
      state.exemptApps.push({ exe, name: payload.name || exe.replace(/\.exe$/i, ''), path: payload.path || '' });
      related = await addRelatedProcesses(state, exe, payload.path || '');
    } else {
      state.exemptApps = (state.exemptApps || []).filter((a) => String(a.autoFor || '').toLowerCase() !== key);
    }
    store.save();
    engine.scheduleApply();
    return { state: publicState(), status: await engine.computeStatus(), related };
  });

  ipcMain.handle('app:pickExe', async () => {
    const state = store.get();
    const lang = (state.settings && state.settings.lang) || 'zh-CN';
    let filePaths = [];
    if (process.env.PROXYSWITCH_E2E_PICK) {
      filePaths = process.env.PROXYSWITCH_E2E_PICK.split(';').filter(Boolean);
    } else {
      const result = await dialog.showOpenDialog(win, {
        title: lang === 'en' ? 'Choose a program to bypass the proxy' : '选择要直连的程序',
        buttonLabel: lang === 'en' ? 'Add' : '添加',
        properties: ['openFile', 'multiSelections'],
        filters: [{ name: lang === 'en' ? 'Programs' : '程序', extensions: ['exe'] }],
      });
      if (result.canceled || !result.filePaths || !result.filePaths.length) {
        return { ok: false, canceled: true };
      }
      filePaths = result.filePaths;
    }
    const added = [];
    for (const p of filePaths) {
      if (!/\.exe$/i.test(p)) continue;
      const exe = path.basename(p);
      const key = exe.toLowerCase();
      const name = (await getExeName(p)) || exe.replace(/\.exe$/i, '');
      state.exemptApps = (state.exemptApps || []).filter((a) => String(a.exe || '').toLowerCase() !== key);
      state.exemptApps.push({ exe, name, path: p });
      const apps = state.scanCache && Array.isArray(state.scanCache.apps) ? state.scanCache.apps : [];
      const exists = apps.some((a) => String(a.exe || '').toLowerCase() === key || String(a.path || '').toLowerCase() === p.toLowerCase());
      if (!exists) {
        apps.push({ exe, name, path: p, running: false });
        state.scanCache = { timestamp: state.scanCache ? state.scanCache.timestamp : Date.now(), apps };
      }
      added.push({ exe, name, path: p });
      const related = await addRelatedProcesses(state, exe, p);
      for (const r of related) added.push({ ...r, related: true });
    }
    if (!added.length) return { ok: false, canceled: true };
    store.save();
    engine.scheduleApply();
    const cached = state.scanCache && Array.isArray(state.scanCache.apps) ? state.scanCache.apps : [];
    return {
      ok: true,
      added,
      state: publicState(),
      status: await engine.computeStatus(),
      apps: await attachIcons(cached),
    };
  });

  ipcMain.handle('domain:add', async (_e, payload) => {
    const state = store.get();
    const domain = clash.normalizeDomain(payload.input);
    if (!domain) return { ok: false, error: 'invalid' };
    if ((state.domains || []).some((d) => d.domain === domain)) return { ok: false, error: 'exists' };
    state.domains.push({ domain, enabled: true });
    store.save();
    engine.scheduleApply();
    return { ok: true, state: publicState(), status: await engine.computeStatus() };
  });

  ipcMain.handle('domain:remove', async (_e, payload) => {
    const state = store.get();
    state.domains = (state.domains || []).filter((d) => d.domain !== payload.domain);
    store.save();
    engine.scheduleApply();
    return { ok: true, state: publicState(), status: await engine.computeStatus() };
  });

  ipcMain.handle('domain:setEnabled', async (_e, payload) => {
    const state = store.get();
    for (const d of state.domains || []) {
      if (d.domain === payload.domain) d.enabled = !!payload.enabled;
    }
    store.save();
    engine.scheduleApply();
    return { ok: true, state: publicState(), status: await engine.computeStatus() };
  });

  ipcMain.handle('settings:set', async (_e, payload) => {
    const state = store.get();
    if (payload.theme) state.settings.theme = payload.theme;
    if (payload.lang) state.settings.lang = payload.lang;
    if (typeof payload.autoLaunch === 'boolean') {
      state.settings.autoLaunch = payload.autoLaunch;
      applyAutoLaunch(payload.autoLaunch);
    }
    if (typeof payload.closeToTray === 'boolean') {
      state.settings.closeToTray = payload.closeToTray;
      syncTray();
    }
    store.save();
    updateTrayMenu();
    return { state: publicState() };
  });

  ipcMain.handle('app:quit', async () => {
    isQuitting = true;
    app.quit();
  });

  ipcMain.handle('routing:setMode', async (_e, payload) => {
    const state = store.get();
    state.routingMode = clash.routingModeOf({ routingMode: payload.mode });
    store.save();
    const res = await engine.applyNow();
    return {
      ok: res.ok,
      reason: res.reason || '',
      state: publicState(),
      status: res.status || (await engine.computeStatus()),
    };
  });

  ipcMain.handle('clash:reapply', async () => {
    return engine.applyNow();
  });

  ipcMain.handle('window:setTitleBar', async (_e, payload) => {
    if (!win || win.isDestroyed()) return;
    try {
      win.setTitleBarOverlay({
        color: payload.color,
        symbolColor: payload.symbolColor,
        height: 46,
      });
    } catch (e) {}
  });
}

async function runCapture() {
  const outDir = captureDir;
  fs.mkdirSync(outDir, { recursive: true });
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const shot = async (name) => {
    const img = await win.webContents.capturePage();
    fs.writeFileSync(path.join(outDir, `${name}.png`), img.toPNG());
  };
  const js = (code) => win.webContents.executeJavaScript(code);
  await wait(1800);
  await js(`window.__capture && window.__capture.setTheme('light')`);
  await js(`window.__capture && window.__capture.setLang('zh-CN')`);
  await js(`window.__capture && window.__capture.setTab('apps')`);
  await wait(700);
  await shot('01-apps-light-zh');
  await js(`window.__capture && window.__capture.setTheme('dark')`);
  await wait(500);
  await shot('02-apps-dark-zh');
  await js(`window.__capture && window.__capture.setLang('en')`);
  await wait(500);
  await shot('03-apps-dark-en');
  await js(`window.__capture && window.__capture.setTheme('light')`);
  await js(`window.__capture && window.__capture.setTab('sites')`);
  await wait(500);
  await shot('04-sites-light-en');
  await js(`window.__capture && window.__capture.setLang('zh-CN')`);
  await wait(500);
  await shot('05-sites-light-zh');
  await js(`window.__capture && window.__capture.setTheme('dark')`);
  await js(`window.__capture && window.__capture.setTab('apps')`);
  await wait(500);
  await shot('06-apps-dark-zh');
  app.quit();
}

async function runE2E() {
  const outDir = e2eDir;
  fs.mkdirSync(outDir, { recursive: true });
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const js = (code) => win.webContents.executeJavaScript(code);
  const shot = async (name) => {
    const img = await win.webContents.capturePage();
    fs.writeFileSync(path.join(outDir, `${name}.png`), img.toPNG());
  };
  const log = async (label) => {
    const st = await engine.computeStatus();
    console.log(`[e2e] ${label}:`, JSON.stringify({ running: st.running, mode: st.mode, applied: st.applied, rulesOk: st.rulesOk, exempt: st.exemptCount, domains: st.domainCount }));
  };
  await wait(9000);
  await log('initial');
  await js(`window.__capture && window.__capture.setTheme('light')`);
  await wait(600);
  await shot('e2e-top');
  await js(`document.querySelector('#pickExeBtn').click()`);
  await wait(3000);
  await log('after pickExe');
  const st = await clash.getStatus();
  console.log('[e2e] mihomo rules:', st.rules.map((r) => `${r.type}|${r.payload}|${r.proxy}`).join(' , '));
  await shot('e2e-picked');
  await js(`toggleApp('curl.exe')`);
  await wait(2500);
  await log('after remove picked');
  const st2 = await clash.getStatus();
  console.log('[e2e] mihomo rules after restore:', st2.rules.length, st2.rules.map((r) => `${r.type}|${r.payload}|${r.proxy}`).join(' , '));
  app.quit();
}

const gotLock = app.requestSingleInstanceLock();
if (!gotLock && !isCapture && !isE2E) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (win) {
      if (win.isMinimized()) win.restore();
      win.show();
      win.focus();
    }
  });

  app.on('before-quit', () => { isQuitting = true; });

  app.whenReady().then(async () => {
    registerIpc();
    createWindow();
    if (isCapture) {
      win.webContents.once('did-finish-load', () => {
        runCapture().catch((e) => {
          console.error('capture failed', e);
          app.quit();
        });
      });
    } else if (isE2E) {
      win.webContents.once('did-finish-load', () => {
        runE2E().catch((e) => {
          console.error('e2e failed', e);
          app.quit();
        });
      });
    } else {
      syncTray();
      applyAutoLaunch(store.get().settings.autoLaunch !== false);
      startClashWatch();
      watcherTimer = setInterval(() => { engine.tick().catch(() => {}); }, 2500);
      setTimeout(() => { engine.tick().catch(() => {}); }, 800);
    }
  });

  app.on('window-all-closed', () => {
    if (watcherTimer) clearInterval(watcherTimer);
    app.quit();
  });
}

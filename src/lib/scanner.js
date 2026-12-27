'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFile } = require('child_process');

const SCAN_PS1 = path.join(__dirname, 'scan.ps1');

const SYSTEM_TOOLS = new Set([
  'msiexec.exe', 'cmd.exe', 'powershell.exe', 'pwsh.exe', 'conhost.exe', 'rundll32.exe', 'regsvr32.exe',
  'mshta.exe', 'wscript.exe', 'cscript.exe', 'explorer.exe', 'dllhost.exe', 'sihost.exe', 'taskhostw.exe',
  'backgroundtaskhost.exe', 'applicationframehost.exe', 'searchhost.exe', 'startmenuexperiencehost.exe',
  'textinputhost.exe', 'lockapp.exe', 'shellexperiencehost.exe', 'runtimebroker.exe', 'ctfmon.exe',
  'securityhealthsystray.exe', 'widgets.exe', 'widgetservice.exe', 'phoneexperiencehost.exe', 'gamebar.exe',
  'gamebarftserver.exe', 'xboxgamebarwidgets.exe', 'nvcontainer.exe', 'nvdisplay.container.exe', 'jusched.exe',
  'adobearm.exe', 'officeclicktorun.exe', 'msedgewebview2.exe', 'crashreporter.exe', 'crashpad_handler.exe',
  'elevation_service.exe', 'werfault.exe', 'wermgr.exe', 'smartscreen.exe', 'mousocoreworker.exe',
  'usoclient.exe', 'tiworker.exe', 'wuauclt.exe', 'mpcmdrun.exe', 'msmpeng.exe', 'nissrv.exe',
  'securityhealthservice.exe', 'senseir.exe', 'spoolsv.exe', 'fontdrvhost.exe', 'dwm.exe', 'csrss.exe',
  'wininit.exe', 'winlogon.exe', 'services.exe', 'lsass.exe', 'smss.exe', 'registry.exe', 'searchindexer.exe',
  'searchprotocolhost.exe', 'searchfilterhost.exe', 'taskmgr.exe', 'mmc.exe', 'regedit.exe', 'notepad.exe',
  'calc.exe', 'mspaint.exe', 'snippingtool.exe', 'screenclippinghost.exe', 'comsurrogate.exe', 'openwith.exe',
  'fodhelper.exe', 'computerdefaults.exe', 'wsreset.exe', 'winver.exe', 'charmap.exe', 'mstsc.exe', 'psr.exe',
  'dfrgui.exe', 'cleanmgr.exe', 'iscsicpl.exe', 'mdsched.exe', 'odbcad32.exe', 'recoverydrive.exe',
  'msinfo32.exe', 'msconfig.exe', 'perfmon.exe', 'resmon.exe', 'control.exe', 'iexplore.exe',
  'proxyswitch.exe', 'electron.exe', 'unins000.exe', 'uninst.exe', 'uninstall.exe', 'setup.exe',
  'onenotem.exe', 'ksomisc.exe', 'winpath.exe', 'iediagcmd.exe', 'msoadfsb.exe', 'msoasb.exe', 'msoxmled.exe',
  'skypeserver.exe', 'tabtip.exe', 'wab.exe', 'wabmig.exe', 'wmplayer.exe', 'setlang.exe', 'start.exe',
  'easiupdate3.exe', 'gamesdk.exe', 'pdfinfo.exe', 'pythonw.exe', 'easiagent.exe',
]);

const EXCLUDE_EXE_RE = /^(unins\d*|uninst|uninstall|uninstaller|setup|install|installer|update|updater|repair|fix|crash|crashpad|report|reporter|helper|service|daemon|svc|watchdog|.*\.service|.*service|.*helper|.*updater|.*installer|.*uninstall.*|.*setup.*|.*crash.*|.*report.*|.*daemon.*|.*watchdog.*)\.exe$/i;

const EXCLUDE_SHORTCUT_NAME_RE = /(uninstall|卸载|remove |repair|修复|update|更新|install|安装|setup|crash|report|反馈|卸载程序)/i;

const EXCLUDE_REGISTRY_NAME_RE = /^(update for|security update|hotfix|kb\d+|microsoft visual c\+\+|microsoft \.net|microsoft asp\.net|microsoft edge update|microsoft update|windows |office 16 click-to-run|python \d|asus |nvidia |rog |glidex|armoury|anticheatexpert|microsoft 365|microsoft onenote|microsoft office|tesseract|wkhtmltox|imdisk|r for windows|microsoft windows|腾讯应用宝|marvis|mumu|project: |微软officeplus|microsoft edge$)/i;

function cleanExePath(raw) {
  if (!raw) return null;
  let s = String(raw).trim();
  s = s.replace(/,\s*-?\d+\s*$/, '');
  s = s.replace(/^"+|"+$/g, '').trim();
  if (!/\.exe$/i.test(s)) return null;
  return s;
}

function isSystemPath(p) {
  const lower = p.toLowerCase();
  return lower.startsWith('c:\\windows\\')
    || lower.includes('\\windowsapps\\')
    || lower.includes('\\package cache\\')
    || lower.includes('\\common files\\')
    || lower.includes('\\windows mail\\');
}

function isExcludedExe(exeName) {
  const lower = exeName.toLowerCase();
  if (SYSTEM_TOOLS.has(lower)) return true;
  if (EXCLUDE_EXE_RE.test(lower)) return true;
  return false;
}

function runPowerShellScan() {
  return new Promise((resolve, reject) => {
    const tmpDir = os.tmpdir();
    const psFile = path.join(tmpDir, `proxyswitch-scan-${process.pid}.ps1`);
    const outFile = path.join(tmpDir, `proxyswitch-scan-${process.pid}-${Date.now()}.json`);
    try {
      fs.writeFileSync(psFile, fs.readFileSync(SCAN_PS1, 'utf8'), 'utf8');
    } catch (e) {
      return reject(e);
    }
    const args = ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', psFile, '-OutFile', outFile];
    execFile('powershell.exe', args, { windowsHide: true, timeout: 30000 }, (err) => {
      try { fs.unlinkSync(psFile); } catch (_) {}
      if (err) {
        try { fs.unlinkSync(outFile); } catch (_) {}
        return reject(err);
      }
      try {
        const raw = fs.readFileSync(outFile, 'utf8');
        fs.unlinkSync(outFile);
        resolve(JSON.parse(raw));
      } catch (e) {
        reject(e);
      }
    });
  });
}

function scanApps() {
  return runPowerShellScan().then((raw) => buildAppList(raw));
}

function buildAppList(raw) {
  const installed = Array.isArray(raw.installed) ? raw.installed : [];
  const shortcuts = Array.isArray(raw.shortcuts) ? raw.shortcuts : [];
  const running = Array.isArray(raw.running) ? raw.running : [];
  const appPaths = Array.isArray(raw.appPaths) ? raw.appPaths : [];

  const runningPaths = new Set();
  const runningNames = new Set();
  for (const r of running) {
    if (r.path) runningPaths.add(r.path.toLowerCase());
    if (r.process) runningNames.add((r.process + '.exe').toLowerCase());
  }

  const byPath = new Map();
  const add = (exePath, name, priority, extra = {}) => {
    if (!exePath) return;
    const clean = cleanExePath(exePath);
    if (!clean) return;
    if (isSystemPath(clean)) return;
    const exeName = path.basename(clean);
    if (isExcludedExe(exeName)) return;
    if (!fs.existsSync(clean)) return;
    const key = clean.toLowerCase();
    const existing = byPath.get(key);
    const cleanName = (name || '').trim() || exeName.replace(/\.exe$/i, '');
    if (!existing || priority < existing.priority || (priority === existing.priority && cleanName.length < existing.name.length)) {
      byPath.set(key, {
        path: clean,
        exe: exeName,
        name: cleanName,
        priority,
        ...extra,
      });
    } else if (extra.desc && !existing.desc) {
      existing.desc = extra.desc;
    }
  };

  for (const s of shortcuts) {
    if (!s.target || !/\.exe$/i.test(s.target)) continue;
    if (EXCLUDE_SHORTCUT_NAME_RE.test(s.name || '')) continue;
    add(s.target, s.name, 1, { desc: s.desc || '' });
  }

  for (const r of running) {
    if (!r.path) continue;
    const name = (r.desc && r.desc.length <= 40 ? r.desc : '') || (r.product && r.product.length <= 40 ? r.product : '') || r.process;
    add(r.path, name, 2, { desc: r.desc || '' });
  }

  for (const it of installed) {
    if (!it || !it.name) continue;
    if (it.systemComponent === 1) continue;
    if (it.releaseType && /update/i.test(it.releaseType)) continue;
    if (it.parentKey) continue;
    if (EXCLUDE_REGISTRY_NAME_RE.test(it.name)) continue;
    const exe = cleanExePath(it.icon);
    if (!exe) continue;
    add(exe, it.name, 3, {});
  }

  for (const ap of appPaths) {
    if (!ap.path) continue;
    const exe = cleanExePath(ap.path);
    if (!exe) continue;
    const name = (ap.name || '').replace(/\.exe$/i, '');
    add(exe, name, 4, {});
  }

  const byExe = new Map();
  for (const app of byPath.values()) {
    const exeKey = app.exe.toLowerCase();
    const existing = byExe.get(exeKey);
    if (!existing || app.priority < existing.priority) {
      byExe.set(exeKey, app);
    }
  }

  const apps = [];
  for (const app of byExe.values()) {
    const exeKey = app.exe.toLowerCase();
    const isRunning = runningNames.has(exeKey) || runningPaths.has(app.path.toLowerCase());
    apps.push({
      exe: app.exe,
      name: app.name,
      path: app.path,
      running: isRunning,
    });
  }

  apps.sort((a, b) => {
    if (a.running !== b.running) return a.running ? -1 : 1;
    return a.name.localeCompare(b.name, 'zh-CN');
  });
  return apps;
}

module.exports = { scanApps, buildAppList, isExcludedExe };

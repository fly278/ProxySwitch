'use strict';

const fs = require('fs');
const path = require('path');
const net = require('net');
const http = require('http');
const { execFile } = require('child_process');
const YAML = require('yaml');
const { domainToASCII } = require('url');

const CLASH_DIR = path.join(process.env.APPDATA || '', 'io.github.clash-verge-rev.clash-verge-rev');
const PROFILES_DIR = path.join(CLASH_DIR, 'profiles');
const MERGE_FILE = path.join(PROFILES_DIR, 'Merge.yaml');
const RUNTIME_FILE = path.join(CLASH_DIR, 'clash-verge.yaml');
const CONFIG_FILE = path.join(CLASH_DIR, 'config.yaml');
const OUR_RUNTIME_FILE = path.join(CLASH_DIR, 'clash-verge-proxyswitch.yaml');
const DEFAULT_PIPE = '\\\\.\\pipe\\verge-mihomo';
const BACKUP_DIR = path.join(process.env.PROXYSWITCH_DATA_DIR || path.join(process.env.APPDATA || '', 'ProxySwitch'), 'backup');
const BACKUP_RUNTIME = path.join(BACKUP_DIR, 'clash-verge.orig.yaml');
const BACKUP_MERGE = path.join(BACKUP_DIR, 'Merge.orig.yaml');

const MERGE_HEADER = '# Managed by ProxySwitch - rules are generated automatically by the ProxySwitch app.\n';

// Windows 系统代理注册表位置（测试时可用 PROXYSWITCH_INET_KEY 指向临时键，避免改动真实系统设置）
const INET_KEY = process.env.PROXYSWITCH_INET_KEY || 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Internet Settings';

// 「国内直连 + 豁免」模式使用的大陆直连规则：局域网、大陆可直连的域名（GEOSITE）和解析到大陆 IP 的地址直连
const CN_DIRECT_RULES = [
  'DOMAIN-SUFFIX,local,DIRECT',
  'IP-CIDR,127.0.0.0/8,DIRECT,no-resolve',
  'IP-CIDR,10.0.0.0/8,DIRECT,no-resolve',
  'IP-CIDR,172.16.0.0/12,DIRECT,no-resolve',
  'IP-CIDR,192.168.0.0/16,DIRECT,no-resolve',
  'IP-CIDR,100.64.0.0/10,DIRECT,no-resolve',
  'IP-CIDR,169.254.0.0/16,DIRECT,no-resolve',
  'IP-CIDR,224.0.0.0/4,DIRECT,no-resolve',
  'IP-CIDR,255.255.255.255/32,DIRECT,no-resolve',
  'IP-CIDR6,::1/128,DIRECT,no-resolve',
  'IP-CIDR6,fc00::/7,DIRECT,no-resolve',
  'IP-CIDR6,fe80::/10,DIRECT,no-resolve',
  'GEOSITE,private,DIRECT',
  'GEOSITE,cn,DIRECT',
  'GEOSITE,apple-cn,DIRECT',
  'GEOSITE,apple@cn,DIRECT',
  'GEOSITE,google@cn,DIRECT',
  'GEOSITE,microsoft@cn,DIRECT',
  'GEOSITE,category-games@cn,DIRECT',
  'GEOIP,CN,DIRECT',
];

function clashDirExists() {
  return fs.existsSync(CLASH_DIR);
}

function readMetaFrom(file) {
  try {
    const doc = YAML.parse(fs.readFileSync(file, 'utf8')) || {};
    return {
      secret: typeof doc.secret === 'string' ? doc.secret : '',
      controller: typeof doc['external-controller'] === 'string' ? doc['external-controller'] : '',
      pipe: typeof doc['external-controller-pipe'] === 'string' && doc['external-controller-pipe']
        ? doc['external-controller-pipe']
        : '',
    };
  } catch (e) {
    return { secret: '', controller: '', pipe: '' };
  }
}

function listMihomoPipes() {
  try {
    return fs.readdirSync('\\\\.\\pipe\\')
      .filter((name) => /^verge-mihomo/i.test(name))
      .map((name) => '\\\\.\\pipe\\' + name);
  } catch (e) {
    return [];
  }
}

function readRuntimeMeta() {
  const cfg = readMetaFrom(CONFIG_FILE);
  const rt = readMetaFrom(RUNTIME_FILE);
  const secret = rt.secret || cfg.secret || '';
  const controller = cfg.controller || rt.controller || '';
  const existing = listMihomoPipes();
  const existingLower = existing.map((p) => p.toLowerCase());
  const pipes = [];
  for (const p of [cfg.pipe, rt.pipe]) {
    if (p && existingLower.includes(p.toLowerCase()) && !pipes.some((x) => x.toLowerCase() === p.toLowerCase())) {
      pipes.push(p);
    }
  }
  for (const p of existing) {
    if (!pipes.some((x) => x.toLowerCase() === p.toLowerCase())) pipes.push(p);
  }
  if (!pipes.length) pipes.push(cfg.pipe || rt.pipe || DEFAULT_PIPE);
  return { secret, controller, pipe: pipes[0], pipes };
}

function parseHttpResponse(buf) {
  const text = buf.toString('utf8');
  const idx = text.indexOf('\r\n\r\n');
  if (idx === -1) throw new Error('Invalid HTTP response');
  const head = text.slice(0, idx);
  const lines = head.split('\r\n');
  const statusMatch = /^HTTP\/\d\.\d\s+(\d+)/.exec(lines[0] || '');
  const status = statusMatch ? parseInt(statusMatch[1], 10) : 0;
  const headers = {};
  for (let i = 1; i < lines.length; i++) {
    const p = lines[i].indexOf(':');
    if (p > 0) headers[lines[i].slice(0, p).trim().toLowerCase()] = lines[i].slice(p + 1).trim();
  }
  let body = buf.subarray(Buffer.byteLength(text.slice(0, idx + 4), 'utf8'));
  if ((headers['transfer-encoding'] || '').toLowerCase().includes('chunked')) {
    const chunks = [];
    let rest = body;
    while (rest.length) {
      const lineEnd = rest.indexOf('\r\n');
      if (lineEnd === -1) break;
      const size = parseInt(rest.subarray(0, lineEnd).toString('ascii'), 16);
      if (!size) break;
      chunks.push(rest.subarray(lineEnd + 2, lineEnd + 2 + size));
      rest = rest.subarray(lineEnd + 2 + size + 2);
    }
    body = Buffer.concat(chunks);
  }
  return { status, headers, body: body.toString('utf8') };
}

function pipeRequest(pipePath, method, apiPath, headers, bodyStr) {
  return new Promise((resolve, reject) => {
    const socket = net.createConnection(pipePath);
    let data = Buffer.alloc(0);
    let settled = false;
    const finish = (err, val) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      try { socket.destroy(); } catch (_) {}
      if (err) reject(err); else resolve(val);
    };
    const timer = setTimeout(() => finish(new Error('mihomo API timeout')), 6000);
    socket.on('connect', () => {
      const payload = bodyStr ? Buffer.from(bodyStr, 'utf8') : Buffer.alloc(0);
      let req = `${method} ${apiPath} HTTP/1.1\r\nHost: localhost\r\nConnection: close\r\n`;
      for (const [k, v] of Object.entries(headers)) req += `${k}: ${v}\r\n`;
      if (payload.length) req += `Content-Type: application/json\r\nContent-Length: ${payload.length}\r\n`;
      req += '\r\n';
      socket.write(req);
      if (payload.length) socket.write(payload);
    });
    socket.on('data', (c) => { data = Buffer.concat([data, c]); });
    socket.on('end', () => {
      try { finish(null, parseHttpResponse(data)); } catch (e) { finish(e); }
    });
    socket.on('error', (e) => finish(e));
  });
}

function tcpRequest(controller, method, apiPath, headers, bodyStr) {
  return new Promise((resolve, reject) => {
    const [host, portStr] = controller.split(':');
    const payload = bodyStr ? Buffer.from(bodyStr, 'utf8') : null;
    const req = http.request({
      host,
      port: parseInt(portStr, 10) || 9097,
      method,
      path: apiPath,
      headers: payload ? { ...headers, 'Content-Type': 'application/json', 'Content-Length': payload.length } : headers,
      timeout: 6000,
    }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks).toString('utf8') }));
    });
    req.on('timeout', () => { req.destroy(new Error('mihomo API timeout')); });
    req.on('error', reject);
    if (payload) req.write(payload);
    req.end();
  });
}

function parseApiResponse(res, method, apiPath) {
  if (res.status < 200 || res.status >= 300) {
    throw new Error(`mihomo API ${method} ${apiPath} -> HTTP ${res.status}: ${res.body.slice(0, 200)}`);
  }
  if (!res.body) return null;
  try { return JSON.parse(res.body); } catch (e) { return res.body; }
}

async function apiRequest(method, apiPath, body) {
  const meta = readRuntimeMeta();
  const headers = {};
  if (meta.secret) headers.Authorization = `Bearer ${meta.secret}`;
  const bodyStr = body === undefined ? '' : JSON.stringify(body);
  let lastErr = null;
  for (const pipe of meta.pipes) {
    try {
      const res = await pipeRequest(pipe, method, apiPath, headers, bodyStr);
      return parseApiResponse(res, method, apiPath);
    } catch (e) {
      lastErr = e;
    }
  }
  if (meta.controller) {
    try {
      const res = await tcpRequest(meta.controller, method, apiPath, headers, bodyStr);
      return parseApiResponse(res, method, apiPath);
    } catch (e) {
      lastErr = e;
    }
  }
  throw lastErr || new Error('mihomo API unavailable');
}

async function getStatus() {
  try {
    const cfg = await apiRequest('GET', '/configs');
    let rules = [];
    try {
      const r = await apiRequest('GET', '/rules');
      rules = Array.isArray(r && r.rules) ? r.rules : [];
    } catch (_) {}
    return {
      running: true,
      mode: cfg && cfg.mode ? cfg.mode : 'unknown',
      tun: !!(cfg && cfg.tun && cfg.tun.enable),
      rules,
    };
  } catch (e) {
    return { running: false, mode: 'unknown', tun: false, rules: [], error: e.message };
  }
}

function isIPv4(s) {
  const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(s);
  if (!m) return false;
  return m.slice(1).every((x) => Number(x) >= 0 && Number(x) <= 255);
}

function normalizeDomain(input) {
  let s = String(input || '').trim().toLowerCase();
  if (!s) return null;
  s = s.replace(/^[a-z][a-z0-9+.-]*:\/\//, '');
  s = s.split('/')[0].split('?')[0].split('#')[0];
  s = s.replace(/:\d+$/, '');
  s = s.replace(/^\*\./, '').replace(/^\.+/, '').replace(/\.+$/, '');
  s = s.replace(/^www\./, '');
  if (!s) return null;
  if (isIPv4(s)) return s;
  const ascii = domainToASCII(s);
  if (!ascii || ascii.length > 253) return null;
  if (!/^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$/.test(ascii)) return null;
  return ascii;
}

function domainRule(domain) {
  if (isIPv4(domain)) return `IP-CIDR,${domain}/32,DIRECT,no-resolve`;
  return `DOMAIN-SUFFIX,${domain},DIRECT`;
}

function buildExemptionRules(state) {
  const rules = [];
  const seen = new Set();
  for (const app of state.exemptApps || []) {
    const exe = String(app.exe || '').trim();
    if (!exe) continue;
    const key = 'p:' + exe.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    rules.push(`PROCESS-NAME,${exe},DIRECT`);
  }
  for (const d of state.domains || []) {
    if (!d || !d.enabled || !d.domain) continue;
    const key = 'd:' + d.domain;
    if (seen.has(key)) continue;
    seen.add(key);
    rules.push(domainRule(d.domain));
  }
  return rules;
}

function routingModeOf(state) {
  const mode = state && state.routingMode;
  if (mode === 'rule' || mode === 'smart') return mode;
  return 'global';
}

function preservedRulesOf(state) {
  return (state.preservedMergeRules || []).filter((r) => typeof r === 'string');
}

// Rules that ProxySwitch expects at the very top of mihomo's rule list.
function expectedTopRules(state) {
  const routingMode = routingModeOf(state);
  const ex = buildExemptionRules(state);
  if (routingMode === 'smart') {
    return [...ex, ...CN_DIRECT_RULES, ...preservedRulesOf(state), 'MATCH,GLOBAL'];
  }
  if (!ex.length) return [];
  if (routingMode === 'rule') return ex;
  return [...ex, ...preservedRulesOf(state), 'MATCH,GLOBAL'];
}

// Rules that ProxySwitch writes into Clash Verge's global Merge.yaml (null = no rules key).
function expectedMergeRules(state) {
  const routingMode = routingModeOf(state);
  const ex = buildExemptionRules(state);
  const preserved = preservedRulesOf(state);
  if (routingMode === 'smart') {
    return [...ex, ...CN_DIRECT_RULES, ...preserved, 'MATCH,GLOBAL'];
  }
  if (routingMode === 'global' && ex.length) {
    return [...ex, ...preserved, 'MATCH,GLOBAL'];
  }
  return preserved.length ? preserved : null;
}

function readMergeDoc() {
  if (!fs.existsSync(MERGE_FILE)) return {};
  const text = fs.readFileSync(MERGE_FILE, 'utf8');
  const doc = YAML.parse(text);
  return doc && typeof doc === 'object' ? doc : {};
}

function writeMergeRules(state) {
  const doc = readMergeDoc();
  const currentRules = Array.isArray(doc.rules) ? doc.rules : null;
  const lastWritten = Array.isArray(state.lastWrittenRules) ? state.lastWrittenRules : null;
  const expected = expectedMergeRules(state);
  const sameAsOurs = currentRules && (
    (lastWritten && JSON.stringify(currentRules) === JSON.stringify(lastWritten)) ||
    (expected && JSON.stringify(currentRules) === JSON.stringify(expected))
  );
  if (currentRules && currentRules.length && !sameAsOurs) {
    state.preservedMergeRules = currentRules;
  }
  const rules = expectedMergeRules(state);
  if (rules && rules.length) {
    doc.rules = rules;
  } else {
    delete doc.rules;
  }
  fs.mkdirSync(PROFILES_DIR, { recursive: true });
  fs.writeFileSync(MERGE_FILE, MERGE_HEADER + YAML.stringify(doc), 'utf8');
  state.lastWrittenRules = rules && rules.length ? rules : null;
  if (rules && rules.length) state.lastMode1Rules = rules;
}

function mergeFileMatches(state) {
  try {
    const doc = readMergeDoc();
    const expected = expectedMergeRules(state);
    const cur = Array.isArray(doc.rules) ? doc.rules : null;
    if (!expected) return !cur || cur.length === 0;
    return JSON.stringify(cur) === JSON.stringify(expected);
  } catch (e) {
    return false;
  }
}

function ensureBackup() {
  fs.mkdirSync(BACKUP_DIR, { recursive: true });
  if (!fs.existsSync(BACKUP_RUNTIME) && fs.existsSync(RUNTIME_FILE)) {
    fs.copyFileSync(RUNTIME_FILE, BACKUP_RUNTIME);
  }
  if (!fs.existsSync(BACKUP_MERGE) && fs.existsSync(MERGE_FILE)) {
    fs.copyFileSync(MERGE_FILE, BACKUP_MERGE);
  }
}

function readProfileRules() {
  try {
    const profilesYaml = YAML.parse(fs.readFileSync(path.join(CLASH_DIR, 'profiles.yaml'), 'utf8'));
    const current = profilesYaml && profilesYaml.current;
    const item = (profilesYaml.items || []).find((i) => i.uid === current);
    if (!item || !item.file) return null;
    const prof = YAML.parse(fs.readFileSync(path.join(PROFILES_DIR, item.file), 'utf8'));
    return Array.isArray(prof && prof.rules) ? prof.rules : null;
  } catch (e) {
    return null;
  }
}

function readBackupRules() {
  try {
    if (!fs.existsSync(BACKUP_RUNTIME)) return null;
    const doc = YAML.parse(fs.readFileSync(BACKUP_RUNTIME, 'utf8'));
    return Array.isArray(doc && doc.rules) ? doc.rules : null;
  } catch (e) {
    return null;
  }
}

// 判断运行时配置里的规则是否是我们自己生成过的（含旧模式残留），避免「订阅规则 + 豁免」模式误把我们的规则当订阅规则。
function looksLikeOurRules(rules, state) {
  if (!Array.isArray(rules) || !rules.length) return false;
  if (rules[rules.length - 1] === 'MATCH,GLOBAL') return true;
  const curJson = JSON.stringify(rules);
  const candidates = [
    state && state.lastWrittenRules,
    state && state.lastMode1Rules,
    expectedMergeRules(state),
    expectedTopRules(state),
  ];
  return candidates.some((c) => Array.isArray(c) && c.length && JSON.stringify(c) === curJson);
}

// Subscription rules to keep when routingMode is "rule" (subscription rules + exemptions).
function getBaseRules(state, prevMergeRules) {
  const doc = YAML.parse(fs.readFileSync(RUNTIME_FILE, 'utf8')) || {};
  const cur = Array.isArray(doc.rules) ? doc.rules : [];
  const ours = Array.isArray(prevMergeRules) ? prevMergeRules : [];
  const isOurs = (ours.length && JSON.stringify(cur) === JSON.stringify(ours)) || looksLikeOurRules(cur, state);
  if (isOurs) {
    const fromProfile = readProfileRules();
    if (fromProfile && fromProfile.length) return fromProfile;
    const fromBackup = readBackupRules();
    if (fromBackup && fromBackup.length) return fromBackup;
  }
  return cur;
}

function expectedRuleCount(state) {
  const top = expectedTopRules(state);
  if (!top.length) return 0;
  if (routingModeOf(state) === 'rule') {
    const base = getBaseRules(state, state.lastMode1Rules);
    return top.length + base.length;
  }
  return top.length;
}

function pinControllerPipe(doc) {
  const meta = readRuntimeMeta();
  if (meta.pipe) doc['external-controller-pipe'] = meta.pipe;
  return doc;
}

async function applyRuntime(state, prevMergeRules) {
  const text = fs.readFileSync(RUNTIME_FILE, 'utf8');
  const doc = YAML.parse(text) || {};
  const mode = routingModeOf(state);
  if (mode === 'rule') {
    const ex = buildExemptionRules(state);
    const base = getBaseRules(state, prevMergeRules);
    doc.rules = [...ex, ...base];
  } else {
    doc.rules = expectedTopRules(state);
  }
  doc.mode = 'rule';
  pinControllerPipe(doc);
  const text2 = '# Generated by ProxySwitch from clash-verge.yaml\n' + YAML.stringify(doc);
  fs.writeFileSync(OUR_RUNTIME_FILE, text2, 'utf8');
  await apiRequest('PUT', '/configs?force=true', { payload: text2 });
  await apiRequest('PATCH', '/configs', { mode: 'rule' });
  state.lastRuntimeRules = doc.rules;
}

async function restoreRuntimeFromBackup() {
  if (!fs.existsSync(BACKUP_RUNTIME)) return;
  const doc = YAML.parse(fs.readFileSync(BACKUP_RUNTIME, 'utf8')) || {};
  pinControllerPipe(doc);
  const text = YAML.stringify(doc);
  fs.writeFileSync(OUR_RUNTIME_FILE, text, 'utf8');
  await apiRequest('PUT', '/configs?force=true', { payload: text });
}

function ruleTypeOf(rule) {
  const type = String(rule || '').split(',')[0].trim().toUpperCase();
  switch (type) {
    case 'PROCESS-NAME': return 'ProcessName';
    case 'PROCESS-PATH': return 'ProcessPath';
    case 'DOMAIN': return 'Domain';
    case 'DOMAIN-SUFFIX': return 'DomainSuffix';
    case 'DOMAIN-KEYWORD': return 'DomainKeyword';
    case 'DOMAIN-REGEX': return 'DomainRegex';
    case 'DOMAIN-WILDCARD': return 'DomainWildcard';
    case 'IP-CIDR':
    case 'IP-CIDR6': return 'IPCIDR';
    case 'GEOSITE': return 'GeoSite';
    case 'GEOIP': return 'GeoIP';
    case 'MATCH': return 'Match';
    default: return 'Unknown';
  }
}

function ruleParts(rule) {
  const parts = String(rule || '').split(',');
  const type = ruleTypeOf(rule);
  if (type === 'Match') return { type, payload: '', proxy: (parts[1] || '').trim() };
  return { type, payload: (parts[1] || '').trim(), proxy: (parts[2] || '').trim() };
}

function rulesApplied(apiRules, ourRules) {
  if (!ourRules.length) return true;
  if (!Array.isArray(apiRules) || apiRules.length < ourRules.length) return false;
  for (let i = 0; i < ourRules.length; i++) {
    const exp = ruleParts(ourRules[i]);
    if (exp.type === 'Unknown') continue;
    const got = apiRules[i] || {};
    if (String(got.type || '').toLowerCase() !== exp.type.toLowerCase()) return false;
    if (String(got.payload || '').toLowerCase() !== exp.payload.toLowerCase()) return false;
    if (String(got.proxy || '').toLowerCase() !== exp.proxy.toLowerCase()) return false;
  }
  return true;
}

async function patchMode(mode) {
  await apiRequest('PATCH', '/configs', { mode });
}

// ==================== Windows 系统代理：未开代理软件时自动恢复直连 ====================

function regExe() {
  return process.env.SystemRoot ? path.join(process.env.SystemRoot, 'System32', 'reg.exe') : 'reg.exe';
}

function powershellExe() {
  return process.env.SystemRoot ? path.join(process.env.SystemRoot, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe') : 'powershell.exe';
}

function getMixedPort() {
  for (const file of [CONFIG_FILE, RUNTIME_FILE]) {
    try {
      const doc = YAML.parse(fs.readFileSync(file, 'utf8')) || {};
      const port = Number(doc['mixed-port']);
      if (Number.isInteger(port) && port > 0) return port;
    } catch (e) {}
  }
  return 7897;
}

function isClashProxyServer(server, port) {
  const s = String(server || '').toLowerCase();
  if (!s) return false;
  for (const host of ['127.0.0.1', 'localhost', '[::1]']) {
    const needle = host + ':' + port;
    let idx = s.indexOf(needle);
    while (idx !== -1) {
      const after = s.charAt(idx + needle.length);
      if (!after || /[;,/\s]/.test(after)) return true;
      idx = s.indexOf(needle, idx + needle.length);
    }
  }
  return false;
}

function readSystemProxy() {
  return new Promise((resolve) => {
    execFile(regExe(), ['query', INET_KEY], { windowsHide: true, timeout: 5000 }, (err, stdout) => {
      if (err) return resolve(null);
      const out = { enable: 0, server: '', override: '' };
      const lines = String(stdout || '').split(/\r?\n/);
      for (const line of lines) {
        const m = /^\s*(ProxyEnable|ProxyServer|ProxyOverride)\s+REG_\w+\s+(.*)$/.exec(line);
        if (!m) continue;
        const value = m[2].trim();
        if (m[1] === 'ProxyEnable') out.enable = /^0x[1-9a-f]/i.test(value) ? 1 : 0;
        else if (m[1] === 'ProxyServer') out.server = value;
        else if (m[1] === 'ProxyOverride') out.override = value;
      }
      resolve(out);
    });
  });
}

function readVergeEnableSystemProxy() {
  try {
    const doc = YAML.parse(fs.readFileSync(path.join(CLASH_DIR, 'verge.yaml'), 'utf8')) || {};
    return doc.enable_system_proxy !== false;
  } catch (e) {
    return true;
  }
}

function refreshWinInet() {
  return new Promise((resolve) => {
    const script = "$sig = '[DllImport(\"wininet.dll\", SetLastError=true)] public static extern bool InternetSetOption(IntPtr h, int opt, IntPtr buf, int len);'; $t = Add-Type -MemberDefinition $sig -Name WinInetRefresh -Namespace ProxySwitch -PassThru; [void]$t::InternetSetOption([IntPtr]::Zero, 39, [IntPtr]::Zero, 0); [void]$t::InternetSetOption([IntPtr]::Zero, 37, [IntPtr]::Zero, 0)";
    execFile(powershellExe(), ['-NoProfile', '-NonInteractive', '-Command', script], { windowsHide: true, timeout: 15000 }, (err) => resolve(!err));
  });
}

function regAdd(valueName, type, data) {
  return new Promise((resolve) => {
    execFile(regExe(), ['add', INET_KEY, '/v', valueName, '/t', type, '/d', String(data), '/f'], { windowsHide: true, timeout: 5000 }, (err) => resolve(!err));
  });
}

async function setSystemProxyEnabled(enabled, saved) {
  if (enabled) {
    if (saved && saved.server) await regAdd('ProxyServer', 'REG_SZ', saved.server);
    const ok = await regAdd('ProxyEnable', 'REG_DWORD', 1);
    if (ok) await refreshWinInet();
    return ok;
  }
  const ok = await regAdd('ProxyEnable', 'REG_DWORD', 0);
  if (ok) await refreshWinInet();
  return ok;
}

module.exports = {
  CLASH_DIR,
  MERGE_FILE,
  RUNTIME_FILE,
  CONFIG_FILE,
  OUR_RUNTIME_FILE,
  BACKUP_DIR,
  CN_DIRECT_RULES,
  getMixedPort,
  isClashProxyServer,
  readSystemProxy,
  readVergeEnableSystemProxy,
  setSystemProxyEnabled,
  clashDirExists,
  apiRequest,
  getStatus,
  readRuntimeMeta,
  listMihomoPipes,
  normalizeDomain,
  domainRule,
  buildExemptionRules,
  routingModeOf,
  expectedTopRules,
  expectedMergeRules,
  expectedRuleCount,
  getBaseRules,
  readProfileRules,
  readBackupRules,
  readMergeDoc,
  writeMergeRules,
  mergeFileMatches,
  ensureBackup,
  applyRuntime,
  restoreRuntimeFromBackup,
  rulesApplied,
  patchMode,
};

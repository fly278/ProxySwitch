'use strict';

const fs = require('fs');
const path = require('path');
const net = require('net');
const http = require('http');
const YAML = require('yaml');
const { domainToASCII } = require('url');

const CLASH_DIR = path.join(process.env.APPDATA || '', 'io.github.clash-verge-rev.clash-verge-rev');
const PROFILES_DIR = path.join(CLASH_DIR, 'profiles');
const MERGE_FILE = path.join(PROFILES_DIR, 'Merge.yaml');
const RUNTIME_FILE = path.join(CLASH_DIR, 'clash-verge.yaml');
const OUR_RUNTIME_FILE = path.join(CLASH_DIR, 'clash-verge-proxyswitch.yaml');
const BACKUP_DIR = path.join(process.env.PROXYSWITCH_DATA_DIR || path.join(process.env.APPDATA || '', 'ProxySwitch'), 'backup');
const BACKUP_RUNTIME = path.join(BACKUP_DIR, 'clash-verge.orig.yaml');
const BACKUP_MERGE = path.join(BACKUP_DIR, 'Merge.orig.yaml');

const MERGE_HEADER = '# Managed by ProxySwitch - rules are generated automatically by the ProxySwitch app.\n';

function clashDirExists() {
  return fs.existsSync(CLASH_DIR);
}

function readRuntimeMeta() {
  try {
    const doc = YAML.parse(fs.readFileSync(RUNTIME_FILE, 'utf8')) || {};
    return {
      secret: typeof doc.secret === 'string' ? doc.secret : '',
      controller: typeof doc['external-controller'] === 'string' ? doc['external-controller'] : '',
      pipe: typeof doc['external-controller-pipe'] === 'string' && doc['external-controller-pipe']
        ? doc['external-controller-pipe']
        : '\\\\.\\pipe\\verge-mihomo',
    };
  } catch (e) {
    return { secret: '', controller: '', pipe: '\\\\.\\pipe\\verge-mihomo' };
  }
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

async function apiRequest(method, apiPath, body) {
  const meta = readRuntimeMeta();
  const headers = {};
  if (meta.secret) headers.Authorization = `Bearer ${meta.secret}`;
  const bodyStr = body === undefined ? '' : JSON.stringify(body);
  const res = meta.controller
    ? await tcpRequest(meta.controller, method, apiPath, headers, bodyStr)
    : await pipeRequest(meta.pipe, method, apiPath, headers, bodyStr);
  if (res.status < 200 || res.status >= 300) {
    throw new Error(`mihomo API ${method} ${apiPath} -> HTTP ${res.status}: ${res.body.slice(0, 200)}`);
  }
  if (!res.body) return null;
  try { return JSON.parse(res.body); } catch (e) { return res.body; }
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
  return state && state.routingMode === 'rule' ? 'rule' : 'global';
}

function preservedRulesOf(state) {
  return (state.preservedMergeRules || []).filter((r) => typeof r === 'string');
}

// Rules that ProxySwitch expects at the very top of mihomo's rule list.
function expectedTopRules(state) {
  const ex = buildExemptionRules(state);
  if (!ex.length) return [];
  if (routingModeOf(state) === 'rule') return ex;
  return [...ex, ...preservedRulesOf(state), 'MATCH,GLOBAL'];
}

// Rules that ProxySwitch writes into Clash Verge's global Merge.yaml (null = no rules key).
function expectedMergeRules(state) {
  const ex = buildExemptionRules(state);
  const preserved = preservedRulesOf(state);
  if (routingModeOf(state) === 'global' && ex.length) {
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
  const sameAsOurs = currentRules && lastWritten && JSON.stringify(currentRules) === JSON.stringify(lastWritten);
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

// Subscription rules to keep when routingMode is "rule" (subscription rules + exemptions).
function getBaseRules(state, prevMergeRules) {
  const doc = YAML.parse(fs.readFileSync(RUNTIME_FILE, 'utf8')) || {};
  const cur = Array.isArray(doc.rules) ? doc.rules : [];
  const ours = Array.isArray(prevMergeRules) ? prevMergeRules : [];
  if (ours.length && JSON.stringify(cur) === JSON.stringify(ours)) {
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
  fs.writeFileSync(OUR_RUNTIME_FILE, '# Generated by ProxySwitch from clash-verge.yaml\n' + YAML.stringify(doc), 'utf8');
  await apiRequest('PUT', '/configs?force=true', { path: OUR_RUNTIME_FILE });
  await apiRequest('PATCH', '/configs', { mode: 'rule' });
  state.lastRuntimeRules = doc.rules;
}

async function restoreRuntimeFromBackup() {
  if (!fs.existsSync(BACKUP_RUNTIME)) return;
  fs.copyFileSync(BACKUP_RUNTIME, OUR_RUNTIME_FILE);
  await apiRequest('PUT', '/configs?force=true', { path: OUR_RUNTIME_FILE });
}

function ruleTypeOf(rule) {
  if (rule.startsWith('PROCESS-NAME,')) return 'ProcessName';
  if (rule.startsWith('DOMAIN-SUFFIX,')) return 'DomainSuffix';
  if (rule.startsWith('IP-CIDR,')) return 'IPCIDR';
  if (rule.startsWith('MATCH,')) return 'Match';
  return 'Unknown';
}

function ruleParts(rule) {
  const parts = rule.split(',');
  const type = ruleTypeOf(rule);
  if (type === 'Match') return { type, payload: '', proxy: parts[1] || '' };
  return { type, payload: parts[1] || '', proxy: parts[2] || '' };
}

function rulesApplied(apiRules, ourRules) {
  if (!ourRules.length) return true;
  if (!Array.isArray(apiRules) || apiRules.length < ourRules.length) return false;
  for (let i = 0; i < ourRules.length; i++) {
    const exp = ruleParts(ourRules[i]);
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

module.exports = {
  CLASH_DIR,
  MERGE_FILE,
  RUNTIME_FILE,
  OUR_RUNTIME_FILE,
  BACKUP_DIR,
  clashDirExists,
  apiRequest,
  getStatus,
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

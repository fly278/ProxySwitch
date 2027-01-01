'use strict';

const fs = require('fs');
const path = require('path');

const APP_DIR = process.env.PROXYSWITCH_DATA_DIR || path.join(process.env.APPDATA || '', 'ProxySwitch');
const STATE_FILE = path.join(APP_DIR, 'state.json');

function defaultState() {
  return {
    version: 1,
    exemptApps: [],
    domains: [],
    settings: { theme: 'system', lang: 'zh-CN', autoLaunch: true, closeToTray: true },
    routingMode: 'smart',
    originalMode: null,
    applied: false,
    lastApplied: null,
    scanCache: { timestamp: 0, apps: [] },
    preservedMergeRules: null,
    lastWrittenRules: null,
    autoDisabledProxy: null,
  };
}

let cache = null;

function load() {
  if (cache) return cache;
  const base = defaultState();
  try {
    if (fs.existsSync(STATE_FILE)) {
      const raw = JSON.parse(fs.readFileSync(STATE_FILE, 'utf8'));
      cache = {
        ...base,
        ...raw,
        settings: { ...base.settings, ...(raw.settings || {}) },
        scanCache: raw.scanCache && Array.isArray(raw.scanCache.apps) ? raw.scanCache : base.scanCache,
        exemptApps: Array.isArray(raw.exemptApps) ? raw.exemptApps : [],
        domains: Array.isArray(raw.domains) ? raw.domains : [],
      };
      if (!Array.isArray(cache.lastMode1Rules) && Array.isArray(raw.lastWrittenRules) && raw.lastWrittenRules.length) {
        cache.lastMode1Rules = raw.lastWrittenRules;
      }
    } else {
      cache = base;
    }
  } catch (e) {
    cache = base;
  }
  return cache;
}

function save() {
  if (!cache) load();
  fs.mkdirSync(APP_DIR, { recursive: true });
  const tmp = STATE_FILE + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(cache, null, 2), 'utf8');
  fs.renameSync(tmp, STATE_FILE);
}

function get() {
  return load();
}

module.exports = { APP_DIR, STATE_FILE, get, save };

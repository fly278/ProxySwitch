'use strict';
const fs = require('fs');
const path = require('path');
const scanner = require('../src/lib/scanner');

(async () => {
  const dir = process.argv[2] || path.join(process.env.TEMP || '.', 'proxyswitch-capture-data');
  fs.mkdirSync(dir, { recursive: true });
  const apps = await scanner.scanApps();
  const state = {
    version: 1,
    exemptApps: [
      { exe: 'Douyin.exe', name: '抖音', path: 'C:\\Program Files\\Douyin\\Douyin.exe' },
      { exe: 'CloudMusic.exe', name: '网易云音乐', path: 'C:\\Program Files\\NetEase\\CloudMusic\\CloudMusic.exe' },
    ],
    domains: [
      { domain: 'douyin.com', enabled: true },
      { domain: 'bilibili.com', enabled: true },
      { domain: 'example.org', enabled: false },
    ],
    settings: { theme: 'light', lang: 'zh-CN' },
    routingMode: 'global',
    originalMode: 'global',
    applied: true,
    lastApplied: Date.now(),
    scanCache: { timestamp: Date.now(), apps },
    preservedMergeRules: null,
    lastWrittenRules: null,
  };
  fs.writeFileSync(path.join(dir, 'state.json'), JSON.stringify(state, null, 2), 'utf8');
  console.log('seeded', dir, 'apps:', apps.length);
})().catch((e) => { console.error(e); process.exit(1); });

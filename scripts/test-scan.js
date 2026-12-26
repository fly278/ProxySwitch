'use strict';
const scanner = require('../src/lib/scanner');

(async () => {
  const t0 = Date.now();
  const apps = await scanner.scanApps();
  console.log('scan took', Date.now() - t0, 'ms, apps:', apps.length);
  for (const a of apps) {
    console.log(`${a.running ? '*' : ' '} ${a.name} | ${a.exe} | ${a.path}`);
  }
})().catch((e) => { console.error('ERR', e); process.exit(1); });

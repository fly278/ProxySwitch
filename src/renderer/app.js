'use strict';

const $ = (sel) => document.querySelector(sel);
const $$ = (sel) => Array.from(document.querySelectorAll(sel));

const S = {
  data: { exemptApps: [], domains: [], settings: { theme: 'system', lang: 'zh-CN' }, routingMode: 'smart' },
  status: null,
  apps: [],
  tab: 'apps',
  filter: 'all',
  search: '',
  scanning: false,
  lang: 'zh-CN',
  theme: 'system',
};

const media = window.matchMedia('(prefers-color-scheme: dark)');

function routingModeOf(v) {
  return v === 'rule' || v === 'smart' ? v : 'global';
}

function t(key, vars) {
  const dict = window.I18N[S.lang] || window.I18N['zh-CN'];
  let s = dict[key] !== undefined ? dict[key] : window.I18N['zh-CN'][key];
  if (s === undefined) s = key;
  if (vars) {
    for (const [k, v] of Object.entries(vars)) s = s.split('{' + k + '}').join(String(v));
  }
  return s;
}

function escapeHtml(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

function hashHue(str) {
  let h = 0;
  for (let i = 0; i < str.length; i++) h = (h * 31 + str.charCodeAt(i)) >>> 0;
  return h % 360;
}

function isIPv4(s) {
  const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(s);
  return !!m && m.slice(1).every((x) => Number(x) >= 0 && Number(x) <= 255);
}

function rulePreview(domain) {
  if (isIPv4(domain)) return `IP-CIDR,${domain}/32,DIRECT,no-resolve`;
  return `DOMAIN-SUFFIX,${domain},DIRECT`;
}

function resolveTheme() {
  if (S.theme === 'dark') return 'dark';
  if (S.theme === 'light') return 'light';
  return media.matches ? 'dark' : 'light';
}

function applyTheme() {
  const resolved = resolveTheme();
  document.documentElement.dataset.theme = resolved;
  $$('#themeSwitch button').forEach((b) => b.classList.toggle('active', b.dataset.themeOpt === S.theme));
  const colors = resolved === 'dark'
    ? { color: '#151821', symbolColor: '#e9ecf3' }
    : { color: '#ffffff', symbolColor: '#1f2430' };
  if (window.api && window.api.setTitleBar) window.api.setTitleBar(colors).catch(() => {});
}

function applyLang() {
  document.documentElement.lang = S.lang;
  $$('[data-i18n]').forEach((el) => { el.textContent = t(el.dataset.i18n); });
  $('#langBtn').textContent = t('lang.switch');
  $('#searchInput').placeholder = t('apps.search');
  $('#domainInput').placeholder = t('sites.placeholder');
  $$('#themeSwitch button').forEach((b) => { b.title = t('theme.' + b.dataset.themeOpt); });
  render();
}

function toast(message, type = 'info') {
  const stack = $('#toastStack');
  const el = document.createElement('div');
  el.className = `toast ${type}`;
  const icons = {
    success: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6L9 17l-5-5"/></svg>',
    error: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M12 8v5M12 16.5v.5"/></svg>',
    info: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 7.5v.5"/></svg>',
  };
  el.innerHTML = `${icons[type] || icons.info}<span>${escapeHtml(message)}</span>`;
  stack.appendChild(el);
  setTimeout(() => {
    el.classList.add('leaving');
    setTimeout(() => el.remove(), 200);
  }, 2600);
}

function exemptSet() {
  return new Set((S.data.exemptApps || []).map((a) => String(a.exe || '').toLowerCase()));
}

function allApps() {
  const list = S.apps.slice();
  const known = new Set(list.map((a) => a.exe.toLowerCase()));
  for (const a of S.data.exemptApps || []) {
    const key = String(a.exe || '').toLowerCase();
    if (!key || known.has(key)) continue;
    known.add(key);
    list.push({ exe: a.exe, name: a.name || a.exe.replace(/\.exe$/i, ''), path: a.path || '', running: false, custom: true, icon: null });
  }
  return list;
}

function renderTitleStatus() {
  const pill = $('#titleStatus');
  const label = pill.querySelector('.label');
  const st = S.status;
  pill.classList.remove('ok', 'warn', 'err');
  if (!st) { label.textContent = '…'; return; }
  const routingMode = routingModeOf(st.routingMode || S.data.routingMode);
  const wantsRule = st.hasExemptions || routingMode !== 'global';
  if (!st.running) {
    if (st.autoDisabledProxy) {
      pill.classList.add('warn');
      label.textContent = t('status.directFallback');
    } else {
      pill.classList.add('err');
      label.textContent = t('status.notRunning');
    }
  } else if (wantsRule && st.applied) {
    pill.classList.add('ok');
    label.textContent = st.hasExemptions
      ? t('status.applied')
      : (routingMode === 'smart' ? t('status.smartApplied') : t('status.ruleApplied'));
  } else if (wantsRule && !st.applied) {
    pill.classList.add('warn');
    label.textContent = t('status.pending');
  } else {
    pill.classList.add('ok');
    label.textContent = t('status.running');
  }
}

function renderSidebar() {
  const st = S.status;
  const apps = allApps();
  const exemptCount = apps.filter((a) => exemptSet().has(a.exe.toLowerCase())).length;
  const siteCount = (S.data.domains || []).filter((d) => d.enabled).length;
  $('#navAppsCount').textContent = String(apps.length);
  $('#navSitesCount').textContent = String((S.data.domains || []).length);

  const dot = $('#clashDot');
  const stateText = $('#clashStateText');
  const meta = $('#clashMeta');
  const summary = $('#exemptSummary');
  dot.classList.remove('ok', 'warn', 'err');
  const routingMode = routingModeOf((st && st.routingMode) || S.data.routingMode);
  $$('#routingSwitch button').forEach((b) => b.classList.toggle('active', b.dataset.routing === routingMode));
  const hint = $('#routingHint');
  if (hint) hint.textContent = t('routing.' + routingMode + 'Hint');
  const autoBtn = $('#autoLaunchSwitch');
  if (autoBtn) {
    const on = !(S.data.settings && S.data.settings.autoLaunch === false);
    autoBtn.classList.toggle('on', on);
    autoBtn.setAttribute('aria-checked', String(on));
  }
  const trayBtn = $('#closeToTraySwitch');
  const trayOn = !(S.data.settings && S.data.settings.closeToTray === false);
  if (trayBtn) {
    trayBtn.classList.toggle('on', trayOn);
    trayBtn.setAttribute('aria-checked', String(trayOn));
  }
  const trayHint = $('#trayHint');
  if (trayHint) trayHint.textContent = t(trayOn ? 'tray.hint' : 'tray.hintOff');
  if (!st) {
    stateText.textContent = 'Clash Verge';
    meta.textContent = '';
    summary.textContent = '';
    return;
  }
  if (!st.running) {
    dot.classList.add(st.autoDisabledProxy ? 'warn' : 'err');
    stateText.textContent = t('status.notRunning');
    meta.textContent = st.autoDisabledProxy ? t('status.proxyGuardActive') : t('status.notRunningHint');
  } else {
    dot.classList.add('ok');
    stateText.textContent = t('status.running');
    let modeKey;
    if (st.mode === 'rule') {
      if (routingMode === 'rule') modeKey = st.hasExemptions ? 'status.modeRuleSubBypass' : 'status.modeRuleSub';
      else if (routingMode === 'smart') modeKey = 'status.modeRuleSmart';
      else modeKey = st.hasExemptions ? 'status.modeRuleBypass' : 'status.modeRule';
    } else if (st.mode === 'global') modeKey = 'status.modeGlobal';
    else if (st.mode === 'direct') modeKey = 'status.modeDirect';
    else modeKey = st.mode;
    const known = ['status.modeRule', 'status.modeRuleBypass', 'status.modeRuleSmart', 'status.modeRuleSubBypass', 'status.modeRuleSub', 'status.modeGlobal', 'status.modeDirect'];
    const modeText = known.includes(modeKey) ? t(modeKey) : modeKey;
    meta.textContent = `${t('status.mode')}: ${modeText} · ${t('status.tun')}: ${st.tun ? t('status.tunOn') : t('status.tunOff')}`;
  }
  if (exemptCount || siteCount) {
    summary.textContent = t('status.exemptSummary', { apps: exemptCount, sites: siteCount });
  } else {
    summary.textContent = t('status.noExempt');
  }
}

function appRow(app) {
  const exempt = exemptSet().has(app.exe.toLowerCase());
  const letter = (app.name || app.exe || '?').trim().charAt(0).toUpperCase();
  const hue = hashHue(app.exe || app.name || '?');
  const iconHtml = app.icon
    ? `<img src="${app.icon}" alt="" draggable="false">`
    : `<div class="letter" style="background:hsl(${hue} 58% 52%)">${escapeHtml(letter)}</div>`;
  const sub = app.path ? `${app.exe} · ${app.path}` : app.exe;
  return `<div class="app-row${exempt ? ' exempt' : ''}" data-exe="${escapeHtml(app.exe)}" title="${escapeHtml(app.path || app.exe)}">
    <div class="app-icon">${iconHtml}</div>
    <div class="app-info">
      <div class="app-name">${escapeHtml(app.name)}${app.running ? `<span class="badge-running">${t('apps.running')}</span>` : ''}</div>
      <div class="app-exe">${escapeHtml(sub)}</div>
    </div>
    <span class="state-pill ${exempt ? 'direct' : 'proxy'}">${exempt ? t('state.direct') : t('state.proxy')}</span>
    <button class="switch${exempt ? ' on' : ''}" role="switch" aria-checked="${exempt}" title="${escapeHtml(t('apps.toggleHint'))}"><span class="knob"></span></button>
  </div>`;
}

function renderApps() {
  const list = allApps();
  const ex = exemptSet();
  const q = S.search.trim().toLowerCase();
  const filtered = list.filter((a) => {
    if (S.filter === 'exempt' && !ex.has(a.exe.toLowerCase())) return false;
    if (S.filter === 'proxy' && ex.has(a.exe.toLowerCase())) return false;
    if (q && !(`${a.name} ${a.exe} ${a.path || ''}`.toLowerCase().includes(q))) return false;
    return true;
  });
  $('#countAll').textContent = String(list.length);
  $('#countExempt').textContent = String(list.filter((a) => ex.has(a.exe.toLowerCase())).length);
  $('#countProxy').textContent = String(list.filter((a) => !ex.has(a.exe.toLowerCase())).length);

  const wrap = $('#appsList');
  if (!filtered.length) {
    wrap.innerHTML = `<div class="empty">
      <div class="empty-icon"><svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/></svg></div>
      <div class="empty-title">${escapeHtml(t('apps.empty'))}</div>
      <div class="empty-hint">${escapeHtml(t('apps.emptyHint'))}</div>
    </div>`;
    return;
  }
  wrap.innerHTML = filtered.map(appRow).join('');
}

function siteRow(d) {
  const on = !!d.enabled;
  return `<div class="site-row${on ? ' exempt' : ''}" data-domain="${escapeHtml(d.domain)}">
    <div class="site-icon"><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M3 12h18"/><path d="M12 3a14 14 0 010 18M12 3a14 14 0 000 18"/></svg></div>
    <div class="site-info">
      <div class="site-domain">${escapeHtml(d.domain)}</div>
      <div class="site-rule">${escapeHtml(rulePreview(d.domain))}</div>
    </div>
    <span class="state-pill ${on ? 'direct' : 'proxy'}">${on ? t('state.direct') : t('state.proxy')}</span>
    <button class="switch${on ? ' on' : ''}" role="switch" aria-checked="${on}" title="${escapeHtml(t('apps.toggleHint'))}"><span class="knob"></span></button>
    <button class="icon-btn" data-action="remove" title="${escapeHtml(t('sites.remove'))}"><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18"/><path d="M8 6V4h8v2"/><path d="M19 6l-1 14H6L5 6"/><path d="M10 11v5M14 11v5"/></svg></button>
  </div>`;
}

function renderSites() {
  const wrap = $('#sitesList');
  const domains = S.data.domains || [];
  if (!domains.length) {
    wrap.innerHTML = `<div class="empty">
      <div class="empty-icon"><svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M3 12h18"/><path d="M12 3a14 14 0 010 18M12 3a14 14 0 000 18"/></svg></div>
      <div class="empty-title">${escapeHtml(t('sites.empty'))}</div>
      <div class="empty-hint">${escapeHtml(t('sites.emptyHint'))}</div>
    </div>`;
    return;
  }
  wrap.innerHTML = domains.map(siteRow).join('');
}

function render() {
  renderTitleStatus();
  renderSidebar();
  renderApps();
  renderSites();
  $$('.nav-item').forEach((b) => b.classList.toggle('active', b.dataset.tab === S.tab));
  $('#panel-apps').classList.toggle('hidden', S.tab !== 'apps');
  $('#panel-sites').classList.toggle('hidden', S.tab !== 'sites');
  $$('#filterChips .chip').forEach((c) => c.classList.toggle('active', c.dataset.filter === S.filter));
}

function applyServerState(res) {
  if (res && res.state) S.data = res.state;
  if (res && res.status) S.status = res.status;
}

async function toggleApp(exe) {
  const app = allApps().find((a) => a.exe.toLowerCase() === exe.toLowerCase());
  if (!app) return;
  const exempt = !exemptSet().has(exe.toLowerCase());
  const res = await window.api.setExempt({ exe: app.exe, name: app.name, path: app.path, exempt });
  applyServerState(res);
  render();
  if (exempt && res && Array.isArray(res.related) && res.related.length) {
    toast(t('apps.relatedAdded', { count: res.related.length }), 'info');
  }
}

async function pickExe() {
  const btn = $('#pickExeBtn');
  if (btn.disabled) return;
  btn.disabled = true;
  try {
    const res = await window.api.pickExe();
    if (!res || res.canceled) return;
    if (res.ok) {
      applyServerState(res);
      if (Array.isArray(res.apps)) S.apps = res.apps;
      render();
      if (res.added.length === 1) {
        toast(t('apps.customAdded', { name: res.added[0].name || res.added[0].exe }), 'success');
      } else {
        toast(t('apps.customAddedMany', { count: res.added.length }), 'success');
      }
    }
  } catch (e) {
    toast(String(e && e.message ? e.message : e), 'error');
  } finally {
    btn.disabled = false;
  }
}

async function addDomain() {
  const input = $('#domainInput');
  const val = input.value.trim();
  if (!val) return;
  const res = await window.api.addDomain({ input: val });
  if (res.ok) {
    input.value = '';
    applyServerState(res);
    render();
    const added = (res.state.domains || []).slice(-1)[0];
    toast(t('sites.added', { domain: added ? added.domain : val }), 'success');
  } else if (res.error === 'exists') {
    toast(t('sites.exists'), 'info');
  } else {
    toast(t('sites.invalid'), 'error');
  }
}

async function refreshScan() {
  if (S.scanning) return;
  S.scanning = true;
  const btn = $('#refreshBtn');
  btn.disabled = true;
  const label = btn.querySelector('span');
  const old = label.textContent;
  label.textContent = t('apps.scanning');
  try {
    const res = await window.api.scan();
    S.apps = res.apps || [];
    render();
  } catch (e) {
    toast(String(e && e.message ? e.message : e), 'error');
  } finally {
    S.scanning = false;
    btn.disabled = false;
    label.textContent = old;
  }
}

function switchTab(tab) {
  S.tab = tab;
  render();
}

function bindEvents() {
  $$('.nav-item').forEach((b) => b.addEventListener('click', () => switchTab(b.dataset.tab)));

  $('#themeSwitch').addEventListener('click', async (e) => {
    const btn = e.target.closest('button[data-theme-opt]');
    if (!btn) return;
    S.theme = btn.dataset.themeOpt;
    applyTheme();
    await window.api.setSettings({ theme: S.theme });
  });

  $('#langBtn').addEventListener('click', async () => {
    S.lang = S.lang === 'zh-CN' ? 'en' : 'zh-CN';
    applyLang();
    await window.api.setSettings({ lang: S.lang });
  });

  $('#routingSwitch').addEventListener('click', async (e) => {
    const btn = e.target.closest('button[data-routing]');
    if (!btn) return;
    const mode = btn.dataset.routing;
    if (routingModeOf(S.data.routingMode) === mode) return;
    const res = await window.api.setRoutingMode({ mode });
    applyServerState(res);
    render();
    if (res.ok) toast(t('toast.routingChanged', { mode: t('routing.' + mode) }), 'success');
    else if (res.reason === 'clash-not-running') toast(t('toast.savedOffline'), 'info');
    else toast(t('toast.failed', { msg: res.reason || '' }), 'error');
  });

  $('#autoLaunchSwitch').addEventListener('click', async () => {
    const cur = !(S.data.settings && S.data.settings.autoLaunch === false);
    const next = !cur;
    const res = await window.api.setSettings({ autoLaunch: next });
    if (res && res.state) S.data = res.state;
    else if (S.data.settings) S.data.settings.autoLaunch = next;
    renderSidebar();
    toast(t(next ? 'toast.autoLaunchOn' : 'toast.autoLaunchOff'), next ? 'success' : 'info');
  });

  $('#closeToTraySwitch').addEventListener('click', async () => {
    const cur = !(S.data.settings && S.data.settings.closeToTray === false);
    const next = !cur;
    const res = await window.api.setSettings({ closeToTray: next });
    if (res && res.state) S.data = res.state;
    else if (S.data.settings) S.data.settings.closeToTray = next;
    renderSidebar();
    toast(t(next ? 'toast.closeToTrayOn' : 'toast.closeToTrayOff'), next ? 'success' : 'info');
  });

  $('#filterChips').addEventListener('click', (e) => {
    const chip = e.target.closest('.chip');
    if (!chip) return;
    S.filter = chip.dataset.filter;
    render();
  });

  $('#searchInput').addEventListener('input', (e) => {
    S.search = e.target.value;
    renderApps();
  });

  $('#appsList').addEventListener('click', (e) => {
    const row = e.target.closest('.app-row');
    if (!row) return;
    toggleApp(row.dataset.exe);
  });

  $('#sitesList').addEventListener('click', async (e) => {
    const row = e.target.closest('.site-row');
    if (!row) return;
    const domain = row.dataset.domain;
    const item = (S.data.domains || []).find((d) => d.domain === domain);
    if (!item) return;
    if (e.target.closest('[data-action="remove"]')) {
      const res = await window.api.removeDomain({ domain });
      applyServerState(res);
      render();
      toast(t('sites.removed', { domain }), 'info');
      return;
    }
    const res = await window.api.setDomainEnabled({ domain, enabled: !item.enabled });
    applyServerState(res);
    render();
  });

  $('#refreshBtn').addEventListener('click', refreshScan);
  $('#pickExeBtn').addEventListener('click', pickExe);
  $('#domainAddBtn').addEventListener('click', addDomain);
  $('#domainInput').addEventListener('keydown', (e) => { if (e.key === 'Enter') addDomain(); });

  $('#reapplyBtn').addEventListener('click', async () => {
    const btn = $('#reapplyBtn');
    btn.disabled = true;
    try {
      const res = await window.api.reapply();
      applyServerState(res);
      render();
      if (res.ok) toast(t('status.reapplied'), 'success');
      else if (res.reason === 'clash-not-running') toast(t('status.notRunningHint'), 'info');
      else toast(t('toast.failed', { msg: res.reason || '' }), 'error');
    } finally {
      btn.disabled = false;
    }
  });

  if (window.api && window.api.onStatus) {
    window.api.onStatus((status) => {
      const wasGuard = !!(S.status && S.status.autoDisabledProxy);
      S.status = status;
      if (status && status.autoDisabledProxy && !wasGuard) toast(t('toast.proxyGuard'), 'info');
      renderTitleStatus();
      renderSidebar();
    });
  }
  if (window.api && window.api.onApplyResult) {
    window.api.onApplyResult((res) => {
      if (res.ok) return;
      if (res.reason === 'clash-not-running') toast(t('toast.savedOffline'), 'info');
      else toast(t('toast.failed', { msg: res.reason || '' }), 'error');
    });
  }
}

async function init() {
  bindEvents();
  try {
    const res = await window.api.getState();
    applyServerState(res);
    S.apps = res.apps || [];
    S.theme = (S.data.settings && S.data.settings.theme) || 'system';
    S.lang = (S.data.settings && S.data.settings.lang) || 'zh-CN';
    applyTheme();
    applyLang();
    const stale = !res.scanTime || Date.now() - res.scanTime > 12 * 3600 * 1000;
    if (stale || !S.apps.length) {
      refreshScan();
    }
  } catch (e) {
    applyTheme();
    applyLang();
    toast(String(e && e.message ? e.message : e), 'error');
  }
}

window.__capture = {
  setTheme(theme) { S.theme = theme; applyTheme(); },
  setLang(lang) { S.lang = lang; applyLang(); },
  setTab(tab) { switchTab(tab); },
};

document.addEventListener('DOMContentLoaded', init);

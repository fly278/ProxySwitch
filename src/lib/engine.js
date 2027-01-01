'use strict';

const store = require('./store');
const clash = require('./clash');

function createEngine({ onStatus, onApplyResult, disabled = false } = {}) {
  let applyTimer = null;
  let lastStatusJson = '';
  let queue = Promise.resolve();
  let busy = false;
  let clashDownTicks = 0;
  let clashUpTicks = 0;
  let lastProxyCheck = 0;

  // 防断网保护：Clash Verge 未运行但 Windows 系统代理仍指向 Clash 本地端口时，自动关闭失效的系统代理；
  // Clash Verge 重新运行后由它自己恢复系统代理，若等待几个心跳后仍未恢复且 Clash Verge 开启了系统代理，则由本程序恢复。
  async function guardSystemProxy(state, st) {
    if (st.running) {
      clashDownTicks = 0;
      if (!state.autoDisabledProxy) {
        clashUpTicks = 0;
        return;
      }
      clashUpTicks++;
      const proxy = await clash.readSystemProxy();
      if (!proxy) return;
      if (proxy.enable) {
        state.autoDisabledProxy = null;
        clashUpTicks = 0;
        store.save();
        return;
      }
      if (clashUpTicks < 2) return;
      if (clash.readVergeEnableSystemProxy()) {
        await clash.setSystemProxyEnabled(true, state.autoDisabledProxy);
      }
      state.autoDisabledProxy = null;
      clashUpTicks = 0;
      store.save();
      return;
    }
    clashUpTicks = 0;
    if (state.autoDisabledProxy) return;
    clashDownTicks++;
    if (clashDownTicks < 2) return;
    const now = Date.now();
    if (now - lastProxyCheck < 4000) return;
    lastProxyCheck = now;
    const proxy = await clash.readSystemProxy();
    if (!proxy || !proxy.enable) return;
    if (!clash.isClashProxyServer(proxy.server, clash.getMixedPort())) return;
    const ok = await clash.setSystemProxyEnabled(false);
    if (!ok) return;
    state.autoDisabledProxy = { server: proxy.server, override: proxy.override || '', time: now };
    store.save();
  }

  function enqueue(fn) {
    const run = queue.then(fn, fn);
    queue = run.then(() => {}, () => {});
    return run;
  }

  async function computeStatus(pre) {
    const state = store.get();
    const st = pre || (await clash.getStatus());
    const routingMode = clash.routingModeOf(state);
    const top = clash.expectedTopRules(state);
    const hasEx = clash.buildExemptionRules(state).length > 0;
    const rulesOk = top.length ? clash.rulesApplied(st.rules, top) && st.rules.length >= clash.expectedRuleCount(state) : true;
    const wantsRule = routingMode === 'rule' || routingMode === 'smart' || hasEx;
    return {
      running: st.running,
      mode: st.mode,
      tun: st.tun,
      routingMode,
      hasExemptions: hasEx,
      rulesOk,
      applied: st.running && wantsRule && st.mode === 'rule' && rulesOk,
      autoDisabledProxy: !!state.autoDisabledProxy,
      clashDir: clash.clashDirExists(),
      lastApplied: state.lastApplied,
      exemptCount: (state.exemptApps || []).length,
      domainCount: (state.domains || []).filter((d) => d && d.enabled).length,
    };
  }

  function pushStatus(status) {
    const json = JSON.stringify(status);
    if (json === lastStatusJson) return;
    lastStatusJson = json;
    if (onStatus) onStatus(status);
  }

  async function doApply() {
    if (disabled) return { ok: true, status: await computeStatus() };
    const state = store.get();
    const routingMode = clash.routingModeOf(state);
    const ex = clash.buildExemptionRules(state);
    const hasEx = ex.length > 0;
    const st = await clash.getStatus();
    if (!st.running) {
      await guardSystemProxy(state, st);
      const status = await computeStatus(st);
      pushStatus(status);
      return { ok: false, reason: 'clash-not-running', status };
    }
    try {
      if (!state.originalMode) state.originalMode = st.mode;
      clash.ensureBackup();
      const prevMergeRules = state.lastWrittenRules;
      if (routingMode === 'global') {
        if (hasEx) {
          clash.writeMergeRules(state);
          store.save();
          await clash.applyRuntime(state, prevMergeRules);
          state.applied = true;
        } else {
          if (state.applied || (state.lastWrittenRules && state.lastWrittenRules.length)) {
            clash.writeMergeRules(state);
          }
          if (state.applied) {
            const orig = state.originalMode || 'global';
            if (orig === 'rule') {
              await clash.restoreRuntimeFromBackup();
            } else {
              await clash.patchMode(orig);
            }
          }
          state.applied = false;
        }
      } else if (routingMode === 'smart') {
        clash.writeMergeRules(state);
        store.save();
        await clash.applyRuntime(state, prevMergeRules);
        state.applied = true;
      } else {
        clash.writeMergeRules(state);
        store.save();
        await clash.applyRuntime(state, prevMergeRules || state.lastMode1Rules);
        state.applied = true;
      }
      state.lastApplied = Date.now();
      store.save();
      const status = await computeStatus();
      pushStatus(status);
      return { ok: true, status };
    } catch (e) {
      const status = await computeStatus();
      pushStatus(status);
      return { ok: false, reason: e.message, status };
    }
  }

  function applyNow() {
    return enqueue(async () => {
      busy = true;
      try {
        return await doApply();
      } finally {
        busy = false;
      }
    });
  }

  function scheduleApply() {
    if (disabled) return;
    if (applyTimer) clearTimeout(applyTimer);
    applyTimer = setTimeout(() => {
      applyTimer = null;
      enqueue(async () => {
        busy = true;
        try {
          const res = await doApply();
          if (onApplyResult) onApplyResult({ ok: res.ok, reason: res.reason || '' });
        } finally {
          busy = false;
        }
      });
    }, 250);
  }

  async function doTick() {
    const state = store.get();
    const routingMode = clash.routingModeOf(state);
    const top = clash.expectedTopRules(state);
    const hasEx = clash.buildExemptionRules(state).length > 0;
    const wantsRule = routingMode === 'rule' || routingMode === 'smart' || hasEx;
    const st = await clash.getStatus();
    await guardSystemProxy(state, st);
    if (st.running && wantsRule) {
      try {
        if (!clash.mergeFileMatches(state)) {
          clash.writeMergeRules(state);
          store.save();
        }
        if (st.mode !== 'rule') {
          await clash.patchMode('rule');
        }
        if (top.length && !(clash.rulesApplied(st.rules, top) && st.rules.length >= clash.expectedRuleCount(state))) {
          await clash.applyRuntime(state, state.lastMode1Rules);
          state.lastApplied = Date.now();
          store.save();
        }
      } catch (e) {
        // transient error while Clash Verge restarts; retry next tick
      }
    }
    const status = await computeStatus();
    pushStatus(status);
    return status;
  }

  function tick() {
    if (disabled || busy) return Promise.resolve(null);
    return enqueue(async () => {
      if (busy) return null;
      busy = true;
      try {
        return await doTick();
      } finally {
        busy = false;
      }
    });
  }

  return { computeStatus, applyNow, scheduleApply, tick, pushStatus };
}

module.exports = { createEngine };

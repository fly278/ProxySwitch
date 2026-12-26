'use strict';

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('api', {
  getState: () => ipcRenderer.invoke('app:getState'),
  scan: () => ipcRenderer.invoke('app:scan'),
  setExempt: (payload) => ipcRenderer.invoke('app:setExempt', payload),
  pickExe: () => ipcRenderer.invoke('app:pickExe'),
  addDomain: (payload) => ipcRenderer.invoke('domain:add', payload),
  removeDomain: (payload) => ipcRenderer.invoke('domain:remove', payload),
  setDomainEnabled: (payload) => ipcRenderer.invoke('domain:setEnabled', payload),
  setSettings: (payload) => ipcRenderer.invoke('settings:set', payload),
  setRoutingMode: (payload) => ipcRenderer.invoke('routing:setMode', payload),
  reapply: () => ipcRenderer.invoke('clash:reapply'),
  setTitleBar: (payload) => ipcRenderer.invoke('window:setTitleBar', payload),
  onStatus: (cb) => {
    const listener = (_e, status) => cb(status);
    ipcRenderer.on('status:update', listener);
    return () => ipcRenderer.removeListener('status:update', listener);
  },
  onApplyResult: (cb) => {
    const listener = (_e, res) => cb(res);
    ipcRenderer.on('apply:result', listener);
    return () => ipcRenderer.removeListener('apply:result', listener);
  },
});

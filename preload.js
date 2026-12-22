'use strict';
// Douglas Desk — ponte da janela do editor: só os canais listados aqui chegam ao processo principal.
const { contextBridge, ipcRenderer } = require('electron');

const INVOKE = new Set([
  'win:minimize', 'win:maximize', 'win:close', 'app:info', 'state:get', 'config:get', 'profiles:save', 'profile:activate', 'settings:set',
  'action:test', 'log:get', 'phone:open', 'app:install', 'power:toggle', 'adb:restart', 'adb:download', 'adb:pair', 'adb:connect', 'lan:info', 'lan:newkey',
  'pin:set', 'obs:password', 'obs:test', 'obs:scenes', 'obs:inputs', 'pick:app', 'pick:image', 'pick:sound', 'icon:favicon',
  'config:export', 'config:import', 'open:external', 'open:data', 'weather:search', 'weather:get', 'weather:refresh', 'audio:want'
]);
const EVENTS = new Set(['ev:adb', 'ev:clients', 'ev:log', 'ev:obs', 'ev:power', 'ev:press', 'ev:profile', 'ev:config', 'ev:sound', 'ev:weather', 'ev:audio', 'win:max']);

contextBridge.exposeInMainWorld('dd', {
  invoke: (ch, ...args) => (INVOKE.has(ch) ? ipcRenderer.invoke(ch, ...args) : Promise.reject(new Error('canal não permitido: ' + ch))),
  // bandas do visualizador (até ~25 por segundo; envio sem resposta)
  audio: (bands) => { if (Array.isArray(bands)) ipcRenderer.send('audio:bands', bands.slice(0, 64)); },
  on: (ch, fn) => { if (!EVENTS.has(ch)) return () => {}; const f = (_e, d) => fn(d); ipcRenderer.on(ch, f); return () => ipcRenderer.removeListener(ch, f); }
});

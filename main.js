'use strict';
// Douglas Desk — processo principal do Electron: janela do editor, bandeja e ponte segura (IPC) com o núcleo.
const path = require('path');
const fs = require('fs');
const { app, BrowserWindow, Tray, Menu, ipcMain, dialog, shell, nativeImage, safeStorage, powerMonitor, net, session, desktopCapturer } = require('electron');
const QRCode = require('qrcode');
const pkg = require('./package.json');
const { Desk } = require('./src/core/desk');
const { Secrets } = require('./src/core/secrets');
const { downloadPlatformTools } = require('./src/core/adb');
const { SYSTEM_LABELS } = require('./src/core/actions/engine');
const S = require('./src/core/schema');

const DEV = process.argv.includes('--dev');
const asset = (n) => path.join(__dirname, 'assets', n);

if (!app.requestSingleInstanceLock()) { app.quit(); } else { boot(); }

function boot() {
  app.setAppUserModelId('com.douglaslopes.desk');
  let win = null; let tray = null; let quitting = false; let desk = null;
  const userData = () => app.getPath('userData');

  const send = (ch, data) => { if (win && !win.isDestroyed()) win.webContents.send(ch, data); };

  function showWindow() {
    if (!win) return createWindow(true);
    if (win.isMinimized()) win.restore();
    win.show(); win.focus();
  }

  function createWindow(show) {
    win = new BrowserWindow({
      width: 1280, height: 800, minWidth: 1040, minHeight: 660, show: false, frame: false, backgroundColor: '#0B0B12',
      title: 'Douglas Desk', icon: asset('icon.png'),
      webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true, spellcheck: false, backgroundThrottling: false }
    });
    win.removeMenu();
    win.loadFile(path.join(__dirname, 'renderer', 'index.html'));
    win.once('ready-to-show', () => { if (show) win.show(); if (DEV) win.webContents.openDevTools({ mode: 'detach' }); });
    win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    win.webContents.on('will-navigate', (e) => e.preventDefault());
    win.on('maximize', () => send('win:max', true)); win.on('unmaximize', () => send('win:max', false));
    win.on('close', (e) => { if (!quitting && desk.store.settings().closeToTray) { e.preventDefault(); win.hide(); } });
    win.on('closed', () => { win = null; });
  }

  function applyAutoStart(on) {
    if (!app.isPackaged) return;
    try { app.setLoginItemSettings({ openAtLogin: !!on, path: process.execPath, args: ['--hidden'] }); } catch (_) { /* */ }
  }

  function buildTray() {
    tray = new Tray(nativeImage.createFromPath(asset('tray.png')));
    tray.setToolTip('Douglas Desk');
    const rebuild = () => {
      const pw = desk.powerState(); const cfg = desk.store.get();
      tray.setContextMenu(Menu.buildFromTemplate([
        { label: 'Abrir Douglas Desk', click: showWindow },
        { label: 'Abrir painel no celular', click: () => desk.sendToPhone(), enabled: !pw.off },
        { label: pw.closing ? 'Cancelar desligamento' : pw.off ? 'Ligar painel' : 'Desligar painel', click: () => desk.togglePower() },
        { type: 'separator' },
        { label: 'Perfil', submenu: cfg.profiles.map((p) => ({ label: p.name, type: 'radio', checked: p.id === cfg.activeProfile, click: () => desk.setProfile(p.id, true) })) },
        { label: 'Iniciar com o sistema', type: 'checkbox', checked: cfg.settings.autoStart, click: (i) => { desk.store.setSettings({ autoStart: i.checked }); applyAutoStart(i.checked); } },
        { type: 'separator' },
        { label: 'Sair', click: () => { quitting = true; app.quit(); } }
      ]));
    };
    rebuild();
    desk.on('config', rebuild); desk.on('power', rebuild);
    tray.on('click', showWindow);
  }

  // ---------- arquivos escolhidos no PC ----------
  async function describeApp(p) {
    if (typeof p !== 'string' || !p || !fs.existsSync(p)) return null;
    let iconSrc = p; const name = path.basename(p, path.extname(p));
    if (/\.lnk$/i.test(p) && process.platform === 'win32') { try { const d = shell.readShortcutLink(p); if (d.icon && fs.existsSync(d.icon)) iconSrc = d.icon; else if (d.target && fs.existsSync(d.target)) iconSrc = d.target; } catch (_) { /* */ } }
    let icon = '';
    try { icon = (await app.getFileIcon(iconSrc, { size: 'large' })).toDataURL(); } catch (_) { /* */ }
    return { path: p, name, icon };
  }
  function imageToDataUrl(file, size) {
    const img = nativeImage.createFromPath(file);
    if (img.isEmpty()) return null;
    const { width, height } = img.getSize(); const k = Math.min(1, size / Math.max(width, height));
    return img.resize({ width: Math.round(width * k), height: Math.round(height * k), quality: 'best' }).toDataURL();
  }

  function wireIpc() {
    const winOf = (e) => BrowserWindow.fromWebContents(e.sender) || undefined;
    const h = (ch, fn) => ipcMain.handle(ch, async (e, ...a) => { try { return await fn(e, ...a); } catch (err) { return { ok: false, error: String((err && err.message) || err) }; } });

    h('win:minimize', (e) => winOf(e) && winOf(e).minimize());
    h('win:maximize', (e) => { const w = winOf(e); if (w) (w.isMaximized() ? w.unmaximize() : w.maximize()); });
    h('win:close', (e) => winOf(e) && winOf(e).close());

    h('app:info', () => ({ version: pkg.version, platform: process.platform, packaged: app.isPackaged, systemLabels: SYSTEM_LABELS, schema: { actions: S.ACTION_TYPES, media: S.MEDIA_KEYS, obs: S.OBS_CMDS, tiles: S.TILE_TYPES, themes: S.THEMES, styles: S.BUTTON_STYLES, shapes: S.SHAPES, binds: S.STATE_BINDS } }));
    h('state:get', () => desk.state());
    h('config:get', () => desk.store.get());
    h('profiles:save', (e, profiles, active) => { desk.store.setProfiles(profiles, active); return { ok: true, config: desk.store.get() }; });
    h('profile:activate', (e, id) => desk.setProfile(id, true));
    h('settings:set', (e, patch) => {
      const cfg = desk.store.setSettings(patch && typeof patch === 'object' ? patch : {});
      if (patch && 'autoStart' in patch) applyAutoStart(cfg.settings.autoStart);
      return cfg.settings;
    });
    h('action:test', (e, action) => desk.actions.run(S.sanitizeAction(action), { key: 'test' }));
    h('log:get', () => desk.log.slice());

    h('phone:open', (e, serial) => desk.sendToPhone(serial));
    h('weather:search', async (e, q) => { try { return { ok: true, results: await desk.weather.search(String(q || '')) }; } catch (err) { return { ok: false, error: 'Sem conexão com o serviço de clima' }; } });
    h('weather:get', () => desk.weather.snapshot());
    h('weather:refresh', () => desk.weather.refresh());
    h('audio:want', () => ({ on: desk.audioWanted, supported: process.platform === 'win32' }));
    h('app:install', (e, serial) => desk.installApp(serial ? String(serial) : ''));
    h('power:toggle', () => desk.togglePower());
    h('adb:restart', async () => { await desk.adb.restartServer(); return desk.adb.snapshot(); });
    h('adb:download', async () => {
      const exe = await downloadPlatformTools(path.join(userData(), 'tools'), { fetchFn: (u) => net.fetch(u) });
      desk.adb.path = ''; desk.adb.candidates.push(exe); await desk.adb.poll(); return { ok: true, path: exe };
    });
    h('adb:pair', (e, hostPort, code) => desk.adb.pair(String(hostPort || ''), String(code || '')));
    h('adb:connect', (e, hostPort) => desk.adb.connect(String(hostPort || '')));

    h('lan:info', async () => {
      const urls = desk.lanUrls(); const s = desk.store.settings();
      const opts = { margin: 1, width: 320, color: { dark: '#0B0B12', light: '#FFFFFF' } };
      const on = s.lanEnabled && urls[0];
      const qr = on ? await QRCode.toDataURL(urls[0].url, opts) : '';
      const pair = on ? desk.appPairUrl() : '';
      const apkUrl = on && desk.apk() ? new URL(urls[0].url).origin + '/app.apk' : '';
      return { enabled: s.lanEnabled, urls, qr, pcName: desk.pcName, appQr: pair ? await QRCode.toDataURL(pair, Object.assign({}, opts, { errorCorrectionLevel: 'M' })) : '', apkUrl, apkQr: apkUrl ? await QRCode.toDataURL(apkUrl, opts) : '' };
    });
    h('lan:newkey', () => { desk.store.setSettings({ lanKey: '' }); return { ok: true }; });   // chave vazia = gera outra (e derruba quem estava conectado)

    h('pin:set', (e, p) => { p = String(p || ''); if (p && !/^\d{4,8}$/.test(p)) return { ok: false, error: 'Use de 4 a 8 números' }; return desk.pin.set(p) ? { ok: true } : { ok: false, error: 'O cofre de senhas do sistema não está disponível' }; });
    h('obs:password', (e, v) => (desk.secrets.set('obs', 'password', String(v || '').slice(0, 200)) ? { ok: true } : { ok: false, error: 'O cofre de senhas do sistema não está disponível' }));
    h('obs:test', async () => { desk.obs.close(); const r = await desk.obs.request('GetVersion'); if (!desk.server.clientCount) setTimeout(() => desk._syncServices(), 3000); return r.ok ? { ok: true, version: r.data.obsVersion, ws: r.data.obsWebSocketVersion } : r; });
    h('obs:scenes', async () => { const r = await desk.obs.request('GetSceneList'); return r.ok ? { ok: true, scenes: (r.data.scenes || []).map((s) => s.sceneName).reverse() } : r; });
    h('obs:inputs', async () => { const r = await desk.obs.request('GetInputList'); return r.ok ? { ok: true, inputs: (r.data.inputs || []).map((s) => s.inputName) } : r; });

    h('pick:app', async (e) => {
      const r = await dialog.showOpenDialog(winOf(e), { title: 'Escolha o programa ou atalho', properties: ['openFile'], filters: [{ name: 'Programas e atalhos', extensions: process.platform === 'win32' ? ['exe', 'lnk', 'bat', 'cmd', 'url'] : ['*'] }, { name: 'Todos', extensions: ['*'] }] });
      return r.canceled || !r.filePaths[0] ? null : describeApp(r.filePaths[0]);
    });
    h('pick:image', async (e) => {
      const r = await dialog.showOpenDialog(winOf(e), { title: 'Escolha a imagem do botão', properties: ['openFile'], filters: [{ name: 'Imagens', extensions: ['png', 'jpg', 'jpeg', 'webp', 'gif', 'ico', 'bmp'] }] });
      return r.canceled || !r.filePaths[0] ? null : imageToDataUrl(r.filePaths[0], 256);
    });
    h('pick:sound', async (e) => {
      const r = await dialog.showOpenDialog(winOf(e), { title: 'Escolha o som', properties: ['openFile'], filters: [{ name: 'Áudio', extensions: ['mp3', 'wav', 'ogg', 'm4a', 'wma', 'aac'] }] });
      return r.canceled || !r.filePaths[0] ? null : r.filePaths[0];
    });
    h('icon:favicon', async (e, url) => {
      const u = new URL(/^https?:/i.test(url) ? url : 'https://' + url);
      const r = await net.fetch('https://www.google.com/s2/favicons?domain=' + encodeURIComponent(u.hostname) + '&sz=128');
      if (!r.ok) return null; const buf = Buffer.from(await r.arrayBuffer());
      return buf.length > 100 && buf.length < 200 * 1024 ? 'data:image/png;base64,' + buf.toString('base64') : null;
    });

    h('config:export', async (e) => {
      const r = await dialog.showSaveDialog(winOf(e), { title: 'Exportar configuração', defaultPath: 'douglas-desk.json', filters: [{ name: 'JSON', extensions: ['json'] }] });
      if (r.canceled || !r.filePath) return { ok: false };
      const c = desk.store.get();
      fs.writeFileSync(r.filePath, JSON.stringify({ app: 'douglas-desk', version: c.version, profiles: c.profiles, settings: Object.assign({}, c.settings, { lanKey: undefined }) }, null, 2));
      return { ok: true, path: r.filePath };
    });
    h('config:import', async (e, mode) => {
      const r = await dialog.showOpenDialog(winOf(e), { title: 'Importar configuração', properties: ['openFile'], filters: [{ name: 'JSON', extensions: ['json'] }] });
      if (r.canceled || !r.filePaths[0]) return { ok: false };
      const raw = JSON.parse(fs.readFileSync(r.filePaths[0], 'utf8'));
      const incoming = S.sanitizeConfig(raw);
      const cur = desk.store.get();
      if (mode === 'merge') {
        // junta como perfis novos (ids trocados para não colidir)
        const added = incoming.profiles.map((p) => Object.assign({}, p, { id: S.uid('pr'), name: p.name + ' (importado)' }));
        desk.store.setProfiles(cur.profiles.concat(added).slice(0, 24));
      } else desk.store.replace(Object.assign({}, cur, { profiles: incoming.profiles, activeProfile: incoming.activeProfile }));
      return { ok: true, config: desk.store.get() };
    });
    h('open:external', (e, url) => { const u = new URL(url); if (u.protocol === 'https:') shell.openExternal(u.href); });
    h('open:data', () => shell.openPath(userData()));
  }

  app.on('second-instance', () => showWindow());
  app.on('window-all-closed', () => { /* continua na bandeja */ });
  app.on('before-quit', () => { quitting = true; });
  app.on('will-quit', (e) => { if (desk && !desk._stopped) { e.preventDefault(); desk._stopped = true; desk.stop().finally(() => app.quit()); } });

  app.whenReady().then(async () => {
    const secrets = new Secrets({ file: path.join(userData(), 'secrets.json'), safeStorage });
    desk = new Desk({
      dataDir: userData(), shell, secrets, version: pkg.version,
      apkPath: [path.join(process.resourcesPath || '', 'android', 'DouglasDesk.apk'), path.join(__dirname, 'android-dist', 'DouglasDesk.apk')].find((f) => fs.existsSync(f)) || '',
      selfProcess: path.basename(process.execPath).toLowerCase(),
      fetchFn: (u, o) => net.fetch(u, o),
      // capa do que está tocando -> JPEG pequeno (o Windows às vezes entrega BMP de 1 MB)
      encodeImage: (buf, decodeBmp) => {
        const bmp = decodeBmp(buf);
        let img = bmp ? nativeImage.createFromBitmap(bmp.bgra, { width: bmp.width, height: bmp.height }) : nativeImage.createFromBuffer(buf);
        if (img.isEmpty()) return null;
        if (img.getSize().width > 512) img = img.resize({ width: 512, quality: 'good' });
        return img.toJPEG(85);
      },
      adbCandidates: [
        path.join(process.resourcesPath || '', 'platform-tools', process.platform === 'win32' ? 'adb.exe' : 'adb'),
        path.join(__dirname, 'vendor', 'platform-tools', process.platform === 'win32' ? 'adb.exe' : 'adb'),
        path.join(userData(), 'tools', 'platform-tools', process.platform === 'win32' ? 'adb.exe' : 'adb')
      ]
    });
    wireIpc();
    await desk.start();
    applyAutoStart(desk.store.settings().autoStart);
    for (const ev of ['adb', 'clients', 'log', 'obs', 'power', 'press']) desk.on(ev, (d) => send('ev:' + ev, ev === 'press' ? { label: d.button.label, ok: d.result.ok, error: d.result.error, device: d.device } : d));
    desk.on('profile', (id, fg) => send('ev:profile', { id, fg }));
    desk.on('config', (what) => send('ev:config', what));
    desk.on('sound', (s) => send('ev:sound', { url: require('url').pathToFileURL(s.file).href, vol: s.vol }));
    desk.on('weather', (w) => send('ev:weather', w));
    // visualizador de áudio: a janela do editor capta o som que sai do PC (loopback do Windows) e manda as bandas
    desk.on('audio-want', (on) => send('ev:audio', { on, supported: process.platform === 'win32' }));
    ipcMain.on('audio:bands', (e, b) => { if (win && e.sender === win.webContents) desk.pushAudio(b); });
    if (process.platform === 'win32') {
      session.defaultSession.setDisplayMediaRequestHandler((req, cb) => {
        if (!win || req.frame !== win.webContents.mainFrame) return cb({});
        desktopCapturer.getSources({ types: ['screen'] }).then((src) => cb(src[0] ? { video: src[0], audio: 'loopback' } : {})).catch(() => cb({}));
      });
    }

    // bloqueou o PC: desliga o painel; desbloqueou: liga de novo (só se foi o automático que desligou)
    let autoOff = false;
    powerMonitor.on('lock-screen', () => { desk.setLocked(true); const s = desk.store.settings(); if (s.autoOffOnLock && !s.deckOff) { autoOff = true; desk.powerOff(); } });
    powerMonitor.on('unlock-screen', () => { desk.setLocked(false); if (autoOff) { autoOff = false; desk.powerOn(); } });

    buildTray();
    const hidden = process.argv.includes('--hidden') || (desk.store.settings().startHidden && (() => { try { return app.getLoginItemSettings().wasOpenedAtLogin; } catch (_) { return false; } })());
    createWindow(!hidden);
  });
}

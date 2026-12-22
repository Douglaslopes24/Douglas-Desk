'use strict';
// Gera o instalador do Windows: electron-builder empacota (pasta win-unpacked) e o makensis compila
// scripts/installer.nsi. Funciona no Windows e no Linux/macOS sem Wine.
const { execFileSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const root = path.join(__dirname, '..');
const pkg = require('../package.json');
const run = (cmd, args, env) => execFileSync(cmd, args, { cwd: root, stdio: 'inherit', env: Object.assign({}, process.env, env || {}) });

if (!fs.existsSync(path.join(root, 'vendor', 'platform-tools'))) console.warn('Aviso: vendor/platform-tools não existe — o instalador vai sem ADB (o programa oferece baixar).');
if (!fs.existsSync(path.join(root, 'android-dist', 'DouglasDesk.apk'))) console.warn('Aviso: android-dist/DouglasDesk.apk não existe — rode "npm run android" para incluir o app do celular.');
// leitor de mídia do Windows: o npm só instala o binário nativo no próprio Windows; aqui ele é baixado e posto ao lado do pacote
(function smtcBinary() {
  const dir = path.join(root, 'node_modules', '@coooookies', 'windows-smtc-monitor');
  const target = path.join(dir, 'windows-smtc-monitor.win32-x64-msvc.node');
  if (fs.existsSync(target) || !fs.existsSync(dir)) return;
  const ver = require(path.join(dir, 'package.json')).version;
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'dd-smtc-'));
  execFileSync(process.platform === 'win32' ? 'npm.cmd' : 'npm', ['pack', '@coooookies/windows-smtc-monitor-win32-x64-msvc@' + ver, '--silent'], { cwd: tmp, stdio: ['ignore', 'pipe', 'inherit'] });
  const tgz = fs.readdirSync(tmp).find((f) => f.endsWith('.tgz'));
  execFileSync('tar', ['-xzf', tgz], { cwd: tmp });
  fs.copyFileSync(path.join(tmp, 'package', 'windows-smtc-monitor.win32-x64-msvc.node'), target);
  console.log('Leitor de mídia do Windows incluído (' + ver + ')');
})();
run(process.platform === 'win32' ? 'npx.cmd' : 'npx', ['electron-builder', '--win', 'dir', '--x64']);

// makensis: o que o electron-builder baixou no cache, ou o do sistema
const cache = process.env.ELECTRON_BUILDER_CACHE || (process.platform === 'win32' ? path.join(process.env.LOCALAPPDATA || '', 'electron-builder', 'Cache') : process.platform === 'darwin' ? path.join(os.homedir(), 'Library', 'Caches', 'electron-builder') : path.join(os.homedir(), '.cache', 'electron-builder'));
const nsisDir = fs.existsSync(path.join(cache, 'nsis')) ? fs.readdirSync(path.join(cache, 'nsis')).filter((d) => /^nsis-\d/.test(d)).map((d) => path.join(cache, 'nsis', d)).sort().pop() : null;
let makensis = 'makensis'; const env = {};
if (nsisDir) {
  makensis = process.platform === 'win32' ? path.join(nsisDir, 'Bin', 'makensis.exe') : path.join(nsisDir, process.platform === 'darwin' ? 'mac' : 'linux', 'makensis');
  env.NSISDIR = nsisDir;
  if (process.platform !== 'win32') fs.chmodSync(makensis, 0o755);
}
const out = path.join(root, 'dist', 'Douglas-Desk-Setup-' + pkg.version + '.exe');
run(makensis, ['-V2', '-DVERSION=' + pkg.version, '-DSRC=' + path.join(root, 'dist', 'win-unpacked'), '-DOUT=' + out, '-DICON=' + path.join(root, 'assets', 'icon.ico'), path.join(root, 'scripts', 'installer.nsi')], env);
console.log('Instalador pronto: ' + path.relative(root, out) + ' (' + (fs.statSync(out).size / 1048576).toFixed(1) + ' MB)');

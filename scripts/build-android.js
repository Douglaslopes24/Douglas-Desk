'use strict';
// Compila o app Android (android/) e copia o APK para android-dist/DouglasDesk.apk, que vai dentro do instalador do PC.
// Precisa do Android SDK (ANDROID_HOME ou android/local.properties) e de um JDK 17+.
const { execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const dir = path.join(root, 'android');
const gradlew = path.join(dir, process.platform === 'win32' ? 'gradlew.bat' : 'gradlew');
if (!fs.existsSync(path.join(dir, 'keystore.properties'))) console.warn('Aviso: sem android/keystore.properties — o APK sai assinado com a chave de depuração.');
execFileSync(gradlew, ['assembleRelease', '--console=plain', '-q'], { cwd: dir, stdio: 'inherit' });
const apk = path.join(dir, 'app', 'build', 'outputs', 'apk', 'release', 'app-release.apk');
fs.mkdirSync(path.join(root, 'android-dist'), { recursive: true });
fs.copyFileSync(apk, path.join(root, 'android-dist', 'DouglasDesk.apk'));
console.log('APK pronto: android-dist/DouglasDesk.apk (' + (fs.statSync(apk).size / 1024).toFixed(0) + ' KB)');

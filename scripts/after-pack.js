'use strict';
// electron-builder: grava ícone e informações de versão no .exe do Windows sem precisar do Wine/rcedit.
const fs = require('fs');
const path = require('path');
const ResEdit = require('resedit');
const png2icons = require('png2icons');

module.exports = async function afterPack(ctx) {
  if (ctx.electronPlatformName !== 'win32') return;
  const app = ctx.packager.appInfo;
  const exe = path.join(ctx.appOutDir, app.productFilename + '.exe');
  const root = path.join(__dirname, '..');
  const ico = png2icons.createICO(fs.readFileSync(path.join(root, 'assets', 'icon.png')), png2icons.BICUBIC2, 0, true, true);
  fs.writeFileSync(path.join(root, 'assets', 'icon.ico'), ico);

  const pe = ResEdit.NtExecutable.from(fs.readFileSync(exe));
  const res = ResEdit.NtExecutableResource.from(pe);
  const iconFile = ResEdit.Data.IconFile.from(ico);
  const groups = ResEdit.Resource.IconGroupEntry.fromEntries(res.entries);
  const groupId = groups.length ? groups[0].id : 1; const lang = groups.length ? groups[0].lang : 1033;
  ResEdit.Resource.IconGroupEntry.replaceIconsForResource(res.entries, groupId, lang, iconFile.icons.map((i) => i.data));

  const ver = ResEdit.Resource.VersionInfo.fromEntries(res.entries)[0] || ResEdit.Resource.VersionInfo.createEmpty();
  const [a, b, c] = app.version.split('.').map(Number);
  ver.setFileVersion(a, b, c, 0, 1033); ver.setProductVersion(a, b, c, 0, 1033);
  ver.setStringValues({ lang: 1033, codepage: 1200 }, {
    FileDescription: app.productName, ProductName: app.productName, CompanyName: app.companyName || 'Douglas Lopes',
    LegalCopyright: 'Copyright © ' + new Date().getFullYear() + ' Douglas Lopes', OriginalFilename: app.productFilename + '.exe', InternalName: app.productName
  });
  ver.outputToResourceEntries(res.entries);
  res.outputResource(pe);
  fs.writeFileSync(exe, Buffer.from(pe.generate()));
};

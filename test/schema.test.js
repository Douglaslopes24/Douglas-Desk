'use strict';
const test = require('node:test');
const assert = require('node:assert');
const S = require('../src/core/schema');

test('configuração padrão é válida e estável', () => {
  const c = S.defaultConfig();
  assert.strictEqual(c.version, S.SCHEMA_VERSION);
  assert.ok(c.profiles.length >= 1);
  assert.deepStrictEqual(S.sanitizeConfig(JSON.parse(JSON.stringify(c))), c);
});

test('migra arquivo antigo (páginas soltas) para perfis', () => {
  const c = S.sanitizeConfig({ version: 2, settings: { cols: 4 }, pages: [{ id: 'pg1', name: 'A', buttons: [{ label: 'x', action: { type: 'hotkey', keys: 'Ctrl+C' } }] }] });
  assert.strictEqual(c.profiles.length, 1);
  assert.strictEqual(c.profiles[0].pages[0].id, 'pg1');
  assert.strictEqual(c.profiles[0].pages[0].buttons[0].action.keys, 'ctrl+c');
  assert.strictEqual(c.settings.cols, 4);
});

test('rejeita entradas perigosas ou inválidas', () => {
  const b = S.sanitizeButton({ icon: { kind: 'image', value: 'javascript:alert(1)' }, action: { type: 'url', url: 'exemplo.com' }, color: 'red' });
  assert.deepStrictEqual(b.icon, { kind: 'emoji', value: '' });
  assert.strictEqual(b.action.url, 'https://exemplo.com');
  assert.strictEqual(b.color, '');
  assert.strictEqual(S.sanitizeButton({ icon: { kind: 'glyph', value: '<svg onload=x>' } }).icon.value, '');
  assert.strictEqual(S.sanitizeAction({ type: 'rm -rf' }).type, 'none');
  assert.strictEqual(S.sanitizeAction({ type: 'http', url: 'file:///etc/passwd' }).url, '');
  assert.strictEqual(S.sanitizeSettings({ port: 80, cols: 99 }).port, 1024);
  assert.strictEqual(S.sanitizeSettings({ cols: 99 }).cols, 12);
});

test('macros: limita profundidade e remove passos vazios', () => {
  const m = S.sanitizeAction({ type: 'macro', steps: [{ type: 'none' }, { type: 'hotkey', keys: 'a' }, { type: 'macro', steps: [{ type: 'macro', steps: [{ type: 'text', text: 'x' }] }] }] });
  assert.strictEqual(m.steps.length, 1);
  assert.strictEqual(m.steps[0].type, 'hotkey');
});

test('ids duplicados viram únicos', () => {
  const c = S.sanitizeConfig({ profiles: [{ id: 'a', pages: [{ id: 'p1' }, { id: 'p1' }] }, { id: 'a' }] });
  assert.notStrictEqual(c.profiles[0].id, c.profiles[1].id);
  assert.notStrictEqual(c.profiles[0].pages[0].id, c.profiles[0].pages[1].id);
});

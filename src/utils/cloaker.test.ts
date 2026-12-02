import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_APP_TITLE, DEFAULT_CLOAK_SETTINGS, resolveCloakTarget } from './cloaker';
import { getContrastTextForHex, resolveThemeCssVars } from './themes';

test('resolveCloakTarget returns default title when disabled and preset title when enabled', () => {
  const disabled = resolveCloakTarget({ ...DEFAULT_CLOAK_SETTINGS, enabled: false });
  assert.equal(disabled.title, DEFAULT_APP_TITLE);

  const classroom = resolveCloakTarget({ ...DEFAULT_CLOAK_SETTINGS, enabled: true, presetId: 'classroom' });
  assert.equal(classroom.title, 'Home - Classroom');

  const custom = resolveCloakTarget({
    ...DEFAULT_CLOAK_SETTINGS,
    enabled: true,
    presetId: 'custom',
    customTitle: 'Biology Lab Notes',
  });
  assert.equal(custom.title, 'Biology Lab Notes');
});

test('getContrastTextForHex picks readable foreground contrast', () => {
  assert.equal(getContrastTextForHex('#0f172a'), '#ffffff');
  assert.equal(getContrastTextForHex('#fde047'), '#0f172a');
});

test('resolveThemeCssVars applies custom accent overrides', () => {
  const resolved = resolveThemeCssVars({ themeId: 'slate', customAccent: '#10b981' });
  assert.equal(resolved.isDark, true);
  assert.equal(resolved.vars['--accent'], '#10b981');
  assert.equal(resolved.vars['--bg-canvas'], '#0b1324');
});

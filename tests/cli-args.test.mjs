import assert from 'node:assert/strict';
import test from 'node:test';

import { normalizeCliArgv, normalizeI18nArgv, wantsJsonOutput } from '../src/cli-args.mjs';

test('normalizeCliArgv injects the default build command', () => {
  assert.deepEqual(normalizeCliArgv([]), ['build']);
  assert.deepEqual(normalizeCliArgv(['--root', 'repo', '--json']), [
    'build',
    '--root',
    'repo',
    '--json',
  ]);
});

test('normalizeCliArgv moves an explicit command before options', () => {
  assert.deepEqual(
    normalizeCliArgv(['--json', '--root', 'repo', 'readme', '--component', 'UButton']),
    ['readme', '--json', '--root', 'repo', '--component', 'UButton'],
  );
  assert.deepEqual(normalizeCliArgv(['--root', 'repo', 'r']), ['readme', '--root', 'repo']);
  assert.deepEqual(normalizeCliArgv(['--root', 'translate']), ['build', '--root', 'translate']);
  assert.deepEqual(normalizeCliArgv(['--root', 'x', 'check', '--standalone']), [
    'check',
    '--root',
    'x',
    '--standalone',
  ]);
});

test('normalizeCliArgv keeps legacy standalone and with-readmes aliases', () => {
  assert.deepEqual(normalizeCliArgv(['--json', '--root', 'repo', '--standalone']), [
    'readme',
    '--json',
    '--root',
    'repo',
  ]);
  assert.deepEqual(normalizeCliArgv(['build', '--root', 'repo', '--standalone']), [
    'readme',
    '--root',
    'repo',
  ]);
  assert.deepEqual(normalizeCliArgv(['readme', '--standalone', '--root', 'repo']), [
    'readme',
    '--root',
    'repo',
  ]);
  assert.deepEqual(normalizeCliArgv(['--with-readmes', '--root', 'repo']), [
    'build',
    '--readmes',
    '--root',
    'repo',
  ]);
  assert.deepEqual(normalizeCliArgv(['build', '-w', '--root', 'repo']), [
    'build',
    '--readmes',
    '--root',
    'repo',
  ]);
});

test('normalizeCliArgv preserves root help and version', () => {
  assert.deepEqual(normalizeCliArgv(['--help']), ['--help']);
  assert.deepEqual(normalizeCliArgv(['-V']), ['-V']);
  assert.deepEqual(normalizeCliArgv(['--root', 'repo', '--help']), [
    'build',
    '--root',
    'repo',
    '--help',
  ]);
});

test('CLI meta helpers recognize short language and json flags', () => {
  assert.deepEqual(normalizeI18nArgv(['-l', 'zh-CN', '-j']), ['--lang', 'zh-CN', '--json']);
  assert.deepEqual(normalizeI18nArgv(['-lzh-CN']), ['--lang=zh-CN']);
  assert.equal(wantsJsonOutput(['-j']), true);
  assert.equal(wantsJsonOutput(['--json']), true);
  assert.equal(wantsJsonOutput(['--root', 'repo']), false);
});

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import { scanDocsLanguage } from '../src/language-check.mjs';

const CLI = fileURLToPath(new URL('../src/cli.mjs', import.meta.url));

const fixture = (files) => {
  const root = mkdtempSync(join(tmpdir(), 'uilo-docs-language-'));
  for (const [rel, content] of Object.entries(files)) {
    const file = join(root, rel);
    mkdirSync(join(file, '..'), { recursive: true });
    writeFileSync(file, content);
  }
  return root;
};

const runCli = (args) => spawnSync(process.execPath, [CLI, ...args], { encoding: 'utf8' });

test('docs language check accepts clean English docs and language switch', (t) => {
  const root = fixture({
    'package.json': JSON.stringify({ name: 'fixture', description: 'English package description' }),
    'README.md': 'English | [简体中文](README.zh-CN.md)\n\nEnglish docs.\n',
    'README.zh-CN.md': '中文文档。\n',
    'content/en-US.md': 'English content.\n',
    'content/zh-CN.md': '中文内容。\n',
    'examples/BasicDemo.en-US.vue': '<template><div>Demo</div></template>\n',
    'src/i18n/en-US.json': JSON.stringify({
      'meta.title': 'Demo',
      'meta.description': 'Demo desc',
    }),
    'src/demo.ts': '/** @en English description. */\nexport const demo = 1;\n',
  });
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const { issues, counts } = scanDocsLanguage(root);
  assert.deepEqual(issues, []);
  assert.deepEqual(counts, {
    packageJson: 1,
    readme: 1,
    content: 1,
    examples: 1,
    i18n: 1,
    tsdoc: 1,
  });
});

test('docs language check rejects Chinese and full-width punctuation in English docs', (t) => {
  const root = fixture({
    'package.json': JSON.stringify({ name: 'fixture', description: '中文描述' }),
    'README.md': 'English | [简体中文](README.zh-CN.md)\n\n中文文档：残留\n',
    'content/en-US.md': '中文内容。\n',
    'examples/BasicDemo.en-US.vue': '<template><div>中文</div></template>\n',
    'src/i18n/en-US.json': JSON.stringify({ 'meta.description': '中文描述' }),
    'src/demo.ts': '/** @en 中文注释。 */\nexport const demo = 1;\n',
  });
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const { issues } = scanDocsLanguage(root);
  assert.equal(issues.length, 6);
  assert.deepEqual(
    issues.map((issue) => issue.file).sort(),
    [
      'README.md',
      'content/en-US.md',
      'examples/BasicDemo.en-US.vue',
      'package.json',
      'src/demo.ts',
      'src/i18n/en-US.json',
    ].sort(),
  );
});

test('docs language check allows bilingual TSDoc lines but rejects English tag residue', (t) => {
  const root = fixture({
    'src/clean.ts':
      '/** @param options 构建选项。 @paramEn options Build options. */\nexport const a = 1;\n',
    'src/bad.ts': '/** 中文说明。 @en Bad 中文 text. */\nexport const b = 2;\n',
  });
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const { issues, counts } = scanDocsLanguage(root);
  assert.equal(counts.tsdoc, 2);
  assert.equal(issues.length, 1);
  assert.equal(issues[0].file, 'src/bad.ts');
});

test('docs language check supports custom target locale and skip dirs', (t) => {
  const root = fixture({
    'content/ja-JP.md': '中文残留。\n',
    'examples/BasicDemo.ja-JP.vue': '<template><div>中文</div></template>\n',
    'src/i18n/ja-JP.json': JSON.stringify({ 'meta.title': '中文' }),
    'src/bad.ts': '/** @en 中文注释。 */\nexport const a = 1;\n',
    'vendor/ignored.md': '中文忽略。\n',
  });
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const { issues, counts } = scanDocsLanguage(root, {
    targetLocale: 'ja-JP',
    sourceLocale: 'zh-CN',
    skipDirs: ['vendor'],
  });
  assert.equal(counts.content, 1);
  assert.equal(counts.examples, 1);
  assert.equal(counts.i18n, 1);
  assert.equal(counts.tsdoc, 1);
  assert.equal(issues.length, 4);
  assert.ok(issues.some((issue) => issue.label === 'content/ja-JP.md'));
  assert.ok(issues.some((issue) => issue.label === 'ja-JP.json:meta.title'));
});

test('check-language CLI reports structured success with --json', (t) => {
  const root = fixture({
    'package.json': JSON.stringify({ name: 'fixture', description: 'English package description' }),
    'README.md': 'English docs.\n',
    'content/en-US.md': 'English content.\n',
  });
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const result = runCli(['check-language', '--root', root, '--lang', 'en-US', '--json']);
  assert.equal(result.status, 0, result.stderr);
  const payload = JSON.parse(result.stdout);
  assert.equal(payload.ok, true);
  assert.deepEqual(payload.issues, []);
  assert.equal(payload.counts.packageJson, 1);
  assert.equal(payload.counts.readme, 1);
  assert.equal(payload.counts.content, 1);
});

test('check-language CLI reports structured failure with --json and exit 1', (t) => {
  const root = fixture({
    'package.json': JSON.stringify({ name: 'fixture', description: '中文描述' }),
    'README.md': 'English | [简体中文](README.zh-CN.md)\n\n中文文档：残留\n',
  });
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const result = runCli(['l', '--root', root, '--lang', 'en-US', '--json']);
  assert.equal(result.status, 1);
  assert.equal(result.stderr, '');
  const payload = JSON.parse(result.stdout);
  assert.equal(payload.ok, false);
  assert.equal(payload.issues.length, 2);
  assert.deepEqual(Object.keys(payload.issues[0]).sort(), ['file', 'label', 'residue']);
  assert.deepEqual(payload.issues.map((issue) => issue.file).sort(), ['README.md', 'package.json']);
});

test('check-language CLI prints readable failure without --json', (t) => {
  const root = fixture({
    'package.json': JSON.stringify({ name: 'fixture', description: '中文描述' }),
  });
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const result = runCli(['check-language', '--root', root, '--lang', 'en-US']);
  assert.equal(result.status, 1);
  assert.match(result.stderr, /Docs language check failed \(1 issues\)/);
  assert.match(result.stderr, /- package\.json \(description\):/);
});

test('check-language CLI prints readable success without --json', (t) => {
  const root = fixture({
    'package.json': JSON.stringify({ name: 'fixture', description: 'English package description' }),
  });
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const result = runCli(['check-language', '--root', root, '--lang', 'en-US']);
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /Docs language check passed \(1 package descriptions/);
});

import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtemp, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

const generate = join(dirname(fileURLToPath(import.meta.url)), '..', 'src', 'generate.mjs');

const writeComponent = async (dir) => {
  await mkdir(join(dir, 'src'), { recursive: true });
  await mkdir(join(dir, 'examples'), { recursive: true });
  await writeFile(join(dir, 'package.json'), JSON.stringify({ name: '@uilo/kit-demo' }));
  await writeFile(
    join(dir, 'src', 'meta.ts'),
    `export const meta = {
  name: 'UDemo',
  category: 'basic',
  since: '0.1.0',
  i18n: {
    'zh-CN': { title: '演示', description: '演示组件。' },
    'en-US': { title: 'Demo', description: 'Demo component.' },
  },
} as const;
`,
  );
  await writeFile(
    join(dir, 'src', 'demo.types.ts'),
    `export interface Props {
  /** 是否禁用。 */
  disabled?: boolean;
}

export interface Emits {}

export interface Slots {}
`,
  );
  await writeFile(join(dir, 'examples', 'BasicDemo.vue'), '<template><div /></template>\n');
};

const tempRoot = () => mkdtemp(join(tmpdir(), 'uilo-docs-'));

test('standalone README is self-contained and tracked by convention', async (t) => {
  const root = await tempRoot();
  t.after(() => rm(root, { recursive: true, force: true }));
  await writeComponent(root);

  execFileSync('node', [generate, '--root', root, '--standalone']);

  for (const name of ['README.md', 'README.en.md']) {
    const content = await readFile(join(root, name), 'utf8');
    assert.match(content, /## 安装|## Install/);
    assert.doesNotMatch(content, /\.\.\/\.\.\/\.\.\/docs/);
  }
  assert.match(await readFile(join(root, 'README.md'), 'utf8'), /## API/);
  assert.match(
    await readFile(join(root, 'README.md'), 'utf8'),
    /\[UiloOrg\/kit-demo\]\(https:\/\/github\.com\/UiloOrg\/kit-demo\)/,
  );
});

test('aggregate mode writes site pages but never component README', async (t) => {
  const root = await tempRoot();
  t.after(() => rm(root, { recursive: true, force: true }));
  const component = join(root, 'basic', 'demo');
  const docs = join(root, 'docs');
  await writeComponent(component);
  await mkdir(join(docs, '.vitepress'), { recursive: true });

  execFileSync('node', [generate, '--root', root, '--docs', docs]);

  const pages = await readdir(join(docs, 'components'));
  assert.ok(pages.includes('demo.md'));
  assert.match(
    await readFile(join(docs, 'components', 'demo.md'), 'utf8'),
    /https:\/\/github\.com\/UiloOrg\/kit-demo/,
  );
  const entries = await readdir(component);
  assert.ok(!entries.includes('README.md'));
  assert.ok(!entries.includes('README.en.md'));
  const overview = await readFile(join(root, 'README.md'), 'utf8');
  assert.match(overview, /https:\/\/github\.com\/UiloOrg\/kit-demo/);
});

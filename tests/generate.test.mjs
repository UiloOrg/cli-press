import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtemp, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import { findSourceLocaleResidue } from '../src/language.mjs';

const generate = join(dirname(fileURLToPath(import.meta.url)), '..', 'src', 'generate.mjs');
const cli = join(dirname(fileURLToPath(import.meta.url)), '..', 'src', 'cli.mjs');

const writeComponent = async (dir) => {
  await mkdir(join(dir, 'src'), { recursive: true });
  await mkdir(join(dir, 'src', 'i18n'), { recursive: true });
  await mkdir(join(dir, 'examples'), { recursive: true });
  await writeFile(
    join(dir, 'package.json'),
    JSON.stringify({
      name: '@uilo/kit-demo',
      repository: 'https://github.com/UiloOrg/kit-demo.git',
    }),
  );
  await writeFile(
    join(dir, 'src', 'meta.ts'),
    `export const meta = {
  name: 'UDemo',
  category: 'basic',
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
  await writeFile(
    join(dir, 'examples', 'AdvancedDemo.vue'),
    '<template><div data-demo="advanced" /></template>\n',
  );
  await writeFile(
    join(dir, 'src', 'i18n', 'zh-CN.json'),
    JSON.stringify({ 'examples.BasicDemo': '基础用法' }, null, 2),
  );
};

const tempRoot = () => mkdtemp(join(tmpdir(), 'uilo-press-'));

test('standalone README is self-contained and tracked by convention', async (t) => {
  const root = await tempRoot();
  t.after(() => rm(root, { recursive: true, force: true }));
  await writeComponent(root);

  execFileSync('node', [generate, '--root', root, '--standalone']);

  for (const name of ['README.md', 'README.zh-CN.md']) {
    const content = await readFile(join(root, name), 'utf8');
    assert.match(content, /## 安装|## Install/);
    assert.doesNotMatch(content, /\.\.\/\.\.\/\.\.\/docs/);
  }
  assert.match(await readFile(join(root, 'README.md'), 'utf8'), /## API/);
  assert.match(
    await readFile(join(root, 'README.md'), 'utf8'),
    /English \| \[简体中文\]\(https:\/\/github\.com\/UiloOrg\/kit-demo\/blob\/main\/README\.zh-CN\.md\)/,
  );
  assert.match(
    await readFile(join(root, 'README.zh-CN.md'), 'utf8'),
    /\[English\]\(https:\/\/github\.com\/UiloOrg\/kit-demo\/blob\/main\/README\.md\) \| 简体中文/,
  );
  assert.match(
    await readFile(join(root, 'README.md'), 'utf8'),
    /\[UiloOrg\/kit-demo\]\(https:\/\/github\.com\/UiloOrg\/kit-demo\)/,
  );
  const en = await readFile(join(root, 'README.md'), 'utf8');
  assert.match(en, /https:\/\/uilo\.dev\/components\/demo/);
  assert.match(en, /### AdvancedDemo/);
  assert.match(en, /data-demo="advanced"/);
  const zh = await readFile(join(root, 'README.zh-CN.md'), 'utf8');
  assert.match(zh, /https:\/\/uilo\.dev\/zh-CN\/components\/demo/);
  assert.match(zh, /data-demo="advanced"/);
});

test('generation rejects source-language residue in English content', async (t) => {
  const root = await tempRoot();
  t.after(() => rm(root, { recursive: true, force: true }));
  await writeComponent(root);
  await mkdir(join(root, 'content'), { recursive: true });
  await writeFile(join(root, 'content', 'zh-CN.md'), '中文正文。\n');
  await writeFile(join(root, 'content', 'en-US.md'), 'English body with 中文 residue.\n');

  assert.throws(
    () => execFileSync('node', [generate, '--root', root, '--standalone'], { stdio: 'pipe' }),
    /source-language residue/,
  );
});

test('README and page repository links use package.json repository instead of package name', async (t) => {
  const root = await tempRoot();
  t.after(() => rm(root, { recursive: true, force: true }));
  await writeComponent(root);
  await writeFile(
    join(root, 'package.json'),
    JSON.stringify({
      name: '@uilo/kit-demo',
      repository: { type: 'git', url: 'git+https://github.com/UiloOrg/cli-config.git' },
    }),
  );
  execFileSync('node', [generate, '--root', root, '--standalone']);
  const readme = await readFile(join(root, 'README.md'), 'utf8');
  assert.match(readme, /\[UiloOrg\/cli-config\]\(https:\/\/github\.com\/UiloOrg\/cli-config\)/);
  assert.doesNotMatch(readme, /github\.com\/UiloOrg\/kit-demo/);
});

test('missing real repository metadata fails instead of guessing from package name', async (t) => {
  const root = await tempRoot();
  t.after(() => rm(root, { recursive: true, force: true }));
  await writeComponent(root);
  await writeFile(join(root, 'package.json'), JSON.stringify({ name: '@uilo/kit-demo' }));
  await assert.rejects(
    async () =>
      execFileSync('node', [generate, '--root', root, '--standalone'], {
        encoding: 'utf8',
        stdio: 'pipe',
      }),
    /无法确定真实仓库链接/,
  );
});

test('README docs base URL can be overridden', async (t) => {
  const root = await tempRoot();
  t.after(() => rm(root, { recursive: true, force: true }));
  await writeComponent(root);
  execFileSync('node', [generate, '--root', root, '--standalone'], {
    env: { ...process.env, UILO_DOCS_URL: 'https://docs.example.test/' },
  });
  assert.match(
    await readFile(join(root, 'README.md'), 'utf8'),
    /https:\/\/docs\.example\.test\/components\/demo/,
  );
});

test('meta.json at the package root is used when meta.ts is absent', async (t) => {
  const root = await tempRoot();
  t.after(() => rm(root, { recursive: true, force: true }));
  await writeComponent(root);
  await rm(join(root, 'src', 'meta.ts'));
  await writeFile(
    join(root, 'meta.json'),
    JSON.stringify(
      {
        name: 'UDemo',
        category: 'basic',
        title: '演示',
        description: '来自 meta.json 的描述。',
        i18n: {
          'en-US': { title: 'Demo', description: 'Description from meta.json.' },
        },
      },
      null,
      2,
    ),
  );

  execFileSync('node', [generate, '--root', root, '--standalone']);

  assert.match(await readFile(join(root, 'README.md'), 'utf8'), /Description from meta\.json/);
  assert.match(await readFile(join(root, 'README.zh-CN.md'), 'utf8'), /来自 meta\.json 的描述/);
});

test('package.json is the last meta fallback', async (t) => {
  const root = await tempRoot();
  t.after(() => rm(root, { recursive: true, force: true }));
  await writeComponent(root);
  await rm(join(root, 'src', 'meta.ts'));
  await writeFile(
    join(root, 'package.json'),
    JSON.stringify({
      name: '@uilo/kit-demo',
      repository: 'https://github.com/UiloOrg/kit-demo.git',
    }),
  );
  await writeFile(
    join(root, 'src', 'i18n', 'zh-CN.json'),
    JSON.stringify({ 'meta.title': '演示', 'meta.description': '来自中文词条的描述。' }),
  );
  await writeFile(
    join(root, 'src', 'i18n', 'en-US.json'),
    JSON.stringify({ 'meta.title': 'Demo', 'meta.description': 'Description from catalog.' }),
  );

  execFileSync('node', [generate, '--root', root, '--standalone']);

  const readme = await readFile(join(root, 'README.zh-CN.md'), 'utf8');
  assert.match(readme, /# UDemo 演示/);
  assert.match(readme, /来自中文词条的描述/);
  assert.match(await readFile(join(root, 'README.md'), 'utf8'), /Description from catalog\./);
});

test('missing English meta does not fall back to Chinese title or description', async (t) => {
  const root = await tempRoot();
  t.after(() => rm(root, { recursive: true, force: true }));
  await writeComponent(root);
  await writeFile(
    join(root, 'src', 'meta.ts'),
    `export const meta = {
  name: 'UDemo',
  category: 'basic',
  i18n: {
    'zh-CN': { title: '演示', description: '演示组件。' },
  },
} as const;
`,
  );

  execFileSync('node', [generate, '--root', root, '--standalone']);

  const en = await readFile(join(root, 'README.md'), 'utf8');
  assert.doesNotMatch(en, /演示组件/);
  assert.doesNotMatch(en, /# .*演示/);
  assert.match(await readFile(join(root, 'README.zh-CN.md'), 'utf8'), /演示组件/);
});

test('--meta points to an explicit metadata file', async (t) => {
  const root = await tempRoot();
  t.after(() => rm(root, { recursive: true, force: true }));
  await writeComponent(root);
  await writeFile(
    join(root, 'source-meta.json'),
    JSON.stringify({
      name: 'UDemo',
      title: '自定义',
      description: '显式指定的元数据。',
      i18n: { 'en-US': { title: 'Custom', description: 'Explicit metadata.' } },
    }),
  );

  execFileSync('node', [generate, '--root', root, '--standalone', '--meta', 'source-meta.json']);

  assert.match(await readFile(join(root, 'README.md'), 'utf8'), /Explicit metadata\./);
  assert.match(await readFile(join(root, 'README.zh-CN.md'), 'utf8'), /显式指定的元数据/);
});

test('types declared in the SFC script block are read', async (t) => {
  const root = await tempRoot();
  t.after(() => rm(root, { recursive: true, force: true }));
  await writeComponent(root);
  await rm(join(root, 'src', 'demo.types.ts'));
  await writeFile(
    join(root, 'src', 'UDemo.vue'),
    `<script lang="ts">
export interface Props {
  /** 是否禁用。 */
  disabled?: boolean;
  /** 内部组件配置。 */
  subComponents?: SubComponents;
}

export interface SubComponents {
  /** 内部链接。 */
  link?: { href?: string };
}

export interface Emits {}

export interface Slots {}
</script>

<script setup lang="ts">
defineProps<Props>();
</script>

<template><div /></template>
`,
  );

  execFileSync('node', [generate, '--root', root, '--standalone']);

  const en = await readFile(join(root, 'README.md'), 'utf8');
  const zh = await readFile(join(root, 'README.zh-CN.md'), 'utf8');
  assert.match(en, /`disabled\?`/);
  assert.match(zh, /是否禁用/);
  assert.match(zh, /### 类型定义/);
  assert.match(zh, /#### `SubComponents`/);
});

test('withDefaults values take precedence over TSDoc defaults', async (t) => {
  const root = await tempRoot();
  t.after(() => rm(root, { recursive: true, force: true }));
  await writeComponent(root);
  await writeFile(
    join(root, 'src', 'demo.types.ts'),
    `export interface Props {
  /** 是否禁用。 */
  disabled?: boolean;
  /** 文案。 */
  label?: string;
  /** 数量。 */
  count?: number;
  /** 列表。 */
  items?: string[];
  /** 配置。 */
  config?: { nested: boolean };
  /** 选项。 */
  options?: string[];
  /** 预设。 */
  presets?: { value: number }[];
  /** 子组件。 */
  subComponents?: Record<string, unknown>;
  /**
   * 尺寸。
   * @default 'tsdoc-size'
   */
  size?: string;
}

export interface Emits {}

export interface Slots {}
`,
  );
  await writeFile(
    join(root, 'src', 'UDemo.vue'),
    `<script setup lang="ts">
const props = withDefaults(defineProps<Props>(), {
  disabled: false,
  label: 'hello',
  count: 3,
  items: ['a', 'b'],
  config: { nested: true },
  options: () => [],
  presets: () => [{ value: 1 }],
  subComponents: () => ({}),
  size: 'real-size',
});
</script>

<template><div /></template>
`,
  );

  execFileSync('node', [generate, '--root', root, '--standalone']);

  const zh = await readFile(join(root, 'README.zh-CN.md'), 'utf8');
  assert.match(zh, /`false`/);
  assert.match(zh, /`'hello'`/);
  assert.match(zh, /`3`/);
  assert.match(zh, /`\['a', 'b'\]`/);
  assert.match(zh, /`\{ nested: true \}`/);
  assert.match(zh, /`\[\]`/);
  assert.match(zh, /`\[\{ value: 1 \}\]`/);
  assert.match(zh, /`\{\}`/);
  assert.match(zh, /`'real-size'`/);
  assert.doesNotMatch(zh, /tsdoc-size/);
});

test('withDefaults are applied per API group without mixing components', async (t) => {
  const root = await tempRoot();
  t.after(() => rm(root, { recursive: true, force: true }));
  await writeComponent(root);
  await writeFile(
    join(root, 'src', 'demo.types.ts'),
    `export interface UAlphaProps {
  /** 值。 */
  value?: string;
}

export interface UBetaProps {
  /** 值。 */
  value?: string;
}

export interface Emits {}
`,
  );
  await writeFile(
    join(root, 'src', 'UAlpha.vue'),
    `<script setup lang="ts">
withDefaults(defineProps<UAlphaProps>(), { value: 'alpha' });
</script>

<template><div /></template>
`,
  );
  await writeFile(
    join(root, 'src', 'UBeta.vue'),
    `<script setup lang="ts">
withDefaults(defineProps<UBetaProps>(), { value: 'beta' });
</script>

<template><div /></template>
`,
  );

  execFileSync('node', [generate, '--root', root, '--standalone']);

  const zh = await readFile(join(root, 'README.zh-CN.md'), 'utf8');
  const alpha = zh.slice(zh.indexOf('### UAlpha'), zh.indexOf('### UBeta'));
  const beta = zh.slice(zh.indexOf('### UBeta'));
  assert.match(alpha, /`'alpha'`/);
  assert.doesNotMatch(alpha, /`'beta'`/);
  assert.match(beta, /`'beta'`/);
  assert.doesNotMatch(beta, /`'alpha'`/);
});

test('withDefaults are serialized into aggregate docs pages', async (t) => {
  const root = await tempRoot();
  t.after(() => rm(root, { recursive: true, force: true }));
  const component = join(root, 'basic', 'demo');
  const docs = join(root, 'docs');
  await writeComponent(component);
  await mkdir(join(docs, '.vitepress'), { recursive: true });
  await writeFile(
    join(component, 'src', 'UDemo.vue'),
    `<script setup lang="ts">
withDefaults(defineProps<Props>(), { disabled: true });
</script>

<template><div /></template>
`,
  );

  execFileSync('node', [generate, '--root', root, '--docs', docs]);

  const page = await readFile(join(docs, 'zh-CN', 'components', 'demo.md'), 'utf8');
  assert.match(page, /"default":"true"/);
});

test('multi-API components use the unified PropsTable per group', async (t) => {
  const root = await tempRoot();
  t.after(() => rm(root, { recursive: true, force: true }));
  const component = join(root, 'basic', 'demo');
  const docs = join(root, 'docs');
  await writeComponent(component);
  await mkdir(join(docs, '.vitepress'), { recursive: true });
  await writeFile(
    join(component, 'src', 'UDemo.vue'),
    '<script lang="ts">\nexport interface UDemoProps {\n  /** 是否禁用。 */\n  disabled?: boolean;\n}\n\nexport interface UOtherProps {\n  /** 子项标题。 */\n  label?: string;\n}\n</script>\n\n<script setup lang="ts">\ndefineProps<UDemoProps>();\n</script>\n\n<template><div /></template>\n',
  );

  await rm(join(component, 'src', 'demo.types.ts'));

  execFileSync('node', [generate, '--root', root, '--docs', docs]);

  const page = await readFile(join(docs, 'zh-CN', 'components', 'demo.md'), 'utf8');
  assert.match(page, /<PropsTable :props="props0"/);
  assert.match(page, /<PropsTable :props="props1"/);
  assert.doesNotMatch(page, /\| 属性 \| 类型 \|/);
});

test('multi-SFC components use the file that exports types', async (t) => {
  const root = await tempRoot();
  t.after(() => rm(root, { recursive: true, force: true }));
  await writeComponent(root);
  await rm(join(root, 'src', 'meta.ts'));
  await writeFile(
    join(root, 'src', 'UAlpha.vue'),
    '<script setup lang="ts">\nconst hint = 1;\n</script>\n\n<template><i>{{ hint }}</i></template>\n',
  );
  await writeFile(
    join(root, 'src', 'UDemo.vue'),
    '<script lang="ts">\nexport interface Props {\n  /** 是否禁用。 */\n  disabled?: boolean;\n}\n</script>\n\n<script setup lang="ts">\ndefineProps<Props>();\n</script>\n\n<template><div /></template>\n',
  );
  await rm(join(root, 'src', 'demo.types.ts'));

  execFileSync('node', [generate, '--root', root, '--standalone']);

  assert.match(await readFile(join(root, 'README.md'), 'utf8'), /`disabled\?`/);
});

const assertThemePage = (themePage) => {
  assert.match(themePage, /title: (定制主题|Theme customization)/);
  assert.match(themePage, /outline: \[2, 3\]/);
  assert.match(themePage, /## (设计变量（Tokens）|Design tokens)/);
  assert.match(themePage, /```css\n--uilo-color-action-primary/);
  assert.match(themePage, /```ts\nimport \{ uiloConfig \}/);
  assert.match(themePage, /<ThemeCustomizerPage>/);
  assert.match(themePage, /import ThemeCustomizerPage from '.+ThemeCustomizerPage\.vue'/);
  assert.match(themePage, /<GalleryPreview><GalleryDemo \/><\/GalleryPreview>/);
};

const assertThemeSidebar = (sidebar) => {
  assert.ok(sidebar['en-US'][0].items.some((item) => item.link === '/components/theme-customize'));
  assert.ok(
    sidebar['zh-CN'][0].items.some((item) => item.link === '/zh-CN/components/theme-customize'),
  );
};

const writeGallerySite = async (root, component) => {
  await mkdir(join(component, 'gallery'), { recursive: true });
  await writeFile(
    join(component, 'gallery', 'GalleryDemo.vue'),
    '<template><div class="gallery-demo" /></template>\n',
  );
  await writeFile(
    join(component, 'gallery', 'GalleryDemo.en-US.vue'),
    '<template><div class="gallery-demo" /></template>\n',
  );
  await writeFile(
    join(component, 'uilo.config.mjs'),
    `export default {
  docs: {
    package: {
      kind: 'component',
      name: 'UDemo',
      slug: 'demo',
      siteId: 'kit',
      sitePath: 'components/demo',
      category: { 'zh-CN': '基础', 'en-US': 'Basic' },
    },
  },
};
`,
  );
  await writeFile(
    join(root, 'uilo.config.mjs'),
    `const themeSection = {
  title: 'Design tokens',
  body: 'Tokens.',
  code: [
    { lang: 'css', text: '--uilo-color-action-primary: #7c3aed;' },
    { lang: 'ts', text: "import { uiloConfig } from '@uilo/kit-config';" },
  ],
};
export default {
  docs: {
    site: {
      siteId: 'kit',
      input: { entries: [{ dir: 'basic/*', group: 'basic' }] },
      output: { root: 'docs' },
      categories: { basic: { label: { 'zh-CN': '基础', 'en-US': 'Basic' } } },
      overview: { style: 'gallery', intro: { 'zh-CN': '个组件。', 'en-US': 'components.' } },
      themePage: {
        'zh-CN': { title: '定制主题', lead: '主题', overview: '组件总览', sections: [themeSection] },
        'en-US': { title: 'Theme customization', lead: 'Theme', overview: 'All components', sections: [themeSection] },
      },
    },
  },
};
`,
  );
};

test('aggregate mode writes site pages but never component README', async (t) => {
  const root = await tempRoot();
  t.after(() => rm(root, { recursive: true, force: true }));
  const component = join(root, 'basic', 'demo');
  const docs = join(root, 'docs');
  await writeComponent(component);
  await mkdir(join(docs, '.vitepress'), { recursive: true });
  await writeGallerySite(root, component);

  execFileSync('node', [generate, '--root', root, '--docs', docs]);

  const pages = await readdir(join(docs, 'components'));
  assert.ok(pages.includes('demo.md'));
  assert.match(
    await readFile(join(docs, 'components', 'demo.md'), 'utf8'),
    /https:\/\/github\.com\/UiloOrg\/kit-demo/,
  );
  const entries = await readdir(component);
  assert.ok(!entries.includes('README.md'));
  assert.ok(!entries.includes('README.zh-CN.md'));
  assert.ok(!(await readdir(root)).includes('README.md'));
  assert.match(await readFile(join(docs, 'components', 'index.md'), 'utf8'), /demo/);
  const overview = await readFile(join(docs, 'components', 'index.md'), 'utf8');
  assert.match(overview, /^---\noutline: \[2, 3\]\n---/);
  assert.match(overview, /import GalleryPreview from '.+GalleryPreview\.vue'/);
  assert.match(overview, /<GalleryPreview><GalleryDemo \/><\/GalleryPreview>/);
  assert.match(overview, /class="component-card__link" href="\.\/demo"/);
  assertThemePage(await readFile(join(docs, 'components', 'theme-customize.md'), 'utf8'));
  assertThemeSidebar(JSON.parse(await readFile(join(docs, '.vitepress', 'sidebar.json'), 'utf8')));
});

test('cross-component exported type aliases link to their docs definition', async (t) => {
  const root = await tempRoot();
  t.after(() => rm(root, { recursive: true, force: true }));
  const demo = join(root, 'basic', 'demo');
  const shared = join(root, 'basic', 'shared');
  const docs = join(root, 'docs');
  await writeComponent(demo);
  await mkdir(join(docs, '.vitepress'), { recursive: true });
  await mkdir(join(shared, 'src'), { recursive: true });
  await mkdir(join(shared, 'examples'), { recursive: true });
  await writeFile(
    join(shared, 'package.json'),
    JSON.stringify({
      name: '@uilo/kit-shared',
      repository: 'https://github.com/UiloOrg/kit-shared.git',
    }),
  );
  await writeFile(
    join(shared, 'src', 'meta.ts'),
    `export const meta = {
  name: 'UShared',
  category: 'basic',
  title: '共享',
  description: '共享类型。',
} as const;
`,
  );
  await writeFile(
    join(shared, 'src', 'shared.types.ts'),
    `export interface Props {
  /** 值。 */
  value: string;
}

export interface Emits {}

export interface Slots {}
`,
  );
  await writeFile(
    join(shared, 'src', 'index.ts'),
    "export type { Props as SharedApi } from './shared.types';\n",
  );
  await writeFile(join(shared, 'examples', 'BasicDemo.vue'), '<template><div /></template>\n');
  await writeFile(
    join(demo, 'src', 'demo.types.ts'),
    `export interface Props {
  /** 共享配置。 */
  shared?: SharedApi;
}

export interface Emits {}

export interface Slots {}
`,
  );
  await writeFile(
    join(demo, 'src', 'index.ts'),
    "export type { SharedApi } from '../../shared/src';\n",
  );

  execFileSync('node', [generate, '--root', root, '--docs', docs]);

  const page = await readFile(join(docs, 'zh-CN', 'components', 'demo.md'), 'utf8');
  assert.match(page, /"SharedApi":".\/shared#props"/);
});

test('prefixed props interfaces render grouped API', async (t) => {
  const root = await tempRoot();
  t.after(() => rm(root, { recursive: true, force: true }));
  await writeComponent(root);
  await writeFile(
    join(root, 'src', 'demo.types.ts'),
    `export interface LoadingOverlayProps {
  /** 是否打开。 */
  open?: boolean;
}

export interface LoadingBlockProps {
  /** 文本。 */
  text?: string;
}

export interface LoadingEmits {
  /** 关闭。 */
  close: [];
}
`,
  );

  execFileSync('node', [generate, '--root', root, '--standalone']);
  const content = await readFile(join(root, 'README.md'), 'utf8');
  assert.match(content, /### ULoadingOverlay/);
  assert.match(content, /### ULoadingBlock/);
  assert.match(content, /`open\?`/);
  assert.match(content, /`text\?`/);
  assert.match(content, /`close`/);
});

test('uilo.examplesOrder controls generated example order', async (t) => {
  const root = await tempRoot();
  t.after(() => rm(root, { recursive: true, force: true }));
  const component = join(root, 'basic', 'demo');
  const docs = join(root, 'docs');
  await writeComponent(component);
  await mkdir(join(docs, '.vitepress'), { recursive: true });
  await writeFile(
    join(component, 'package.json'),
    JSON.stringify({
      name: '@uilo/kit-demo',
      repository: 'https://github.com/UiloOrg/kit-demo.git',
      uilo: { examplesOrder: ['GeneratedDemo', 'BasicDemo'] },
    }),
  );
  for (const name of ['AdvancedDemo', 'GeneratedDemo']) {
    await writeFile(join(component, 'examples', `${name}.vue`), '<template><div /></template>\n');
  }

  execFileSync('node', [generate, '--root', root, '--docs', docs]);

  const page = await readFile(join(docs, 'zh-CN', 'components', 'demo.md'), 'utf8');
  const generated = page.indexOf('### GeneratedDemo');
  const basic = page.indexOf('### 基础用法');
  const advanced = page.indexOf('### AdvancedDemo');
  assert.ok(generated >= 0 && basic > generated && advanced > basic);
});

test('BasicDemo defaults to first without examplesOrder', async (t) => {
  const root = await tempRoot();
  t.after(() => rm(root, { recursive: true, force: true }));
  const component = join(root, 'basic', 'demo');
  const docs = join(root, 'docs');
  await writeComponent(component);
  await mkdir(join(docs, '.vitepress'), { recursive: true });
  await writeFile(
    join(component, 'package.json'),
    JSON.stringify({
      name: '@uilo/kit-demo',
      repository: 'https://github.com/UiloOrg/kit-demo.git',
    }),
  );
  for (const name of ['AdvancedDemo', 'GeneratedDemo']) {
    await writeFile(join(component, 'examples', `${name}.vue`), '<template><div /></template>\n');
  }

  execFileSync('node', [generate, '--root', root, '--docs', docs]);

  const page = await readFile(join(docs, 'zh-CN', 'components', 'demo.md'), 'utf8');
  const basic = page.indexOf('### 基础用法');
  const advanced = page.indexOf('### AdvancedDemo');
  const generated = page.indexOf('### GeneratedDemo');
  assert.ok(basic >= 0 && basic < advanced && advanced < generated);
});

test('scoped slot parameters are serialized for the docs table', async (t) => {
  const root = await tempRoot();
  t.after(() => rm(root, { recursive: true, force: true }));
  const component = join(root, 'basic', 'demo');
  const docs = join(root, 'docs');
  await writeComponent(component);
  await mkdir(join(docs, '.vitepress'), { recursive: true });
  await writeFile(
    join(component, 'src', 'demo.types.ts'),
    `export interface Props {}

export interface Emits {}

export interface Slots {
  item: (scope: { item: string; index: number }) => unknown;
}
`,
  );

  execFileSync('node', [generate, '--root', root, '--docs', docs]);

  const page = await readFile(join(docs, 'zh-CN', 'components', 'demo.md'), 'utf8');
  assert.match(page, /"name":"item","type":"string"/);
  assert.match(page, /"name":"index","type":"number"/);
});

test('union types stay inside one table cell', async (t) => {
  const root = await tempRoot();
  t.after(() => rm(root, { recursive: true, force: true }));
  await writeComponent(root);
  await writeFile(
    join(root, 'src', 'demo.types.ts'),
    `export interface Props {
  /** 是否禁用。 */
  disabled?: boolean;
}

export interface Emits {}

export interface Slots {}

export interface Expose {
  /** 根元素。 */
  root: HTMLAnchorElement | null;
  /** 聚焦。 */
  focus: () => void;
}
`,
  );

  execFileSync('node', [generate, '--root', root, '--standalone']);

  assert.match(await readFile(join(root, 'README.md'), 'utf8'), /HTMLAnchorElement \\\| null/);
});

test('referenced complex types are serialized for the docs table', async (t) => {
  const root = await tempRoot();
  t.after(() => rm(root, { recursive: true, force: true }));
  const component = join(root, 'basic', 'demo');
  const docs = join(root, 'docs');
  await writeComponent(component);
  await mkdir(join(docs, '.vitepress'), { recursive: true });
  await writeFile(
    join(component, 'src', 'demo.types.ts'),
    `export interface Option {
  /** Value. */
  value: string;
  /** Label. */
  label: string;
}

export interface Props {
  items?: Option[];
}

export interface Emits {}

export interface Slots {}
`,
  );

  execFileSync('node', [generate, '--root', root, '--docs', docs]);

  const page = await readFile(join(docs, 'zh-CN', 'components', 'demo.md'), 'utf8');
  assert.match(page, /"name":"Option"/);
  assert.match(page, /<TypesTable :types="types" :type-links="typeLinks" \/>/);
  assert.match(page, /"Option":"#type-Option"/);
});
test('Expose interface renders exposed methods API', async (t) => {
  const root = await tempRoot();
  t.after(() => rm(root, { recursive: true, force: true }));
  await writeComponent(root);
  await writeFile(
    join(root, 'src', 'demo.types.ts'),
    `export interface Props {
  /** 是否禁用。 */
  disabled?: boolean;
}

export interface Emits {}

export interface Slots {}

export interface Expose {
  /** 提交表单。 */
  submit(): void;
}
`,
  );

  execFileSync('node', [generate, '--root', root, '--standalone']);
  const content = await readFile(join(root, 'README.zh-CN.md'), 'utf8');
  assert.match(content, /### 实例方法/);
  assert.match(content, /`submit`/);
});

test('uilo.flushExamples marks generated example blocks as flush', async (t) => {
  const root = await tempRoot();
  t.after(() => rm(root, { recursive: true, force: true }));
  const component = join(root, 'basic', 'demo');
  const docs = join(root, 'docs');
  await writeComponent(component);
  await mkdir(join(docs, '.vitepress'), { recursive: true });
  await writeFile(
    join(component, 'package.json'),
    JSON.stringify({
      name: '@uilo/kit-demo',
      repository: 'https://github.com/UiloOrg/kit-demo.git',
      uilo: { flushExamples: true },
    }),
  );

  execFileSync('node', [generate, '--root', root, '--docs', docs]);

  const page = await readFile(join(docs, 'zh-CN', 'components', 'demo.md'), 'utf8');
  assert.match(page, /<ExampleBlock[^>]* flush>/);
});

test('@defaultEn localizes README default values', async (t) => {
  const root = await tempRoot();
  t.after(() => rm(root, { recursive: true, force: true }));
  await writeComponent(root);
  await writeFile(
    join(root, 'src', 'demo.types.ts'),
    `export interface Props {
  /**
   * 关闭按钮文案。
   * @default 内置“关闭”（随 locale）
   * @defaultEn Built-in "Close" (locale-aware)
   */
  closeLabel?: string;
}

export interface Emits {}

export interface Slots {}
`,
  );
  await writeFile(join(root, 'src', 'i18n', 'en-US.json'), '{}\n');
  execFileSync('node', [generate, '--root', root, '--standalone']);

  assert.match(
    await readFile(join(root, 'README.md'), 'utf8'),
    /Built-in "Close" \(locale-aware\)/,
  );
  assert.match(await readFile(join(root, 'README.zh-CN.md'), 'utf8'), /内置“关闭”（随 locale）/);
});

const EXTRA_CATEGORY_LABELS = {
  commons: { 'zh-CN': '基础能力', 'en-US': 'Foundations' },
  functions: { 'zh-CN': '前端函数', 'en-US': 'Functions' },
  hooks: { 'zh-CN': '组合式函数', 'en-US': 'Composables' },
};

const writeExtra = async (root, member, content, source = '') => {
  const dir = join(root, member);
  const [group, memberName] = member.split('/');
  const name = memberName;
  await mkdir(join(dir, 'content'), { recursive: true });
  await writeFile(
    join(dir, 'package.json'),
    JSON.stringify({
      name: `@uilo/kit-${name}`,
      version: '0.1.2',
      description: '包描述。',
      repository: `https://github.com/UiloOrg/kit-${name}.git`,
      uilo: { titles: { 'zh-CN': '示例能力', 'en-US': 'Sample ability' } },
    }),
  );
  await writeFile(
    join(dir, 'uilo.config.mjs'),
    `export default {
  docs: {
    package: {
      kind: 'library',
      name: '@uilo/kit-${name}',
      slug: 'kit-${name}',
      category: ${JSON.stringify(EXTRA_CATEGORY_LABELS[group] ?? group)},
    },
  },
};
`,
  );
  await writeFile(join(dir, 'content', 'zh-CN.md'), content.zh);
  await writeFile(join(dir, 'content', 'en-US.md'), content.en);
  if (source) {
    await mkdir(join(dir, 'src'), { recursive: true });
    await writeFile(join(dir, 'src', 'index.ts'), source);
  }
};

const extraContent = () => ({
  en: `Base styles for Uilo.

## Usage

\`\`\`ts
import '@uilo/kit-style/style.css';
\`\`\`

## Contents

- Tokens
`,
  zh: `Uilo 基础样式。

## 使用

\`\`\`ts
import '@uilo/kit-style/style.css';
\`\`\`

## 内容

- Tokens
`,
});

test('extras pages are generated from the content source with the component skeleton', async (t) => {
  const root = await tempRoot();
  t.after(() => rm(root, { recursive: true, force: true }));
  const docs = join(root, 'docs');
  await mkdir(join(docs, '.vitepress'), { recursive: true });
  await writeExtra(root, 'commons/style', extraContent());

  execFileSync('node', [generate, '--root', root, '--docs', docs]);

  const en = await readFile(join(docs, 'components', 'kit-style.md'), 'utf8');
  assert.match(en, /^---\ntitle: "Sample ability @uilo\/kit-style"\n---/);
  assert.match(en, /# Sample ability @uilo\/kit-style/);
  assert.match(en, /Base styles for Uilo\./);
  assert.match(
    en,
    /<p class="component-meta">Foundations · <DocLink href="https:\/\/github\.com\/UiloOrg\/kit-style"/,
  );
  assert.match(en, /## Install\n\n```bash\npnpm add @uilo\/kit-style\n```/);
  assert.match(en, /## Usage/);
  assert.match(en, /## Contents/);
  assert.doesNotMatch(en, /^# @uilo\/kit-style$/m);

  const zh = await readFile(join(docs, 'zh-CN', 'components', 'kit-style.md'), 'utf8');
  assert.match(zh, /^---\ntitle: "示例能力 @uilo\/kit-style"\n---/);
  assert.match(zh, /# 示例能力 @uilo\/kit-style/);
  assert.match(zh, /基础能力 · <DocLink href=/);
  assert.match(zh, /## 安装\n\n```bash\npnpm add @uilo\/kit-style\n```/);
  assert.match(zh, /## 内容/);
});

test('extras README is generated from the content source', async (t) => {
  const root = await tempRoot();
  t.after(() => rm(root, { recursive: true, force: true }));
  await writeExtra(root, 'commons/style', extraContent());
  const dir = join(root, 'commons', 'style');

  execFileSync('node', [generate, '--root', dir, '--standalone']);

  const en = await readFile(join(dir, 'README.md'), 'utf8');
  assert.match(en, /^# Sample ability @uilo\/kit-style/);
  assert.match(
    en,
    /English \| \[简体中文\]\(https:\/\/github\.com\/UiloOrg\/kit-style\/blob\/main\/README\.zh-CN\.md\)/,
  );
  assert.doesNotMatch(en, /Auto-generated/);
  assert.match(en, /https:\/\/uilo\.dev\/components\/kit-style/);
  assert.match(en, /## Install\n\n```bash\npnpm add @uilo\/kit-style\n```/);
  assert.match(en, /## Usage/);
  assert.match(en, /## Contents/);

  const zh = await readFile(join(dir, 'README.zh-CN.md'), 'utf8');
  assert.match(zh, /^# 示例能力 @uilo\/kit-style/);
  assert.match(
    zh,
    /\[English\]\(https:\/\/github\.com\/UiloOrg\/kit-style\/blob\/main\/README\.md\) \| 简体中文/,
  );
  assert.match(zh, /https:\/\/uilo\.dev\/zh-CN\/components\/kit-style/);
  assert.match(zh, /## 安装/);
  assert.match(zh, /## 内容/);
  assert.doesNotMatch(zh, /自动生成/);
});

test('extras examples are rendered on the page and README', async (t) => {
  const root = await tempRoot();
  t.after(() => rm(root, { recursive: true, force: true }));
  const docs = join(root, 'docs');
  await mkdir(join(docs, '.vitepress'), { recursive: true });
  await writeExtra(root, 'functions/canvas', extraContent());
  const dir = join(root, 'functions', 'canvas');
  await mkdir(join(dir, 'examples'), { recursive: true });
  await writeFile(
    join(dir, 'examples', 'BasicDemo.vue'),
    '<template><div>渲染图片</div></template>\n',
  );
  await writeFile(
    join(dir, 'examples', 'BasicDemo.en-US.vue'),
    '<template><div>Render image</div></template>\n',
  );

  execFileSync('node', [generate, '--root', root, '--docs', docs]);

  const en = await readFile(join(docs, 'components', 'kit-canvas.md'), 'utf8');
  assert.match(
    en,
    /## Examples\n\n<ExampleBlock :source="exampleSource1" component="canvas" example="BasicDemo" :playground="false">/,
  );
  assert.match(
    en,
    /import Example1 from '\.\.\/\.\.\/functions\/canvas\/examples\/BasicDemo\.en-US\.vue'/,
  );
  assert.match(
    en,
    /import exampleSource1 from '\.\.\/\.\.\/functions\/canvas\/examples\/BasicDemo\.en-US\.vue\?raw'/,
  );
  assert.match(en, /<Example1 \/>/);

  const zh = await readFile(join(docs, 'zh-CN', 'components', 'kit-canvas.md'), 'utf8');
  assert.match(zh, /## 示例/);
  assert.match(zh, /examples\/BasicDemo\.vue'/);

  execFileSync('node', [generate, '--root', dir, '--standalone']);

  const readme = await readFile(join(dir, 'README.md'), 'utf8');
  assert.match(readme, /## Examples\n\n```vue\n<template><div>Render image<\/div><\/template>/);
  const readmeZh = await readFile(join(dir, 'README.zh-CN.md'), 'utf8');
  assert.match(readmeZh, /## 示例\n\n```vue\n<template><div>渲染图片<\/div><\/template>/);
});

test('extras example with Chinese copy requires an English version', async (t) => {
  const root = await tempRoot();
  t.after(() => rm(root, { recursive: true, force: true }));
  const docs = join(root, 'docs');
  await mkdir(join(docs, '.vitepress'), { recursive: true });
  await writeExtra(root, 'functions/canvas', extraContent());
  const dir = join(root, 'functions', 'canvas');
  await mkdir(join(dir, 'examples'), { recursive: true });
  await writeFile(
    join(dir, 'examples', 'BasicDemo.vue'),
    '<template><div>渲染图片</div></template>\n',
  );

  assert.throws(
    () => execFileSync('node', [generate, '--root', root, '--docs', docs], { stdio: 'pipe' }),
    /provide BasicDemo\.en-US\.vue/,
  );
  assert.throws(
    () =>
      execFileSync('node', [generate, '--root', root, '--docs', docs, '--lang', 'zh-CN'], {
        stdio: 'pipe',
      }),
    /必须提供 BasicDemo\.en-US\.vue/,
  );
});

test('overlay extra is grouped under functions', async (t) => {
  const root = await tempRoot();
  t.after(() => rm(root, { recursive: true, force: true }));
  const docs = join(root, 'docs');
  await mkdir(join(docs, '.vitepress'), { recursive: true });
  await writeExtra(root, 'functions/overlay', extraContent());

  execFileSync('node', [generate, '--root', root, '--docs', docs]);

  const sidebar = JSON.parse(await readFile(join(docs, '.vitepress', 'sidebar.json'), 'utf8'));
  const links = (sections, text) =>
    sections.find((section) => section.text === text)?.items.map((item) => item.link) ?? [];
  assert.ok(links(sidebar['zh-CN'], '前端函数').includes('/zh-CN/components/kit-overlay'));
  assert.ok(!links(sidebar['zh-CN'], '基础能力').includes('/zh-CN/components/kit-overlay'));
  assert.ok(links(sidebar['en-US'], 'Functions').includes('/components/kit-overlay'));
  assert.ok(!links(sidebar['en-US'], 'Foundations').includes('/components/kit-overlay'));

  const zh = await readFile(join(docs, 'zh-CN', 'components', 'kit-overlay.md'), 'utf8');
  assert.match(zh, /前端函数 · <DocLink href=/);

  execFileSync('node', [generate, '--root', join(root, 'functions', 'overlay'), '--standalone']);
  assert.match(
    await readFile(join(root, 'functions', 'overlay', 'README.md'), 'utf8'),
    /Category: Functions/,
  );
});

test('extras without a content source fail with a clear error', async (t) => {
  const root = await tempRoot();
  t.after(() => rm(root, { recursive: true, force: true }));
  const dir = join(root, 'commons', 'style');
  await mkdir(dir, { recursive: true });
  await writeFile(
    join(dir, 'package.json'),
    JSON.stringify({
      name: '@uilo/kit-style',
      version: '0.1.2',
      repository: 'https://github.com/UiloOrg/kit-style.git',
      uilo: { titles: { 'zh-CN': '示例能力', 'en-US': 'Sample ability' } },
    }),
  );
  await writeFile(
    join(dir, 'uilo.config.mjs'),
    `export default {
  docs: {
    package: {
      kind: 'library',
      name: '@uilo/kit-style',
      slug: 'kit-style',
      category: { 'zh-CN': '基础能力', 'en-US': 'Foundations' },
    },
  },
};
`,
  );

  assert.throws(
    () => execFileSync('node', [generate, '--root', dir, '--standalone'], { stdio: 'pipe' }),
    /content\/en-US\.md/,
  );
});

const TSDOC_ZH_PATTERNS = [
  /## API/,
  /### 函数/,
  /#### `createWidget`/,
  /createWidget\(options: WidgetOptions\): string/,
  /<FunctionTable :params="fn0Params" :returns="fn0Returns" :type-links="typeLinks" \/>/,
  /<TypesTable :types="types" :type-links="typeLinks" \/>/,
  /"WidgetOptions":"#type-WidgetOptions"/,
  /创建组件。/,
  /"description":"组件选项。"/,
  /"description":"组件尺寸。"/,
  /### 变量/,
  /<ValueTable :values="values" :type-links="typeLinks" \/>/,
  /"name":"themeName"/,
  /"value":"'light'"/,
  /### 类/,
  /<ClassTable :classes="classes" :type-links="typeLinks" \/>/,
  /"signature":"new WidgetError\(message: string\)"/,
  /"kind":"enum"/,
  /"name":"Small","value":"'sm'"/,
  /import FunctionTable from '\.\.\/\.\.\/\.vitepress\/components\/FunctionTable\.vue'/,
  /import ValueTable from '\.\.\/\.\.\/\.vitepress\/components\/ValueTable\.vue'/,
];

const TSDOC_EN_PATTERNS = [
  /Create a widget\./,
  /"descriptionEn":"Widget options\."/,
  /"descriptionEn":"Widget name\."/,
];

const assertPatterns = (text, patterns) => {
  for (const pattern of patterns) assert.match(text, pattern);
};

test('extras API and types are generated from TSDoc', async (t) => {
  const root = await tempRoot();
  t.after(() => rm(root, { recursive: true, force: true }));
  const docs = join(root, 'docs');
  await mkdir(join(docs, '.vitepress'), { recursive: true });
  await writeExtra(
    root,
    'commons/style',
    extraContent(),
    `export interface WidgetOptions {
  /** 组件尺寸。 */
  size?: number;
}

/**
 * 创建组件。
 * @param options 组件选项。
 * @returns 组件名称。
 * @en Create a widget.
 * @paramEn options Widget options.
 * @returnsEn Widget name.
 */
export const createWidget = (options: WidgetOptions): string =>
  options.size === undefined ? 'widget' : String(options.size);

/** 默认主题。 */
export const themeName = 'light';

/** 尺寸枚举。 */
export enum WidgetSize {
  /** 小尺寸。 */
  Small = 'sm',
  /** 大尺寸。 */
  Large = 'lg',
}

/** 组件错误。 */
export class WidgetError extends Error {
  /**
   * 创建错误。
   * @param message 错误信息。
   */
  constructor(message: string) {
    super(message);
  }
}
`,
  );

  execFileSync('node', [generate, '--root', root, '--docs', docs]);

  assertPatterns(
    await readFile(join(docs, 'zh-CN', 'components', 'kit-style.md'), 'utf8'),
    TSDOC_ZH_PATTERNS,
  );
  assertPatterns(
    await readFile(join(docs, 'components', 'kit-style.md'), 'utf8'),
    TSDOC_EN_PATTERNS,
  );
});

test('extras API translations come from en-US.json', async (t) => {
  const root = await tempRoot();
  t.after(() => rm(root, { recursive: true, force: true }));
  const docs = join(root, 'docs');
  await mkdir(join(docs, '.vitepress'), { recursive: true });
  await writeExtra(
    root,
    'commons/style',
    extraContent(),
    `/** 创建组件。 */
export const createWidget = (): string => 'widget';
`,
  );
  const dir = join(root, 'commons', 'style');
  await mkdir(join(dir, 'src', 'i18n'), { recursive: true });
  await writeFile(
    join(dir, 'src', 'i18n', 'en-US.json'),
    `${JSON.stringify({ 'api.createWidget': 'Create a widget.' }, null, 2)}\n`,
  );

  execFileSync('node', [generate, '--root', root, '--docs', docs]);

  const en = await readFile(join(docs, 'components', 'kit-style.md'), 'utf8');
  assert.match(en, /Create a widget\./);
  assert.doesNotMatch(en, /创建组件/);
});

test('extras types link across packages', async (t) => {
  const root = await tempRoot();
  t.after(() => rm(root, { recursive: true, force: true }));
  const docs = join(root, 'docs');
  await mkdir(join(docs, '.vitepress'), { recursive: true });
  await writeExtra(
    root,
    'commons/style',
    extraContent(),
    `export interface StyleOptions {
  size?: SharedSize;
}

export const styleName = 'style';
`,
  );
  await writeExtra(root, 'commons/config', {
    en: `Shared config.

## Usage

\`\`\`ts
import '@uilo/kit-config';
\`\`\`
`,
    zh: `共享配置。

## 使用

\`\`\`ts
import '@uilo/kit-config';
\`\`\`
`,
  });
  const configDir = join(root, 'commons', 'config');
  await mkdir(join(configDir, 'src'), { recursive: true });
  await writeFile(join(configDir, 'src', 'index.ts'), "export type SharedSize = 'sm' | 'lg';\n");

  execFileSync('node', [generate, '--root', root, '--docs', docs]);

  const zh = await readFile(join(docs, 'zh-CN', 'components', 'kit-style.md'), 'utf8');
  assert.match(zh, /"SharedSize":"\.\/kit-config#type-SharedSize"/);
  assert.match(zh, /"StyleOptions":"#type-StyleOptions"/);
});

test('component content is inserted between examples and API', async (t) => {
  const root = await tempRoot();
  t.after(() => rm(root, { recursive: true, force: true }));
  await writeComponent(root);
  await mkdir(join(root, 'content'), { recursive: true });
  await writeFile(join(root, 'content', 'zh-CN.md'), '## 注意事项\n\n组件固定文案。\n');
  await writeFile(join(root, 'content', 'en-US.md'), '## Notes\n\nFixed copy.\n');

  execFileSync('node', [generate, '--root', root, '--standalone']);

  const zh = await readFile(join(root, 'README.zh-CN.md'), 'utf8');
  const en = await readFile(join(root, 'README.md'), 'utf8');
  assert.match(zh, /## 注意事项/);
  assert.match(en, /## Notes/);
  assert.ok(zh.indexOf('## 示例') < zh.indexOf('## 注意事项'));
  assert.ok(zh.indexOf('## 注意事项') < zh.indexOf('## API'));
});

test('component content requires both locales', async (t) => {
  const root = await tempRoot();
  t.after(() => rm(root, { recursive: true, force: true }));
  await writeComponent(root);
  await mkdir(join(root, 'content'), { recursive: true });
  await writeFile(join(root, 'content', 'zh-CN.md'), '## 注意事项\n');

  assert.throws(
    () => execFileSync('node', [generate, '--root', root, '--standalone'], { stdio: 'pipe' }),
    /content\/en-US\.md/,
  );
});

const DEMO_EXTRA_SOURCE = `/** 创建演示实例。 */
export const useDemo = (size: number): string => String(size);

/** 演示常量。 */
export const DEMO_VALUE = 'x';

/** 演示模式。 */
export enum DemoMode {
  /** 普通。 */
  Normal = 'normal',
}

/** 演示选项。 */
export interface DemoOptions {
  /** 尺寸。 */
  size?: number;
}

/** 演示错误。 */
export class DemoError extends Error {}
`;

test('component extra TSDoc API is documented in README', async (t) => {
  const root = await tempRoot();
  t.after(() => rm(root, { recursive: true, force: true }));
  await writeComponent(root);
  await writeFile(join(root, 'src', 'extra.ts'), DEMO_EXTRA_SOURCE);

  execFileSync('node', [generate, '--root', root, '--standalone']);

  const zh = await readFile(join(root, 'README.zh-CN.md'), 'utf8');
  assert.match(zh, /### 函数/);
  assert.match(zh, /useDemo/);
  assert.match(zh, /### 变量/);
  assert.match(zh, /DEMO_VALUE/);
  assert.match(zh, /### 类/);
  assert.match(zh, /DemoError/);
  assert.match(zh, /DemoOptions/);
});

test('component extra TSDoc API is documented in the docs page', async (t) => {
  const root = await tempRoot();
  t.after(() => rm(root, { recursive: true, force: true }));
  const component = join(root, 'basic', 'demo');
  const docs = join(root, 'docs');
  await writeComponent(component);
  await mkdir(join(docs, '.vitepress'), { recursive: true });
  await writeFile(join(component, 'src', 'extra.ts'), DEMO_EXTRA_SOURCE);

  execFileSync('node', [generate, '--root', root, '--docs', docs]);

  const page = await readFile(join(docs, 'zh-CN', 'components', 'demo.md'), 'utf8');
  assert.match(page, /<FunctionTable /);
  assert.match(page, /<ValueTable /);
  assert.match(page, /<ClassTable /);
  assert.match(page, /"name":"DemoOptions"/);
  assert.match(page, /"kind":"enum"/);
});

test('component content is inserted in the docs page', async (t) => {
  const root = await tempRoot();
  t.after(() => rm(root, { recursive: true, force: true }));
  const component = join(root, 'basic', 'demo');
  const docs = join(root, 'docs');
  await writeComponent(component);
  await mkdir(join(docs, '.vitepress'), { recursive: true });
  await mkdir(join(component, 'content'), { recursive: true });
  await writeFile(join(component, 'content', 'zh-CN.md'), '## 注意事项\n\n组件固定文案。\n');
  await writeFile(join(component, 'content', 'en-US.md'), '## Notes\n\nFixed copy.\n');

  execFileSync('node', [generate, '--root', root, '--docs', docs]);

  const zh = await readFile(join(docs, 'zh-CN', 'components', 'demo.md'), 'utf8');
  const en = await readFile(join(docs, 'components', 'demo.md'), 'utf8');
  assert.match(zh, /## 注意事项/);
  assert.match(en, /## Notes/);
  assert.ok(zh.indexOf('## 示例') < zh.indexOf('## 注意事项'));
  assert.ok(zh.indexOf('## 注意事项') < zh.indexOf('## API'));
});

const writeLibraryPackage = async (root, { bin, exportsField, files = {} } = {}) => {
  await mkdir(join(root, 'src'), { recursive: true });
  await mkdir(join(root, 'content'), { recursive: true });
  await writeFile(
    join(root, 'package.json'),
    JSON.stringify({
      name: '@uilo/kit-demo',
      version: '0.2.0',
      description: '演示库。',
      repository: 'https://github.com/UiloOrg/kit-demo.git',
      ...(bin ? { bin } : {}),
      ...(exportsField ? { exports: exportsField } : {}),
    }),
  );
  await writeFile(
    join(root, 'uilo.config.mjs'),
    `export default {
  docs: {
    package: {
      kind: '${bin ? 'cli' : 'library'}',
      name: '@uilo/kit-demo',
      slug: 'kit-demo',
      siteId: 'kit',
      sitePath: 'components/kit-demo',
      category: { 'zh-CN': '工具', 'en-US': 'Tools' },
    },
  },
};
`,
  );
  await writeFile(join(root, 'content', 'zh-CN.md'), '演示库说明。\n');
  await writeFile(join(root, 'content', 'en-US.md'), 'Demo library.\n');
  for (const [rel, content] of Object.entries(files)) {
    await mkdir(join(root, rel, '..'), { recursive: true });
    await writeFile(join(root, rel), content);
  }
};

test('library API is generated from mjs JSDoc and d.mts types', async (t) => {
  const root = await tempRoot();
  t.after(() => rm(root, { recursive: true, force: true }));
  await writeLibraryPackage(root, {
    exportsField: {
      '.': { types: './src/index.d.mts', import: './src/index.mjs' },
    },
    files: {
      'src/index.mjs': `/**
 * 拆分字符串。
 * @en Split text.
 * @param input 输入内容。
 * @paramEn input Input text.
 * @returns 拆分结果。
 * @returnsEn Split result.
 */
export const splitText = (input) => String(input).split('');
export const chunkText = (input) => [String(input)];
`,
      'src/index.d.mts': `/**
 * 分块选项。
 * @en Chunk options.
 */
export interface ChunkOptions {
  /**
   * 块大小。
   * @en Chunk size.
   */
  size?: number;
}

/**
 * 分块文本。
 * @en Chunk text.
 */
export declare const chunkText: (input: string, options?: ChunkOptions) => string[];

/**
 * 统计结果。
 * @en Stats result.
 */
export interface Stats {
  /**
   * 解析统计。
   * @en Parse stats.
   */
  stats: {
    /** 本次新解析文件数。 @en Files parsed in this run. */
    parsedFiles: number;
  };
}
`,
    },
  });
  await writeFile(
    join(root, 'uilo.config.mjs'),
    `export default {
  docs: {
    package: {
      kind: 'library',
      name: '@uilo/kit-demo',
      slug: 'kit-demo',
      siteId: 'kit',
      sitePath: 'components/kit-demo',
      category: { 'zh-CN': '工具', 'en-US': 'Tools' },
      input: { entry: 'src/index.mjs', types: ['src/index.d.mts'] },
    },
  },
};
`,
  );

  execFileSync('node', [generate, '--root', root, '--standalone']);

  const zh = await readFile(join(root, 'README.zh-CN.md'), 'utf8');
  assert.match(zh, /## API/);
  assert.match(zh, /#### `splitText`/);
  assert.match(zh, /拆分字符串。/);
  assert.match(zh, /输入内容。/);
  assert.match(zh, /拆分结果。/);
  assert.match(zh, /chunkText\(input: string, options\?: ChunkOptions\): string\[\]/);
  assert.match(zh, /#### `ChunkOptions`/);
  assert.match(zh, /块大小。/);
  assert.match(zh, /\*\*返回值\*\*：`string\[\]`/);
  const en = await readFile(join(root, 'README.md'), 'utf8');
  assert.match(en, /Split text\./);
  assert.match(en, /Input text\./);
  assert.match(en, /Chunk options\./);
  assert.match(en, /Chunk size\./);
  assert.match(en, /\*\*Returns\*\*: `string\[\]`/);
  assert.match(en, /Files parsed in this run\./);
  assert.doesNotMatch(en, /本次新解析文件数|\*\*Returns\*\*：/);
  assert.deepEqual(
    findSourceLocaleResidue(en, {
      locale: 'en-US',
      sourceLocale: 'zh-CN',
      skipLanguageSwitch: true,
    }),
    [],
  );
});

const CLI_DEMO_MESSAGES = {
  zh: {
    cli: {
      demo: {
        description: '演示命令行',
        root: '仓库根目录',
        json: '结构化输出',
        build: '构建项目',
        watch: '监听文件变化',
        format: '输出格式',
        target: '构建目标目录',
      },
    },
  },
  en: {
    cli: {
      demo: {
        description: 'Demo command line',
        root: 'Repository root',
        json: 'Structured output',
        build: 'Build project',
        watch: 'Watch files',
        format: 'Output format',
        target: 'Build target directory',
      },
    },
  },
};

const CLI_DEMO_SOURCE = `import { Command } from 'commander';
const t = (key) => key;
const program = new Command();
program
  .name('uilo-demo')
  .description(t('cli.demo.description'))
  .option('-r, --root <dir>', t('cli.demo.root'), '/tmp')
  .option('--json', t('cli.demo.json'));
program
  .command('build <target>')
  .alias('b')
  .description(t('cli.demo.build'))
  .argument('[extra]', t('cli.demo.target'))
  .option('--watch', t('cli.demo.watch'))
  .option('--format <type>', t('cli.demo.format'), 'esm');
program.parse();
`;

const CLI_DEMO_CONFIG = `export default {
  cli: {
    i18n: { source: 'zh-CN', default: 'en-US', locales: ['zh-CN', 'en-US'], dir: 'locales' },
  },
  docs: {
    package: {
      kind: 'cli',
      name: '@uilo/kit-demo',
      slug: 'kit-demo',
      siteId: 'kit',
      sitePath: 'cli/demo',
      category: { 'zh-CN': '命令行', 'en-US': 'CLI' },
    },
  },
};
`;

const writeCliDemo = async (root) => {
  await mkdir(join(root, 'locales'), { recursive: true });
  await writeFile(join(root, 'locales', 'zh-CN.json'), JSON.stringify(CLI_DEMO_MESSAGES.zh));
  await writeFile(join(root, 'locales', 'en-US.json'), JSON.stringify(CLI_DEMO_MESSAGES.en));
  await writeLibraryPackage(root, {
    bin: { 'uilo-demo': './src/cli.mjs' },
    files: { 'src/cli.mjs': CLI_DEMO_SOURCE },
  });
  await writeFile(join(root, 'uilo.config.mjs'), CLI_DEMO_CONFIG);
};

test('cli commands are parsed from Commander source with localized descriptions', async (t) => {
  const root = await tempRoot();
  t.after(() => rm(root, { recursive: true, force: true }));
  await writeCliDemo(root);

  execFileSync('node', [generate, '--root', root, '--standalone']);

  const zh = await readFile(join(root, 'README.zh-CN.md'), 'utf8');
  for (const pattern of [
    /## 命令/,
    /### `uilo-demo`/,
    /仓库根目录/,
    /`-r, --root`/,
    /`\/tmp`/,
    /### `build`/,
    /\*\*简称\*\*：`b`/,
    /构建项目/,
    /`target`/,
    /`extra`/,
    /`--watch`/,
    /`--format`/,
    /`esm`/,
  ]) {
    assert.match(zh, pattern);
  }
  const en = await readFile(join(root, 'README.md'), 'utf8');
  for (const pattern of [
    /Demo command line/,
    /Repository root/,
    /Build project/,
    /Output format/,
  ]) {
    assert.match(en, pattern);
  }
});

test('list overview uses configured path, title and tool metadata', async (t) => {
  const root = await tempRoot();
  t.after(() => rm(root, { recursive: true, force: true }));
  const dir = join(root, 'packages', 'demo');
  await writeLibraryPackage(dir, { files: { 'src/index.mjs': 'export const demo = 1;\n' } });
  await writeFile(
    join(dir, 'uilo.config.mjs'),
    `export default {
  docs: {
    package: {
      kind: 'library',
      name: '@uilo/demo',
      slug: 'demo',
      siteId: 'kit',
      sitePath: 'packages/demo',
      category: { 'zh-CN': '工具', 'en-US': 'Tools' },
      title: { 'zh-CN': '演示工具', 'en-US': 'Demo Tool' },
      summary: { 'zh-CN': '演示工具功能。', 'en-US': 'Demo tool summary.' },
      whenToUse: { 'zh-CN': '演示场景使用。', 'en-US': 'Use in demo cases.' },
    },
  },
};
`,
  );
  await writeFile(
    join(root, 'uilo.config.mjs'),
    `export default {
  docs: {
    site: {
      siteId: 'kit',
      input: { entries: [{ dir: 'packages/*', group: 'tools' }] },
      output: { root: 'docs' },
      categories: { tools: { label: { 'zh-CN': '工具', 'en-US': 'Tools' }, order: 10 } },
      overview: {
        path: 'tools',
        title: { 'zh-CN': '工具总览', 'en-US': 'Tools overview' },
        label: { 'zh-CN': '全部工具', 'en-US': 'All tools' },
      },
    },
  },
};
`,
  );

  execFileSync('node', [generate, '--root', root, '--docs', join(root, 'docs')]);

  const zh = await readFile(join(root, 'docs', 'zh-CN', 'tools', 'index.md'), 'utf8');
  assert.match(zh, /# 工具总览/);
  assert.match(zh, /### \[演示工具\]\(/);
  assert.match(zh, /\*\*何时使用\*\*：演示场景使用。/);
  const en = await readFile(join(root, 'docs', 'tools', 'index.md'), 'utf8');
  assert.match(en, /# Tools overview/);
  assert.match(en, /\*\*When to use\*\*: Use in demo cases\./);
  const sidebar = JSON.parse(
    await readFile(join(root, 'docs', '.vitepress', 'sidebar.json'), 'utf8'),
  );
  assert.equal(sidebar['zh-CN'][0].items[0].link, '/zh-CN/tools/');
  assert.equal(sidebar['en-US'][0].items[0].text, 'All tools');
  await assert.rejects(() =>
    readFile(join(root, 'docs', 'zh-CN', 'components', 'index.md'), 'utf8'),
  );
});

test('package input and output override docs source and README directories', async (t) => {
  const root = await tempRoot();
  t.after(() => rm(root, { recursive: true, force: true }));
  const input = join(root, 'docs-src');
  await mkdir(input, { recursive: true });
  await writeComponent(input);
  await mkdir(join(input, 'src', 'i18n'), { recursive: true });
  await writeFile(
    join(input, 'src', 'i18n', 'en-US.json'),
    JSON.stringify(
      {
        'props.disabled': 'Whether disabled.',
        'examples.BasicDemo': 'Basic usage',
        'examples.AdvancedDemo': 'Advanced usage',
      },
      null,
      2,
    ),
  );
  await writeFile(
    join(root, 'uilo.config.mjs'),
    `export default {
  docs: {
    package: {
      kind: 'component',
      name: 'UDemo',
      slug: 'demo',
      input: { root: 'docs-src' },
      output: { root: 'dist-readme' },
    },
  },
};
`,
  );

  execFileSync('node', [generate, '--root', root, '--standalone']);
  const readme = await readFile(join(root, 'dist-readme', 'README.md'), 'utf8');
  assert.match(readme, /## API/);
  assert.match(readme, /UDemo/);
  await assert.rejects(() => readFile(join(root, 'README.md'), 'utf8'));

  execFileSync('node', [generate, '--root', root, '--check', '--readmes']);
});

test('site input explicitly declares entries and output overrides docs directory', async (t) => {
  const root = await tempRoot();
  t.after(() => rm(root, { recursive: true, force: true }));
  await writeExtra(root, 'modules/demo', extraContent());
  await mkdir(join(root, 'modules', 'demo', 'examples'), { recursive: true });
  await writeFile(
    join(root, 'modules', 'demo', 'examples', 'BasicDemo.vue'),
    '<template><div /></template>\n',
  );
  await writeFile(
    join(root, 'modules', 'demo', 'examples', 'BasicDemo.en-US.vue'),
    '<template><div /></template>\n',
  );
  await writeFile(
    join(root, 'uilo.config.mjs'),
    `export default {
  docs: {
    site: {
      siteId: 'platform',
      input: { entries: [{ dir: 'modules/demo', group: 'tools' }] },
      output: { root: 'site-docs' },
      routes: { library: 'libs' },
    },
  },
};
`,
  );

  execFileSync('node', [generate, '--root', root]);

  const page = await readFile(join(root, 'site-docs', 'libs', 'kit-demo.md'), 'utf8');
  assert.match(page, /kit-demo/);
  assert.match(
    page,
    /import Example1 from '\.\.\/\.\.\/modules\/demo\/examples\/BasicDemo\.en-US\.vue'/,
  );
  await assert.rejects(() => readFile(join(root, 'docs', 'libs', 'kit-demo.md'), 'utf8'));
  const manifest = JSON.parse(
    await readFile(join(root, 'site-docs', '.uilo-docs', 'manifest.json'), 'utf8'),
  );
  assert.equal(manifest.entries[0].slug, 'kit-demo');
  assert.equal(manifest.entries[0].group, 'tools');
});

const writeLibraryAt = async (dir, { name = '@uilo/kit-demo', slug = 'kit-demo' } = {}) => {
  await mkdir(join(dir, 'content'), { recursive: true });
  await writeFile(
    join(dir, 'package.json'),
    JSON.stringify({
      name,
      version: '0.1.0',
      repository: `https://github.com/UiloOrg/${slug}.git`,
    }),
  );
  await writeFile(
    join(dir, 'uilo.config.mjs'),
    `export default {
  docs: {
    package: {
      kind: 'library',
      name: ${JSON.stringify(name)},
      slug: ${JSON.stringify(slug)},
    },
  },
};
`,
  );
  await writeFile(join(dir, 'content', 'zh-CN.md'), '中文说明。\n\n## 用法\n\n内容。\n');
  await writeFile(join(dir, 'content', 'en-US.md'), 'English intro.\n\n## Usage\n\nContent.\n');
};

test('package input roles support custom files, globs, localized sources and output paths', async (t) => {
  const root = await tempRoot();
  t.after(() => rm(root, { recursive: true, force: true }));
  const input = join(root, 'sources');
  await mkdir(join(input, 'meta'), { recursive: true });
  await mkdir(join(input, 'code'), { recursive: true });
  await mkdir(join(input, 'demos', 'zh'), { recursive: true });
  await mkdir(join(input, 'demos', 'en'), { recursive: true });
  await mkdir(join(input, 'guide', 'zh'), { recursive: true });
  await mkdir(join(input, 'guide', 'en'), { recursive: true });
  await mkdir(join(input, 'translations'), { recursive: true });
  await mkdir(join(input, 'templates'), { recursive: true });
  await writeFile(
    join(input, 'meta', 'package.json'),
    JSON.stringify({
      name: '@uilo/kit-custom',
      version: '0.2.0',
      repository: 'https://github.com/UiloOrg/kit-custom.git',
    }),
  );
  await writeFile(
    join(input, 'meta', 'custom.ts'),
    `export const meta = {
  name: 'UCustom',
  category: 'basic',
  i18n: {
    'zh-CN': { title: '自定义组件', description: '中文描述。' },
    'en-US': { title: 'Custom', description: 'English description.' },
  },
} as const;
`,
  );
  await writeFile(
    join(input, 'code', 'custom.types.ts'),
    `export interface Props {
  /** 是否禁用。 */
  disabled?: boolean;
}

export interface Emits {}
export interface Slots {}
`,
  );
  await writeFile(
    join(input, 'code', 'example.spec.ts'),
    `export interface Props { broken?: never }\n`,
  );
  await writeFile(
    join(input, 'demos', 'zh', 'BasicDemo.vue'),
    '<template><div>中文示例</div></template>\n',
  );
  await writeFile(
    join(input, 'demos', 'en', 'BasicDemo.vue'),
    '<template><div>English demo</div></template>\n',
  );
  await writeFile(
    join(input, 'demos', 'zh', 'AdvancedDemo.vue'),
    '<template><div>中文进阶</div></template>\n',
  );
  await writeFile(
    join(input, 'demos', 'en', 'AdvancedDemo.vue'),
    '<template><div>English advanced</div></template>\n',
  );
  await writeFile(join(input, 'guide', 'zh', '01.md'), '中文正文第一段。');
  await writeFile(join(input, 'guide', 'zh', '02.md'), '中文正文第二段。');
  await writeFile(join(input, 'guide', 'en', '01.md'), 'English body one.');
  await writeFile(join(input, 'guide', 'en', '02.md'), 'English body two.');
  await writeFile(
    join(input, 'translations', 'zh-CN.json'),
    JSON.stringify({
      'examples.BasicDemo': '基础用法',
      'examples.AdvancedDemo': '进阶用法',
      'props.disabled': '禁用',
    }),
  );
  await writeFile(
    join(input, 'translations', 'en-US.json'),
    JSON.stringify({
      'examples.BasicDemo': 'Basic usage',
      'examples.AdvancedDemo': 'Advanced usage',
      'props.disabled': 'Disable',
    }),
  );
  await writeFile(
    join(input, 'templates', 'readme.ejs'),
    'Auto-generated custom\n\n<%= title %>\n\n<%= content %>\n\n<%= examples %>\n\n<%= api %>\n\n<%= languageSwitch %>\n',
  );
  await writeFile(
    join(root, 'uilo.config.mjs'),
    `export default {
  docs: {
    package: {
      kind: 'component',
      name: 'UCustom',
      slug: 'custom',
      input: {
        root: 'sources',
        packageJson: 'meta/package.json',
        meta: 'meta/custom.ts',
        source: ['code/**/*.ts', '!code/**/*.spec.ts'],
        examples: {
          'zh-CN': 'demos/zh/*.vue',
          'en-US': 'demos/en/*.vue',
        },
        content: {
          'zh-CN': 'guide/zh/*.md',
          'en-US': 'guide/en/*.md',
        },
        i18n: 'translations/{locale}.json',
        templates: { readme: 'templates/readme.ejs' },
      },
      output: {
        root: 'built/readmes',
        readme: {
          'en-US': 'en/README.md',
          'zh-CN': 'zh/README.{locale}.md',
        },
      },
    },
  },
};
`,
  );

  execFileSync('node', [generate, '--root', root, '--standalone']);
  const en = await readFile(join(root, 'built', 'readmes', 'en', 'README.md'), 'utf8');
  assert.match(en, /Auto-generated custom/);
  assert.match(en, /UCustom Custom/);
  assert.match(en, /English demo/);
  assert.match(en, /Basic usage/);
  assert.match(en, /Advanced usage/);
  assert.match(en, /English body one/);
  assert.match(en, /English body two/);
  assert.match(en, /disabled/);
  assert.doesNotMatch(en, /broken/);
  assert.match(en, /built\/readmes\/zh\/README\.zh-CN\.md/);
  const zh = await readFile(join(root, 'built', 'readmes', 'zh', 'README.zh-CN.md'), 'utf8');
  assert.match(zh, /自定义组件/);
  assert.match(zh, /中文示例/);
  assert.match(zh, /基础用法/);
  assert.match(zh, /进阶用法/);
  assert.match(zh, /中文正文第二段/);
  await assert.rejects(() => readFile(join(root, 'README.md'), 'utf8'));

  execFileSync('node', [generate, '--root', root, '--check', '--readmes']);
});

test('site input globs/ignore and separate output paths work for arbitrary layouts', async (t) => {
  const root = await tempRoot();
  t.after(() => rm(root, { recursive: true, force: true }));
  await writeLibraryAt(join(root, 'workspace', 'packages', 'alpha'), {
    name: '@uilo/kit-alpha',
    slug: 'kit-alpha',
  });
  await writeLibraryAt(join(root, 'workspace', 'packages', 'internal'), {
    name: '@uilo/kit-internal',
    slug: 'kit-internal',
  });
  await writeFile(
    join(root, 'uilo.config.mjs'),
    `export default {
  docs: {
    site: {
      siteId: 'platform',
      routes: { library: 'libs' },
      input: {
        root: 'workspace',
        entries: [
          { dir: 'packages/*', group: 'ui', ignore: 'packages/internal/**' },
        ],
      },
      output: {
        root: 'site-output',
        pages: 'content',
        sidebar: 'config/sidebar.json',
        manifest: 'meta/manifest.json',
        missing: 'meta/missing.json',
      },
    },
  },
};
`,
  );

  execFileSync('node', [generate, '--root', root, '--with-readmes']);

  assert.ok(
    (await readFile(join(root, 'site-output', 'content', 'libs', 'kit-alpha.md'), 'utf8')).includes(
      'kit-alpha',
    ),
  );
  assert.ok(
    (
      await readFile(join(root, 'site-output', 'content', 'zh-CN', 'libs', 'kit-alpha.md'), 'utf8')
    ).includes('kit-alpha'),
  );
  await assert.rejects(() =>
    readFile(join(root, 'site-output', 'content', 'libs', 'kit-internal.md'), 'utf8'),
  );
  await assert.rejects(() => readFile(join(root, 'docs', 'libs', 'kit-alpha.md'), 'utf8'));
  const sidebar = JSON.parse(
    await readFile(join(root, 'site-output', 'config', 'sidebar.json'), 'utf8'),
  );
  assert.ok(Array.isArray(sidebar['en-US']));
  const manifest = JSON.parse(
    await readFile(join(root, 'site-output', 'meta', 'manifest.json'), 'utf8'),
  );
  assert.deepEqual(
    manifest.entries.map((entry) => [entry.slug, entry.group]),
    [['kit-alpha', 'ui']],
  );
  assert.equal(manifest.missing, 'meta/missing.json');
  assert.doesNotMatch(
    await readFile(join(root, 'workspace', 'packages', 'alpha', 'README.md'), 'utf8'),
    /Auto-generated/,
  );
  assert.doesNotMatch(
    await readFile(join(root, 'workspace', 'packages', 'alpha', 'README.zh-CN.md'), 'utf8'),
    /自动生成/,
  );
  await assert.rejects(() =>
    readFile(join(root, 'workspace', 'packages', 'internal', 'README.md'), 'utf8'),
  );
});

test('glob path errors report unmatched patterns and ambiguous single files', async (t) => {
  const root = await tempRoot();
  t.after(() => rm(root, { recursive: true, force: true }));
  await mkdir(join(root, 'workspace', 'packages'), { recursive: true });
  await writeFile(
    join(root, 'uilo.config.mjs'),
    `export default {
  docs: {
    site: {
      siteId: 'platform',
      input: { root: 'workspace', entries: [{ dir: 'missing/*', group: 'ui' }] },
      output: { root: 'out' },
    },
  },
};
`,
  );
  assert.throws(
    () => execFileSync('node', [generate, '--root', root], { stdio: 'pipe' }),
    /未匹配到目录/,
  );

  const packageRoot = await tempRoot();
  t.after(() => rm(packageRoot, { recursive: true, force: true }));
  await writeComponent(packageRoot);
  await mkdir(join(packageRoot, 'api'), { recursive: true });
  await writeFile(join(packageRoot, 'api', 'a.ts'), 'export const a = 1;\n');
  await writeFile(join(packageRoot, 'api', 'b.ts'), 'export const b = 1;\n');
  await writeFile(
    join(packageRoot, 'uilo.config.mjs'),
    `export default {
  docs: {
    package: {
      kind: 'component',
      name: 'UDemo',
      slug: 'demo',
      input: { entry: 'api/*.ts' },
      output: { root: 'built' },
    },
  },
};
`,
  );
  assert.throws(
    () =>
      execFileSync('node', [generate, '--root', packageRoot, '--standalone'], { stdio: 'pipe' }),
    /匹配到多个文件/,
  );
});

test('public package entry exports only usable plugin and build APIs', async () => {
  const mod = await import('../src/index.mjs');
  assert.deepEqual(Object.keys(mod).sort(), [
    'buildReadme',
    'buildSite',
    'checkDocs',
    'definePlugin',
    'scanDocsLanguage',
  ]);
});

test('programmatic buildReadme returns written README paths', async (t) => {
  const root = await tempRoot();
  t.after(() => rm(root, { recursive: true, force: true }));
  await writeComponent(root);
  const mod = await import('../src/index.mjs');

  const result = await mod.buildReadme({ root });

  assert.equal(result.command, 'readme');
  assert.equal(result.entries, 1);
  assert.equal(typeof result.outputDir, 'string');
  assert.deepEqual(result.readmes.sort(), [join(root, 'README.md'), join(root, 'README.zh-CN.md')]);
});

test('programmatic checkDocs returns the validated entry count', async (t) => {
  const root = await tempRoot();
  t.after(() => rm(root, { recursive: true, force: true }));
  await writeComponent(root);
  await writeFile(
    join(root, 'src', 'i18n', 'en-US.json'),
    JSON.stringify(
      {
        'props.disabled': 'Whether disabled.',
        'examples.BasicDemo': 'Basic usage',
        'examples.AdvancedDemo': 'Advanced usage',
      },
      null,
      2,
    ),
  );
  const mod = await import('../src/index.mjs');
  await mod.buildReadme({ root });

  const result = await mod.checkDocs({
    root,
    standalone: true,
    checkReadmes: true,
  });

  assert.equal(result.command, 'check');
  assert.equal(result.entries, 1);
  assert.deepEqual(result.readmes, []);
});

test('programmatic buildSite returns site metadata and generated README paths', async (t) => {
  const root = await tempRoot();
  t.after(() => rm(root, { recursive: true, force: true }));
  const pkgDir = join(root, 'packages', 'guide');
  await mkdir(join(pkgDir, 'content'), { recursive: true });
  await writeFile(
    join(pkgDir, 'package.json'),
    JSON.stringify({
      name: '@uilo/guide-demo',
      repository: 'https://github.com/UiloOrg/guide-demo.git',
    }),
  );
  await writeFile(
    join(pkgDir, 'uilo.config.mjs'),
    `export default { docs: { package: { kind: 'guide', name: 'Guide', slug: 'guide' } } };\n`,
  );
  await writeFile(join(pkgDir, 'content', 'zh-CN.md'), '指南正文。\n');
  await writeFile(join(pkgDir, 'content', 'en-US.md'), 'Guide body.\n');
  await writeFile(
    join(root, 'package.json'),
    JSON.stringify({ name: '@uilo/root', private: true }),
  );
  await writeFile(
    join(root, 'uilo.config.mjs'),
    `export default { docs: { site: { siteId: 'kit', input: { entries: [{ dir: ['packages/*'], group: 'guide' }] }, output: { root: 'docs', nav: 'nav/plugin.json' }, nav: { 'en-US': [{ text: 'Site nav', link: '/site/' }] }, sidebar: { 'en-US': [{ text: 'Site sidebar', items: [] }] }, plugins: [{ name: 'nav-probe', render(ctx) { ctx.addNav('en-US', { text: 'Guide', link: '/guide/' }); } }] } } };\n`,
  );
  const mod = await import('../src/index.mjs');

  const result = await mod.buildSite({ root, withReadmes: true });

  assert.equal(result.command, 'site');
  assert.equal(result.entries, 1);
  assert.equal(result.siteId, 'kit');
  assert.equal(result.outputDir, join(root, 'docs'));
  assert.deepEqual(result.readmes.sort(), [
    join(pkgDir, 'README.md'),
    join(pkgDir, 'README.zh-CN.md'),
  ]);
  assert.deepEqual(JSON.parse(await readFile(join(root, 'docs', 'nav', 'plugin.json'), 'utf8')), {
    'zh-CN': [],
    'en-US': [
      { text: 'Site nav', link: '/site/' },
      { text: 'Guide', link: '/guide/' },
    ],
  });
  const sidebar = JSON.parse(
    await readFile(join(root, 'docs', '.vitepress', 'sidebar.json'), 'utf8'),
  );
  assert.ok(sidebar['en-US'].some((item) => item.text === 'Site sidebar'));
});

test('site templates override overview/theme pages and check validates syntax', async (t) => {
  const root = await tempRoot();
  t.after(() => rm(root, { recursive: true, force: true }));
  const pkgDir = join(root, 'packages', 'basic');
  await writeComponent(pkgDir);
  await writeFile(
    join(pkgDir, 'uilo.config.mjs'),
    `export default { docs: { package: { kind: 'component', name: 'Demo', slug: 'demo' } } };\n`,
  );
  await writeFile(
    join(root, 'package.json'),
    JSON.stringify({ name: '@uilo/root', private: true }),
  );
  await mkdir(join(root, 'templates'), { recursive: true });
  const overviewTemplate = join(root, 'templates', 'overview.ejs');
  await writeFile(overviewTemplate, '# OVR <%= style %> <%= entries.length %>\n\n<%- content %>\n');
  await writeFile(
    join(root, 'templates', 'theme.ejs'),
    '# THEME <%= theme.title %>\n\n<%- content %>\n',
  );
  await writeFile(
    join(root, 'uilo.config.mjs'),
    `export default { docs: { site: { siteId: 'kit', input: { entries: [{ dir: ['packages/*'], group: 'basic' }] }, output: { root: 'docs' }, overview: { style: 'gallery', title: { 'zh-CN': '总览', 'en-US': 'Overview' } }, themePage: { 'en-US': { title: 'Theme', lead: 'Lead', overview: 'All', sections: [{ title: 'One', body: 'Body' }] } }, templates: { overview: 'templates/overview.ejs', theme: 'templates/theme.ejs' } } } };\n`,
  );
  const mod = await import('../src/index.mjs');

  await mod.buildSite({ root });

  const overview = await readFile(join(root, 'docs', 'components', 'index.md'), 'utf8');
  assert.match(overview, /^# OVR gallery 1\n/);
  const theme = await readFile(join(root, 'docs', 'components', 'theme-customize.md'), 'utf8');
  assert.match(theme, /^# THEME Theme\n/);

  await writeFile(overviewTemplate, '<% if (\n');
  await assert.rejects(() => mod.checkDocs({ root }), /docs\.site\.templates\.overview/);
});

test('dry-run writes nothing and json emits structured logs', async (t) => {
  const root = await tempRoot();
  t.after(() => rm(root, { recursive: true, force: true }));
  await mkdir(join(root, 'content'), { recursive: true });
  await writeFile(
    join(root, 'package.json'),
    JSON.stringify({
      name: '@uilo/guide-demo',
      repository: 'https://github.com/UiloOrg/guide-demo.git',
    }),
  );
  await writeFile(join(root, 'content', 'zh-CN.md'), '指南正文。\n');
  await writeFile(join(root, 'content', 'en-US.md'), 'Guide body.\n');
  await writeFile(
    join(root, 'uilo.config.mjs'),
    `export default {
  docs: { package: { kind: 'guide', name: 'Guide', slug: 'guide' } },
};
`,
  );

  execFileSync('node', [generate, '--root', root, '--standalone', '--dry-run']);
  await assert.rejects(() => readFile(join(root, 'README.md'), 'utf8'));

  const stdout = execFileSync('node', [cli, '--json', '--root', root, '--standalone'], {
    encoding: 'utf8',
  });
  const records = stdout
    .trim()
    .split('\n')
    .filter(Boolean)
    .map((line) => JSON.parse(line));
  assert.ok(
    records.some((record) => record.level === 'info' && record.code === 'cli.docs.generatedReadme'),
  );
  assert.match(await readFile(join(root, 'README.md'), 'utf8'), /Guide/);

  assert.throws(
    () =>
      execFileSync('node', [cli, '--json', '--root', root, 'readme', '--component', 'missing'], {
        stdio: 'pipe',
      }),
    (error) => {
      const record = JSON.parse(error.stderr.toString('utf8').trim());
      return record.level === 'error' && record.code === 'cli.docs.error';
    },
  );
});

test('check honors --only and component selection filters README generation', async (t) => {
  const root = await tempRoot();
  t.after(() => rm(root, { recursive: true, force: true }));
  const alpha = join(root, 'basic', 'alpha');
  const beta = join(root, 'basic', 'beta');
  await writeComponent(alpha);
  await writeComponent(beta);
  await writeFile(
    join(alpha, 'src', 'i18n', 'en-US.json'),
    JSON.stringify(
      {
        'props.disabled': 'Whether disabled.',
        'examples.BasicDemo': 'Basic usage',
        'examples.AdvancedDemo': 'Advanced usage',
      },
      null,
      2,
    ),
  );

  execFileSync('node', [generate, '--root', root, '--check', '--only', 'basic/alpha']);
  assert.throws(
    () => execFileSync('node', [generate, '--root', root, '--check'], { stdio: 'pipe' }),
    /slug 重复|missing English copy/,
  );

  execFileSync('node', [generate, '--root', root, '--component', 'beta']);
  assert.match(await readFile(join(beta, 'README.md'), 'utf8'), /UDemo/);
  await assert.rejects(() => readFile(join(alpha, 'README.md'), 'utf8'));
});

test('site regeneration only removes previous manifest pages and keeps manual files', async (t) => {
  const root = await tempRoot();
  t.after(() => rm(root, { recursive: true, force: true }));
  const packages = join(root, 'packages');
  for (const slug of ['alpha', 'beta']) {
    const dir = join(packages, slug);
    await writeComponent(dir);
    await writeFile(
      join(dir, 'uilo.config.mjs'),
      `export default {
  docs: {
    package: {
      kind: 'component',
      name: 'UDemo',
      slug: ${JSON.stringify(slug)},
    },
  },
};
`,
    );
  }
  await writeFile(
    join(root, 'uilo.config.mjs'),
    `export default {
  docs: {
    site: {
      siteId: 'kit',
      input: { root: 'packages', entries: [{ dir: '*', group: 'basic' }] },
      output: { root: 'docs' },
    },
  },
};
`,
  );

  execFileSync('node', [generate, '--root', root]);
  const manual = join(root, 'docs', 'zh-CN', 'components', 'manual.md');
  await writeFile(manual, '# manual\n');
  await rm(join(packages, 'beta'), { recursive: true, force: true });
  execFileSync('node', [generate, '--root', root]);

  assert.match(await readFile(manual, 'utf8'), /manual/);
  assert.match(
    await readFile(join(root, 'docs', 'zh-CN', 'components', 'alpha.md'), 'utf8'),
    /UDemo/,
  );
  await assert.rejects(() =>
    readFile(join(root, 'docs', 'zh-CN', 'components', 'beta.md'), 'utf8'),
  );
});

test('README rewrites site-base links to absolute docs URLs', async (t) => {
  const root = await tempRoot();
  t.after(() => rm(root, { recursive: true, force: true }));
  await writeComponent(root);
  await mkdir(join(root, 'content'), { recursive: true });
  await writeFile(
    join(root, 'content', 'zh-CN.md'),
    '配置见 [DocsConfig](/zh-CN/packages/config#type-DocsConfig)。\n',
  );
  await writeFile(
    join(root, 'content', 'en-US.md'),
    'See [DocsConfig](/packages/config#type-DocsConfig).\n',
  );
  await writeFile(
    join(root, 'uilo.config.mjs'),
    `export default {
  docs: {
    package: {
      kind: 'component',
      name: 'UDemo',
      slug: 'demo',
      siteId: 'cli',
      sitePath: 'components/demo',
    },
  },
};
`,
  );
  execFileSync('node', [generate, '--root', root, '--standalone']);
  assert.match(
    await readFile(join(root, 'README.zh-CN.md'), 'utf8'),
    /https:\/\/uiloorg\.github\.io\/cli\/zh-CN\/packages\/config#type-DocsConfig/,
  );
  assert.match(
    await readFile(join(root, 'README.md'), 'utf8'),
    /https:\/\/uiloorg\.github\.io\/cli\/packages\/config#type-DocsConfig/,
  );
});

test('site entries ignore supports glob patterns', async (t) => {
  const root = await tempRoot();
  t.after(() => rm(root, { recursive: true, force: true }));
  for (const slug of ['alpha', 'internal']) {
    const dir = join(root, 'packages', slug);
    await writeComponent(dir);
    await writeFile(
      join(dir, 'uilo.config.mjs'),
      `export default {
  docs: {
    package: { kind: 'component', name: 'UDemo', slug: ${JSON.stringify(slug)} },
  },
};
`,
    );
  }
  await writeFile(
    join(root, 'uilo.config.mjs'),
    `export default {
  docs: {
    site: {
      siteId: 'kit',
      input: { entries: [{ dir: 'packages/*', group: 'basic' }] },
      output: { root: 'docs' },
      ignore: 'packages/internal/**',
    },
  },
};
`,
  );
  execFileSync('node', [generate, '--root', root]);
  assert.match(await readFile(join(root, 'docs', 'components', 'alpha.md'), 'utf8'), /UDemo/);
  await assert.rejects(() => readFile(join(root, 'docs', 'components', 'internal.md'), 'utf8'));
});

test('nested area pages use relative example and theme imports from the copied location', async (t) => {
  const root = await tempRoot();
  t.after(() => rm(root, { recursive: true, force: true }));
  const dir = join(root, 'packages', 'alpha');
  await writeComponent(dir);
  await writeFile(
    join(dir, 'uilo.config.mjs'),
    `export default {
  docs: {
    package: { kind: 'component', name: 'UDemo', slug: 'alpha' },
  },
};
`,
  );
  await writeFile(
    join(root, 'uilo.config.mjs'),
    `export default {
  docs: {
    site: {
      siteId: 'kit',
      input: { entries: [{ dir: 'packages/alpha', group: 'basic' }] },
      output: { root: 'docs' },
      areas: [
        {
          id: 'guides',
          path: 'guides/components',
          title: { 'zh-CN': '指南', 'en-US': 'Guides' },
          kinds: ['component'],
        },
      ],
    },
  },
};
`,
  );
  execFileSync('node', [generate, '--root', root]);
  const areaPage = await readFile(join(root, 'docs', 'guides', 'components', 'alpha.md'), 'utf8');
  assert.match(areaPage, /from '\.\.\/\.\.\/\.\.\/packages\/alpha\/examples\/BasicDemo\.vue'/);
  assert.match(areaPage, /from '\.\.\/\.\.\/\.vitepress\/components\/DocLink\.vue'/);
  const page = await readFile(join(root, 'docs', 'components', 'alpha.md'), 'utf8');
  assert.match(page, /from '\.\.\/\.\.\/packages\/alpha\/examples\/BasicDemo\.vue'/);
  assert.match(page, /from '\.\.\/\.vitepress\/components\/DocLink\.vue'/);
});

test('site build writes deterministic llms index and full output and folds README API', async (t) => {
  const root = await tempRoot();
  t.after(() => rm(root, { recursive: true, force: true }));
  await writeExtra(root, 'commons/style', extraContent(), 'export function demo(): void {}\n');
  await writeFile(
    join(root, 'commons', 'style', 'uilo.config.mjs'),
    `export default {
  docs: {
    package: {
      kind: 'library',
      name: '@uilo/kit-style',
      slug: 'kit-style',
      readmeApi: 'collapsible',
      siteId: 'kit',
      sitePath: 'components/kit-style',
      category: 'foundations',
    },
  },
};
`,
  );
  await writeFile(
    join(root, 'uilo.config.mjs'),
    `export default {
  docs: {
    site: {
      siteId: 'kit',
      title: 'Kit Docs',
      description: { 'zh-CN': '组件文档', 'en-US': 'Component docs' },
      readmes: true,
      input: { entries: [{ dir: 'commons/style', group: 'foundations' }] },
      output: { root: 'docs' },
    },
  },
};
`,
  );
  execFileSync('node', [generate, '--root', root]);
  const index = await readFile(join(root, 'docs', 'public', 'llms.txt'), 'utf8');
  assert.match(index, /^# Kit Docs/m);
  assert.match(index, /Component docs/);
  assert.match(index, /kit\/components\/kit-style/);
  const full = await readFile(join(root, 'docs', 'public', 'llms-full.txt'), 'utf8');
  assert.match(full, /Base styles for Uilo\./);
  assert.doesNotMatch(full, /<script setup>/);
  const readme = await readFile(join(root, 'commons', 'style', 'README.md'), 'utf8');
  assert.match(readme, /<details>\n<summary>API reference \(expand\)<\/summary>/);
  assert.ok(readme.indexOf('Base styles for Uilo.') < readme.indexOf('## API'));

  const second = await readFile(join(root, 'docs', 'public', 'llms-full.txt'), 'utf8');
  execFileSync('node', [generate, '--root', root]);
  assert.equal(await readFile(join(root, 'docs', 'public', 'llms-full.txt'), 'utf8'), second);
});

test('site llms index and full output include configured agent sections per locale', async (t) => {
  const root = await tempRoot();
  t.after(() => rm(root, { recursive: true, force: true }));
  await writeExtra(root, 'commons/style', extraContent());
  await writeFile(
    join(root, 'uilo.config.mjs'),
    `export default {
  docs: {
    site: {
      siteId: 'kit',
      title: 'Kit Docs',
      description: { 'zh-CN': '组件文档', 'en-US': 'Component docs' },
      input: { entries: [{ dir: 'commons/style', group: 'foundations' }] },
      output: { root: 'docs' },
      llms: {
        sections: [
          {
            title: { 'zh-CN': 'Agent 接入', 'en-US': 'Agent setup' },
            links: [
              {
                title: { 'zh-CN': '接入说明', 'en-US': 'Setup guide' },
                url: '/guide/agent-skill',
                description: { 'zh-CN': '中文说明', 'en-US': 'English guide' },
              },
              {
                title: { 'zh-CN': '原始 Markdown', 'en-US': 'Raw Markdown' },
                url: '/guide/agent-skill.md',
              },
              {
                title: 'Spec',
                url: 'https://example.test/spec',
              },
            ],
          },
        ],
      },
    },
  },
};
`,
  );
  execFileSync('node', [generate, '--root', root]);
  const index = await readFile(join(root, 'docs', 'public', 'llms.txt'), 'utf8');
  const zhStart = index.indexOf('## zh-CN');
  const en = index.slice(index.indexOf('## en-US'), zhStart);
  const zh = index.slice(zhStart);
  assert.match(en, /### Agent setup/);
  assert.match(
    en,
    /- \[Setup guide\]\(https:\/\/uiloorg\.github\.io\/kit\/guide\/agent-skill\): English guide/,
  );
  assert.match(
    en,
    /- \[Raw Markdown\]\(https:\/\/uiloorg\.github\.io\/kit\/guide\/agent-skill\.md\)/,
  );
  assert.match(en, /- \[Spec\]\(https:\/\/example\.test\/spec\)/);
  assert.match(zh, /### Agent 接入/);
  assert.match(
    zh,
    /- \[接入说明\]\(https:\/\/uiloorg\.github\.io\/kit\/zh-CN\/guide\/agent-skill\): 中文说明/,
  );
  assert.match(
    zh,
    /- \[原始 Markdown\]\(https:\/\/uiloorg\.github\.io\/kit\/zh-CN\/guide\/agent-skill\.md\)/,
  );
  assert.match(zh, /- \[Spec\]\(https:\/\/example\.test\/spec\)/);
  const enLines = en.split('\n');
  const agentLine = enLines.findIndex((line) => line === '### Agent setup');
  const entryLine = enLines.findIndex(
    (line) => line.includes('kit-style') && line.startsWith('- ['),
  );
  assert.ok(agentLine >= 0 && entryLine > agentLine);
  const full = await readFile(join(root, 'docs', 'public', 'llms-full.txt'), 'utf8');
  assert.match(full, /## Agent setup \(en-US\)/);
  assert.match(full, /## Agent 接入 \(zh-CN\)/);
  assert.ok(full.indexOf('## Agent setup (en-US)') < full.indexOf('Base styles for Uilo.'));
});

test('check rejects duplicate concatenated headings and obsolete rules entry paths', async (t) => {
  const root = await tempRoot();
  t.after(() => rm(root, { recursive: true, force: true }));
  await writeExtra(root, 'commons/style', {
    zh: '## 标题### 标题\n\n正文。\n',
    en: '## Title\n\nBody.\n',
  });
  await writeFile(
    join(root, 'uilo.config.mjs'),
    `export default {
  docs: {
    site: {
      siteId: 'kit',
      input: { entries: [{ dir: 'commons/style', group: 'foundations' }] },
      output: { root: 'docs' },
    },
  },
};
`,
  );
  assert.throws(
    () => execFileSync('node', [generate, '--root', root, '--check'], { stdio: 'pipe' }),
    /重复拼接标题/,
  );
  await writeFile(
    join(root, 'commons', 'style', 'content', 'zh-CN.md'),
    '## 标题\n\n参考 docs/agents/AGENTS.md。\n',
  );
  assert.throws(
    () => execFileSync('node', [generate, '--root', root, '--check'], { stdio: 'pipe' }),
    /docs\/agents\/AGENTS\.md/,
  );
});

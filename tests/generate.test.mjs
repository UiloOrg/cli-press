import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtemp, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const generate = join(dirname(fileURLToPath(import.meta.url)), '..', 'src', 'generate.mjs');

const writeComponent = async (dir) => {
  await mkdir(join(dir, 'src'), { recursive: true });
  await mkdir(join(dir, 'src', 'i18n'), { recursive: true });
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
  await writeFile(
    join(dir, 'examples', 'AdvancedDemo.vue'),
    '<template><div data-demo="advanced" /></template>\n',
  );
};

const tempRoot = () => mkdtemp(join(tmpdir(), 'uilo-docs-'));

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
        since: '0.1.0',
        title: '演示',
        description: '来自 meta.json 的描述。',
      },
      null,
      2,
    ),
  );

  execFileSync('node', [generate, '--root', root, '--standalone']);

  assert.match(await readFile(join(root, 'README.md'), 'utf8'), /来自 meta.json 的描述/);
});

test('package.json is the last meta fallback', async (t) => {
  const root = await tempRoot();
  t.after(() => rm(root, { recursive: true, force: true }));
  await writeComponent(root);
  await rm(join(root, 'src', 'meta.ts'));
  await writeFile(
    join(root, 'package.json'),
    JSON.stringify({ name: '@uilo/kit-demo', uilo: { since: '0.2.0' } }),
  );
  await writeFile(
    join(root, 'src', 'i18n', 'zh-CN.json'),
    JSON.stringify({ 'meta.title': '演示', 'meta.description': '来自中文词条的描述。' }),
  );

  execFileSync('node', [generate, '--root', root, '--standalone']);

  const readme = await readFile(join(root, 'README.zh-CN.md'), 'utf8');
  assert.match(readme, /# UDemo 演示/);
  assert.match(readme, /来自中文词条的描述/);
});

test('--meta points to an explicit metadata file', async (t) => {
  const root = await tempRoot();
  t.after(() => rm(root, { recursive: true, force: true }));
  await writeComponent(root);
  await writeFile(
    join(root, 'source-meta.json'),
    JSON.stringify({ name: 'UDemo', title: '自定义', description: '显式指定的元数据。' }),
  );

  execFileSync('node', [generate, '--root', root, '--standalone', '--meta', 'source-meta.json']);

  assert.match(await readFile(join(root, 'README.md'), 'utf8'), /显式指定的元数据/);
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

test('aggregate mode writes site pages but never component README', async (t) => {
  const root = await tempRoot();
  t.after(() => rm(root, { recursive: true, force: true }));
  const component = join(root, 'basic', 'demo');
  const docs = join(root, 'docs');
  await writeComponent(component);
  await mkdir(join(docs, '.vitepress'), { recursive: true });
  await mkdir(join(component, 'gallery'), { recursive: true });
  await writeFile(
    join(component, 'gallery', 'GalleryDemo.vue'),
    '<template><div class="gallery-demo" /></template>\n',
  );
  await writeFile(
    join(component, 'gallery', 'GalleryDemo.en-US.vue'),
    '<template><div class="gallery-demo" /></template>\n',
  );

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
  await writeFile(join(shared, 'package.json'), JSON.stringify({ name: '@uilo/kit-shared' }));
  await writeFile(
    join(shared, 'src', 'meta.ts'),
    `export const meta = {
  name: 'UShared',
  category: 'basic',
  since: '0.1.0',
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
  await writeFile(join(component, 'package.json'), JSON.stringify({ name: '@uilo/kit-demo' }));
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
    JSON.stringify({ name: '@uilo/kit-demo', uilo: { flushExamples: true } }),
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

const writeExtra = async (root, member, content, source = '') => {
  const dir = join(root, member);
  const name = member.split('/').pop();
  await mkdir(join(dir, 'content'), { recursive: true });
  await writeFile(
    join(dir, 'package.json'),
    JSON.stringify({
      name: `@uilo/kit-${name}`,
      version: '0.1.2',
      description: '包描述。',
      uilo: { titles: { 'zh-CN': '示例能力', 'en-US': 'Sample ability' } },
    }),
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
    /<p class="component-meta">Foundations · Since 0\.1\.2 · <DocLink href="https:\/\/github\.com\/UiloOrg\/kit-style"/,
  );
  assert.match(en, /## Install\n\n```bash\npnpm add @uilo\/kit-style\n```/);
  assert.match(en, /## Usage/);
  assert.match(en, /## Contents/);
  assert.doesNotMatch(en, /^# @uilo\/kit-style$/m);

  const zh = await readFile(join(docs, 'zh-CN', 'components', 'kit-style.md'), 'utf8');
  assert.match(zh, /^---\ntitle: "示例能力 @uilo\/kit-style"\n---/);
  assert.match(zh, /# 示例能力 @uilo\/kit-style/);
  assert.match(zh, /基础能力 · 起始版本 0\.1\.2/);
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
  assert.match(en, /> Auto-generated\. Edit `content\/zh-CN\.md`/);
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
  assert.match(zh, /自动生成，请修改包内 `content\/zh-CN\.md`/);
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
    /import Example1 from '\.\.\/\.\.\/packages\/functions\/canvas\/examples\/BasicDemo\.en-US\.vue'/,
  );
  assert.match(
    en,
    /import exampleSource1 from '\.\.\/\.\.\/packages\/functions\/canvas\/examples\/BasicDemo\.en-US\.vue\?raw'/,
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
  assert.match(zh, /前端函数 · 起始版本 0\.1\.2/);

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
      uilo: { titles: { 'zh-CN': '示例能力', 'en-US': 'Sample ability' } },
    }),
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

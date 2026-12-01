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
  assert.match(themePage, /```ts\nimport \{ setTokens \}/);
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

#!/usr/bin/env node
/* eslint-disable max-lines-per-function, max-depth */
import { execFileSync } from 'node:child_process';
import { access, mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { basename, dirname, join, resolve, sep } from 'node:path';

import ts from 'typescript';

const option = (name) => {
  const index = process.argv.indexOf(name);
  return index >= 0 ? process.argv[index + 1] : '';
};
const standalone = process.argv.includes('--standalone');
const explicitMetaPath = option('--meta');
const componentOption = option('--component');
const root = resolve(option('--root') || process.cwd());
const docsDir = resolve(option('--docs') || join(root, '..', 'docs'));
const COMPONENT_CATEGORIES = [
  'basic',
  'form',
  'feedback',
  'layout',
  'navigation',
  'overlay',
  'data',
];
const SOURCE_LOCALE = 'zh-CN';
const DEFAULT_LOCALE = 'en-US';
const LOCALES = ['en-US', 'zh-CN'];
const README_NAMES = { 'en-US': 'README.md', 'zh-CN': 'README.zh-CN.md' };

const CATEGORY_LABEL = {
  basic: { 'zh-CN': '基础', 'en-US': 'Basic' },
  form: { 'zh-CN': '表单', 'en-US': 'Form' },
  layout: { 'zh-CN': '布局', 'en-US': 'Layout' },
  feedback: { 'zh-CN': '反馈', 'en-US': 'Feedback' },
  data: { 'zh-CN': '数据展示', 'en-US': 'Data Display' },
  navigation: { 'zh-CN': '导航', 'en-US': 'Navigation' },
  overlay: { 'zh-CN': '浮层', 'en-US': 'Overlay' },
};

const TEXT = {
  'zh-CN': {
    generated:
      '自动生成，请修改组件 `<script>` 块的 TSDoc、`src/i18n/*.json` 文案或 `package.json` 的 `uilo` 后运行 `pnpm docs:gen`。',
    category: '分类',
    since: '起始版本',
    docs: '文档',
    install: '安装',
    usage: '使用',
    api: 'API',
    props: '属性',
    events: '事件',
    slots: '插槽',
    expose: '实例方法',
    method: '方法',
    types: '类型定义',
    field: '字段',
    examples: '示例',
    source: '源码',
    repo: '仓库',
    noExample: '暂无示例。',
    prop: '属性',
    type: '类型',
    default: '默认值',
    description: '说明',
    event: '事件',
    payload: '参数',
    slot: '插槽',
    overviewTitle: '# 组件总览',
    overviewIntro: '个基础组件，均来自 `@uilo/kit` 下的独立子项目。',
    overviewHint: '点击卡片查看组件文档与完整示例。',
    functionApi: '函数式',
    component: '组件',
    package: '包',
    componentsTitle: '基础组件子项目',
    index: '# 组件总览',
  },
  'en-US': {
    generated:
      'Auto-generated. Edit TSDoc in the component `<script>` block, copy in `src/i18n/*.json`, or `uilo` in `package.json`, then run `pnpm docs:gen`.',
    category: 'Category',
    since: 'Since',
    docs: 'Documentation',
    install: 'Install',
    usage: 'Usage',
    api: 'API',
    props: 'Props',
    events: 'Events',
    slots: 'Slots',
    expose: 'Exposed API',
    method: 'Method',
    types: 'Type definitions',
    field: 'Field',
    examples: 'Examples',
    source: 'Source',
    repo: 'Repository',
    noExample: 'No example yet.',
    prop: 'Prop',
    type: 'Type',
    default: 'Default',
    description: 'Description',
    event: 'Event',
    payload: 'Payload',
    slot: 'Slot',
    overviewTitle: '# Components',
    overviewIntro: 'base components, each shipped as an independent subproject under `@uilo/kit`.',
    overviewHint: 'Select a card to open its docs and examples.',
    functionApi: 'Function',
    component: 'Component',
    package: 'Package',
    componentsTitle: 'Base component subprojects',
    index: '# Components',
  },
};

const THEME_DOCS = {
  'zh-CN': {
    title: '定制主题',
    lead: '实时调整设计变量，导出为 JSON 后可在应用中复用。',
    overview: '组件总览',
    sections: [
      {
        title: '设计变量（Tokens）',
        body: 'Uilo 的视觉由 CSS 变量 `--uilo-*` 驱动，分为 Primitive、Semantic、Component 三层。组件只消费 Semantic 与 Component，Primitive 不直接出现在组件样式中；新增变量必须在 `tokens.css` 声明，并同时补浅色与深色映射。',
        code: [{ lang: 'css', text: '--uilo-color-action-primary: var(--uilo-color-brand-600);' }],
        note: '命名统一为 `--uilo-类别-角色`；颜色使用 OKLCH，语义层只引用 primitive。',
      },
      {
        title: '引入与使用',
        body: '在应用入口引入一次 `@uilo/kit-tokens/style.css`；组件与页面只消费变量，不硬编码颜色、间距、字号。',
        code: [
          {
            lang: 'css',
            text: '.panel {\n  padding: var(--uilo-space-4);\n  color: var(--uilo-color-text-primary);\n  background: var(--uilo-color-bg-surface);\n  border-radius: var(--uilo-radius-lg);\n}',
          },
        ],
      },
      {
        title: '深浅色',
        body: '通过 `setTheme` 切换系统、浅色或深色，传入 `persistKey` 可记住用户选择；`system` 模式会监听系统变化。',
        code: [
          {
            lang: 'ts',
            text: "import { setTheme } from '@uilo/kit-tokens';\n\nconst dispose = setTheme('system', { persistKey: 'uilo-theme' });\nsetTheme('dark');\ndispose();",
          },
        ],
        note: '首屏防闪烁：在应用脚本前根据 `localStorage` 与 `prefers-color-scheme` 写入 `data-theme`。',
      },
      {
        title: '品牌主题',
        body: '品牌只覆盖 semantic token，不改 primitive，也不写组件选择器。',
        code: [
          {
            lang: 'css',
            text: "[data-brand='acme'] {\n  --uilo-color-action-primary: oklch(0.55 0.21 262);\n}",
          },
          {
            lang: 'ts',
            text: "import { setBrand } from '@uilo/kit-tokens';\n\nsetBrand('acme');",
          },
        ],
      },
      {
        title: '局部覆盖',
        body: '只影响某个容器时，直接在该容器上覆盖变量，子树内的组件自动生效。',
        code: [
          {
            lang: 'css',
            text: '.sidebar-accent {\n  --uilo-color-action-primary: var(--uilo-color-blue-700);\n}',
          },
        ],
      },
      {
        title: '完整变量列表',
        body: '右侧面板就是完整的 token 列表，可直接可视化调整并导出；逐键说明、浅色默认值、深色覆盖与 JSON Schema 见 `@uilo/kit-tokens` 的 `docs/tokens.md`。',
        note: '导入配置使用导出的 JSON，或在代码中调用 `setTokens(payload.tokens, { reset: true })`。',
      },
      {
        title: '如何定制主题',
        body: '点击页面右侧的「定制主题」浮动按钮展开面板，逐项修改设计变量；所有改动会立即写入文档站根元素，组件与页面同步更新。修改颜色或尺寸后，面板会询问是否按同一规则自动填充同组可推导项。代码中使用 `setTokens` 统一覆盖：',
        code: [
          {
            lang: 'ts',
            text: "import { setTokens } from '@uilo/kit-tokens';\n\nsetTokens({\n  'color-action-primary': '#7c3aed',\n  'radius-md': '10px',\n});",
          },
        ],
        note: '键名可省略 `--uilo-` 前缀；需要成对恢复的临时覆盖用 `applyTokens`。深浅色切换用 `setTheme`。',
      },
      {
        title: '如何导入主题配置',
        body: '在面板中点击「导入配置」选择导出的 JSON，即可恢复整套变量；也可以读取文件后交给 `setTokens`：',
        code: [
          {
            lang: 'ts',
            text: "import theme from './uilo-theme.json';\n\nsetTokens(theme.tokens, { reset: true });",
          },
        ],
        note: '导出文件结构为 `{ "version": 1, "tokens": { "--uilo-color-brand-600": "#7c3aed" } }`，导入同时接受扁平的变量映射。',
      },
    ],
  },
  'en-US': {
    title: 'Theme customization',
    lead: 'Adjust design tokens live, then export a JSON config to reuse in your app.',
    overview: 'All components',
    sections: [
      {
        title: 'Design tokens',
        body: 'Visuals are driven by CSS variables (`--uilo-*`) in three layers: Primitive, Semantic and Component. Components consume Semantic and Component tokens only; Primitive tokens never appear in component styles. New tokens must be declared in `tokens.css` with both light and dark mappings.',
        code: [{ lang: 'css', text: '--uilo-color-action-primary: var(--uilo-color-brand-600);' }],
        note: 'Names follow `--uilo-category-role`. Colors use OKLCH and semantic tokens only reference primitives.',
      },
      {
        title: 'Install and use',
        body: 'Import `@uilo/kit-tokens/style.css` once at the app entry; components and pages consume variables only, never hard-coded colors, spacing or font sizes.',
        code: [
          {
            lang: 'css',
            text: '.panel {\n  padding: var(--uilo-space-4);\n  color: var(--uilo-color-text-primary);\n  background: var(--uilo-color-bg-surface);\n  border-radius: var(--uilo-radius-lg);\n}',
          },
        ],
      },
      {
        title: 'Light and dark',
        body: 'Use `setTheme` to follow the system, force light or dark, and persist the choice with `persistKey`; `system` mode listens for system changes.',
        code: [
          {
            lang: 'ts',
            text: "import { setTheme } from '@uilo/kit-tokens';\n\nconst dispose = setTheme('system', { persistKey: 'uilo-theme' });\nsetTheme('dark');\ndispose();",
          },
        ],
        note: 'Avoid the first-paint flash by writing `data-theme` before the app script using `localStorage` and `prefers-color-scheme`.',
      },
      {
        title: 'Brand themes',
        body: 'Brands override semantic tokens only; never touch primitives or component selectors.',
        code: [
          {
            lang: 'css',
            text: "[data-brand='acme'] {\n  --uilo-color-action-primary: oklch(0.55 0.21 262);\n}",
          },
          {
            lang: 'ts',
            text: "import { setBrand } from '@uilo/kit-tokens';\n\nsetBrand('acme');",
          },
        ],
      },
      {
        title: 'Scoped overrides',
        body: 'Override variables on a container to affect only that subtree; components inside pick the values up automatically.',
        code: [
          {
            lang: 'css',
            text: '.sidebar-accent {\n  --uilo-color-action-primary: var(--uilo-color-blue-700);\n}',
          },
        ],
      },
      {
        title: 'Full token list',
        body: 'The right-side panel is the full token list and can be adjusted visually and exported. Per-key descriptions, light defaults, dark overrides and the JSON Schema live in `docs/tokens.md` in `@uilo/kit-tokens`.',
        note: 'Import a config from the exported JSON, or call `setTokens(payload.tokens, { reset: true })` in code.',
      },
      {
        title: 'How to customize',
        body: 'Open the panel with the “Customize theme” floating button on the right, then edit tokens one by one. Every change is written to the docs root element, so components and pages update instantly. After editing a color or size, the panel asks whether to derive the rest of its group. Override tokens in code with `setTokens`:',
        code: [
          {
            lang: 'ts',
            text: "import { setTokens } from '@uilo/kit-tokens';\n\nsetTokens({\n  'color-action-primary': '#7c3aed',\n  'radius-md': '10px',\n});",
          },
        ],
        note: 'Keys may omit the `--uilo-` prefix. Use `applyTokens` for paired temporary overrides and `setTheme` for light or dark mode.',
      },
      {
        title: 'How to import a theme',
        body: 'Click “Import” in the panel and choose an exported JSON file to restore every token; you can also read the file and pass it to `setTokens`:',
        code: [
          {
            lang: 'ts',
            text: "import theme from './uilo-theme.json';\n\nsetTokens(theme.tokens, { reset: true });",
          },
        ],
        note: 'The export shape is `{ "version": 1, "tokens": { "--uilo-color-brand-600": "#7c3aed" } }`. A flat token map is accepted on import too.',
      },
    ],
  },
};

const EXTRA_GROUPS = [
  {
    category: 'commons',
    members: ['style', 'config', 'overlay'],
    label: { 'zh-CN': '基础能力', 'en-US': 'Foundations' },
  },
  {
    category: 'hooks',
    members: ['use-controllable-state', 'use-id', 'use-async-action'],
    label: { 'zh-CN': '组合式函数', 'en-US': 'Composables' },
  },
  {
    category: 'functions',
    members: ['clipboard', 'canvas', 'script', 'env', 'location', 'i18n'],
    label: { 'zh-CN': '前端函数', 'en-US': 'Functions' },
  },
];

const EXAMPLE_TITLES = {
  BasicDemo: { 'zh-CN': '基础用法', 'en-US': 'Basic usage' },
  FeaturesDemo: { 'zh-CN': '功能示例', 'en-US': 'Features' },
  StatesDemo: { 'zh-CN': '状态', 'en-US': 'States' },
  SizesDemo: { 'zh-CN': '尺寸与状态', 'en-US': 'Sizes and states' },
  ShapesDemo: { 'zh-CN': '形状与样式', 'en-US': 'Shapes and styles' },
  NumbersDemo: { 'zh-CN': '数值与状态', 'en-US': 'Values and states' },
};

const read = (file) => readFile(file, 'utf8');
const SCRIPT_BLOCK = /<script\b[^>]*>([\s\S]*?)<\/script>/g;

/** 组件类型可写在 `src/*.types.ts`，也可写在 SFC 的 `<script>` 块。 */
const sfcScriptSource = (text) =>
  [...text.matchAll(SCRIPT_BLOCK)].map((match) => match[1]).join('\n');

const parseSource = (file, text) =>
  ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);

const tsdoc = (node) => {
  const doc = node.jsDoc?.[0];
  if (!doc) return { description: '', en: '', tags: {} };
  const tags = {};
  for (const tag of doc.tags ?? []) {
    tags[tag.tagName.text] = typeof tag.comment === 'string' ? tag.comment : '';
  }
  return {
    description: typeof doc.comment === 'string' ? doc.comment.trim() : '',
    en: tags.en ?? '',
    tags,
  };
};

const memberName = (member) =>
  (member.name?.getText() ?? '').replace(/^['"]|['"]$/g, '').replace(/^\[|\]$/g, '');

const scopeParams = (member) => {
  const type = member.type;
  if (!type || !ts.isFunctionTypeNode(type)) return [];
  const scope = type.parameters[0]?.type;
  if (!scope || !ts.isTypeLiteralNode(scope)) return [];
  return scope.members
    .filter((param) => param.name)
    .map((param) => ({
      name: memberName(param),
      type: param.type?.getText() ?? 'unknown',
    }));
};

const interfaceMembers = (node, withParams = false) =>
  node
    ? node.members
        .filter((member) => member.name)
        .map((member) => {
          const doc = tsdoc(member);
          const params = withParams ? scopeParams(member) : [];
          return {
            name: memberName(member),
            type: member.type?.getText() ?? 'unknown',
            required: !member.questionToken,
            default: doc.tags.default ?? '',
            defaultEn: doc.tags.defaultEn ?? '',
            description: doc.description,
            descriptionEn: doc.en,
            ...(params.length ? { params } : {}),
          };
        })
    : [];

const interfaceMap = (source) => {
  const interfaces = new Map();
  source.forEachChild((node) => {
    if (ts.isInterfaceDeclaration(node)) interfaces.set(node.name.text, node);
  });
  return interfaces;
};

const parseApiGroups = (source) => {
  const interfaces = interfaceMap(source);
  if (interfaces.has('Props')) {
    return [
      {
        name: '',
        props: interfaceMembers(interfaces.get('Props')),
        events: interfaceMembers(interfaces.get('Emits')),
        slots: interfaceMembers(interfaces.get('Slots'), true),
        expose: interfaceMembers(interfaces.get('Expose')),
      },
    ];
  }
  const prefixes = [...interfaces.keys()]
    .map((name) => name.match(/^(.+?)Props$/)?.[1])
    .filter(Boolean)
    .sort();
  if (prefixes.length === 0) return [];
  const shared = (suffix) =>
    [...interfaces.keys()].find(
      (name) => name.endsWith(suffix) && !prefixes.some((prefix) => name === `${prefix}${suffix}`),
    );
  const sharedEvents = shared('Emits');
  const sharedSlots = shared('Slots');
  const sharedExpose = shared('Expose');
  return prefixes.map((prefix) => ({
    name: prefix.startsWith('U') ? prefix : `U${prefix}`,
    props: interfaceMembers(interfaces.get(`${prefix}Props`)),
    events: interfaceMembers(interfaces.get(`${prefix}Emits`) ?? interfaces.get(sharedEvents)),
    slots: interfaceMembers(interfaces.get(`${prefix}Slots`) ?? interfaces.get(sharedSlots), true),
    expose: interfaceMembers(interfaces.get(`${prefix}Expose`) ?? interfaces.get(sharedExpose)),
  }));
};

const unwrapExpression = (node) => {
  let current = node;
  while (current && (ts.isAsExpression(current) || ts.isParenthesizedExpression(current))) {
    current = current.expression;
  }
  return current;
};

const readValue = (node) => {
  const value = unwrapExpression(node);
  if (!value) return '';
  if (ts.isStringLiteral(value)) return value.text;
  if (ts.isObjectLiteralExpression(value)) {
    const object = {};
    for (const property of value.properties) {
      if (!ts.isPropertyAssignment(property)) continue;
      object[memberName(property)] = readValue(property.initializer);
    }
    return object;
  }
  return value.getText();
};

const parseMeta = (text) => {
  const source = parseSource('meta.ts', text);
  let result = {};
  source.forEachChild((node) => {
    if (!ts.isVariableStatement(node)) return;
    for (const declaration of node.declarationList.declarations) {
      if (declaration.name.getText() !== 'meta') continue;
      const value = readValue(declaration.initializer);
      result = typeof value === 'object' ? value : {};
    }
  });
  return result;
};

const pascalComponentName = (packageName) => {
  const base = String(packageName)
    .replace(/^@[^/]+\//, '')
    .replace(/^kit-/, '');
  const pascal = base.replace(/(^|[-_])([a-z0-9])/g, (_, __, char) => char.toUpperCase());
  return /^U[A-Z]/.test(pascal) ? pascal : `U${pascal}`;
};

/** package.json 回退元数据：名称派生、分类按目录、版本作起始版本。 */
const metaFromPackage = (pkg, category = '') => ({
  name: pkg.uilo?.name ?? pascalComponentName(pkg.name),
  category,
  since: pkg.uilo?.since ?? pkg.version ?? '0.1.0',
  title: pascalComponentName(pkg.name),
  description: '',
});

const normalizeMeta = (value, category = '') => ({
  name: value.name ?? '',
  category: value.category ?? category,
  since: value.since ?? '0.1.0',
  title: value.title ?? value.name ?? '',
  description: value.description ?? '',
});

const loadMeta = async (dir, category, explicitPath) => {
  const jsonMeta = async (file) => normalizeMeta(JSON.parse(await read(file)), category);
  if (explicitPath) {
    const file = resolve(dir, explicitPath);
    if (file.endsWith('.json')) return jsonMeta(file);
    return parseMeta(await read(file));
  }
  const tsText = await read(join(dir, 'src', 'meta.ts')).catch(() => null);
  if (tsText) return normalizeMeta(parseMeta(tsText), category);
  const rootJson = await read(join(dir, 'meta.json')).catch(() => null);
  if (rootJson) return jsonMeta(join(dir, 'meta.json'));
  const pkgText = await read(join(dir, 'package.json')).catch(() => null);
  if (pkgText) {
    const inferred =
      category ||
      (COMPONENT_CATEGORIES.includes(basename(dirname(dir))) ? basename(dirname(dir)) : '');
    return metaFromPackage(JSON.parse(pkgText), inferred);
  }
  return undefined;
};

const sourceMeta = (meta, translations = {}) => {
  const zh = meta.i18n?.[SOURCE_LOCALE];
  return {
    title: translations['zh-CN.meta.title'] ?? zh?.title ?? meta.title ?? meta.name,
    description:
      translations['zh-CN.meta.description'] ?? zh?.description ?? meta.description ?? '',
  };
};

const localized = (meta, locale, translations = {}) => {
  const source = sourceMeta(meta, translations);
  if (locale === SOURCE_LOCALE) return source;
  const builtin = meta.i18n?.['en-US'];
  return {
    title: translations['meta.title'] ?? builtin?.title ?? source.title,
    description: translations['meta.description'] ?? builtin?.description ?? source.description,
  };
};

const loadTranslations = async (dir) => {
  const translations = {};
  try {
    Object.assign(translations, JSON.parse(await read(join(dir, 'src', 'i18n', 'en-US.json'))));
  } catch (error) {
    if (error instanceof SyntaxError || error.code === 'ENOENT') {
      // 英文翻译可选
    } else {
      throw error;
    }
  }
  try {
    const zh = JSON.parse(await read(join(dir, 'src', 'i18n', 'zh-CN.json')));
    for (const [key, value] of Object.entries(zh)) translations[`zh-CN.${key}`] = value;
  } catch {
    // 中文翻译可选，缺失时回退内置示例标题与 TSDoc
  }
  return translations;
};

const slugOf = (name) =>
  name
    .replace(/^U/, '')
    .replace(/([a-z0-9])([A-Z])/g, '$1-$2')
    .toLowerCase();

const TYPE_IGNORED = new Set([
  'Array',
  'Blob',
  'ComputedRef',
  'CSSProperties',
  'Date',
  'Element',
  'Event',
  'File',
  'FocusEvent',
  'Function',
  'HTMLElement',
  'InjectionKey',
  'KeyboardEvent',
  'Map',
  'MaybeRef',
  'MouseEvent',
  'Node',
  'Omit',
  'Partial',
  'Pick',
  'PointerEvent',
  'Promise',
  'PropType',
  'Readonly',
  'Record',
  'Ref',
  'RegExp',
  'Set',
  'Slot',
  'StyleValue',
  'VNode',
  'WeakMap',
  'WeakSet',
]);

const TYPE_DIRS = new Set([
  'node_modules',
  'dist',
  'out',
  'coverage',
  'tests',
  'examples',
  'gallery',
]);

const typeNames = (value) => [
  ...new Set(
    [...String(value).matchAll(/\b[A-Z][A-Za-z0-9_]*\b/g)]
      .map((match) => match[0])
      .filter((name) => !TYPE_IGNORED.has(name)),
  ),
];

const typeFiles = async (dir, files = []) => {
  let entries;
  try {
    entries = await readdir(dir, { withFileTypes: true });
  } catch {
    return files;
  }
  for (const entry of entries) {
    if (entry.isDirectory()) {
      if (!TYPE_DIRS.has(entry.name)) await typeFiles(join(dir, entry.name), files);
      continue;
    }
    const isTypeFile =
      (entry.name.endsWith('.ts') && !entry.name.endsWith('.d.ts')) || entry.name.endsWith('.vue');
    if (entry.isFile() && isTypeFile) files.push(join(dir, entry.name));
  }
  return files;
};

const loadTypeIndex = async (base) => {
  const index = new Map();
  for (const file of await typeFiles(base)) {
    const fromSfc = file.endsWith('.vue');
    const raw = await read(file).catch(() => '');
    const source = fromSfc ? sfcScriptSource(raw) : raw;
    if (!source.trim()) continue;
    const ast = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
    const nodes = [];
    ast.forEachChild((node) => {
      nodes.push(node);
    });
    for (const node of nodes) {
      if (!ts.isInterfaceDeclaration(node) && !ts.isTypeAliasDeclaration(node)) continue;
      if (fromSfc && !node.modifiers?.some((mod) => mod.kind === ts.SyntaxKind.ExportKeyword)) {
        continue;
      }
      const name = node.name.text;
      const doc = tsdoc(node);
      const isInterface = ts.isInterfaceDeclaration(node);
      const definitions = index.get(name) ?? [];
      definitions.push({
        name,
        file,
        kind: isInterface ? 'interface' : 'type',
        typeText: isInterface ? '' : node.type.getText(),
        description: doc.description,
        descriptionEn: doc.en,
        members: isInterface ? interfaceMembers(node) : [],
      });
      index.set(name, definitions);
    }
  }
  await addExportAliases(index, base);
  return index;
};

const addExportAliases = async (index, base) => {
  const indexedFiles = new Set([...index.values()].flat().map((item) => item.file));
  for (const file of await typeFiles(base)) {
    if (!file.endsWith(`${sep}src${sep}index.ts`)) continue;
    const source = await read(file).catch(() => '');
    if (!source) continue;
    const ast = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
    for (const node of ast.statements) {
      if (
        !ts.isExportDeclaration(node) ||
        !node.exportClause ||
        !ts.isNamedExports(node.exportClause)
      )
        continue;
      if (!node.moduleSpecifier || !ts.isStringLiteral(node.moduleSpecifier)) continue;
      const basePath = resolve(dirname(file), node.moduleSpecifier.text);
      const targetFile = [basePath, `${basePath}.ts`].find((candidate) =>
        indexedFiles.has(candidate),
      );
      if (!targetFile) continue;
      for (const element of node.exportClause.elements) {
        if (!element.propertyName) continue;
        const alias = element.name.text;
        const original = element.propertyName.text;
        const target = (index.get(original) ?? []).find((item) => item.file === targetFile);
        if (!target || index.has(alias)) continue;
        index.set(alias, [{ ...target, name: alias, aliasOf: original }]);
      }
    }
  }
};

const resolveTypes = (component, index, components = []) => {
  const groups =
    component.apiGroups?.length > 0
      ? component.apiGroups
      : [
          {
            props: component.props,
            events: component.events,
            slots: component.slots,
            expose: component.expose,
          },
        ];
  const queue = [];
  for (const group of groups) {
    for (const item of [...group.props, ...group.events, ...group.slots, ...(group.expose ?? [])]) {
      queue.push(...typeNames(item.type));
      for (const param of item.params ?? []) queue.push(...typeNames(param.type));
    }
  }
  const seen = new Set();
  const result = [];
  const links = {};
  while (queue.length) {
    const name = queue.shift();
    if (!name || seen.has(name)) continue;
    seen.add(name);
    const definitions = index.get(name);
    if (!definitions?.length) continue;
    const definition =
      definitions.find((item) => item.file.startsWith(`${component.dir}/`)) ?? definitions[0];
    const isLocal = definition.file.startsWith(`${component.dir}/`);
    const owner = components.find((item) => definition.file.startsWith(`${item.dir}/`));
    const target = owner && owner !== component ? owner.slug : '';
    const baseName = definition.aliasOf ?? name;
    const section =
      baseName === 'Props' || name.endsWith('Props')
        ? '#props'
        : baseName === 'Emits' || name.endsWith('Emits')
          ? '#events'
          : baseName === 'Slots' || name.endsWith('Slots')
            ? '#slots'
            : baseName === 'Expose' || name.endsWith('Expose')
              ? '#expose'
              : `#type-${name}`;
    if (isLocal) {
      const { file: _file, ...type } = definition;
      result.push(type);
      links[name] = section;
    } else if (owner) {
      links[name] = `./${target}${section}`;
    } else {
      const { file: _file, ...type } = definition;
      result.push(type);
      links[name] = `#type-${name}`;
    }
    if (definition.kind === 'interface') {
      for (const member of definition.members) queue.push(...typeNames(member.type));
    } else {
      queue.push(...typeNames(definition.typeText));
    }
  }
  return { types: result, links };
};

const loadTypeSource = async (dir, preferredVue = '') => {
  const srcDir = join(dir, 'src');
  const files = await readdir(srcDir);
  const typesFile = files.find((file) => file.endsWith('.types.ts'));
  if (typesFile) {
    const file = join(srcDir, typesFile);
    return { file, text: await read(file) };
  }
  const candidates = [];
  for (const file of files.filter((entry) => /^U.+\.vue$/.test(entry))) {
    const path = join(srcDir, file);
    const text = sfcScriptSource(await read(path));
    if (/export\s+(?:interface|type)\s+\w+/.test(text)) candidates.push({ file, path, text });
  }
  if (!candidates.length) return undefined;
  // 类型按组件分散在各 SFC 时合并解析，保证多组件包的 API 分组完整。
  candidates.sort((a, b) => {
    const preferred = `${preferredVue}.vue`;
    if (a.file === preferred) return -1;
    if (b.file === preferred) return 1;
    return a.file.localeCompare(b.file);
  });
  const text = candidates.map((item) => item.text).join('\n');
  return { file: join(srcDir, '__types__.ts'), text };
};

const loadComponent = async (dir, category = '') => {
  const dirName = dir.split('/').pop();
  const pkg = JSON.parse(await read(join(dir, 'package.json')));
  const meta = await loadMeta(dir, category, explicitMetaPath).catch(() => undefined);
  if (!meta) return undefined;
  const typeSource = await loadTypeSource(dir, meta.name);
  if (!typeSource) return undefined;
  const source = parseSource(typeSource.file, typeSource.text);
  const examplesDir = join(dir, 'examples');
  const exampleFiles = (await readdir(examplesDir)).filter((file) => file.endsWith('.vue')).sort();
  const exampleMap = new Map();
  for (const file of exampleFiles) {
    const stem = file.slice(0, -'.vue'.length);
    const localeMatch = stem.match(/\.(zh-CN|en-US)$/);
    const key = localeMatch ? stem.slice(0, -localeMatch[0].length) : stem;
    const entry = exampleMap.get(key) ?? { key, files: {} };
    entry.files[localeMatch ? localeMatch[1] : 'default'] = file;
    exampleMap.set(key, entry);
  }
  const examplesOrder = pkg.uilo?.examplesOrder ?? [];
  const orderIndex = new Map(examplesOrder.map((key, index) => [key, index]));
  // examplesOrder 完全控制顺序;未配置时基础用法默认排第一,其余按字母序
  const exampleRank = (key) => {
    const order = orderIndex.get(key);
    if (order !== undefined) return order;
    if (key === 'BasicDemo') return -1;
    return Number.MAX_SAFE_INTEGER;
  };
  const examples = [...exampleMap.values()].sort(
    (a, b) => exampleRank(a.key) - exampleRank(b.key) || a.key.localeCompare(b.key),
  );
  const exampleSources = {};
  for (const example of examples) {
    for (const file of Object.values(example.files)) {
      exampleSources[file] = await read(join(examplesDir, file));
    }
    const hasChinese = Object.values(example.files).some((file) =>
      /[\u4e00-\u9fff]/.test(exampleSources[file]),
    );
    if (hasChinese && !example.files['en-US']) {
      throw new Error(
        `[docs] ${dirName}/examples/${example.key} 含中文文案，必须提供 ${example.key}.en-US.vue`,
      );
    }
  }
  const translations = await loadTranslations(dir);
  const apiGroups = parseApiGroups(source);
  const primary = apiGroups[0] ?? { props: [], events: [], slots: [], expose: [] };

  return {
    category,
    dirName,
    dir,
    packageName: pkg.name,
    repo: `https://github.com/UiloOrg/${String(pkg.name).replace(/^@[^/]+\//, '')}`,
    meta,
    apiGroups,
    props: primary.props,
    events: primary.events,
    slots: primary.slots,
    expose: primary.expose,
    examples,
    exampleSources,
    translations,
    flushExamples: pkg.uilo?.flushExamples === true,
    slug: slugOf(meta.name ?? pkg.name),
  };
};

const text = (locale, key) => TEXT[locale][key];
const descriptionOf = (item, locale, translations, prefix) =>
  locale === 'en-US'
    ? (translations[`${prefix}.${item.name}`] ?? item.descriptionEn ?? item.description)
    : item.description;

/** 单元格内出现 `|` 时转义，避免类型联合把表格拆列。 */
const tableCell = (value) => String(value).replace(/\|/g, '\\|').replace(/\n/g, ' ');

const table = (headers, rows) =>
  [
    `| ${headers.map(tableCell).join(' | ')} |`,
    `| ${headers.map(() => '---').join(' | ')} |`,
    ...rows.map((row) => `| ${row.map(tableCell).join(' | ')} |`),
  ].join('\n');

const apiMarkdown = (component, locale) => {
  const t = (key) => text(locale, key);
  const blocks = [`## ${t('api')}`];
  const groups =
    component.apiGroups?.length > 0
      ? component.apiGroups
      : [
          {
            name: '',
            props: component.props,
            events: component.events,
            slots: component.slots,
            expose: component.expose,
          },
        ];
  const heading = (level) => '#'.repeat(level);
  const pushGroup = (group, level) => {
    if (group.props.length) {
      blocks.push(
        `${heading(level)} ${t('props')}`,
        table(
          [t('prop'), t('type'), t('default'), t('description')],
          group.props.map((item) => [
            `\`${item.name}${item.required ? '' : '?'}\``,
            `\`${item.type}\``,
            `\`${(locale === 'en-US' ? item.defaultEn || item.default : item.default) || '—'}\``,
            descriptionOf(item, locale, component.translations, 'props') || '—',
          ]),
        ),
      );
    }
    if (group.events.length) {
      blocks.push(
        `${heading(level)} ${t('events')}`,
        table(
          [t('event'), t('payload'), t('description')],
          group.events.map((item) => [
            `\`${item.name}\``,
            `\`${item.type}\``,
            descriptionOf(item, locale, component.translations, 'events') || '—',
          ]),
        ),
      );
    }
    if (group.expose?.length) {
      blocks.push(
        `${heading(level)} ${t('expose')}`,
        table(
          [t('method'), t('type'), t('description')],
          group.expose.map((item) => [
            `\`${item.name}\``,
            `\`${item.type}\``,
            descriptionOf(item, locale, component.translations, 'expose') || '—',
          ]),
        ),
      );
    }
    if (group.slots.length) {
      blocks.push(
        `${heading(level)} ${t('slots')}`,
        table(
          [t('slot'), t('payload'), t('description')],
          group.slots.map((item) => [
            `\`${item.name}\``,
            item.params?.length
              ? item.params.map((param) => `\`${param.name}: ${param.type}\``).join('<br>')
              : '—',
            descriptionOf(item, locale, component.translations, 'slots') || '—',
          ]),
        ),
      );
    }
  };

  if (groups.length > 1) {
    for (const group of groups) {
      blocks.push(`### ${group.name}`);
      pushGroup(group, 4);
    }
  } else {
    pushGroup(groups[0], 3);
  }
  if (component.types?.length) {
    blocks.push(`${heading(3)} ${t('types')}`);
    for (const type of component.types) {
      const description =
        locale === 'en-US' ? type.descriptionEn || type.description : type.description;
      blocks.push(`${heading(4)} \`${type.name}\``);
      if (description) blocks.push(description);
      if (type.kind === 'type') {
        blocks.push(`\`\`\`ts\n${type.typeText}\n\`\`\``);
      } else if (type.members.length) {
        blocks.push(
          table(
            [t('field'), t('type'), t('default'), t('description')],
            type.members.map((member) => {
              const memberDescription =
                locale === 'en-US'
                  ? member.descriptionEn || member.description
                  : member.description;
              return [
                `\`${member.name}${member.required ? '' : '?'}\``,
                `\`${member.type}\``,
                `\`${(locale === 'en-US' ? member.defaultEn || member.default : member.default) || '—'}\``,
                memberDescription || '—',
              ];
            }),
          ),
        );
      }
    }
  }
  return blocks.join('\n\n');
};

const exampleTitle = (example, locale, translations = {}) =>
  translations[`${locale}.examples.${example.key}`] ??
  (locale === 'en-US' ? translations[`examples.${example.key}`] : undefined) ??
  EXAMPLE_TITLES[example.key]?.[locale] ??
  example.key;

const examplesFor = (component, locale) => {
  const order =
    locale === SOURCE_LOCALE ? ['zh-CN', 'default', 'en-US'] : ['en-US', 'default', 'zh-CN'];
  return component.examples
    .map((example) => {
      const file = order.map((key) => example.files[key]).find(Boolean);
      return { key: example.key, file, source: file ? component.exampleSources[file] : '' };
    })
    .filter((example) => example.file);
};

const renderPage = (component, locale) => {
  const t = (key) => text(locale, key);
  const { meta, props, events, slots, expose, types, dirName, repo } = component;
  const apiGroups = component.apiGroups ?? [];
  const multiApi = apiGroups.length > 1;
  const examples = examplesFor(component, locale);
  const info = localized(meta, locale, component.translations);
  const depth = locale === DEFAULT_LOCALE ? '../../packages' : '../../../packages';
  const vp = locale === DEFAULT_LOCALE ? '../.vitepress' : '../../.vitepress';
  const exampleImports = examples
    .map(
      (
        { file },
        index,
      ) => `import Example${index + 1} from '${depth}/${component.category}/${dirName}/examples/${file}'
import example${index + 1}Source from '${depth}/${component.category}/${dirName}/examples/${file}?raw'`,
    )
    .join('\n');
  const exampleBlocks = examples
    .map(({ key }, index) => {
      const heading =
        examples.length > 1
          ? `### ${exampleTitle({ key }, locale, component.translations)}\n\n`
          : '';
      const flush = component.flushExamples ? ' flush' : '';
      return `${heading}<ExampleBlock :source="example${index + 1}Source" component="${dirName}" example="${key}"${flush}>
  <Example${index + 1} />
</ExampleBlock>`;
    })
    .join('\n\n');
  const serialize = (items, prefix) =>
    (items ?? [])
      .map(
        (item) =>
          `  ${JSON.stringify({
            ...item,
            description: descriptionOf(item, locale, component.translations, prefix),
          })},`,
      )
      .join('\n');

  const typeLinks = component.typeLinks ?? {};
  const hasTypeLinks = Object.keys(typeLinks).length > 0;
  const hasTypeTable = types.length > 0;
  const typesTable = hasTypeTable
    ? `\n\n<TypesTable :types="types" :type-links="typeLinks" />`
    : '';
  const typesImport = hasTypeTable
    ? `\nimport TypesTable from '${vp}/components/TypesTable.vue'`
    : '';
  const typesConst = hasTypeTable
    ? `\nconst types = [\n${types.map((item) => `  ${JSON.stringify(item)},`).join('\n')}\n]`
    : '';
  const typeLinksConst = hasTypeLinks
    ? `\nconst typeLinks = ${JSON.stringify(typeLinks)}`
    : '\nconst typeLinks = {}';

  const apiSection = multiApi
    ? `## ${t('api')}

${apiGroups
  .map(
    (group, index) => `### ${group.name}

<PropsTable :props="props${index}" :events="events${index}" :slots="slots${index}" :expose="expose${index}" :type-links="typeLinks" />`,
  )
  .join('\n\n')}${typesTable}`
    : `## ${t('api')}

<PropsTable :props="props" :events="events" :slots="slots" :expose="expose" :type-links="typeLinks" />${typesTable}`;

  const groupConst = (group, index) => `const props${index} = [
${serialize(group.props, 'props')}
]
const events${index} = [
${serialize(group.events, 'events')}
]
const slots${index} = [
${serialize(group.slots, 'slots')}
]
const expose${index} = [
${serialize(group.expose, 'expose')}
]`;

  const apiConsts = multiApi
    ? apiGroups.map((group, index) => groupConst(group, index)).join('\n\n')
    : `const props = [
${serialize(props, 'props')}
]
const events = [
${serialize(events, 'events')}
]
const slots = [
${serialize(slots, 'slots')}
]
const expose = [
${serialize(expose, 'expose')}
]`;

  return `---
title: ${meta.name} ${info.title}
---

# ${meta.name} ${info.title}

${info.description}

<p class="component-meta">${CATEGORY_LABEL[meta.category]?.[locale] ?? meta.category} · ${t('since')} ${meta.since ?? '0.1.0'} · <a class="component-source" href="${repo}" target="_blank" rel="noreferrer">${t('source')}</a></p>

## ${t('install')}

\`\`\`bash
pnpm add ${component.packageName}
\`\`\`

## ${t('usage')}

\`\`\`ts
import { ${meta.name} } from '${component.packageName}';
\`\`\`

## ${t('examples')}

${exampleBlocks}

${apiSection}

<script setup>
${exampleImports}
import ExampleBlock from '${vp}/components/ExampleBlock.vue'
import PropsTable from '${vp}/components/PropsTable.vue'${typesImport}

${apiConsts}${typesConst}${typeLinksConst}
</script>
`;
};

const README_DOCS_BASE = (process.env.UILO_DOCS_URL ?? 'https://uilo.dev').replace(/\/+$/, '');

const readmeDocsUrl = (locale, slug) =>
  `${README_DOCS_BASE}${locale === SOURCE_LOCALE ? '/zh-CN' : ''}/components/${slug}`;

const readmeUsage = (component) =>
  `\`\`\`ts\nimport { ${component.meta.name} } from '${component.packageName}';\n\`\`\``;

const readmeExamples = (component, locale) => {
  const examples = examplesFor(component, locale);
  if (examples.length === 0) return text(locale, 'noExample');
  return examples
    .map(({ key, source }) => {
      const heading =
        examples.length > 1
          ? `### ${exampleTitle({ key }, locale, component.translations)}\n\n`
          : '';
      const code = source.replaceAll("from '../src'", `from '${component.packageName}'`).trim();
      return `${heading}\`\`\`vue\n${code}\n\`\`\``;
    })
    .join('\n\n');
};

const README_LANGUAGES = {
  'en-US': { current: 'English', alternate: '简体中文', alternateFile: 'README.zh-CN.md' },
  'zh-CN': { current: '简体中文', alternate: 'English', alternateFile: 'README.md' },
};

/** README 语言切换：GitHub 与 npm 都能用的绝对仓库链接。 */
const readmeLanguageSwitch = (locale, repo) => {
  const entry = README_LANGUAGES[locale] ?? README_LANGUAGES[DEFAULT_LOCALE];
  const alternate = `[${entry.alternate}](${repo}/blob/main/${entry.alternateFile})`;
  return locale === SOURCE_LOCALE
    ? `${alternate} | ${entry.current}`
    : `${entry.current} | ${alternate}`;
};

const renderReadme = (component, locale) => {
  const t = (key) => text(locale, key);
  const { meta, packageName, repo } = component;
  const repoLabel = repo.replace('https://github.com/', '');
  const info = localized(meta, locale, component.translations);
  const usage = readmeUsage(component);
  const exampleBody = readmeExamples(component, locale);
  const docsUrl = readmeDocsUrl(locale, component.slug);
  const category = CATEGORY_LABEL[meta.category]?.[locale] ?? meta.category;
  const since = meta.since ?? '0.1.0';
  const title = `# ${meta.name} ${info.title}`;

  return `${title}

${readmeLanguageSwitch(locale, repo)}

> ${t('generated')}

${info.description}

- ${t('category')}：${category}
- ${t('since')}：${since}
- ${t('repo')}：[${repoLabel}](${repo})
- ${t('docs')}：[${docsUrl.replace(/^https?:\/\//, '')}](${docsUrl})

## ${t('install')}

\`\`\`bash
pnpm add ${packageName}
\`\`\`

## ${t('usage')}

${usage}

## ${t('examples')}

${exampleBody}

${apiMarkdown(component, locale)}
`;
};

const sidebarFor = (components, locale, extras = []) => {
  const base = locale === DEFAULT_LOCALE ? '/components' : '/zh-CN/components';
  const categories = new Map();
  for (const component of components) {
    const info = localized(component.meta, locale, component.translations);
    const items = categories.get(component.meta.category) ?? [];
    items.push({
      text: `${info.title} ${component.meta.name}`,
      link: `${base}/${component.slug}`,
    });
    categories.set(component.meta.category, items);
  }
  const groups = [...categories.entries()].map(([category, items]) => ({
    text: CATEGORY_LABEL[category]?.[locale] ?? category,
    items,
  }));
  for (const group of EXTRA_GROUPS) {
    const items = extras
      .filter((extra) => extra.group === group.category)
      .map((extra) => ({
        text: extra.title?.[locale] ?? extra.name,
        link: `${base}/${extra.slug}`,
      }));
    if (items.length) groups.push({ text: group.label[locale], items });
  }
  const overview = {
    text: locale === SOURCE_LOCALE ? '概览' : 'Overview',
    items: [
      {
        text: locale === SOURCE_LOCALE ? '组件总览' : 'All components',
        link: `${base}/`,
      },
      {
        text: locale === SOURCE_LOCALE ? '定制主题' : 'Theme customization',
        link: `${base}/theme-customize`,
      },
    ],
  };
  return [overview, ...groups];
};

const loadComponents = async () => {
  const components = [];
  if (standalone) {
    const component = await loadComponent(root, '', explicitMetaPath);
    if (component) components.push(component);
  } else {
    for (const category of COMPONENT_CATEGORIES) {
      let entries;
      try {
        entries = await readdir(join(root, category), { withFileTypes: true });
      } catch {
        continue;
      }
      const dirs = entries
        .filter((entry) => entry.isDirectory())
        .map((entry) => entry.name)
        .sort();
      for (const dir of dirs) {
        const component = await loadComponent(
          join(root, category, dir),
          category,
          componentOption ? explicitMetaPath : '',
        );
        if (component) components.push(component);
      }
    }
  }
  const typeIndex = await loadTypeIndex(root);
  for (const component of components) {
    const resolved = resolveTypes(component, typeIndex, components);
    component.types = resolved.types;
    component.typeLinks = resolved.links;
  }
  return components;
};

const escapeHtml = (value) =>
  String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

const pascalName = (value) =>
  value.replace(/(^|[-_])([a-z0-9])/g, (_, __, char) => char.toUpperCase());

const renderComponentCard = async (component, locale, context) => {
  const { t, depth, imports } = context;
  const info = localized(component.meta, locale, component.translations);
  const galleryName = locale === SOURCE_LOCALE ? 'GalleryDemo.vue' : 'GalleryDemo.en-US.vue';
  const galleryFile = join(root, component.category, component.dirName, 'gallery', galleryName);
  const hasGallery = await access(galleryFile)
    .then(() => true)
    .catch(() => false);
  const fallback = examplesFor(component, locale)[0];
  const examplePath = hasGallery
    ? `gallery/${galleryName}`
    : fallback
      ? `examples/${fallback.file}`
      : '';
  const previewAlias = `Gallery${pascalName(component.dirName)}`;
  if (examplePath) {
    imports.push(
      `import ${previewAlias} from '${depth}/${component.category}/${component.dirName}/${examplePath}'`,
    );
  }
  const indexSource = await read(
    join(root, component.category, component.dirName, 'src', 'index.ts'),
  ).catch(() => '');
  const callable = /export\s+(?:const|function)\s+(?:show|open)[A-Z]/.test(indexSource);
  const tag = callable ? `<span class="component-card__tag">${t('functionApi')}</span>` : '';
  const preview = examplePath
    ? `<GalleryPreview><${previewAlias} /></GalleryPreview>`
    : `<span class="component-card__initial">${escapeHtml(info.title.slice(0, 1))}</span>`;
  return {
    group: component.meta.category,
    card: `<div class="component-card">
  <div class="component-card__preview" aria-hidden="true">${preview}</div>
  <div class="component-card__body">
    <div class="component-card__title">${escapeHtml(info.title)} <code title="${escapeHtml(component.packageName)}">${escapeHtml(component.meta.name)}</code>${tag}</div>
    <p class="component-card__desc">${escapeHtml(info.description.replace(/`/g, ''))}</p>
  </div>
  <a class="component-card__link" href="./${component.slug}" aria-label="${escapeHtml(info.title)}"></a>
</div>`,
  };
};

const renderExtraCard = (extra, locale) => `<div class="component-card">
  <div class="component-card__preview" aria-hidden="true"><ExtrasPreview slug="${extra.slug}" /></div>
  <div class="component-card__body">
    <div class="component-card__title">${escapeHtml(extra.title?.[locale] ?? extra.name)} <code title="${escapeHtml(extra.name)}">${escapeHtml(extra.name)}</code></div>
    <p class="component-card__desc">${escapeHtml(extra.description.replace(/`/g, ''))}</p>
  </div>
  <a class="component-card__link" href="./${extra.slug}" aria-label="${escapeHtml(extra.title?.[locale] ?? extra.name)}"></a>
</div>`;

const renderOverview = async (components, extras, locale) => {
  const t = (key) => text(locale, key);
  const depth = locale === DEFAULT_LOCALE ? '../../packages' : '../../../packages';
  const vpDepth = locale === DEFAULT_LOCALE ? '../.vitepress' : '../../.vitepress';
  const imports = [
    `import ExtrasPreview from '${vpDepth}/components/ExtrasPreview.vue'`,
    `import GalleryPreview from '${vpDepth}/components/GalleryPreview.vue'`,
  ];
  const groups = new Map();
  const addCard = (group, card) => {
    groups.set(group, [...(groups.get(group) ?? []), card]);
  };

  for (const component of components) {
    const { group, card } = await renderComponentCard(component, locale, { t, depth, imports });
    addCard(group, card);
  }
  for (const extra of extras) addCard(extra.group, renderExtraCard(extra, locale));

  const labelOf = (group) => {
    const extra = EXTRA_GROUPS.find((item) => item.category === group);
    return extra ? extra.label[locale] : (CATEGORY_LABEL[group]?.[locale] ?? group);
  };

  const sections = [...groups.entries()]
    .map(
      ([group, cards]) => `## ${labelOf(group)}

<div class="component-gallery">
${cards.join('\n')}
</div>`,
    )
    .join('\n\n');

  const overview = `---
outline: false
---

${t('overviewTitle')}

${components.length} ${t('overviewIntro')}

<p class="component-overview__hint">${t('overviewHint')}</p>

${sections}

<script setup>
${imports.join('\n')}
</script>
`;

  const themeSections = sections.replace(/^## /gm, '### ');
  const themeImports = [
    ...imports,
    `import ThemeCustomizerPage from '${vpDepth}/components/ThemeCustomizerPage.vue'`,
  ];
  const theme = THEME_DOCS[locale] ?? THEME_DOCS[DEFAULT_LOCALE];
  const themeDocs = theme.sections
    .map((section) => {
      const blocks = [`## ${section.title}`, '', section.body];
      for (const code of section.code ?? []) {
        blocks.push('', '```' + code.lang, code.text, '```');
      }
      if (section.note) blocks.push('', section.note);
      return blocks.join('\n');
    })
    .join('\n\n');
  const themePage = `---
title: ${theme.title}
outline: [2, 3]
---

# ${theme.title}

${theme.lead}

${themeDocs}

## ${theme.overview}

<ThemeCustomizerPage>

${themeSections}

</ThemeCustomizerPage>

<script setup>
${themeImports.join('\n')}
</script>
`;

  return { overview, themePage };
};

const writeLocale = async (components, locale, extras = []) => {
  const pagesDir =
    locale === DEFAULT_LOCALE ? join(docsDir, 'components') : join(docsDir, locale, 'components');
  await rm(pagesDir, { recursive: true, force: true });
  await mkdir(pagesDir, { recursive: true });

  for (const component of components) {
    await writeFile(join(pagesDir, `${component.slug}.md`), renderPage(component, locale));
  }

  const { overview, themePage } = await renderOverview(components, extras, locale);
  await writeFile(join(pagesDir, 'index.md'), overview);
  await writeFile(join(pagesDir, 'theme-customize.md'), themePage);
};

const writeMissing = async (components) => {
  const missing = [];
  for (const component of components) {
    const translations = component.translations;
    const info = sourceMeta(component.meta, component.translations);
    const entries = [
      ['meta.title', info.title],
      ['meta.description', info.description],
      ...component.props.map((item) => [`props.${item.name}`, item.description]),
      ...component.events.map((item) => [`events.${item.name}`, item.description]),
      ...component.slots.map((item) => [`slots.${item.name}`, item.description]),
      ...component.examples.map((example) => [
        `examples.${example.key}`,
        EXAMPLE_TITLES[example.key]?.[SOURCE_LOCALE] ?? example.key,
      ]),
    ];
    const pending = entries
      .filter(([key]) => !translations[key])
      .map(([key, source]) => ({ key, source }));
    if (pending.length > 0) {
      missing.push({
        component: component.dirName,
        category: component.category,
        packageName: component.packageName,
        entries: pending,
      });
    }
  }

  const missingPath = join(docsDir, 'i18n-missing.json');
  if (missing.length === 0) {
    await rm(missingPath, { force: true });
    return;
  }
  await writeFile(
    missingPath,
    `${JSON.stringify({ locale: 'en-US', generatedAt: new Date().toISOString(), components: missing }, null, 2)}\n`,
  );
};

const loadExtras = async () => {
  const extras = [];
  for (const group of EXTRA_GROUPS) {
    for (const member of group.members) {
      const dir = join(root, group.category, member);
      const pkgFile = join(dir, 'package.json');
      try {
        await read(pkgFile);
      } catch {
        continue;
      }
      const pkg = JSON.parse(await read(pkgFile));
      extras.push({
        name: pkg.name,
        title: pkg.uilo?.titles ?? {},
        slug: pkg.name.replace('@uilo/', ''),
        group: group.category,
        dir,
        description: pkg.description ?? '',
      });
    }
  }
  return extras;
};

const writeExtras = async (extras) => {
  for (const locale of LOCALES) {
    const pagesDir =
      locale === DEFAULT_LOCALE ? join(docsDir, 'components') : join(docsDir, locale, 'components');
    const readmeName = README_NAMES[locale] ?? 'README.md';
    for (const extra of extras) {
      const body = (
        await read(join(extra.dir, readmeName)).catch(() => read(join(extra.dir, 'README.md')))
      )
        .replace(/^- (?:Documentation|文档)[:：].*\n/m, '')
        .trim();
      const page = `---\ntitle: "${extra.title?.[locale] ?? extra.name}"\n---\n\n${body}\n`;
      await writeFile(join(pagesDir, `${extra.slug}.md`), page);
    }
  }
};

const writeSidebar = async (components, extras) => {
  await writeFile(
    join(docsDir, '.vitepress', 'sidebar.json'),
    `${JSON.stringify(
      {
        'zh-CN': sidebarFor(components, 'zh-CN', extras),
        'en-US': sidebarFor(components, 'en-US', extras),
      },
      null,
      2,
    )}\n`,
  );
};

const formatReadme = (dir) => {
  try {
    execFileSync('pnpm', ['exec', 'prettier', '--write', 'README.md', 'README.zh-CN.md'], {
      cwd: dir,
      stdio: 'ignore',
      timeout: 60_000,
    });
  } catch {
    // 独立安装缺 prettier 时跳过；子仓 ci 的 format:check 会兜底。
  }
};

const main = async () => {
  const components = await loadComponents();
  const componentName = componentOption;
  if (standalone) {
    const component = components[0];
    if (!component) throw new Error('[docs] 未找到组件');
    for (const locale of LOCALES) {
      const readmeName = README_NAMES[locale] ?? 'README.md';
      await writeFile(join(component.dir, readmeName), renderReadme(component, locale));
    }
    formatReadme(component.dir);
    console.log(`[docs] 生成 ${component.packageName} 的 README`);
    return;
  }
  if (componentName) {
    const component = components.find(
      (item) =>
        item.dirName === componentName ||
        item.packageName === componentName ||
        item.meta.name === componentName,
    );
    if (!component) throw new Error(`[docs] 未找到组件：${componentName}`);
    for (const locale of LOCALES) {
      const readmeName = README_NAMES[locale] ?? 'README.md';
      await writeFile(join(component.dir, readmeName), renderReadme(component, locale));
    }
    formatReadme(component.dir);
    console.log(`[docs] 生成 ${component.packageName} 的 README`);
    return;
  }
  if (explicitMetaPath && !componentName) {
    throw new Error('[docs] --meta 只能与 --component 或 --standalone 一起使用');
  }
  const extras = await loadExtras();
  for (const locale of LOCALES) await writeLocale(components, locale, extras);
  await writeExtras(extras);
  await writeMissing(components);
  await writeSidebar(components, extras);
  console.log(`[docs] 生成 ${components.length} 个组件的中英文文档与 README`);
};

await main();

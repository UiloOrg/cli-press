#!/usr/bin/env node
/* eslint-disable max-lines-per-function, max-depth */
import { execFileSync } from 'node:child_process';
import { access, mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { basename, dirname, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

import { loadUiloConfig, siteUrl as buildSiteUrl, validateUiloConfig } from '@uilo/config/docs';
import ejs from 'ejs';
import ts from 'typescript';

import { createPluginContext, runPlugins, writePluginOutputs } from './plugins.mjs';

const readOption = (argv, name) => {
  const index = argv.indexOf(name);
  return index >= 0 ? (argv[index + 1] ?? '') : '';
};
const DOC_COMMANDS = new Set(['readme', 'check']);
let standalone = false;
let explicitMetaPath = '';
let componentOption = '';
let onlyOption = '';
let onlySet = null;
let root = resolve(process.cwd());
let docsDir = resolve(root, '..', 'docs');
let docsExplicit = false;
let docCommand = '';
let templateOption = '';
let pageTemplateOption = '';
let checkReadmes = false;
let uiloLoaded;
let packageConfig;
let siteConfig;
let configWarnings = [];
let siteRoutes = {
  component: 'components',
  library: 'components',
  cli: 'components',
  guide: 'components',
};

export const configureDocs = (options = {}) => {
  if (options.root !== undefined) root = resolve(options.root);
  docsExplicit = options.docs !== undefined;
  docsDir = resolve(options.docs ?? join(root, '..', 'docs'));
  standalone = options.standalone ?? false;
  explicitMetaPath = options.meta ?? '';
  componentOption = options.component ?? '';
  onlyOption = options.only ?? '';
  onlySet = onlyOption
    ? new Set(
        onlyOption
          .split(',')
          .map((item) => item.trim())
          .filter(Boolean),
      )
    : null;
  docCommand = options.command ?? '';
  templateOption = options.template ?? '';
  pageTemplateOption = options.pageTemplate ?? '';
  checkReadmes = options.checkReadmes ?? false;
  uiloLoaded = undefined;
  packageConfig = undefined;
  siteConfig = undefined;
  configWarnings = [];
  siteRoutes = {
    component: 'components',
    library: 'components',
    cli: 'components',
    guide: 'components',
  };
};

export const parseArgs = (argv) => {
  const command = argv[0] && !argv[0].startsWith('-') ? argv[0] : '';
  configureDocs({
    root: readOption(argv, '--root') || process.cwd(),
    docs: readOption(argv, '--docs') || undefined,
    standalone: argv.includes('--standalone'),
    meta: readOption(argv, '--meta'),
    component: readOption(argv, '--component'),
    only: readOption(argv, '--only'),
    command: DOC_COMMANDS.has(command) ? command : '',
    template: readOption(argv, '--template'),
    pageTemplate: readOption(argv, '--page-template'),
    checkReadmes: argv.includes('--readmes'),
    dryRun: argv.includes('--dry-run'),
  });
  if (argv.includes('--check')) docCommand = 'check';
};

const ensureConfig = () => {
  if (uiloLoaded) return uiloLoaded;
  uiloLoaded = loadUiloConfig(root);
  configWarnings = [...uiloLoaded.warnings];
  if (uiloLoaded.error) throw new Error(`[docs] ${uiloLoaded.error}`);
  const issues = validateUiloConfig(uiloLoaded.config);
  if (issues.length) throw new Error(`[docs] ${issues.join('；')}`);
  packageConfig = uiloLoaded.config.docs?.package ?? null;
  siteConfig = uiloLoaded.config.docs?.site ?? null;
  if (siteConfig) {
    if (siteConfig.outDir && !docsExplicit) docsDir = resolve(root, siteConfig.outDir);
    siteRoutes = { component: 'components', library: 'packages', cli: 'cli', guide: 'guide' };
    Object.assign(siteRoutes, siteConfig.routes ?? {});
  }
  return uiloLoaded;
};

const configText = (value, locale) => {
  if (typeof value === 'string') return locale === SOURCE_LOCALE ? value : '';
  if (!value) return '';
  return value[locale] ?? (locale === SOURCE_LOCALE ? value['zh-CN'] : '') ?? '';
};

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
    generatedExtra: '自动生成，请修改包内 `content/zh-CN.md` 后运行 `pnpm docs:gen`。',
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
    functions: '函数',
    param: '参数',
    returns: '返回值',
    variables: '变量',
    variable: '变量',
    value: '值',
    classes: '类',
    member: '成员',
    enumMember: '枚举成员',
    deprecated: '已废弃',
    sinceLabel: '始于',
    example: '示例',
    see: '参见',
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
    generatedExtra:
      'Auto-generated. Edit `content/zh-CN.md` in this package, then run `pnpm docs:gen`.',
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
    functions: 'Functions',
    param: 'Parameter',
    returns: 'Returns',
    variables: 'Variables',
    variable: 'Variable',
    value: 'Value',
    classes: 'Classes',
    member: 'Member',
    enumMember: 'Enum member',
    deprecated: 'Deprecated',
    sinceLabel: 'Since',
    example: 'Example',
    see: 'See also',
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
        code: [
          {
            lang: 'css',
            text: '--uilo-color-action-primary: var(--uilo-color-brand-700);\n--uilo-color-action-subtle-fg: var(--uilo-color-brand-800);',
          },
        ],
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
        body: '通过 `uiloConfig.set({ theme })` 切换系统、浅色或深色；创建实例时传 `persistThemeKey` 可记住用户选择，`system` 模式会监听系统变化。',
        code: [
          {
            lang: 'ts',
            text: "import { uiloConfig } from '@uilo/kit-config';\n\nuiloConfig.set({ theme: 'system' });\nuiloConfig.set({ theme: 'dark' });",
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
            text: "import { uiloConfig } from '@uilo/kit-config';\n\nuiloConfig.set({ brand: 'acme' });",
          },
        ],
      },
      {
        title: '品牌与操作色的关联',
        body: '品牌色是源，下游只有操作色。浅色操作色 `action-primary` / `hover` / `pressed` 取 `brand-700` / `800` / `900`，`action-subtle-fg` 取 `brand-800`；深色取 `brand-400` / `300` / `200`。信息色属于状态语义，默认独立（`brandInfo: none`），不随品牌变化；产品明确要求跟随时才改为 `down`，并保持色相与品牌至少相差 10°。成功 / 警告 / 危险状态色不跟随品牌。',
        note: '联动关系由项目配置文件 `docs/.vitepress/components/theme-customizer/relations.ts` 决定，面板只按配置提示与填充，不向用户开放配置。改品牌后操作色控件显示有效值；已有显式覆盖时先确认，再清除或更新该覆盖。',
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
        body: '右侧面板就是完整的 token 列表，可直接可视化调整并导出；逐键说明、浅色默认值、深色覆盖与 JSON Schema 见 `@uilo/kit-tokens` 的 [`docs/tokens.md`](https://github.com/UiloOrg/kit-tokens/blob/main/docs/tokens.md)。',
        note: '导入配置使用导出的 JSON，或先 `uiloConfig.reset()` 再 `uiloConfig.set({ tokens: payload.tokens })`。',
      },
      {
        title: '如何定制主题',
        body: '点击页面右侧的「定制主题」浮动按钮展开面板，逐项修改设计变量；所有改动会立即写入文档站根元素，组件与页面同步更新。联动关系由项目配置文件决定，面板按配置提示与填充；代码中使用 `uiloConfig.set({ tokens })` 统一覆盖：',
        code: [
          {
            lang: 'ts',
            text: "import { uiloConfig } from '@uilo/kit-config';\n\nuiloConfig.set({\n  tokens: {\n    'color-action-primary': '#7c3aed',\n    'radius-md': '10px',\n  },\n});",
          },
        ],
        note: '键名可省略 `--uilo-` 前缀；需要成对恢复的临时覆盖用 `createUiloConfig({ tokens: ... })` 并在结束时 `dispose()`；深浅色切换用 `uiloConfig.set({ theme })`。',
      },
      {
        title: '如何导入主题配置',
        body: '在面板中点击「导入配置」选择导出的 JSON，即可恢复整套变量；也可以读取文件后重置并写入 tokens：',
        code: [
          {
            lang: 'ts',
            text: "import theme from './uilo-theme.json';\n\nuiloConfig.reset();\nuiloConfig.set({ tokens: theme.tokens });",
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
        code: [
          {
            lang: 'css',
            text: '--uilo-color-action-primary: var(--uilo-color-brand-700);\n--uilo-color-action-subtle-fg: var(--uilo-color-brand-800);',
          },
        ],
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
        body: 'Use `uiloConfig.set({ theme })` to follow the system, force light or dark; pass `persistThemeKey` when creating the instance to persist the choice, and `system` mode listens for system changes.',
        code: [
          {
            lang: 'ts',
            text: "import { uiloConfig } from '@uilo/kit-config';\n\nuiloConfig.set({ theme: 'system' });\nuiloConfig.set({ theme: 'dark' });",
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
            text: "import { uiloConfig } from '@uilo/kit-config';\n\nuiloConfig.set({ brand: 'acme' });",
          },
        ],
      },
      {
        title: 'Brand and action colors',
        body: 'The brand scale is the source and has one downstream target: action colors. Light action colors `action-primary` / `hover` / `pressed` use `brand-700` / `800` / `900`, and `action-subtle-fg` uses `brand-800`; dark mode uses `brand-400` / `300` / `200`. Info colors are independent state colors (`brandInfo: none`) and do not follow the brand; enable `down` only when a product requires it, keeping at least a 10° hue offset. Success / warning / danger states never follow the brand.',
        note: 'Relations live in the project-level configuration at `docs/.vitepress/components/theme-customizer/relations.ts`; the panel follows them and does not expose user configuration. After a brand edit, action controls show the effective value; confirm before clearing or updating an explicit override.',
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
        body: 'The right-side panel is the full token list and can be adjusted visually and exported. Per-key descriptions, light defaults, dark overrides and the JSON Schema live in [`docs/tokens.md`](https://github.com/UiloOrg/kit-tokens/blob/main/docs/tokens.md) in `@uilo/kit-tokens`.',
        note: 'Import a config from the exported JSON, or call `uiloConfig.reset()` then `uiloConfig.set({ tokens: payload.tokens })` in code.',
      },
      {
        title: 'How to customize',
        body: 'Open the panel with the “Customize theme” floating button on the right, then edit tokens one by one. Every change is written to the docs root element, so components and pages update instantly. Relations come from project configuration and the panel follows them. Override tokens in code with `uiloConfig.set({ tokens })`:',
        code: [
          {
            lang: 'ts',
            text: "import { uiloConfig } from '@uilo/kit-config';\n\nuiloConfig.set({\n  tokens: {\n    'color-action-primary': '#7c3aed',\n    'radius-md': '10px',\n  },\n});",
          },
        ],
        note: 'Keys may omit the `--uilo-` prefix. Use `createUiloConfig({ tokens: ... })` and call `dispose()` for paired temporary overrides; use `uiloConfig.set({ theme })` for light or dark mode.',
      },
      {
        title: 'How to import a theme',
        body: 'Click “Import” in the panel and choose an exported JSON file to restore every token; you can also read the file, reset, and write the tokens:',
        code: [
          {
            lang: 'ts',
            text: "import theme from './uilo-theme.json';\n\nuiloConfig.reset();\nuiloConfig.set({ tokens: theme.tokens });",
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
    members: ['style', 'config', 'sub-components'],
    label: { 'zh-CN': '基础能力', 'en-US': 'Foundations' },
  },
  {
    category: 'hooks',
    members: ['use-controllable-state', 'use-id', 'use-async-action'],
    label: { 'zh-CN': '组合式函数', 'en-US': 'Composables' },
  },
  {
    category: 'functions',
    members: ['clipboard', 'canvas', 'script', 'env', 'navigation', 'i18n', 'overlay', 'unit'],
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

const visitNodes = (node, visit) => {
  visit(node);
  node.forEachChild((child) => visitNodes(child, visit));
};

const propTypeNames = (typeNode) => {
  if (!typeNode) return [];
  const names = new Set();
  visitNodes(typeNode, (node) => {
    if (ts.isTypeReferenceNode(node)) names.add(node.typeName.getText().split('.').pop());
  });
  return [...names];
};

const quoteDefault = (value) => `'${value.replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`;

const formatDefaultObject = (value) => {
  const entries = value.properties
    .map((property) => {
      if (ts.isPropertyAssignment(property)) {
        return `${memberName(property)}: ${formatDefaultValue(property.initializer)}`;
      }
      if (ts.isShorthandPropertyAssignment(property)) return property.name.getText();
      if (ts.isSpreadAssignment(property)) return `...${property.expression.getText()}`;
      return '';
    })
    .filter(Boolean);
  return entries.length ? `{ ${entries.join(', ')} }` : '{}';
};

const formatDefaultValue = (node) => {
  const value = unwrapExpression(node);
  if (!value) return '';
  if (ts.isStringLiteral(value) || ts.isNoSubstitutionTemplateLiteral(value)) {
    return quoteDefault(value.text);
  }
  if (ts.isNumericLiteral(value)) return value.text;
  if (value.kind === ts.SyntaxKind.TrueKeyword) return 'true';
  if (value.kind === ts.SyntaxKind.FalseKeyword) return 'false';
  if (value.kind === ts.SyntaxKind.NullKeyword) return 'null';
  if (ts.isIdentifier(value) && value.text === 'undefined') return '';
  if (value.kind === ts.SyntaxKind.UndefinedKeyword) return '';
  if (ts.isArrayLiteralExpression(value)) {
    return `[${value.elements.map((element) => formatDefaultValue(element)).join(', ')}]`;
  }
  if (ts.isObjectLiteralExpression(value)) return formatDefaultObject(value);
  if (ts.isArrowFunction(value)) return formatDefaultValue(value.body);
  if (ts.isBlock(value)) {
    const [statement] = value.statements;
    if (value.statements.length === 1 && ts.isReturnStatement(statement) && statement.expression) {
      return formatDefaultValue(statement.expression);
    }
    return value.getText();
  }
  return value.getText();
};

const parseDefaultProps = (value) => {
  const defaults = new Map();
  const object = unwrapExpression(value);
  if (!object || !ts.isObjectLiteralExpression(object)) return defaults;
  for (const property of object.properties) {
    if (ts.isPropertyAssignment(property)) {
      defaults.set(memberName(property), formatDefaultValue(property.initializer));
    } else if (ts.isShorthandPropertyAssignment(property)) {
      defaults.set(memberName(property), property.name.getText());
    }
  }
  return defaults;
};

const isWithDefaultsCall = (node) =>
  ts.isCallExpression(node) &&
  node.expression.getText() === 'withDefaults' &&
  node.arguments.length >= 2;

const parseSfcDefaults = (text) => {
  const source = parseSource('sfc.ts', text);
  const defaults = new Map();
  visitNodes(source, (node) => {
    if (!isWithDefaultsCall(node)) return;
    const defineProps = node.arguments[0];
    if (!ts.isCallExpression(defineProps) || defineProps.expression.getText() !== 'defineProps') {
      return;
    }
    const values = parseDefaultProps(node.arguments[1]);
    if (values.size === 0) return;
    for (const name of propTypeNames(defineProps.typeArguments?.[0])) {
      defaults.set(name, values);
    }
  });
  return defaults;
};

/** 每个 SFC 单独解析，默认值按 Props 类型名归档，避免多组件同名 prop 串值。 */
const loadSfcDefaults = async (dir, preferredVue = '') => {
  const srcDir = join(dir, 'src');
  const files = (await readdir(srcDir).catch(() => []))
    .filter((file) => file.endsWith('.vue'))
    .sort((a, b) => {
      const preferred = `${preferredVue}.vue`;
      if (a === preferred) return -1;
      if (b === preferred) return 1;
      return a.localeCompare(b);
    });
  const defaults = new Map();
  for (const file of files) {
    const text = sfcScriptSource(await read(join(srcDir, file)).catch(() => ''));
    for (const [name, values] of parseSfcDefaults(text)) {
      if (!defaults.has(name)) defaults.set(name, values);
    }
  }
  return defaults;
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
        propsType: 'Props',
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
    propsType: `${prefix}Props`,
    props: interfaceMembers(interfaces.get(`${prefix}Props`)),
    events: interfaceMembers(interfaces.get(`${prefix}Emits`) ?? interfaces.get(sharedEvents)),
    slots: interfaceMembers(interfaces.get(`${prefix}Slots`) ?? interfaces.get(sharedSlots), true),
    expose: interfaceMembers(interfaces.get(`${prefix}Expose`) ?? interfaces.get(sharedExpose)),
  }));
};

const applyPropDefaults = (groups, defaultsByType) =>
  groups.map((group) => {
    const defaults = defaultsByType.get(group.propsType);
    if (!defaults) return group;
    return {
      ...group,
      props: group.props.map((item) =>
        defaults.has(item.name)
          ? { ...item, default: defaults.get(item.name), defaultEn: defaults.get(item.name) }
          : item,
      ),
    };
  });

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

/** 组件与非组件统一：标题、描述取自 src/i18n 的 meta.title / meta.description。 */
const extraTitles = (translations = {}, fallback = {}) => ({
  'zh-CN': translations['zh-CN.meta.title'] ?? fallback['zh-CN'] ?? '',
  'en-US': translations['meta.title'] ?? fallback['en-US'] ?? '',
});

const extraDescriptions = (translations = {}, fallback = '') => ({
  'zh-CN': translations['zh-CN.meta.description'] ?? fallback,
  'en-US': translations['meta.description'] ?? '',
});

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

const apiGroupsOf = (component) =>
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

const typeNameQueue = (groups) => {
  const queue = [];
  for (const group of groups) {
    for (const item of [...group.props, ...group.events, ...group.slots, ...(group.expose ?? [])]) {
      queue.push(...typeNames(item.type));
      for (const param of item.params ?? []) queue.push(...typeNames(param.type));
    }
  }
  return queue;
};

const typeLinkOf = (component, index, components, name) => {
  const definitions = index.get(name);
  if (!definitions?.length) return undefined;
  const definition =
    definitions.find((item) => item.file.startsWith(`${component.dir}/`)) ?? definitions[0];
  const local = definition.file.startsWith(`${component.dir}/`);
  const owner = components.find((item) => definition.file.startsWith(`${item.dir}/`));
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
  const link = local
    ? section
    : owner && owner !== component
      ? `./${owner.slug}${section}`
      : `#type-${name}`;
  return { definition, local: local || !owner || owner === component, link };
};

const resolveTypes = (component, index, components = []) => {
  const queue = typeNameQueue(apiGroupsOf(component));
  const seen = new Set();
  const result = [];
  const links = {};
  while (queue.length) {
    const name = queue.shift();
    if (!name || seen.has(name)) continue;
    seen.add(name);
    const resolved = typeLinkOf(component, index, components, name);
    if (!resolved) continue;
    const { definition, local, link } = resolved;
    if (local) {
      const { file: _file, ...type } = definition;
      result.push(type);
    }
    links[name] = link;
    if (definition.kind === 'interface') {
      for (const member of definition.members) queue.push(...typeNames(member.type));
    } else {
      queue.push(...typeNames(definition.typeText));
    }
  }
  return { types: result, links };
};

/** 组件内除 Props/Emits/Slots/Expose 外的公开导出，与非组件共用同一套 TSDoc 提取。 */
const COMPONENT_API_TYPES = new Set(['Props', 'Emits', 'Slots', 'Expose']);

const isComponentApiType = (name) =>
  name === 'meta' || COMPONENT_API_TYPES.has(name) || /(?:Props|Emits|Slots|Expose)$/.test(name);

const componentExtraApi = (component) => {
  const extra = component.extraApi ?? {};
  const base = new Set((component.types ?? []).map((type) => type.name));
  return {
    functions: extra.functions ?? [],
    variables: (extra.variables ?? []).filter((item) => item.name !== 'meta'),
    classes: extra.classes ?? [],
    types: (extra.types ?? []).filter(
      (type) => !base.has(type.name) && !isComponentApiType(type.name),
    ),
  };
};

const loadTypeSource = async (dir, preferredVue = '') => {
  const srcDir = join(dir, 'src');
  const files = await readdir(srcDir).catch(() => []);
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

/** 组件与非组件包共用同一套示例目录约定：`<Key>.vue` 与 `<Key>.en-US.vue`。 */
const loadExamples = async (dir, examplesOrder = []) => {
  const dirName = dir.split('/').pop();
  const examplesDir = join(dir, 'examples');
  const exampleFiles = (await readdir(examplesDir).catch(() => []))
    .filter((file) => file.endsWith('.vue'))
    .sort();
  const exampleMap = new Map();
  for (const file of exampleFiles) {
    const stem = file.slice(0, -'.vue'.length);
    const localeMatch = stem.match(/\.(zh-CN|en-US)$/);
    const key = localeMatch ? stem.slice(0, -localeMatch[0].length) : stem;
    const entry = exampleMap.get(key) ?? { key, files: {} };
    entry.files[localeMatch ? localeMatch[1] : 'default'] = file;
    exampleMap.set(key, entry);
  }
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
  return { examples, exampleSources };
};

const routeOf = (entry) => siteRoutes[entry.kind] ?? 'components';

const defaultSitePath = (kind, slug) => `/${routeOf({ kind })}/${slug}`.replace(/^\/+/, '');

const loadComponent = async (
  dir,
  category = '',
  entryConfig = undefined,
  metaPath = explicitMetaPath,
) => {
  const dirName = dir.split('/').pop();
  const pkg = JSON.parse(await read(join(dir, 'package.json')));
  const packageName = pkg.name;
  const meta = await loadMeta(dir, category, metaPath).catch(() => undefined);
  if (!meta) return undefined;
  const typeSource = await loadTypeSource(dir, meta.name);
  if (!typeSource) return undefined;
  const source = parseSource(typeSource.file, typeSource.text);
  const examplesOrder = entryConfig?.examplesOrder ?? pkg.uilo?.examplesOrder ?? [];
  const { examples, exampleSources } = await loadExamples(dir, examplesOrder);
  const translations = await loadTranslations(dir);
  const contentZh = (await read(join(dir, 'content', 'zh-CN.md')).catch(() => '')).trim();
  const contentEn = (await read(join(dir, 'content', 'en-US.md')).catch(() => '')).trim();
  if (contentZh && !contentEn) {
    throw new Error(`[docs] ${dirName} 缺少 content/en-US.md`);
  }
  if (!contentZh && contentEn) {
    throw new Error(`[docs] ${dirName} 缺少 content/zh-CN.md`);
  }
  const apiGroups = applyPropDefaults(
    parseApiGroups(source),
    await loadSfcDefaults(dir, meta.name),
  );
  const primary = apiGroups[0] ?? { props: [], events: [], slots: [], expose: [] };
  const extraApi = await loadExtraApi(dir);
  const normalizedMeta = {
    ...meta,
    name: entryConfig?.name ?? meta.name,
    since: entryConfig?.since ?? meta.since,
  };
  const slug = entryConfig?.slug ?? slugOf(normalizedMeta.name ?? pkg.name);

  return {
    kind: 'component',
    group: category,
    category,
    dirName,
    dir,
    packageName,
    repo: `https://github.com/UiloOrg/${String(pkg.name).replace(/^@[^/]+\//, '')}`,
    siteId: entryConfig?.siteId ?? packageConfig?.siteId,
    meta: normalizedMeta,
    apiGroups,
    props: primary.props,
    events: primary.events,
    slots: primary.slots,
    expose: primary.expose,
    examples,
    exampleSources,
    translations,
    content: { 'zh-CN': contentZh, 'en-US': contentEn },
    extraApi,
    flushExamples: entryConfig?.flushExamples ?? pkg.uilo?.flushExamples === true,
    slug,
    sitePath: entryConfig?.sitePath ?? defaultSitePath('component', slug),
    templates: entryConfig?.templates,
    readmeBanner: entryConfig?.readmeBanner ?? pkg.uilo?.readmeBanner,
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

const typesMarkdown = (types, locale, level = 3) => {
  const t = (key) => text(locale, key);
  const heading = (depth) => '#'.repeat(depth);
  const blocks = [`${heading(level)} ${t('types')}`];
  for (const type of types) {
    const description =
      locale === 'en-US' ? type.descriptionEn || type.description : type.description;
    blocks.push(`${heading(level + 1)} \`${type.name}\``);
    if (description) blocks.push(description);
    if (type.kind === 'type') {
      blocks.push(`\`\`\`ts\n${type.typeText}\n\`\`\``);
    } else if (type.kind === 'enum') {
      blocks.push(
        table(
          [t('enumMember'), t('value'), t('description')],
          type.members.map((member) => [
            `\`${member.name}\``,
            `\`${member.value}\``,
            member.descriptionEn || member.description
              ? locale === 'en-US'
                ? member.descriptionEn || '—'
                : member.description || '—'
              : '—',
          ]),
        ),
      );
    } else if (type.members.length) {
      blocks.push(
        table(
          [t('field'), t('type'), t('default'), t('description')],
          type.members.map((member) => {
            const memberDescription =
              locale === 'en-US' ? member.descriptionEn || member.description : member.description;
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
  return blocks;
};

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
  const extraApi = componentExtraApi(component);
  const types = [...(component.types ?? []), ...localizedTypes(extraApi.types, locale)];
  if (types.length) blocks.push(...typesMarkdown(types, locale, 3));
  if (extraApi.functions.length) {
    blocks.push(...extraFunctionsMarkdown(extraApi.functions, locale));
  }
  if (extraApi.variables.length) {
    blocks.push(`### ${t('variables')}`, variableTable(extraApi.variables, locale));
  }
  if (extraApi.classes.length) {
    blocks.push(`### ${t('classes')}`, ...classMarkdown(extraApi.classes, locale));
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
  const { meta, props, events, slots, expose, types: baseTypes, dirName, repo } = component;
  const extraApi = componentExtraApi(component);
  const types = [...baseTypes, ...localizedTypes(extraApi.types, locale)];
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

  const typeLinks = {
    ...(component.typeLinks ?? {}),
    ...Object.fromEntries(extraApi.types.map((type) => [type.name, `#type-${type.name}`])),
  };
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

  const extraViews = [];
  if (extraApi.functions.length) extraViews.push(functionApiView(extraApi.functions, locale));
  if (extraApi.variables.length) extraViews.push(variableApiView(extraApi.variables, locale));
  if (extraApi.classes.length) extraViews.push(classApiView(extraApi.classes, locale));
  const extraApiSection = extraViews.flatMap((view) => view.blocks).join('\n\n');
  const extraImports = [...new Set(extraViews.flatMap((view) => view.imports))];
  const extraConsts = extraViews.flatMap((view) => view.consts);
  const apiSectionWithExtras = extraApiSection ? `${apiSection}\n\n${extraApiSection}` : apiSection;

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
title: ${JSON.stringify(`${meta.name} ${info.title}`)}
---

# ${meta.name} ${info.title}

${info.description}

<p class="component-meta">${CATEGORY_LABEL[meta.category]?.[locale] ?? meta.category} · ${t('since')} ${meta.since ?? '0.1.0'} · <DocLink href="${repo}">${t('source')}</DocLink></p>

## ${t('install')}

\`\`\`bash
pnpm add ${component.packageName}
\`\`\`

## ${t('usage')}

\`\`\`ts
import { ${meta.name} } from '${component.packageName}';
\`\`\`

## ${t('examples')}

${exampleBlocks}${component.content?.[locale] ? `\n\n${component.content[locale]}\n` : ''}

${apiSectionWithExtras}

<script setup>
${exampleImports}
${
  siteConfig?.components === 'theme'
    ? ''
    : `import DocLink from '${vp}/components/DocLink.vue'
import ExampleBlock from '${vp}/components/ExampleBlock.vue'
import PropsTable from '${vp}/components/PropsTable.vue'${typesImport}${extraImports
        .map((name) => `\nimport ${name} from '${vp}/components/${name}.vue'`)
        .join('')}`
}

${apiConsts}${typesConst}${typeLinksConst}${extraConsts.length ? `\n${extraConsts.join('\n')}` : ''}
</script>
`;
};

const README_DOCS_BASE = (process.env.UILO_DOCS_URL ?? 'https://uilo.dev').replace(/\/+$/, '');

const fieldLine = (locale, label, value) =>
  `- ${label}${locale === SOURCE_LOCALE ? '：' : ': '}${value}`;

const readmeDocsUrl = (locale, slug, entry) => {
  const siteId = entry?.siteId ?? packageConfig?.siteId;
  const sitePath = entry?.sitePath ?? packageConfig?.sitePath;
  if (siteId && sitePath) return buildSiteUrl(siteId, sitePath, locale);
  return `${README_DOCS_BASE}${locale === SOURCE_LOCALE ? '/zh-CN' : ''}/components/${slug}`;
};

const README_BANNER_WIDTH = 168;

const readmeBannerUrl = (value) => {
  if (typeof value !== 'string' || value.trim() === '') return '';
  const url = value.trim();
  return url.startsWith('/') ? `${README_DOCS_BASE}${url}` : url;
};

/** README 顶部品牌横幅：由 package.json 的 uilo.readmeBanner 配置，未配置时不输出。 */
const readmeBanner = (banner, fallbackAlt) => {
  if (!banner) return '';
  const config = typeof banner === 'string' ? { light: banner } : banner;
  if (!config || typeof config !== 'object') return '';
  const light = readmeBannerUrl(config.light ?? config.src);
  if (!light) return '';
  const dark = readmeBannerUrl(config.dark);
  const alt = escapeHtml(config.alt ?? fallbackAlt);
  const width =
    Number.isInteger(config.width) && config.width > 0 ? config.width : README_BANNER_WIDTH;
  const image = `<img src="${escapeHtml(light)}" alt="${alt}" width="${width}" />`;
  if (!dark) return `<p align="center">\n  ${image}\n</p>\n\n`;
  return `<p align="center">\n  <picture>\n    <source media="(prefers-color-scheme: dark)" srcset="${escapeHtml(dark)}" />\n    ${image}\n  </picture>\n</p>\n\n`;
};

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

const resolveTemplateFile = (dir, file) => {
  const absolute = resolve(dir, file);
  const rootAbsolute = `${resolve(root)}${sep}`;
  if (!absolute.startsWith(rootAbsolute)) {
    throw new Error(`[docs] 模板必须位于仓库内：${file}`);
  }
  return absolute;
};

const renderTemplateFile = (file, data) => ejs.renderFile(file, data, { async: true });

const renderReadme = async (component, locale) => {
  const t = (key) => text(locale, key);
  const { meta, packageName, repo } = component;
  const repoLabel = repo.replace('https://github.com/', '');
  const info = localized(meta, locale, component.translations);
  const usage = readmeUsage(component);
  const exampleBody = readmeExamples(component, locale);
  const docsUrl = readmeDocsUrl(locale, component.slug, component);
  const category = CATEGORY_LABEL[meta.category]?.[locale] ?? meta.category;
  const since = meta.since ?? '0.1.0';
  const title = `# ${meta.name} ${info.title}`;
  const banner = readmeBanner(component.readmeBanner, meta.name);
  const template = templateOption || component.templates?.readme;
  if (template) {
    return renderTemplateFile(resolveTemplateFile(component.dir, template), {
      entry: component,
      locale,
      title: `${meta.name} ${info.title}`,
      description: info.description,
      content: component.content?.[locale] ?? '',
      examples: exampleBody,
      api: apiMarkdown(component, locale),
      commands: '',
      install: installBlock(locale, packageName),
      languageSwitch: readmeLanguageSwitch(locale, repo),
      banner,
      docsUrl,
      repo,
      text: TEXT[locale],
    });
  }

  return `${banner}${title}

${readmeLanguageSwitch(locale, repo)}

> ${t('generated')}

${info.description}

${fieldLine(locale, t('category'), category)}
${fieldLine(locale, t('since'), since)}
${fieldLine(locale, t('repo'), `[${repoLabel}](${repo})`)}
${fieldLine(locale, t('docs'), `[${docsUrl.replace(/^https?:\/\//, '')}](${docsUrl})`)}

## ${t('install')}

\`\`\`bash
pnpm add ${packageName}
\`\`\`

## ${t('usage')}

${usage}

## ${t('examples')}

${exampleBody}${component.content?.[locale] ? `\n\n${component.content[locale]}\n` : ''}

${apiMarkdown(component, locale)}
`;
};

const categoryLabel = (group, locale) =>
  siteConfig?.categories?.[group]?.label?.[locale] ??
  EXTRA_GROUPS.find((item) => item.category === group)?.label?.[locale] ??
  CATEGORY_LABEL[group]?.[locale] ??
  group;

const sidebarLink = (entry, locale) => {
  const prefix = locale === DEFAULT_LOCALE ? '' : `/${locale}`;
  return `${prefix}/${routeOf(entry)}/${entry.slug}`;
};

const sidebarFor = (components, locale, extras = []) => {
  const base = locale === DEFAULT_LOCALE ? '/components' : '/zh-CN/components';
  const categories = new Map();
  for (const component of components) {
    const info = localized(component.meta, locale, component.translations);
    const items = categories.get(component.meta.category) ?? [];
    items.push({
      text: `${info.title} ${component.meta.name}`,
      link: sidebarLink(component, locale),
    });
    categories.set(component.meta.category, items);
  }
  const groups = [...categories.entries()].map(([category, items]) => ({
    text: categoryLabel(category, locale),
    items,
  }));
  const extraGroups = new Map();
  const extraLabels = new Map();
  for (const extra of extras) {
    if (!extraLabels.has(extra.group)) {
      extraLabels.set(extra.group, extraGroupLabel(extra, locale));
    }
    const items = extraGroups.get(extra.group) ?? [];
    items.push({
      text: extra.title?.[locale] || extra.name,
      link: sidebarLink(extra, locale),
    });
    extraGroups.set(extra.group, items);
  }
  for (const [group, items] of extraGroups) {
    groups.push({ text: extraLabels.get(group), items });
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
    const component = await loadComponent(root, '', packageConfig, explicitMetaPath);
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
          packageConfig,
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
  const galleryFile = join(component.dir, 'gallery', galleryName);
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
  const indexSource = await read(join(component.dir, 'src', 'index.ts')).catch(() => '');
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
    <p class="component-card__desc">${escapeHtml((extra.description?.[locale] ?? '').replace(/`/g, ''))}</p>
  </div>
  <a class="component-card__link" href="./${extra.slug}" aria-label="${escapeHtml(extra.title?.[locale] ?? extra.name)}"></a>
</div>`;

const renderOverview = async (components, extras, locale) => {
  const siteId = siteConfig?.siteId ?? 'kit';
  if (siteId !== 'kit') {
    const entries = [...components, ...extras];
    const prefix = locale === DEFAULT_LOCALE ? '' : `/${locale}`;
    const lines = [`# ${siteId}`, ''];
    for (const entry of entries) {
      const title = localized(entry.meta ?? {}, locale, entry.translations ?? {}).title;
      const label = title || entry.title?.[locale] || entry.name || entry.slug;
      lines.push(`- [${label}](${prefix}/${routeOf(entry)}/${entry.slug})`);
    }
    return { overview: `${lines.join('\n')}\n`, themePage: '' };
  }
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

  const labelOf = (group) => categoryLabel(group, locale);

  const sections = [...groups.entries()]
    .map(
      ([group, cards]) => `## ${labelOf(group)}

<div class="component-gallery">
${cards.join('\n')}
</div>`,
    )
    .join('\n\n');

  const overview = `---
outline: [2, 3]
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

const localeRoot = (locale) => join(docsDir, locale === DEFAULT_LOCALE ? '' : locale);

const pageDirFor = (locale, entry) => join(localeRoot(locale), routeOf(entry));

const pageFileFor = (locale, entry) => join(pageDirFor(locale, entry), `${entry.slug}.md`);

const entryKey = (entry) =>
  entry.kind === 'component'
    ? `${entry.category}/${entry.dirName}`
    : `${entry.group}/${entry.member}`;

const writeLocale = async (components, locale, extras = []) => {
  const entries = [...components, ...extras];
  const routes = new Set(entries.map(routeOf));
  routes.add('components');
  if (!onlySet) {
    for (const route of routes) {
      await rm(join(localeRoot(locale), route), { recursive: true, force: true });
    }
  }
  for (const route of routes) {
    await mkdir(join(localeRoot(locale), route), { recursive: true });
  }

  for (const component of components) {
    if (onlySet && !onlySet.has(entryKey(component))) continue;
    await writeFile(pageFileFor(locale, component), renderPage(component, locale));
  }

  const { overview, themePage } = await renderOverview(components, extras, locale);
  const overviewDir = join(localeRoot(locale), 'components');
  await writeFile(join(overviewDir, 'index.md'), overview);
  await writeFile(join(overviewDir, 'theme-customize.md'), themePage);
};

const extraMissing = (extra) => {
  const entries = [];
  const missingText = (value, key) => {
    const source = typeof value === 'string' ? value : value?.[SOURCE_LOCALE];
    const translated = typeof value === 'object' ? value?.[DEFAULT_LOCALE] : value;
    if (source && !translated) entries.push([key, source]);
  };
  for (const command of extra.commands ?? []) {
    missingText(command.summary, `cli.${command.name}.summary`);
    for (const arg of command.args ?? []) {
      missingText(arg.description, `cli.${command.name}.args.${arg.name}`);
    }
    for (const option of command.options ?? []) {
      missingText(option.description, `cli.${command.name}.options.${option.name}`);
    }
    for (const example of command.examples ?? []) {
      missingText(example.title, `cli.${command.name}.examples.${example.key}`);
    }
  }
  for (const fn of extra.api?.functions ?? []) {
    if (fn.description && !fn.descriptionEn) entries.push([`api.${fn.name}`, fn.description]);
    for (const param of fn.params) {
      if (param.description && !param.descriptionEn) {
        entries.push([`api.${fn.name}.params.${param.name}`, param.description]);
      }
    }
    if (fn.returnsDescription && !fn.returnsDescriptionEn) {
      entries.push([`api.${fn.name}.returns`, fn.returnsDescription]);
    }
  }
  for (const type of extra.api?.types ?? []) {
    if (type.description && !type.descriptionEn)
      entries.push([`api.types.${type.name}`, type.description]);
    for (const member of type.members) {
      if (member.description && !member.descriptionEn) {
        entries.push([`api.types.${type.name}.${member.name}`, member.description]);
      }
    }
  }
  return entries.length > 0
    ? {
        component: extra.slug,
        category: extra.group,
        dir: join(extra.group, basename(extra.dir)),
        packageName: extra.name,
        entries: entries.map(([key, source]) => ({ key, source })),
      }
    : undefined;
};

const writeMissing = async (components, extras = []) => {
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

  missing.push(...extras.map(extraMissing).filter(Boolean));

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

const loadExtraEntry = async (dir, { group, member, kind = 'library', config } = {}) => {
  const pkg = JSON.parse(await read(join(dir, 'package.json')).catch(() => '{}'));
  const packageName = pkg.name ?? config?.name ?? basename(dir);
  const examplesOrder = config?.examplesOrder ?? pkg.uilo?.examplesOrder ?? [];
  const { examples, exampleSources } = await loadExamples(dir, examplesOrder);
  const translations = await loadTranslations(dir);
  const name = config?.name ?? packageName;
  const slug = config?.slug ?? String(packageName).replace('@uilo/', '');

  return {
    kind,
    group,
    packageName: pkg.name,
    groupLabel: config?.category,
    member: member ?? basename(dir),
    name,
    title: extraTitles(translations, pkg.uilo?.titles),
    slug,
    dir,
    version: pkg.version,
    since: config?.since ?? pkg.uilo?.since,
    description: extraDescriptions(translations, pkg.description ?? ''),
    sitePath: config?.sitePath ?? defaultSitePath(kind, slug),
    siteId: config?.siteId ?? packageConfig?.siteId,
    examples,
    exampleSources,
    translations,
    api: await loadExtraApi(dir),
    commands: config?.commands ?? [],
    templates: config?.templates,
    readmeBanner: config?.readmeBanner ?? pkg.uilo?.readmeBanner,
  };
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
      extras.push(await loadExtraEntry(dir, { group: group.category, member }));
    }
  }
  attachExtraTypeLinks(extras);
  return extras;
};

const loadSiteEntries = async () => {
  ensureConfig();
  if (!siteConfig) throw new Error('[docs] 缺少 docs.site 配置');
  const entries = [];
  const issues = [];

  const addEntry = async (dir, member, group) => {
    const child = loadUiloConfig(dir);
    if (child.error) {
      issues.push(`${member}：${child.error}`);
      return;
    }
    const childConfig = child.config.docs?.package;
    if (!childConfig) {
      issues.push(`${member} 缺少 docs.package 配置`);
      return;
    }
    try {
      if (childConfig.kind === 'component') {
        const component = await loadComponent(dir, group, childConfig);
        if (component) entries.push(component);
        else issues.push(`${member} 无法解析组件元数据或类型`);
      } else {
        entries.push(
          await loadExtraEntry(dir, {
            group,
            member: basename(dir),
            kind: childConfig.kind,
            config: childConfig,
          }),
        );
      }
    } catch (error) {
      issues.push(`${member}：${error.message}`);
    }
  };

  for (const source of siteConfig.sources) {
    const base = resolve(root, source.dir);
    const hasPackage = await access(join(base, 'package.json'))
      .then(() => true)
      .catch(() => false);
    if (hasPackage || loadUiloConfig(base).file) {
      if (!siteConfig.ignore?.includes(source.dir)) {
        await addEntry(base, source.dir, source.group);
      }
      continue;
    }
    let dirents;
    try {
      dirents = await readdir(base, { withFileTypes: true });
    } catch {
      issues.push(`source 不存在：${source.dir}`);
      continue;
    }
    for (const dirent of dirents
      .filter((item) => item.isDirectory())
      .sort((a, b) => a.name.localeCompare(b.name))) {
      const rel = `${source.dir}/${dirent.name}`;
      if (siteConfig.ignore?.includes(rel)) continue;
      const dir = join(base, dirent.name);
      const hasPackage = await access(join(dir, 'package.json'))
        .then(() => true)
        .catch(() => false);
      if (!hasPackage && !loadUiloConfig(dir).file) continue;
      await addEntry(dir, rel, source.group);
    }
  }

  if (issues.length) throw new Error(`[docs] ${issues.join('\n[docs] ')}`);
  const components = entries.filter((entry) => entry.kind === 'component');
  if (components.length) {
    const typeIndex = await loadTypeIndex(root);
    for (const component of components) {
      const resolved = resolveTypes(component, typeIndex, components);
      component.types = resolved.types;
      component.typeLinks = resolved.links;
    }
  }
  attachExtraTypeLinks(entries.filter((entry) => entry.kind !== 'component'));
  return entries;
};

/** 同页类型链接到本地锚点，跨包类型链接到对应页面的类型声明。 */
const extraTypeClosure = (extra, index) => {
  const queue = [];
  const push = (text) => {
    if (text) queue.push(...typeNames(text));
  };
  for (const fn of extra.api?.functions ?? []) {
    for (const param of fn.params) push(param.type);
    push(fn.returns);
  }
  for (const variable of extra.api?.variables ?? []) push(variable.type);
  for (const cls of extra.api?.classes ?? []) {
    for (const param of cls.params) push(param.type);
    for (const member of cls.members) push(member.type);
  }
  for (const type of extra.api?.types ?? []) {
    if (type.kind === 'type') push(type.typeText);
    else for (const member of type.members) push(member.type);
  }
  const seen = new Set();
  while (queue.length) {
    const name = queue.shift();
    if (!name || seen.has(name)) continue;
    seen.add(name);
    const target = index.get(name)?.type;
    if (!target) continue;
    if (target.kind === 'type') push(target.typeText);
    else for (const member of target.members) push(member.type);
  }
  for (const type of extra.api?.types ?? []) seen.add(type.name);
  return seen;
};

const attachExtraTypeLinks = (extras) => {
  const index = new Map();
  for (const extra of extras) {
    for (const type of extra.api?.types ?? []) {
      if (!index.has(type.name)) index.set(type.name, { slug: extra.slug, type });
    }
  }
  for (const extra of extras) {
    const links = {};
    for (const name of extraTypeClosure(extra, index)) {
      const target = index.get(name);
      if (!target) continue;
      links[name] = target.slug === extra.slug ? `#type-${name}` : `./${target.slug}#type-${name}`;
    }
    extra.typeLinks = links;
  }
};

const hasExport = (node) =>
  node.modifiers?.some((modifier) => modifier.kind === ts.SyntaxKind.ExportKeyword) ?? false;

const docFor = (node) => {
  const parsed = tsdoc(node);
  return {
    description: parsed.description,
    en: parsed.en,
    deprecated: parsed.tags.deprecated ?? '',
    deprecatedEn: parsed.tags.deprecatedEn ?? '',
    since: parsed.tags.since ?? '',
    example: parsed.tags.example ?? '',
    exampleEn: parsed.tags.exampleEn ?? '',
    see: parsed.tags.see ?? '',
    seeEn: parsed.tags.seeEn ?? '',
  };
};

const inferredValueType = (initializer) => {
  if (!initializer) return 'unknown';
  if (ts.isStringLiteral(initializer) || ts.isNoSubstitutionTemplateLiteral(initializer)) {
    return 'string';
  }
  if (ts.isNumericLiteral(initializer)) return 'number';
  if (
    initializer.kind === ts.SyntaxKind.TrueKeyword ||
    initializer.kind === ts.SyntaxKind.FalseKeyword
  ) {
    return 'boolean';
  }
  if (ts.isArrayLiteralExpression(initializer)) return 'array';
  if (ts.isObjectLiteralExpression(initializer)) return 'object';
  return 'unknown';
};

const literalValue = (initializer) => {
  if (!initializer) return '';
  if (
    ts.isStringLiteral(initializer) ||
    ts.isNumericLiteral(initializer) ||
    ts.isNoSubstitutionTemplateLiteral(initializer) ||
    initializer.kind === ts.SyntaxKind.TrueKeyword ||
    initializer.kind === ts.SyntaxKind.FalseKeyword
  ) {
    return initializer.getText();
  }
  return '';
};

const variableEntry = (name, declaration, doc, translations) => ({
  name,
  type: declaration.type?.getText() ?? inferredValueType(declaration.initializer),
  value:
    declaration.initializer?.getText().startsWith('{') ||
    declaration.initializer?.getText().startsWith('[')
      ? ''
      : literalValue(declaration.initializer),
  ...doc,
  descriptionEn: translations[`api.variables.${name}`] ?? doc.en,
});

const enumTypeEntry = (node, translations) => {
  const doc = docFor(node);
  return {
    name: node.name.text,
    kind: 'enum',
    typeText: '',
    members: node.members.map((member, index) => {
      const name = member.name.getText();
      const memberDoc = docFor(member);
      return {
        name,
        value: member.initializer?.getText() ?? String(index),
        required: true,
        default: '',
        defaultEn: '',
        description: memberDoc.description,
        descriptionEn: translations[`api.enums.${node.name.text}.${name}`] ?? memberDoc.en,
        deprecated: memberDoc.deprecated,
      };
    }),
    ...doc,
    descriptionEn: translations[`api.enums.${node.name.text}`] ?? doc.en,
  };
};

const classEntry = (node, translations) => {
  const doc = docFor(node);
  const name = node.name?.text ?? 'default';
  const constructor = node.members.find((member) => ts.isConstructorDeclaration(member));
  const params = constructor
    ? fnParameters(constructor.parameters, fnDoc(constructor)).map((param) => ({
        ...param,
        descriptionEn:
          translations[`api.classes.${name}.params.${param.name}`] ?? param.descriptionEn,
      }))
    : [];
  const members = node.members
    .filter(
      (member) =>
        member.name && (ts.isMethodDeclaration(member) || ts.isPropertyDeclaration(member)),
    )
    .map((member) => {
      const memberDoc = docFor(member);
      const memberKey = member.name.getText();
      return {
        name: memberKey,
        kind: ts.isMethodDeclaration(member) ? 'method' : 'property',
        type: member.type?.getText() ?? 'unknown',
        description: memberDoc.description,
        descriptionEn: translations[`api.classes.${name}.${memberKey}`] ?? memberDoc.en,
      };
    });
  const signature = `new ${name}(${params
    .map((param) => `${param.name}${param.optional ? '?' : ''}: ${param.type}`)
    .join(', ')})`;
  return {
    name,
    signature,
    params,
    members,
    ...doc,
    descriptionEn: translations[`api.classes.${name}`] ?? doc.en,
  };
};

/** 参数与返回值说明沿用 TSDoc：`@param` / `@paramEn`，`@returns` / `@returnsEn`。 */
const fnDoc = (node) => {
  const doc = node.jsDoc?.[0];
  const params = {};
  const paramsEn = {};
  let returns = '';
  let returnsEn = '';
  for (const tag of doc?.tags ?? []) {
    const name = tag.tagName.text;
    const text = typeof tag.comment === 'string' ? tag.comment.trim() : '';
    if (name === 'param') {
      const key = tag.name?.getText?.() ?? '';
      if (key) params[key] = text;
    } else if (name === 'paramEn') {
      const [key, ...rest] = text.split(/\s+/);
      if (key) paramsEn[key] = rest.join(' ');
    } else if (name === 'returns' || name === 'return') {
      returns = text;
    } else if (name === 'returnsEn') {
      returnsEn = text;
    }
  }
  return { params, paramsEn, returns, returnsEn };
};

const inferredParamType = (param) => {
  if (param.type) return param.type.getText();
  const initializer = param.initializer;
  if (!initializer) return 'unknown';
  if (ts.isStringLiteral(initializer) || ts.isNoSubstitutionTemplateLiteral(initializer)) {
    return 'string';
  }
  if (ts.isNumericLiteral(initializer)) return 'number';
  if (
    initializer.kind === ts.SyntaxKind.TrueKeyword ||
    initializer.kind === ts.SyntaxKind.FalseKeyword
  ) {
    return 'boolean';
  }
  return 'unknown';
};

const fnParameters = (parameters, docs) =>
  parameters.map((param) => {
    const name = param.name.getText();
    return {
      name,
      type: inferredParamType(param),
      optional: Boolean(param.questionToken || param.initializer),
      default: param.initializer?.getText() ?? '',
      description: docs.params[name] ?? '',
      descriptionEn: docs.paramsEn[name] ?? '',
    };
  });

const fnEntry = (name, node, { docs, docNode = node, translations = {} }) => {
  const doc = docFor(docNode);
  return {
    name,
    typeParameters: node.typeParameters?.map((param) => param.getText()).join(', ') ?? '',
    params: fnParameters(node.parameters, docs).map((param) => ({
      ...param,
      descriptionEn: translations[`api.${name}.params.${param.name}`] ?? param.descriptionEn,
    })),
    returns: node.type?.getText() ?? '',
    returnsDescription: docs.returns,
    returnsDescriptionEn: translations[`api.${name}.returns`] ?? docs.returnsEn,
    ...doc,
    descriptionEn: translations[`api.${name}`] ?? doc.en,
  };
};

const typeEntry = (node, kind, typeText, translations) => {
  const doc = docFor(node);
  return {
    name: node.name.text,
    kind,
    typeText,
    members:
      kind === 'interface'
        ? interfaceMembers(node).map((member) => ({
            ...member,
            descriptionEn:
              translations[`api.types.${node.name.text}.${member.name}`] ?? member.descriptionEn,
          }))
        : [],
    ...doc,
    descriptionEn: translations[`api.types.${node.name.text}`] ?? doc.en,
  };
};

const collectExtraApi = (source, api, translations) => {
  source.forEachChild((node) => {
    if (ts.isInterfaceDeclaration(node) && hasExport(node)) {
      if (api.types.has(node.name.text)) return;
      api.types.set(node.name.text, typeEntry(node, 'interface', '', translations));
      return;
    }
    if (ts.isTypeAliasDeclaration(node) && hasExport(node)) {
      if (api.types.has(node.name.text)) return;
      api.types.set(node.name.text, typeEntry(node, 'type', node.type.getText(), translations));
      return;
    }
    if (ts.isEnumDeclaration(node) && hasExport(node)) {
      if (api.types.has(node.name.text)) return;
      api.types.set(node.name.text, enumTypeEntry(node, translations));
      return;
    }
    if (ts.isClassDeclaration(node) && hasExport(node)) {
      const entry = classEntry(node, translations);
      if (api.classes.has(entry.name)) return;
      api.classes.set(entry.name, entry);
      return;
    }
    if (ts.isFunctionDeclaration(node) && node.name && hasExport(node)) {
      if (api.functions.has(node.name.text)) return;
      api.functions.set(
        node.name.text,
        fnEntry(node.name.text, node, { docs: fnDoc(node), translations }),
      );
      return;
    }
    if (!ts.isVariableStatement(node) || !hasExport(node)) return;
    for (const declaration of node.declarationList.declarations) {
      const name = declaration.name.getText();
      if (api.functions.has(name)) continue;
      const initializer = declaration.initializer;
      const type = declaration.type;
      const signature =
        type && ts.isFunctionTypeNode(type)
          ? type
          : initializer && (ts.isArrowFunction(initializer) || ts.isFunctionExpression(initializer))
            ? initializer
            : undefined;
      if (!signature) {
        if (!api.variables.has(name)) {
          api.variables.set(name, variableEntry(name, declaration, docFor(node), translations));
        }
        continue;
      }
      api.functions.set(
        name,
        fnEntry(name, signature, { docs: fnDoc(node), docNode: node, translations }),
      );
    }
  });
};

const loadEntryExports = async (dir) => {
  const files = new Set(await typeFiles(join(dir, 'src')));
  let pkg = {};
  try {
    pkg = JSON.parse(await read(join(dir, 'package.json')));
  } catch {
    pkg = {};
  }
  const entries = [];
  const exportsField = pkg.exports && typeof pkg.exports === 'object' ? pkg.exports : {};
  for (const [key, value] of Object.entries(exportsField)) {
    if (key.endsWith('.css')) continue;
    const target = typeof value === 'string' ? value : value.import;
    if (typeof target !== 'string' || !target.includes('/dist/')) continue;
    const rel = target.replace(/^\.\/dist\//, '').replace(/\.js$/, '');
    const candidates = [join(dir, 'src', `${rel}.ts`), join(dir, 'src', rel, 'index.ts')];
    const entry = candidates.find((file) => files.has(file));
    if (entry) entries.push(entry);
  }
  const fallback = join(dir, 'src', 'index.ts');
  if (!entries.length && files.has(fallback)) entries.push(fallback);
  if (!entries.length) return new Set();

  const names = new Set();
  const visit = async (file) => {
    const text = await read(file).catch(() => '');
    if (!text.trim()) return;
    const source = parseSource(file, text);
    for (const statement of source.statements) {
      if (ts.isExportDeclaration(statement) && statement.moduleSpecifier) {
        if (!ts.isStringLiteral(statement.moduleSpecifier)) continue;
        const spec = statement.moduleSpecifier.text;
        if (!spec.startsWith('.')) continue;
        const base = resolve(dirname(file), spec);
        const target = [base, `${base}.ts`, `${base}.tsx`, join(base, 'index.ts')].find(
          (candidate) => files.has(candidate),
        );
        if (!target) continue;
        if (!statement.exportClause) {
          await visit(target);
        } else if (ts.isNamedExports(statement.exportClause)) {
          for (const element of statement.exportClause.elements) {
            names.add(element.propertyName?.text ?? element.name.text);
          }
        }
        continue;
      }
      if (!hasExport(statement)) continue;
      if (statement.name?.text) {
        names.add(statement.name.text);
      } else if (ts.isVariableStatement(statement)) {
        for (const declaration of statement.declarationList.declarations) {
          names.add(declaration.name.getText());
        }
      }
    }
  };
  for (const entry of entries) await visit(entry);
  return names;
};

const loadExtraApi = async (dir) => {
  const api = { functions: new Map(), types: new Map(), variables: new Map(), classes: new Map() };
  const translations = await loadTranslations(dir);
  const entryExports = await loadEntryExports(dir);
  const keep = (name) => entryExports.size === 0 || entryExports.has(name);
  for (const file of await typeFiles(join(dir, 'src'))) {
    if (file.endsWith('.vue')) continue;
    const text = await read(file).catch(() => '');
    if (!text.trim()) continue;
    collectExtraApi(parseSource(file, text), api, translations);
  }
  return {
    functions: [...api.functions.values()].filter((item) => keep(item.name)),
    types: [...api.types.values()].filter((item) => keep(item.name)),
    variables: [...api.variables.values()].filter((item) => keep(item.name)),
    classes: [...api.classes.values()].filter((item) => keep(item.name)),
  };
};

const extraGroupLabel = (extra, locale) =>
  configText(extra?.groupLabel, locale) || categoryLabel(extra?.group, locale);

const extraRepo = (name) => `https://github.com/UiloOrg/${name.replace(/^@[^/]+\//, '')}`;

const isProse = (block) => {
  const value = block.trim();
  return value !== '' && !/^(?:[#>*|]|```|\d+\.|-\s)/.test(value);
};

/** 文档源首段是描述，其余是正文；文档源不含 H1、语言切换、文档链接与安装段。 */
const splitContent = (source) => {
  const blocks = source.split(/\n{2,}/);
  const index = blocks.findIndex(isProse);
  if (index < 0) return { description: '', body: source };
  return {
    description: blocks[index].trim(),
    body: [...blocks.slice(0, index), ...blocks.slice(index + 1)].join('\n\n').trim(),
  };
};

const readExtraContent = async (extra, locale) => {
  const file = join(extra.dir, 'content', `${locale}.md`);
  const source = await read(file).catch(() => '');
  if (!source.trim()) {
    if (extra.kind === 'cli') {
      return { description: configText(extra.description, locale), body: '' };
    }
    throw new Error(`[docs] ${extra.name} 缺少文档源 content/${locale}.md；请先补充文档源再生成`);
  }
  return splitContent(source.trim());
};

const installBlock = (locale, packageName) =>
  `## ${text(locale, 'install')}\n\n\`\`\`bash\npnpm add ${packageName}\n\`\`\``;

const extraSignature = (fn) => {
  const generic = fn.typeParameters ? `<${fn.typeParameters}>` : '';
  const params = fn.params
    .map((param) => `${param.name}${param.optional ? '?' : ''}: ${param.type}`)
    .join(', ');
  return `${fn.name}${generic}(${params})${fn.returns ? `: ${fn.returns}` : ''}`;
};

/** 英文缺翻译时留空而不是回退中文，避免英文文档混入中文。 */
const localizedTypes = (types, locale) =>
  locale === 'en-US'
    ? types.map((type) => ({
        ...type,
        description: '',
        descriptionEn: type.descriptionEn || '',
        members: type.members.map((member) => ({
          ...member,
          description: '',
          descriptionEn: member.descriptionEn || '',
        })),
      }))
    : types;

const localizedParams = (params, locale) =>
  params.map((param) => ({
    ...param,
    description: locale === 'en-US' ? '' : param.description,
    descriptionEn: locale === 'en-US' ? param.descriptionEn || '' : param.descriptionEn,
  }));

const localizedMeta = (item, locale) =>
  locale === 'en-US'
    ? { deprecated: item.deprecatedEn, example: item.exampleEn, see: item.seeEn }
    : { deprecated: item.deprecated, example: item.example, see: item.see };

const docMetaMarkdown = (item, locale) => {
  const t = (key) => text(locale, key);
  const meta = localizedMeta(item, locale);
  const blocks = [];
  if (meta.deprecated) blocks.push(`**${t('deprecated')}**：${meta.deprecated}`);
  if (item.since) blocks.push(`**${t('sinceLabel')}**：${item.since}`);
  if (meta.example) blocks.push(`**${t('example')}**：\n\n${meta.example}`);
  if (meta.see) blocks.push(`**${t('see')}**：${meta.see}`);
  return blocks;
};

const descriptionOfEntry = (item, locale) =>
  locale === 'en-US' ? item.descriptionEn : item.description;

const variableTable = (variables, locale) => {
  const t = (key) => text(locale, key);
  return table(
    [t('variable'), t('type'), t('value'), t('description')],
    variables.map((variable) => [
      `\`${variable.name}\``,
      `\`${variable.type}\``,
      variable.value ? `\`${variable.value}\`` : '—',
      descriptionOfEntry(variable, locale) || '—',
    ]),
  );
};

const classMarkdown = (classes, locale) => {
  const t = (key) => text(locale, key);
  const blocks = [];
  for (const cls of classes) {
    blocks.push(`#### \`${cls.name}\``);
    blocks.push(`\`\`\`ts\n${cls.signature}\n\`\`\``);
    const description = descriptionOfEntry(cls, locale);
    if (description) blocks.push(description);
    blocks.push(...docMetaMarkdown(cls, locale));
    if (cls.params.length) {
      blocks.push(
        table(
          [t('param'), t('type'), t('default'), t('description')],
          cls.params.map((param) => [
            `\`${param.name}${param.optional ? '?' : ''}\``,
            `\`${param.type}\``,
            param.default ? `\`${param.default}\`` : '—',
            descriptionOfEntry(param, locale) || '—',
          ]),
        ),
      );
    }
    if (cls.members.length) {
      blocks.push(
        table(
          [t('member'), t('type'), t('description')],
          cls.members.map((member) => [
            `\`${member.name}\``,
            `\`${member.type}\``,
            descriptionOfEntry(member, locale) || '—',
          ]),
        ),
      );
    }
  }
  return blocks;
};

const extraFunctionsMarkdown = (functions, locale) => {
  const t = (key) => text(locale, key);
  const blocks = [`### ${t('functions')}`];
  for (const fn of functions) {
    blocks.push(`#### \`${fn.name}\``);
    blocks.push(`\`\`\`ts\n${extraSignature(fn)}\n\`\`\``);
    const description = descriptionOfEntry(fn, locale);
    if (description) blocks.push(description);
    blocks.push(...docMetaMarkdown(fn, locale));
    if (fn.params.length) {
      blocks.push(
        table(
          [t('param'), t('type'), t('default'), t('description')],
          fn.params.map((param) => [
            `\`${param.name}${param.optional ? '?' : ''}\``,
            `\`${param.type}\``,
            param.default ? `\`${param.default}\`` : '—',
            descriptionOfEntry(param, locale) || '—',
          ]),
        ),
      );
    }
    const returnsDescription = locale === 'en-US' ? fn.returnsDescriptionEn : fn.returnsDescription;
    blocks.push(
      `**${t('returns')}**：\`${fn.returns || 'void'}\`${returnsDescription ? ` — ${returnsDescription}` : ''}`,
    );
  }
  return blocks;
};

const extraApiMarkdown = (extra, locale) => {
  const t = (key) => text(locale, key);
  const { functions = [], types = [], variables = [], classes = [] } = extra.api ?? {};
  if (!functions.length && !types.length && !variables.length && !classes.length) return '';
  const blocks = [`## ${t('api')}`];
  if (functions.length) blocks.push(...extraFunctionsMarkdown(functions, locale));
  if (variables.length) {
    blocks.push(`### ${t('variables')}`, variableTable(variables, locale));
  }
  if (classes.length) {
    blocks.push(`### ${t('classes')}`, ...classMarkdown(classes, locale));
  }
  if (types.length) blocks.push(...typesMarkdown(localizedTypes(types, locale), locale, 3));
  return blocks.join('\n\n');
};

const functionApiView = (functions, locale) => {
  const t = (key) => text(locale, key);
  const blocks = [`### ${t('functions')}`];
  const consts = [];
  functions.forEach((fn, index) => {
    blocks.push(`#### \`${fn.name}\``);
    blocks.push(`\`\`\`ts\n${extraSignature(fn)}\n\`\`\``);
    const description = descriptionOfEntry(fn, locale);
    if (description) blocks.push(description);
    blocks.push(...docMetaMarkdown(fn, locale));
    consts.push(
      `const fn${index}Params = [\n${localizedParams(fn.params, locale)
        .map(
          (param) =>
            `  ${JSON.stringify({
              name: param.name,
              type: param.type,
              required: !param.optional,
              default: param.default,
              description: param.description,
              descriptionEn: param.descriptionEn,
            })},`,
        )
        .join('\n')}\n]`,
    );
    consts.push(
      `const fn${index}Returns = ${JSON.stringify({
        type: fn.returns || 'void',
        description: locale === 'en-US' ? '' : fn.returnsDescription,
        descriptionEn: locale === 'en-US' ? fn.returnsDescriptionEn || '' : fn.returnsDescriptionEn,
      })}`,
    );
    blocks.push(
      `<FunctionTable :params="fn${index}Params" :returns="fn${index}Returns" :type-links="typeLinks" />`,
    );
  });
  return { blocks, imports: ['FunctionTable'], consts };
};

const variableApiView = (variables, locale) => {
  const t = (key) => text(locale, key);
  const consts = [
    `const values = [\n${variables
      .map(
        (variable) =>
          `  ${JSON.stringify({
            name: variable.name,
            type: variable.type,
            value: variable.value,
            description: locale === 'en-US' ? '' : variable.description,
            descriptionEn:
              locale === 'en-US' ? variable.descriptionEn || '' : variable.descriptionEn,
          })},`,
      )
      .join('\n')}\n]`,
  ];
  return {
    blocks: [`### ${t('variables')}`, `<ValueTable :values="values" :type-links="typeLinks" />`],
    imports: ['ValueTable'],
    consts,
  };
};

const classApiView = (classes, locale) => {
  const payload = classes.map((cls) => ({
    name: cls.name,
    signature: cls.signature,
    description: locale === 'en-US' ? '' : cls.description,
    descriptionEn: locale === 'en-US' ? cls.descriptionEn || '' : cls.descriptionEn,
    deprecated: cls.deprecated,
    deprecatedEn: cls.deprecatedEn,
    since: cls.since,
    params: localizedParams(cls.params, locale).map((param) => ({
      name: param.name,
      type: param.type,
      required: !param.optional,
      default: param.default,
      description: param.description,
      descriptionEn: param.descriptionEn,
    })),
    members: cls.members.map((member) => ({
      name: member.name,
      type: member.type,
      description: locale === 'en-US' ? '' : member.description,
      descriptionEn: locale === 'en-US' ? member.descriptionEn || '' : member.descriptionEn,
    })),
  }));
  return {
    blocks: [
      `### ${text(locale, 'classes')}`,
      `<ClassTable :classes="classes" :type-links="typeLinks" />`,
    ],
    imports: ['ClassTable'],
    consts: [
      `const classes = [\n${payload.map((item) => `  ${JSON.stringify(item)},`).join('\n')}\n]`,
    ],
  };
};

const typeApiView = (types, locale) => ({
  blocks: [`<TypesTable :types="types" :type-links="typeLinks" />`],
  imports: ['TypesTable'],
  consts: [
    `const types = [\n${localizedTypes(types, locale)
      .map((item) => `  ${JSON.stringify(item)},`)
      .join('\n')}\n]`,
  ],
});

const extraApiView = (extra, locale) => {
  const { functions = [], types = [], variables = [], classes = [] } = extra.api ?? {};
  const views = [];
  if (functions.length) views.push(functionApiView(functions, locale));
  if (variables.length) views.push(variableApiView(variables, locale));
  if (classes.length) views.push(classApiView(classes, locale));
  if (types.length) views.push(typeApiView(types, locale));
  if (!views.length) return { blocks: [], imports: [], consts: [] };
  return {
    blocks: [`## ${text(locale, 'api')}`, ...views.flatMap((view) => view.blocks)],
    imports: [...new Set(views.flatMap((view) => view.imports))],
    consts: [
      ...views.flatMap((view) => view.consts),
      `const typeLinks = ${JSON.stringify(extra.typeLinks ?? {})}`,
    ],
  };
};

const renderExtraExamples = (extra, locale) => {
  const examples = examplesFor(extra, locale);
  if (!examples.length) return { markdown: '', imports: [] };
  const depth = locale === DEFAULT_LOCALE ? '../../packages' : '../../../packages';
  const imports = [];
  const blocks = examples
    .map(({ key, file }, index) => {
      const id = index + 1;
      const source = `${depth}/${extra.group}/${extra.member}/examples/${file}`;
      imports.push(`import Example${id} from '${source}'`);
      imports.push(`import exampleSource${id} from '${source}?raw'`);
      const heading =
        examples.length > 1 ? `### ${exampleTitle({ key }, locale, extra.translations)}\n\n` : '';
      return `${heading}<ExampleBlock :source="exampleSource${id}" component="${extra.member}" example="${key}" :playground="false">
  <Example${id} />
</ExampleBlock>`;
    })
    .join('\n\n');
  return { markdown: `## ${text(locale, 'examples')}\n\n${blocks}`, imports };
};

const renderExtraReadmeExamples = (extra, locale) => {
  const examples = examplesFor(extra, locale);
  if (!examples.length) return '';
  const blocks = examples
    .map(({ key, source }) => {
      const heading =
        examples.length > 1 ? `### ${exampleTitle({ key }, locale, extra.translations)}\n\n` : '';
      return `${heading}\`\`\`vue\n${source.trim()}\n\`\`\``;
    })
    .join('\n\n');
  return `## ${text(locale, 'examples')}\n\n${blocks}`;
};

const COMMAND_TEXT = {
  'zh-CN': {
    commands: '命令',
    usage: '用法',
    arguments: '参数',
    options: '选项',
    required: '必填',
    optional: '可选',
    default: '默认值',
    description: '说明',
    examples: '示例',
  },
  'en-US': {
    commands: 'Commands',
    usage: 'Usage',
    arguments: 'Arguments',
    options: 'Options',
    required: 'Required',
    optional: 'Optional',
    default: 'Default',
    description: 'Description',
    examples: 'Examples',
  },
};

const commandText = (locale, key) => COMMAND_TEXT[locale]?.[key] ?? key;

const commandDescription = (item, locale) => configText(item?.description ?? item?.summary, locale);

const commandTable = (headers, rows) =>
  table(headers, rows.length ? rows : [Array.from({ length: headers.length }, () => '—')]);

const commandMarkdown = (extra, locale) => {
  const commands = extra.commands ?? [];
  if (!commands.length) return '';
  const blocks = [`## ${commandText(locale, 'commands')}`];
  for (const command of commands) {
    blocks.push(`### \`${command.name}\``);
    const summary = commandDescription(command, locale);
    if (summary) blocks.push(summary);
    const usage = command.usage ?? `${extra.name} ${command.name}`;
    blocks.push(`**${commandText(locale, 'usage')}**：\`${usage}\``);
    if (command.aliases?.length) {
      blocks.push(`**Aliases**：${command.aliases.map((alias) => `\`${alias}\``).join(', ')}`);
    }
    if (command.args?.length) {
      blocks.push(
        commandTable(
          [
            commandText(locale, 'arguments'),
            commandText(locale, 'required'),
            commandText(locale, 'description'),
          ],
          command.args.map((arg) => [
            `\`${arg.name}\``,
            arg.required ? commandText(locale, 'required') : commandText(locale, 'optional'),
            commandDescription(arg, locale) || '—',
          ]),
        ),
      );
    }
    if (command.options?.length) {
      blocks.push(
        commandTable(
          [
            commandText(locale, 'options'),
            'Type',
            commandText(locale, 'default'),
            commandText(locale, 'description'),
          ],
          command.options.map((option) => [
            `\`${option.alias ? `${option.alias}, ` : ''}${option.name}\``,
            option.type ?? 'string',
            option.default ? `\`${option.default}\`` : '—',
            commandDescription(option, locale) || '—',
          ]),
        ),
      );
    }
    if (command.examples?.length) {
      blocks.push(`#### ${commandText(locale, 'examples')}`);
      for (const example of command.examples) {
        const title = configText(example.title, locale);
        if (title) blocks.push(title);
        blocks.push(`\`\`\`${example.lang ?? 'bash'}\n${example.code}\n\`\`\``);
      }
    }
  }
  return blocks.join('\n\n');
};

const renderExtraPage = async (extra, locale) => {
  const t = (key) => text(locale, key);
  const vp = locale === DEFAULT_LOCALE ? '../.vitepress' : '../../.vitepress';
  const title = extra.title?.[locale] || extra.name;
  const heading = title === extra.name ? title : `${title} ${extra.name}`;
  const since = extra.since ?? extra.version ?? '0.1.0';
  const { description, body } = await readExtraContent(extra, locale);
  const view = extraApiView(extra, locale);
  const blocks = view.blocks;
  const exampleView = renderExtraExamples(extra, locale);
  const commandsMarkdown = commandMarkdown(extra, locale);
  const install = extra.kind === 'guide' ? '' : installBlock(locale, extra.name);
  const imports =
    siteConfig?.components === 'theme'
      ? []
      : [
          ...new Set([
            'DocLink',
            ...(exampleView.markdown ? ['ExampleBlock'] : []),
            ...view.imports,
          ]),
        ];
  const script = `\n\n<script setup>\n${imports
    .map((name) => `import ${name} from '${vp}/components/${name}.vue'`)
    .join(
      '\n',
    )}${exampleView.imports.length ? `\n${exampleView.imports.join('\n')}` : ''}\n${view.consts.join('\n')}\n</script>`;

  const pageTemplate = pageTemplateOption || extra.templates?.page;
  if (pageTemplate) {
    return renderTemplateFile(resolveTemplateFile(extra.dir, pageTemplate), {
      entry: extra,
      locale,
      title: heading,
      description,
      content: body,
      examples: exampleView.markdown,
      api: blocks.join('\n\n'),
      commands: commandsMarkdown,
      install,
      metaLine: `<p class="component-meta">${extraGroupLabel(extra, locale)} · ${t('since')} ${since} · <DocLink href="${extraRepo(extra.packageName ?? extra.name)}">${t('source')}</DocLink></p>`,
      script,
      repo: extraRepo(extra.packageName ?? extra.name),
      text: TEXT[locale],
    });
  }

  return `---
title: ${JSON.stringify(heading)}
---

# ${heading}

${description}

<p class="component-meta">${extraGroupLabel(extra, locale)} · ${t('since')} ${since} · <DocLink href="${extraRepo(extra.packageName ?? extra.name)}">${t('source')}</DocLink></p>

${install}

${commandsMarkdown ? `${commandsMarkdown}\n\n` : ''}${exampleView.markdown ? `${exampleView.markdown}\n\n` : ''}${body}${blocks.length ? `\n\n${blocks.join('\n\n')}` : ''}${script}
`;
};

const renderExtraReadme = async (extra, locale) => {
  const t = (key) => text(locale, key);
  const title = extra.title?.[locale] || extra.name;
  const heading = title === extra.name ? title : `${title} ${extra.name}`;
  const repo = extraRepo(extra.packageName ?? extra.name);
  const repoLabel = repo.replace('https://github.com/', '');
  const docsUrl = readmeDocsUrl(locale, extra.slug, extra);
  const since = extra.since ?? extra.version ?? '0.1.0';
  const { description, body } = await readExtraContent(extra, locale);
  const examples = renderExtraReadmeExamples(extra, locale);
  const commandsMarkdown = commandMarkdown(extra, locale);
  const install = extra.kind === 'guide' ? '' : installBlock(locale, extra.name);
  const banner = readmeBanner(extra.readmeBanner, extra.name);
  const template = templateOption || extra.templates?.readme;
  if (template) {
    return renderTemplateFile(resolveTemplateFile(extra.dir, template), {
      entry: extra,
      locale,
      title: heading,
      description,
      content: body,
      examples,
      api: extraApiMarkdown(extra, locale),
      commands: commandsMarkdown,
      install,
      languageSwitch: readmeLanguageSwitch(locale, repo),
      banner,
      docsUrl,
      repo,
      text: TEXT[locale],
    });
  }

  return `${banner}# ${heading}

${readmeLanguageSwitch(locale, repo)}

> ${t('generatedExtra')}

${description}

${fieldLine(locale, t('category'), extraGroupLabel(extra, locale))}
${fieldLine(locale, t('since'), since)}
${fieldLine(locale, t('repo'), `[${repoLabel}](${repo})`)}
${fieldLine(locale, t('docs'), `[${docsUrl.replace(/^https?:\/\//, '')}](${docsUrl})`)}

${install}

${commandsMarkdown ? `${commandsMarkdown}\n\n` : ''}${examples ? `${examples}\n\n` : ''}${body}

${extraApiMarkdown(extra, locale)}
`;
};

const writeExtras = async (extras) => {
  for (const locale of LOCALES) {
    for (const extra of extras) {
      if (onlySet && !onlySet.has(entryKey(extra))) continue;
      await mkdir(pageDirFor(locale, extra), { recursive: true });
      await writeFile(pageFileFor(locale, extra), await renderExtraPage(extra, locale));
    }
  }
};

const loadStandaloneExtra = async () => {
  ensureConfig();
  const pkgFile = join(root, 'package.json');
  let pkg = {};
  try {
    pkg = JSON.parse(await read(pkgFile));
  } catch {
    if (!packageConfig?.kind) return undefined;
  }
  const group = basename(dirname(root));
  const member = basename(root);
  const kind = packageConfig?.kind;
  if (!kind) {
    if (typeof pkg.uilo?.name === 'string') return undefined;
    if (!EXTRA_GROUPS.some((item) => item.category === group && item.members.includes(member))) {
      return undefined;
    }
  }
  if (kind === 'component') return undefined;
  return loadExtraEntry(root, {
    group,
    member,
    kind: kind ?? 'library',
    config: packageConfig ?? undefined,
  });
};

const writeSidebar = async (components, extras, pluginSidebar = {}) => {
  await mkdir(join(docsDir, '.vitepress'), { recursive: true });
  await writeFile(
    join(docsDir, '.vitepress', 'sidebar.json'),
    `${JSON.stringify(
      {
        'zh-CN': [...sidebarFor(components, 'zh-CN', extras), ...(pluginSidebar['zh-CN'] ?? [])],
        'en-US': [...sidebarFor(components, 'en-US', extras), ...(pluginSidebar['en-US'] ?? [])],
      },
      null,
      2,
    )}\n`,
  );
};

const writeManifest = async (entries) => {
  const siteId = siteConfig?.siteId ?? packageConfig?.siteId ?? 'package';
  const pages = [];
  for (const locale of LOCALES) {
    for (const entry of entries) {
      pages.push({
        file: `${locale === DEFAULT_LOCALE ? '' : `${locale}/`}${routeOf(entry)}/${entry.slug}.md`,
        entry: entry.slug,
        locale,
        plugin: null,
      });
    }
  }
  const manifest = {
    version: 1,
    generator: '@uilo/cli-docs',
    siteId,
    locales: LOCALES,
    entries: entries.map((entry) => ({
      id: entry.slug,
      kind: entry.kind,
      group: entry.group,
      slug: entry.slug,
      package: entry.packageName ?? entry.name,
      dir: entry.dir,
      sitePath: entry.sitePath,
    })),
    pages,
    missing: 'i18n-missing.json',
  };
  await mkdir(join(docsDir, '.uilo-docs'), { recursive: true });
  await writeFile(
    join(docsDir, '.uilo-docs', 'manifest.json'),
    `${JSON.stringify(manifest, null, 2)}\n`,
  );
};

const checkTemplate = async (entry, file, errors) => {
  if (!file) return;
  try {
    const absolute = resolveTemplateFile(entry.dir, file);
    const source = await read(absolute);
    ejs.compile(source, { filename: absolute });
  } catch (error) {
    errors.push(`${entry.slug} 模板 ${file}：${error.message}`);
  }
};

const checkEntry = async (entry, seen, errors) => {
  if (seen.has(entry.slug)) errors.push(`slug 重复：${entry.slug}`);
  seen.add(entry.slug);

  const route = siteConfig ? routeOf(entry) : entry.sitePath?.split('/')[0] || routeOf(entry);
  if (entry.sitePath !== '/' && !entry.sitePath?.startsWith(`${route}/`)) {
    errors.push(
      `${entry.slug} 的 sitePath 必须以 ${route}/ 开头，当前为 ${entry.sitePath ?? '空'}`,
    );
  }

  if (entry.kind !== 'component' && entry.kind !== 'cli') {
    for (const locale of LOCALES) {
      const source = await read(join(entry.dir, 'content', `${locale}.md`)).catch(() => '');
      if (!source.trim()) errors.push(`${entry.slug} 缺少 content/${locale}.md`);
    }
  }

  await checkTemplate(entry, entry.templates?.readme, errors);
  await checkTemplate(entry, entry.templates?.page, errors);
};

const checkReadme = async (entry, errors) => {
  for (const [locale, file] of Object.entries(README_NAMES)) {
    const content = await read(join(entry.dir, file)).catch(() => '');
    if (!content.trim()) {
      errors.push(`${entry.slug} 缺少 ${file}`);
      continue;
    }
    if (!/自动生成|Auto-generated/.test(content)) {
      errors.push(`${entry.slug}/${file} 缺少生成标记（禁止手写）`);
    }
    if (!/README(?:\.zh-CN)?\.md/.test(content)) {
      errors.push(`${entry.slug}/${file} 缺少语言切换链接`);
    }
    if (entry.siteId && entry.sitePath) {
      const href = buildSiteUrl(entry.siteId, entry.sitePath, locale);
      if (!content.includes(href)) errors.push(`${entry.slug}/${file} 缺少文档站链接 ${href}`);
    }
  }
};

const runCheck = async () => {
  ensureConfig();
  let entries;
  if (siteConfig) {
    entries = await loadSiteEntries();
  } else if (packageConfig?.kind === 'component') {
    const component = await loadComponent(root, '', packageConfig);
    entries = component ? [component] : [];
  } else {
    entries = [...(await loadComponents()), await loadStandaloneExtra()].filter(Boolean);
  }
  if (!entries.length) {
    throw new Error('[docs] 未找到文档条目；请添加 uilo.config.ts 或 docs.package 配置');
  }
  const errors = [];
  const seen = new Set();
  for (const entry of entries) {
    await checkEntry(entry, seen, errors);
    if (checkReadmes) await checkReadme(entry, errors);
  }
  if (siteConfig?.plugins?.length) {
    const pluginCtx = createPluginContext({
      root,
      docsDir,
      siteId: siteConfig.siteId,
      locales: LOCALES,
      entries,
      siteConfig,
      packageConfig,
      siteUrl: (pathName, locale) => buildSiteUrl(siteConfig.siteId, pathName, locale),
    });
    await runPlugins(siteConfig.plugins, 'validate', pluginCtx);
    errors.push(...pluginCtx.diagnostics);
  }
  if (errors.length) throw new Error(`[docs] 校验失败：\n- ${errors.join('\n- ')}`);
  console.log(`[docs] 校验通过：${entries.length} 个文档条目`);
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
  ensureConfig();
  for (const warning of configWarnings) console.warn(`[docs] ${warning}`);
  if (docCommand === 'check') return runCheck();

  const readmeMode = standalone || docCommand === 'readme';
  if (readmeMode) standalone = true;
  const extra = readmeMode ? await loadStandaloneExtra() : undefined;
  const components = readmeMode && !extra ? await loadComponents() : [];
  const componentName = componentOption;
  if (readmeMode) {
    if (extra) {
      for (const locale of LOCALES) {
        const readmeName = README_NAMES[locale] ?? 'README.md';
        await writeFile(join(extra.dir, readmeName), await renderExtraReadme(extra, locale));
      }
      formatReadme(extra.dir);
      console.log(`[docs] 生成 ${extra.name} 的 README`);
      return;
    }
    const component = components[0];
    if (!component) throw new Error('[docs] 未找到组件或非组件文档源');
    for (const locale of LOCALES) {
      const readmeName = README_NAMES[locale] ?? 'README.md';
      await writeFile(join(component.dir, readmeName), await renderReadme(component, locale));
    }
    formatReadme(component.dir);
    console.log(`[docs] 生成 ${component.packageName} 的 README`);
    return;
  }
  if (componentName) {
    const found = await loadComponents();
    const component = found.find(
      (item) =>
        item.dirName === componentName ||
        item.packageName === componentName ||
        item.meta.name === componentName,
    );
    if (!component) throw new Error(`[docs] 未找到组件：${componentName}`);
    for (const locale of LOCALES) {
      const readmeName = README_NAMES[locale] ?? 'README.md';
      await writeFile(join(component.dir, readmeName), await renderReadme(component, locale));
    }
    formatReadme(component.dir);
    console.log(`[docs] 生成 ${component.packageName} 的 README`);
    return;
  }
  if (explicitMetaPath && !componentName) {
    throw new Error('[docs] --meta 只能与 --component 或 --standalone 一起使用');
  }

  if (siteConfig) {
    const plugins = siteConfig.plugins ?? [];
    const pluginCtx = createPluginContext({
      root,
      docsDir,
      siteId: siteConfig.siteId,
      locales: LOCALES,
      siteConfig,
      packageConfig,
      siteUrl: (pathName, locale) => buildSiteUrl(siteConfig.siteId, pathName, locale),
    });
    await runPlugins(plugins, 'beforeCollect', pluginCtx);
    const entries = await loadSiteEntries();
    pluginCtx.entries = entries;
    await runPlugins(plugins, 'afterCollect', pluginCtx);
    const siteComponents = entries.filter((entry) => entry.kind === 'component');
    const siteExtras = entries.filter((entry) => entry.kind !== 'component');
    for (const locale of LOCALES) await writeLocale(siteComponents, locale, siteExtras);
    await writeExtras(siteExtras);
    await runPlugins(plugins, 'render', pluginCtx);
    await writePluginOutputs(pluginCtx);
    await writeMissing(siteComponents, siteExtras);
    await writeSidebar(siteComponents, siteExtras, pluginCtx.sidebar);
    await writeManifest(entries);
    await runPlugins(plugins, 'afterRender', pluginCtx);
    console.log(`[docs] 生成 ${entries.length} 个文档条目（${siteConfig.siteId}）`);
    return;
  }

  const legacyComponents = await loadComponents();
  const extras = await loadExtras();
  for (const locale of LOCALES) await writeLocale(legacyComponents, locale, extras);
  await writeExtras(extras);
  await writeMissing(legacyComponents, extras);
  await writeSidebar(legacyComponents, extras);
  console.log(`[docs] 生成 ${legacyComponents.length} 个组件的中英文文档与 README`);
};

export const runDocs = async () => {
  await main();
};

export const runDocsCli = async (argv = process.argv.slice(2)) => {
  parseArgs(argv);
  await main();
};

const isCliEntry = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isCliEntry) {
  await runDocsCli();
}

#!/usr/bin/env node
import { execFileSync } from 'node:child_process';
import { access, mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';

import ts from 'typescript';

const option = (name) => {
  const index = process.argv.indexOf(name);
  return index >= 0 ? process.argv[index + 1] : '';
};
const standalone = process.argv.includes('--standalone');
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
const LOCALES = ['zh-CN', 'en-US'];
const DEFAULT_LOCALE = 'zh-CN';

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
      '自动生成，请修改 `src/*.types.ts` 的 TSDoc 或 `src/meta.ts` 后运行 `pnpm docs:gen`。',
    category: '分类',
    since: '起始版本',
    install: '安装',
    usage: '使用',
    api: 'API',
    props: '属性',
    events: '事件',
    slots: '插槽',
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
      'Auto-generated. Edit TSDoc in `src/*.types.ts` or `src/meta.ts`, then run `pnpm docs:gen`.',
    category: 'Category',
    since: 'Since',
    install: 'Install',
    usage: 'Usage',
    api: 'API',
    props: 'Props',
    events: 'Events',
    slots: 'Slots',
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

const EXTRA_GROUPS = [
  {
    category: 'commons',
    members: ['tokens', 'config', 'overlay'],
    label: { 'zh-CN': '基础能力', 'en-US': 'Foundations' },
  },
  {
    category: 'hooks',
    members: ['use-controllable-state', 'use-id'],
    label: { 'zh-CN': '组合式函数', 'en-US': 'Composables' },
  },
];

const EXAMPLE_TITLES = {
  BasicDemo: { 'zh-CN': '基础用法', 'en-US': 'Basic usage' },
  SizesDemo: { 'zh-CN': '尺寸与状态', 'en-US': 'Sizes and states' },
  ShapesDemo: { 'zh-CN': '形状与样式', 'en-US': 'Shapes and styles' },
  NumbersDemo: { 'zh-CN': '数值与状态', 'en-US': 'Values and states' },
  StatesDemo: { 'zh-CN': '状态', 'en-US': 'States' },
  ValidationDemo: { 'zh-CN': '校验', 'en-US': 'Validation' },
  MultipleDemo: { 'zh-CN': '组合', 'en-US': 'Composition' },
  ResponsiveDemo: { 'zh-CN': '响应式', 'en-US': 'Responsive' },
  FunctionDemo: { 'zh-CN': '函数调用', 'en-US': 'Function call' },
};

const read = (file) => readFile(file, 'utf8');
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
  member.name
    .getText()
    .replace(/^['"]|['"]$/g, '')
    .replace(/^\[|\]$/g, '');

const parseInterface = (source, name) => {
  let result = [];
  source.forEachChild((node) => {
    if (!ts.isInterfaceDeclaration(node) || node.name.text !== name) return;
    result = node.members.map((member) => {
      const doc = tsdoc(member);
      return {
        name: memberName(member),
        type: member.type?.getText() ?? 'unknown',
        required: !member.questionToken,
        default: doc.tags.default ?? '',
        description: doc.description,
        descriptionEn: doc.en,
      };
    });
  });
  return result;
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

const sourceMeta = (meta) => {
  const zh = meta.i18n?.[DEFAULT_LOCALE];
  return {
    title: zh?.title ?? meta.title ?? meta.name,
    description: zh?.description ?? meta.description ?? '',
  };
};

const localized = (meta, locale, translations = {}) => {
  const source = sourceMeta(meta);
  if (locale === DEFAULT_LOCALE) return source;
  const builtin = meta.i18n?.['en-US'];
  return {
    title: translations['meta.title'] ?? builtin?.title ?? source.title,
    description: translations['meta.description'] ?? builtin?.description ?? source.description,
  };
};

const loadTranslations = async (dir) => {
  try {
    return JSON.parse(await read(join(dir, 'src', 'i18n', 'en-US.json')));
  } catch {
    return {};
  }
};

const slugOf = (name) =>
  name
    .replace(/^U/, '')
    .replace(/([a-z0-9])([A-Z])/g, '$1-$2')
    .toLowerCase();

const loadComponent = async (dir, category = '') => {
  const dirName = dir.split('/').pop();
  const pkg = JSON.parse(await read(join(dir, 'package.json')));
  let metaText;
  try {
    metaText = await read(join(dir, 'src', 'meta.ts'));
  } catch {
    return undefined;
  }
  const meta = parseMeta(metaText);
  const typesFile = (await readdir(join(dir, 'src'))).find((file) => file.endsWith('.types.ts'));
  if (!typesFile) return undefined;
  const source = parseSource(typesFile, await read(join(dir, 'src', typesFile)));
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
  const examples = [...exampleMap.values()].sort((a, b) => a.key.localeCompare(b.key));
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

  return {
    category,
    dirName,
    dir,
    packageName: pkg.name,
    repo: `https://github.com/UiloOrg/${String(pkg.name).replace(/^@[^/]+\//, '')}`,
    meta,
    props: parseInterface(source, 'Props'),
    events: parseInterface(source, 'Emits'),
    slots: parseInterface(source, 'Slots'),
    examples,
    exampleSources,
    translations,
    slug: slugOf(meta.name ?? pkg.name),
  };
};

const text = (locale, key) => TEXT[locale][key];
const descriptionOf = (item, locale, translations, prefix) =>
  locale === 'en-US'
    ? (translations[`${prefix}.${item.name}`] ?? item.descriptionEn ?? item.description)
    : item.description;

const table = (headers, rows) =>
  [
    `| ${headers.join(' | ')} |`,
    `| ${headers.map(() => '---').join(' | ')} |`,
    ...rows.map((row) => `| ${row.join(' | ')} |`),
  ].join('\n');

const apiMarkdown = (component, locale) => {
  const t = (key) => text(locale, key);
  const blocks = [`## ${t('api')}`];
  if (component.props.length) {
    blocks.push(
      `### ${t('props')}`,
      table(
        [t('prop'), t('type'), t('default'), t('description')],
        component.props.map((item) => [
          `\`${item.name}${item.required ? '' : '?'}\``,
          `\`${item.type}\``,
          `\`${item.default || '—'}\``,
          descriptionOf(item, locale, component.translations, 'props') || '—',
        ]),
      ),
    );
  }
  if (component.events.length) {
    blocks.push(
      `### ${t('events')}`,
      table(
        [t('event'), t('payload'), t('description')],
        component.events.map((item) => [
          `\`${item.name}\``,
          `\`${item.type}\``,
          descriptionOf(item, locale, component.translations, 'events') || '—',
        ]),
      ),
    );
  }
  if (component.slots.length) {
    blocks.push(
      `### ${t('slots')}`,
      table(
        [t('slot'), t('description')],
        component.slots.map((item) => [
          `\`${item.name}\``,
          descriptionOf(item, locale, component.translations, 'slots') || '—',
        ]),
      ),
    );
  }
  return blocks.join('\n\n');
};

const exampleTitle = (example, locale, translations = {}) =>
  (locale === DEFAULT_LOCALE
    ? EXAMPLE_TITLES[example.key]?.[locale]
    : (translations[`examples.${example.key}`] ?? EXAMPLE_TITLES[example.key]?.[locale])) ??
  example.key;

const examplesFor = (component, locale) => {
  const order =
    locale === DEFAULT_LOCALE ? ['zh-CN', 'default', 'en-US'] : ['en-US', 'default', 'zh-CN'];
  return component.examples
    .map((example) => {
      const file = order.map((key) => example.files[key]).find(Boolean);
      return { key: example.key, file, source: file ? component.exampleSources[file] : '' };
    })
    .filter((example) => example.file);
};

const renderPage = (component, locale) => {
  const t = (key) => text(locale, key);
  const { meta, props, events, slots, dirName, repo } = component;
  const examples = examplesFor(component, locale);
  const info = localized(meta, locale, component.translations);
  const depth = locale === 'zh-CN' ? '../../packages' : '../../../packages';
  const vp = locale === 'zh-CN' ? '../.vitepress' : '../../.vitepress';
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
    .map(
      ({ key }, index) => `### ${exampleTitle({ key }, locale, component.translations)}

<ExampleBlock :source="example${index + 1}Source" component="${dirName}" example="${key}">
  <Example${index + 1} />
</ExampleBlock>`,
    )
    .join('\n\n');
  const serialize = (items, prefix) =>
    items
      .map(
        (item) =>
          `  ${JSON.stringify({
            ...item,
            description: descriptionOf(item, locale, component.translations, prefix),
          })},`,
      )
      .join('\n');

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

## ${t('api')}

<PropsTable :props="props" :events="events" :slots="slots" />

<script setup>
${exampleImports}
import ExampleBlock from '${vp}/components/ExampleBlock.vue'
import PropsTable from '${vp}/components/PropsTable.vue'

const props = [
${serialize(props, 'props')}
]
const events = [
${serialize(events, 'events')}
]
const slots = [
${serialize(slots, 'slots')}
]
</script>
`;
};

const readmeUsage = (component, locale) => {
  const first = examplesFor(component, locale)[0];
  if (!first) return text(locale, 'noExample');
  const source = first.source.replaceAll("from '../src'", `from '${component.packageName}'`).trim();
  return `\`\`\`vue\n${source}\n\`\`\``;
};

const readmeExampleLines = (component, locale) => {
  const separator = locale === 'en-US' ? ': ' : '：';
  return examplesFor(component, locale)
    .map(
      (example) =>
        `- \`${example.file}\`${separator}${exampleTitle(example, locale, component.translations)}`,
    )
    .join('\n');
};

const renderReadme = (component, locale) => {
  const t = (key) => text(locale, key);
  const { meta, packageName, repo } = component;
  const repoLabel = repo.replace('https://github.com/', '');
  const info = localized(meta, locale, component.translations);
  const usage = readmeUsage(component, locale);
  const exampleLines = readmeExampleLines(component, locale);
  const category = CATEGORY_LABEL[meta.category]?.[locale] ?? meta.category;
  const since = meta.since ?? '0.1.0';
  const title = `# ${meta.name} ${info.title}`;

  return `${title}

> ${t('generated')}

${info.description}

- ${t('category')}：${category}
- ${t('since')}：${since}
- ${t('repo')}：[${repoLabel}](${repo})

## ${t('install')}

\`\`\`bash
pnpm add ${packageName}
\`\`\`

## ${t('usage')}

${usage}

## ${t('examples')}

${exampleLines}

${apiMarkdown(component, locale)}
`;
};

const sidebarFor = (components, locale, extras = []) => {
  const base = locale === DEFAULT_LOCALE ? '/components' : '/en/components';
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
      .map((extra) => ({ text: extra.name, link: `${base}/${extra.slug}` }));
    if (items.length) groups.push({ text: group.label[locale], items });
  }
  const overview = {
    text: locale === DEFAULT_LOCALE ? '概览' : 'Overview',
    items: [
      {
        text: locale === DEFAULT_LOCALE ? '组件总览' : 'All components',
        link: `${base}/`,
      },
    ],
  };
  return [overview, ...groups];
};

const loadComponents = async () => {
  if (standalone) {
    const component = await loadComponent(root);
    return component ? [component] : [];
  }
  const components = [];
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
      const component = await loadComponent(join(root, category, dir), category);
      if (component) components.push(component);
    }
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
  const galleryName = locale === DEFAULT_LOCALE ? 'GalleryDemo.vue' : 'GalleryDemo.en-US.vue';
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
  const canPreview = Boolean(examplePath);
  const indexSource = await read(
    join(root, component.category, component.dirName, 'src', 'index.ts'),
  ).catch(() => '');
  const callable = /export\s+(?:const|function)\s+(?:show|open)[A-Z]/.test(indexSource);
  const tag = callable ? `<span class="component-card__tag">${t('functionApi')}</span>` : '';
  let preview = `<span class="component-card__initial">${escapeHtml(info.title.slice(0, 1))}</span>`;
  if (canPreview) {
    const alias = `Gallery${pascalName(component.dirName)}`;
    imports.push(
      `import ${alias} from '${depth}/${component.category}/${component.dirName}/${examplePath}'`,
    );
    preview = `<${alias} />`;
  }
  return {
    group: component.meta.category,
    card: `<a class="component-card" href="./${component.slug}">
  <div class="component-card__preview${canPreview ? '' : ' component-card__preview--empty'}" aria-hidden="true">${canPreview ? `<GalleryPreview>${preview}</GalleryPreview>` : preview}</div>
  <div class="component-card__body">
    <div class="component-card__title">${escapeHtml(info.title)} <code>${escapeHtml(component.meta.name)}</code>${tag}</div>
    <p class="component-card__desc">${escapeHtml(info.description.replace(/`/g, ''))}</p>
  </div>
</a>`,
  };
};

const renderExtraCard = (extra) => `<a class="component-card" href="./${extra.slug}">
  <div class="component-card__preview" aria-hidden="true"><ExtrasPreview slug="${extra.slug}" /></div>
  <div class="component-card__body">
    <div class="component-card__title">${escapeHtml(extra.name)}</div>
    <p class="component-card__desc">${escapeHtml(extra.description.replace(/`/g, ''))}</p>
  </div>
</a>`;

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
  for (const extra of extras) addCard(extra.group, renderExtraCard(extra));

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

  return `---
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
};

const writeLocale = async (components, locale, extras = []) => {
  const pagesDir =
    locale === 'zh-CN' ? join(docsDir, 'components') : join(docsDir, 'en', 'components');
  await rm(pagesDir, { recursive: true, force: true });
  await mkdir(pagesDir, { recursive: true });

  const t = (key) => text(locale, key);
  for (const component of components) {
    await writeFile(join(pagesDir, `${component.slug}.md`), renderPage(component, locale));
  }

  await writeFile(join(pagesDir, 'index.md'), await renderOverview(components, extras, locale));

  const readme = locale === 'zh-CN' ? 'README.md' : 'README.en.md';
  const lines = components.map((component) => {
    const info = localized(component.meta, locale, component.translations);
    const repo = `https://github.com/UiloOrg/kit-${component.dirName}`;
    return `- [${info.title}](${repo}) — \`${component.packageName}\``;
  });
  await writeFile(
    join(root, readme),
    `# ${t('componentsTitle')}

${lines.join('\n')}
`,
  );
};

const writeMissing = async (components) => {
  const missing = [];
  for (const component of components) {
    const translations = component.translations;
    const info = sourceMeta(component.meta);
    const entries = [
      ['meta.title', info.title],
      ['meta.description', info.description],
      ...component.props.map((item) => [`props.${item.name}`, item.description]),
      ...component.events.map((item) => [`events.${item.name}`, item.description]),
      ...component.slots.map((item) => [`slots.${item.name}`, item.description]),
      ...component.examples.map((example) => [
        `examples.${example.key}`,
        EXAMPLE_TITLES[example.key]?.[DEFAULT_LOCALE] ?? example.key,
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
      locale === DEFAULT_LOCALE ? join(docsDir, 'components') : join(docsDir, 'en', 'components');
    const readmeName = locale === DEFAULT_LOCALE ? 'README.md' : 'README.en.md';
    for (const extra of extras) {
      const body = await read(join(extra.dir, readmeName)).catch(() =>
        read(join(extra.dir, 'README.md')),
      );
      const page = `---\ntitle: "${extra.name}"\n---\n\n${body.trim()}\n`;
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
    execFileSync('pnpm', ['exec', 'prettier', '--write', 'README.md', 'README.en.md'], {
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
  const componentName = option('--component');
  if (standalone) {
    const component = components[0];
    if (!component) throw new Error('[docs] 未找到组件');
    for (const locale of LOCALES) {
      const readmeName = locale === DEFAULT_LOCALE ? 'README.md' : 'README.en.md';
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
      const readmeName = locale === DEFAULT_LOCALE ? 'README.md' : 'README.en.md';
      await writeFile(join(component.dir, readmeName), renderReadme(component, locale));
    }
    formatReadme(component.dir);
    console.log(`[docs] 生成 ${component.packageName} 的 README`);
    return;
  }
  const extras = await loadExtras();
  for (const locale of LOCALES) await writeLocale(components, locale, extras);
  await writeExtras(extras);
  await writeMissing(components);
  await writeSidebar(components, extras);
  console.log(`[docs] 生成 ${components.length} 个组件的中英文文档与 README`);
};

await main();

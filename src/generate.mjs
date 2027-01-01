#!/usr/bin/env node
/* eslint-disable max-depth */
import { execFileSync } from 'node:child_process';
import { access, mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { basename, dirname, extname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  docsSites,
  loadUiloConfig,
  siteUrl as buildSiteUrl,
  validateUiloConfig,
} from '@uilo/config/docs';
import ejs from 'ejs';
import ts from 'typescript';

import { wantsJsonOutput } from './cli-args.mjs';
import { parseCliCommandsForPackage } from './cli-parse.mjs';
import { createDocsCli } from './i18n.mjs';
import { findSourceLocaleResidue, formatSourceLocaleResidue } from './language.mjs';
import { resolvePackagePaths, resolveSiteEntries, resolveSitePaths } from './model.mjs';
import { relativeImport } from './paths.mjs';
import { createPluginContext, runPlugins, writePluginOutputs } from './plugins.mjs';
import { COMMAND_TEXT, TEXT } from './text.mjs';

const initialCli = createDocsCli([]);
let docsI18n = initialCli.i18n;
let docsReporter = initialCli.reporter;
let docsJson = false;
const t = (key, params) => docsI18n.format(key, params);
const useCliArgv = (argv) => {
  const cli = createDocsCli(argv);
  docsI18n = cli.i18n;
  docsReporter = cli.reporter;
  docsJson = wantsJsonOutput(argv);
};
const report = (level, code, params = {}, data = {}) => {
  if (docsJson) {
    docsReporter[level](code, params, data);
    return;
  }
  const line = `[docs] ${t(code, params)}`;
  if (level === 'warn') console.warn(line);
  else if (level === 'error') console.error(line);
  else console.log(line);
};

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
let outputPaths = defaultOutputPaths(docsDir);
let docsExplicit = false;
let docCommand = '';
let templateOption = '';
let pageTemplateOption = '';
let checkReadmes = false;
let withReadmes = false;
let dryRun = false;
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

function defaultOutputPaths(base) {
  return {
    root: base,
    pages: base,
    sidebar: join(base, '.vitepress', 'sidebar.json'),
    nav: join(base, '.vitepress', 'nav.json'),
    manifest: join(base, '.uilo-docs', 'manifest.json'),
    missing: join(base, 'i18n-missing.json'),
    llms: join(base, 'public', 'llms.txt'),
    llmsFull: join(base, 'public', 'llms-full.txt'),
  };
}

export const configureDocs = (options = {}) => {
  root = options.root === undefined ? process.cwd() : resolve(options.root);
  docsExplicit = options.docs !== undefined;
  docsDir = resolve(options.docs ?? join(root, '..', 'docs'));
  outputPaths = defaultOutputPaths(docsDir);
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
  withReadmes = options.withReadmes ?? false;
  dryRun = options.dryRun ?? false;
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
    withReadmes: argv.includes('--with-readmes'),
    dryRun: argv.includes('--dry-run'),
  });
  if (argv.includes('--check')) docCommand = 'check';
};

const ensureConfig = () => {
  if (uiloLoaded) return uiloLoaded;
  uiloLoaded = loadUiloConfig(root);
  configWarnings = [...uiloLoaded.warnings];
  if (uiloLoaded.error) {
    throw new Error(`[docs] ${t('cli.docs.error.config', { message: uiloLoaded.error })}`);
  }
  const issues = validateUiloConfig(uiloLoaded.config);
  if (issues.length) throw new Error(`[docs] ${issues.join('；')}`);
  packageConfig = uiloLoaded.config.docs?.package ?? null;
  siteConfig = uiloLoaded.config.docs?.site ?? null;
  if (siteConfig) {
    outputPaths = resolveSitePaths({
      root,
      siteConfig,
      docsExplicit,
      explicitDocsDir: docsDir,
    });
    docsDir = outputPaths.root;
    siteRoutes = { component: 'components', library: 'packages', cli: 'cli', guide: 'guide' };
    Object.assign(siteRoutes, siteConfig.routes ?? {});
  }
  return uiloLoaded;
};

const loadPackagePathModel = (dir, config) =>
  resolvePackagePaths({
    dir,
    config,
    locales: LOCALES,
    sourceLocale: SOURCE_LOCALE,
    readmeNames: README_NAMES,
    cliI18n: loadUiloConfig(dir).config?.cli?.i18n ?? {},
  });

const readLocalizedFiles = async (files = [], { trim = false } = {}) => {
  const parts = [];
  for (const file of files) {
    const text = await read(file).catch(() => '');
    if (!text) continue;
    parts.push(trim ? text.trim() : text);
  }
  return parts.join(trim ? '\n\n' : '');
};

const readLocalizedJson = async (files = []) => {
  const merged = {};
  for (const file of files) {
    const value = JSON.parse(await read(file));
    if (value && typeof value === 'object') Object.assign(merged, value);
  }
  return merged;
};

const configText = (value, locale) => {
  if (typeof value === 'string') return locale === SOURCE_LOCALE ? value : '';
  if (!value) return '';
  return value[locale] ?? (locale === SOURCE_LOCALE ? value['zh-CN'] : '') ?? '';
};

const SOURCE_LOCALE = 'zh-CN';
const DEFAULT_LOCALE = 'en-US';
const LOCALES = ['en-US', 'zh-CN'];
const README_NAMES = { 'en-US': 'README.md', 'zh-CN': 'README.zh-CN.md' };

const read = (file) => readFile(file, 'utf8');
const SCRIPT_BLOCK = /<script\b[^>]*>([\s\S]*?)<\/script>/g;

/** 组件类型可写在 `src/*.types.ts`，也可写在 SFC 的 `<script>` 块。 */
const sfcScriptSource = (text) =>
  [...text.matchAll(SCRIPT_BLOCK)].map((match) => match[1]).join('\n');

const scriptKindFor = (file) => {
  if (file.endsWith('.tsx')) return ts.ScriptKind.TSX;
  if (file.endsWith('.jsx')) return ts.ScriptKind.JSX;
  if (/\.(?:mjs|cjs|js)$/.test(file)) return ts.ScriptKind.JS;
  return ts.ScriptKind.TS;
};

const parseSource = (file, text) =>
  ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, scriptKindFor(file));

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
const loadSfcDefaults = async (sourceFiles = [], preferredVue = '') => {
  const files = sourceFiles
    .filter((file) => file.endsWith('.vue'))
    .sort((a, b) => {
      const preferred = `${preferredVue}.vue`;
      const aBase = basename(a);
      const bBase = basename(b);
      if (aBase === preferred) return -1;
      if (bBase === preferred) return 1;
      return aBase.localeCompare(bBase);
    });
  const defaults = new Map();
  for (const file of files) {
    const text = sfcScriptSource(await read(file).catch(() => ''));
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

/** package.json 回退元数据：名称派生、分类按目录。 */
const metaFromPackage = (pkg, category = '') => ({
  name: pkg.uilo?.name ?? pascalComponentName(pkg.name),
  category,
  title: pascalComponentName(pkg.name),
  description: '',
});

const normalizeMeta = (value, category = '') => ({
  ...value,
  name: value.name ?? '',
  category: value.category ?? category,
  title: value.title ?? value.name ?? '',
  description: value.description ?? '',
});

const loadMeta = async (
  dir,
  category,
  explicitPath,
  packageJsonPath = join(dir, 'package.json'),
) => {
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
  const pkgText = await read(packageJsonPath).catch(() => null);
  if (pkgText) {
    return metaFromPackage(JSON.parse(pkgText), category || '');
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
  const builtin = meta.i18n?.[DEFAULT_LOCALE];
  return {
    title: translations['meta.title'] ?? builtin?.title ?? meta.name ?? '',
    description: translations['meta.description'] ?? builtin?.description ?? '',
  };
};

const loadTranslations = async (i18nPaths = {}) => {
  const translations = await readLocalizedJson(i18nPaths[DEFAULT_LOCALE] ?? []);
  const zh = await readLocalizedJson(i18nPaths[SOURCE_LOCALE] ?? []);
  for (const [key, value] of Object.entries(zh)) translations[`zh-CN.${key}`] = value;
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

const SOURCE_FILE = /\.(?:d\.ts|d\.mts|d\.cts|ts|tsx|mts|cts|mjs|cjs|js|jsx)$/;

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
    if (entry.isFile() && (SOURCE_FILE.test(entry.name) || entry.name.endsWith('.vue'))) {
      files.push(join(dir, entry.name));
    }
  }
  return files;
};

const fileExists = (file) =>
  access(file)
    .then(() => true)
    .catch(() => false);

const resolvePackageTarget = async (dir, target) => {
  const rel = target.replace(/^\.\//, '');
  const match = rel.match(/^dist\/(.+?)\.(?:m?js|d\.ts|d\.mts)$/);
  if (!match) {
    const direct = resolve(dir, rel);
    return (await fileExists(direct)) ? [direct] : [];
  }
  const base = match[1].replace(/\.d$/, '');
  const candidates = [];
  for (const ext of ['ts', 'mts', 'mjs', 'js']) candidates.push(`src/${base}.${ext}`);
  for (const ext of ['ts', 'mts', 'mjs', 'js']) candidates.push(`src/${base}/index.${ext}`);
  const resolved = [];
  for (const candidate of candidates) {
    const file = resolve(dir, candidate);
    if (await fileExists(file)) resolved.push(file);
  }
  return resolved;
};

const collectExportsTargets = (value, targets) => {
  if (typeof value === 'string') targets.push(value);
  else if (value && typeof value === 'object') {
    for (const child of Object.values(value)) collectExportsTargets(child, targets);
  }
  return targets;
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
  const localDir = `${component.inputDir ?? component.dir}${sep}`;
  const definition = definitions.find((item) => item.file.startsWith(localDir)) ?? definitions[0];
  const local = definition.file.startsWith(localDir);
  const owner = components.find((item) =>
    definition.file.startsWith(`${item.inputDir ?? item.dir}${sep}`),
  );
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

const loadTypeSource = async (sourceFiles = [], preferredVue = '') => {
  const typesFile = sourceFiles.find((file) => file.endsWith('.types.ts'));
  if (typesFile) {
    return { file: typesFile, text: await read(typesFile) };
  }
  const candidates = [];
  for (const file of sourceFiles.filter((entry) => /^U.+\.vue$/.test(basename(entry)))) {
    const text = sfcScriptSource(await read(file));
    if (/export\s+(?:interface|type)\s+\w+/.test(text)) {
      candidates.push({ file: basename(file), path: file, text });
    }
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
  return { file: join(dirname(candidates[0].path), '__types__.ts'), text };
};

const LOCALE_SUFFIX = new RegExp(`\\.(${LOCALES.join('|')})$`);

/** 组件与非组件包共用同一套示例约定：未配置 locale 时支持 `<Key>.vue` 与 `<Key>.en-US.vue`。 */
const loadExamples = async (model, examplesOrder = [], dirName = '') => {
  const exampleMap = new Map();
  const add = (key, locale, file, displayName) => {
    const entry = exampleMap.get(key) ?? { key, files: {} };
    if (entry.files[locale] && entry.files[locale] !== file) {
      throw new Error(`[docs] 示例 ${displayName} 的 ${locale} 文件重复：${key}`);
    }
    entry.files[locale] = file;
    exampleMap.set(key, entry);
  };
  const grouped = model?.mode === 'localized' ? model.byLocale : null;
  if (grouped) {
    for (const locale of LOCALES) {
      for (const file of grouped[locale] ?? []) {
        const stem = basename(file, extname(file));
        const suffix = `.${locale}`;
        const key = stem.endsWith(suffix) ? stem.slice(0, -suffix.length) : stem;
        add(key, locale, file, basename(file));
      }
    }
  } else {
    for (const file of model?.files ?? []) {
      const stem = basename(file, extname(file));
      const match = stem.match(LOCALE_SUFFIX);
      const key = match ? stem.slice(0, -match[0].length) : stem;
      add(key, match ? match[1] : 'default', file, basename(file));
    }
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
      exampleSources[file] = await read(file);
    }
    const hasChinese = Object.values(example.files).some((file) =>
      /[\u4e00-\u9fff]/.test(exampleSources[file]),
    );
    if (hasChinese && !example.files['en-US']) {
      throw new Error(
        `[docs] ${t('cli.docs.error.examplesMissingEn', { name: dirName, key: example.key })}`,
      );
    }
    const localizedFile = example.files[DEFAULT_LOCALE];
    if (localizedFile) {
      const hits = findSourceLocaleResidue(exampleSources[localizedFile], {
        locale: DEFAULT_LOCALE,
        sourceLocale: SOURCE_LOCALE,
      });
      if (hits.length) {
        throw new Error(
          `[docs] ${t('cli.docs.error.localeResidue', {
            locale: DEFAULT_LOCALE,
            name: relative(root, localizedFile).split(sep).join('/'),
            lines: formatSourceLocaleResidue(hits),
          })}`,
        );
      }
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
  const dirName = basename(dir);
  const config = entryConfig ?? packageConfig;
  const paths = await loadPackagePathModel(dir, config);
  const pkgText = paths.packageJson ? await read(paths.packageJson).catch(() => null) : null;
  const pkg = pkgText ? JSON.parse(pkgText) : {};
  const packageName = pkg.name ?? entryConfig?.name ?? dirName;
  const meta = await loadMeta(
    paths.inputRoot,
    category,
    metaPath || paths.meta,
    paths.packageJson,
  ).catch(() => undefined);
  if (!meta) return undefined;
  const typeSource = await loadTypeSource(paths.sourceFiles, meta.name);
  if (!typeSource) return undefined;
  const source = parseSource(typeSource.file, typeSource.text);
  const examplesOrder = entryConfig?.examplesOrder ?? pkg.uilo?.examplesOrder ?? [];
  const { examples, exampleSources } = await loadExamples(paths.examples, examplesOrder, dirName);
  const translations = await loadTranslations(paths.i18n);
  const contentZh = (await readLocalizedFiles(paths.content[SOURCE_LOCALE], { trim: true })).trim();
  const contentEn = (
    await readLocalizedFiles(paths.content[DEFAULT_LOCALE], { trim: true })
  ).trim();
  if (contentZh && !contentEn) {
    throw new Error(
      `[docs] ${t('cli.docs.error.contentMissing', { name: dirName, locale: 'en-US' })}`,
    );
  }
  if (!contentZh && contentEn) {
    throw new Error(
      `[docs] ${t('cli.docs.error.contentMissing', { name: dirName, locale: 'zh-CN' })}`,
    );
  }
  const apiGroups = applyPropDefaults(
    parseApiGroups(source),
    await loadSfcDefaults(paths.sourceFiles, meta.name),
  );
  const primary = apiGroups[0] ?? { props: [], events: [], slots: [], expose: [] };
  const extraApi = await loadExtraApi(paths, entryConfig, pkg);
  const normalizedMeta = {
    ...meta,
    name: entryConfig?.name ?? meta.name,
  };
  const slug = entryConfig?.slug ?? slugOf(normalizedMeta.name ?? pkg.name);

  return {
    kind: 'component',
    group: category,
    category,
    dirName,
    dir,
    inputDir: paths.inputRoot,
    outputRoot: paths.outputRoot,
    readmePaths: paths.readmePaths,
    i18nPaths: paths.i18n,
    gallery: paths.gallery,
    templateReadmePath: paths.templates.readme,
    templatePagePath: paths.templates.page,
    sourceFiles: paths.sourceFiles,
    entryPath: paths.entryPath,
    packageName,
    ...repositoryFields(resolveRepository(paths.inputRoot, pkg, config)),
    siteId: entryConfig?.siteId ?? packageConfig?.siteId,
    meta: normalizedMeta,
    categoryLabel: entryConfig?.category,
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
    readmeBanner: entryConfig?.readmeBanner ?? pkg.uilo?.readmeBanner,
    readmeApi: entryConfig?.readmeApi ?? pkg.uilo?.readmeApi,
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
  const types = localizedTypes([...(component.types ?? []), ...extraApi.types], locale);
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

const relativeDirImport = (fromDir, targetDir) => {
  const value = relative(fromDir, targetDir).split(sep).join('/');
  if (!value) return '.';
  return value.startsWith('.') ? value : `./${value}`;
};

const renderPage = (component, locale, outputDir) => {
  const t = (key) => text(locale, key);
  const { meta, props, events, slots, expose, types: baseTypes, dirName, repo } = component;
  const extraApi = componentExtraApi(component);
  const types = localizedTypes([...(baseTypes ?? []), ...extraApi.types], locale);
  const apiGroups = component.apiGroups ?? [];
  const multiApi = apiGroups.length > 1;
  const examples = examplesFor(component, locale);
  const info = localized(meta, locale, component.translations);
  const pageDir = outputDir ?? pageDirFor(locale, component);
  const vp = relativeDirImport(pageDir, join(outputPaths.root, '.vitepress'));
  const exampleImports = examples
    .map(
      ({ file }, index) =>
        `import Example${index + 1} from '${relativeImport(pageDir, file)}'
import example${index + 1}Source from '${relativeImport(pageDir, file)}?raw'`,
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

<p class="component-meta">${componentCategoryLabel(component, locale)}${component.version ? ` · ${locale === 'zh-CN' ? '起始版本' : 'Since'} ${component.version}` : ''} · <DocLink href="${repo}">${t('source')}</DocLink></p>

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

const readmeBannerUrl = (value, siteId) => {
  if (typeof value !== 'string' || value.trim() === '') return '';
  const url = value.trim();
  if (url.startsWith('/')) {
    return siteId ? buildSiteUrl(siteId, url.replace(/^\/+/, '')) : `${README_DOCS_BASE}${url}`;
  }
  return url;
};

/** README 顶部品牌横幅：由 package.json 的 uilo.readmeBanner 配置，未配置时不输出。 */
const readmeBanner = (banner, fallbackAlt, siteId) => {
  if (!banner) return '';
  const config = typeof banner === 'string' ? { light: banner } : banner;
  if (!config || typeof config !== 'object') return '';
  const light = readmeBannerUrl(config.light ?? config.src, siteId);
  if (!light) return '';
  const dark = readmeBannerUrl(config.dark, siteId);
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
const readmeLanguageSwitch = (locale, repo, readmePaths = {}, dir = root) => {
  const entry = README_LANGUAGES[locale] ?? README_LANGUAGES[DEFAULT_LOCALE];
  const alternateLocale = locale === SOURCE_LOCALE ? DEFAULT_LOCALE : SOURCE_LOCALE;
  const alternatePath = readmePaths[alternateLocale];
  const alternateFile = alternatePath
    ? relative(dir, alternatePath).split(sep).join('/')
    : entry.alternateFile;
  const alternate = `[${entry.alternate}](${repo}/${alternateFile})`;
  return locale === SOURCE_LOCALE
    ? `${alternate} | ${entry.current}`
    : `${entry.current} | ${alternate}`;
};

const resolveTemplateFile = (dir, file) => {
  const absolute = resolve(dir, file);
  const rootAbsolute = `${resolve(root)}${sep}`;
  if (!absolute.startsWith(rootAbsolute)) {
    throw new Error(`[docs] ${t('cli.docs.error.templateOutside', { file })}`);
  }
  return absolute;
};

const renderTemplateFile = (file, data) => ejs.renderFile(file, data, { async: true });

const foldReadmeApi = (markdown, mode, locale) => {
  const body = markdown.trim();
  if (mode !== 'collapsible' || !body) return markdown;
  const summary = locale === 'zh-CN' ? 'API 参考（展开查看）' : 'API reference (expand)';
  return `<details>\n<summary>${summary}</summary>\n\n${body}\n\n</details>`;
};

const rewriteReadmeLinks = (markdown, entry, locale) => {
  if (!entry.siteId) return markdown;
  return markdown.replace(/\]\((\/(?!\/)[^)\s]+)(#[^)\s]*)?\)/g, (match, rawPath, hash = '') => {
    const clean = rawPath.replace(/^\/+/, '');
    let targetLocale = locale;
    let targetPath = clean;
    for (const candidate of LOCALES) {
      if (clean === candidate || clean.startsWith(`${candidate}/`)) {
        targetLocale = candidate;
        targetPath = clean.slice(candidate.length + 1);
        break;
      }
    }
    if (!targetPath) return match;
    return `](${buildSiteUrl(entry.siteId, targetPath, targetLocale)}${hash})`;
  });
};

const renderReadme = async (component, locale) => {
  const t = (key) => text(locale, key);
  const {
    meta,
    packageName,
    repo,
    repoLabel = repo.replace('https://github.com/', ''),
  } = component;
  const info = localized(meta, locale, component.translations);
  const usage = readmeUsage(component);
  const exampleBody = readmeExamples(component, locale);
  const docsUrl = readmeDocsUrl(locale, component.slug, component);
  const category = componentCategoryLabel(component, locale);
  const title = `# ${meta.name} ${info.title}`;
  const banner = readmeBanner(component.readmeBanner, meta.name, component.siteId);
  const languageSwitch = readmeLanguageSwitch(
    locale,
    component.repoBlobBase ?? repo,
    component.readmePaths,
    component.dir,
  );
  const template = templateOption || component.templateReadmePath;
  if (template) {
    return rewriteReadmeLinks(
      await renderTemplateFile(resolveTemplateFile(component.dir, template), {
        entry: component,
        locale,
        title: `${meta.name} ${info.title}`,
        description: info.description,
        content: component.content?.[locale] ?? '',
        examples: exampleBody,
        api: apiMarkdown(component, locale),
        commands: '',
        install: installBlock(locale, packageName),
        languageSwitch,
        banner,
        docsUrl,
        repo,
        text: TEXT[locale],
      }),
      component,
      locale,
    );
  }

  const output = `${banner}${title}

${languageSwitch}

${info.description}

${fieldLine(locale, t('category'), category)}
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

${foldReadmeApi(apiMarkdown(component, locale), component.readmeApi, locale)}
`;
  return rewriteReadmeLinks(output, component, locale);
};

const componentCategoryLabel = (entry, locale) =>
  configText(entry.categoryLabel, locale) ||
  siteConfig?.categories?.[entry.meta.category]?.label?.[locale] ||
  entry.meta.category ||
  '';

const categoryOrder = (label, locale) => {
  for (const [key, item] of Object.entries(siteConfig?.categories ?? {})) {
    if (key === label || item?.label?.[locale] === label) return item.order ?? 999;
  }
  return 999;
};

const categoryLabel = (group, locale) => siteConfig?.categories?.[group]?.label?.[locale] ?? group;

const sidebarLink = (entry, locale, path = routeOf(entry)) => {
  const prefix = locale === DEFAULT_LOCALE ? '' : `/${locale}`;
  return `${prefix}/${path}/${entry.slug}`;
};

const entryGroupLabel = (entry, locale, scope = {}) => {
  const override = scope.groupOverrides?.[entry.slug];
  if (override) return configText(override, locale) || entryGroupLabel(entry, locale);
  return entry.kind === 'component'
    ? categoryLabel(entry.meta.category, locale)
    : extraGroupLabel(entry, locale);
};

const sidebarFor = (components, locale, extras = [], scope = {}) => {
  const route = scope.path ?? overviewRoute();
  const base = locale === DEFAULT_LOCALE ? `/${route}` : `/${locale}/${route}`;
  const categories = new Map();
  for (const component of components) {
    const info = localized(component.meta, locale, component.translations);
    const items = categories.get(component.meta.category) ?? [];
    items.push({
      text: `${info.title} ${component.meta.name}`,
      link: sidebarLink(component, locale, scope.path),
    });
    categories.set(component.meta.category, items);
  }
  const groups = [...categories.entries()].map(([category, items]) => ({
    text: categoryLabel(category, locale),
    items,
  }));
  const extraGroups = new Map();
  for (const extra of extras) {
    const label = entryGroupLabel(extra, locale, scope);
    const items = extraGroups.get(label) ?? [];
    items.push({
      text: `${configText(extra.title, locale) || extra.name}${entryIsCli(extra) ? ' · CLI' : ''}`,
      link: sidebarLink(extra, locale, scope.path),
    });
    extraGroups.set(label, items);
  }
  for (const [label, items] of [...extraGroups.entries()].sort(
    ([a], [b]) => categoryOrder(a, locale) - categoryOrder(b, locale),
  )) {
    groups.push({ text: label, items });
  }
  const overviewItems = [
    {
      text:
        configText(scope.label, locale) ||
        configText(scope.title, locale) ||
        configText(siteConfig?.overview?.label, locale) ||
        configText(siteConfig?.overview?.title, locale) ||
        (locale === SOURCE_LOCALE ? '组件总览' : 'All components'),
      link: `${base}/`,
    },
  ];
  const themePage = siteConfig?.themePage?.[locale] ?? siteConfig?.themePage?.[DEFAULT_LOCALE];
  if (themePage) {
    overviewItems.push({
      text: themePage.title,
      link: `${base}/theme-customize`,
    });
  }
  const overview = {
    text: locale === SOURCE_LOCALE ? '概览' : 'Overview',
    items: overviewItems,
  };
  return [overview, ...groups];
};

const loadComponents = async () => {
  const components = [];
  if (standalone) {
    const component = await loadComponent(root, '', packageConfig, explicitMetaPath);
    if (component) components.push(component);
  } else {
    const categories = await readdir(root, { withFileTypes: true }).catch(() => []);
    for (const categoryEntry of categories
      .filter(
        (entry) =>
          entry.isDirectory() &&
          !entry.name.startsWith('.') &&
          !TYPE_DIRS.has(entry.name) &&
          entry.name !== 'docs',
      )
      .sort((a, b) => a.name.localeCompare(b.name))) {
      const category = categoryEntry.name;
      const members = await readdir(join(root, category), { withFileTypes: true }).catch(() => []);
      for (const member of members
        .filter((entry) => entry.isDirectory() && !entry.name.startsWith('.'))
        .sort((a, b) => a.name.localeCompare(b.name))) {
        const dir = join(root, category, member.name);
        const hasPackage = await access(join(dir, 'package.json'))
          .then(() => true)
          .catch(() => false);
        if (!hasPackage) continue;
        const component = await loadComponent(
          dir,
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
  const { t, imports } = context;
  const info = localized(component.meta, locale, component.translations);
  const galleryFile = component.gallery?.[locale] ?? '';
  const hasGallery = galleryFile !== '';
  const fallback = examplesFor(component, locale)[0];
  const exampleFile = hasGallery ? galleryFile : (fallback?.file ?? '');
  const previewAlias = `Gallery${pascalName(component.dirName)}`;
  if (exampleFile) {
    const overviewDir = join(localeRoot(locale), overviewRoute());
    imports.push(`import ${previewAlias} from '${relativeImport(overviewDir, exampleFile)}'`);
  }
  const indexFile =
    component.entryPath ?? component.sourceFiles?.find((file) => /\/index\.[^/]+$/.test(file));
  const indexSource = indexFile ? await read(indexFile).catch(() => '') : '';
  const callable = /export\s+(?:const|function)\s+(?:show|open)[A-Z]/.test(indexSource);
  const tag = callable ? `<span class="component-card__tag">${t('functionApi')}</span>` : '';
  const preview = exampleFile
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
    <div class="component-card__title">${escapeHtml(configText(extra.title, locale) || extra.name)} <code title="${escapeHtml(extra.name)}">${escapeHtml(extra.name)}</code></div>
    <p class="component-card__desc">${escapeHtml((extra.description?.[locale] ?? '').replace(/`/g, ''))}</p>
  </div>
  <a class="component-card__link" href="./${extra.slug}" aria-label="${escapeHtml(configText(extra.title, locale) || extra.name)}"></a>
</div>`;

const overviewRoute = () => siteConfig?.overview?.path ?? 'components';

const entryIsCli = (entry) =>
  entry.kind !== 'component' && (entry.kind === 'cli' || Boolean(entry.hasBin));

const entryTitle = (entry, locale) => {
  if (entry.kind === 'component') {
    return localized(entry.meta ?? {}, locale, entry.translations ?? {}).title || entry.meta?.name;
  }
  return configText(entry.title, locale) || entry.name || entry.slug;
};

const entryDescription = (entry, locale) => {
  if (entry.kind === 'component') {
    return localized(entry.meta ?? {}, locale, entry.translations ?? {}).description || '';
  }
  return configText(entry.description, locale) || '';
};

const siteTemplateData = ({ components, extras, locale, scope, content }, extra = {}) => ({
  locale,
  route: scope.path ?? overviewRoute(),
  style: siteConfig?.overview?.style === 'gallery' ? 'gallery' : 'list',
  scope,
  title:
    configText(scope.title, locale) ||
    configText(siteConfig?.overview?.title, locale) ||
    siteConfig?.siteId ||
    packageConfig?.siteId ||
    'package',
  intro: configText(scope.intro, locale) || configText(siteConfig?.overview?.intro, locale) || '',
  components,
  extras,
  entries: [...components, ...extras],
  content,
  text: TEXT[locale],
  ...extra,
});

const applySiteTemplate = async (name, content, data) => {
  const template = siteConfig?.templates?.[name];
  if (!template) return content;
  return renderTemplateFile(resolveTemplateFile(root, template), data);
};

const renderOverview = async (components, extras, locale, scope = {}) => {
  const t = (key) => text(locale, key);
  const gallery = siteConfig?.overview?.style === 'gallery';
  if (!gallery) {
    const siteId = siteConfig?.siteId ?? packageConfig?.siteId ?? 'package';
    const entries = [...components, ...extras];
    const prefix = locale === DEFAULT_LOCALE ? '' : `/${locale}`;
    const title =
      configText(scope.title, locale) || configText(siteConfig?.overview?.title, locale) || siteId;
    const intro =
      configText(scope.intro, locale) || configText(siteConfig?.overview?.intro, locale);
    const lines = [`# ${title}`, ''];
    if (intro) lines.push(intro, '');
    const groups = new Map();
    for (const entry of entries) {
      const label = entryGroupLabel(entry, locale, scope);
      const items = groups.get(label) ?? [];
      items.push(entry);
      groups.set(label, items);
    }
    const sorted = [...groups.entries()].sort(
      ([a], [b]) => categoryOrder(a, locale) - categoryOrder(b, locale),
    );
    for (const [label, items] of sorted) {
      lines.push(`## ${label}`, '');
      for (const entry of items) {
        const entryLabel = entryTitle(entry, locale) || entry.slug;
        const summary = entryDescription(entry, locale);
        const whenToUse = configText(entry.whenToUse, locale);
        lines.push(
          `### [${entryLabel}](${prefix}/${scope.path ?? routeOf(entry)}/${entry.slug})${entryIsCli(entry) ? ' `CLI`' : ''}`,
          '',
        );
        if (summary) lines.push(summary, '');
        if (whenToUse) lines.push(`**${t('whenToUse')}${labelSuffix(locale)}${whenToUse}`, '');
      }
    }
    const overview = `${lines.join('\n').trimEnd()}\n`;
    return {
      overview: await applySiteTemplate(
        'overview',
        overview,
        siteTemplateData({ components, extras, locale, scope, content: overview }),
      ),
      themePage: '',
    };
  }
  const intro = configText(siteConfig?.overview?.intro, locale) || t('overviewIntro');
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
    const { group, card } = await renderComponentCard(component, locale, { t, imports });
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

${components.length} ${intro}

<p class="component-overview__hint">${t('overviewHint')}</p>

${sections}

<script setup>
${imports.join('\n')}
</script>
`;

  const overviewContent = await applySiteTemplate(
    'overview',
    overview,
    siteTemplateData({ components, extras, locale, scope, content: overview }),
  );

  const theme = siteConfig?.themePage?.[locale] ?? siteConfig?.themePage?.[DEFAULT_LOCALE];
  if (!theme) return { overview: overviewContent, themePage: '' };
  const themeSections = sections.replace(/^## /gm, '### ');
  const themeImports = [
    ...imports,
    `import ThemeCustomizerPage from '${vpDepth}/components/ThemeCustomizerPage.vue'`,
  ];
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

  const renderedTheme = await applySiteTemplate(
    'theme',
    themePage,
    siteTemplateData(
      { components, extras, locale, scope, content: themePage },
      {
        title: theme.title,
        lead: theme.lead,
        overview: theme.overview,
        sections: theme.sections,
        theme,
      },
    ),
  );

  return { overview: overviewContent, themePage: renderedTheme };
};

const localeRoot = (locale) => join(outputPaths.pages, locale === DEFAULT_LOCALE ? '' : locale);

const pageDirFor = (locale, entry) => join(localeRoot(locale), routeOf(entry));

const pageFileFor = (locale, entry) => join(pageDirFor(locale, entry), `${entry.slug}.md`);

const entryKey = (entry) =>
  entry.kind === 'component'
    ? `${entry.category}/${entry.dirName}`
    : `${entry.group}/${entry.member}`;

const areaEntriesFor = (entries, area) =>
  entries.filter((entry) => area.kinds?.includes(entry.kind) || area.slugs?.includes(entry.slug));

const cleanupPreviousManifestPages = async () => {
  let manifest;
  try {
    manifest = JSON.parse(await readFile(outputPaths.manifest, 'utf8'));
  } catch {
    return;
  }
  const pagesRoot = resolve(outputPaths.pages);
  const prefix = `${pagesRoot}${sep}`;
  for (const page of manifest?.pages ?? []) {
    if (typeof page?.file !== 'string' || !page.file.endsWith('.md')) continue;
    const target = resolve(pagesRoot, page.file);
    if (!target.startsWith(prefix)) continue;
    await rm(target, { force: true });
  }
};

const writeLocale = async (components, locale, extras = []) => {
  const entries = [...components, ...extras];
  const routes = new Set(entries.map(routeOf));
  const route = overviewRoute();
  routes.add(route);
  const areas = siteConfig?.areas ?? [];
  for (const area of areas) routes.add(area.path);
  for (const route of routes) {
    await mkdir(join(localeRoot(locale), route), { recursive: true });
  }

  for (const component of components) {
    if (onlySet && !onlySet.has(entryKey(component))) continue;
    const content = renderPage(component, locale);
    await writeFile(pageFileFor(locale, component), content);
    for (const area of areas) {
      if (!areaEntriesFor([component], area).length || routeOf(component) === area.path) continue;
      const dir = join(localeRoot(locale), area.path);
      await mkdir(dir, { recursive: true });
      await writeFile(join(dir, `${component.slug}.md`), renderPage(component, locale, dir));
    }
  }

  for (const area of areas) {
    const areaEntries = areaEntriesFor(entries, area);
    const rendered = await renderOverview(
      areaEntries.filter((entry) => entry.kind === 'component'),
      areaEntries.filter((entry) => entry.kind !== 'component'),
      locale,
      { title: area.title, intro: area.intro, groupOverrides: area.groupOverrides },
    );
    const areaDir = join(localeRoot(locale), area.path);
    await mkdir(areaDir, { recursive: true });
    await writeFile(join(areaDir, 'index.md'), rendered.overview);
  }
  const { overview, themePage } = await renderOverview(components, extras, locale);
  const overviewDir = join(localeRoot(locale), route);
  await mkdir(overviewDir, { recursive: true });
  await writeFile(join(overviewDir, 'index.md'), overview);
  const themeFile = join(overviewDir, 'theme-customize.md');
  if (themePage) await writeFile(themeFile, themePage);
  else await rm(themeFile, { force: true });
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
        dir: relative(root, extra.dir).split(sep).join('/') || '.',
        packageName: extra.name,
        entries: entries.map(([key, source]) => ({ key, source })),
      }
    : undefined;
};

const collectMissing = (components, extras = []) => {
  const missing = [];
  for (const component of components) {
    const translations = component.translations;
    const info = sourceMeta(component.meta, component.translations);
    const builtin = component.meta.i18n?.[DEFAULT_LOCALE];
    const pending = [];
    const addPending = (key, source, translated = false) => {
      if (source && !translated && !translations[key]) pending.push({ key, source });
    };
    addPending('meta.title', info.title, Boolean(builtin?.title));
    addPending('meta.description', info.description, Boolean(builtin?.description));
    for (const item of component.props) {
      addPending(`props.${item.name}`, item.description, Boolean(item.descriptionEn));
    }
    for (const item of component.events) {
      addPending(`events.${item.name}`, item.description, Boolean(item.descriptionEn));
    }
    for (const item of component.slots) {
      addPending(`slots.${item.name}`, item.description, Boolean(item.descriptionEn));
    }
    for (const example of component.examples) {
      if (!translations[`examples.${example.key}`]) {
        pending.push({
          key: `examples.${example.key}`,
          source: translations[`zh-CN.examples.${example.key}`] ?? example.key,
        });
      }
    }
    if (pending.length > 0) {
      missing.push({
        component: component.dirName,
        category: component.category,
        dir: relative(root, component.dir).split(sep).join('/') || '.',
        packageName: component.packageName,
        entries: pending,
      });
    }
  }
  for (const extra of extras) {
    const item = extraMissing(extra);
    if (item) missing.push(item);
  }
  return missing;
};

const writeMissing = async (components, extras = []) => {
  const missing = collectMissing(components, extras);
  const missingPath = outputPaths.missing;
  if (missing.length === 0) {
    await rm(missingPath, { force: true });
    return;
  }
  await mkdir(dirname(missingPath), { recursive: true });
  await writeFile(
    missingPath,
    `${JSON.stringify({ locale: 'en-US', components: missing }, null, 2)}\n`,
  );
};

const loadExtraEntry = async (dir, { group, member, kind = 'library', config } = {}) => {
  const paths = await loadPackagePathModel(dir, config ?? packageConfig);
  const pkgText = paths.packageJson ? await read(paths.packageJson).catch(() => null) : null;
  const pkg = pkgText ? JSON.parse(pkgText) : {};
  const packageName = pkg.name ?? config?.name ?? basename(dir);
  const examplesOrder = config?.examplesOrder ?? pkg.uilo?.examplesOrder ?? [];
  const { examples, exampleSources } = await loadExamples(
    paths.examples,
    examplesOrder,
    basename(dir),
  );
  const translations = await loadTranslations(paths.i18n);
  const name = config?.name ?? packageName;
  const slug = config?.slug ?? String(packageName).replace('@uilo/', '');

  const normalizeLocalized = (value) => {
    if (value === undefined || value === null) return undefined;
    if (typeof value === 'string') return { [SOURCE_LOCALE]: value };
    return value;
  };
  return {
    kind,
    group,
    packageName: pkg.name,
    ...repositoryFields(resolveRepository(paths.inputRoot, pkg, config)),
    hasBin: Boolean(pkg.bin),
    groupLabel: config?.category,
    member: member ?? basename(dir),
    name,
    title: normalizeLocalized(config?.title) ?? extraTitles(translations, pkg.uilo?.titles),
    summary: normalizeLocalized(config?.summary),
    whenToUse: normalizeLocalized(config?.whenToUse),
    slug,
    dir,
    inputDir: paths.inputRoot,
    outputRoot: paths.outputRoot,
    contentPaths: paths.content,
    i18nPaths: paths.i18n,
    readmePaths: paths.readmePaths,
    templateReadmePath: paths.templates.readme,
    templatePagePath: paths.templates.page,
    version: pkg.version,
    description:
      normalizeLocalized(config?.summary) ?? extraDescriptions(translations, pkg.description ?? ''),
    sitePath: config?.sitePath ?? defaultSitePath(kind, slug),
    siteId: config?.siteId ?? packageConfig?.siteId,
    examples,
    exampleSources,
    translations,
    api: await loadExtraApi(paths, config, pkg),
    commands: await parseCliCommandsForPackage(paths.inputRoot, {
      pkg,
      config,
      i18n: loadUiloConfig(dir).config?.cli?.i18n ?? {},
      entryPath: paths.entryPath,
      entryPaths: paths.entryPaths,
      cliFiles: paths.cliFiles,
      localePaths: paths.cliLocales,
    }),
    readmeBanner: config?.readmeBanner ?? pkg.uilo?.readmeBanner,
    readmeApi: config?.readmeApi ?? pkg.uilo?.readmeApi,
  };
};

const loadExtras = async () => {
  const extras = [];
  const groups = await readdir(root, { withFileTypes: true }).catch(() => []);
  for (const groupEntry of groups
    .filter((entry) => entry.isDirectory() && !entry.name.startsWith('.') && entry.name !== 'docs')
    .sort((a, b) => a.name.localeCompare(b.name))) {
    const members = await readdir(join(root, groupEntry.name), { withFileTypes: true }).catch(
      () => [],
    );
    for (const member of members
      .filter((entry) => entry.isDirectory() && !entry.name.startsWith('.'))
      .sort((a, b) => a.name.localeCompare(b.name))) {
      const dir = join(root, groupEntry.name, member.name);
      const hasPackage = await access(join(dir, 'package.json'))
        .then(() => true)
        .catch(() => false);
      if (!hasPackage) continue;
      const config = loadUiloConfig(dir).config.docs?.package;
      if (!config || config.kind === 'component') continue;
      extras.push(
        await loadExtraEntry(dir, {
          group: groupEntry.name,
          member: member.name,
          kind: config.kind,
          config,
        }),
      );
    }
  }
  attachExtraTypeLinks(extras);
  return extras;
};

const loadSiteEntries = async () => {
  ensureConfig();
  if (!siteConfig) throw new Error(`[docs] ${t('cli.docs.error.missingSite')}`);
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
      issues.push(t('cli.docs.error.missingPackageFor', { name: member }));
      return;
    }
    try {
      if (childConfig.kind === 'component') {
        const component = await loadComponent(dir, group, childConfig);
        if (component) entries.push(component);
        else issues.push(t('cli.docs.error.componentMetadata', { name: member }));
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

  if (!siteConfig.input) throw new Error('[docs] 缺少 docs.site.input 配置');
  const resolvedEntries = await resolveSiteEntries({ root, siteConfig });
  for (const item of resolvedEntries) {
    await addEntry(item.dir, item.label, item.group);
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

const defaultEntryFiles = async (paths, pkg) => {
  const files = [];
  const add = (file) => {
    if (!files.includes(file)) files.push(file);
  };
  const exportsField = pkg.exports && typeof pkg.exports === 'object' ? pkg.exports : {};
  const targets = [];
  for (const [key, value] of Object.entries(exportsField)) {
    if (key.endsWith('.css')) continue;
    collectExportsTargets(value, targets);
  }
  for (const target of targets) {
    for (const file of await resolvePackageTarget(paths.inputRoot, target)) add(file);
  }
  if (!files.length) {
    for (const candidate of [
      'src/index.ts',
      'src/index.mts',
      'src/index.mjs',
      'src/index.js',
      'src/index.d.mts',
      'src/index.d.ts',
    ]) {
      const file = resolve(paths.inputRoot, candidate);
      if (await fileExists(file)) add(file);
    }
  }
  return files;
};

const loadEntryExports = async (paths, config, pkg) => {
  const files = new Set(paths.sourceFiles);
  const configuredEntries = [...new Set([...paths.entryPaths, ...(paths.typePaths ?? [])])];
  const entries = configuredEntries.length
    ? configuredEntries
    : await defaultEntryFiles(paths, pkg);
  if (!entries.length) return new Set();

  const names = new Set();
  const visited = new Set();
  const visit = async (file) => {
    if (visited.has(file)) return;
    visited.add(file);
    const text = await read(file).catch(() => '');
    if (!text.trim()) return;
    const source = parseSource(file, text);
    for (const statement of source.statements) {
      if (ts.isExportDeclaration(statement) && statement.moduleSpecifier) {
        if (!ts.isStringLiteral(statement.moduleSpecifier)) continue;
        const spec = statement.moduleSpecifier.text;
        if (!spec.startsWith('.')) continue;
        const base = resolve(dirname(file), spec);
        const target = [
          base,
          `${base}.ts`,
          `${base}.mjs`,
          `${base}.js`,
          `${base}.d.mts`,
          `${base}.d.ts`,
          join(base, 'index.ts'),
          join(base, 'index.mjs'),
        ].find((candidate) => files.has(candidate) || candidate === base);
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

const loadExtraApi = async (paths, config, packageJson) => {
  const api = { functions: new Map(), types: new Map(), variables: new Map(), classes: new Map() };
  const translations = await loadTranslations(paths.i18n);
  const pkg = packageJson ?? {};
  const entryExports = await loadEntryExports(paths, config, pkg);
  const keep = (name) => entryExports.size === 0 || entryExports.has(name);
  for (const file of paths.sourceFiles) {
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

const normalizeRepository = (value) => {
  const raw = typeof value === 'string' ? value : value?.url;
  const directory =
    typeof value === 'object' && value?.directory
      ? String(value.directory).replace(/^\/+|\/+$/g, '')
      : '';
  if (typeof raw !== 'string' || !raw.trim()) return null;
  let url = raw.trim();
  if (url.startsWith('git+')) url = url.slice(4);
  if (url.startsWith('git@github.com:')) {
    url = `https://github.com/${url.slice('git@github.com:'.length)}`;
  } else if (url.startsWith('ssh://git@github.com/')) {
    url = `https://github.com/${url.slice('ssh://git@github.com/'.length)}`;
  } else if (url.startsWith('github:')) {
    url = `https://github.com/${url.slice('github:'.length)}`;
  }
  url = url.replace(/\.git$/, '').replace(/\/+$/, '');
  if (!/^https?:\/\//.test(url)) return null;
  return { url, directory };
};

const gitRepository = (dir) => {
  try {
    const raw = execFileSync('git', ['-C', dir, 'remote', 'get-url', 'origin'], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();
    const parsed = normalizeRepository(raw);
    if (!parsed) return null;
    if (parsed.directory) return parsed;
    try {
      const top = execFileSync('git', ['-C', dir, 'rev-parse', '--show-toplevel'], {
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'ignore'],
      }).trim();
      const rel = relative(top, dir).split(sep).join('/');
      if (rel && !rel.startsWith('..')) return { ...parsed, directory: rel };
    } catch {
      // ignore git top-level failures
    }
    return parsed;
  } catch {
    return null;
  }
};

const resolveRepository = (dir, pkg, config) => {
  if (config?.repository !== undefined) {
    const parsed = normalizeRepository(config.repository);
    if (!parsed) throw new Error(`[docs] docs.package.repository 无效：${config.repository}`);
    return parsed;
  }
  const fromPackage = normalizeRepository(pkg?.repository);
  if (fromPackage) return fromPackage;
  const fromGit = gitRepository(dir);
  if (fromGit) return fromGit;
  throw new Error(
    `[docs] 无法确定真实仓库链接（请提供 package.json repository 或 docs.package.repository）：${dir}`,
  );
};

const repositoryFields = (repo) => ({
  repo: repo.directory ? `${repo.url}/tree/main/${repo.directory}` : repo.url,
  repoLabel:
    repo.url.replace('https://github.com/', '') + (repo.directory ? `/${repo.directory}` : ''),
  repoBlobBase: `${repo.url}/blob/main${repo.directory ? `/${repo.directory}` : ''}`,
});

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
  const source = (await readLocalizedFiles(extra.contentPaths?.[locale], { trim: true })).trim();
  if (!source) {
    if (extra.kind === 'cli') {
      return { description: configText(extra.description, locale), body: '' };
    }
    throw new Error(`[docs] ${t('cli.docs.error.missingSource', { name: extra.name, locale })}`);
  }
  return splitContent(source);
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

const displayType = (value, locale) =>
  locale === 'en-US'
    ? String(value).replace(/\/\*\*[\s\S]*?\*\//g, (comment) => {
        const en = comment.match(/@en\s+([\s\S]*?)\*\//);
        return en ? `/** ${en[1].trim()} */` : '';
      })
    : value;

/** 英文缺翻译时留空而不是回退中文，避免英文文档混入中文。 */
const localizedTypes = (types, locale) =>
  locale === 'en-US'
    ? types.map((type) => ({
        ...type,
        description: '',
        descriptionEn: type.descriptionEn || '',
        members: (type.members ?? []).map((member) => ({
          ...member,
          type: displayType(member.type, locale),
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
  const suffix = labelSuffix(locale);
  const blocks = [];
  if (meta.deprecated) blocks.push(`**${t('deprecated')}${suffix}${meta.deprecated}`);
  if (meta.example) blocks.push(`**${t('example')}${suffix}\n\n${meta.example}`);
  if (meta.see) blocks.push(`**${t('see')}${suffix}${meta.see}`);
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
      `**${t('returns')}${labelSuffix(locale)}\`${fn.returns || 'void'}\`${returnsDescription ? ` — ${returnsDescription}` : ''}`,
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
  const typeLinksConst = `const typeLinks = ${JSON.stringify(extra.typeLinks ?? {})}`;
  if (!views.length) return { blocks: [], imports: [], consts: [typeLinksConst] };
  return {
    blocks: [`## ${text(locale, 'api')}`, ...views.flatMap((view) => view.blocks)],
    imports: [...new Set(views.flatMap((view) => view.imports))],
    consts: [...views.flatMap((view) => view.consts), typeLinksConst],
  };
};

const renderExtraExamples = (extra, locale, outputDir) => {
  const examples = examplesFor(extra, locale);
  if (!examples.length) return { markdown: '', imports: [] };
  const pageDir = outputDir ?? join(localeRoot(locale), routeOf(extra));
  const imports = [];
  const blocks = examples
    .map(({ key, file }, index) => {
      const id = index + 1;
      const source = relativeImport(pageDir, file);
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

const commandText = (locale, key) => COMMAND_TEXT[locale]?.[key] ?? key;

const labelSuffix = (locale) => (locale === 'en-US' ? '**: ' : '**：');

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
    blocks.push(`**${commandText(locale, 'usage')}${labelSuffix(locale)}\`${usage}\``);
    if (command.aliases?.length) {
      blocks.push(
        `**${commandText(locale, 'aliases')}${labelSuffix(locale)}${command.aliases.map((alias) => `\`${alias}\``).join(', ')}`,
      );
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
            commandText(locale, 'type'),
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

const renderExtraPage = async (extra, locale, outputDir) => {
  const t = (key) => text(locale, key);
  const pageDir = outputDir ?? join(localeRoot(locale), routeOf(extra));
  const vp = relativeDirImport(pageDir, join(outputPaths.root, '.vitepress'));
  const title = configText(extra.title, locale) || extra.name;
  const heading = title === extra.name ? title : `${title} ${extra.name}`;
  const { description: contentDescription, body } = await readExtraContent(extra, locale);
  const description = configText(extra.summary, locale) || contentDescription;
  const whenToUse = configText(extra.whenToUse, locale);
  const view = extraApiView(extra, locale);
  const blocks = view.blocks;
  const exampleView = renderExtraExamples(extra, locale, outputDir);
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

  const pageTemplate = pageTemplateOption || extra.templatePagePath;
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
      metaLine: `<p class="component-meta">${extraGroupLabel(extra, locale)} · <DocLink href="${extra.repo}">${t('source')}</DocLink></p>`,
      script,
      repo: extra.repo,
      text: TEXT[locale],
    });
  }

  const cli = entryIsCli(extra);
  const pageContent = cli
    ? `${body}${exampleView.markdown ? `\n\n${exampleView.markdown}` : ''}${commandsMarkdown ? `\n\n${commandsMarkdown}` : ''}`
    : `${commandsMarkdown ? `${commandsMarkdown}\n\n` : ''}${exampleView.markdown ? `${exampleView.markdown}\n\n` : ''}${body}`;
  return `---
title: ${JSON.stringify(heading)}
---

# ${heading}

${description}${whenToUse ? `\n\n**${t('whenToUse')}${labelSuffix(locale)}${whenToUse}` : ''}

<p class="component-meta">${extraGroupLabel(extra, locale)} · <DocLink href="${extra.repo}">${t('source')}</DocLink></p>

${install}

${pageContent}${blocks.length ? `\n\n${blocks.join('\n\n')}` : ''}${script}
`;
};

const renderExtraReadme = async (extra, locale) => {
  const t = (key) => text(locale, key);
  const title = configText(extra.title, locale) || extra.name;
  const heading = title === extra.name ? title : `${title} ${extra.name}`;
  const repo = extra.repo;
  const repoLabel = extra.repoLabel ?? repo.replace('https://github.com/', '');
  const docsUrl = readmeDocsUrl(locale, extra.slug, extra);
  const { description: contentDescription, body } = await readExtraContent(extra, locale);
  const description = configText(extra.summary, locale) || contentDescription;
  const whenToUse = configText(extra.whenToUse, locale);
  const examples = renderExtraReadmeExamples(extra, locale);
  const commandsMarkdown = commandMarkdown(extra, locale);
  const install = extra.kind === 'guide' ? '' : installBlock(locale, extra.name);
  const banner = readmeBanner(extra.readmeBanner, extra.name, extra.siteId);
  const languageSwitch = readmeLanguageSwitch(
    locale,
    extra.repoBlobBase ?? repo,
    extra.readmePaths,
    extra.dir,
  );
  const template = templateOption || extra.templateReadmePath;
  const readmeContent = entryIsCli(extra)
    ? `${body}${examples ? `\n\n${examples}` : ''}${commandsMarkdown ? `\n\n${commandsMarkdown}` : ''}`
    : `${commandsMarkdown ? `${commandsMarkdown}\n\n` : ''}${examples ? `${examples}\n\n` : ''}${body}`;
  const output = template
    ? await renderTemplateFile(resolveTemplateFile(extra.dir, template), {
        entry: extra,
        locale,
        title: heading,
        description,
        content: body,
        examples,
        api: extraApiMarkdown(extra, locale),
        commands: commandsMarkdown,
        install,
        languageSwitch,
        banner,
        docsUrl,
        repo,
        text: TEXT[locale],
      })
    : `${banner}# ${heading}

${languageSwitch}

${description}${whenToUse ? `\n\n**${t('whenToUse')}${labelSuffix(locale)}${whenToUse}` : ''}

${fieldLine(locale, t('category'), extraGroupLabel(extra, locale))}
${fieldLine(locale, t('repo'), `[${repoLabel}](${repo})`)}
${fieldLine(locale, t('docs'), `[${docsUrl.replace(/^https?:\/\//, '')}](${docsUrl})`)}

${install}

${readmeContent}

${foldReadmeApi(extraApiMarkdown(extra, locale), extra.readmeApi, locale)}
`;
  return rewriteReadmeLinks(output, extra, locale);
};

const writeExtras = async (extras) => {
  for (const locale of LOCALES) {
    for (const extra of extras) {
      if (onlySet && !onlySet.has(entryKey(extra))) continue;
      const content = await renderExtraPage(extra, locale);
      await mkdir(pageDirFor(locale, extra), { recursive: true });
      await writeFile(pageFileFor(locale, extra), content);
      for (const area of siteConfig?.areas ?? []) {
        if (!areaEntriesFor([extra], area).length || routeOf(extra) === area.path) continue;
        const dir = join(localeRoot(locale), area.path);
        await mkdir(dir, { recursive: true });
        await writeFile(join(dir, `${extra.slug}.md`), await renderExtraPage(extra, locale, dir));
      }
    }
  }
};

const loadStandaloneExtra = async () => {
  ensureConfig();
  const group = basename(dirname(root));
  const member = basename(root);
  const kind = packageConfig?.kind;
  if (!kind || kind === 'component') return undefined;
  return loadExtraEntry(root, { group, member, kind, config: packageConfig });
};

const mergeSiteSidebar = (base, extra) => {
  if (extra === undefined) return base;
  if (Array.isArray(base) && Array.isArray(extra)) return [...base, ...extra];
  if (
    base &&
    extra &&
    typeof base === 'object' &&
    typeof extra === 'object' &&
    !Array.isArray(base) &&
    !Array.isArray(extra)
  ) {
    const merged = { ...base };
    for (const [key, value] of Object.entries(extra)) {
      merged[key] = mergeSiteSidebar(base[key], value);
    }
    return merged;
  }
  return extra;
};

const writeSidebar = async (components, extras, pluginSidebar = {}) => {
  await mkdir(dirname(outputPaths.sidebar), { recursive: true });
  const areas = siteConfig?.areas ?? [];
  const buildSidebar = (scopeComponents, scopeExtras, locale, scope = {}) => [
    ...sidebarFor(scopeComponents, locale, scopeExtras, scope),
    ...(pluginSidebar[locale] ?? []),
  ];
  let sidebar;
  if (areas.length) {
    const entries = [...components, ...extras];
    const forLocale = (locale) => {
      const prefix = locale === DEFAULT_LOCALE ? '' : `/${locale}`;
      const map = {};
      for (const area of areas) {
        const scopeEntries = areaEntriesFor(entries, area);
        map[`${prefix}/${area.path}/`] = buildSidebar(
          scopeEntries.filter((entry) => entry.kind === 'component'),
          scopeEntries.filter((entry) => entry.kind !== 'component'),
          locale,
          {
            path: area.path,
            title: area.title,
            label: area.label,
            groupOverrides: area.groupOverrides,
          },
        );
      }
      map[`${prefix}/${overviewRoute()}/`] = buildSidebar(components, extras, locale, {});
      return map;
    };
    sidebar = { 'zh-CN': forLocale('zh-CN'), 'en-US': forLocale('en-US') };
  } else {
    sidebar = {
      'zh-CN': buildSidebar(components, extras, 'zh-CN'),
      'en-US': buildSidebar(components, extras, 'en-US'),
    };
  }
  if (siteConfig?.sidebar) sidebar = mergeSiteSidebar(sidebar, siteConfig.sidebar);
  await mkdir(dirname(outputPaths.sidebar), { recursive: true });
  await writeFile(outputPaths.sidebar, `${JSON.stringify(sidebar, null, 2)}\n`);
};

const writeNav = async (pluginNav = {}) => {
  const nav = Object.fromEntries(
    LOCALES.map((locale) => {
      const configured = siteConfig?.nav?.[locale];
      const generated = pluginNav?.[locale];
      return [
        locale,
        [
          ...(Array.isArray(configured) ? configured : []),
          ...(Array.isArray(generated) ? generated : []),
        ],
      ];
    }),
  );
  if (!LOCALES.some((locale) => nav[locale].length > 0)) return;
  await mkdir(dirname(outputPaths.nav), { recursive: true });
  await writeFile(outputPaths.nav, `${JSON.stringify(nav, null, 2)}\n`);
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
    generator: '@uilo/cli-press',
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
    missing: relative(outputPaths.root, outputPaths.missing).split(sep).join('/'),
  };
  await mkdir(dirname(outputPaths.manifest), { recursive: true });
  await writeFile(outputPaths.manifest, `${JSON.stringify(manifest, null, 2)}\n`);
};

const llmsSiteTitle = (locale) => {
  const title = siteConfig?.title;
  if (typeof title === 'string') return title;
  const configured = title?.[locale] ?? title?.['zh-CN'] ?? title?.['en-US'];
  if (configured) return configured;
  const siteId = siteConfig?.siteId;
  return docsSites[siteId]?.label?.[locale] ?? siteId ?? 'Docs';
};

const llmsEntryTitle = (entry, locale) => {
  if (entry.kind === 'component') {
    const info = localized(entry.meta, locale, entry.translations);
    return `${entry.meta.name} ${info.title}`;
  }
  return `${configText(entry.title, locale) || entry.name}${entry.kind === 'cli' ? ' · CLI' : ''}`;
};

const llmsEntryDescription = (entry, locale) => {
  if (entry.kind === 'component') {
    const info = localized(entry.meta, locale, entry.translations);
    return info.description ?? '';
  }
  return configText(entry.summary, locale) || configText(entry.description, locale) || '';
};

const llmsPageBody = (markdown) => {
  const withoutFrontmatter = markdown.replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n?/, '');
  return withoutFrontmatter.replace(/\n?<script\b[^>]*>[\s\S]*?<\/script>\s*$/gm, '').trim();
};

const llmsText = (value, locale) => {
  if (typeof value === 'string') return value;
  if (!value || typeof value !== 'object') return '';
  return (
    value[locale] ??
    value[SOURCE_LOCALE] ??
    Object.values(value).find((item) => typeof item === 'string') ??
    ''
  );
};

const llmsLinkUrl = (url, locale) => {
  if (/^[a-z][a-z0-9+.-]*:/i.test(url) || url.startsWith('//')) return url;
  return buildSiteUrl(siteConfig?.siteId, url, locale);
};

const llmsSections = (locale) =>
  (siteConfig?.llms?.sections ?? []).map((section) => ({
    title: llmsText(section.title, locale),
    links: (section.links ?? []).map((link) => {
      const title = llmsText(link.title, locale);
      const description = llmsText(link.description, locale);
      const url = llmsLinkUrl(link.url, locale);
      return `- [${title || url}](${url})${description ? `: ${description}` : ''}`;
    }),
  }));

const appendLlmsSections = (lines, locale, heading) => {
  for (const section of llmsSections(locale)) {
    if (section.title) lines.push(`${heading} ${section.title}`, '');
    lines.push(...section.links, '');
  }
};

const writeLlms = async (entries) => {
  const sortedEntries = [...entries].sort(
    (a, b) =>
      String(a.sitePath ?? a.slug).localeCompare(String(b.sitePath ?? b.slug)) ||
      String(a.slug).localeCompare(String(b.slug)),
  );
  const lines = [];
  const siteTitle = llmsSiteTitle(DEFAULT_LOCALE);
  const siteDescription =
    typeof siteConfig?.description === 'string'
      ? siteConfig.description
      : configText(siteConfig?.description, DEFAULT_LOCALE) ||
        configText(siteConfig?.description, SOURCE_LOCALE) ||
        '';
  lines.push(`# ${siteTitle}`, '');
  if (siteDescription) lines.push(`> ${siteDescription}`, '');
  for (const locale of LOCALES) {
    lines.push(`## ${locale}`, '');
    appendLlmsSections(lines, locale, '###');
    for (const entry of sortedEntries) {
      const title = llmsEntryTitle(entry, locale);
      const description = llmsEntryDescription(entry, locale);
      const url = buildSiteUrl(siteConfig?.siteId, entry.sitePath ?? entry.slug, locale);
      lines.push(`- [${title}](${url})${description ? `: ${description}` : ''}`);
    }
    lines.push('');
  }
  const full = [`# ${siteTitle} — Full documentation`, ''];
  for (const locale of LOCALES) {
    for (const section of llmsSections(locale)) {
      full.push(`## ${section.title} (${locale})`, '', ...section.links, '');
    }
  }
  for (const locale of LOCALES) {
    for (const entry of sortedEntries) {
      const file = pageFileFor(locale, entry);
      const markdown = await read(file).catch(() => '');
      if (!markdown.trim()) continue;
      full.push(`## ${llmsEntryTitle(entry, locale)} (${locale})`, '', llmsPageBody(markdown), '');
    }
  }
  await mkdir(dirname(outputPaths.llms), { recursive: true });
  await writeFile(outputPaths.llms, `${lines.join('\n').trimEnd()}\n`);
  await mkdir(dirname(outputPaths.llmsFull), { recursive: true });
  await writeFile(outputPaths.llmsFull, `${full.join('\n').trimEnd()}\n`);
};

const checkSiteTemplates = async (errors) => {
  for (const name of ['overview', 'theme']) {
    const template = siteConfig?.templates?.[name];
    if (!template) continue;
    try {
      const file = resolveTemplateFile(root, template);
      const source = await readFile(file, 'utf8');
      ejs.compile(source, { async: true, filename: file });
    } catch (error) {
      errors.push(
        `docs.site.templates.${name} 无效：${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }
};

const checkTemplate = async (entry, file, errors) => {
  if (!file) return;
  try {
    const absolute = resolveTemplateFile(entry.dir, file);
    const source = await read(absolute);
    const sample = {
      entry,
      locale: SOURCE_LOCALE,
      title: '',
      description: '',
      content: '',
      examples: '',
      api: '',
      commands: '',
      install: '',
      languageSwitch: '',
      banner: '',
      docsUrl: '',
      repo: '',
      metaLine: '',
      script: '',
      text: TEXT[SOURCE_LOCALE],
    };
    ejs.render(source, sample, { filename: absolute });
  } catch (error) {
    errors.push(`${entry.slug} 模板 ${file}：${error.message}`);
  }
};

const matchesComponentOption = (entry, name) =>
  !name ||
  entry.dirName === name ||
  entry.packageName === name ||
  entry.name === name ||
  entry.meta?.name === name;

const checkContentConsistency = (entry, locale, content, errors) => {
  for (const line of content.split(/\r?\n/)) {
    const match = line.match(/^(#{1,6})\s+(.+?)(#{1,6})\s+(.+)$/);
    if (match && match[2].trim() === match[4].trim()) {
      errors.push(`${entry.slug}/${locale} 存在重复拼接标题：${line.trim()}`);
    }
  }
  if (content.includes('docs/agents/AGENTS.md')) {
    errors.push(`${entry.slug}/${locale} 引用了已废弃的 docs/agents/AGENTS.md`);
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

  for (const locale of LOCALES) {
    let source;
    if (entry.kind === 'component') {
      if (entry.content?.[locale]) {
        source = entry.content[locale];
        checkContentConsistency(entry, locale, source, errors);
      }
    } else {
      source = await readLocalizedFiles(entry.contentPaths?.[locale], { trim: true });
      if (entry.kind !== 'cli' && !source.trim()) {
        errors.push(`${entry.slug} 缺少 ${locale} 内容文件`);
      }
      checkContentConsistency(entry, locale, source, errors);
    }
    if (source && locale !== SOURCE_LOCALE) {
      const hits = findSourceLocaleResidue(source, { locale, sourceLocale: SOURCE_LOCALE });
      if (hits.length) {
        errors.push(`${entry.slug}/${locale} 残留源语言文案：${formatSourceLocaleResidue(hits)}`);
      }
    }
  }

  await checkTemplate(entry, templateOption || entry.templateReadmePath, errors);
  await checkTemplate(entry, pageTemplateOption || entry.templatePagePath, errors);
};

const checkReadme = async (entry, errors) => {
  for (const locale of LOCALES) {
    const file = entry.readmePaths?.[locale];
    if (!file) {
      errors.push(`${entry.slug} 缺少 ${locale} README 输出路径`);
      continue;
    }
    const label = relative(root, file).split(sep).join('/');
    const content = await read(file).catch(() => '');
    if (!content.trim()) {
      errors.push(`${entry.slug} 缺少 ${label}`);
      continue;
    }
    const alternateLocale = locale === SOURCE_LOCALE ? DEFAULT_LOCALE : SOURCE_LOCALE;
    const alternateFile = entry.readmePaths?.[alternateLocale];
    const alternateLabel = alternateFile
      ? relative(entry.dir, alternateFile).split(sep).join('/')
      : README_NAMES[alternateLocale];
    if (!content.includes(alternateLabel)) {
      errors.push(`${entry.slug}/${label} 缺少语言切换链接`);
    }
    if (entry.siteId && entry.sitePath) {
      const href = buildSiteUrl(entry.siteId, entry.sitePath, locale);
      if (!content.includes(href)) errors.push(`${entry.slug}/${label} 缺少文档站链接 ${href}`);
    }
    if (locale !== SOURCE_LOCALE) {
      const hits = findSourceLocaleResidue(content, {
        locale,
        sourceLocale: SOURCE_LOCALE,
        skipLanguageSwitch: true,
      });
      if (hits.length) {
        errors.push(`${entry.slug}/${label} 残留源语言文案：${formatSourceLocaleResidue(hits)}`);
      }
    }
  }
};

const assertReadmesValid = async (entries) => {
  const errors = [];
  for (const entry of entries) await checkReadme(entry, errors);
  if (errors.length) {
    throw new Error(`[docs] ${t('cli.docs.error.checkFailed', { errors: errors.join('\n- ') })}`);
  }
};

const loadCheckEntries = async ({ readmeMode = false } = {}) => {
  if (siteConfig) return loadSiteEntries();
  const previousStandalone = standalone;
  if (readmeMode) standalone = true;
  try {
    if (standalone) {
      const extra = await loadStandaloneExtra();
      if (extra) return [extra];
      return loadComponents();
    }
    if (packageConfig?.kind === 'component') {
      const component = await loadComponent(root, '', packageConfig, explicitMetaPath);
      return component ? [component] : [];
    }
    return [...(await loadComponents()), await loadStandaloneExtra()].filter(Boolean);
  } finally {
    standalone = previousStandalone;
  }
};

const runResult = ({
  command,
  entries,
  siteId = siteConfig?.siteId,
  outputDir = outputPaths.root,
  readmes = [],
}) => ({
  command,
  entries,
  outputDir,
  siteId,
  readmes,
});

const runCheck = async ({ readmeMode = false } = {}) => {
  ensureConfig();
  let entries = await loadCheckEntries({ readmeMode });
  if (onlySet) entries = entries.filter((entry) => onlySet.has(entryKey(entry)));
  if (componentOption)
    entries = entries.filter((entry) => matchesComponentOption(entry, componentOption));
  if (!entries.length) {
    throw new Error(`[docs] ${t('cli.docs.error.missingEntry')}`);
  }
  const errors = [];
  const seen = new Set();
  for (const entry of entries) {
    await checkEntry(entry, seen, errors);
    if (checkReadmes) await checkReadme(entry, errors);
  }
  const missing = collectMissing(
    entries.filter((entry) => entry.kind === 'component'),
    entries.filter((entry) => entry.kind !== 'component'),
  );
  for (const item of missing) {
    errors.push(
      t('cli.docs.error.missingTranslations', {
        name: item.component,
        keys: item.entries.map((entry) => entry.key).join(', '),
      }),
    );
  }
  if (siteConfig?.templates) await checkSiteTemplates(errors);
  if (siteConfig?.plugins?.length) {
    const pluginCtx = createPluginContext({
      root,
      docsDir: outputPaths.pages,
      siteId: siteConfig.siteId,
      locales: LOCALES,
      entries,
      only: onlySet,
      siteConfig,
      packageConfig,
      siteUrl: (pathName, locale) => buildSiteUrl(siteConfig.siteId, pathName, locale),
    });
    await runPlugins(siteConfig.plugins, 'validate', pluginCtx);
    errors.push(...pluginCtx.diagnostics);
  }
  if (errors.length) {
    throw new Error(`[docs] ${t('cli.docs.error.checkFailed', { errors: errors.join('\n- ') })}`);
  }
  report('info', 'cli.docs.checkPassed', { count: entries.length }, { count: entries.length });
  return runResult({ command: 'check', entries: entries.length });
};

const formatReadmes = (files) => {
  if (!files.length) return;
  try {
    execFileSync('pnpm', ['exec', 'prettier', '--write', ...files], {
      cwd: root,
      stdio: 'ignore',
      timeout: 60_000,
    });
  } catch {
    // 独立安装缺 prettier 时跳过；子仓 ci 的 format:check 会兜底。
  }
};

const writeLocaleReadmes = async (entry, render) => {
  const files = [];
  for (const locale of LOCALES) {
    const file = entry.readmePaths?.[locale];
    if (!file) throw new Error(`[docs] ${entry.slug ?? entry.name} 缺少 ${locale} README 输出路径`);
    const content = await render(locale);
    const hits = findSourceLocaleResidue(content, {
      locale,
      sourceLocale: SOURCE_LOCALE,
      skipLanguageSwitch: true,
    });
    if (hits.length) {
      throw new Error(
        `[docs] ${t('cli.docs.error.localeResidue', {
          locale,
          name: relative(root, file).split(sep).join('/'),
          lines: formatSourceLocaleResidue(hits),
        })}`,
      );
    }
    await mkdir(dirname(file), { recursive: true });
    await writeFile(file, content, 'utf8');
    files.push(file);
  }
  formatReadmes(files);
  return files;
};

const writeEntryReadmes = async (entries) => {
  const files = [];
  for (const entry of entries) {
    if (onlySet && !onlySet.has(entryKey(entry))) continue;
    files.push(
      ...(await writeLocaleReadmes(entry, (locale) =>
        entry.kind === 'component' ? renderReadme(entry, locale) : renderExtraReadme(entry, locale),
      )),
    );
  }
  return files;
};

const main = async () => {
  ensureConfig();
  for (const warning of configWarnings) {
    report('warn', 'cli.docs.warn', { message: warning }, { message: warning });
  }
  const readmeMode = standalone || docCommand === 'readme';
  if (docCommand === 'check') return runCheck({ readmeMode });
  if (dryRun) return runCheck({ readmeMode });

  if (readmeMode) standalone = true;
  const extra = readmeMode ? await loadStandaloneExtra() : undefined;
  const components = readmeMode && !extra ? await loadComponents() : [];
  const componentName = componentOption;
  if (readmeMode) {
    if (extra) {
      if (componentName && !matchesComponentOption(extra, componentName)) {
        throw new Error(`[docs] ${t('cli.docs.error.componentNotFound', { name: componentName })}`);
      }
      if (onlySet && !onlySet.has(entryKey(extra))) {
        throw new Error(`[docs] ${t('cli.docs.error.missingEntry')}`);
      }
      const readmes = await writeLocaleReadmes(extra, (locale) => renderExtraReadme(extra, locale));
      await assertReadmesValid([extra]);
      report('info', 'cli.docs.generatedReadme', { name: extra.name }, { name: extra.name });
      return runResult({
        command: 'readme',
        entries: 1,
        siteId: extra.siteId,
        outputDir: root,
        readmes,
      });
    }
    const candidates = onlySet
      ? components.filter((item) => onlySet.has(entryKey(item)))
      : components;
    const component = componentName
      ? candidates.find((item) => matchesComponentOption(item, componentName))
      : candidates[0];
    if (!component) {
      throw new Error(
        componentName
          ? `[docs] ${t('cli.docs.error.componentNotFound', { name: componentName })}`
          : `[docs] ${t('cli.docs.error.sourceNotFound')}`,
      );
    }
    const readmes = await writeLocaleReadmes(component, (locale) =>
      renderReadme(component, locale),
    );
    await assertReadmesValid([component]);
    report(
      'info',
      'cli.docs.generatedReadme',
      { name: component.packageName },
      { name: component.packageName },
    );
    return runResult({
      command: 'readme',
      entries: 1,
      siteId: component.siteId,
      outputDir: root,
      readmes,
    });
  }
  if (componentName) {
    const found = await loadComponents();
    const component = found.find((item) => matchesComponentOption(item, componentName));
    if (!component) {
      throw new Error(`[docs] ${t('cli.docs.error.componentNotFound', { name: componentName })}`);
    }
    const readmes = await writeLocaleReadmes(component, (locale) =>
      renderReadme(component, locale),
    );
    await assertReadmesValid([component]);
    report(
      'info',
      'cli.docs.generatedReadme',
      { name: component.packageName },
      { name: component.packageName },
    );
    return runResult({
      command: 'readme',
      entries: 1,
      siteId: component.siteId,
      outputDir: root,
      readmes,
    });
  }
  if (explicitMetaPath && !componentName) {
    throw new Error(`[docs] ${t('cli.docs.error.metaOption')}`);
  }

  if (siteConfig) {
    const plugins = siteConfig.plugins ?? [];
    const pluginCtx = createPluginContext({
      root,
      docsDir: outputPaths.pages,
      siteId: siteConfig.siteId,
      locales: LOCALES,
      only: onlySet,
      siteConfig,
      packageConfig,
      siteUrl: (pathName, locale) => buildSiteUrl(siteConfig.siteId, pathName, locale),
    });
    await runPlugins(plugins, 'beforeCollect', pluginCtx);
    const entries = await loadSiteEntries();
    const seenSlugs = new Set();
    for (const entry of entries) {
      if (seenSlugs.has(entry.slug)) throw new Error(`[docs] slug 重复：${entry.slug}`);
      seenSlugs.add(entry.slug);
    }
    pluginCtx.entries = entries;
    await runPlugins(plugins, 'afterCollect', pluginCtx);
    const siteComponents = entries.filter((entry) => entry.kind === 'component');
    const siteExtras = entries.filter((entry) => entry.kind !== 'component');
    if (!onlySet) await cleanupPreviousManifestPages();
    for (const locale of LOCALES) await writeLocale(siteComponents, locale, siteExtras);
    await writeExtras(siteExtras);
    const readmeTargets = onlySet
      ? entries.filter((entry) => onlySet.has(entryKey(entry)))
      : entries;
    const readmes = withReadmes || siteConfig.readmes ? await writeEntryReadmes(readmeTargets) : [];
    if (readmes.length > 0) await assertReadmesValid(readmeTargets);
    await runPlugins(plugins, 'render', pluginCtx);
    await writePluginOutputs(pluginCtx);
    await writeMissing(siteComponents, siteExtras);
    await writeSidebar(siteComponents, siteExtras, pluginCtx.sidebar);
    await writeNav(pluginCtx.nav);
    await writeManifest(entries);
    await writeLlms(entries);
    await runPlugins(plugins, 'afterRender', pluginCtx);
    report(
      'info',
      'cli.docs.generated',
      { count: entries.length, siteId: siteConfig.siteId },
      { count: entries.length, siteId: siteConfig.siteId },
    );
    return runResult({ command: 'site', entries: entries.length, readmes });
  }

  const legacyComponents = await loadComponents();
  const extras = await loadExtras();
  for (const locale of LOCALES) await writeLocale(legacyComponents, locale, extras);
  await writeExtras(extras);
  await writeMissing(legacyComponents, extras);
  await writeSidebar(legacyComponents, extras);
  report(
    'info',
    'cli.docs.generatedLegacy',
    { count: legacyComponents.length },
    { count: legacyComponents.length },
  );
  return runResult({
    command: 'site',
    entries: legacyComponents.length + extras.length,
  });
};

export const runDocs = async () => main();

export const runDocsCommand = async (options = {}) => {
  const argv = options.argv ?? process.argv.slice(2);
  useCliArgv(options.json && !wantsJsonOutput(argv) ? [...argv, '--json'] : argv);
  configureDocs(options);
  return main();
};

export const runDocsCli = async (argv = process.argv.slice(2)) => {
  useCliArgv(argv);
  parseArgs(argv);
  return main();
};

const isCliEntry = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isCliEntry) {
  await runDocsCli();
}

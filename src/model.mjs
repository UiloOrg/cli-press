import { access } from 'node:fs/promises';
import { basename, extname, matchesGlob, relative, resolve, sep } from 'node:path';

import {
  expandLocale,
  expandTemplate,
  hasLocalePlaceholder,
  resolveOutput,
  resolvePatterns,
  resolveSingle,
  toPatterns,
} from './paths.mjs';

const SOURCE_EXT = /\.(?:d\.[cm]?ts|[cm]?[jt]sx?|vue)$/;
const VUE_EXT = /\.vue$/;
const JSON_EXT = /\.json$/;

const uniqueSorted = (files) =>
  [...new Set(files)].sort(
    (a, b) => Number(b.includes('.d.')) - Number(a.includes('.d.')) || a.localeCompare(b),
  );

const exists = (file) =>
  access(file)
    .then(() => true)
    .catch(() => false);

const filterFiles = (files, predicate) => files.filter((file) => predicate(file));

const assertMatched = (unmatched, label) => {
  if (unmatched.length) {
    throw new Error(`[docs] ${label} 未匹配到文件：${unmatched.join(', ')}`);
  }
};

const resolveExplicitFiles = async (
  base,
  value,
  label,
  { filter = () => true, allowEmpty = false } = {},
) => {
  const { matches, unmatched } = await resolvePatterns(base, value, { type: 'file' });
  if (!allowEmpty) assertMatched(unmatched, label);
  const files = filterFiles(matches, filter);
  if (!files.length && !allowEmpty) throw new Error(`[docs] ${label} 未匹配到可用文件`);
  return files;
};

const resolveLocalizedDefault = async (base, pattern, locales, filter) => {
  const result = {};
  for (const locale of locales) {
    const { matches } = await resolvePatterns(base, expandLocale(pattern, locale), {
      type: 'file',
    });
    result[locale] = filterFiles(matches, filter);
  }
  return result;
};

const localeFromPath = (prefix, file, locales) => {
  const rel = relative(prefix, file).split(sep).join('/');
  const found = locales.filter((locale) =>
    new RegExp(`(?:^|[/._-])${locale}(?:[/._-]|$)`).test(rel),
  );
  if (found.length !== 1) {
    throw new Error(`[docs] 无法从路径判断语言：${rel}；请使用 {locale} 占位符或按语言配置对象`);
  }
  return found[0];
};

const resolveLocalized = async (
  base,
  value,
  {
    locales,
    label,
    defaultPattern,
    filter = () => true,
    explicit = value !== undefined,
    allowMissing = false,
  },
) => {
  if (!explicit) {
    return resolveLocalizedDefault(base, defaultPattern, locales, filter);
  }
  const options = { filter, allowEmpty: allowMissing };
  let result;
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    result = {};
    for (const [locale, patterns] of Object.entries(value)) {
      result[locale] = await resolveExplicitFiles(base, patterns, `${label}.${locale}`, options);
    }
  } else if (hasLocalePlaceholder(value)) {
    result = {};
    for (const locale of locales) {
      result[locale] = await resolveExplicitFiles(
        base,
        expandLocale(value, locale),
        `${label}.${locale}`,
        options,
      );
    }
  } else {
    const files = await resolveExplicitFiles(base, value, label, options);
    if (allowMissing && !files.length) return {};
    result = {};
    for (const file of files) {
      const locale = localeFromPath(base, file, locales);
      result[locale] = [...(result[locale] ?? []), file];
    }
  }
  if (allowMissing && !Object.values(result).some((files) => files.length)) {
    throw new Error(`[docs] ${label} 未匹配到文件`);
  }
  return result;
};

const resolveExamples = async (base, value, { locales, label }) => {
  if (value === undefined) {
    const { matches } = await resolvePatterns(base, 'examples/*.vue', { type: 'file' });
    return { mode: 'shared', files: filterFiles(matches, (file) => VUE_EXT.test(file)) };
  }
  const localized =
    (value && typeof value === 'object' && !Array.isArray(value)) || hasLocalePlaceholder(value);
  if (localized) {
    const byLocale = await resolveLocalized(base, value, {
      locales,
      label,
      filter: (file) => VUE_EXT.test(file),
    });
    return { mode: 'localized', byLocale };
  }
  const files = await resolveExplicitFiles(base, value, label, {
    filter: (file) => VUE_EXT.test(file),
  });
  return { mode: 'shared', files };
};

const resolveGallery = async (base, value, { locales, sourceLocale, label }) => {
  if (value === undefined) {
    const result = {};
    for (const locale of locales) {
      const name = locale === sourceLocale ? 'GalleryDemo.vue' : `GalleryDemo.${locale}.vue`;
      const file = resolve(base, 'gallery', name);
      if (await exists(file)) result[locale] = file;
    }
    return result;
  }
  if (
    (value && typeof value === 'object' && !Array.isArray(value)) ||
    hasLocalePlaceholder(value)
  ) {
    const found = await resolveLocalized(base, value, {
      locales,
      label,
      filter: (file) => VUE_EXT.test(file),
    });
    const result = {};
    for (const [locale, files] of Object.entries(found)) {
      if (files.length > 1) {
        throw new Error(`[docs] ${label}.${locale} 只能匹配一个文件：${files.join(', ')}`);
      }
      if (files[0]) result[locale] = files[0];
    }
    return result;
  }
  const files = await resolveExplicitFiles(base, value, label, {
    filter: (file) => VUE_EXT.test(file),
  });
  const result = {};
  for (const file of files) {
    const stem = basename(file, extname(file));
    const locale = locales.find((item) => stem.includes(`.${item}`)) ?? sourceLocale;
    if (result[locale]) {
      throw new Error(`[docs] ${label}.${locale} 只能匹配一个文件：${result[locale]}, ${file}`);
    }
    result[locale] = file;
  }
  return result;
};

const resolveReadmePaths = (base, value, { locales, readmeNames, label }) => {
  const fallback = (locale) => resolve(base, readmeNames[locale] ?? `README.${locale}.md`);
  if (value === undefined) {
    return Object.fromEntries(locales.map((locale) => [locale, fallback(locale)]));
  }
  if (typeof value === 'string') {
    if (!hasLocalePlaceholder(value)) {
      if (locales.length > 1) {
        throw new Error(`[docs] ${label} 字符串必须包含 {locale} 占位符，或按语言配置对象`);
      }
      return { [locales[0]]: resolveOutput(base, value, { locale: locales[0] }) };
    }
    return Object.fromEntries(
      locales.map((locale) => [locale, resolveOutput(base, value, { locale })]),
    );
  }
  const result = {};
  for (const locale of locales) {
    const template = value[locale];
    result[locale] = template ? resolveOutput(base, template, { locale }) : fallback(locale);
  }
  return result;
};

const resolvePackageTemplates = async (inputRoot, input) => {
  const result = { readme: null, page: null };
  for (const key of ['readme', 'page']) {
    const configured = input?.templates?.[key];
    if (configured !== undefined) {
      result[key] = await resolveSingle(inputRoot, configured, {
        label: `docs.package.input.templates.${key}`,
        required: true,
      });
    }
  }
  return result;
};

const resolvePackageSources = async (input, inputRoot) => {
  let sourceMatches = [];
  if (input.source !== undefined) {
    sourceMatches = await resolveExplicitFiles(
      inputRoot,
      input.source,
      'docs.package.input.source',
      { filter: (file) => SOURCE_EXT.test(file) },
    );
  } else {
    const { matches } = await resolvePatterns(inputRoot, 'src/**/*', { type: 'file' });
    sourceMatches = filterFiles(matches, (file) => SOURCE_EXT.test(file));
  }

  const typesMatches =
    input.types === undefined
      ? []
      : await resolveExplicitFiles(inputRoot, input.types, 'docs.package.input.types', {
          filter: (file) => SOURCE_EXT.test(file),
        });

  const entryPath =
    input.entry === undefined
      ? null
      : await resolveSingle(inputRoot, input.entry, {
          label: 'docs.package.input.entry',
          required: true,
        });
  const entryPaths = entryPath ? [entryPath] : [];
  return {
    entryPath,
    entryPaths,
    typePaths: uniqueSorted(typesMatches),
    sourceFiles: uniqueSorted([...typesMatches, ...sourceMatches]),
  };
};

export const resolvePackagePaths = async ({
  dir,
  config,
  locales,
  sourceLocale,
  readmeNames,
  cliI18n = {},
}) => {
  const input = config?.input ?? {};
  const output = config?.output ?? {};
  const inputRoot = resolve(dir, input.root ?? '.');
  const outputRoot = resolve(dir, output.root ?? '.');
  const packageJson =
    input.packageJson !== undefined
      ? await resolveSingle(inputRoot, input.packageJson, {
          label: 'docs.package.input.packageJson',
          required: true,
        })
      : (await exists(resolve(dir, 'package.json')))
        ? resolve(dir, 'package.json')
        : (await exists(resolve(inputRoot, 'package.json')))
          ? resolve(inputRoot, 'package.json')
          : null;
  const meta =
    input.meta !== undefined
      ? await resolveSingle(inputRoot, input.meta, {
          label: 'docs.package.input.meta',
          required: true,
        })
      : null;
  const cliFiles =
    input.cli === undefined
      ? []
      : await resolveExplicitFiles(inputRoot, input.cli, 'docs.package.input.cli');
  const { entryPath, entryPaths, typePaths, sourceFiles } = await resolvePackageSources(
    input,
    inputRoot,
  );
  const examples = await resolveExamples(inputRoot, input.examples, {
    locales,
    label: 'docs.package.input.examples',
  });
  const gallery = await resolveGallery(inputRoot, input.gallery, {
    locales,
    sourceLocale,
    label: 'docs.package.input.gallery',
  });
  const content = await resolveLocalized(inputRoot, input.content, {
    locales,
    label: 'docs.package.input.content',
    defaultPattern: 'content/{locale}.md',
  });
  const i18n = await resolveLocalized(inputRoot, input.i18n, {
    locales,
    label: 'docs.package.input.i18n',
    defaultPattern: 'src/i18n/{locale}.json',
    filter: (file) => JSON_EXT.test(file),
    allowMissing: true,
  });
  const cliLocales = await resolveLocalized(inputRoot, input.cliLocales, {
    locales,
    label: 'docs.package.input.cliLocales',
    defaultPattern: `${cliI18n.dir ?? 'locales'}/{locale}.json`,
    filter: (file) => JSON_EXT.test(file),
    allowMissing: true,
  });
  const templates = await resolvePackageTemplates(inputRoot, input);
  const readmePaths = resolveReadmePaths(outputRoot, output.readme, {
    locales,
    readmeNames,
    label: 'docs.package.output.readme',
  });
  return {
    inputRoot,
    outputRoot,
    packageJson,
    meta,
    entryPath,
    entryPaths,
    typePaths,
    cliFiles,
    sourceFiles,
    examples,
    gallery,
    content,
    i18n,
    cliLocales,
    templates,
    readmePaths,
  };
};

export const resolveI18nTarget = async ({ dir, config, locale }) => {
  const input = config?.input ?? {};
  const inputRoot = resolve(dir, input.root ?? '.');
  const configured = input.i18n;
  let patterns;
  if (configured === undefined) {
    patterns = [`src/i18n/${locale}.json`];
  } else if (typeof configured === 'string' || Array.isArray(configured)) {
    patterns = expandLocale(configured, locale).map((pattern) =>
      pattern.replaceAll('{locale}', locale),
    );
  } else {
    const localized = configured?.[locale] ?? configured?.[locale.split('-')[0]];
    if (localized === undefined) {
      throw new Error(`[docs] docs.package.input.i18n 缺少 ${locale} 写入目标`);
    }
    patterns = expandLocale(localized, locale);
  }
  const label = 'docs.package.input.i18n';
  const { matches } = await resolvePatterns(inputRoot, patterns, { type: 'file' });
  const files = filterFiles(matches, (file) => JSON_EXT.test(file));
  if (files.length === 1) return files[0];
  if (files.length > 1) {
    throw new Error(`[docs] ${label} 匹配到多个 ${locale} 目标：${files.join(', ')}`);
  }
  const literals = toPatterns(patterns)
    .filter((pattern) => !/[*?[\]{}]/.test(pattern))
    .map((pattern) => resolve(inputRoot, pattern.replaceAll('{locale}', locale)));
  if (literals.length === 1) return literals[0];
  throw new Error(
    literals.length > 1
      ? `[docs] ${label} 无法唯一确定 ${locale} 写入目标：${literals.join(', ')}`
      : `[docs] ${label} 无法确定 ${locale} 写入目标：${toPatterns(patterns).join(', ')}`,
  );
};

export const resolveSitePaths = ({ root, siteConfig, docsExplicit, explicitDocsDir }) => {
  const output = siteConfig?.output ?? {};
  const baseRoot = docsExplicit ? explicitDocsDir : resolve(root, output.root ?? '../docs');
  const expand = (value) => resolve(baseRoot, expandTemplate(value, { root: baseRoot }));
  return {
    root: baseRoot,
    pages: expand(output.pages ?? '.'),
    sidebar: expand(output.sidebar ?? '.vitepress/sidebar.json'),
    nav: expand(output.nav ?? '.vitepress/nav.json'),
    manifest: expand(output.manifest ?? '.uilo-docs/manifest.json'),
    missing: expand(output.missing ?? 'i18n-missing.json'),
    llms: expand(output.llms ?? 'public/llms.txt'),
    llmsFull: expand(output.llmsFull ?? 'public/llms-full.txt'),
  };
};

const ignoredPatterns = (patterns) =>
  toPatterns(patterns).map((pattern) => pattern.replaceAll('\\', '/').replace(/^\.\//, ''));

const isIgnoredDir = (rel, patterns) =>
  patterns.some((pattern) => {
    if (matchesGlob(rel, pattern)) return true;
    if (pattern.endsWith('/**') && matchesGlob(rel, pattern.slice(0, -3))) return true;
    const plain = pattern.replace(/\/+$/, '');
    return !/[*?[\]{}]/.test(plain) && (rel === plain || rel.startsWith(`${plain}/`));
  });

export const isIgnoredPath = (file, base, patterns) =>
  isIgnoredDir(relative(base, file).split(sep).join('/'), ignoredPatterns(patterns));

export const resolveSiteEntries = async ({ root, siteConfig }) => {
  const input = siteConfig.input;
  if (!input) throw new Error('[docs] 缺少 docs.site.input 配置');
  const base = resolve(root, input.root ?? '.');
  const siteIgnored = ignoredPatterns(siteConfig.ignore);
  const entries = [];
  for (let index = 0; index < input.entries.length; index += 1) {
    const source = input.entries[index];
    const { matches, unmatched } = await resolvePatterns(base, source.dir, { type: 'dir' });
    if (unmatched.length) {
      throw new Error(
        `[docs] docs.site.input.entries[${index}].dir 未匹配到目录：${unmatched.join(', ')}`,
      );
    }
    const ignored = [...siteIgnored, ...ignoredPatterns(source.ignore)];
    for (const dir of matches) {
      const label = relative(root, dir).split(sep).join('/') || '.';
      const rel = relative(base, dir).split(sep).join('/') || '.';
      if (isIgnoredDir(rel, ignored)) continue;
      entries.push({ dir, label, group: source.group });
    }
  }
  return entries;
};

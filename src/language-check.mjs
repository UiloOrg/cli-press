import { readdirSync, readFileSync } from 'node:fs';
import { basename, join, relative, sep } from 'node:path';

import { findSourceLocaleResidue, formatSourceLocaleResidue } from './language.mjs';

export const DEFAULT_TARGET_LOCALE = 'en-US';
export const DEFAULT_SOURCE_LOCALE = 'zh-CN';
export const DEFAULT_SKIP_DIRS = new Set([
  '.git',
  '.turbo',
  'artifacts',
  'coverage',
  'dist',
  'docs',
  'infra',
  'node_modules',
  'out',
  'target',
  'tests',
]);
export const SOURCE_FILE = /\.(?:d\.[cm]?ts|[cm]?ts|tsx|[cm]?js|jsx|vue)$/;
export const ENGLISH_TSDOC_TAGS = new Set([
  'en',
  'paramEn',
  'returnsEn',
  'defaultEn',
  'deprecatedEn',
  'exampleEn',
  'seeEn',
]);

const flattenStrings = (value, prefix = '', result = []) => {
  if (typeof value === 'string') {
    result.push([prefix, value]);
    return result;
  }
  if (Array.isArray(value)) {
    value.forEach((item, index) => flattenStrings(item, `${prefix}[${index}]`, result));
    return result;
  }
  if (value && typeof value === 'object') {
    for (const [key, item] of Object.entries(value)) {
      flattenStrings(item, prefix ? `${prefix}.${key}` : key, result);
    }
  }
  return result;
};

const englishTsdocSegments = (text) => {
  const segments = [];
  for (const block of String(text).matchAll(/\/\*\*([\s\S]*?)\*\//g)) {
    const raw = block[1];
    const tags = [...raw.matchAll(/(?<!`)@([A-Za-z][\w]*)\b/g)];
    tags.forEach((tag, index) => {
      if (!ENGLISH_TSDOC_TAGS.has(tag[1])) return;
      const start = tag.index + tag[0].length;
      const end = tags[index + 1]?.index ?? raw.length;
      let body = raw
        .slice(start, end)
        .replace(/^\s*\*\s?/gm, ' ')
        .replace(/\s+/g, ' ')
        .trim();
      if (tag[1] === 'paramEn') body = body.replace(/^\S+\s*/, '');
      if (body) segments.push({ tag: `@${tag[1]}`, body });
    });
  }
  return segments;
};

/** 扫描目标语言文档中的源语言残留；root 默认当前工作目录，可按需覆盖 locale、跳过目录与残留模式。 */
export const scanDocsLanguage = (root = process.cwd(), options = {}) => {
  const {
    targetLocale = DEFAULT_TARGET_LOCALE,
    sourceLocale = DEFAULT_SOURCE_LOCALE,
    skipDirs = [],
    patterns,
  } = options ?? {};
  const skippedDirs = new Set([...DEFAULT_SKIP_DIRS, ...skipDirs]);
  const skippedLocaleDirs = new Set([String(sourceLocale).toLowerCase(), 'zh-cn']);
  const targetVueSuffix = `.${targetLocale}.vue`;
  const contentFile = `${targetLocale}.md`;
  const i18nFile = `${targetLocale}.json`;
  const issues = [];
  const counts = { packageJson: 0, readme: 0, content: 0, examples: 0, i18n: 0, tsdoc: 0 };

  const isSkippedDir = (name) =>
    skippedDirs.has(name) || skippedLocaleDirs.has(String(name).toLowerCase());

  const report = (file, label, text, reportOptions = {}) => {
    const hits = findSourceLocaleResidue(text, {
      locale: targetLocale,
      sourceLocale,
      patterns,
      ...reportOptions,
    });
    if (!hits.length) return;
    issues.push({
      file: relative(root, file).split(sep).join('/'),
      label,
      residue: formatSourceLocaleResidue(hits),
    });
  };

  const inspectPackage = (file) => {
    counts.packageJson += 1;
    const pkg = JSON.parse(readFileSync(file, 'utf8'));
    if (typeof pkg.description === 'string') {
      report(file, 'description', pkg.description);
    }
  };
  const inspectReadme = (file) => {
    counts.readme += 1;
    report(file, 'README.md', readFileSync(file, 'utf8'), { skipLanguageSwitch: true });
  };
  const inspectContent = (file, dir) => {
    if (basename(dir) !== 'content') return;
    counts.content += 1;
    report(file, `content/${contentFile}`, readFileSync(file, 'utf8'));
  };
  const inspectI18n = (file) => {
    counts.i18n += 1;
    let data;
    try {
      data = JSON.parse(readFileSync(file, 'utf8'));
    } catch {
      return;
    }
    for (const [key, value] of flattenStrings(data)) {
      const hits = findSourceLocaleResidue(value, {
        locale: targetLocale,
        sourceLocale,
        patterns,
      });
      if (!hits.length) continue;
      issues.push({
        file: relative(root, file).split(sep).join('/'),
        label: `${i18nFile}:${key}`,
        residue: formatSourceLocaleResidue(hits),
      });
    }
  };
  const inspectTsdoc = (file) => {
    const text = readFileSync(file, 'utf8');
    for (const { tag, body } of englishTsdocSegments(text)) {
      counts.tsdoc += 1;
      const hits = findSourceLocaleResidue(body, {
        locale: targetLocale,
        sourceLocale,
        patterns,
      });
      if (!hits.length) continue;
      issues.push({
        file: relative(root, file).split(sep).join('/'),
        label: `TSDoc ${tag}`,
        residue: formatSourceLocaleResidue(hits),
      });
    }
  };
  const inspectExample = (file, entryName) => {
    counts.examples += 1;
    report(file, entryName, readFileSync(file, 'utf8'));
  };
  const handlers = {
    'package.json': inspectPackage,
    'README.md': inspectReadme,
    [contentFile]: inspectContent,
  };
  const inspectEntry = (dir, entry) => {
    const file = join(dir, entry.name);
    if (entry.name.endsWith(targetVueSuffix)) {
      inspectExample(file, entry.name);
      return;
    }
    if (entry.name === i18nFile && basename(dir) === 'i18n') {
      inspectI18n(file);
      return;
    }
    if (SOURCE_FILE.test(entry.name)) {
      inspectTsdoc(file);
      return;
    }
    handlers[entry.name]?.(file, dir);
  };
  const walk = (dir) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      if (entry.isDirectory()) {
        if (!isSkippedDir(entry.name)) walk(join(dir, entry.name));
        continue;
      }
      inspectEntry(dir, entry);
    }
  };
  walk(root);
  return { issues, counts };
};

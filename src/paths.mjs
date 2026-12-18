import { glob, stat } from 'node:fs/promises';
import { isAbsolute, matchesGlob, relative, resolve, sep } from 'node:path';

const GLOB_MAGIC = /[*?[\]{}]/;
const PLACEHOLDER = /\{([a-zA-Z][\w-]*)\}/g;

export const toPatterns = (value) => {
  if (value === undefined || value === null) return [];
  const items = Array.isArray(value) ? value : [value];
  return items.filter((item) => typeof item === 'string' && item.trim() !== '');
};

export const hasLocalePlaceholder = (value) =>
  toPatterns(value).some((pattern) => pattern.includes('{locale}'));

export const expandTemplate = (template, vars) =>
  String(template).replace(PLACEHOLDER, (match, key) => {
    if (Object.hasOwn(vars, key)) return String(vars[key]);
    return match;
  });

export const expandLocale = (patterns, locale) =>
  toPatterns(patterns).map((pattern) => pattern.replaceAll('{locale}', locale));

const posixRelative = (base, target) => relative(base, target).split(sep).join('/');
const normalizePattern = (pattern) => pattern.replaceAll('\\', '/').replace(/^\.\//, '');

const isFile = async (file) => {
  try {
    return (await stat(file)).isFile();
  } catch {
    return false;
  }
};

const isDirectory = async (dir) => {
  try {
    return (await stat(dir)).isDirectory();
  } catch {
    return false;
  }
};

const expandDirectory = async (dir, targetType) => {
  if (targetType === 'dir') return [dir];
  if (targetType === 'any') return [dir];
  const files = [];
  for await (const item of glob('**/*', { cwd: dir })) {
    const absolute = resolve(dir, item);
    if (await isFile(absolute)) files.push(absolute);
  }
  return files.sort((a, b) => a.localeCompare(b));
};

const matchPattern = async (base, pattern, targetType) => {
  const normalized = normalizePattern(pattern);
  if (!GLOB_MAGIC.test(normalized)) {
    const absolute = resolve(base, pattern);
    if (!(await stat(absolute).catch(() => null))) return [];
    if (targetType === 'dir') return (await isDirectory(absolute)) ? [absolute] : [];
    if (targetType === 'file' || targetType === 'any') {
      if (await isFile(absolute)) return [absolute];
    }
    if (await isDirectory(absolute)) return expandDirectory(absolute, targetType);
    return [];
  }
  const matches = [];
  for await (const item of glob(normalized, { cwd: base })) {
    const absolute = resolve(base, item);
    if (targetType === 'dir') {
      if (await isDirectory(absolute)) matches.push(absolute);
    } else if (targetType === 'file') {
      if (await isFile(absolute)) matches.push(absolute);
    } else {
      matches.push(absolute);
    }
  }
  return matches.sort((a, b) => a.localeCompare(b));
};

const isExcluded = (absolute, base, negatives) => {
  if (!negatives.length) return false;
  const rel = posixRelative(base, absolute);
  return negatives.some((pattern) => {
    const normalized = normalizePattern(pattern);
    if (isAbsolute(pattern)) return matchesGlob(absolute, pattern);
    return matchesGlob(rel, normalized) || matchesGlob(rel, `${normalized.replace(/\/+$/, '')}/**`);
  });
};

export const resolvePatterns = async (base, value, { type = 'file' } = {}) => {
  const patterns = toPatterns(value);
  const positives = [];
  const negatives = [];
  for (const pattern of patterns) {
    if (pattern.startsWith('!') && pattern.length > 1) negatives.push(pattern.slice(1));
    else positives.push(pattern);
  }
  const matches = [];
  const seen = new Set();
  const unmatched = [];
  for (const pattern of positives) {
    const found = await matchPattern(base, pattern, type);
    if (!found.length) unmatched.push(pattern);
    for (const absolute of found) {
      if (isExcluded(absolute, base, negatives)) continue;
      if (seen.has(absolute)) continue;
      seen.add(absolute);
      matches.push(absolute);
    }
  }
  return { matches, unmatched };
};

export const resolveSingle = async (base, value, { label, required = false } = {}) => {
  const patterns = toPatterns(value);
  if (!patterns.length) return null;
  const { matches } = await resolvePatterns(base, patterns, { type: 'file' });
  if (matches.length > 1) {
    throw new Error(
      `[docs] ${label ?? '路径'} 匹配到多个文件，请指定唯一文件：${matches.join(', ')}`,
    );
  }
  if (!matches.length) {
    if (required) throw new Error(`[docs] ${label ?? '路径'} 未匹配到文件：${patterns.join(', ')}`);
    return null;
  }
  return matches[0];
};

export const resolveOutput = (base, value, vars = {}) => {
  const expanded = expandTemplate(value, { ...vars, root: base });
  const unresolved = expanded.match(PLACEHOLDER);
  if (unresolved) {
    throw new Error(`[docs] 输出路径包含未解析占位符 ${unresolved.join(', ')}：${value}`);
  }
  return resolve(base, expanded);
};

export const relativeImport = (fromDir, target) => {
  const value = posixRelative(fromDir, target);
  return value.startsWith('.') ? value : `./${value}`;
};

import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, resolve, sep } from 'node:path';

export const definePlugin = (plugin) => plugin;

const ordered = (plugins) =>
  [...plugins].sort((a, b) => (a.order ?? 100) - (b.order ?? 100) || a.name.localeCompare(b.name));

export const createPluginContext = ({
  root,
  docsDir,
  siteId,
  locales,
  entries = [],
  only = null,
  siteConfig,
  packageConfig,
  siteUrl,
}) => {
  const pages = [];
  const files = [];
  const sidebar = Object.fromEntries(locales.map((locale) => [locale, []]));
  const nav = Object.fromEntries(locales.map((locale) => [locale, []]));

  return {
    root,
    docsDir,
    siteId,
    locales,
    entries,
    only,
    siteConfig,
    packageConfig,
    pages,
    files,
    sidebar,
    nav,
    diagnostics: [],
    siteUrl,
    writePage(file, content) {
      pages.push({ file, content });
    },
    emitFile(file, content) {
      files.push({ file, content });
    },
    addSidebar(locale, group) {
      (sidebar[locale] ??= []).push(group);
    },
    addNav(locale, item) {
      (nav[locale] ??= []).push(item);
    },
  };
};

export const runPlugins = async (plugins, hook, ctx) => {
  for (const plugin of ordered(plugins)) {
    const handler = plugin?.[hook];
    if (typeof handler === 'function') await handler.call(plugin, ctx);
  }
};

const safeFile = (docsDir, file) => {
  const base = `${resolve(docsDir)}${sep}`;
  const absolute = resolve(docsDir, file);
  if (!absolute.startsWith(base)) throw new Error(`[docs] 插件产物越界：${file}`);
  return absolute;
};

export const writePluginOutputs = async (ctx) => {
  for (const page of ctx.pages) {
    const absolute = safeFile(ctx.docsDir, page.file);
    await mkdir(dirname(absolute), { recursive: true });
    await writeFile(absolute, page.content);
  }
  for (const file of ctx.files) {
    const absolute = safeFile(ctx.docsDir, file.file);
    await mkdir(dirname(absolute), { recursive: true });
    await writeFile(absolute, file.content);
  }
};

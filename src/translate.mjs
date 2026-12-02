#!/usr/bin/env node
import { spawn } from 'node:child_process';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';

const option = (name) => {
  const index = process.argv.indexOf(name);
  return index >= 0 ? process.argv[index + 1] : '';
};
const docsDir = resolve(option('--docs') || join(process.cwd(), 'docs'));
const componentsRoot = resolve(option('--root') || join(process.cwd(), 'packages'));
const missingPath = join(docsDir, 'i18n-missing.json');
let manifest;
try {
  manifest = JSON.parse(await readFile(missingPath, 'utf8'));
} catch {
  console.log('[i18n] 没有待翻译内容，先运行 pnpm docs:gen');
  process.exit(0);
}

const total = manifest.components.reduce((sum, item) => sum + item.entries.length, 0);
if (total === 0) {
  console.log('[i18n] 全部已翻译');
  process.exit(0);
}

const command = process.env.UILO_DOC_TRANSLATOR;
if (!command) {
  console.log(`[i18n] 待翻译 ${total} 条，见 ${missingPath}`);
  console.log('[i18n] 设置 UILO_DOC_TRANSLATOR 为可执行命令后运行 pnpm docs:translate；');
  console.log(
    '[i18n] 命令从 stdin 读取 {locale, component, entries}，向 stdout 输出 {"translations":{"key":"text"}}',
  );
  process.exit(0);
}

const translate = (payload) =>
  new Promise((resolvePromise, reject) => {
    const child = spawn('/bin/sh', ['-c', command], { stdio: ['pipe', 'pipe', 'inherit'] });
    let stdout = '';
    child.stdout.setEncoding('utf8');
    child.stdout.on('data', (chunk) => {
      stdout += chunk;
    });
    child.on('error', reject);
    child.on('exit', (code) => {
      if (code !== 0) {
        reject(new Error(`翻译命令退出码 ${code}`));
        return;
      }
      try {
        resolvePromise(JSON.parse(stdout));
      } catch {
        reject(new Error('翻译命令输出不是 JSON'));
      }
    });
    child.stdin.end(JSON.stringify(payload));
  });

for (const item of manifest.components) {
  const response = await translate({
    locale: manifest.locale,
    component: item.component,
    packageName: item.packageName,
    entries: item.entries,
  });
  const translations = response?.translations;
  if (!translations || typeof translations !== 'object') {
    throw new Error(`${item.component} 翻译结果缺少 translations`);
  }
  const dir = join(componentsRoot, item.dir ?? join(item.category ?? '', item.component));
  const file = join(dir, 'src', 'i18n', 'en-US.json');
  let existing = {};
  try {
    existing = JSON.parse(await readFile(file, 'utf8'));
  } catch {
    existing = {};
  }
  await mkdir(join(dir, 'src', 'i18n'), { recursive: true });
  await writeFile(file, `${JSON.stringify({ ...existing, ...translations }, null, 2)}\n`, 'utf8');
  console.log(`[i18n] ${item.component}: 写入 ${Object.keys(translations).length} 条`);
}

console.log('[i18n] 完成，运行 pnpm docs:gen 刷新文档');

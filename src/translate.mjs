#!/usr/bin/env node
import { spawn } from 'node:child_process';
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { basename, dirname, join, resolve } from 'node:path';

import { loadUiloConfig } from '@uilo/config/docs';

import { createDocsCli } from './i18n.mjs';
import { resolveI18nTarget, resolveSitePaths } from './model.mjs';

const DEFAULT_TIMEOUT = 120_000;
const MAX_OUTPUT = 5_000_000;

const translateWith = (command, i18n, payload) =>
  new Promise((resolvePromise, reject) => {
    const timeoutMs = Number(process.env.UILO_DOC_TRANSLATOR_TIMEOUT) || DEFAULT_TIMEOUT;
    const child = spawn('/bin/sh', ['-c', command], { stdio: ['pipe', 'pipe', 'pipe'] });
    let stdout = '';
    let stderr = '';
    let settled = false;
    const finish = (error, value) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (error) reject(error);
      else resolvePromise(value);
    };
    const timer = setTimeout(() => {
      child.kill('SIGKILL');
      finish(new Error(i18n.format('cli.docs.translate.timeout', { ms: timeoutMs })));
    }, timeoutMs);
    child.stdout.setEncoding('utf8');
    child.stderr.setEncoding('utf8');
    child.stdout.on('data', (chunk) => {
      stdout += chunk;
      if (stdout.length > MAX_OUTPUT) {
        child.kill('SIGKILL');
        finish(new Error(i18n.format('cli.docs.translate.outputTooLarge')));
      }
    });
    child.stderr.on('data', (chunk) => {
      if (stderr.length < 16_000) stderr += chunk;
    });
    child.on('error', (error) => {
      finish(new Error(i18n.format('cli.docs.translate.spawnFailed', { message: error.message })));
    });
    child.on('close', (code) => {
      if (settled) return;
      if (code !== 0) {
        finish(new Error(i18n.format('cli.docs.translate.exitCode', { code })));
        return;
      }
      try {
        finish(null, JSON.parse(stdout));
      } catch {
        finish(new Error(i18n.format('cli.docs.translate.invalidJson')));
      }
    });
    child.stdin.on('error', () => undefined);
    child.stdin.end(JSON.stringify(payload));
  });

const readExistingJson = async (file, i18n) => {
  let text;
  try {
    text = await readFile(file, 'utf8');
  } catch (error) {
    if (error?.code === 'ENOENT') return {};
    throw error;
  }
  try {
    const value = JSON.parse(text);
    if (!value || typeof value !== 'object' || Array.isArray(value)) {
      throw new Error('not an object');
    }
    return value;
  } catch {
    throw new Error(i18n.format('cli.docs.translate.existingInvalid', { file }));
  }
};

const writeJsonAtomic = async (file, value) => {
  await mkdir(dirname(file), { recursive: true });
  const temp = `${file}.${process.pid}.tmp`;
  try {
    await writeFile(temp, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
    await rename(temp, file);
  } catch (error) {
    await rm(temp, { force: true });
    throw error;
  }
};

const matchesOnly = (item, only) => {
  if (!only.length) return true;
  const names = [
    item.component,
    item.dir,
    item.category ? `${item.category}/${item.component}` : '',
    item.category && item.dir ? `${item.category}/${basename(item.dir)}` : '',
  ].filter(Boolean);
  return names.some((name) => only.includes(name));
};

const resolveTranslateFile = async ({ rootDir, item, locale }) => {
  const packageDir = item.dir
    ? resolve(rootDir, item.dir)
    : resolve(rootDir, 'packages', item.category ?? '', item.component ?? '');
  const loaded = loadUiloConfig(packageDir);
  const packageConfig = loaded.config?.docs?.package;
  if (packageConfig) {
    return resolveI18nTarget({ dir: packageDir, config: packageConfig, locale });
  }
  return join(packageDir, 'src', 'i18n', `${locale}.json`);
};

const resolveMissingPath = ({ rootDir, docs }) => {
  const loaded = loadUiloConfig(rootDir);
  const siteConfig = loaded.config?.docs?.site;
  if (siteConfig) {
    const paths = resolveSitePaths({
      root: rootDir,
      siteConfig,
      docsExplicit: docs !== undefined,
      explicitDocsDir: docs !== undefined ? resolve(docs) : undefined,
    });
    return paths.missing;
  }
  const docsDir = docs !== undefined ? resolve(docs) : join(process.cwd(), 'docs');
  return join(docsDir, 'i18n-missing.json');
};

export const runTranslate = async ({ root, docs, only, argv = process.argv.slice(2) } = {}) => {
  const { i18n, reporter } = createDocsCli(argv);
  const rootDir = resolve(root || process.cwd());
  const missingPath = resolveMissingPath({ rootDir, docs });
  let manifest;
  try {
    manifest = JSON.parse(await readFile(missingPath, 'utf8'));
  } catch (error) {
    if (error?.code === 'ENOENT') {
      reporter.info('cli.docs.translate.missingFile', {}, { path: missingPath });
      return;
    }
    throw new Error(i18n.format('cli.docs.translate.invalidManifest', { path: missingPath }));
  }
  const allComponents = Array.isArray(manifest?.components) ? manifest.components : [];
  const onlyValues = (Array.isArray(only) ? only.join(',') : (only ?? ''))
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);
  const components = allComponents.filter((item) => matchesOnly(item, onlyValues));
  if (onlyValues.length && !components.length) {
    throw new Error(i18n.format('cli.docs.translate.onlyNoMatch', { only: onlyValues.join(', ') }));
  }
  if (!components.length) {
    reporter.info('cli.docs.translate.allDone');
    return;
  }
  const command = process.env.UILO_DOC_TRANSLATOR;
  if (!command) {
    const total = components.reduce((sum, item) => sum + (item.entries?.length ?? 0), 0);
    reporter.info(
      'cli.docs.translate.pending',
      { count: total, path: missingPath },
      { count: total, path: missingPath },
    );
    reporter.info('cli.docs.translate.usage');
    reporter.info('cli.docs.translate.protocol');
    return;
  }
  const locale = manifest?.locale ?? 'en-US';
  for (const item of components) {
    if (!item.entries?.length) continue;
    const response = await translateWith(command, i18n, {
      locale,
      component: item.component,
      packageName: item.packageName,
      entries: item.entries,
    });
    const translations = response?.translations;
    if (!translations || typeof translations !== 'object' || Array.isArray(translations)) {
      throw new Error(
        i18n.format('cli.docs.translate.missingTranslations', { name: item.component }),
      );
    }
    const file = await resolveTranslateFile({ rootDir, item, locale });
    const existing = await readExistingJson(file, i18n);
    const count = Object.keys(translations).length;
    await writeJsonAtomic(file, { ...existing, ...translations });
    reporter.info('cli.docs.translate.written', { name: item.component, count }, { file, count });
  }
  reporter.info('cli.docs.translate.finished');
};

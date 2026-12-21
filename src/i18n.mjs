import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  createCliI18n,
  createCliReporter,
  loadCliMessages,
  resolveCliI18nConfig,
} from '@uilo/cli-i18n';
import { loadUiloConfig } from '@uilo/config/docs';

import { normalizeI18nArgv, wantsJsonOutput } from './cli-args.mjs';

const packageRoot = join(dirname(fileURLToPath(import.meta.url)), '..');

const readConfig = () => {
  try {
    const loaded = loadUiloConfig(packageRoot);
    return resolveCliI18nConfig(loaded.config?.cli?.i18n ?? {});
  } catch {
    return resolveCliI18nConfig();
  }
};

const cliConfig = readConfig();
const messages = loadCliMessages([join(packageRoot, cliConfig.dir)], cliConfig.locales);

export const createDocsI18n = (argv = process.argv.slice(2)) =>
  createCliI18n({
    messages,
    argv: normalizeI18nArgv(argv),
    available: cliConfig.locales,
    defaultLocale: cliConfig.defaultLocale,
    sourceLocale: cliConfig.sourceLocale,
  });

export const createDocsCli = (argv = process.argv.slice(2)) => {
  const i18n = createDocsI18n(argv);
  return {
    i18n,
    reporter: createCliReporter({ i18n, json: wantsJsonOutput(argv) }),
  };
};

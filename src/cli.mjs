#!/usr/bin/env node
import { readFileSync } from 'node:fs';

import { Command } from 'commander';

import { normalizeCliArgv, wantsJsonOutput } from './cli-args.mjs';
import { runDocsCommand } from './generate.mjs';
import { createDocsCli } from './i18n.mjs';
import { runTranslate } from './translate.mjs';

const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
const argv = process.argv.slice(2);
const { i18n } = createDocsCli(argv);
const t = (key, params) => i18n.format(key, params);

const program = new Command();

program
  .name('uilo-press')
  .description(t('cli.docs.commandDescription'))
  .usage('[command] [options]')
  .version(pkg.version)
  .allowExcessArguments(false);

const execute =
  (handler) =>
  async (...args) => {
    try {
      await handler(...args);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      if (wantsJsonOutput(argv)) {
        console.error(
          JSON.stringify({ level: 'error', code: 'cli.docs.error', message, data: {} }),
        );
      } else {
        console.error(message);
      }
      process.exitCode = 1;
    }
  };

program
  .command('build')
  .alias('b')
  .description(t('cli.docs.command.build'))
  .option('-r, --root <dir>', t('cli.docs.option.root'))
  .option('-d, --docs <dir>', t('cli.docs.option.docs'))
  .option('-l, --lang <locale>', t('cli.docs.option.lang'), 'en-US')
  .option('-j, --json', t('cli.docs.option.json'))
  .option('-R, --readmes', t('cli.docs.option.withReadmes'))
  .option('-o, --only <list>', t('cli.docs.option.only'))
  .option('-t, --template <file>', t('cli.docs.option.template'))
  .option('-p, --page-template <file>', t('cli.docs.option.pageTemplate'))
  .option('-n, --dry-run', t('cli.docs.option.dryRun'))
  .allowExcessArguments(false)
  .action(
    execute(async (options) => {
      await runDocsCommand({
        ...options,
        command: 'build',
        withReadmes: Boolean(options.readmes),
      });
    }),
  );

program
  .command('readme')
  .alias('r')
  .description(t('cli.docs.command.readme'))
  .option('-r, --root <dir>', t('cli.docs.option.root'))
  .option('-l, --lang <locale>', t('cli.docs.option.lang'), 'en-US')
  .option('-j, --json', t('cli.docs.option.json'))
  .option('-c, --component <name>', t('cli.docs.option.component'))
  .option('-m, --meta <file>', t('cli.docs.option.meta'))
  .option('-o, --only <list>', t('cli.docs.option.only'))
  .option('-t, --template <file>', t('cli.docs.option.template'))
  .option('-n, --dry-run', t('cli.docs.option.dryRun'))
  .allowExcessArguments(false)
  .action(
    execute(async (options) => {
      await runDocsCommand({ ...options, command: 'readme', standalone: true });
    }),
  );

program
  .command('check')
  .alias('c')
  .description(t('cli.docs.command.check'))
  .option('-r, --root <dir>', t('cli.docs.option.root'))
  .option('-d, --docs <dir>', t('cli.docs.option.docs'))
  .option('-l, --lang <locale>', t('cli.docs.option.lang'), 'en-US')
  .option('-j, --json', t('cli.docs.option.json'))
  .option('-R, --readmes', t('cli.docs.option.readmes'))
  .option('-s, --standalone', t('cli.docs.option.standalone'))
  .option('-c, --component <name>', t('cli.docs.option.component'))
  .option('-m, --meta <file>', t('cli.docs.option.meta'))
  .option('-o, --only <list>', t('cli.docs.option.only'))
  .option('-t, --template <file>', t('cli.docs.option.template'))
  .option('-p, --page-template <file>', t('cli.docs.option.pageTemplate'))
  .allowExcessArguments(false)
  .action(
    execute(async (options) => {
      await runDocsCommand({
        ...options,
        command: 'check',
        checkReadmes: Boolean(options.readmes),
      });
    }),
  );

program
  .command('translate')
  .alias('t')
  .description(t('cli.docs.command.translate'))
  .option('-r, --root <dir>', t('cli.docs.option.root'))
  .option('-d, --docs <dir>', t('cli.docs.option.docs'))
  .option('-l, --lang <locale>', t('cli.docs.option.lang'), 'en-US')
  .option('-j, --json', t('cli.docs.option.json'))
  .option('-o, --only <list>', t('cli.docs.option.only'))
  .allowExcessArguments(false)
  .action(
    execute(async (options) => {
      await runTranslate(options);
    }),
  );

await program.parseAsync(['node', 'uilo-press', ...normalizeCliArgv(argv)]);

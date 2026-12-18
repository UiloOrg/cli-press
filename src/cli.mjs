#!/usr/bin/env node
import { readFileSync } from 'node:fs';

import { Command } from 'commander';

import { runDocsCommand } from './generate.mjs';
import { createDocsCli } from './i18n.mjs';
import { runTranslate } from './translate.mjs';

const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
const argv = process.argv.slice(2);
const { i18n } = createDocsCli(argv);
const t = (key, params) => i18n.format(key, params);

const program = new Command();

program
  .name('uilo-docs')
  .description(t('cli.docs.commandDescription'))
  .version(pkg.version)
  .option('-r, --root <dir>', t('cli.docs.option.root'))
  .option('-d, --docs <dir>', t('cli.docs.option.docs'))
  .option('-l, --lang <locale>', t('cli.docs.option.lang'), 'en-US')
  .option('-j, --json', t('cli.docs.option.json'))
  .option('-w, --with-readmes', t('cli.docs.option.withReadmes'));

const mergeOptions = (options) => ({ ...program.opts(), ...options });
const execute =
  (handler) =>
  async (...args) => {
    try {
      await handler(...args);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      if (argv.includes('--json')) {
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
  .command('readme')
  .alias('r')
  .description(t('cli.docs.command.readme'))
  .option('-c, --component <name>', t('cli.docs.option.component'))
  .option('-s, --standalone', t('cli.docs.option.standalone'))
  .option('-m, --meta <file>', t('cli.docs.option.meta'))
  .option('-o, --only <list>', t('cli.docs.option.only'))
  .option('-t, --template <file>', t('cli.docs.option.template'))
  .option('-p, --page-template <file>', t('cli.docs.option.pageTemplate'))
  .option('-n, --dry-run', t('cli.docs.option.dryRun'))
  .action(
    execute(async (options) => {
      await runDocsCommand({ ...mergeOptions(options), command: 'readme' });
    }),
  );

program
  .command('check')
  .alias('c')
  .description(t('cli.docs.command.check'))
  .option('-R, --readmes', t('cli.docs.option.readmes'))
  .option('-o, --only <list>', t('cli.docs.option.only'))
  .action(
    execute(async (options) => {
      await runDocsCommand({
        ...mergeOptions(options),
        command: 'check',
        checkReadmes: options.readmes,
      });
    }),
  );

program
  .command('translate')
  .alias('t')
  .description(t('cli.docs.command.translate'))
  .option('-o, --only <list>', t('cli.docs.option.only'))
  .action(
    execute(async (options) => {
      await runTranslate(mergeOptions(options));
    }),
  );

program.option('-s, --standalone', t('cli.docs.option.standalone'));
program.option('-c, --component <name>', t('cli.docs.option.component'));
program.option('-o, --only <list>', t('cli.docs.option.only'));
program.option('-t, --template <file>', t('cli.docs.option.template'));
program.option('-p, --page-template <file>', t('cli.docs.option.pageTemplate'));
program.option('-n, --dry-run', t('cli.docs.option.dryRun'));

program.action(
  execute(async (options) => {
    await runDocsCommand({ ...mergeOptions(options), command: '' });
  }),
);

await program.parseAsync();

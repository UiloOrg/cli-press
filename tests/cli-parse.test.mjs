import assert from 'node:assert/strict';
import test from 'node:test';

import { parseCliCommands } from '../src/cli-parse.mjs';

test('parseCliCommands 解析根选项并跳过隐藏命令', () => {
  const source = `
    import { Command } from 'commander';
    const program = new Command();
    program.name('demo').option('--root <dir>', 'Target directory');
    program
      .command('check', { isDefault: true })
      .description('Run checks')
      .option('--only <facets>', 'Facets')
      .action(() => {});
    program.command('legacy', { hidden: true }).description('Old').action(() => {});
    program.command('internal', { noHelp: true }).description('Hidden').action(() => {});
  `;
  const commands = parseCliCommands(source, { file: 'cli.mjs' });
  assert.deepEqual(
    commands.map((command) => command.name),
    ['demo', 'check'],
  );
  assert.equal(commands[0].options[0].name, '--root');
  assert.equal(commands[1].options[0].name, '--only');
});

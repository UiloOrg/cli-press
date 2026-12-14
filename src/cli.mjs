#!/usr/bin/env node
const argv = process.argv.slice(2);
const command = argv[0];

if (command === 'translate') {
  await import('./translate.mjs');
} else {
  const { runDocsCli } = await import('./generate.mjs');
  await runDocsCli(argv);
}

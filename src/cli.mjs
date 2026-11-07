#!/usr/bin/env node
const command = process.argv[2];

if (command === 'translate') {
  await import('./translate.mjs');
} else {
  await import('./generate.mjs');
}

import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const cli = join(dirname(fileURLToPath(import.meta.url)), '..', 'src', 'cli.mjs');
const generate = join(dirname(fileURLToPath(import.meta.url)), '..', 'src', 'generate.mjs');
const tempRoot = () => mkdtemp(join(tmpdir(), 'uilo-press-translate-'));

const writeLibraryPackage = async (dir) => {
  await mkdir(join(dir, 'lib'), { recursive: true });
  await mkdir(join(dir, 'content'), { recursive: true });
  await mkdir(join(dir, 'docs', 'i18n'), { recursive: true });
  await writeFile(
    join(dir, 'package.json'),
    JSON.stringify({
      name: '@uilo/kit-alpha',
      version: '0.1.0',
      repository: 'https://github.com/UiloOrg/kit-alpha.git',
    }),
  );
  await writeFile(
    join(dir, 'lib', 'index.ts'),
    `/**\n * 问候。\n */\nexport const greet = (name: string) => name;\n`,
  );
  await writeFile(join(dir, 'content', 'zh-CN.md'), '中文说明。\n');
  await writeFile(join(dir, 'content', 'en-US.md'), 'English intro.\n');
  await writeFile(join(dir, 'docs', 'i18n', 'zh-CN.json'), '{}\n');
  await writeFile(
    join(dir, 'uilo.config.mjs'),
    `export default {
  docs: {
    package: {
      kind: 'library',
      name: 'alpha',
      slug: 'kit-alpha',
      input: {
        entry: 'lib/index.ts',
        source: 'lib/**/*.ts',
        i18n: 'docs/i18n/{locale}.json',
      },
    },
  },
};
`,
  );
};

const setupSite = async (root) => {
  await mkdir(join(root, 'modules'), { recursive: true });
  const pkg = join(root, 'modules', 'alpha');
  await writeLibraryPackage(pkg);
  await writeFile(
    join(root, 'uilo.config.mjs'),
    `export default {
  docs: {
    site: {
      siteId: 'kit',
      input: { entries: [{ dir: 'modules/alpha', group: 'tools' }] },
      output: { root: 'site', missing: 'reports/missing.json' },
    },
  },
};
`,
  );
  return pkg;
};

test('check fails on missing translations and translate writes configured i18n and missing paths', async (t) => {
  const root = await tempRoot();
  t.after(() => rm(root, { recursive: true, force: true }));
  const pkg = await setupSite(root);

  execFileSync('node', [generate, '--root', root]);
  const missing = JSON.parse(await readFile(join(root, 'site', 'reports', 'missing.json'), 'utf8'));
  assert.match(missing.components[0].dir, /modules\/alpha/);
  assert.throws(
    () => execFileSync('node', [generate, '--root', root, '--check'], { stdio: 'pipe' }),
    /missing English copy/,
  );

  const translator = join(root, 'translator.mjs');
  await writeFile(
    translator,
    `let input = '';
process.stdin.on('data', (chunk) => (input += chunk));
process.stdin.on('end', () => {
  const payload = JSON.parse(input);
  const translations = Object.fromEntries(
    payload.entries.map((item) => [item.key, 'EN:' + item.source]),
  );
  process.stdout.write(JSON.stringify({ translations }));
});
`,
  );
  execFileSync('node', [cli, '--root', root, 'translate'], {
    env: {
      ...process.env,
      UILO_DOC_TRANSLATOR: `node ${JSON.stringify(translator)}`,
    },
  });
  const en = JSON.parse(await readFile(join(pkg, 'docs', 'i18n', 'en-US.json'), 'utf8'));
  assert.equal(en['api.greet'], 'EN:问候。');
  await assert.rejects(() => readFile(join(pkg, 'src', 'i18n', 'en-US.json'), 'utf8'));

  execFileSync('node', [generate, '--root', root, '--check']);

  assert.throws(
    () =>
      execFileSync('node', [cli, '--root', root, 'translate', '--only', 'missing-entry'], {
        env: { ...process.env, UILO_DOC_TRANSLATOR: `node ${JSON.stringify(translator)}` },
        stdio: 'pipe',
      }),
    /--only did not match any entries/,
  );
});

test('translate times out a hanging translator and does not overwrite existing valid JSON', async (t) => {
  const root = await tempRoot();
  t.after(() => rm(root, { recursive: true, force: true }));
  const pkg = await setupSite(root);
  await writeFile(join(pkg, 'docs', 'i18n', 'en-US.json'), '{"existing":"ok"}\n');
  await writeFile(join(pkg, 'docs', 'i18n', 'zh-CN.json'), JSON.stringify({ 'api.greet': '问候' }));
  execFileSync('node', [generate, '--root', root]);
  assert.throws(
    () =>
      execFileSync('node', [cli, '--root', root, 'translate'], {
        env: {
          ...process.env,
          UILO_DOC_TRANSLATOR: 'node -e "setTimeout(() => {}, 500)"',
          UILO_DOC_TRANSLATOR_TIMEOUT: '50',
        },
        stdio: 'pipe',
      }),
    /timed out/,
  );
  assert.equal(
    await readFile(join(pkg, 'docs', 'i18n', 'en-US.json'), 'utf8'),
    '{"existing":"ok"}\n',
  );
});

test('check renders page and README templates and catches missing variables', async (t) => {
  const root = await tempRoot();
  t.after(() => rm(root, { recursive: true, force: true }));
  await mkdir(join(root, 'content'), { recursive: true });
  await mkdir(join(root, 'templates'), { recursive: true });
  await writeFile(
    join(root, 'package.json'),
    JSON.stringify({
      name: '@uilo/guide-demo',
      repository: 'https://github.com/UiloOrg/guide-demo.git',
    }),
  );
  await writeFile(join(root, 'content', 'zh-CN.md'), '指南正文。\n');
  await writeFile(join(root, 'content', 'en-US.md'), 'Guide body.\n');
  await writeFile(join(root, 'templates', 'page.ejs'), '# <%= missingVariable %>\n');
  await writeFile(
    join(root, 'uilo.config.mjs'),
    `export default {
  docs: {
    package: {
      kind: 'guide',
      name: 'Guide',
      slug: 'guide',
      input: { templates: { page: 'templates/page.ejs' } },
    },
  },
};
`,
  );
  assert.throws(
    () =>
      execFileSync('node', [generate, '--root', root, '--standalone', '--dry-run'], {
        stdio: 'pipe',
      }),
    /missingVariable is not defined/,
  );
  await writeFile(join(root, 'templates', 'page.ejs'), '# <%= title %>\n\n<%- content %>\n');
  execFileSync('node', [generate, '--root', root, '--standalone', '--dry-run']);
});

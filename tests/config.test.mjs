import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const cli = join(dirname(fileURLToPath(import.meta.url)), '..', 'src', 'cli.mjs');
const CONFIG_FILE = 'uilo.config.mjs';

const tempRoot = () => mkdtemp(join(tmpdir(), 'uilo-press-config-'));

const writePackage = async (root, extra = {}) => {
  await mkdir(join(root, 'src'), { recursive: true });
  await mkdir(join(root, 'content'), { recursive: true });
  const packageName = extra.name ?? '@uilo/cli-demo';
  const repository =
    typeof extra.pkg?.repository === 'object' && extra.pkg.repository
      ? extra.pkg.repository
      : {
          type: 'git',
          url:
            extra.pkg?.repository ??
            `https://github.com/UiloOrg/${String(packageName).replace(/^@[^/]+\//, '')}.git`,
        };
  await writeFile(
    join(root, 'package.json'),
    JSON.stringify({
      name: packageName,
      version: '0.1.0',
      ...extra.pkg,
      repository,
    }),
  );
  await writeFile(
    join(root, 'content', 'zh-CN.md'),
    extra.zh ?? '# 演示\n\n这是一个演示包。\n\n## 使用\n\n```ts\nimport demo from "demo";\n```\n',
  );
  await writeFile(
    join(root, 'content', 'en-US.md'),
    extra.en ??
      '# Demo\n\nThis is a demo package.\n\n## Usage\n\n```ts\nimport demo from "demo";\n```\n',
  );
  return root;
};

const run = (args, cwd) =>
  execFileSync('node', [cli, ...args], { cwd, stdio: 'pipe', encoding: 'utf8' });

test('configured CLI package renders commands and uses an EJS README template', async (t) => {
  const root = await tempRoot();
  t.after(() => rm(root, { recursive: true, force: true }));
  await writePackage(root, { name: '@uilo/cli-create' });
  await mkdir(join(root, 'templates'), { recursive: true });
  await writeFile(
    join(root, CONFIG_FILE),
    `export default {
      docs: {
        package: {
          kind: 'cli',
          name: 'uilo-create',
          siteId: 'cli',
          sitePath: 'cli/create',
          commands: [
            {
              name: 'create',
              summary: '创建应用。',
              usage: 'uilo-create <name>',
              args: [{ name: 'name', required: true, description: '应用名称' }],
              options: [{ name: '--template', default: 'vue', description: '模板' }],
            },
          ],
          input: { templates: { readme: 'templates/readme.ejs' } },
        },
      },
    };
`,
  );
  await writeFile(
    join(root, 'templates', 'readme.ejs'),
    '# TEMPLATE <%= title %>\n\n<%- languageSwitch %>\n\n<%- install %>\n\n<%- commands %>\n\n<%- content %>\n\n<%- docsUrl %>\n',
  );

  run(['readme'], root);

  const readme = await readFile(join(root, 'README.md'), 'utf8');
  assert.match(readme, /# TEMPLATE uilo-create/);
  assert.match(readme, /## Commands/);
  assert.match(readme, /### `create`/);
  assert.match(readme, /uilo-create <name>/);
  assert.match(readme, /--template/);
  assert.match(readme, /https:\/\/uiloorg\.github\.io\/cli\/cli\/create/);
});

test('generated README is validated and rejects a custom template without language switch', async (t) => {
  const root = await tempRoot();
  t.after(() => rm(root, { recursive: true, force: true }));
  await writePackage(root, { name: '@uilo/cli-demo' });
  await mkdir(join(root, 'templates'), { recursive: true });
  await writeFile(
    join(root, CONFIG_FILE),
    `export default {
      docs: {
        package: {
          kind: 'cli',
          name: 'uilo-demo',
          siteId: 'cli',
          sitePath: 'cli/demo',
          input: { templates: { readme: 'templates/readme.ejs' } },
        },
      },
    };
`,
  );
  await writeFile(join(root, 'templates', 'readme.ejs'), '# <%= title %>\n\n<%- content %>\n');
  assert.throws(() => run(['readme'], root), /缺少语言切换链接/);
});

test('site config aggregates a library package and writes routes + manifest', async (t) => {
  const root = await tempRoot();
  t.after(() => rm(root, { recursive: true, force: true }));
  const pkg = join(root, 'packages', 'demo');
  await writePackage(pkg, { name: '@uilo/platform-demo' });
  await writeFile(
    join(pkg, 'src', 'index.ts'),
    `/** 演示函数。 */
export const demo = (value: string): string => value;
`,
  );
  await writeFile(
    join(pkg, CONFIG_FILE),
    `export default {
      docs: {
        package: {
          kind: 'library',
          name: '@uilo/platform-demo',
          slug: 'demo',
          siteId: 'platform',
          sitePath: 'libs/demo',
        },
      },
    };
`,
  );
  await writeFile(
    join(root, CONFIG_FILE),
    `export default {
      docs: {
        site: {
          siteId: 'platform',
          input: { entries: [{ dir: 'packages/*', group: 'libraries' }] },
          output: { root: 'docs' },
          routes: { library: 'libs' },
          categories: { libraries: { label: { 'zh-CN': '库', 'en-US': 'Libraries' } } },
          plugins: [
            {
              name: 'extra',
              async render(ctx) {
                ctx.writePage('extra.md', '# Extra\\n');
                ctx.addSidebar('en-US', { text: 'Extra', items: [{ text: 'Extra', link: '/extra' }] });
              },
            },
          ],
        },
      },
    };
`,
  );

  run([], root);

  const page = await readFile(join(root, 'docs', 'libs', 'demo.md'), 'utf8');
  assert.match(page, /platform-demo/);
  assert.match(page, /demo\(value: string\): string/);
  assert.match(page, /## Install/);

  const zh = await readFile(join(root, 'docs', 'zh-CN', 'libs', 'demo.md'), 'utf8');
  assert.match(zh, /演示函数/);

  const sidebar = JSON.parse(
    await readFile(join(root, 'docs', '.vitepress', 'sidebar.json'), 'utf8'),
  );
  assert.ok(
    sidebar['zh-CN'].some((group) => group.items.some((item) => item.link === '/zh-CN/libs/demo')),
  );
  assert.ok(
    sidebar['en-US'].some((group) => group.items.some((item) => item.link === '/libs/demo')),
  );
  assert.ok(sidebar['en-US'].some((group) => group.items.some((item) => item.link === '/extra')));
  assert.match(await readFile(join(root, 'docs', 'extra.md'), 'utf8'), /# Extra/);

  const manifest = JSON.parse(
    await readFile(join(root, 'docs', '.uilo-docs', 'manifest.json'), 'utf8'),
  );
  assert.equal(manifest.siteId, 'platform');
  assert.equal(manifest.entries[0].slug, 'demo');
  assert.ok(manifest.pages.some((item) => item.file === 'libs/demo.md'));
});

test('check reports hand-written README and passes after readme generation', async (t) => {
  const root = await tempRoot();
  t.after(() => rm(root, { recursive: true, force: true }));
  await writePackage(root, { name: '@uilo/platform-demo' });
  await writeFile(
    join(root, CONFIG_FILE),
    `export default {
      docs: {
        package: {
          kind: 'library',
          name: '@uilo/platform-demo',
          slug: 'demo',
          siteId: 'platform',
          sitePath: 'libs/demo',
        },
      },
    };
`,
  );
  await writeFile(join(root, 'README.md'), '# hand written\n');
  await writeFile(join(root, 'README.zh-CN.md'), '# 手写\n');

  assert.throws(() => run(['check', '--readmes'], root), /Documentation check failed/);
  assert.throws(() => run(['check', '--readmes', '--lang', 'zh-CN'], root), /校验失败/);

  run(['readme'], root);
  run(['check', '--readmes'], root);

  const readme = await readFile(join(root, 'README.md'), 'utf8');
  assert.doesNotMatch(readme, /Auto-generated/);
  assert.match(readme, /https:\/\/uiloorg\.github\.io\/platform\/libs\/demo/);
});

test('site config aggregates component packages with explicit kind', async (t) => {
  const root = await tempRoot();
  t.after(() => rm(root, { recursive: true, force: true }));
  const dir = join(root, 'packages', 'basic', 'demo');
  await mkdir(join(dir, 'src'), { recursive: true });
  await mkdir(join(dir, 'examples'), { recursive: true });
  await writeFile(
    join(dir, 'package.json'),
    JSON.stringify({
      name: '@uilo/kit-demo',
      repository: 'https://github.com/UiloOrg/kit-demo.git',
    }),
  );
  await writeFile(
    join(dir, 'src', 'meta.ts'),
    `export const meta = {
  name: 'UDemo',
  category: 'basic',
  i18n: {
    'zh-CN': { title: '演示', description: '演示组件。' },
    'en-US': { title: 'Demo', description: 'Demo component.' },
  },
} as const;
`,
  );
  await writeFile(
    join(dir, 'src', 'demo.types.ts'),
    `export interface Props {
  /** 是否禁用。 */
  disabled?: boolean;
}
`,
  );
  await writeFile(join(dir, 'examples', 'BasicDemo.vue'), '<template><div /></template>\n');
  await writeFile(
    join(dir, 'uilo.config.mjs'),
    `export default { docs: { package: { kind: 'component', name: 'UDemo', slug: 'demo', siteId: 'kit', sitePath: 'components/demo' } } };
`,
  );
  await writeFile(
    join(root, CONFIG_FILE),
    `export default {
      docs: {
        site: {
          siteId: 'kit',
          input: { entries: [{ dir: 'packages/basic/*', group: 'basic' }] },
          output: { root: 'docs' },
          routes: { component: 'components' },
        },
      },
    };
`,
  );

  run([], root);

  const page = await readFile(join(root, 'docs', 'components', 'demo.md'), 'utf8');
  assert.match(page, /UDemo/);
  assert.match(page, /disabled/);
  assert.match(page, /PropsTable/);
  const zh = await readFile(join(root, 'docs', 'zh-CN', 'components', 'demo.md'), 'utf8');
  assert.match(zh, /UDemo/);
});

test('standalone library without docs.package is rejected in config mode', async (t) => {
  const root = await tempRoot();
  t.after(() => rm(root, { recursive: true, force: true }));
  await writePackage(root);
  await writeFile(
    join(root, CONFIG_FILE),
    "export default { docs: { site: { siteId: 'platform', input: { entries: [{ dir: 'packages/*', group: 'libs' }] }, output: { root: 'docs' } } } };\n",
  );
  await mkdir(join(root, 'packages', 'demo'), { recursive: true });
  await writeFile(join(root, 'packages', 'demo', 'package.json'), JSON.stringify({ name: 'demo' }));

  assert.throws(() => run([], root), /Missing docs\.package configuration/);
  assert.throws(() => run(['--lang', 'zh-CN'], root), /缺少 docs\.package 配置/);
});

test('site config readmes generates README files for each entry', async (t) => {
  const root = await tempRoot();
  t.after(() => rm(root, { recursive: true, force: true }));
  const pkg = join(root, 'packages', 'demo');
  await writePackage(pkg, { name: '@uilo/platform-demo' });
  await writeFile(
    join(pkg, 'src', 'index.ts'),
    '/** 演示函数。 */\nexport const demo = (value: string): string => value;\n',
  );
  await writeFile(
    join(pkg, CONFIG_FILE),
    `export default {
      docs: {
        package: {
          kind: 'library',
          name: '@uilo/platform-demo',
          slug: 'demo',
          siteId: 'platform',
          sitePath: 'libs/demo',
        },
      },
    };
`,
  );
  await writeFile(
    join(root, CONFIG_FILE),
    `export default {
      docs: {
        site: {
          siteId: 'platform',
          readmes: true,
          input: { entries: [{ dir: 'packages/*', group: 'libraries' }] },
          output: { root: 'docs' },
          routes: { library: 'libs' },
          categories: { libraries: { label: { 'zh-CN': '库', 'en-US': 'Libraries' } } },
        },
      },
    };
`,
  );

  run([], root);
  assert.doesNotMatch(await readFile(join(pkg, 'README.md'), 'utf8'), /Auto-generated/);
  assert.doesNotMatch(await readFile(join(pkg, 'README.zh-CN.md'), 'utf8'), /自动生成/);

  await rm(join(pkg, 'README.md'));
  await rm(join(pkg, 'README.zh-CN.md'));
  run(['build', '--readmes'], root);
  assert.doesNotMatch(await readFile(join(pkg, 'README.md'), 'utf8'), /Auto-generated/);
});

test('CLI commands expose scoped options and reject unsupported flags', async (t) => {
  const root = await tempRoot();
  t.after(() => rm(root, { recursive: true, force: true }));

  const rootHelp = run(['--help'], root);
  assert.match(rootHelp, /build/);
  assert.match(rootHelp, /readme/);
  assert.doesNotMatch(rootHelp, /--readmes/);

  const buildHelp = run(['build', '--help'], root);
  assert.match(buildHelp, /-R, --readmes/);
  assert.doesNotMatch(buildHelp, /--standalone/);

  const readmeHelp = run(['readme', '--help'], root);
  assert.match(readmeHelp, /--component/);
  assert.match(readmeHelp, /--dry-run/);
  assert.doesNotMatch(readmeHelp, /--standalone|--page-template|--readmes/);

  assert.match(run(['-l', 'zh-CN', 'build', '--help'], root), /同时为聚合站点各条目生成 README/);
  assert.throws(
    () => run(['translate', '--template', 'missing.ejs'], root),
    /unknown option '--template'/,
  );
  assert.throws(() => run(['check', '--dry-run'], root), /unknown option '--dry-run'/);
});

# Uilo Press @uilo/cli-press

English | [简体中文](https://github.com/UiloOrg/cli-press/blob/main/README.zh-CN.md)

Generates component, library, CLI and guide docs from config, TSDoc and content sources, validating READMEs, templates and missing i18n.

**When to use**: Use to generate and validate component, library, CLI and guide docs for packages or sites, produce README files from config, and dispatch an external command to fill missing English i18n copy.

- Category: Docs Toolchain
- Repository: [UiloOrg/cli-press](https://github.com/UiloOrg/cli-press)
- Documentation: [uiloorg.github.io/cli/cli/cli-press](https://uiloorg.github.io/cli/cli/cli-press)

## Install

```bash
pnpm add @uilo/cli-press
```

## When to use and how it compares

- **Use when** docs must be generated from real source/TSDoc, aggregated across a repository layout, kept in sync with README and API tables, maintained in Chinese and English, and gated in CI for missing translations/examples/template errors.
- **Do not use when** you need a hand-written collaborative docs platform, an interactive component workbench, a TypeScript-only API site (use TypeDoc directly), or just a static site framework (use VitePress / Fumadocs / Docusaurus directly).

| Alternative                       | Focus                                              | Relationship to `@uilo/cli-press`                                                                                            |
| --------------------------------- | -------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| Storybook Autodocs                | Story-driven component workbench and live examples | Does not replace the workbench; this tool generates README/pages from package source, TSDoc and `content` and validates them |
| TypeDoc                           | TypeScript symbol API docs                         | This tool also covers SFC components, libraries, CLIs, guides, i18n and site artifacts; use TypeDoc for pure TS API sites    |
| VitePress / Fumadocs / Docusaurus | Static docs frameworks, themes and search          | This tool generates content, sidebar, manifest, missing reports and `llms.txt` for VitePress sites                           |
| Ruler / rulesync                  | Distribute rules into tool-native directories      | Complements rule-document building; this tool generates documentation and does not distribute it                             |

## Why use @uilo/cli-press

One tool covers both package READMEs and aggregated documentation sites, so docs follow source code and types instead of hand-written tables:

- **One config, many outputs**: a single `docs.package` produces README files, API tables, CLI references, examples and site pages.
- **Repository-architecture agnostic**: inputs and outputs are split by file role and accept files, directories, globs, `!` exclusions and locale maps; packages under `packages/*`, `modules/*` or mixed layouts only need path config changes.
- **Gaps stay visible**: Chinese metadata, API copy and i18n are the source; missing English goes to the `missing` report, and [`check`](#check) fails CI on missing translations, examples and template errors.
- **Docs come from real code**: components read SFC types and `withDefaults`; libraries read TSDoc and `.d.ts`/`.d.mts`; CLIs statically parse chained Commander definitions.
- **Extensible**: EJS README/page templates, a typed plugin context and validation hooks compose arbitrary directory layouts by input/output roles.

## Quick start

```bash
pnpm add -D @uilo/cli-press @uilo/config

# Single package: generate READMEs, then validate everything
pnpm exec uilo-press readme
pnpm exec uilo-press check --standalone --readmes

# Aggregated site: explicit build (or omit build); --dry-run validates without writing
pnpm exec uilo-press build
pnpm exec uilo-press build --dry-run
```

Put configuration under `docs` in `uilo.config.*` at the package or repository root. Its type is [`DocsConfig`](https://uiloorg.github.io/cli/packages/config#type-DocsConfig):

- `docs.package` ([`DocsPackageConfig`](https://uiloorg.github.io/cli/packages/config#type-DocsPackageConfig), optional): document kind, input/output roles and site metadata for the current package.
- `docs.site` ([`DocsSiteConfig`](https://uiloorg.github.io/cli/packages/config#type-DocsSiteConfig), optional): aggregator entry sources, artifact output paths, routes and extensions.

Config lookup only checks the `--root` directory itself (current directory by default) and does not search parent directories. Among files at that root, it picks the first of `uilo.config.ts` > `uilo.config.mjs` > `uilo.config.js` > `uilo.config.json`.

### Minimal runnable project

The minimal config only requires `kind`, but the generator still needs the documentation sources for that kind. This component package can generate docs and pass validation:

```text
demo/
├── package.json
├── uilo.config.ts
├── src/
│   ├── meta.ts
│   ├── demo.types.ts
│   └── i18n/
│       ├── zh-CN.json
│       └── en-US.json
├── examples/
│   └── BasicDemo.vue
└── content/
    ├── zh-CN.md
    └── en-US.md
```

```ts
// uilo.config.ts
import { defineUiloConfig } from '@uilo/config/docs';

export default defineUiloConfig({
  docs: {
    package: {
      kind: 'component',
      name: 'UDemo',
      slug: 'demo',
      siteId: 'kit',
      sitePath: 'components/demo',
    },
  },
});
```

```ts
// src/meta.ts
export const meta = {
  name: 'UDemo',
  category: 'basic',
  i18n: {
    'zh-CN': { title: 'Demo', description: 'Demo component.' },
    'en-US': { title: 'Demo', description: 'Demo component.' },
  },
} as const;

// src/demo.types.ts
export interface Props {
  /** Whether disabled. */
  disabled?: boolean;
}
```

```json
// src/i18n/zh-CN.json
{ "examples.BasicDemo": "Basic usage" }

// src/i18n/en-US.json
{ "examples.BasicDemo": "Basic usage", "props.disabled": "Whether disabled." }
```

Place an example template in `examples/BasicDemo.vue` and prose in `content/zh-CN.md` and `content/en-US.md`; then run the `readme` and `check` commands above inside `demo/`. Required inputs for other kinds are listed under [Document kinds](#document-kinds).

### Aggregated site

Add `docs.site` at the repository root; every entry package keeps its own `package.json` and `docs.package`:

```ts
export default defineUiloConfig({
  docs: {
    site: {
      siteId: 'kit',
      input: {
        entries: [
          { dir: '.', group: 'cli' },
          { dir: 'packages/*', group: 'ui' },
        ],
      },
      output: { root: 'docs' },
    },
  },
});
```

Run `pnpm exec uilo-press build` (the default command, so `build` may be omitted) to generate site pages, the sidebar, manifest and missing report. Add `--readmes` or set `docs.site.readmes: true` to also write per-package READMEs.

## Configuration

### Package: `docs.package`

Common top-level fields of `docs.package` ([`DocsPackageConfig`](https://uiloorg.github.io/cli/packages/config#type-DocsPackageConfig)):

| Field                             | Purpose                                                                                     | Default / required                                                                                                                |
| --------------------------------- | ------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| `kind`                            | Document kind: `component` / `library` / `cli` / `guide`                                    | Required                                                                                                                          |
| `name` / `slug`                   | Display name and URL slug                                                                   | Derived from the package name                                                                                                     |
| `repository`                      | Real repository URL used for source links and README language switching                     | Falls back to `package.json` `repository` (including `directory`) or git remote of the package directory; fails when unresolvable |
| `siteId` / `sitePath`             | Docs site ownership and site path; `sitePath` must start with the route prefix for its kind | Optional; used for README links and cross-site checks                                                                             |
| `title` / `summary` / `whenToUse` | Localized title, summary and usage guidance for pages and README                            | Title and summary fall back to `meta` / `i18n`; `whenToUse` is config-only                                                        |
| `category`                        | Localized category label                                                                    | Optional                                                                                                                          |
| `examplesOrder` / `flushExamples` | Example ordering and flush line-break control                                               | Optional                                                                                                                          |
| `readmeApi`                       | API reference presentation in README: `inline` (default) or `collapsible`                   | Optional; `collapsible` wraps API in `<details>`                                                                                  |
| `readmeBanner`                    | README top banner image config                                                              | Optional                                                                                                                          |
| `commands`                        | Static CLI command, argument, option and example declarations (`kind: 'cli'`)               | Falls back to statically parsing chained Commander source                                                                         |
| `input` / `output`                | Role-based overrides for doc inputs and README outputs                                      | See below                                                                                                                         |

`docs.package.input` ([`DocsPackageInput`](https://uiloorg.github.io/cli/packages/config#type-DocsPackageInput)) roles and defaults:

| Field         | Purpose                                                                   | Default                                                   |
| ------------- | ------------------------------------------------------------------------- | --------------------------------------------------------- |
| `root`        | Base directory for other inputs                                           | Package directory                                         |
| `packageJson` | `package.json`, single file                                               | Package directory or `root`                               |
| `meta`        | Metadata, single file (`.ts` / `.json`)                                   | `src/meta.ts`, `meta.json`, then `package.json`           |
| `entry`       | API / CLI entry, single file                                              | Derived from `exports` / `bin` or `src/index.*`           |
| `cli`         | CLI entries; multiple matches merge commands and reject duplicates        | Falls back to `entry` / `bin`                             |
| `source`      | API / component / TSDoc source                                            | Source files under `src/**/*`                             |
| `types`       | Type declarations, priority over `source`                                 | Optional                                                  |
| `examples`    | Example source; suffix convention or locale map                           | `examples/*.vue`                                          |
| `gallery`     | Overview gallery examples, one Vue file per locale                        | `gallery/GalleryDemo*.vue`                                |
| `content`     | Prose content; files concatenate in order, first paragraph is description | `content/{locale}.md`                                     |
| `i18n`        | Component/library translation JSON; merged in order                       | `src/i18n/{locale}.json`                                  |
| `cliLocales`  | CLI catalog JSON; merged in order                                         | `locales/{locale}.json` (legacy `cli.i18n.dir` respected) |
| `templates`   | `readme` / `page` EJS templates (non-component pages)                     | Optional                                                  |

`docs.package.output` ([`DocsPackageOutput`](https://uiloorg.github.io/cli/packages/config#type-DocsPackageOutput)) controls README output:

| Field    | Purpose                                                              | Default                         |
| -------- | -------------------------------------------------------------------- | ------------------------------- |
| `root`   | Base directory for README output                                     | Package directory               |
| `readme` | Locale map (string paths) or a string template containing `{locale}` | `README.md` / `README.zh-CN.md` |

### Path and multi-file rules

[`PathPattern`](https://uiloorg.github.io/cli/packages/config#type-PathPattern) is a string or string array used as a file/directory/glob path or `!pattern` exclusion; relative paths resolve against the relevant `root`:

```ts
source: ['lib/**/*.ts', '!lib/**/*.test.ts'];
```

- Explicit roles fail when unmatched; single-file roles (`packageJson`, `meta`, `entry`, templates) fail with candidate paths when multiple files match.
- Directories expand recursively for file roles; `entries.dir` matches directories.
- Localized roles accept `{locale}` placeholders or `{ 'zh-CN': ..., 'en-US': ... }` maps; `examples` / `gallery` also keep locale suffixes.
- `i18n` and `cliLocales` may temporarily omit one locale so [`translate`](#translate) can fill it; other explicit roles may not.
- Content files concatenate in match order; i18n / CLI catalogs shallow-merge in order (later files override duplicate keys).

### Site: `docs.site`

Site config declares entry sources and separate artifact paths without assuming `packages/<group>/<member>` hierarchy:

```ts
docs: {
  site: {
    siteId: 'kit',
    routes: { component: 'components', library: 'libs', cli: 'cli', guide: 'guide' },
    input: {
      root: 'workspace',
      entries: [
        {
          dir: ['packages/*', '!packages/internal'],
          group: 'ui',
          ignore: 'packages/legacy/**',
        },
      ],
    },
    output: {
      root: 'site/content/docs',
      pages: '.',
      sidebar: 'site/.vitepress/sidebar.json',
      manifest: 'site/.uilo-docs/manifest.json',
      missing: 'site/.uilo-docs/i18n-missing.json',
    },
  },
}
```

`docs.site.input` ([`DocsSiteInput`](https://uiloorg.github.io/cli/packages/config#type-DocsSiteInput)):

| Field              | Purpose                                                                              | Default   |
| ------------------ | ------------------------------------------------------------------------------------ | --------- |
| `root`             | Base directory for entry paths                                                       | Site root |
| `entries[].dir`    | Package directory or glob; loads matched package roots only, no automatic child scan | Required  |
| `entries[].group`  | Group identifier / category key                                                      | Required  |
| `entries[].ignore` | Excluded path or glob for this entry                                                 | —         |

`docs.site.output` ([`DocsSiteOutput`](https://uiloorg.github.io/cli/packages/config#type-DocsSiteOutput)):

| Field      | Purpose                                        | Default                           |
| ---------- | ---------------------------------------------- | --------------------------------- |
| `root`     | Output root; `--docs` can override             | `../docs`                         |
| `pages`    | Generated page directory                       | `{root}`                          |
| `sidebar`  | Sidebar file                                   | `{root}/.vitepress/sidebar.json`  |
| `nav`      | Top navigation output (site config + `addNav`) | `{root}/.vitepress/nav.json`      |
| `manifest` | Manifest file                                  | `{root}/.uilo-docs/manifest.json` |
| `missing`  | i18n missing report                            | `{root}/i18n-missing.json`        |
| `llms`     | LLM documentation index (`llms.txt`)           | `{root}/public/llms.txt`          |
| `llmsFull` | LLM full documentation (`llms-full.txt`)       | `{root}/public/llms-full.txt`     |

- Each entry still needs its own `package.json` and `docs.package` in `uilo.config.*`; `entries[].ignore` and `docs.site.ignore` accept paths or globs.
- `docs.site.readmes: true` is equivalent to `--readmes` for site builds.
- Relative output paths resolve against `output.root` and support `{root}` placeholders; example and theme imports in pages are computed relative to the real output location.
- `docs.site.nav` is appended per locale to `output.nav` (plugin `addNav` items follow it); `docs.site.sidebar` recursively merges into `output.sidebar` (arrays append, objects merge).
- `docs.site.llms.sections` adds localized link groups (for example agent entry points) to the top of `llms.txt` and `llms-full.txt` per locale; a `url` starting with `/` resolves to an absolute site URL for the current locale, other URLs are kept as-is.
- `docs.site.templates.overview` / `theme` override the EJS templates for overview and theme pages; paths are relative to the repository root, see [EJS templates](#ejs-templates).
- Site generation checks slug uniqueness and aborts with the conflicting entries. See [`DocsSiteConfig`](https://uiloorg.github.io/cli/packages/config#type-DocsSiteConfig) for `siteId`, `routes`, `categories`, `overview`, `areas`, `plugins` and other fields.

## Document kinds

| Kind        | Inputs                                                     | Output                                                       |
| ----------- | ---------------------------------------------------------- | ------------------------------------------------------------ |
| `component` | `meta`, SFC types and `withDefaults`, examples, content    | Props/Emits/Slots/Expose tables and page                     |
| `library`   | Entry TSDoc, `.d.ts` / `.d.mts`, examples, content         | Functions/types/variables/classes API and page               |
| `cli`       | Static Commander chain parsing, or `docs.package.commands` | Commands, aliases, arguments, options, defaults and examples |
| `guide`     | Bilingual `content` and titles                             | Guide page without API source requirement                    |

Commander parsing supports only a static chained subset (`program.command/.option/.requiredOption/.argument(s)/.alias/.description`, etc.); declare dynamic `.addCommand`, `.aliases([...])` or variable arguments via `docs.package.commands`. Commands declared with `{ hidden: true }` or `{ noHelp: true }` are skipped and not documented. `commands` entries use [`CliCommandDoc`](https://uiloorg.github.io/cli/packages/config#type-CliCommandDoc):

```ts
docs: {
  package: {
    kind: 'cli',
    commands: [
      {
        name: 'build',
        aliases: ['b'],
        summary: { 'zh-CN': 'Build the app', 'en-US': 'Build the app' },
        usage: 'uilo build <dir>',
        args: [{ name: 'dir', required: true, description: { 'zh-CN': 'App directory', 'en-US': 'App directory' } }],
        options: [
          {
            name: '--watch',
            alias: '-w',
            type: 'boolean',
            description: { 'zh-CN': 'Watch for changes', 'en-US': 'Watch for changes' },
          },
        ],
        examples: [
          {
            key: 'basic',
            title: { 'zh-CN': 'Basic build', 'en-US': 'Basic build' },
            code: 'uilo build ./app',
          },
        ],
      },
    ],
  },
}
```

## Commands and common options

| Scenario        | Command                                     | Programmatic API | Scope and outputs                                                                                              |
| --------------- | ------------------------------------------- | ---------------- | -------------------------------------------------------------------------------------------------------------- |
| Aggregated site | `uilo-press build` (`build` can be omitted) | `buildSite`      | Writes pages/sidebar/manifest/missing from `docs.site`; writes READMEs with `--readmes` or `docs.site.readmes` |
| Package README  | `uilo-press readme`                         | `buildReadme`    | Only the current package at `--root`; ignores site `entries`; writes README files only, never site pages       |
| Validation      | `uilo-press check`                          | `checkDocs`      | Validates entries/config/missing translations/templates without writing; `--readmes` also validates READMEs    |
| Missing copy    | `uilo-press translate`                      | —                | Fills missing English fields in translation JSON only; never rewrites prose or README files                    |
| Language audit  | `uilo-press check-language`                 | —                | Scans docs, examples, i18n and TSDoc for source-language residue; never writes                                 |

- Aliases: `build`/`b`, `readme`/`r`, `check`/`c`, `translate`/`t`, `check-language`/`l`. Each command accepts only its own options; options may appear before or after the command, and `build` is the default command.
- Common options: `--root <dir>` is the repository or package root (default current directory); `--docs <dir>` overrides the site/documentation root (`docs.site.output.root` and the missing-report base) without changing README paths; `--lang <locale>` only controls CLI messages (docs always generate `en-US` and `zh-CN`); `--json` emits one JSON line per log (including errors): `level` / `code` / `message` / `data`.
- `build` options: `--readmes` also generates READMEs for aggregated entries; `--only <a,b>` rewrites only selected entry pages and READMEs without trimming global sidebar/manifest/missing report; `--template` / `--page-template` override README / non-component page templates; `--dry-run` runs the read-only `check` flow (with `--readmes` it also validates READMEs) and writes nothing, for previews and CI.
- `readme` options: `--component <name>` limits to one component, `--meta <file>` sets metadata, `--only <a,b>` filters entries, `--template` overrides the README template; `--dry-run` validates without writing. It never generates site pages.
- `check` options: `--readmes` additionally checks language switches, source-language residue and cross-site links; `--standalone` validates only the package at root; `--component` / `--meta` / `--only` narrow scope; `--template` / `--page-template` validate template rendering.
- `translate` options: `--docs` locates the missing report and `--only` filters entries; it only writes translation JSON and never changes prose or README files.
- `check-language` options: `--root`, `--lang` (target locale, default `en-US`), `--target-locale`, `--source-locale`, `--skip`, and `--json`; it never writes files and exits `1` when residue is found.
- To also generate READMEs for every entry during site builds, use `uilo-press build --readmes` or configure `docs.site.readmes: true`; do not run `readme` at the repository root as a substitute for site generation.
- Legacy forms still work: bare `uilo-press --standalone` and `readme --standalone` run single-package README generation; `--with-readmes` / `-w` still alias `build --readmes`; `--component` is only for `readme` / `check`, and partial site updates use `--only`.

## EJS templates

Set `readme` or `page` under `docs.package.input.templates`, or override with `--template` / `--page-template`. Context variables:

| Variable                        | Purpose                                  |
| ------------------------------- | ---------------------------------------- |
| `entry`                         | Current component/entry object           |
| `locale`                        | Current locale                           |
| `title` / `description`         | Title and description                    |
| `content`                       | Prose content                            |
| `examples` / `api` / `commands` | Example, API and command blocks          |
| `install` / `languageSwitch`    | Install command and language switch link |
| `banner` / `docsUrl` / `repo`   | Banner, docs URL and repository URL      |
| `text`                          | Built-in text bundle                     |

`<%= %>` escapes; use `<%- %>` for Markdown:

```ejs
# <%= title %>

<%- install %>

<%- content %>
```

Templates must stay inside the repository; `check` renders them with the documented context and fails on syntax errors or missing variables.

Site-level templates are configured through `docs.site.templates` (paths relative to the repository root):

- `overview`: overrides overview pages (including area overviews). Context: `locale`, `route`, `style` (`list` / `gallery`), `scope`, `title`, `intro`, `components`, `extras`, `entries`, `content` (default rendered result), `text`; use `<%- content %>` to keep default content.
- `theme`: overrides theme pages with the overview fields plus `theme`, `lead` and `sections`; `title` / `overview` are the current theme values and `content` is the default theme page.
- `check` compiles site templates to validate syntax; runtime rendering errors abort generation.

## Translation

`uilo-press translate` only fills missing English i18n / CLI metadata; it never rewrites `content/en-US.md` or regenerates README files:

- Reads `docs.site.output.missing` (defaults to `docs/i18n-missing.json` without a site); entries include the actual package directory.
- Set `UILO_DOC_TRANSLATOR` to an executable command; stdin receives JSON:

```json
{
  "locale": "en-US",
  "component": "button",
  "packageName": "@uilo/button",
  "entries": [{ "key": "props.disabled", "source": "Whether disabled." }]
}
```

- stdout must return `{"translations":{"props.disabled":"Whether disabled."}}`.
- Per-command timeout uses `UILO_DOC_TRANSLATOR_TIMEOUT` (default 120000ms); output is capped at 5MB and timeouts or non-zero exit abort.
- Results merge into the unique default-locale target of `docs.package.input.i18n` (default `src/i18n/en-US.json`); invalid existing JSON fails without overwriting, and writes are atomic via temp files.
- When `UILO_DOC_TRANSLATOR` is unset, it only prints the pending count and command usage, writes nothing and exits successfully.
- `--only` filters entries; `--json` outputs structured logs. Author `content/en-US.md` prose separately.

Minimal translator example:

```js
// scripts/translate.mjs
let stdin = '';
for await (const chunk of process.stdin) stdin += chunk;
const request = JSON.parse(stdin);
const translations = Object.fromEntries(
  request.entries.map((entry) => [entry.key, `[en] ${entry.source}`]),
);
process.stdout.write(JSON.stringify({ translations }));
```

```bash
UILO_DOC_TRANSLATOR='node scripts/translate.mjs' pnpm exec uilo-press translate
```

## Plugins

Site-specific pages and artifacts plug in through `docs.site.plugins`; official plugins live in [`@uilo/cli-docs-plugins`](https://uiloorg.github.io/cli/packages/cli-docs-plugins):

```ts
import { defineUiloConfig } from '@uilo/config/docs';
import { changelog, playground, reports } from '@uilo/cli-docs-plugins';

export default defineUiloConfig({
  docs: {
    site: {
      siteId: 'cli',
      input: { entries: [{ dir: '.', group: 'cli' }] },
      output: { root: 'docs' },
      plugins: [
        changelog({ basePath: 'changelog' }),
        reports({ dataDir: 'docs/public/reports/data' }),
        playground({ output: '.vitepress/playground/meta.ts' }),
      ],
    },
  },
});
```

Plugins consume only `ctx.entries` and explicit options and never scan sources themselves; the core does not depend on business packages. The plugin context [`DocsPluginContext`](https://uiloorg.github.io/cli/cli/cli-press#type-DocsPluginContext) routes all output through the core writer: `writePage` / `emitFile` append under `docs.site.output.pages`, `addSidebar` merges into `docs.site.output.sidebar`, `addNav` writes `docs.site.output.nav` (emitted when items exist, for site navigation config to merge), and `diagnostics` participate in `check` failures. Minimal custom plugin:

```ts
import { definePlugin } from '@uilo/cli-press';

export const examplePlugin = definePlugin({
  name: 'examples',
  order: 50,
  async render(ctx) {
    for (const entry of ctx.entries) {
      if (entry.kind !== 'component') continue;
      ctx.writePage(`examples/${entry.slug}.md`, `# ${entry.name}\n`);
      ctx.addSidebar('en-US', {
        text: 'Examples',
        items: [{ text: entry.name, link: `/examples/${entry.slug}` }],
      });
    }
  },
  validate(ctx) {
    if (!ctx.entries.length) ctx.diagnostics.push('No entries found.');
  },
});
```

Hooks run by `order`, then `name`: `beforeCollect` → collect `entries` → `afterCollect` → core page rendering → `render` → writing outputs → `afterRender`; `check` calls `validate`. Hooks may return `void` or `Promise<void>`.

## CI gate

```bash
# Build and validate (real build, writes files)
pnpm exec uilo-press build --readmes
pnpm exec uilo-press check --readmes

# Read-only preflight (no writes) for PRs or release gates
pnpm exec uilo-press check --readmes
pnpm exec uilo-press build --dry-run

# Single package
pnpm exec uilo-press check --standalone --readmes

# Source-language residue audit (read-only)
pnpm exec uilo-press check-language --root . --json
```

`check` exits `1` on failure; with `--json` every log line (including errors) is parseable JSON. Site builds also write `public/llms.txt` and `public/llms-full.txt` so agents can discover documentation entry points quickly.

## Validation, cleanup and outputs

- Site artifacts go to separate `pages` / `sidebar` / `manifest` / `missing` paths plus `public/llms.txt` / `public/llms-full.txt`; `check` and `--dry-run` write nothing; package READMEs go to `docs.package.output.readme`.
- Generation only removes pages recorded in the previous `manifest`; it never recursively deletes route directories, preserving hand-written files and other generated pages under `--only`.
- `check` validates kinds, paired `content`, English examples, unique slugs, sitePath vs routes, missing i18n, template rendering and configured path/glob resolution; `--readmes` also checks language switches, source-language residue and cross-site links; non-source locale content and generated READMEs reject residue and full-width punctuation during generation; content checks reject concatenated duplicate headings (such as `### Foo### Foo`) and references to the removed legacy shared-rule entry path.
- README links inside the site become absolute docs URLs based on `siteId`; site pages keep base-relative paths.
- Generated files must not be edited; every README comes from [`uilo-press readme`](#readme) or site generation (`build --readmes` / `docs.site.readmes`).
- CLI exits `0` on success and `1` on config, validation, generation or translator command failures; errors go to stderr (one JSON error line with `--json`).

## Programmatic API

The `@uilo/cli-press` package root exports only stable entry points; internal parser/configuration helpers are not public API:

```ts
import { buildReadme, buildSite, checkDocs, definePlugin } from '@uilo/cli-press';

const result = await buildReadme({ root: '/path/to/package' });
// { command: 'readme', entries: 1, outputDir: '...', siteId?: '...', readmes: ['README...'] }
```

- `buildSite(options?)`: builds the site from `docs.site`; options match [`DocsBuildOptions`](https://uiloorg.github.io/cli/cli/cli-press#type-DocsBuildOptions) (`withReadmes`, `only`, `dryRun`, `docs`, etc.).
- `buildReadme(options?)`: generates README files for the package at root (forces standalone mode) without site pages.
- `checkDocs(options?)`: runs the same read-only validation as `uilo-press check`; `checkReadmes: true` also validates READMEs; throws on failure.
- All three return [`DocsBuildResult`](https://uiloorg.github.io/cli/cli/cli-press#type-DocsBuildResult): `command`, `entries`, `outputDir`, `siteId?`, and `readmes` (absolute paths written by this run).
- `definePlugin(plugin)`: returns the same plugin object while preserving inference; hook context is typed as [`DocsPluginContext`](https://uiloorg.github.io/cli/cli/cli-press#type-DocsPluginContext), with no `ctx: unknown`.

See the generated API reference at the end of this page for full signatures, field descriptions and plugin context types.

## FAQ and troubleshooting

- **`check` reports missing `content` or English copy**: components and guides require paired `zh-CN` / `en-US`; add `content/{zh-CN,en-US}.md`, or use `translate` for i18n metadata only (not prose).
- **Duplicate slug or invalid `sitePath`**: slugs must be unique within a site; `sitePath` must start with its route (for example `components/...` or `cli/...`).
- **Missing template variables or template outside repo**: EJS templates only access the documented context and must live inside the repository root; verify `--template` / `--page-template` paths.
- **`--dry-run` vs `--only`**: `--dry-run` validates without writing; `--only` rewrites only selected entries and does not trim global sidebar / manifest / missing artifacts.
- **Generated pages or READMEs missing**: run `build --readmes` (or set `docs.site.readmes: true`); never edit generated outputs, fix sources/config and regenerate.
- **Need an LLM endpoint for a site**: site builds write `docs/public/llms.txt` and `docs/public/llms-full.txt`; customize paths with `docs.site.output.llms` / `docs.site.output.llmsFull`.

## Conventions

- Component examples pair `<ExampleKey>.vue` with `<ExampleKey>.en-US.vue`; Chinese examples without English fail. Localized `examples` maps are read from their paths.
- Parser or renderer changes need tests covering standalone, configured aggregation, CLI, templates, translation and custom input/output paths.

## Commands

### `uilo-press`

Uilo Press documentation build, validation and translation

**Usage**: `uilo-press [command] [options]`

### `build`

Build site documentation

**Usage**: `uilo-press build [options]`

**Aliases**: `b`

| Options               | Type    | Default | Description                                             |
| --------------------- | ------- | ------- | ------------------------------------------------------- |
| `-r, --root`          | string  | —       | Repository or package root                              |
| `-d, --docs`          | string  | —       | Site or documentation root                              |
| `-l, --lang`          | string  | `en-US` | CLI message language                                    |
| `-j, --json`          | boolean | —       | Structured output                                       |
| `-R, --readmes`       | boolean | —       | Also generate README for each aggregated entry          |
| `-o, --only`          | string  | —       | Only process the given entries (comma separated)        |
| `-t, --template`      | string  | —       | README EJS template                                     |
| `-p, --page-template` | string  | —       | Page EJS template                                       |
| `-n, --dry-run`       | boolean | —       | Check only, do not write files (build / README preview) |

### `readme`

Generate README for the current package

**Usage**: `uilo-press readme [options]`

**Aliases**: `r`

| Options           | Type    | Default | Description                                             |
| ----------------- | ------- | ------- | ------------------------------------------------------- |
| `-r, --root`      | string  | —       | Repository or package root                              |
| `-l, --lang`      | string  | `en-US` | CLI message language                                    |
| `-j, --json`      | boolean | —       | Structured output                                       |
| `-c, --component` | string  | —       | Select one component                                    |
| `-m, --meta`      | string  | —       | Component metadata path (overrides discovery)           |
| `-o, --only`      | string  | —       | Only process the given entries (comma separated)        |
| `-t, --template`  | string  | —       | README EJS template                                     |
| `-n, --dry-run`   | boolean | —       | Check only, do not write files (build / README preview) |

### `check`

Validate configuration, content and generated output

**Usage**: `uilo-press check [options]`

**Aliases**: `c`

| Options               | Type    | Default | Description                                         |
| --------------------- | ------- | ------- | --------------------------------------------------- |
| `-r, --root`          | string  | —       | Repository or package root                          |
| `-d, --docs`          | string  | —       | Site or documentation root                          |
| `-l, --lang`          | string  | `en-US` | CLI message language                                |
| `-j, --json`          | boolean | —       | Structured output                                   |
| `-R, --readmes`       | boolean | —       | Also validate generated README files                |
| `-s, --standalone`    | boolean | —       | Validate only the package at root (standalone mode) |
| `-c, --component`     | string  | —       | Select one component                                |
| `-m, --meta`          | string  | —       | Component metadata path (overrides discovery)       |
| `-o, --only`          | string  | —       | Only process the given entries (comma separated)    |
| `-t, --template`      | string  | —       | README EJS template                                 |
| `-p, --page-template` | string  | —       | Page EJS template                                   |

### `translate`

Translate only missing entries

**Usage**: `uilo-press translate [options]`

**Aliases**: `t`

| Options      | Type    | Default | Description                                      |
| ------------ | ------- | ------- | ------------------------------------------------ |
| `-r, --root` | string  | —       | Repository or package root                       |
| `-d, --docs` | string  | —       | Site or documentation root                       |
| `-l, --lang` | string  | `en-US` | CLI message language                             |
| `-j, --json` | boolean | —       | Structured output                                |
| `-o, --only` | string  | —       | Only process the given entries (comma separated) |

### `check-language`

Check documentation for source-language residue

**Usage**: `uilo-press check-language [options]`

**Aliases**: `l`

| Options           | Type    | Default | Description                                          |
| ----------------- | ------- | ------- | ---------------------------------------------------- |
| `-r, --root`      | string  | —       | Repository or package root                           |
| `-l, --lang`      | string  | `en-US` | CLI message language                                 |
| `-j, --json`      | boolean | —       | Structured output                                    |
| `--target-locale` | string  | —       | Target locale to check (default en-US)               |
| `--source-locale` | string  | —       | Source locale to detect (default zh-CN)              |
| `--skip`          | string  | —       | Additional directory names to skip (comma separated) |

<details>
<summary>API reference (expand)</summary>

## API

### Functions

#### `definePlugin`

```ts
definePlugin<T extends DocsPlugin>(plugin: T): T
```

Define a docs plugin while preserving type inference.

| Parameter | Type | Default | Description        |
| --------- | ---- | ------- | ------------------ |
| `plugin`  | `T`  | —       | Plugin definition. |

**Returns**: `T` — The plugin object unchanged.

#### `buildSite`

```ts
buildSite(options?: DocsBuildOptions): Promise<DocsBuildResult>
```

Build the aggregated documentation site from `docs.site`.

| Parameter  | Type               | Default | Description    |
| ---------- | ------------------ | ------- | -------------- |
| `options?` | `DocsBuildOptions` | —       | Build options. |

**Returns**: `Promise<DocsBuildResult>` — Build result.

#### `buildReadme`

```ts
buildReadme(options?: DocsBuildOptions): Promise<DocsBuildResult>
```

Generate README files for the package at root in standalone mode; site pages are not generated.

| Parameter  | Type               | Default | Description    |
| ---------- | ------------------ | ------- | -------------- |
| `options?` | `DocsBuildOptions` | —       | Build options. |

**Returns**: `Promise<DocsBuildResult>` — Build result.

#### `checkDocs`

```ts
checkDocs(options?: DocsBuildOptions): Promise<DocsBuildResult>
```

Validate config, entries, missing translations, templates and generated files without writing.

| Parameter  | Type               | Default | Description         |
| ---------- | ------------------ | ------- | ------------------- |
| `options?` | `DocsBuildOptions` | —       | Validation options. |

**Returns**: `Promise<DocsBuildResult>` — Validation result.

#### `scanDocsLanguage`

```ts
scanDocsLanguage(root?: string, options?: DocsLanguageScanOptions): DocsLanguageScanResult
```

Scan target-locale docs for source-language residue.

| Parameter  | Type                      | Default | Description                                           |
| ---------- | ------------------------- | ------- | ----------------------------------------------------- |
| `root?`    | `string`                  | —       | Scan root, defaults to the current working directory. |
| `options?` | `DocsLanguageScanOptions` | —       | Scan options.                                         |

**Returns**: `DocsLanguageScanResult` — Scan result.

### Type definitions

#### `DocsBuildOptions`

Options for building docs.

| Field           | Type      | Default | Description                                                                              |
| --------------- | --------- | ------- | ---------------------------------------------------------------------------------------- |
| `root?`         | `string`  | `—`     | Repository or package root, defaults to the current working directory.                   |
| `docs?`         | `string`  | `—`     | Site output root overriding `docs.site.output.root`.                                     |
| `standalone?`   | `boolean` | `—`     | Only process the package at root, ignoring aggregated site entries.                      |
| `component?`    | `string`  | `—`     | Limit to one component: validate only it, or build only its README.                      |
| `meta?`         | `string`  | `—`     | Metadata file path, only valid with `standalone` or `component`.                         |
| `only?`         | `string`  | `—`     | Comma-separated entry filter; site builds only rewrite selected entry pages and READMEs. |
| `template?`     | `string`  | `—`     | README EJS template path overriding configured templates.                                |
| `pageTemplate?` | `string`  | `—`     | Non-component page EJS template path overriding configured templates.                    |
| `checkReadmes?` | `boolean` | `—`     | Also validate generated README files during checks.                                      |
| `withReadmes?`  | `boolean` | `—`     | Also generate READMEs for aggregated entries during site builds.                         |
| `dryRun?`       | `boolean` | `—`     | Run the validation flow without writing any files.                                       |

#### `DocsBuildResult`

Result of a build or validation run.

| Field       | Type                            | Default | Description                                                                                                     |
| ----------- | ------------------------------- | ------- | --------------------------------------------------------------------------------------------------------------- |
| `command`   | `'site' \| 'readme' \| 'check'` | `—`     | Executed mode.                                                                                                  |
| `entries`   | `number`                        | `—`     | Number of processed entries.                                                                                    |
| `outputDir` | `string`                        | `—`     | Resolved output root: the site output root for site builds/checks, or the package root for package README runs. |
| `siteId?`   | `DocSiteId`                     | `—`     | Site identifier when configured.                                                                                |
| `readmes`   | `string[]`                      | `—`     | Absolute paths of README files written by this run.                                                             |

#### `DocsPluginMeta`

Component metadata summary exposed to plugins.

| Field    | Type            | Default | Description      |
| -------- | --------------- | ------- | ---------------- |
| `name?`  | `string`        | `—`     | Component name.  |
| `title?` | `LocalizedText` | `—`     | Localized title. |

#### `DocsPluginProp`

Prop summary exposed to plugins.

| Field          | Type     | Default | Description         |
| -------------- | -------- | ------- | ------------------- |
| `name`         | `string` | `—`     | Prop name.          |
| `type?`        | `string` | `—`     | Type text.          |
| `default?`     | `string` | `—`     | Default value text. |
| `description?` | `string` | `—`     | Description text.   |

#### `DocsPluginEntry`

Entry summary exposed to plugins.

| Field          | Type               | Default | Description                               |
| -------------- | ------------------ | ------- | ----------------------------------------- |
| `dir`          | `string`           | `—`     | Absolute package directory.               |
| `slug`         | `string`           | `—`     | URL slug.                                 |
| `name`         | `string`           | `—`     | Display name.                             |
| `kind`         | `DocKind`          | `—`     | Documentation kind.                       |
| `packageName?` | `string`           | `—`     | Original package name.                    |
| `group?`       | `string`           | `—`     | Site group key.                           |
| `title?`       | `LocalizedText`    | `—`     | Localized title.                          |
| `meta?`        | `DocsPluginMeta`   | `—`     | Component metadata for component entries. |
| `props?`       | `DocsPluginProp[]` | `—`     | Parsed props for component entries.       |

#### `DocsPluginPage`

Page or file emitted by a plugin.

| Field     | Type     | Default | Description                                       |
| --------- | -------- | ------- | ------------------------------------------------- |
| `file`    | `string` | `—`     | Output path relative to `docs.site.output.pages`. |
| `content` | `string` | `—`     | UTF-8 file content.                               |

#### `DocsSidebarItem`

Sidebar item.

| Field  | Type     | Default | Description   |
| ------ | -------- | ------- | ------------- |
| `text` | `string` | `—`     | Display text. |
| `link` | `string` | `—`     | Link URL.     |

#### `DocsSidebarGroup`

Sidebar group.

| Field   | Type                | Default | Description         |
| ------- | ------------------- | ------- | ------------------- |
| `text`  | `string`            | `—`     | Group label.        |
| `items` | `DocsSidebarItem[]` | `—`     | Items in the group. |

#### `DocsNavItem`

Navigation bar item.

| Field  | Type     | Default | Description   |
| ------ | -------- | ------- | ------------- |
| `text` | `string` | `—`     | Display text. |
| `link` | `string` | `—`     | Link URL.     |

#### `DocsPluginContext`

Plugin context passed to plugin hooks by the generator.

| Field            | Type                                                | Default | Description                                                           |
| ---------------- | --------------------------------------------------- | ------- | --------------------------------------------------------------------- |
| `root`           | `string`                                            | `—`     | Repository root.                                                      |
| `docsDir`        | `string`                                            | `—`     | Plugin output root.                                                   |
| `siteId?`        | `DocSiteId`                                         | `—`     | Site identifier.                                                      |
| `locales`        | `string[]`                                          | `—`     | Generated locales.                                                    |
| `entries`        | `DocsPluginEntry[]`                                 | `—`     | Collected site entries or filtered entries for validation.            |
| `only`           | `Set<string> \| null`                               | `—`     | `--only` filter set, or `null` when disabled.                         |
| `siteConfig?`    | `DocsSiteConfig`                                    | `—`     | Site configuration.                                                   |
| `packageConfig?` | `DocsPackageConfig`                                 | `—`     | Current package configuration.                                        |
| `pages`          | `DocsPluginPage[]`                                  | `—`     | Pages queued for writing; not written in check/dry-run.               |
| `files`          | `DocsPluginPage[]`                                  | `—`     | Non-page files queued for writing.                                    |
| `sidebar`        | `Record<string, DocsSidebarGroup[]>`                | `—`     | Sidebar groups keyed by locale.                                       |
| `nav`            | `Record<string, DocsNavItem[]>`                     | `—`     | Navigation items keyed by locale, written to `docs.site.output.nav`.  |
| `diagnostics`    | `string[]`                                          | `—`     | Validation diagnostics causing check/validate failure when non-empty. |
| `siteUrl`        | `(path: string, locale?: string) => string`         | `—`     | Build an absolute documentation URL for a site path.                  |
| `writePage`      | `(file: string, content: string) => void`           | `—`     | Queue a page for the core writer.                                     |
| `emitFile`       | `(file: string, content: string) => void`           | `—`     | Queue a non-page file for the core writer.                            |
| `addSidebar`     | `(locale: string, group: DocsSidebarGroup) => void` | `—`     | Append a sidebar group for a locale.                                  |
| `addNav`         | `(locale: string, item: DocsNavItem) => void`       | `—`     | Append a navigation item for a locale.                                |

#### `DocsPlugin`

Plugin for the docs generator.

| Field            | Type                    | Default | Description                                                  |
| ---------------- | ----------------------- | ------- | ------------------------------------------------------------ |
| `name`           | `string`                | `—`     | Plugin name used for ordering and diagnostics.               |
| `order?`         | `number`                | `—`     | Execution order; lower runs first, defaults to 100.          |
| `beforeCollect?` | `Promise<void> \| void` | `—`     | Hook before collecting entries.                              |
| `afterCollect?`  | `Promise<void> \| void` | `—`     | Hook after collecting entries.                               |
| `render?`        | `Promise<void> \| void` | `—`     | Render hook for queuing pages, files, sidebar and nav items. |
| `afterRender?`   | `Promise<void> \| void` | `—`     | Hook after rendering and writing outputs.                    |
| `validate?`      | `Promise<void> \| void` | `—`     | Validation hook appending errors to `ctx.diagnostics`.       |

#### `DocsLanguageIssue`

Source-language residue issue found in target-language docs.

| Field     | Type     | Default | Description                                                  |
| --------- | -------- | ------- | ------------------------------------------------------------ |
| `file`    | `string` | `—`     | File path relative to the scan root.                         |
| `label`   | `string` | `—`     | Residue location label (field, file name, key or TSDoc tag). |
| `residue` | `string` | `—`     | Formatted residue lines.                                     |

#### `DocsLanguageCounts`

Scan counts by documentation source type.

| Field         | Type     | Default | Description                                      |
| ------------- | -------- | ------- | ------------------------------------------------ |
| `packageJson` | `number` | `—`     | Number of package descriptions checked.          |
| `readme`      | `number` | `—`     | Number of READMEs checked.                       |
| `content`     | `number` | `—`     | Number of target-locale content sources checked. |
| `examples`    | `number` | `—`     | Number of target-locale examples checked.        |
| `i18n`        | `number` | `—`     | Number of target-locale locale packs checked.    |
| `tsdoc`       | `number` | `—`     | Number of English TSDoc segments checked.        |

#### `DocsLanguageScanOptions`

Options for scanning documentation language residue.

| Field           | Type                     | Default | Description                             |
| --------------- | ------------------------ | ------- | --------------------------------------- |
| `targetLocale?` | `string`                 | `—`     | Target locale, defaults to en-US.       |
| `sourceLocale?` | `string`                 | `—`     | Source locale, defaults to zh-CN.       |
| `skipDirs?`     | `Iterable<string>`       | `—`     | Additional directory names to skip.     |
| `patterns?`     | `Record<string, RegExp>` | `—`     | Residue patterns keyed by sourceLocale. |

#### `DocsLanguageScanResult`

Result of scanning documentation language residue.

| Field    | Type                  | Default | Description             |
| -------- | --------------------- | ------- | ----------------------- |
| `issues` | `DocsLanguageIssue[]` | `—`     | List of residue issues. |
| `counts` | `DocsLanguageCounts`  | `—`     | Scan counts.            |

</details>

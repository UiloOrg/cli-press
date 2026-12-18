# Docs Generator @uilo/cli-docs

English | [简体中文](https://github.com/UiloOrg/cli-docs/blob/main/README.zh-CN.md)

> Auto-generated. Edit `content/zh-CN.md` in this package, then run `pnpm docs:gen`.

Generates component, library, CLI and guide docs from config, TSDoc and content sources, validating READMEs, templates and missing i18n.

**When to use**：Use to generate and validate component, library, CLI and guide docs for packages or sites, produce README files from config, and dispatch an external command to fill missing English i18n copy.

- Category: Docs Toolchain
- Since: 0.3.5
- Repository: [UiloOrg/cli-docs](https://github.com/UiloOrg/cli-docs)
- Documentation: [uiloorg.github.io/cli/cli/cli-docs](https://uiloorg.github.io/cli/cli/cli-docs)

## Install

```bash
pnpm add @uilo/cli-docs
```

## Commands

### `uilo-docs`

Uilo documentation generator and i18n filling

**Usage**: `uilo-docs [options]`

| Options               | Type    | Default | Description                                      |
| --------------------- | ------- | ------- | ------------------------------------------------ |
| `-r, --root`          | string  | —       | Repository root                                  |
| `-d, --docs`          | string  | —       | Documentation output directory                   |
| `-l, --lang`          | string  | `en-US` | CLI message language                             |
| `-j, --json`          | boolean | —       | Structured output                                |
| `-w, --with-readmes`  | boolean | —       | Also generate README for each aggregated entry   |
| `-s, --standalone`    | boolean | —       | Standalone package mode                          |
| `-c, --component`     | string  | —       | Only process the given component                 |
| `-o, --only`          | string  | —       | Only process the given entries (comma separated) |
| `-t, --template`      | string  | —       | README EJS template                              |
| `-p, --page-template` | string  | —       | Page EJS template                                |
| `-n, --dry-run`       | boolean | —       | Check only, do not write files                   |

### `readme`

Generate pages and README files

**Usage**: `uilo-docs readme [options]`

**Aliases**: `r`

| Options               | Type    | Default | Description                                      |
| --------------------- | ------- | ------- | ------------------------------------------------ |
| `-c, --component`     | string  | —       | Only process the given component                 |
| `-s, --standalone`    | boolean | —       | Standalone package mode                          |
| `-m, --meta`          | string  | —       | Metadata file path                               |
| `-o, --only`          | string  | —       | Only process the given entries (comma separated) |
| `-t, --template`      | string  | —       | README EJS template                              |
| `-p, --page-template` | string  | —       | Page EJS template                                |
| `-n, --dry-run`       | boolean | —       | Check only, do not write files                   |

### `check`

Validate configuration, content and generated output

**Usage**: `uilo-docs check [options]`

**Aliases**: `c`

| Options         | Type    | Default | Description                                      |
| --------------- | ------- | ------- | ------------------------------------------------ |
| `-R, --readmes` | boolean | —       | Validate README files only                       |
| `-o, --only`    | string  | —       | Only process the given entries (comma separated) |

### `translate`

Translate only missing entries

**Usage**: `uilo-docs translate [options]`

**Aliases**: `t`

| Options      | Type   | Default | Description                                      |
| ------------ | ------ | ------- | ------------------------------------------------ |
| `-o, --only` | string | —       | Only process the given entries (comma separated) |

## Why use @uilo/cli-docs

- **One config, many outputs**: a single `docs.package` produces README files, API tables, CLI references, examples and site pages.
- **Repository-architecture agnostic**: inputs and outputs are split by file role and accept files, directories, globs, `!` exclusions and locale maps; packages under `packages/*`, `modules/*` or mixed layouts only need path config changes.
- **Gaps stay visible**: Chinese metadata, API copy and i18n are the source; missing English goes to the `missing` report, and [`check`](#check) fails CI on missing translations, examples and template errors.
- **Docs come from real code**: components read SFC types and `withDefaults`; libraries read TSDoc and `.d.ts`/`.d.mts`; CLIs statically parse chained Commander definitions.
- **Extensible**: EJS README/page templates and render/validation plugins compose arbitrary directory layouts by input/output roles.

## Quick start

```bash
pnpm add -D @uilo/cli-docs @uilo/config

# Single package: generate READMEs, then validate (including README checks)
pnpm exec uilo-docs readme --root . --standalone
pnpm exec uilo-docs check --root . --standalone --readmes

# Aggregated site: generate docs; --dry-run validates without writing
pnpm exec uilo-docs --root .
pnpm exec uilo-docs --root . --dry-run
```

Put configuration under `docs` in `uilo.config.*` (`.ts` / `.mjs` / `.js` / `.json`) at the package or repository root. Its type is [`DocsConfig`](https://uiloorg.github.io/cli/packages/config#type-DocsConfig):

- `docs.package` ([`DocsPackageConfig`](https://uiloorg.github.io/cli/packages/config#type-DocsPackageConfig), optional): document kind, input/output roles and site metadata for the current package.
- `docs.site` ([`DocsSiteConfig`](https://uiloorg.github.io/cli/packages/config#type-DocsSiteConfig), optional): aggregator entry sources, artifact output paths, routes and extensions.

See the config package type tables for every field and default: [`DocsConfig`](https://uiloorg.github.io/cli/packages/config#type-DocsConfig), [`DocsPackageConfig`](https://uiloorg.github.io/cli/packages/config#type-DocsPackageConfig) and [`DocsSiteConfig`](https://uiloorg.github.io/cli/packages/config#type-DocsSiteConfig). Use [`defineUiloConfig`](https://uiloorg.github.io/cli/packages/config#defineuiloconfig) from [`@uilo/config/docs`](https://uiloorg.github.io/cli/packages/config) for type inference:

```ts
import { defineUiloConfig } from '@uilo/config/docs';

export default defineUiloConfig({
  docs: {
    package: {
      kind: 'component',
      name: 'UButton',
      slug: 'button',
      siteId: 'kit',
      sitePath: 'components/button',
    },
  },
});
```

## Configuration

### Package: `docs.package`

A minimal config only needs `kind` and identity fields; other inputs use defaults. Override roles under `input` / `output` for other layouts:

```ts
docs: {
  package: {
    kind: 'library', // component | library | cli | guide
    name: '@uilo/kit-demo',
    slug: 'demo',
    input: {
      root: '.',
      entry: 'lib/index.ts',
      source: ['lib/**/*.ts', '!lib/**/*.test.ts'],
      types: 'lib/**/*.d.ts',
      examples: {
        'zh-CN': 'demos/zh/*.vue',
        'en-US': 'demos/en/*.vue',
      },
      content: {
        'zh-CN': 'docs/zh/**/*.md',
        'en-US': 'docs/en/**/*.md',
      },
      i18n: 'docs/i18n/{locale}.json',
    },
    output: {
      root: 'built/readmes',
      readme: {
        'en-US': 'README.md',
        'zh-CN': 'zh/README.{locale}.md',
      },
    },
  },
}
```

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

| Field      | Purpose                            | Default                           |
| ---------- | ---------------------------------- | --------------------------------- |
| `root`     | Output root; `--docs` can override | `../docs`                         |
| `pages`    | Generated page directory           | `{root}`                          |
| `sidebar`  | Sidebar file                       | `{root}/.vitepress/sidebar.json`  |
| `manifest` | Manifest file                      | `{root}/.uilo-docs/manifest.json` |
| `missing`  | i18n missing report                | `{root}/i18n-missing.json`        |

- Each entry still needs its own `package.json` and `docs.package` in `uilo.config.*`; `entries[].ignore` and `site.ignore` accept paths or globs.
- Relative output paths resolve against `output.root` and support `{root}` placeholders; example and theme imports in pages are computed relative to the real output location.
- Site generation checks slug uniqueness and aborts with the conflicting entries.

## Document kinds

| Kind        | Inputs                                                     | Output                                                       |
| ----------- | ---------------------------------------------------------- | ------------------------------------------------------------ |
| `component` | `meta`, SFC types and `withDefaults`, examples, content    | Props/Emits/Slots/Expose tables and page                     |
| `library`   | Entry TSDoc, `.d.ts` / `.d.mts`, examples, content         | Functions/types/variables/classes API and page               |
| `cli`       | Static Commander chain parsing, or `docs.package.commands` | Commands, aliases, arguments, options, defaults and examples |
| `guide`     | Bilingual `content` and titles                             | Guide page without API source requirement                    |

Commander parsing supports only a static chained subset (`program.command/.option/.requiredOption/.argument(s)/.alias/.description`, etc.); declare dynamic `.addCommand`, `.aliases([...])` or variable arguments via `docs.package.commands`.

## Commands and common options

- `--dry-run`: runs the same read-only validation as `check` and writes nothing; suitable for CI and pre-generation preview.
- `--json`: emits one JSON line per log (including errors): `level` / `code` / `message` / `data`.
- `--only <a,b>`: during site generation, rewrites only selected entry pages and READMEs without trimming global sidebar/manifest/missing report; [`check`](#check) and [`translate`](#translate) scope to selected entries.
- `--component <name>` with `readme` selects only that component; `--lang` only controls CLI message language while generated docs always include `en-US` and `zh-CN`.
- `--template` / `--page-template`: override README / non-component page EJS templates and apply the same path in generation and `check`.
- `check` validates entries, config, missing translations and template rendering by default; `check --readmes` additionally checks README markers, language switches and docs-site links.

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

## Translation

`uilo-docs translate` only fills missing English i18n / CLI metadata; it never rewrites `content/en-US.md` or regenerates README files:

- Reads `docs.site.output.missing` (defaults to `docs/i18n-missing.json` without a site); entries include the actual package directory.
- Set `UILO_DOC_TRANSLATOR` to an executable command; stdin receives JSON:

```json
{
  "locale": "en-US",
  "component": "button",
  "packageName": "@uilo/button",
  "entries": [{ "key": "props.disabled", "source": "是否禁用。" }]
}
```

- stdout must return `{"translations":{"props.disabled":"Whether disabled."}}`.
- Per-command timeout uses `UILO_DOC_TRANSLATOR_TIMEOUT` (default 120000ms); output is capped at 5MB and timeouts or non-zero exit abort.
- Results merge into the unique default-locale target of `docs.package.input.i18n` (default `src/i18n/en-US.json`); invalid existing JSON fails without overwriting, and writes are atomic via temp files.
- `--only` filters entries; `--json` outputs structured logs. Author `content/en-US.md` prose separately.

## Plugins

Site-specific pages are added through plugins; official plugins live in [`@uilo/cli-docs-plugins`](https://uiloorg.github.io/cli/packages/cli-docs-plugins):

```ts
import { changelog, reports } from '@uilo/cli-docs-plugins';

plugins: [changelog({ basePath: 'changelog' }), reports({ dataDir: 'docs/public/reports/data' })];
```

Plugins consume only `entries` and explicit options and never scan sources themselves; the core does not depend on business packages. Plugin output is written under `docs.site.output.pages`.

## Validation, cleanup and outputs

- Site artifacts go to separate `pages` / `sidebar` / `manifest` / `missing` paths; `--check` and `--dry-run` write nothing; package READMEs go to `docs.package.output.readme`.
- Generation only removes pages recorded in the previous `manifest`; it never recursively deletes route directories, preserving hand-written files and other generated pages under `--only`.
- `check` validates kinds, paired `content`, English examples, unique slugs, sitePath vs routes, missing i18n, template rendering and configured path/glob resolution; `--readmes` additionally checks README markers, language switches and cross-site links.
- README links inside the site become absolute docs URLs based on `siteId`; site pages keep base-relative paths.
- Generated files must not be edited; every README comes from [`uilo-docs readme`](#readme) or site generation (`--with-readmes` / `docs.site.readmes`).

## Conventions

- Component examples pair `<ExampleKey>.vue` with `<ExampleKey>.en-US.vue`; Chinese examples without English fail. Localized `examples` maps are read from their paths.
- Parser or renderer changes need tests covering standalone, configured aggregation, CLI, templates, translation and custom input/output paths.

## API

### Functions

#### `definePlugin`

```ts
definePlugin<T extends DocsPlugin>(plugin: T): T
```

Define a docs plugin.

| Parameter | Type | Default | Description     |
| --------- | ---- | ------- | --------------- |
| `plugin`  | `T`  | —       | Plugin options. |

**Returns**：`T`

#### `buildSite`

```ts
buildSite(options?: DocsBuildOptions): Promise<void>
```

Build site docs from config.

| Parameter  | Type               | Default | Description    |
| ---------- | ------------------ | ------- | -------------- |
| `options?` | `DocsBuildOptions` | —       | Build options. |

**Returns**：`Promise<void>`

#### `buildReadme`

```ts
buildReadme(options?: DocsBuildOptions): Promise<void>
```

Generate README files for the current package.

| Parameter  | Type               | Default | Description    |
| ---------- | ------------------ | ------- | -------------- |
| `options?` | `DocsBuildOptions` | —       | Build options. |

**Returns**：`Promise<void>`

#### `checkDocs`

```ts
checkDocs(options?: DocsBuildOptions): Promise<void>
```

Validate docs config and generated output.

| Parameter  | Type               | Default | Description    |
| ---------- | ------------------ | ------- | -------------- |
| `options?` | `DocsBuildOptions` | —       | Build options. |

**Returns**：`Promise<void>`

#### `runDocs`

```ts
runDocs(): Promise<void>
```

Run docs generation with the current config.

**Returns**：`Promise<void>`

#### `runDocsCli`

```ts
runDocsCli(argv?: string[]): Promise<void>
```

Parse and run CLI arguments.

| Parameter | Type       | Default | Description    |
| --------- | ---------- | ------- | -------------- |
| `argv?`   | `string[]` | —       | CLI arguments. |

**Returns**：`Promise<void>`

#### `runDocsCommand`

```ts
runDocsCommand(options?: DocsBuildOptions & { command?: string; checkReadmes?: boolean }): Promise<void>
```

Run a docs command.

| Parameter  | Type                                                              | Default | Description          |
| ---------- | ----------------------------------------------------------------- | ------- | -------------------- |
| `options?` | `DocsBuildOptions & { command?: string; checkReadmes?: boolean }` | —       | Options and command. |

**Returns**：`Promise<void>`

#### `configureDocs`

```ts
configureDocs(options?: DocsBuildOptions): void
```

Configure the docs generator.

| Parameter  | Type               | Default | Description    |
| ---------- | ------------------ | ------- | -------------- |
| `options?` | `DocsBuildOptions` | —       | Build options. |

**Returns**：`void`

#### `parseArgs`

```ts
parseArgs(argv: string[]): void
```

Parse CLI arguments.

| Parameter | Type       | Default | Description    |
| --------- | ---------- | ------- | -------------- |
| `argv`    | `string[]` | —       | CLI arguments. |

**Returns**：`void`

#### `createPluginContext`

```ts
createPluginContext(options: Record<string, unknown>): unknown
```

Create a plugin context.

| Parameter | Type                      | Default | Description      |
| --------- | ------------------------- | ------- | ---------------- |
| `options` | `Record<string, unknown>` | —       | Context options. |

**Returns**：`unknown`

#### `runPlugins`

```ts
runPlugins(plugins: DocsPlugin[], hook: keyof DocsPlugin, ctx: unknown): Promise<void>
```

Run plugin hooks.

| Parameter | Type               | Default | Description     |
| --------- | ------------------ | ------- | --------------- |
| `plugins` | `DocsPlugin[]`     | —       | Plugin list.    |
| `hook`    | `keyof DocsPlugin` | —       | Hook name.      |
| `ctx`     | `unknown`          | —       | Plugin context. |

**Returns**：`Promise<void>`

#### `writePluginOutputs`

```ts
writePluginOutputs(ctx: unknown): Promise<void>
```

Write plugin outputs.

| Parameter | Type      | Default | Description     |
| --------- | --------- | ------- | --------------- |
| `ctx`     | `unknown` | —       | Plugin context. |

**Returns**：`Promise<void>`

### Type definitions

#### `DocsBuildOptions`

Options for building docs.

| Field           | Type      | Default | Description                                   |
| --------------- | --------- | ------- | --------------------------------------------- |
| `root?`         | `string`  | `—`     | Repository root.                              |
| `docs?`         | `string`  | `—`     | Docs directory.                               |
| `standalone?`   | `boolean` | `—`     | Standalone package mode.                      |
| `component?`    | `string`  | `—`     | Only process the given component.             |
| `meta?`         | `string`  | `—`     | Metadata file path.                           |
| `only?`         | `string`  | `—`     | Only process specific entries.                |
| `template?`     | `string`  | `—`     | README EJS template path.                     |
| `pageTemplate?` | `string`  | `—`     | Page EJS template path.                       |
| `checkReadmes?` | `boolean` | `—`     | Only validate README files.                   |
| `withReadmes?`  | `boolean` | `—`     | Also generate READMEs for aggregated entries. |
| `json?`         | `boolean` | `—`     | Structured log output.                        |
| `dryRun?`       | `boolean` | `—`     | Check without writing files.                  |

#### `DocsPlugin`

Plugin for the docs generator.

| Field            | Type                    | Default | Description                     |
| ---------------- | ----------------------- | ------- | ------------------------------- |
| `name`           | `string`                | `—`     | Plugin name.                    |
| `order?`         | `number`                | `—`     | Execution order.                |
| `beforeCollect?` | `Promise<void> \| void` | `—`     | Hook before collecting entries. |
| `afterCollect?`  | `Promise<void> \| void` | `—`     | Hook after collecting entries.  |
| `render?`        | `Promise<void> \| void` | `—`     | Hook during rendering.          |
| `afterRender?`   | `Promise<void> \| void` | `—`     | Hook after rendering.           |
| `validate?`      | `Promise<void> \| void` | `—`     | Hook during validation.         |

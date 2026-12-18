# 文档生成器 @uilo/cli-docs

[English](https://github.com/UiloOrg/cli-docs/blob/main/README.md) | 简体中文

> 自动生成，请修改包内 `content/zh-CN.md` 后运行 `pnpm docs:gen`。

从配置、TSDoc 与内容源生成组件、函数库、CLI 和指南文档，校验 README、模板与 i18n 缺失。

**何时使用**：生成与校验包/站点的组件、函数库、CLI 与指南文档，按配置产出 README，并可调度外部命令补齐缺失英文 i18n 文案时使用。

- 分类：文档工具链
- 起始版本：0.3.5
- 仓库：[UiloOrg/cli-docs](https://github.com/UiloOrg/cli-docs)
- 文档：[uiloorg.github.io/cli/zh-CN/cli/cli-docs](https://uiloorg.github.io/cli/zh-CN/cli/cli-docs)

## 安装

```bash
pnpm add @uilo/cli-docs
```

## 命令

### `uilo-docs`

Uilo 文档生成与 i18n 补齐

**用法**：`uilo-docs [options]`

| 选项                  | 类型    | 默认值  | 说明                            |
| --------------------- | ------- | ------- | ------------------------------- |
| `-r, --root`          | string  | —       | 仓库根目录                      |
| `-d, --docs`          | string  | —       | 文档输出目录                    |
| `-l, --lang`          | string  | `en-US` | CLI 消息语言                    |
| `-j, --json`          | boolean | —       | 结构化输出                      |
| `-w, --with-readmes`  | boolean | —       | 同时为聚合站点各条目生成 README |
| `-s, --standalone`    | boolean | —       | 单包模式                        |
| `-c, --component`     | string  | —       | 只处理指定组件                  |
| `-o, --only`          | string  | —       | 只处理指定条目（逗号分隔）      |
| `-t, --template`      | string  | —       | README EJS 模板                 |
| `-p, --page-template` | string  | —       | 页面 EJS 模板                   |
| `-n, --dry-run`       | boolean | —       | 只检查不写盘                    |

### `readme`

生成页面与 README

**用法**：`uilo-docs readme [options]`

**简称**：`r`

| 选项                  | 类型    | 默认值 | 说明                       |
| --------------------- | ------- | ------ | -------------------------- |
| `-c, --component`     | string  | —      | 只处理指定组件             |
| `-s, --standalone`    | boolean | —      | 单包模式                   |
| `-m, --meta`          | string  | —      | 元数据文件路径             |
| `-o, --only`          | string  | —      | 只处理指定条目（逗号分隔） |
| `-t, --template`      | string  | —      | README EJS 模板            |
| `-p, --page-template` | string  | —      | 页面 EJS 模板              |
| `-n, --dry-run`       | boolean | —      | 只检查不写盘               |

### `check`

校验配置、内容与生成物

**用法**：`uilo-docs check [options]`

**简称**：`c`

| 选项            | 类型    | 默认值 | 说明                       |
| --------------- | ------- | ------ | -------------------------- |
| `-R, --readmes` | boolean | —      | 只校验 README              |
| `-o, --only`    | string  | —      | 只处理指定条目（逗号分隔） |

### `translate`

增量翻译缺失文案

**用法**：`uilo-docs translate [options]`

**简称**：`t`

| 选项         | 类型   | 默认值 | 说明                       |
| ------------ | ------ | ------ | -------------------------- |
| `-o, --only` | string | —      | 只处理指定条目（逗号分隔） |

## 为什么使用 @uilo/cli-docs

- **一份配置，多种产物**：同一份 `docs.package` 生成 README、API 表格、命令文档、示例与站点页面。
- **不绑定仓库架构**：输入输出按文件角色拆分，支持文件、目录、glob、`!` 排除与多语言映射；包放在 `packages/*`、`modules/*` 或混合布局都只需改路径配置。
- **缺失可追踪**：中文元数据、API 与 i18n 为源，英文缺失写入 `missing` 报告；[`check`](#check) 在 CI 中拦截漏译、漏示例和模板错误。
- **文档来自真实代码**：组件读取 SFC 类型与 `withDefaults`，函数库读取 TSDoc 与 `.d.ts`/`.d.mts`，CLI 静态解析 Commander 链式定义。
- **可扩展**：提供 EJS README / 页面模板与渲染、校验插件，按角色组合任意目录布局。

## 快速开始

```bash
pnpm add -D @uilo/cli-docs @uilo/config

# 单包：生成 README，再校验（含 README 检查）
pnpm exec uilo-docs readme --root . --standalone
pnpm exec uilo-docs check --root . --standalone --readmes

# 聚合站点：生成文档；--dry-run 只校验不写盘
pnpm exec uilo-docs --root .
pnpm exec uilo-docs --root . --dry-run
```

配置写在包或仓库根的 `uilo.config.*`（`.ts` / `.mjs` / `.js` / `.json`）的 `docs` 字段中，类型由 [`DocsConfig`](https://uiloorg.github.io/cli/zh-CN/packages/config#type-DocsConfig) 定义：

- `docs.package`（[`DocsPackageConfig`](https://uiloorg.github.io/cli/zh-CN/packages/config#type-DocsPackageConfig)，可选）：当前包的文档类型、输入输出角色与站点归属，用于 README 与站点条目。
- `docs.site`（[`DocsSiteConfig`](https://uiloorg.github.io/cli/zh-CN/packages/config#type-DocsSiteConfig)，可选）：聚合站点的输入条目来源、各产物输出路径、路由与扩展配置。

完整字段、默认值与类型引用见配置包的类型表格：[`DocsConfig`](https://uiloorg.github.io/cli/zh-CN/packages/config#type-DocsConfig)、[`DocsPackageConfig`](https://uiloorg.github.io/cli/zh-CN/packages/config#type-DocsPackageConfig)、[`DocsSiteConfig`](https://uiloorg.github.io/cli/zh-CN/packages/config#type-DocsSiteConfig)。使用 [`@uilo/config/docs`](https://uiloorg.github.io/cli/zh-CN/packages/config) 的 [`defineUiloConfig`](https://uiloorg.github.io/cli/zh-CN/packages/config#defineuiloconfig) 可获得类型提示：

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

## 配置方式

### 包：`docs.package`

最小配置只需 `kind` 与身份字段；其余输入角色按默认约定读取。需要适配其他目录结构时，通过 `input` / `output` 按角色覆盖：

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

`docs.package.input`（[`DocsPackageInput`](https://uiloorg.github.io/cli/zh-CN/packages/config#type-DocsPackageInput)）角色与默认值：

| 字段          | 说明                                         | 默认                                                |
| ------------- | -------------------------------------------- | --------------------------------------------------- |
| `root`        | 其它输入路径的基准目录                       | 包目录                                              |
| `packageJson` | `package.json`，单文件                       | 包目录或 `root` 下 `package.json`                   |
| `meta`        | 元数据，单文件（`.ts` / `.json`）            | 依次回退 `src/meta.ts`、`meta.json`、`package.json` |
| `entry`       | API / CLI 入口，单文件                       | 从 `exports` / `bin` 或 `src/index.*` 推导          |
| `cli`         | CLI 入口，可多个；多个入口合并命令并检查重名 | 回退 `entry` / `bin`                                |
| `source`      | API / 组件 / TSDoc 源码                      | `src/**/*` 中的源码文件                             |
| `types`       | 类型声明，优先级高于 `source`                | 可选                                                |
| `examples`    | 示例源码；支持语言后缀约定或按语言配置       | `examples/*.vue`                                    |
| `gallery`     | 概览画廊示例，每语言一个 Vue 文件            | `gallery/GalleryDemo*.vue`                          |
| `content`     | 文档正文；多文件按顺序拼接，首段作为描述     | `content/{locale}.md`                               |
| `i18n`        | 组件 / 库翻译 JSON；多文件按顺序合并         | `src/i18n/{locale}.json`                            |
| `cliLocales`  | CLI 文案 JSON；多文件按顺序合并              | `locales/{locale}.json`（兼容 `cli.i18n.dir`）      |
| `templates`   | `readme` / `page` EJS 模板（非组件页面）     | 可选                                                |

`docs.package.output`（[`DocsPackageOutput`](https://uiloorg.github.io/cli/zh-CN/packages/config#type-DocsPackageOutput)）控制 README 输出：

| 字段     | 说明                                                     | 默认                            |
| -------- | -------------------------------------------------------- | ------------------------------- |
| `root`   | README 输出基准目录                                      | 包目录                          |
| `readme` | 按语言对象（值为字符串路径）或含 `{locale}` 的字符串模板 | `README.md` / `README.zh-CN.md` |

### 路径与多文件规则

[`PathPattern`](https://uiloorg.github.io/cli/zh-CN/packages/config#type-PathPattern) 为字符串或字符串数组，可作为文件/目录/glob 路径，或 `!pattern` 排除；相对路径基于对应 `root`：

```ts
source: ['lib/**/*.ts', '!lib/**/*.test.ts'];
```

- 显式角色未匹配到文件会报错；单文件角色（`packageJson`、`meta`、`entry`、模板）匹配多个文件时报歧义并列出候选。
- 目录用于文件角色时递归展开；`entries.dir` 按目录匹配。
- 本地化角色支持 `{locale}` 占位符，或 `{ 'zh-CN': ..., 'en-US': ... }` 映射；`examples` / `gallery` 兼容语言后缀约定。
- `i18n` 与 `cliLocales` 允许某个语言文件暂缺（供 `translate` 回填），其余显式角色不允许缺失。
- 内容多文件按匹配顺序拼接；i18n / CLI 文案多文件按顺序浅合并，后者覆盖前者同名 key。

### 站点：`docs.site`

站点配置声明条目来源与各产物路径，不要求 `packages/<group>/<member>` 固定层级：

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

`docs.site.input`（[`DocsSiteInput`](https://uiloorg.github.io/cli/zh-CN/packages/config#type-DocsSiteInput)）：

| 字段               | 说明                                                      | 默认       |
| ------------------ | --------------------------------------------------------- | ---------- |
| `root`             | 条目路径基准                                              | 站点根目录 |
| `entries[].dir`    | 包目录路径或 glob；只加载匹配到的包目录，不自动展开子目录 | 必填       |
| `entries[].group`  | 分组标识 / 分类 key                                       | 必填       |
| `entries[].ignore` | 该条目排除的路径或 glob                                   | —          |

`docs.site.output`（[`DocsSiteOutput`](https://uiloorg.github.io/cli/zh-CN/packages/config#type-DocsSiteOutput)）：

| 字段       | 说明                          | 默认                              |
| ---------- | ----------------------------- | --------------------------------- |
| `root`     | 输出根目录；`--docs` 也可覆盖 | `../docs`                         |
| `pages`    | 生成页面目录                  | `{root}`                          |
| `sidebar`  | sidebar 文件                  | `{root}/.vitepress/sidebar.json`  |
| `manifest` | manifest 文件                 | `{root}/.uilo-docs/manifest.json` |
| `missing`  | i18n 缺失报告                 | `{root}/i18n-missing.json`        |

- 每个条目仍需自身的 `package.json` 与 `uilo.config.*` 中的 `docs.package`；`ignore` 与 `site.ignore` 支持路径或 glob。
- 相对输出路径基于 `output.root`，支持 `{root}` 占位符；页面中的示例导入与主题导入按真实输出目录计算相对路径。
- 站点生成前会检查 slug 唯一；重复 slug 会中止并给出条目冲突。

## 文档类型

| 类型        | 输入重点                                                | 产物                                 |
| ----------- | ------------------------------------------------------- | ------------------------------------ |
| `component` | `meta`、SFC 类型与 `withDefaults`、示例、内容           | Props/Emits/Slots/Expose 表格与页面  |
| `library`   | 入口 TSDoc、`.d.ts` / `.d.mts`、示例、内容              | 函数/类型/变量/类 API 与页面         |
| `cli`       | 静态解析 Commander 链式源码，或 `docs.package.commands` | 命令、别名、参数、选项、默认值与示例 |
| `guide`     | 双语 `content` 与标题描述                               | 指南页面，不要求 API 源码            |

Commander 解析仅覆盖静态链式子集（`program.command/.option/.requiredOption/.argument(s)/.alias/.description` 等）；动态 `.addCommand`、`.aliases([...])`、变量参数请用 `docs.package.commands` 声明。

## 命令与常用选项

- `--dry-run`：与 `check` 使用同一套只读校验，不写任何文件，适合 CI 与生成前预览。
- `--json`：每条日志（含错误）输出一行 JSON：`level` / `code` / `message` / `data`。
- `--only <a,b>`：站点生成时只重写选中条目的页面与 README，不裁剪全局 sidebar / manifest / 缺失报告；[`check`](#check) 与 [`translate`](#translate) 只处理选中条目。
- `--component <name>` 与 `readme` 组合时只选择指定组件；`--lang` 只控制 CLI 消息语言，文档始终生成 `en-US` 与 `zh-CN`。
- `--template` / `--page-template`：覆盖 README / 非组件页面 EJS 模板，生成与 `check` 使用同一路径。
- `check` 默认校验条目、配置、翻译缺失与模板渲染；`check --readmes` 额外校验 README 生成标记、语言切换与文档站链接。

## EJS 模板

在 `docs.package.input.templates` 配置 `readme` 或 `page`，或用 `--template` / `--page-template` 覆盖。可用上下文：

| 变量                            | 说明                     |
| ------------------------------- | ------------------------ |
| `entry`                         | 当前组件/条目对象        |
| `locale`                        | 当前语言                 |
| `title` / `description`         | 标题与描述               |
| `content`                       | 正文内容                 |
| `examples` / `api` / `commands` | 示例、API、命令区块      |
| `install` / `languageSwitch`    | 安装命令与语言切换链接   |
| `banner` / `docsUrl` / `repo`   | 横幅、文档地址与仓库地址 |
| `text`                          | 内置文案包               |

`<%= %>` 会转义，输出 Markdown 用 `<%- %>`：

```ejs
# <%= title %>

<%- install %>

<%- content %>
```

模板必须位于仓库内；`check` 会用约定上下文实际渲染，语法错误或缺失变量都会失败。

## 翻译

`uilo-docs translate` 只补齐 i18n / CLI 元数据中的缺失英文，不改写 `content/en-US.md` 正文，也不重新生成 README：

- 读取 `docs.site.output.missing`（非站点模式默认 `docs/i18n-missing.json`），缺失条目包含实际包目录。
- 设置 `UILO_DOC_TRANSLATOR` 为可执行命令；stdin 接收 JSON：

```json
{
  "locale": "en-US",
  "component": "button",
  "packageName": "@uilo/button",
  "entries": [{ "key": "props.disabled", "source": "是否禁用。" }]
}
```

- stdout 需返回 `{"translations":{"props.disabled":"Whether disabled."}}`。
- 单次命令超时由 `UILO_DOC_TRANSLATOR_TIMEOUT` 控制（默认 120000ms），输出上限 5MB；超时或非零退出会中止。
- 结果合并到 `docs.package.input.i18n` 的默认语言目标（默认 `src/i18n/en-US.json`；目标需唯一确定）；现有文件非法 JSON 会报错且不覆盖，写入采用临时文件原子替换。
- `--only` 过滤条目；`--json` 输出结构化日志。正文 `content/en-US.md` 仍需作者或外部流程提供。

## 插件

站点专属页面通过插件接入，官方插件在 [`@uilo/cli-docs-plugins`](https://uiloorg.github.io/cli/zh-CN/packages/cli-docs-plugins)：

```ts
import { changelog, reports } from '@uilo/cli-docs-plugins';

plugins: [changelog({ basePath: 'changelog' }), reports({ dataDir: 'docs/public/reports/data' })];
```

插件只消费 `entries` 与显式 options，禁止自行扫描 sources；核心不依赖任何业务域包。插件产物写入 `docs.site.output.pages`。

## 校验、清理与产物

- 站点产物写入分离配置的 `pages` / `sidebar` / `manifest` / `missing`；`--check` 与 `--dry-run` 不写盘；包级 README 写入 `docs.package.output.readme`。
- 生成只清理上一次 `manifest` 记录的生成页面，不递归删除路由目录；手写页面与 `--only` 下其他生成页面不会被误删。
- `check` 校验 kind、`content` 成对、示例英文、slug 唯一、sitePath 与 routes、i18n 缺失、模板渲染及配置路径/glob；`--readmes` 额外检查 README 标记、语言切换与跨站链接。
- README 中的站内链接按 `siteId` 转为文档站绝对 URL；站点页面保持 base 相对路径。
- 生成物禁止手改；所有 README 必须由 [`uilo-docs readme`](#readme) 或站点生成（`--with-readmes` / `docs.site.readmes`）产出。

## 约定

- 组件示例按 `<ExampleKey>.vue` / `<ExampleKey>.en-US.vue` 配对，中文示例缺英文时失败；配置本地化 `examples` 映射时按映射读取。
- 修改解析或渲染逻辑需同步补测试，覆盖 standalone、配置聚合、CLI、模板、翻译与自定义输入输出路径。

## API

### 函数

#### `definePlugin`

```ts
definePlugin<T extends DocsPlugin>(plugin: T): T
```

定义文档插件。

| 参数     | 类型 | 默认值 | 说明       |
| -------- | ---- | ------ | ---------- |
| `plugin` | `T`  | —      | 插件配置。 |

**返回值**：`T`

#### `buildSite`

```ts
buildSite(options?: DocsBuildOptions): Promise<void>
```

按配置构建站点文档。

| 参数       | 类型               | 默认值 | 说明       |
| ---------- | ------------------ | ------ | ---------- |
| `options?` | `DocsBuildOptions` | —      | 构建选项。 |

**返回值**：`Promise<void>`

#### `buildReadme`

```ts
buildReadme(options?: DocsBuildOptions): Promise<void>
```

生成当前包的 README。

| 参数       | 类型               | 默认值 | 说明       |
| ---------- | ------------------ | ------ | ---------- |
| `options?` | `DocsBuildOptions` | —      | 构建选项。 |

**返回值**：`Promise<void>`

#### `checkDocs`

```ts
checkDocs(options?: DocsBuildOptions): Promise<void>
```

校验文档配置与生成物。

| 参数       | 类型               | 默认值 | 说明       |
| ---------- | ------------------ | ------ | ---------- |
| `options?` | `DocsBuildOptions` | —      | 构建选项。 |

**返回值**：`Promise<void>`

#### `runDocs`

```ts
runDocs(): Promise<void>
```

按当前配置执行文档生成。

**返回值**：`Promise<void>`

#### `runDocsCli`

```ts
runDocsCli(argv?: string[]): Promise<void>
```

解析并执行命令行参数。

| 参数    | 类型       | 默认值 | 说明         |
| ------- | ---------- | ------ | ------------ |
| `argv?` | `string[]` | —      | 命令行参数。 |

**返回值**：`Promise<void>`

#### `runDocsCommand`

```ts
runDocsCommand(options?: DocsBuildOptions & { command?: string; checkReadmes?: boolean }): Promise<void>
```

执行文档命令。

| 参数       | 类型                                                              | 默认值 | 说明         |
| ---------- | ----------------------------------------------------------------- | ------ | ------------ |
| `options?` | `DocsBuildOptions & { command?: string; checkReadmes?: boolean }` | —      | 选项与命令。 |

**返回值**：`Promise<void>`

#### `configureDocs`

```ts
configureDocs(options?: DocsBuildOptions): void
```

设置生成器配置。

| 参数       | 类型               | 默认值 | 说明       |
| ---------- | ------------------ | ------ | ---------- |
| `options?` | `DocsBuildOptions` | —      | 构建选项。 |

**返回值**：`void`

#### `parseArgs`

```ts
parseArgs(argv: string[]): void
```

解析命令行参数。

| 参数   | 类型       | 默认值 | 说明         |
| ------ | ---------- | ------ | ------------ |
| `argv` | `string[]` | —      | 命令行参数。 |

**返回值**：`void`

#### `createPluginContext`

```ts
createPluginContext(options: Record<string, unknown>): unknown
```

创建插件上下文。

| 参数      | 类型                      | 默认值 | 说明         |
| --------- | ------------------------- | ------ | ------------ |
| `options` | `Record<string, unknown>` | —      | 上下文选项。 |

**返回值**：`unknown`

#### `runPlugins`

```ts
runPlugins(plugins: DocsPlugin[], hook: keyof DocsPlugin, ctx: unknown): Promise<void>
```

执行插件钩子。

| 参数      | 类型               | 默认值 | 说明         |
| --------- | ------------------ | ------ | ------------ |
| `plugins` | `DocsPlugin[]`     | —      | 插件列表。   |
| `hook`    | `keyof DocsPlugin` | —      | 钩子名称。   |
| `ctx`     | `unknown`          | —      | 插件上下文。 |

**返回值**：`Promise<void>`

#### `writePluginOutputs`

```ts
writePluginOutputs(ctx: unknown): Promise<void>
```

写入插件输出。

| 参数  | 类型      | 默认值 | 说明         |
| ----- | --------- | ------ | ------------ |
| `ctx` | `unknown` | —      | 插件上下文。 |

**返回值**：`Promise<void>`

### 类型定义

#### `DocsBuildOptions`

文档构建选项。

| 字段            | 类型      | 默认值 | 说明                              |
| --------------- | --------- | ------ | --------------------------------- |
| `root?`         | `string`  | `—`    | 仓库根目录。                      |
| `docs?`         | `string`  | `—`    | 文档目录。                        |
| `standalone?`   | `boolean` | `—`    | 单包模式。                        |
| `component?`    | `string`  | `—`    | 只处理指定组件。                  |
| `meta?`         | `string`  | `—`    | 元数据文件路径。                  |
| `only?`         | `string`  | `—`    | 只处理指定条目。                  |
| `template?`     | `string`  | `—`    | README EJS 模板路径。             |
| `pageTemplate?` | `string`  | `—`    | 页面 EJS 模板路径。               |
| `checkReadmes?` | `boolean` | `—`    | 只校验 README。                   |
| `withReadmes?`  | `boolean` | `—`    | 同时为聚合站点各条目生成 README。 |
| `json?`         | `boolean` | `—`    | 结构化日志输出。                  |
| `dryRun?`       | `boolean` | `—`    | 只检查不写盘。                    |

#### `DocsPlugin`

文档生成插件。

| 字段             | 类型                    | 默认值 | 说明         |
| ---------------- | ----------------------- | ------ | ------------ |
| `name`           | `string`                | `—`    | 插件名称。   |
| `order?`         | `number`                | `—`    | 执行顺序。   |
| `beforeCollect?` | `Promise<void> \| void` | `—`    | 收集前钩子。 |
| `afterCollect?`  | `Promise<void> \| void` | `—`    | 收集后钩子。 |
| `render?`        | `Promise<void> \| void` | `—`    | 渲染钩子。   |
| `afterRender?`   | `Promise<void> \| void` | `—`    | 渲染后钩子。 |
| `validate?`      | `Promise<void> \| void` | `—`    | 校验钩子。   |

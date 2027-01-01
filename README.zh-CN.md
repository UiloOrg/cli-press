# Uilo Press @uilo/cli-press

[English](https://github.com/UiloOrg/cli-press/blob/main/README.md) | 简体中文

从配置、TSDoc 与内容源生成组件、函数库、CLI 和指南文档，校验 README、模板与 i18n 缺失。

**何时使用**：生成与校验包/站点的组件、函数库、CLI 与指南文档，按配置产出 README，并可调度外部命令补齐缺失英文 i18n 文案时使用。

- 分类：文档工具链
- 仓库：[UiloOrg/cli-press](https://github.com/UiloOrg/cli-press)
- 文档：[uiloorg.github.io/cli/zh-CN/cli/cli-press](https://uiloorg.github.io/cli/zh-CN/cli/cli-press)

## 安装

```bash
pnpm add @uilo/cli-press
```

## 何时使用与定位

- **适合**：需要从真实源码/TSDoc 生成并按仓库结构聚合文档、同步 README 与 API、维护中英双语、并在 CI 拦截漏译/漏示例/模板错误时。
- **不适合**：需要手写为主的在线文档协作平台、可交互组件工作台、仅生成 TypeScript API 站点（直接使用 TypeDoc）或只想选一个静态站点框架（直接使用 VitePress / Fumadocs / Docusaurus）。

| 同类                              | 侧重点                              | 与 `@uilo/cli-press` 的关系                                                               |
| --------------------------------- | ----------------------------------- | ----------------------------------------------------------------------------------------- |
| Storybook Autodocs                | 围绕 stories 的组件工作台与交互示例 | 不替代组件工作台；本工具从包源码、TSDoc 与 `content` 直接生成 README/页面并校验           |
| TypeDoc                           | TypeScript 符号 API 文档            | 本工具同时覆盖 SFC 组件、库、CLI、指南、i18n 与站点产物；需要纯 TS API 站可直接用 TypeDoc |
| VitePress / Fumadocs / Docusaurus | 静态文档站框架、主题与搜索          | 本工具生成内容、sidebar、manifest、缺失报告与 `llms.txt`，输出对接 VitePress 站点         |
| Ruler / rulesync                  | 把规则分发到不同代理的原生目录      | 与本工具规则文档构建互补；本工具负责生成文档，不负责分发                                  |

## 为什么使用 @uilo/cli-press

一套工具覆盖「单包 README」与「聚合文档站」，让文档跟着源码和类型生成，而不是手写表格与人工对表：

- **一份配置，多种产物**：同一份 `docs.package` 生成 README、API 表格、命令文档、示例与站点页面。
- **不绑定仓库架构**：输入输出按文件角色拆分，支持文件、目录、glob、`!` 排除与多语言映射；包放在 `packages/*`、`modules/*` 或混合布局都只需改路径配置。
- **缺失可追踪**：中文元数据、API 与 i18n 为源，英文缺失写入 `missing` 报告；[`check`](#check) 在 CI 中拦截漏译、漏示例和模板错误。
- **文档来自真实代码**：组件读取 SFC 类型与 `withDefaults`，函数库读取 TSDoc 与 `.d.ts`/`.d.mts`，CLI 静态解析 Commander 链式定义。
- **可扩展**：提供 EJS README / 页面模板、类型化插件上下文与校验钩子，按角色组合任意目录布局。

## 快速开始

```bash
pnpm add -D @uilo/cli-press @uilo/config

# 单包：生成 README，再做全量校验
pnpm exec uilo-press readme
pnpm exec uilo-press check --standalone --readmes

# 聚合站点：显式 build（也可省略 build）；--dry-run 只校验不写盘
pnpm exec uilo-press build
pnpm exec uilo-press build --dry-run
```

配置写在包或仓库根的 `uilo.config.*` 的 `docs` 字段中，类型由 [`DocsConfig`](https://uiloorg.github.io/cli/zh-CN/packages/config#type-DocsConfig) 定义：

- `docs.package`（[`DocsPackageConfig`](https://uiloorg.github.io/cli/zh-CN/packages/config#type-DocsPackageConfig)，可选）：当前包的文档类型、输入输出角色与站点归属，用于 README 与站点条目。
- `docs.site`（[`DocsSiteConfig`](https://uiloorg.github.io/cli/zh-CN/packages/config#type-DocsSiteConfig)，可选）：聚合站点的输入条目来源、各产物输出路径、路由与扩展配置。

配置查找只发生在 `--root` 目录本身（默认当前目录），不向父目录搜索；同级文件按 `uilo.config.ts` > `uilo.config.mjs` > `uilo.config.js` > `uilo.config.json` 的顺序取第一个。

### 最小可运行项目

最小配置只需 `kind`；但生成器仍要找到对应类型的文档源。下面是一个可生成并通过校验的组件包：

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
    'zh-CN': { title: '演示', description: '演示组件。' },
    'en-US': { title: 'Demo', description: 'Demo component.' },
  },
} as const;

// src/demo.types.ts
export interface Props {
  /** 是否禁用。 */
  disabled?: boolean;
}
```

```json
// src/i18n/zh-CN.json
{ "examples.BasicDemo": "基础用法" }

// src/i18n/en-US.json
{ "examples.BasicDemo": "Basic usage", "props.disabled": "Whether disabled." }
```

`examples/BasicDemo.vue` 放入示例模板，`content/zh-CN.md` 与 `content/en-US.md` 放入中英文正文；然后在 `demo/` 下运行上面的 `readme` 与 `check` 命令。其他类型缺少的输入见[文档类型](#文档类型)。

### 聚合站点

在仓库根添加 `docs.site`，每个条目包仍保留自己的 `package.json` 与 `docs.package`：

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

运行 `pnpm exec uilo-press build`（默认命令，可省略 `build`）生成站点页面、sidebar、manifest 与缺失报告；需要同时生成包级 README 时加 `--readmes` 或设置 `docs.site.readmes: true`。

## 配置方式

### 包：`docs.package`

`docs.package`（[`DocsPackageConfig`](https://uiloorg.github.io/cli/zh-CN/packages/config#type-DocsPackageConfig)）的常用顶层字段：

| 字段                              | 说明                                                      | 默认 / 必填                                                                                    |
| --------------------------------- | --------------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| `kind`                            | 文档类型：`component` / `library` / `cli` / `guide`       | 必填                                                                                           |
| `name` / `slug`                   | 展示名称与 URL slug                                       | 取包名及去掉作用域后的名称                                                                     |
| `repository`                      | 真实仓库链接（源码链接与 README 语言切换使用）            | 省略时取 `package.json` 的 `repository`（含 `directory`）或当前目录 git remote；无法解析时报错 |
| `siteId` / `sitePath`             | 文档站归属与站内路径；`sitePath` 必须匹配对应路由此前缀起 | 可选；用于 README 文档链接与跨站校验                                                           |
| `title` / `summary` / `whenToUse` | 页面与 README 的本地化标题、摘要与使用场景                | 标题与摘要可从 `meta` / `i18n` 推导；`whenToUse` 只来自配置                                    |
| `category`                        | 本地化分类标签                                            | 可选                                                                                           |
| `examplesOrder` / `flushExamples` | 示例排序与 flush 换行控制                                 | 可选                                                                                           |
| `readmeApi`                       | README 中 API 参考展示：`inline`（默认）或 `collapsible`  | 可选；`collapsible` 使用 `<details>` 折叠                                                      |
| `readmeBanner`                    | README 顶部横幅图片配置                                   | 可选                                                                                           |
| `commands`                        | 静态声明 CLI 命令、参数、选项与示例（`kind: 'cli'`）      | 未声明时静态解析 Commander 链式源码                                                            |
| `input` / `output`                | 按角色覆盖文档输入与 README 输出                          | 见下表                                                                                         |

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

| 字段       | 说明                                    | 默认                              |
| ---------- | --------------------------------------- | --------------------------------- |
| `root`     | 输出根目录；`--docs` 也可覆盖           | `../docs`                         |
| `pages`    | 生成页面目录                            | `{root}`                          |
| `sidebar`  | sidebar 文件                            | `{root}/.vitepress/sidebar.json`  |
| `nav`      | 顶部导航输出文件（站点配置 + `addNav`） | `{root}/.vitepress/nav.json`      |
| `manifest` | manifest 文件                           | `{root}/.uilo-docs/manifest.json` |
| `missing`  | i18n 缺失报告                           | `{root}/i18n-missing.json`        |
| `llms`     | LLM 文档索引（llms.txt）                | `{root}/public/llms.txt`          |
| `llmsFull` | LLM 文档全文（llms-full.txt）           | `{root}/public/llms-full.txt`     |

- 每个条目仍需自身的 `package.json` 与 `uilo.config.*` 中的 `docs.package`；`entries[].ignore` 与 `docs.site.ignore` 支持路径或 glob。
- `docs.site.readmes: true` 等价于站点构建的 `--readmes`。
- 相对输出路径基于 `output.root`，支持 `{root}` 占位符；页面中的示例导入与主题导入按真实输出目录计算相对路径。
- `docs.site.nav` 按语言追加到 `output.nav`（插件 `addNav` 内容在其后）；`docs.site.sidebar` 递归合并进 `output.sidebar`（数组追加、对象合并）。
- `docs.site.llms.sections` 按语言把资源分组（例如 Agent 入口）写到 `llms.txt` 与 `llms-full.txt` 顶部；以 `/` 开头的 `url` 会按当前语言拼成站点绝对地址，其它地址原样保留。
- `docs.site.templates.overview` / `theme` 可覆盖总览页与主题页的 EJS 模板，路径相对仓库根目录，详见 [EJS 模板](#ejs-模板)。
- 站点生成前会检查 slug 唯一；重复 slug 会中止并给出条目冲突。`siteId`、`routes`、`categories`、`overview`、`areas`、`plugins` 等完整字段见 [`DocsSiteConfig`](https://uiloorg.github.io/cli/zh-CN/packages/config#type-DocsSiteConfig)。

## 文档类型

| 类型        | 输入重点                                                | 产物                                 |
| ----------- | ------------------------------------------------------- | ------------------------------------ |
| `component` | `meta`、SFC 类型与 `withDefaults`、示例、内容           | Props/Emits/Slots/Expose 表格与页面  |
| `library`   | 入口 TSDoc、`.d.ts` / `.d.mts`、示例、内容              | 函数/类型/变量/类 API 与页面         |
| `cli`       | 静态解析 Commander 链式源码，或 `docs.package.commands` | 命令、别名、参数、选项、默认值与示例 |
| `guide`     | 双语 `content` 与标题描述                               | 指南页面，不要求 API 源码            |

Commander 解析仅覆盖静态链式子集（`program.command/.option/.requiredOption/.argument(s)/.alias/.description` 等）；动态 `.addCommand`、`.aliases([...])`、变量参数请用 `docs.package.commands` 声明；声明为 `{ hidden: true }` 或 `{ noHelp: true }` 的隐藏命令不会生成命令文档。`commands` 使用 [`CliCommandDoc`](https://uiloorg.github.io/cli/zh-CN/packages/config#type-CliCommandDoc)：

```ts
docs: {
  package: {
    kind: 'cli',
    commands: [
      {
        name: 'build',
        aliases: ['b'],
        summary: { 'zh-CN': '构建子应用', 'en-US': 'Build the child app' },
        usage: 'uilo build <dir>',
        args: [{ name: 'dir', required: true, description: { 'zh-CN': '应用目录', 'en-US': 'App directory' } }],
        options: [
          {
            name: '--watch',
            alias: '-w',
            type: 'boolean',
            description: { 'zh-CN': '监听变更', 'en-US': 'Watch for changes' },
          },
        ],
        examples: [
          {
            key: 'basic',
            title: { 'zh-CN': '基础构建', 'en-US': 'Basic build' },
            code: 'uilo build ./app',
          },
        ],
      },
    ],
  },
}
```

## 命令与常用选项

| 场景         | 命令                                    | 编程 API      | 范围与产物                                                                |
| ------------ | --------------------------------------- | ------------- | ------------------------------------------------------------------------- |
| 聚合站点     | `uilo-press build`（省略 `build` 亦可） | `buildSite`   | 按 `docs.site` 写页面/sidebar/manifest/missing；`--readmes` 时写 README   |
| 单包 README  | `uilo-press readme`                     | `buildReadme` | 只处理 `--root` 当前包，忽略站点 `entries`，只写该包 README，不写站点页面 |
| 校验         | `uilo-press check`                      | `checkDocs`   | 校验条目/配置/缺失翻译/模板；不写盘；加 `--readmes` 同时校验已生成 README |
| 翻译缺失文案 | `uilo-press translate`                  | —             | 只补缺失英文字段，写回翻译 JSON，不改正文与 README                        |
| 源语言残留   | `uilo-press check-language`             | —             | 扫描文档、示例、i18n 与 TSDoc 的源语言残留，不写盘                        |

- 别名：`build`/`b`、`readme`/`r`、`check`/`c`、`translate`/`t`、`check-language`/`l`。每个命令只接受自身选项；参数可写在命令前或后，默认命令为 `build`。
- 通用选项：`--root <dir>` 指向仓库或当前包根目录（默认当前目录）；`--docs <dir>` 覆盖站点/文档根目录（`docs.site.output.root` 与翻译缺失报告基准），不改变 README 路径；`--lang <locale>` 只控制 CLI 消息语言（文档始终生成 `en-US` 与 `zh-CN`）；`--json` 让每条日志（含错误）输出一行 JSON：`level` / `code` / `message` / `data`。
- `build` 选项：`--readmes` 同时为聚合站点各条目生成 README；`--only <a,b>` 只重写选中条目的页面与 README，不裁剪全局 sidebar / manifest / 缺失报告；`--template` / `--page-template` 覆盖 README / 非组件页面模板；`--dry-run` 按 `check` 流程只读校验且不写盘（加 `--readmes` 也校验 README），适合生成前预览与 CI。
- `readme` 选项：`--component <name>` 限定单个组件，`--meta <file>` 指定元数据，`--only <a,b>` 过滤条目，`--template` 覆盖 README 模板，`--dry-run` 只校验不写盘；不会生成站点页面。
- `check` 选项：`--readmes` 额外检查语言切换、源语言残留与跨站链接；`--standalone` 强制只校验根目录当前包；`--component` / `--meta` / `--only` 限定范围；`--template` / `--page-template` 校验模板渲染。
- `translate` 选项：`--docs` 定位缺失报告、`--only` 过滤条目；它只写回翻译 JSON，不修改正文与 README。
- `check-language` 选项：`--root`、`--lang`（目标语言，默认 `en-US`）、`--target-locale`、`--source-locale`、`--skip`、`--json`；不写盘，发现残留时退出码为 `1`。
- 聚合站点要同时产出每个条目的 README，使用 `uilo-press build --readmes` 或配置 `docs.site.readmes: true`；不要在仓库根用 `readme` 代替站点构建。
- 兼容旧写法：裸 `uilo-press --standalone` 与 `readme --standalone` 仍按单包 README 执行；`--with-readmes` / `-w` 仍等价于 `build --readmes`；`--component` 仅用于 `readme` / `check`，站点局部更新用 `--only`。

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

站点级模板通过 `docs.site.templates` 配置（路径相对仓库根目录）：

- `overview`：覆盖总览页（含分区总览），上下文含 `locale`、`route`、`style`（`list` / `gallery`）、`scope`、`title`、`intro`、`components`、`extras`、`entries`、`content`（默认渲染结果）、`text`；可用 `<%- content %>` 保留默认内容并按需包装。
- `theme`：覆盖主题页，上下文在总览字段基础上增加 `theme`、`lead`、`sections`，`title` / `overview` 为当前主题值，`content` 为默认主题页。
- `check` 会编译校验站点模板语法；运行出错时生成中止。

## 翻译

`uilo-press translate` 只补齐 i18n / CLI 元数据中的缺失英文，不改写 `content/en-US.md` 正文，也不重新生成 README：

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
- 未设置 `UILO_DOC_TRANSLATOR` 时只打印待翻译数量和命令用法，不写文件并正常退出。
- `--only` 过滤条目；`--json` 输出结构化日志。正文 `content/en-US.md` 仍需作者或外部流程提供。

最小 translator 示例：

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

## 插件

站点专属页面与产物通过 `docs.site.plugins` 接入，官方插件在 [`@uilo/cli-docs-plugins`](https://uiloorg.github.io/cli/zh-CN/packages/cli-docs-plugins)：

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

插件只消费 `ctx.entries` 与显式 options，禁止自行扫描 sources；核心不依赖任何业务域包。插件上下文 [`DocsPluginContext`](https://uiloorg.github.io/cli/zh-CN/cli/cli-press#type-DocsPluginContext) 的页面与文件统一由核心写盘：`writePage` / `emitFile` 追加到 `docs.site.output.pages`，`addSidebar` 合并进 `docs.site.output.sidebar`，`addNav` 写入 `docs.site.output.nav`（存在条目时生成，由站点导航配置合并），`diagnostics` 参与 `check` 失败判定。最小自定义插件：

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

钩子按 `order` 再按 `name` 执行：`beforeCollect` → 收集 `entries` → `afterCollect` → 核心渲染页面 → `render` → 写盘 → `afterRender`；`check` 时调用 `validate`。钩子可返回 `void` 或 `Promise<void>`。

## CI 门禁

```bash
# 生成并校验（真实构建，会写盘）
pnpm exec uilo-press build --readmes
pnpm exec uilo-press check --readmes

# 只读预检（不写盘），适合 PR 或发布前
pnpm exec uilo-press check --readmes
pnpm exec uilo-press build --dry-run

# 单包
pnpm exec uilo-press check --standalone --readmes

# 源语言残留检查（只读）
pnpm exec uilo-press check-language --root . --json
```

`check` 失败时退出码为 `1`；`--json` 下每行日志（含错误）输出为可解析 JSON。生成的站点还会写出 `public/llms.txt` 与 `public/llms-full.txt`，供代理快速发现文档入口。

## 校验、清理与产物

- 站点产物写入分离配置的 `pages` / `sidebar` / `manifest` / `missing` 以及 `public/llms.txt` / `public/llms-full.txt`；`check` 与 `--dry-run` 不写盘；包级 README 写入 `docs.package.output.readme`。
- 生成只清理上一次 `manifest` 记录的生成页面，不递归删除路由目录；手写页面与 `--only` 下其他生成页面不会被误删。
- `check` 默认校验 kind、`content` 成对、示例英文、slug 唯一、sitePath 与 routes、i18n 缺失、模板渲染及配置路径/glob；`--readmes` 额外检查语言切换、源语言残留与跨站链接；非源语言内容与生成的 README 在生成阶段拒绝源语言残留与全角标点；内容检查会拒绝重复拼接的标题（如 `### Foo### Foo`）和已废弃的旧共享规则入口路径引用。
- README 中的站内链接按 `siteId` 转为文档站绝对 URL；站点页面保持 base 相对路径。
- 生成物禁止手改；所有 README 必须由 [`uilo-press readme`](#readme) 或站点生成（`build --readmes` / `docs.site.readmes`）产出。
- CLI 成功退出码为 `0`；配置、校验、生成或翻译命令失败时退出码为 `1`，错误写入 stderr（`--json` 时为一行 JSON 错误）。

## 编程 API

包根（`@uilo/cli-press`）只导出稳定入口；内部解析/配置函数不属于公共 API：

```ts
import { buildReadme, buildSite, checkDocs, definePlugin } from '@uilo/cli-press';

const result = await buildReadme({ root: '/path/to/package' });
// { command: 'readme', entries: 1, outputDir: '...', siteId?: '...', readmes: ['README...'] }
```

- `buildSite(options?)`：按 `docs.site` 构建站点；选项对应 [`DocsBuildOptions`](https://uiloorg.github.io/cli/zh-CN/cli/cli-press#type-DocsBuildOptions)（如 `withReadmes`、`only`、`dryRun`、`docs`）。
- `buildReadme(options?)`：在当前根目录包上生成 README（强制单包模式），不生成站点页面。
- `checkDocs(options?)`：执行与 `uilo-press check` 相同的只读校验，`checkReadmes: true` 同时校验 README；失败时抛出错误。
- 三者都返回 [`DocsBuildResult`](https://uiloorg.github.io/cli/zh-CN/cli/cli-press#type-DocsBuildResult)：`command`、`entries`、`outputDir`、`siteId?`、`readmes`（本次写入的 README 绝对路径）。
- `definePlugin(plugin)`：返回同一插件对象并保留类型推断；插件钩子上下文类型为 [`DocsPluginContext`](https://uiloorg.github.io/cli/zh-CN/cli/cli-press#type-DocsPluginContext)，`ctx: unknown` 不再出现。

完整函数签名、字段说明与插件上下文类型见文末 API 参考。

## FAQ 与故障排查

- **`check` 报缺少 `content` / 英文内容**：组件与指南要求 `zh-CN` / `en-US` 成对；补齐 `content/{zh-CN,en-US}.md`，或用 `translate` 补 i18n 元数据（不补正文）。
- **slug 重复或 `sitePath` 报错**：`slug` 在站点内必须唯一；`sitePath` 必须以对应 route 开头（如组件 `components/...`、命令行 `cli/...`）。
- **模板变量缺失或模板越界**：EJS 模板只能访问文档化上下文，且必须位于仓库根内；用 `--template` / `--page-template` 时确认路径解析到仓库内文件。
- **`--dry-run` 与 `--only`**：`--dry-run` 只读校验不写盘；`--only` 只重写选中条目，不裁剪全局 sidebar / manifest / missing 产物。
- **生成的页面或 README 缺失**：先运行 `build --readmes`（或配置 `docs.site.readmes: true`）；不要手改生成物，修复源配置/正文后重新生成。
- **需要独立站点的 LLM 入口**：站点构建默认写出 `docs/public/llms.txt` 与 `docs/public/llms-full.txt`，可用 `docs.site.output.llms` / `docs.site.output.llmsFull` 自定义路径。

## 约定

- 组件示例按 `<ExampleKey>.vue` / `<ExampleKey>.en-US.vue` 配对，中文示例缺英文时失败；配置本地化 `examples` 映射时按映射读取。
- 修改解析或渲染逻辑需同步补测试，覆盖 standalone、配置聚合、CLI、模板、翻译与自定义输入输出路径。

## 命令

### `uilo-press`

Uilo Press 文档构建、校验与翻译

**用法**：`uilo-press [command] [options]`

### `build`

构建站点文档

**用法**：`uilo-press build [options]`

**简称**：`b`

| 选项                  | 类型    | 默认值  | 说明                               |
| --------------------- | ------- | ------- | ---------------------------------- |
| `-r, --root`          | string  | —       | 仓库或当前包根目录                 |
| `-d, --docs`          | string  | —       | 站点或文档根目录                   |
| `-l, --lang`          | string  | `en-US` | CLI 消息语言                       |
| `-j, --json`          | boolean | —       | 结构化输出                         |
| `-R, --readmes`       | boolean | —       | 同时为聚合站点各条目生成 README    |
| `-o, --only`          | string  | —       | 只处理指定条目（逗号分隔）         |
| `-t, --template`      | string  | —       | README EJS 模板                    |
| `-p, --page-template` | string  | —       | 页面 EJS 模板                      |
| `-n, --dry-run`       | boolean | —       | 只检查不写盘（构建 / README 预览） |

### `readme`

生成当前包的 README

**用法**：`uilo-press readme [options]`

**简称**：`r`

| 选项              | 类型    | 默认值  | 说明                               |
| ----------------- | ------- | ------- | ---------------------------------- |
| `-r, --root`      | string  | —       | 仓库或当前包根目录                 |
| `-l, --lang`      | string  | `en-US` | CLI 消息语言                       |
| `-j, --json`      | boolean | —       | 结构化输出                         |
| `-c, --component` | string  | —       | 只处理指定组件                     |
| `-m, --meta`      | string  | —       | 组件元数据文件路径（覆盖默认查找） |
| `-o, --only`      | string  | —       | 只处理指定条目（逗号分隔）         |
| `-t, --template`  | string  | —       | README EJS 模板                    |
| `-n, --dry-run`   | boolean | —       | 只检查不写盘（构建 / README 预览） |

### `check`

校验配置、内容与生成物

**用法**：`uilo-press check [options]`

**简称**：`c`

| 选项                  | 类型    | 默认值  | 说明                               |
| --------------------- | ------- | ------- | ---------------------------------- |
| `-r, --root`          | string  | —       | 仓库或当前包根目录                 |
| `-d, --docs`          | string  | —       | 站点或文档根目录                   |
| `-l, --lang`          | string  | `en-US` | CLI 消息语言                       |
| `-j, --json`          | boolean | —       | 结构化输出                         |
| `-R, --readmes`       | boolean | —       | 同时校验已生成的 README            |
| `-s, --standalone`    | boolean | —       | 只校验根目录当前包（单包模式）     |
| `-c, --component`     | string  | —       | 只处理指定组件                     |
| `-m, --meta`          | string  | —       | 组件元数据文件路径（覆盖默认查找） |
| `-o, --only`          | string  | —       | 只处理指定条目（逗号分隔）         |
| `-t, --template`      | string  | —       | README EJS 模板                    |
| `-p, --page-template` | string  | —       | 页面 EJS 模板                      |

### `translate`

增量翻译缺失文案

**用法**：`uilo-press translate [options]`

**简称**：`t`

| 选项         | 类型    | 默认值  | 说明                       |
| ------------ | ------- | ------- | -------------------------- |
| `-r, --root` | string  | —       | 仓库或当前包根目录         |
| `-d, --docs` | string  | —       | 站点或文档根目录           |
| `-l, --lang` | string  | `en-US` | CLI 消息语言               |
| `-j, --json` | boolean | —       | 结构化输出                 |
| `-o, --only` | string  | —       | 只处理指定条目（逗号分隔） |

### `check-language`

检查文档源语言残留

**用法**：`uilo-press check-language [options]`

**简称**：`l`

| 选项              | 类型    | 默认值  | 说明                           |
| ----------------- | ------- | ------- | ------------------------------ |
| `-r, --root`      | string  | —       | 仓库或当前包根目录             |
| `-l, --lang`      | string  | `en-US` | CLI 消息语言                   |
| `-j, --json`      | boolean | —       | 结构化输出                     |
| `--target-locale` | string  | —       | 要检查的目标语言（默认 en-US） |
| `--source-locale` | string  | —       | 要检测的源语言（默认 zh-CN）   |
| `--skip`          | string  | —       | 额外跳过的目录名（逗号分隔）   |

<details>
<summary>API 参考（展开查看）</summary>

## API

### 函数

#### `definePlugin`

```ts
definePlugin<T extends DocsPlugin>(plugin: T): T
```

定义文档插件并保留类型推断。

| 参数     | 类型 | 默认值 | 说明       |
| -------- | ---- | ------ | ---------- |
| `plugin` | `T`  | —      | 插件配置。 |

**返回值**：`T` — 原样返回插件对象。

#### `buildSite`

```ts
buildSite(options?: DocsBuildOptions): Promise<DocsBuildResult>
```

按 `docs.site` 配置生成聚合文档站。

| 参数       | 类型               | 默认值 | 说明       |
| ---------- | ------------------ | ------ | ---------- |
| `options?` | `DocsBuildOptions` | —      | 构建选项。 |

**返回值**：`Promise<DocsBuildResult>` — 构建结果。

#### `buildReadme`

```ts
buildReadme(options?: DocsBuildOptions): Promise<DocsBuildResult>
```

生成当前根目录包的 README（单包模式，不生成站点页面）。

| 参数       | 类型               | 默认值 | 说明       |
| ---------- | ------------------ | ------ | ---------- |
| `options?` | `DocsBuildOptions` | —      | 构建选项。 |

**返回值**：`Promise<DocsBuildResult>` — 构建结果。

#### `checkDocs`

```ts
checkDocs(options?: DocsBuildOptions): Promise<DocsBuildResult>
```

校验配置、条目、翻译缺失、模板与生成物，不写盘。

| 参数       | 类型               | 默认值 | 说明       |
| ---------- | ------------------ | ------ | ---------- |
| `options?` | `DocsBuildOptions` | —      | 校验选项。 |

**返回值**：`Promise<DocsBuildResult>` — 校验结果。

#### `scanDocsLanguage`

```ts
scanDocsLanguage(root?: string, options?: DocsLanguageScanOptions): DocsLanguageScanResult
```

扫描目标语言文档中的源语言残留。

| 参数       | 类型                      | 默认值 | 说明                           |
| ---------- | ------------------------- | ------ | ------------------------------ |
| `root?`    | `string`                  | —      | 扫描根目录，默认当前工作目录。 |
| `options?` | `DocsLanguageScanOptions` | —      | 扫描选项。                     |

**返回值**：`DocsLanguageScanResult` — 扫描结果。

### 类型定义

#### `DocsBuildOptions`

文档构建选项。

| 字段            | 类型      | 默认值 | 说明                                                                |
| --------------- | --------- | ------ | ------------------------------------------------------------------- |
| `root?`         | `string`  | `—`    | 仓库或当前包根目录，默认当前工作目录。                              |
| `docs?`         | `string`  | `—`    | 站点输出根目录，覆盖 `docs.site.output.root`。                      |
| `standalone?`   | `boolean` | `—`    | 只处理根目录当前包（忽略聚合站点条目），常用于单包 README 与校验。  |
| `component?`    | `string`  | `—`    | 限定单个组件；校验时只校验该组件，构建时只生成它的 README。         |
| `meta?`         | `string`  | `—`    | 组件元数据文件路径，仅在 `standalone` 或 `component` 模式下生效。   |
| `only?`         | `string`  | `—`    | 只处理指定条目（逗号分隔）。站点构建只重写选中条目的页面与 README。 |
| `template?`     | `string`  | `—`    | README EJS 模板路径，覆盖配置中的模板。                             |
| `pageTemplate?` | `string`  | `—`    | 非组件页面 EJS 模板路径，覆盖配置中的模板。                         |
| `checkReadmes?` | `boolean` | `—`    | 校验时同时检查已生成的 README。                                     |
| `withReadmes?`  | `boolean` | `—`    | 站点构建时同时为聚合条目生成 README。                               |
| `dryRun?`       | `boolean` | `—`    | 按校验流程执行且不写入任何文件。                                    |

#### `DocsBuildResult`

构建或校验结果。

| 字段        | 类型                            | 默认值 | 说明                                                                    |
| ----------- | ------------------------------- | ------ | ----------------------------------------------------------------------- |
| `command`   | `'site' \| 'readme' \| 'check'` | `—`    | 本次执行模式。                                                          |
| `entries`   | `number`                        | `—`    | 处理的条目数量。                                                        |
| `outputDir` | `string`                        | `—`    | 解析后的输出根目录：站点构建/校验为站点输出根，单包 README 为包根目录。 |
| `siteId?`   | `DocSiteId`                     | `—`    | 站点标识（单包未配置时为 `undefined`）。                                |
| `readmes`   | `string[]`                      | `—`    | 本次写入的 README 绝对路径。                                            |

#### `DocsPluginMeta`

插件可读取的组件元数据摘要。

| 字段     | 类型            | 默认值 | 说明         |
| -------- | --------------- | ------ | ------------ |
| `name?`  | `string`        | `—`    | 组件名称。   |
| `title?` | `LocalizedText` | `—`    | 本地化标题。 |

#### `DocsPluginProp`

插件可读取的 props 摘要。

| 字段           | 类型     | 默认值 | 说明         |
| -------------- | -------- | ------ | ------------ |
| `name`         | `string` | `—`    | prop 名称。  |
| `type?`        | `string` | `—`    | 类型文本。   |
| `default?`     | `string` | `—`    | 默认值文本。 |
| `description?` | `string` | `—`    | 说明文本。   |

#### `DocsPluginEntry`

插件可读取的条目摘要。

| 字段           | 类型               | 默认值 | 说明                         |
| -------------- | ------------------ | ------ | ---------------------------- |
| `dir`          | `string`           | `—`    | 包目录绝对路径。             |
| `slug`         | `string`           | `—`    | URL slug。                   |
| `name`         | `string`           | `—`    | 展示名称。                   |
| `kind`         | `DocKind`          | `—`    | 文档类型。                   |
| `packageName?` | `string`           | `—`    | 原始包名。                   |
| `group?`       | `string`           | `—`    | 站点分组 key。               |
| `title?`       | `LocalizedText`    | `—`    | 本地化标题。                 |
| `meta?`        | `DocsPluginMeta`   | `—`    | 组件元数据（组件条目）。     |
| `props?`       | `DocsPluginProp[]` | `—`    | 解析出的 props（组件条目）。 |

#### `DocsPluginPage`

插件生成的页面或文件。

| 字段      | 类型     | 默认值 | 说明                                       |
| --------- | -------- | ------ | ------------------------------------------ |
| `file`    | `string` | `—`    | 相对 `docs.site.output.pages` 的输出路径。 |
| `content` | `string` | `—`    | UTF-8 文件内容。                           |

#### `DocsSidebarItem`

侧边栏条目。

| 字段   | 类型     | 默认值 | 说明       |
| ------ | -------- | ------ | ---------- |
| `text` | `string` | `—`    | 显示文本。 |
| `link` | `string` | `—`    | 链接地址。 |

#### `DocsSidebarGroup`

侧边栏分组。

| 字段    | 类型                | 默认值 | 说明         |
| ------- | ------------------- | ------ | ------------ |
| `text`  | `string`            | `—`    | 分组标题。   |
| `items` | `DocsSidebarItem[]` | `—`    | 分组内条目。 |

#### `DocsNavItem`

顶部导航条目。

| 字段   | 类型     | 默认值 | 说明       |
| ------ | -------- | ------ | ---------- |
| `text` | `string` | `—`    | 显示文本。 |
| `link` | `string` | `—`    | 链接地址。 |

#### `DocsPluginContext`

插件上下文，由生成器在对应钩子中传入。

| 字段             | 类型                                                | 默认值 | 说明                                                    |
| ---------------- | --------------------------------------------------- | ------ | ------------------------------------------------------- |
| `root`           | `string`                                            | `—`    | 仓库根目录。                                            |
| `docsDir`        | `string`                                            | `—`    | 插件输出根目录。                                        |
| `siteId?`        | `DocSiteId`                                         | `—`    | 站点标识。                                              |
| `locales`        | `string[]`                                          | `—`    | 生成语言列表。                                          |
| `entries`        | `DocsPluginEntry[]`                                 | `—`    | 当前站点条目或 `--only` 过滤后的校验条目。              |
| `only`           | `Set<string> \| null`                               | `—`    | `--only` 过滤集合；未启用时为 `null`。                  |
| `siteConfig?`    | `DocsSiteConfig`                                    | `—`    | 站点配置。                                              |
| `packageConfig?` | `DocsPackageConfig`                                 | `—`    | 当前包配置。                                            |
| `pages`          | `DocsPluginPage[]`                                  | `—`    | 待写出的页面；`--dry-run` / `check` 不写盘。            |
| `files`          | `DocsPluginPage[]`                                  | `—`    | 待写出的非页面文件。                                    |
| `sidebar`        | `Record<string, DocsSidebarGroup[]>`                | `—`    | 按语言收集的侧边栏分组。                                |
| `nav`            | `Record<string, DocsNavItem[]>`                     | `—`    | 按语言收集的插件导航条目，写入 `docs.site.output.nav`。 |
| `diagnostics`    | `string[]`                                          | `—`    | 校验诊断；非空会导致 `checkDocs` / `validate` 失败。    |
| `siteUrl`        | `(path: string, locale?: string) => string`         | `—`    | 生成站内绝对文档地址。                                  |
| `writePage`      | `(file: string, content: string) => void`           | `—`    | 追加页面，核心统一写盘。                                |
| `emitFile`       | `(file: string, content: string) => void`           | `—`    | 追加非页面文件，核心统一写盘。                          |
| `addSidebar`     | `(locale: string, group: DocsSidebarGroup) => void` | `—`    | 向指定语言追加侧边栏分组。                              |
| `addNav`         | `(locale: string, item: DocsNavItem) => void`       | `—`    | 向指定语言追加导航条目。                                |

#### `DocsPlugin`

文档生成插件。

| 字段             | 类型                    | 默认值 | 说明                                                                  |
| ---------------- | ----------------------- | ------ | --------------------------------------------------------------------- |
| `name`           | `string`                | `—`    | 插件名称，用于排序与诊断。                                            |
| `order?`         | `number`                | `—`    | 执行顺序，数值越小越先执行，默认 100。                                |
| `beforeCollect?` | `Promise<void> \| void` | `—`    | 收集条目前的钩子。                                                    |
| `afterCollect?`  | `Promise<void> \| void` | `—`    | 收集条目后的钩子。                                                    |
| `render?`        | `Promise<void> \| void` | `—`    | 渲染钩子，可调用 `writePage` / `emitFile` / `addSidebar` / `addNav`。 |
| `afterRender?`   | `Promise<void> \| void` | `—`    | 渲染与写盘后的钩子。                                                  |
| `validate?`      | `Promise<void> \| void` | `—`    | 校验钩子，向 `ctx.diagnostics` 追加错误消息。                         |

#### `DocsLanguageIssue`

文档语言残留问题。

| 字段      | 类型     | 默认值 | 说明                                            |
| --------- | -------- | ------ | ----------------------------------------------- |
| `file`    | `string` | `—`    | 相对扫描根目录的文件路径。                      |
| `label`   | `string` | `—`    | 残留位置标签（字段、文件名、键或 TSDoc 标签）。 |
| `residue` | `string` | `—`    | 格式化后的残留行。                              |

#### `DocsLanguageCounts`

文档语言扫描统计。

| 字段          | 类型     | 默认值 | 说明                         |
| ------------- | -------- | ------ | ---------------------------- |
| `packageJson` | `number` | `—`    | 检查的 package.json 描述数。 |
| `readme`      | `number` | `—`    | 检查的 README 数。           |
| `content`     | `number` | `—`    | 检查的目标语言内容源数。     |
| `examples`    | `number` | `—`    | 检查的目标语言示例数。       |
| `i18n`        | `number` | `—`    | 检查的目标语言语言包数。     |
| `tsdoc`       | `number` | `—`    | 检查的英文 TSDoc 片段数。    |

#### `DocsLanguageScanOptions`

文档语言扫描选项。

| 字段            | 类型                     | 默认值 | 说明                                             |
| --------------- | ------------------------ | ------ | ------------------------------------------------ |
| `targetLocale?` | `string`                 | `—`    | 目标语言，默认 en-US。                           |
| `sourceLocale?` | `string`                 | `—`    | 源语言，默认 zh-CN。                             |
| `skipDirs?`     | `Iterable<string>`       | `—`    | 追加跳过的目录名。                               |
| `patterns?`     | `Record<string, RegExp>` | `—`    | 源语言残留模式，按 sourceLocale 匹配，支持覆盖。 |

#### `DocsLanguageScanResult`

文档语言扫描结果。

| 字段     | 类型                  | 默认值 | 说明           |
| -------- | --------------------- | ------ | -------------- |
| `issues` | `DocsLanguageIssue[]` | `—`    | 残留问题列表。 |
| `counts` | `DocsLanguageCounts`  | `—`    | 扫描统计。     |

</details>

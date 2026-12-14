# @uilo/cli-docs

[English](https://github.com/UiloOrg/cli-docs/blob/main/README.md) | 简体中文

> 自动生成，请修改包内 `content/zh-CN.md` 后运行 `pnpm docs:gen`。

通用文档生成与翻译工具，供组件、函数库、CLI 与指南仓共用。README 与站点页面都由本工具生成，禁止手改。

- 分类：工具
- 起始版本：0.3.5
- 仓库：[UiloOrg/cli-docs](https://github.com/UiloOrg/cli-docs)
- 文档：[uiloorg.github.io/cli/zh-CN/packages/cli-docs](https://uiloorg.github.io/cli/zh-CN/packages/cli-docs)

## 安装

```bash
pnpm add @uilo/cli-docs
```

## 配置

仓库根使用 `uilo.config.ts`：

```ts
import { defineUiloConfig } from '@uilo/config';

export default defineUiloConfig({
  docs: {
    package: {
      kind: 'component', // component | library | cli | guide
      name: 'UButton',
      slug: 'button',
      siteId: 'kit',
      sitePath: 'components/button',
    },
  },
});
```

聚合仓在 `docs.site` 声明输出目录与直接子仓：

```ts
docs: {
  site: {
    siteId: 'kit',
    outDir: 'docs',
    sources: [{ dir: 'packages/basic', group: 'basic' }],
    routes: { component: 'components', library: 'packages', cli: 'cli', guide: 'guide' },
  },
}
```

未配置 `kind` 会直接报错；旧 `package.json.uilo` 与 `rules.config.*` 仅在迁移期兼容并告警。

## 命令

```bash
uilo-docs                 # 按 docs.site 构建站点
uilo-docs readme          # 按 docs.package 生成 README 与 README.zh-CN.md
uilo-docs check           # 校验配置、内容、示例、i18n、链接与模板
uilo-docs check --readmes # 校验全仓 README 均为生成物
uilo-docs translate       # 消费 i18n-missing.json 写回英文
```

公共参数：`--root`、`--docs`、`--only`、`--template`、`--page-template`。

## 文档类型

- `component`：meta、SFC 类型、示例、中文内容与 API 表格。
- `library`：入口 TSDoc、示例、内容与 API。
- `cli`：`docs.package.commands` 声明的命令、参数、选项、默认值与示例。
- `guide`：仅 `content/zh-CN.md` 与 `content/en-US.md`。

## EJS 模板

在 `docs.package.templates` 配置 `readme` 或 `page`，或在命令行用 `--template` / `--page-template` 覆盖。模板上下文包含 `entry`、`locale`、`title`、`description`、`content`、`examples`、`api`、`commands`、`install`、`docsUrl`、`text`；`<%= %>` 转义，Markdown 用 `<%- %>`。

```ejs
# <%= title %>

<%- install %>

<%- content %>
```

模板必须位于仓库内；语法错误或缺失变量会让生成与 `check` 失败，不写半成品。

## 插件

站点专属页面通过插件接入，官方插件在 `@uilo/cli-docs-plugins`：

```ts
import { changelog, reports } from '@uilo/cli-docs-plugins';

plugins: [changelog({ basePath: 'changelog' }), reports({ dataDir: 'docs/public/reports/data' })];
```

插件只消费 `entries` 与显式 options，禁止自行扫描 sources；核心不依赖任何业务域包。

## 校验与产物

- 生成 `docs/.uilo-docs/manifest.json`、`sidebar.json` 与页面；`--check` 不写盘。
- `uilo-docs check` 校验 kind、content 成对、示例英文、slug 唯一、sitePath 与 routes、i18n 缺失、模板与跨站链接。
- 中文是唯一源；英文缺失写入 `i18n-missing.json`，翻译后写 `src/i18n/en-US.json` 或站点级 `docs/.uilo-docs/i18n/en-US.json`。

## 规则

- 生成物禁止手改，所有 README 必须由 `uilo-docs readme` 生成。
- 组件示例按 `<ExampleKey>.vue` / `<ExampleKey>.en-US.vue` 配对，中文示例缺英文时失败。
- 修改解析或渲染逻辑必须同步补测试，覆盖 standalone、配置聚合、CLI 与模板路径。

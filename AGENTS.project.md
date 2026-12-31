# @uilo/cli-press — 子项目规则

> 共用规则与加载顺序：`docs/agents/AGENTS.md`；独立规则：`docs/agents.project/`。

## 定位

- 通用文档生成与翻译命令行：组件、函数库、CLI、指南，组件仓与聚合仓共用。
- 输入与输出由仓库根 `uilo.config.ts` 的 `docs.package` / `docs.site` 按角色配置（支持文件、目录、glob 与多语言映射）；`--root` / `--docs` 仅作覆盖，不依赖 ui 父仓路径。
- 支持 EJS 模板（`docs.package.input.templates`）与官方插件包 `@uilo/cli-docs-plugins`。

## 强制

- 生成物禁止手改；中文元数据/API/i18n 为源，英文翻译合并到 `docs.package.input.i18n` 的默认语言目标（默认 `src/i18n/en-US.json`），正文仍需提供中英 `content` 文件；`translate` 仅调度外部命令补缺失 key，不翻译正文或 README。
- 所有 README 必须由 `uilo-press readme` 或站点生成（`uilo-press build --readmes` / `docs.site.readmes`）产出，禁止手写；缺失报告与 i18n 路径遵循 `docs.site.output.missing` / `docs.package.input.i18n`。
- 修改解析逻辑必须同步补测试，并验证组件 standalone、配置聚合、CLI 命令、模板与自定义输入输出路径。

## 规则加载（必读）

- `docs/agents/core/document-system.md`（必读：规则分层、读取顺序、归属判定）。

# @uilo/cli-docs — 子项目规则

> 共用规则与加载顺序：`docs/agents/AGENTS.md`；独立规则：`docs/agents.project/`。

## 定位

- 通用文档生成与翻译命令行：组件、函数库、CLI、指南，组件仓与聚合仓共用。
- 输入由仓库根 `uilo.config.ts` 的 `docs.package` / `docs.site` 指定；`--root` / `--docs` 仅作覆盖，不依赖 ui 父仓路径。
- 支持 EJS 模板（`docs.package.templates` / `docs.site.templates`）与官方插件包 `@uilo/cli-docs-plugins`。

## 强制

- 生成物禁止手改；中文是唯一源，英文只写 `i18n/en-US.json` 或站点级 `docs/.uilo-docs/i18n/en-US.json`。
- 所有 README 必须由 `uilo-docs readme` 生成，禁止手写。
- 修改解析逻辑必须同步补测试，并验证组件 standalone、配置聚合、CLI 命令与模板四种路径。

## 规则加载（必读）

- `docs/agents/core/规则体系.md`（必读：规则分层、读取顺序、归属判定）。

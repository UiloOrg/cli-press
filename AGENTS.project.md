# @uilo/cli-docs — 子项目规则

> 共用规则与加载顺序：`docs/agents/AGENTS.md`；独立规则：`docs/agents.project/`。

## 定位

- 文档生成与翻译命令行，组件仓与聚合仓共用。
- 不依赖 ui 父仓路径；所有输入由 `--root` / `--docs` 指定。

## 强制

- 生成物禁止手改；中文是唯一源，英文只写 `i18n/en-US.json`。
- 修改解析逻辑必须同步补测试，并验证组件 standalone 与聚合两种模式。

## 规则加载（必读）

- `docs/agents/core/规则体系.md`（必读：规则分层、读取顺序、归属判定）。

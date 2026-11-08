# @uilo/cli-docs

Uilo 组件文档生成与翻译，组件仓与聚合仓共用。

## 安装

```bash
pnpm add -D @uilo/cli-docs
```

## 使用

```bash
uilo-docs --root packages --docs docs
uilo-docs --root . --standalone
uilo-docs translate
```

## 命令

```bash
# 组件仓：生成自身 README（不依赖父仓）
uilo-docs --root . --standalone

# 聚合仓：扫描分类目录，生成中英文页面、sidebar、总览与 README
uilo-docs --root packages --docs docs

# 增量翻译
uilo-docs translate --docs docs
```

- `--root`：组件目录或聚合目录（包含 `basic/`、`form/` 等分类）。
- `--docs`：文档站输出目录，默认 `root/../docs`。
- `--standalone`：只处理一个组件，生成 `README.md` / `README.en.md`。
- 中文是唯一源；英文缺失时写入 `docs/i18n-missing.json`。

## 规则

- 解析 `src/*.types.ts` 的 TSDoc 与 `src/meta.ts`。
- 示例按 `<ExampleKey>.vue` / `<ExampleKey>.en-US.vue` 配对，含中文却缺英文示例时失败。
- 生成物禁止手改。

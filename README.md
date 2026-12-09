# @uilo/cli-docs

Uilo 组件文档生成与翻译，组件仓与聚合仓共用。README 默认英文，包含全部示例源码与文档站组件页链接。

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
# 组件仓：生成自身 README（英文 README.md / 中文 README.zh-CN.md）
uilo-docs --root . --standalone

# 聚合仓：扫描分类目录，生成中英文页面、sidebar 与总览
uilo-docs --root packages --docs docs

# 增量翻译
uilo-docs translate --docs docs
```

- `--root`：组件目录或聚合目录（包含 `basic/`、`form/` 等分类）。
- `--docs`：文档站输出目录，默认 `root/../docs`。
- `--standalone`：只处理一个组件，生成 `README.md` / `README.zh-CN.md`。
- `UILO_DOCS_URL`：README 文档链接基址，默认 `https://uilo.dev`。
- 中文是唯一源；英文缺失时写入 `docs/i18n-missing.json`。
- README 结构同组件文档页：安装 → 使用 → 全部示例源码 → API。

## README 品牌横幅

在包 `package.json` 的 `uilo.readmeBanner` 配置后，生成的 README 顶部会展示品牌图；未配置时不输出：

```json
{
  "uilo": {
    "readmeBanner": {
      "light": "/brand/lockup.svg",
      "dark": "/brand/lockup-dark.svg",
      "alt": "Product",
      "width": 168
    }
  }
}
```

- 字符串等价于只配置 `light`；`width` 默认 168，`alt` 默认包名。
- 以 `/` 开头的地址按 `UILO_DOCS_URL` 拼成绝对地址，完整 URL 原样使用。
- 配置 `dark` 时输出 `<picture>` + `prefers-color-scheme`，未配置时输出单个 `<img>`。
- 组件与 commons / hooks / functions 共用同一配置，不区分生成模式。

## 规则

- 解析 SFC `<script>` 的 TSDoc 与 `package.json.uilo`，类型写在组件 SFC 中。
- 示例按 `<ExampleKey>.vue` / `<ExampleKey>.en-US.vue` 配对，含中文却缺英文示例时失败。
- README 生成全部示例源码并写入文档站链接；聚合仓由 `scripts/sync-readmes.mjs` 批量同步子仓 README。
- 生成物禁止手改。

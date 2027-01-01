import type {
  DocKind,
  DocSiteId,
  DocsPackageConfig,
  DocsSiteConfig,
  LocalizedText,
} from '@uilo/config/docs';

/**
 * 文档构建选项。
 * @en Options for building docs.
 */
export interface DocsBuildOptions {
  /** 仓库或当前包根目录，默认当前工作目录。 @en Repository or package root, defaults to the current working directory. */
  root?: string;
  /** 站点输出根目录，覆盖 `docs.site.output.root`。 @en Site output root overriding `docs.site.output.root`. */
  docs?: string;
  /** 只处理根目录当前包（忽略聚合站点条目），常用于单包 README 与校验。 @en Only process the package at root, ignoring aggregated site entries. */
  standalone?: boolean;
  /** 限定单个组件；校验时只校验该组件，构建时只生成它的 README。 @en Limit to one component: validate only it, or build only its README. */
  component?: string;
  /** 组件元数据文件路径，仅在 `standalone` 或 `component` 模式下生效。 @en Metadata file path, only valid with `standalone` or `component`. */
  meta?: string;
  /** 只处理指定条目（逗号分隔）。站点构建只重写选中条目的页面与 README。 @en Comma-separated entry filter; site builds only rewrite selected entry pages and READMEs. */
  only?: string;
  /** README EJS 模板路径，覆盖配置中的模板。 @en README EJS template path overriding configured templates. */
  template?: string;
  /** 非组件页面 EJS 模板路径，覆盖配置中的模板。 @en Non-component page EJS template path overriding configured templates. */
  pageTemplate?: string;
  /** 校验时同时检查已生成的 README。 @en Also validate generated README files during checks. */
  checkReadmes?: boolean;
  /** 站点构建时同时为聚合条目生成 README。 @en Also generate READMEs for aggregated entries during site builds. */
  withReadmes?: boolean;
  /** 按校验流程执行且不写入任何文件。 @en Run the validation flow without writing any files. */
  dryRun?: boolean;
}

/**
 * 构建或校验结果。
 * @en Result of a build or validation run.
 */
export interface DocsBuildResult {
  /** 本次执行模式。 @en Executed mode. */
  command: 'site' | 'readme' | 'check';
  /** 处理的条目数量。 @en Number of processed entries. */
  entries: number;
  /** 解析后的输出根目录：站点构建/校验为站点输出根，单包 README 为包根目录。 @en Resolved output root: the site output root for site builds/checks, or the package root for package README runs. */
  outputDir: string;
  /** 站点标识（单包未配置时为 `undefined`）。 @en Site identifier when configured. */
  siteId?: DocSiteId;
  /** 本次写入的 README 绝对路径。 @en Absolute paths of README files written by this run. */
  readmes: string[];
}

/**
 * 插件可读取的组件元数据摘要。
 * @en Component metadata summary exposed to plugins.
 */
export interface DocsPluginMeta {
  /** 组件名称。 @en Component name. */
  name?: string;
  /** 本地化标题。 @en Localized title. */
  title?: LocalizedText;
  /** 其他元数据字段。 @en Additional metadata fields. */
  [key: string]: unknown;
}

/**
 * 插件可读取的 props 摘要。
 * @en Prop summary exposed to plugins.
 */
export interface DocsPluginProp {
  /** prop 名称。 @en Prop name. */
  name: string;
  /** 类型文本。 @en Type text. */
  type?: string;
  /** 默认值文本。 @en Default value text. */
  default?: string;
  /** 说明文本。 @en Description text. */
  description?: string;
  /** 其他 prop 字段。 @en Additional prop fields. */
  [key: string]: unknown;
}

/**
 * 插件可读取的条目摘要。
 * @en Entry summary exposed to plugins.
 */
export interface DocsPluginEntry {
  /** 包目录绝对路径。 @en Absolute package directory. */
  dir: string;
  /** URL slug。 @en URL slug. */
  slug: string;
  /** 展示名称。 @en Display name. */
  name: string;
  /** 文档类型。 @en Documentation kind. */
  kind: DocKind;
  /** 原始包名。 @en Original package name. */
  packageName?: string;
  /** 站点分组 key。 @en Site group key. */
  group?: string;
  /** 本地化标题。 @en Localized title. */
  title?: LocalizedText;
  /** 组件元数据（组件条目）。 @en Component metadata for component entries. */
  meta?: DocsPluginMeta;
  /** 解析出的 props（组件条目）。 @en Parsed props for component entries. */
  props?: DocsPluginProp[];
  /** 其他解析字段。 @en Other parsed fields. */
  [key: string]: unknown;
}

/**
 * 插件生成的页面或文件。
 * @en Page or file emitted by a plugin.
 */
export interface DocsPluginPage {
  /** 相对 `docs.site.output.pages` 的输出路径。 @en Output path relative to `docs.site.output.pages`. */
  file: string;
  /** UTF-8 文件内容。 @en UTF-8 file content. */
  content: string;
}

/**
 * 侧边栏条目。
 * @en Sidebar item.
 */
export interface DocsSidebarItem {
  /** 显示文本。 @en Display text. */
  text: string;
  /** 链接地址。 @en Link URL. */
  link: string;
}

/**
 * 侧边栏分组。
 * @en Sidebar group.
 */
export interface DocsSidebarGroup {
  /** 分组标题。 @en Group label. */
  text: string;
  /** 分组内条目。 @en Items in the group. */
  items: DocsSidebarItem[];
}

/**
 * 顶部导航条目。
 * @en Navigation bar item.
 */
export interface DocsNavItem {
  /** 显示文本。 @en Display text. */
  text: string;
  /** 链接地址。 @en Link URL. */
  link: string;
  /** 其他导航字段。 @en Additional navigation fields. */
  [key: string]: unknown;
}

/**
 * 插件上下文，由生成器在对应钩子中传入。
 * @en Plugin context passed to plugin hooks by the generator.
 */
export interface DocsPluginContext {
  /** 仓库根目录。 @en Repository root. */
  root: string;
  /** 插件输出根目录。 @en Plugin output root. */
  docsDir: string;
  /** 站点标识。 @en Site identifier. */
  siteId?: DocSiteId;
  /** 生成语言列表。 @en Generated locales. */
  locales: string[];
  /** 当前站点条目或 `--only` 过滤后的校验条目。 @en Collected site entries or filtered entries for validation. */
  entries: DocsPluginEntry[];
  /** `--only` 过滤集合；未启用时为 `null`。 @en `--only` filter set, or `null` when disabled. */
  only: Set<string> | null;
  /** 站点配置。 @en Site configuration. */
  siteConfig?: DocsSiteConfig;
  /** 当前包配置。 @en Current package configuration. */
  packageConfig?: DocsPackageConfig;
  /** 待写出的页面；`--dry-run` / `check` 不写盘。 @en Pages queued for writing; not written in check/dry-run. */
  pages: DocsPluginPage[];
  /** 待写出的非页面文件。 @en Non-page files queued for writing. */
  files: DocsPluginPage[];
  /** 按语言收集的侧边栏分组。 @en Sidebar groups keyed by locale. */
  sidebar: Record<string, DocsSidebarGroup[]>;
  /** 按语言收集的插件导航条目，写入 `docs.site.output.nav`。 @en Navigation items keyed by locale, written to `docs.site.output.nav`. */
  nav: Record<string, DocsNavItem[]>;
  /** 校验诊断；非空会导致 `checkDocs` / `validate` 失败。 @en Validation diagnostics causing check/validate failure when non-empty. */
  diagnostics: string[];
  /** 生成站内绝对文档地址。 @en Build an absolute documentation URL for a site path. */
  siteUrl: (path: string, locale?: string) => string;
  /** 追加页面，核心统一写盘。 @en Queue a page for the core writer. */
  writePage: (file: string, content: string) => void;
  /** 追加非页面文件，核心统一写盘。 @en Queue a non-page file for the core writer. */
  emitFile: (file: string, content: string) => void;
  /** 向指定语言追加侧边栏分组。 @en Append a sidebar group for a locale. */
  addSidebar: (locale: string, group: DocsSidebarGroup) => void;
  /** 向指定语言追加导航条目。 @en Append a navigation item for a locale. */
  addNav: (locale: string, item: DocsNavItem) => void;
}

/**
 * 文档生成插件。
 * @en Plugin for the docs generator.
 */
export interface DocsPlugin {
  /** 插件名称，用于排序与诊断。 @en Plugin name used for ordering and diagnostics. */
  name: string;
  /** 执行顺序，数值越小越先执行，默认 100。 @en Execution order; lower runs first, defaults to 100. */
  order?: number;
  /** 收集条目前的钩子。 @en Hook before collecting entries. */
  beforeCollect?(ctx: DocsPluginContext): Promise<void> | void;
  /** 收集条目后的钩子。 @en Hook after collecting entries. */
  afterCollect?(ctx: DocsPluginContext): Promise<void> | void;
  /** 渲染钩子，可调用 `writePage` / `emitFile` / `addSidebar` / `addNav`。 @en Render hook for queuing pages, files, sidebar and nav items. */
  render?(ctx: DocsPluginContext): Promise<void> | void;
  /** 渲染与写盘后的钩子。 @en Hook after rendering and writing outputs. */
  afterRender?(ctx: DocsPluginContext): Promise<void> | void;
  /** 校验钩子，向 `ctx.diagnostics` 追加错误消息。 @en Validation hook appending errors to `ctx.diagnostics`. */
  validate?(ctx: DocsPluginContext): Promise<void> | void;
}

/**
 * 定义文档插件并保留类型推断。
 * @en Define a docs plugin while preserving type inference.
 * @param plugin 插件配置。 @paramEn plugin Plugin definition.
 * @returns 原样返回插件对象。 @returnsEn The plugin object unchanged.
 */
export declare const definePlugin: <T extends DocsPlugin>(plugin: T) => T;

/**
 * 按 `docs.site` 配置生成聚合文档站。
 * @en Build the aggregated documentation site from `docs.site`.
 * @param options 构建选项。 @paramEn options Build options.
 * @returns 构建结果。 @returnsEn Build result.
 */
export declare const buildSite: (options?: DocsBuildOptions) => Promise<DocsBuildResult>;

/**
 * 生成当前根目录包的 README（单包模式，不生成站点页面）。
 * @en Generate README files for the package at root in standalone mode; site pages are not generated.
 * @param options 构建选项。 @paramEn options Build options.
 * @returns 构建结果。 @returnsEn Build result.
 */
export declare const buildReadme: (options?: DocsBuildOptions) => Promise<DocsBuildResult>;

/**
 * 校验配置、条目、翻译缺失、模板与生成物，不写盘。
 * @en Validate config, entries, missing translations, templates and generated files without writing.
 * @param options 校验选项。 @paramEn options Validation options.
 * @returns 校验结果。 @returnsEn Validation result.
 */
export declare const checkDocs: (options?: DocsBuildOptions) => Promise<DocsBuildResult>;

/**
 * 文档语言残留问题。
 * @en Source-language residue issue found in target-language docs.
 */
export interface DocsLanguageIssue {
  /** 相对扫描根目录的文件路径。 @en File path relative to the scan root. */
  file: string;
  /** 残留位置标签（字段、文件名、键或 TSDoc 标签）。 @en Residue location label (field, file name, key or TSDoc tag). */
  label: string;
  /** 格式化后的残留行。 @en Formatted residue lines. */
  residue: string;
}

/**
 * 文档语言扫描统计。
 * @en Scan counts by documentation source type.
 */
export interface DocsLanguageCounts {
  /** 检查的 package.json 描述数。 @en Number of package descriptions checked. */
  packageJson: number;
  /** 检查的 README 数。 @en Number of READMEs checked. */
  readme: number;
  /** 检查的目标语言内容源数。 @en Number of target-locale content sources checked. */
  content: number;
  /** 检查的目标语言示例数。 @en Number of target-locale examples checked. */
  examples: number;
  /** 检查的目标语言语言包数。 @en Number of target-locale locale packs checked. */
  i18n: number;
  /** 检查的英文 TSDoc 片段数。 @en Number of English TSDoc segments checked. */
  tsdoc: number;
}

/**
 * 文档语言扫描选项。
 * @en Options for scanning documentation language residue.
 */
export interface DocsLanguageScanOptions {
  /** 目标语言，默认 en-US。 @en Target locale, defaults to en-US. */
  targetLocale?: string;
  /** 源语言，默认 zh-CN。 @en Source locale, defaults to zh-CN. */
  sourceLocale?: string;
  /** 追加跳过的目录名。 @en Additional directory names to skip. */
  skipDirs?: Iterable<string>;
  /** 源语言残留模式，按 sourceLocale 匹配，支持覆盖。 @en Residue patterns keyed by sourceLocale. */
  patterns?: Record<string, RegExp>;
}

/**
 * 文档语言扫描结果。
 * @en Result of scanning documentation language residue.
 */
export interface DocsLanguageScanResult {
  /** 残留问题列表。 @en List of residue issues. */
  issues: DocsLanguageIssue[];
  /** 扫描统计。 @en Scan counts. */
  counts: DocsLanguageCounts;
}

/**
 * 扫描目标语言文档中的源语言残留。
 * @en Scan target-locale docs for source-language residue.
 * @param root 扫描根目录，默认当前工作目录。 @paramEn root Scan root, defaults to the current working directory.
 * @param options 扫描选项。 @paramEn options Scan options.
 * @returns 扫描结果。 @returnsEn Scan result.
 */
export declare const scanDocsLanguage: (
  root?: string,
  options?: DocsLanguageScanOptions,
) => DocsLanguageScanResult;

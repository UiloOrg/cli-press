/**
 * 文档构建选项。
 * @en Options for building docs.
 */
export interface DocsBuildOptions {
  /** 仓库根目录。 @en Repository root. */
  root?: string;
  /** 文档目录。 @en Docs directory. */
  docs?: string;
  /** 单包模式。 @en Standalone package mode. */
  standalone?: boolean;
  /** 只处理指定组件。 @en Only process the given component. */
  component?: string;
  /** 元数据文件路径。 @en Metadata file path. */
  meta?: string;
  /** 只处理指定条目。 @en Only process specific entries. */
  only?: string;
  /** README EJS 模板路径。 @en README EJS template path. */
  template?: string;
  /** 页面 EJS 模板路径。 @en Page EJS template path. */
  pageTemplate?: string;
  /** 只校验 README。 @en Only validate README files. */
  checkReadmes?: boolean;
  /** 同时为聚合站点各条目生成 README。 @en Also generate READMEs for aggregated entries. */
  withReadmes?: boolean;
  /** 结构化日志输出。 @en Structured log output. */
  json?: boolean;
  /** 只检查不写盘。 @en Check without writing files. */
  dryRun?: boolean;
}

/**
 * 文档生成插件。
 * @en Plugin for the docs generator.
 */
export interface DocsPlugin {
  /** 插件名称。 @en Plugin name. */
  name: string;
  /** 执行顺序。 @en Execution order. */
  order?: number;
  /** 收集前钩子。 @en Hook before collecting entries. */
  beforeCollect?(ctx: unknown): Promise<void> | void;
  /** 收集后钩子。 @en Hook after collecting entries. */
  afterCollect?(ctx: unknown): Promise<void> | void;
  /** 渲染钩子。 @en Hook during rendering. */
  render?(ctx: unknown): Promise<void> | void;
  /** 渲染后钩子。 @en Hook after rendering. */
  afterRender?(ctx: unknown): Promise<void> | void;
  /** 校验钩子。 @en Hook during validation. */
  validate?(ctx: unknown): Promise<void> | void;
}

/**
 * 定义文档插件。
 * @en Define a docs plugin.
 * @param plugin 插件配置。 @paramEn plugin Plugin options.
 */
export declare const definePlugin: <T extends DocsPlugin>(plugin: T) => T;

/**
 * 按配置构建站点文档。
 * @en Build site docs from config.
 * @param options 构建选项。 @paramEn options Build options.
 */
export declare const buildSite: (options?: DocsBuildOptions) => Promise<void>;

/**
 * 生成当前包的 README。
 * @en Generate README files for the current package.
 * @param options 构建选项。 @paramEn options Build options.
 */
export declare const buildReadme: (options?: DocsBuildOptions) => Promise<void>;

/**
 * 校验文档配置与生成物。
 * @en Validate docs config and generated output.
 * @param options 构建选项。 @paramEn options Build options.
 */
export declare const checkDocs: (options?: DocsBuildOptions) => Promise<void>;

/**
 * 按当前配置执行文档生成。
 * @en Run docs generation with the current config.
 */
export declare const runDocs: () => Promise<void>;

/**
 * 解析并执行命令行参数。
 * @en Parse and run CLI arguments.
 * @param argv 命令行参数。 @paramEn argv CLI arguments.
 */
export declare const runDocsCli: (argv?: string[]) => Promise<void>;

/**
 * 执行文档命令。
 * @en Run a docs command.
 * @param options 选项与命令。 @paramEn options Options and command.
 */
export declare const runDocsCommand: (
  options?: DocsBuildOptions & { command?: string; checkReadmes?: boolean },
) => Promise<void>;

/**
 * 设置生成器配置。
 * @en Configure the docs generator.
 * @param options 构建选项。 @paramEn options Build options.
 */
export declare const configureDocs: (options?: DocsBuildOptions) => void;

/**
 * 解析命令行参数。
 * @en Parse CLI arguments.
 * @param argv 命令行参数。 @paramEn argv CLI arguments.
 */
export declare const parseArgs: (argv: string[]) => void;

/**
 * 创建插件上下文。
 * @en Create a plugin context.
 * @param options 上下文选项。 @paramEn options Context options.
 */
export declare const createPluginContext: (options: Record<string, unknown>) => unknown;

/**
 * 执行插件钩子。
 * @en Run plugin hooks.
 * @param plugins 插件列表。 @paramEn plugins Plugin list.
 * @param hook 钩子名称。 @paramEn hook Hook name.
 * @param ctx 插件上下文。 @paramEn ctx Plugin context.
 */
export declare const runPlugins: (
  plugins: DocsPlugin[],
  hook: keyof DocsPlugin,
  ctx: unknown,
) => Promise<void>;

/**
 * 写入插件输出。
 * @en Write plugin outputs.
 * @param ctx 插件上下文。 @paramEn ctx Plugin context.
 */
export declare const writePluginOutputs: (ctx: unknown) => Promise<void>;

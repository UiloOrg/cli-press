export interface DocsBuildOptions {
  root?: string;
  docs?: string;
  standalone?: boolean;
  only?: string;
  template?: string;
  pageTemplate?: string;
  checkReadmes?: boolean;
  dryRun?: boolean;
}

export interface DocsPlugin {
  name: string;
  order?: number;
  beforeCollect?(ctx: unknown): Promise<void> | void;
  afterCollect?(ctx: unknown): Promise<void> | void;
  render?(ctx: unknown): Promise<void> | void;
  afterRender?(ctx: unknown): Promise<void> | void;
  validate?(ctx: unknown): Promise<void> | void;
}

export declare const definePlugin: <T extends DocsPlugin>(plugin: T) => T;
export declare const buildSite: (options?: DocsBuildOptions) => Promise<void>;
export declare const buildReadme: (options?: DocsBuildOptions) => Promise<void>;
export declare const checkDocs: (options?: DocsBuildOptions) => Promise<void>;
export declare const runDocs: () => Promise<void>;
export declare const runDocsCli: (argv?: string[]) => Promise<void>;
export declare const configureDocs: (options?: DocsBuildOptions) => void;
export declare const parseArgs: (argv: string[]) => void;
export declare const createPluginContext: (options: Record<string, unknown>) => unknown;
export declare const runPlugins: (
  plugins: DocsPlugin[],
  hook: keyof DocsPlugin,
  ctx: unknown,
) => Promise<void>;
export declare const writePluginOutputs: (ctx: unknown) => Promise<void>;

import { configureDocs, runDocs } from './generate.mjs';

export { configureDocs, parseArgs, runDocs, runDocsCli, runDocsCommand } from './generate.mjs';
export { createPluginContext, definePlugin, runPlugins, writePluginOutputs } from './plugins.mjs';

const runWith = async (options, command) => {
  configureDocs({ ...options, command });
  await runDocs();
};

export const buildSite = (options = {}) => runWith(options, '');

export const buildReadme = (options = {}) => runWith({ ...options, standalone: true }, 'readme');

export const checkDocs = (options = {}) => runWith(options, 'check');

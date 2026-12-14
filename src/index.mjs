import { configureDocs, runDocs } from './generate.mjs';

export { configureDocs, definePlugin, parseArgs, runDocs, runDocsCli } from './generate.mjs';
export { createPluginContext, runPlugins, writePluginOutputs } from './plugins.mjs';

const runWith = async (options, command) => {
  configureDocs({ ...options, command });
  await runDocs();
};

export const buildSite = (options = {}) => runWith(options, '');

export const buildReadme = (options = {}) => runWith({ ...options, standalone: true }, 'readme');

export const checkDocs = (options = {}) => runWith(options, 'check');

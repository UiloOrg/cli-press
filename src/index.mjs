import { configureDocs, runDocs } from './generate.mjs';

export { scanDocsLanguage } from './language-check.mjs';
export { definePlugin } from './plugins.mjs';

const runWith = async (options, command) => {
  configureDocs({ ...options, command });
  return runDocs();
};

export const buildSite = (options = {}) => runWith(options, '');

export const buildReadme = (options = {}) => runWith({ ...options, standalone: true }, 'readme');

export const checkDocs = (options = {}) => runWith(options, 'check');

import { defineUiloConfig } from '@uilo/config/docs';

export default defineUiloConfig({
  docs: {
    package: {
      kind: 'library',
      name: '@uilo/cli-docs',
      slug: 'cli-docs',
      siteId: 'cli',
      sitePath: 'packages/cli-docs',
      category: { 'zh-CN': '工具', 'en-US': 'Tools' },
      since: '0.3.5',
    },
  },
});

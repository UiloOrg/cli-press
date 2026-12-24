import { defineUiloConfig } from '@uilo/config/docs';

export default defineUiloConfig({
  cli: {
    i18n: {
      source: 'zh-CN',
      default: 'en-US',
      locales: ['zh-CN', 'en-US'],
      dir: 'locales',
    },
  },
  docs: {
    package: {
      title: { 'zh-CN': 'Uilo Press', 'en-US': 'Uilo Press' },
      summary: {
        'zh-CN':
          '从配置、TSDoc 与内容源生成组件、函数库、CLI 和指南文档，校验 README、模板与 i18n 缺失。',
        'en-US':
          'Generates component, library, CLI and guide docs from config, TSDoc and content sources, validating READMEs, templates and missing i18n.',
      },
      whenToUse: {
        'zh-CN':
          '生成与校验包/站点的组件、函数库、CLI 与指南文档，按配置产出 README，并可调度外部命令补齐缺失英文 i18n 文案时使用。',
        'en-US':
          'Use to generate and validate component, library, CLI and guide docs for packages or sites, produce README files from config, and dispatch an external command to fill missing English i18n copy.',
      },
      kind: 'cli',
      name: '@uilo/cli-press',
      slug: 'cli-press',
      readmeApi: 'collapsible',
      siteId: 'cli',
      sitePath: 'cli/cli-press',
      category: { 'zh-CN': '文档工具链', 'en-US': 'Docs Toolchain' },
      since: '0.3.5',
    },
  },
});

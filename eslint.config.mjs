import config from '@uilo/lint-config/eslint';

export default [
  ...config,
  {
    files: ['src/**/*.mjs'],
    languageOptions: { sourceType: 'module' },
    rules: {
      'no-console': 'off',
      'sonarjs/cognitive-complexity': 'off',
      'sonarjs/no-duplicate-string': 'off',
      complexity: 'off',
      'max-statements': 'off',
    },
  },
];

import assert from 'node:assert/strict';
import test from 'node:test';

import { findSourceLocaleResidue } from '../src/language.mjs';

test('source locale residue ignores source locale and language switch line', () => {
  assert.deepEqual(
    findSourceLocaleResidue('中文内容。', { locale: 'zh-CN', sourceLocale: 'zh-CN' }),
    [],
  );
  assert.deepEqual(
    findSourceLocaleResidue('English | [简体中文](README.zh-CN.md)\n\nEnglish docs.', {
      locale: 'en-US',
      sourceLocale: 'zh-CN',
      skipLanguageSwitch: true,
    }),
    [],
  );
});

test('source locale residue reports Chinese text and full-width punctuation in English content', () => {
  const hits = findSourceLocaleResidue('English line\n中文示例\n**When to use**：example', {
    locale: 'en-US',
    sourceLocale: 'zh-CN',
  });
  assert.deepEqual(
    hits.map((hit) => hit.line),
    [2, 3],
  );
});

test('source locale residue supports zh variants and configurable patterns', () => {
  const jaHits = findSourceLocaleResidue('日本語の残り', {
    locale: 'en-US',
    sourceLocale: 'ja-JP',
    patterns: { 'ja-JP': /[\u3040-\u30ff]/ },
  });
  assert.equal(jaHits.length, 1);
  const zhTw = findSourceLocaleResidue('繁體中文殘留', {
    locale: 'en-US',
    sourceLocale: 'zh-TW',
  });
  assert.equal(zhTw.length, 1);
  assert.deepEqual(
    findSourceLocaleResidue('English only', {
      locale: 'en-US',
      sourceLocale: 'en-US',
      patterns: { 'en-US': /English/ },
    }),
    [],
  );
});

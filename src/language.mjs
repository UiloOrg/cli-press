const SOURCE_RESIDUE_PATTERNS = {
  'zh-CN': /[\u4e00-\u9fff\u3000-\u303f\uff00-\uffef]/,
};

const LANGUAGE_SWITCH_LINE = /^(?:English\s*\|\s*\[简体中文\]|简体中文\s*\|\s*\[English\])/;

/** 按 locale 查找源语言残留；源语言文件本身与语言切换行不计入残留。 */
export const findSourceLocaleResidue = (
  text,
  { locale, sourceLocale = 'zh-CN', skipLanguageSwitch = false } = {},
) => {
  if (!locale || locale === sourceLocale) return [];
  const pattern = SOURCE_RESIDUE_PATTERNS[sourceLocale];
  if (!pattern) return [];
  const hits = [];
  String(text ?? '')
    .split(/\r?\n/)
    .forEach((line, index) => {
      if (skipLanguageSwitch && LANGUAGE_SWITCH_LINE.test(line.trim())) return;
      if (pattern.test(line)) {
        hits.push({ line: index + 1, text: line.trim().slice(0, 160) });
      }
    });
  return hits;
};

export const formatSourceLocaleResidue = (hits) =>
  hits.map((hit) => `L${hit.line}: ${hit.text}`).join('; ');

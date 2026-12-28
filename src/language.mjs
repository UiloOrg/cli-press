const SOURCE_RESIDUE_PATTERNS = {
  'zh-CN': /[\u4e00-\u9fff\u3000-\u303f\uff00-\uffef]/,
};

const LANGUAGE_SWITCH_LINE = /^(?:English\s*\|\s*\[简体中文\]|简体中文\s*\|\s*\[English\])/;

/** 解析源语言残留检测模式：支持调用方覆盖 patterns，中文变体回退 zh-CN。 */
export const resolveSourceLocalePattern = (sourceLocale, patterns = SOURCE_RESIDUE_PATTERNS) => {
  if (!sourceLocale) return null;
  const configured = patterns?.[sourceLocale];
  if (configured && typeof configured.test === 'function') return configured;
  if (/^zh(?:-|$)/i.test(sourceLocale)) {
    const chinese = patterns?.['zh-CN'];
    return chinese && typeof chinese.test === 'function' ? chinese : null;
  }
  return null;
};

/** 按 locale 查找源语言残留；源语言文件本身与语言切换行不计入残留。 */
export const findSourceLocaleResidue = (
  text,
  { locale, sourceLocale = 'zh-CN', skipLanguageSwitch = false, patterns } = {},
) => {
  if (!locale || locale === sourceLocale) return [];
  const pattern = resolveSourceLocalePattern(sourceLocale, patterns);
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

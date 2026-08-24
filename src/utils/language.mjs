/**
 * Canonicalize the Unicode locale form accepted by browsers and Intl APIs.
 * This covers the practical BCP 47 language tags used by HTML, feeds and posts.
 *
 * @param {unknown} value
 * @returns {string | null}
 */
export function canonicalLanguageTag(value) {
  const input = String(value ?? '').trim();
  if (!input) return null;
  try {
    return Intl.getCanonicalLocales(input)[0] ?? null;
  } catch {
    return null;
  }
}

/**
 * Open Graph locales use language_REGION rather than a full BCP 47 tag.
 * Infer a region when the post only specifies a language, and omit script/
 * variant/extension subtags which are not part of the og:locale grammar.
 *
 * @param {string} languageTag
 */
export function openGraphLocale(languageTag) {
  const canonical = canonicalLanguageTag(languageTag);
  if (!canonical) return 'en_US';
  const locale = new Intl.Locale(canonical);
  const region = locale.region ?? locale.maximize().region;
  return region ? `${locale.language}_${region}` : locale.language;
}

// Current values in giscus/giscus i18n.js. Some upstream keys intentionally
// differ from BCP 47 (Greek: gr, Khmer: kh, BCMS: hbs).
const GISCUS_BASE_LANGUAGES = new Set([
  'ar', 'be', 'bg', 'ca', 'cs', 'da', 'de', 'en', 'eo', 'es', 'eu', 'fa',
  'fr', 'gsw', 'he', 'hu', 'id', 'it', 'ja', 'ko', 'nl', 'pl', 'pt', 'ro',
  'ru', 'th', 'tr', 'uk', 'uz', 'vi',
]);

/** Map a post language to a locale that giscus actually ships. */
export function giscusLanguage(languageTag) {
  const canonical = canonicalLanguageTag(languageTag);
  if (!canonical) return 'en';
  const locale = new Intl.Locale(canonical);
  const { language } = locale;

  if (language === 'zh') {
    if (locale.region === 'CN') return 'zh-CN';
    if (locale.region === 'HK') return 'zh-HK';
    if (locale.region === 'TW') return 'zh-TW';
    const script = locale.script ?? locale.maximize().script;
    return script === 'Hant' ? 'zh-Hant' : 'zh-Hans';
  }
  if (language === 'el') return 'gr';
  if (language === 'km') return 'kh';
  if (language === 'bs' || language === 'hr' || language === 'sr') return 'hbs';
  return GISCUS_BASE_LANGUAGES.has(language) ? language : 'en';
}

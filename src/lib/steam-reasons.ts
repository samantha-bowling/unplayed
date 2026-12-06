import { supabase } from '@/integrations/supabase/client';

/**
 * "Give me a reason": the most recent positive Steam reviews of a game, in the reader's language
 * (fetch-steam-reviews, levels 0 → 1 → 2: recent positive in their language, any positive in their
 * language, any positive in English).
 */

/** Browser language tags → Steam's API language codes. Unknown languages fall back to English. */
const STEAM_CODES: Record<string, string> = {
  ar: 'arabic',
  bg: 'bulgarian',
  'zh-cn': 'schinese',
  'zh-sg': 'schinese',
  'zh-hans': 'schinese',
  'zh-tw': 'tchinese',
  'zh-hk': 'tchinese',
  'zh-hant': 'tchinese',
  zh: 'schinese',
  cs: 'czech',
  da: 'danish',
  nl: 'dutch',
  en: 'english',
  fi: 'finnish',
  fr: 'french',
  de: 'german',
  el: 'greek',
  hu: 'hungarian',
  id: 'indonesian',
  it: 'italian',
  ja: 'japanese',
  ko: 'koreana',
  no: 'norwegian',
  nb: 'norwegian',
  nn: 'norwegian',
  pl: 'polish',
  'pt-br': 'brazilian',
  pt: 'portuguese',
  ro: 'romanian',
  ru: 'russian',
  es: 'spanish',
  'es-es': 'spanish',
  sv: 'swedish',
  th: 'thai',
  tr: 'turkish',
  uk: 'ukrainian',
  vi: 'vietnamese',
};

/** The reader's Steam language, from the browser's preferred languages (first one Steam knows). */
export function steamLanguage(tags: readonly string[] = typeof navigator === 'undefined' ? [] : navigator.languages ?? [navigator.language]): string {
  for (const raw of tags) {
    const tag = raw.toLowerCase();
    if (STEAM_CODES[tag]) return STEAM_CODES[tag];
    // Spanish outside Spain → Steam's Latin American Spanish
    if (tag.startsWith('es-')) return 'latam';
    const base = tag.split('-')[0];
    if (STEAM_CODES[base]) return STEAM_CODES[base];
  }
  return 'english';
}

/** Steam's language codes, as words for the note under an English fallback. */
export const LANGUAGE_NAMES: Record<string, string> = {
  schinese: 'Simplified Chinese',
  tchinese: 'Traditional Chinese',
  koreana: 'Korean',
  brazilian: 'Brazilian Portuguese',
  latam: 'Latin American Spanish',
};
export const languageName = (code: string) => LANGUAGE_NAMES[code] ?? code.charAt(0).toUpperCase() + code.slice(1);

export interface RawReview {
  review: string;
  timestamp_created: number;
  voted_up: boolean;
  language?: string;
  author?: { playtime_forever?: number; playtime_at_review?: number };
}

export interface Reason {
  /** a few sentences, cleaned of Steam's markup */
  text: string;
  /** the reviewer's hours in the game when they wrote it */
  hours: number | null;
  /** when it was written (ms) */
  at: number;
  /** Steam's language code of the review */
  language: string;
}

/** Strip Steam's BBCode, links and runs of whitespace. */
export function cleanReview(raw: string): string {
  return raw
    .replace(/\[url=[^\]]*\]|\[\/url\]/gi, '')
    .replace(/\[\/?[a-z0-9*]+(=[^\]]*)?\]/gi, ' ')
    .replace(/https?:\/\/\S+/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Up to `max` characters, ending at a sentence when one fits. */
export function excerpt(text: string, max = 280): string {
  if (text.length <= max) return text;
  const cut = text.slice(0, max);
  const end = Math.max(cut.lastIndexOf('. '), cut.lastIndexOf('! '), cut.lastIndexOf('? '));
  return end > max * 0.4 ? cut.slice(0, end + 1) : `${cut.slice(0, max - 1).trimEnd()}…`;
}

/**
 * The reasons worth showing, newest first: positive, and long enough to say something (one-word
 * "10/10"s and ASCII art don't make the cut).
 */
export function toReasons(reviews: RawReview[], language: string): Reason[] {
  return reviews
    .filter((r) => r.voted_up)
    .map((r) => ({ r, text: cleanReview(r.review) }))
    .filter(({ text }) => text.length >= 40 && /[\p{L}]{3,}/u.test(text) && (text.match(/[\p{L}\p{N}]/gu)?.length ?? 0) / text.length > 0.5)
    .sort((a, b) => b.r.timestamp_created - a.r.timestamp_created)
    .map(({ r, text }) => {
      const minutes = r.author?.playtime_at_review ?? r.author?.playtime_forever ?? null;
      return { text: excerpt(text), hours: minutes == null ? null : Math.round(minutes / 60), at: r.timestamp_created * 1000, language: r.language ?? language };
    });
}

/** Ask Steam (through fetch-steam-reviews) for reasons, falling back level by level. */
export async function fetchReasons(appId: number, language = steamLanguage()): Promise<{ reasons: Reason[]; language: string; scoreDesc: string | null }> {
  for (let level = 0; level <= 2; level++) {
    const { data, error } = await supabase.functions.invoke('fetch-steam-reviews', { body: { gameId: appId, fallbackLevel: level, language } });
    if (error) throw error;
    if (!data?.success) {
      if (data?.needsFallback) continue;
      throw new Error(data?.error || 'No reviews');
    }
    const lang = data.data?.language ?? (level === 2 ? 'english' : language);
    const reasons = toReasons(data.data?.reviews ?? [], lang);
    if (reasons.length || level === 2) return { reasons, language: lang, scoreDesc: data.data?.query_summary?.review_score_desc ?? null };
  }
  return { reasons: [], language, scoreDesc: null };
}

// ---- TRANSLATE (English fallback → the reader's language), with the browser's own on-device translator
// (Chrome / Edge desktop: the Translator API). No server and nothing leaves the device. Where the browser
// has no translator for the pair, the button doesn't show.

/** Steam's API language code → the BCP 47 tag the Translator API takes. */
const BCP47: Record<string, string> = {
  arabic: 'ar', bulgarian: 'bg', schinese: 'zh', tchinese: 'zh-Hant', czech: 'cs', danish: 'da', dutch: 'nl',
  english: 'en', finnish: 'fi', french: 'fr', german: 'de', greek: 'el', hungarian: 'hu', indonesian: 'id',
  italian: 'it', japanese: 'ja', koreana: 'ko', norwegian: 'no', polish: 'pl', portuguese: 'pt', brazilian: 'pt',
  romanian: 'ro', russian: 'ru', spanish: 'es', latam: 'es', swedish: 'sv', thai: 'th', turkish: 'tr',
  ukrainian: 'uk', vietnamese: 'vi',
};
export const bcp47 = (steamCode: string) => BCP47[steamCode] ?? 'en';

interface BrowserTranslator {
  translate(text: string): Promise<string>;
}
interface TranslatorStatic {
  availability(o: { sourceLanguage: string; targetLanguage: string }): Promise<'available' | 'downloadable' | 'downloading' | 'unavailable'>;
  create(o: {
    sourceLanguage: string;
    targetLanguage: string;
    monitor?: (m: EventTarget) => void;
  }): Promise<BrowserTranslator>;
}
const translatorApi = (): TranslatorStatic | null =>
  typeof self !== 'undefined' && 'Translator' in self ? ((self as unknown as { Translator: TranslatorStatic }).Translator ?? null) : null;

/** Can this browser translate between these two Steam languages (now, or after a download)? */
export async function canTranslate(from: string, to: string): Promise<boolean> {
  const api = translatorApi();
  if (!api || bcp47(from) === bcp47(to)) return false;
  try {
    return (await api.availability({ sourceLanguage: bcp47(from), targetLanguage: bcp47(to) })) !== 'unavailable';
  } catch {
    return false;
  }
}

/** Translate (call from a click: the first use may download a language pack). */
export async function translateText(text: string, from: string, to: string, onProgress?: (loaded: number) => void): Promise<string> {
  const api = translatorApi();
  if (!api) throw new Error('No translator in this browser');
  const translator = await api.create({
    sourceLanguage: bcp47(from),
    targetLanguage: bcp47(to),
    monitor: (m) => m.addEventListener('downloadprogress', (e) => onProgress?.((e as unknown as { loaded: number }).loaded)),
  });
  return translator.translate(text);
}

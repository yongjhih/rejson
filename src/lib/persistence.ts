import type { CodecType, JwtMeta } from '@/core/types';
import type { CodecFilter } from '@/components/RecursiveTreeInspector';
import type { Locale } from '@/i18n/translations';

export type ThemeMode = 'light' | 'dark';
export type InspectorMode = 'editor' | 'tree';

export interface UiPreferences {
  theme?: ThemeMode;
  locale?: Locale;
  vimEnabled?: boolean;
  inspectorMode?: InspectorMode;
  splitPercent?: number;
  minBase64Length?: number;
}

export interface TabSessionSnapshot {
  sampleId?: string;
  rawJson?: string;
  isCustomRaw?: boolean;
  overrides?: Record<string, CodecType>;
  codecFilter?: CodecFilter;
  selectedWrapperId?: string | null;
  jwtMetaPublic?: Record<string, Omit<Partial<JwtMeta>, 'secret'>>;
}

const PREFS_KEY = 'rejson-prefs-v1';
const HISTORY_STATE_KEY = 'rejsonSessionV1';
const MAX_PERSISTED_RAW_CHARS = 500_000;

const VALID_CODECS = new Set<string>([
  'raw',
  'escaped-json',
  'base64',
  'base64url',
  'jwt',
  'url',
  'yaml',
  'toml',
  'csv',
  'tsv',
]);
const VALID_FILTERS = new Set<string>(['all', 'escaped-json', 'base64', 'jwt', 'url']);

export function sanitizeJwtMetaForPersistence(
  cache: Record<string, Partial<JwtMeta>>
): Record<string, Omit<Partial<JwtMeta>, 'secret'>> {
  const out: Record<string, Omit<Partial<JwtMeta>, 'secret'>> = {};
  for (const [key, meta] of Object.entries(cache)) {
    if (!meta) continue;
    const { secret: _omitted, ...safe } = meta;
    void _omitted;
    out[key] = safe;
  }
  return out;
}

export function loadUiPreferences(): UiPreferences {
  if (typeof window === 'undefined') return {};
  const prefs: UiPreferences = {};
  try {
    const raw = window.localStorage.getItem(PREFS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Record<string, unknown>;
      if (parsed.theme === 'light' || parsed.theme === 'dark') {
        prefs.theme = parsed.theme;
      }
      if (
        parsed.locale === 'zh-TW' ||
        parsed.locale === 'en' ||
        parsed.locale === 'ja' ||
        parsed.locale === 'ko'
      ) {
        prefs.locale = parsed.locale;
      }
      if (typeof parsed.vimEnabled === 'boolean') {
        prefs.vimEnabled = parsed.vimEnabled;
      }
      if (parsed.inspectorMode === 'editor' || parsed.inspectorMode === 'tree') {
        prefs.inspectorMode = parsed.inspectorMode;
      }
      if (
        typeof parsed.splitPercent === 'number' &&
        Number.isFinite(parsed.splitPercent)
      ) {
        prefs.splitPercent = Math.min(72, Math.max(28, parsed.splitPercent));
      }
      if (
        typeof parsed.minBase64Length === 'number' &&
        [8, 12, 16, 24, 32].includes(parsed.minBase64Length)
      ) {
        prefs.minBase64Length = parsed.minBase64Length;
      }
    }
    // Backward compatibility with legacy single keys
    if (!prefs.theme) {
      const legacyTheme = window.localStorage.getItem('rejson-theme');
      if (legacyTheme === 'light' || legacyTheme === 'dark') {
        prefs.theme = legacyTheme;
      }
    }
    if (!prefs.locale) {
      const legacyLocale = window.localStorage.getItem('rejson-locale');
      if (
        legacyLocale === 'zh-TW' ||
        legacyLocale === 'en' ||
        legacyLocale === 'ja' ||
        legacyLocale === 'ko'
      ) {
        prefs.locale = legacyLocale;
      }
    }
  } catch {
    // Ignore restricted storage environments
  }
  return prefs;
}

export function saveUiPreferences(prefs: UiPreferences): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
    if (prefs.theme) {
      window.localStorage.setItem('rejson-theme', prefs.theme);
    }
    if (prefs.locale) {
      window.localStorage.setItem('rejson-locale', prefs.locale);
    }
  } catch {
    // Ignore restricted storage environments
  }
}

export function loadTabSessionSnapshot(): TabSessionSnapshot {
  if (typeof window === 'undefined') return {};
  try {
    const state = window.history.state as Record<string, unknown> | null;
    const raw = state?.[HISTORY_STATE_KEY];
    if (!raw || typeof raw !== 'object') return {};
    const rec = raw as Record<string, unknown>;
    const out: TabSessionSnapshot = {};

    if (typeof rec.sampleId === 'string') out.sampleId = rec.sampleId;
    if (typeof rec.rawJson === 'string') out.rawJson = rec.rawJson;
    if (typeof rec.isCustomRaw === 'boolean') out.isCustomRaw = rec.isCustomRaw;
    if (typeof rec.codecFilter === 'string' && VALID_FILTERS.has(rec.codecFilter)) {
      out.codecFilter = rec.codecFilter as CodecFilter;
    }
    if (
      typeof rec.selectedWrapperId === 'string' ||
      rec.selectedWrapperId === null
    ) {
      out.selectedWrapperId = rec.selectedWrapperId;
    }
    if (rec.overrides && typeof rec.overrides === 'object' && !Array.isArray(rec.overrides)) {
      const cleanOverrides: Record<string, CodecType> = {};
      for (const [k, v] of Object.entries(rec.overrides as Record<string, unknown>)) {
        if (typeof v === 'string' && VALID_CODECS.has(v)) {
          cleanOverrides[k] = v as CodecType;
        }
      }
      out.overrides = cleanOverrides;
    }
    if (
      rec.jwtMetaPublic &&
      typeof rec.jwtMetaPublic === 'object' &&
      !Array.isArray(rec.jwtMetaPublic)
    ) {
      out.jwtMetaPublic = sanitizeJwtMetaForPersistence(
        rec.jwtMetaPublic as Record<string, Partial<JwtMeta>>
      );
    }
    return out;
  } catch {
    return {};
  }
}

export function saveTabSessionSnapshot(snapshot: TabSessionSnapshot): void {
  if (typeof window === 'undefined') return;
  try {
    const safeSnapshot: TabSessionSnapshot = {
      ...snapshot,
      rawJson:
        snapshot.rawJson && snapshot.rawJson.length <= MAX_PERSISTED_RAW_CHARS
          ? snapshot.rawJson
          : undefined,
      jwtMetaPublic: snapshot.jwtMetaPublic
        ? sanitizeJwtMetaForPersistence(snapshot.jwtMetaPublic)
        : undefined,
    };
    const current =
      window.history.state && typeof window.history.state === 'object'
        ? (window.history.state as Record<string, unknown>)
        : {};
    window.history.replaceState(
      { ...current, [HISTORY_STATE_KEY]: safeSnapshot },
      ''
    );
  } catch {
    // Ignore restricted history API environments
  }
}

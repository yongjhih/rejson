import type { UrlMeta } from './types';

export interface ParsedUrlParts {
  origin: string;
  pathname: string;
  query: Record<string, string | string[]>;
  hash: string;
  meta: UrlMeta;
}

const URL_SCHEME_RE = /^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//;
const ENCODED_URL_SCHEME_RE = /^https?%3A%2F%2F/i;

function parseRawQuery(rawSearch: string): {
  query: Record<string, string | string[]>;
  spaceAsPlus: boolean;
} {
  const query: Record<string, string | string[]> = {};
  const trimmed = rawSearch.startsWith('?') ? rawSearch.slice(1) : rawSearch;
  if (!trimmed) {
    return { query, spaceAsPlus: false };
  }

  let plusCount = 0;
  let pct20Count = 0;
  for (const part of trimmed.split('&')) {
    if (!part) continue;
    const eqIdx = part.indexOf('=');
    const rawKey = eqIdx === -1 ? part : part.slice(0, eqIdx);
    const rawVal = eqIdx === -1 ? '' : part.slice(eqIdx + 1);
    if (rawVal.includes('+') || rawKey.includes('+')) plusCount++;
    if (/%20/i.test(rawVal) || /%20/i.test(rawKey)) pct20Count++;

    const decodePart = (s: string) => {
      try {
        return decodeURIComponent(s.replace(/\+/g, ' '));
      } catch {
        return s;
      }
    };

    const key = decodePart(rawKey);
    const val = decodePart(rawVal);
    if (Object.prototype.hasOwnProperty.call(query, key)) {
      const existing = query[key];
      if (Array.isArray(existing)) {
        existing.push(val);
      } else {
        query[key] = [existing, val];
      }
    } else {
      query[key] = val;
    }
  }

  return { query, spaceAsPlus: plusCount > pct20Count };
}

export function detectUrl(
  input: string,
  options: { requireParams?: boolean } = {}
): ParsedUrlParts | null {
  const trimmed = input.trim();
  if (!trimmed || /\s/.test(trimmed)) return null;

  let wasPercentEncoded = false;
  let candidate = trimmed;

  if (ENCODED_URL_SCHEME_RE.test(trimmed)) {
    try {
      const decoded = decodeURIComponent(trimmed);
      if (URL_SCHEME_RE.test(decoded)) {
        candidate = decoded;
        wasPercentEncoded = true;
      }
    } catch {
      return null;
    }
  } else if (!URL_SCHEME_RE.test(trimmed)) {
    return null;
  }

  let parsed: URL;
  try {
    parsed = new URL(candidate);
  } catch {
    return null;
  }

  // Must have a host (or non-empty path for custom schemes)
  if (!parsed.host && (!parsed.pathname || parsed.pathname === '/')) {
    return null;
  }

  const hasQuery = parsed.search.length > 1;
  const hasHash = parsed.hash.length > 1;

  // Inside JSON documents, avoid expanding bare origin/endpoint strings (e.g. JWT `iss` URLs)
  // unless they carry query params, hash fragments, or outer percent-encoding.
  if (options.requireParams && !hasQuery && !hasHash && !wasPercentEncoded) {
    return null;
  }

  const { query, spaceAsPlus } = parseRawQuery(parsed.search);
  const origin =
    parsed.origin !== 'null'
      ? parsed.origin
      : `${parsed.protocol}//${parsed.host}`;

  return {
    origin,
    pathname: parsed.pathname,
    query,
    hash: hasHash ? parsed.hash.slice(1) : '',
    meta: {
      protocol: parsed.protocol,
      origin,
      hasQuery,
      hasHash,
      spaceAsPlus,
      wasPercentEncoded,
    },
  };
}

function encodeQueryToken(value: string, spaceAsPlus: boolean): string {
  const encoded = encodeURIComponent(value);
  return spaceAsPlus ? encoded.replace(/%20/g, '+') : encoded;
}

export function encodeUrlFromDecoded(
  decoded: Record<string, unknown>,
  meta: UrlMeta
): string {
  const origin =
    typeof decoded.origin === 'string' && decoded.origin.length > 0
      ? decoded.origin.replace(/\/+$/, '')
      : meta.origin;

  let pathname =
    typeof decoded.pathname === 'string' ? decoded.pathname : '';
  if (pathname && !pathname.startsWith('/')) {
    pathname = `/${pathname}`;
  }

  const queryPairs: string[] = [];
  const rawQuery = decoded.query;
  if (rawQuery && typeof rawQuery === 'object' && !Array.isArray(rawQuery)) {
    for (const [key, val] of Object.entries(rawQuery as Record<string, unknown>)) {
      if (val === undefined) continue;
      const encKey = encodeQueryToken(key, meta.spaceAsPlus);
      if (Array.isArray(val)) {
        for (const item of val) {
          queryPairs.push(
            `${encKey}=${encodeQueryToken(String(item ?? ''), meta.spaceAsPlus)}`
          );
        }
      } else {
        queryPairs.push(
          `${encKey}=${encodeQueryToken(String(val ?? ''), meta.spaceAsPlus)}`
        );
      }
    }
  }

  const searchPart = queryPairs.length > 0 ? `?${queryPairs.join('&')}` : '';
  const hashVal = typeof decoded.hash === 'string' ? decoded.hash : '';
  const hashPart = hashVal
    ? hashVal.startsWith('#')
      ? hashVal
      : `#${hashVal}`
    : '';

  // Avoid trailing bare '/' if original URL had none and pathname is '/'
  const pathPart = pathname === '/' && !searchPart && !hashPart ? '' : pathname;
  const fullUrl = `${origin}${pathPart}${searchPart}${hashPart}`;
  return meta.wasPercentEncoded ? encodeURIComponent(fullUrl) : fullUrl;
}

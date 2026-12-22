const BASE64_CHARS =
  'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

const BASE64_LOOKUP = new Uint8Array(128).fill(255);
for (let i = 0; i < BASE64_CHARS.length; i++) {
  BASE64_LOOKUP[BASE64_CHARS.charCodeAt(i)] = i;
}
BASE64_LOOKUP['-'.charCodeAt(0)] = 62;
BASE64_LOOKUP['_'.charCodeAt(0)] = 63;

const textEncoder = new TextEncoder();
const textDecoderFatal = new TextDecoder('utf-8', { fatal: true });

export interface Base64EncodeOptions {
  isUrlSafe: boolean;
  hasPadding: boolean;
}

export function encodeBytesToBase64(
  bytes: Uint8Array,
  options: Base64EncodeOptions
): string {
  let out = '';
  const len = bytes.length;
  for (let i = 0; i < len; i += 3) {
    const b0 = bytes[i];
    const b1 = i + 1 < len ? bytes[i + 1] : 0;
    const b2 = i + 2 < len ? bytes[i + 2] : 0;

    out += BASE64_CHARS[(b0 >> 2) & 0x3f];
    out += BASE64_CHARS[((b0 & 0x03) << 4) | ((b1 >> 4) & 0x0f)];
    if (i + 1 < len) {
      out += BASE64_CHARS[((b1 & 0x0f) << 2) | ((b2 >> 6) & 0x03)];
    } else if (options.hasPadding) {
      out += '=';
    }
    if (i + 2 < len) {
      out += BASE64_CHARS[b2 & 0x3f];
    } else if (options.hasPadding) {
      out += '=';
    }
  }

  if (options.isUrlSafe) {
    out = out.replace(/\+/g, '-').replace(/\//g, '_');
  }
  if (!options.hasPadding) {
    out = out.replace(/=+$/, '');
  }
  return out;
}

export function encodeUtf8ToBase64(
  text: string,
  options: Base64EncodeOptions
): string {
  return encodeBytesToBase64(textEncoder.encode(text), options);
}

export function decodeBase64ToBytes(input: string): Uint8Array | null {
  if (!input || input.length === 0) return null;

  // Reject whitespace or invalid characters
  const isStd = /^[A-Za-z0-9+/]+={0,2}$/.test(input);
  const isUrl = /^[A-Za-z0-9\-_]+={0,2}$/.test(input);
  if (!isStd && !isUrl) return null;

  const stripped = input.replace(/=+$/, '');
  if (stripped.length === 0 || stripped.length % 4 === 1) return null;

  // If padding is present, total length must be multiple of 4
  if (input.includes('=') && input.length % 4 !== 0) return null;

  const outLen = Math.floor((stripped.length * 3) / 4);
  const bytes = new Uint8Array(outLen);

  let byteIdx = 0;
  for (let i = 0; i < stripped.length; i += 4) {
    const c0 = BASE64_LOOKUP[stripped.charCodeAt(i)];
    const c1 = BASE64_LOOKUP[stripped.charCodeAt(i + 1)];
    const c2 = i + 2 < stripped.length ? BASE64_LOOKUP[stripped.charCodeAt(i + 2)] : 0;
    const c3 = i + 3 < stripped.length ? BASE64_LOOKUP[stripped.charCodeAt(i + 3)] : 0;

    if (c0 === 255 || c1 === 255 || c2 === 255 || c3 === 255) return null;

    bytes[byteIdx++] = (c0 << 2) | (c1 >> 4);
    if (i + 2 < stripped.length && byteIdx < outLen) {
      bytes[byteIdx++] = ((c1 & 0x0f) << 4) | (c2 >> 2);
    }
    if (i + 3 < stripped.length && byteIdx < outLen) {
      bytes[byteIdx++] = ((c2 & 0x03) << 6) | c3;
    }
  }

  // Canonical re-encode check to reject trailing non-zero unused bits
  const hasPadding = input.includes('=');
  const isUrlSafe = /[-_]/.test(input);
  const reEncoded = encodeBytesToBase64(bytes, { isUrlSafe, hasPadding });
  if (reEncoded !== input) {
    // Allow standard alphabet without +/- treated as url-safe if matching
    const alt = encodeBytesToBase64(bytes, { isUrlSafe: !isUrlSafe, hasPadding });
    if (alt !== input) return null;
  }

  return bytes;
}

export function isReadableUtf8Text(text: string): boolean {
  if (text.length === 0) return false;
  let controlCount = 0;
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    // Disallow NUL and ASCII control characters other than \t (9), \n (10), \r (13)
    if (code < 0x20 && code !== 0x09 && code !== 0x0a && code !== 0x0d) {
      return false;
    }
    if (code === 0x7f || (code >= 0x80 && code <= 0x9f)) {
      controlCount++;
    }
  }
  return controlCount === 0;
}

export interface DetectedBase64 {
  codec: 'base64' | 'base64url';
  decodedText: string;
  isUrlSafe: boolean;
  hasPadding: boolean;
}

export function decodeBase64Utf8(
  input: string,
  options: { minLength?: number; force?: boolean } = {}
): DetectedBase64 | null {
  const minLength = options.minLength ?? 16;
  const force = options.force ?? false;

  if (!force) {
    if (input.length < minLength) return null;
    // Avoid obvious false positives: pure lowercase/uppercase words, pure hex hashes, UUIDs, slugs
    if (/^[0-9a-fA-F]+$/.test(input)) return null;
    if (/^[a-z]+$/.test(input) || /^[A-Z]+$/.test(input)) return null;
    if (/^[a-z0-9_-]+$/.test(input) && input.includes('-') && !input.includes('_')) {
      // Looks like kebab-case slug/UUID unless it decodes to JSON (checked below)
      const maybeBytes = decodeBase64ToBytes(input);
      if (!maybeBytes) return null;
      try {
        const txt = textDecoderFatal.decode(maybeBytes);
        const trimmed = txt.trim();
        if (!((trimmed.startsWith('{') && trimmed.endsWith('}')) || (trimmed.startsWith('[') && trimmed.endsWith(']')))) {
          return null;
        }
      } catch {
        return null;
      }
    }
  }

  const bytes = decodeBase64ToBytes(input);
  if (!bytes) return null;

  let decodedText: string;
  try {
    decodedText = textDecoderFatal.decode(bytes);
  } catch {
    return null;
  }

  if (!force && !isReadableUtf8Text(decodedText)) {
    return null;
  }

  const hasPadding = input.includes('=');
  const hasUrlChars = /[-_]/.test(input);
  const hasStdChars = /[+/]/.test(input);
  const isUrlSafe = hasUrlChars || (!hasStdChars && !hasPadding);
  const codec: 'base64' | 'base64url' = isUrlSafe ? 'base64url' : 'base64';

  return {
    codec,
    decodedText,
    isUrlSafe,
    hasPadding,
  };
}

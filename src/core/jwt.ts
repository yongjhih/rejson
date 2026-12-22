import { decodeBase64ToBytes, encodeBytesToBase64, encodeUtf8ToBase64 } from './base64';
import type { JwtSignStrategy } from './types';

const textEncoder = new TextEncoder();
const textDecoderFatal = new TextDecoder('utf-8', { fatal: true });

export interface ParsedJwtParts {
  header: Record<string, unknown>;
  payload: Record<string, unknown>;
  signature: string;
  rawHeader: string;
  rawPayload: string;
}

function decodeBase64UrlJsonObject(segment: string): Record<string, unknown> | null {
  if (!segment || !/^[A-Za-z0-9\-_]+$/.test(segment)) return null;
  const bytes = decodeBase64ToBytes(segment);
  if (!bytes) return null;
  try {
    const text = textDecoderFatal.decode(bytes);
    const trimmed = text.trim();
    if (!trimmed.startsWith('{') || !trimmed.endsWith('}')) return null;
    const parsed: unknown = JSON.parse(trimmed);
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
      return null;
    }
    return parsed as Record<string, unknown>;
  } catch {
    return null;
  }
}

export function detectJwt(input: string): ParsedJwtParts | null {
  if (!input || input.length < 10 || input.includes(' ') || input.includes('\n')) {
    return null;
  }
  const parts = input.split('.');
  if (parts.length !== 3) return null;

  const [rawHeader, rawPayload, signature] = parts;
  if (!/^[A-Za-z0-9\-_]*$/.test(signature)) return null;

  const header = decodeBase64UrlJsonObject(rawHeader);
  if (!header) return null;

  const payload = decodeBase64UrlJsonObject(rawPayload);
  if (!payload) return null;

  return {
    header,
    payload,
    signature,
    rawHeader,
    rawPayload,
  };
}

export async function signHs256(signingInput: string, secret: string): Promise<string> {
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) {
    throw new Error('Web Crypto API (crypto.subtle) is not available in this runtime.');
  }
  const keyBytes = textEncoder.encode(secret);
  const key = await subtle.importKey(
    'raw',
    keyBytes,
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const signatureBuffer = await subtle.sign('HMAC', key, textEncoder.encode(signingInput));
  return encodeBytesToBase64(new Uint8Array(signatureBuffer), {
    isUrlSafe: true,
    hasPadding: false,
  });
}

function buildJwtSigningParts(
  header: Record<string, unknown>,
  payload: Record<string, unknown>,
  signatureMode: JwtSignStrategy
): { headerSeg: string; payloadSeg: string } {
  const effectiveHeader: Record<string, unknown> = { ...header };
  if (signatureMode === 'none') {
    effectiveHeader.alg = 'none';
  } else if (signatureMode === 'hs256' && effectiveHeader.alg === 'none') {
    effectiveHeader.alg = 'HS256';
  }

  return {
    headerSeg: encodeUtf8ToBase64(JSON.stringify(effectiveHeader), {
      isUrlSafe: true,
      hasPadding: false,
    }),
    payloadSeg: encodeUtf8ToBase64(JSON.stringify(payload), {
      isUrlSafe: true,
      hasPadding: false,
    }),
  };
}

export function encodeJwtSync(params: {
  header: Record<string, unknown>;
  payload: Record<string, unknown>;
  signatureMode: JwtSignStrategy;
  originalSignature: string;
  signedSignature?: string;
}): string {
  const { headerSeg, payloadSeg } = buildJwtSigningParts(
    params.header,
    params.payload,
    params.signatureMode
  );

  if (params.signatureMode === 'none') {
    return `${headerSeg}.${payloadSeg}.`;
  }
  if (params.signatureMode === 'hs256') {
    return `${headerSeg}.${payloadSeg}.${params.signedSignature ?? ''}`;
  }
  return `${headerSeg}.${payloadSeg}.${params.originalSignature}`;
}

export async function encodeJwtAsync(params: {
  header: Record<string, unknown>;
  payload: Record<string, unknown>;
  signatureMode: JwtSignStrategy;
  originalSignature: string;
  secret?: string;
}): Promise<{ token: string; signature: string }> {
  const { headerSeg, payloadSeg } = buildJwtSigningParts(
    params.header,
    params.payload,
    params.signatureMode
  );

  if (params.signatureMode === 'none') {
    return { token: `${headerSeg}.${payloadSeg}.`, signature: '' };
  }
  if (params.signatureMode === 'hs256') {
    const secret = params.secret ?? '';
    if (secret.length === 0) {
      return { token: `${headerSeg}.${payloadSeg}.`, signature: '' };
    }
    const sig = await signHs256(`${headerSeg}.${payloadSeg}`, secret);
    return { token: `${headerSeg}.${payloadSeg}.${sig}`, signature: sig };
  }
  return {
    token: `${headerSeg}.${payloadSeg}.${params.originalSignature}`,
    signature: params.originalSignature,
  };
}

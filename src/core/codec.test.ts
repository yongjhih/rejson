import { describe, expect, it } from 'vitest';
import {
  decodeBase64Utf8,
  encodeUtf8ToBase64,
  detectJwt,
  encodeJwtAsync,
  signHs256,
  detectStringCodec,
  parseJsonToAst,
  encodeAstToJson,
  patchJsonByPath,
  flattenDecodedAst,
  formatDecodedAstForEditor,
  applyDecodedValueToAst,
  listWrapperNodes,
  SAMPLE_PAYLOADS,
} from './index';
import { detectBrowserLocale, LOCALES, TRANSLATIONS } from '../i18n/translations';
import { sanitizeJwtMetaForPersistence } from '../lib/persistence';

describe('base64 lossless codec', () => {
  it('preserves UTF-8 CJK text, padding, and URL-safe alphabet', () => {
    const original = '繁體中文 / 日本語 / 한국어 / rejson!';
    const stdPadded = encodeUtf8ToBase64(original, { isUrlSafe: false, hasPadding: true });
    expect(stdPadded.endsWith('=')).toBe(true);
    const decodedStd = decodeBase64Utf8(stdPadded, { minLength: 16 });
    expect(decodedStd?.decodedText).toBe(original);
    expect(decodedStd?.hasPadding).toBe(true);

    const urlUnpadded = encodeUtf8ToBase64('{"a":1,"url":"https://a/b?c=1&d=2"}', {
      isUrlSafe: true,
      hasPadding: false,
    });
    expect(urlUnpadded.includes('=')).toBe(false);
    const decodedUrl = decodeBase64Utf8(urlUnpadded, { minLength: 16 });
    expect(decodedUrl?.isUrlSafe).toBe(true);
    expect(decodedUrl?.hasPadding).toBe(false);
    expect(decodedUrl?.codec).toBe('base64url');
  });

  it('rejects short strings, hex hashes, and plain English words', () => {
    expect(decodeBase64Utf8('test')).toBeNull();
    expect(decodeBase64Utf8('checkout')).toBeNull();
    expect(decodeBase64Utf8('deadbeef1234567890abcdef')).toBeNull();
    expect(decodeBase64Utf8('authorizationheadervalue')).toBeNull();
  });

  it('allows forced decoding for short strings when explicitly overridden', () => {
    const shortB64 = encodeUtf8ToBase64('hi!', { isUrlSafe: false, hasPadding: false });
    expect(decodeBase64Utf8(shortB64, { minLength: 16 })).toBeNull();
    const forced = decodeBase64Utf8(shortB64, { force: true });
    expect(forced?.decodedText).toBe('hi!');
  });
});

describe('JWT detection and Web Crypto HS256 signing', () => {
  it('detects JWT with priority over base64 and supports keep / none / hs256 strategies', async () => {
    const header = { alg: 'HS256', typ: 'JWT' };
    const payload = { sub: 'usr_1', role: 'viewer' };
    const initial = await encodeJwtAsync({
      header,
      payload,
      signatureMode: 'hs256',
      originalSignature: '',
      secret: 'top-secret',
    });

    expect(detectStringCodec(initial.token)).toBe('jwt');
    const parsed = detectJwt(initial.token);
    expect(parsed?.payload.role).toBe('viewer');

    // Keep original signature when payload mutates
    const kept = await encodeJwtAsync({
      header,
      payload: { ...payload, role: 'admin' },
      signatureMode: 'keep',
      originalSignature: initial.signature,
    });
    expect(kept.token.split('.')[2]).toBe(initial.signature);

    // Clear / alg:none
    const cleared = await encodeJwtAsync({
      header,
      payload: { ...payload, role: 'admin' },
      signatureMode: 'none',
      originalSignature: initial.signature,
    });
    const clearedParts = detectJwt(cleared.token);
    expect(clearedParts?.header.alg).toBe('none');
    expect(clearedParts?.signature).toBe('');

    // Re-sign HS256 deterministically matches direct signHs256
    const resigned = await encodeJwtAsync({
      header,
      payload: { ...payload, role: 'admin' },
      signatureMode: 'hs256',
      originalSignature: initial.signature,
      secret: 'new-secret',
    });
    const [hSeg, pSeg, sigSeg] = resigned.token.split('.');
    const expectedSig = await signHs256(`${hSeg}.${pSeg}`, 'new-secret');
    expect(sigSeg).toBe(expectedSig);

    // Empty HS256 secret returns empty signature without throwing Web Crypto DataError
    const emptySecret = await encodeJwtAsync({
      header,
      payload,
      signatureMode: 'hs256',
      originalSignature: initial.signature,
      secret: '',
    });
    expect(emptySecret.signature).toBe('');
    expect(emptySecret.token.endsWith('.')).toBe(true);
  });
});

describe('recursive AST lossless round-trip and patching', () => {
  it('round-trips all 3 built-in sample payloads with zero loss', () => {
    for (const sample of SAMPLE_PAYLOADS) {
      const parsed = parseJsonToAst(sample.raw);
      const reEncoded = encodeAstToJson(parsed.ast, parsed.rootIndent);
      expect(JSON.parse(reEncoded)).toEqual(JSON.parse(sample.raw));
      expect(parsed.stats.maxDepth).toBeGreaterThanOrEqual(2);
    }
  });

  it('propagates deep 3-layer edits back up through JWT -> Base64URL -> Escaped JSON -> Root', async () => {
    const webhook = SAMPLE_PAYLOADS[0];
    const parsed = parseJsonToAst(webhook.raw);
    const wrappers = listWrapperNodes(parsed.ast);
    expect(wrappers.map((w) => w.codec)).toEqual(
      expect.arrayContaining(['escaped-json', 'base64url', 'jwt', 'base64'])
    );

    const patched = await patchJsonByPath({
      rawJson: webhook.raw,
      targetPath: '$.envelope.session_b64.access_token.$payload.role',
      newValue: 'super_admin',
      jwtStrategy: 'hs256',
      jwtSecret: 'my-test-secret',
    });

    // Verify outer envelope remained minified escaped JSON!
    const outerObj = JSON.parse(patched.raw) as Record<string, string>;
    expect(outerObj.envelope.includes('\n')).toBe(false);

    // Re-parse patched raw JSON and verify inner JWT claim & valid HS256 signature
    const reparsed = parseJsonToAst(patched.raw);
    const flat = flattenDecodedAst(reparsed.ast) as {
      envelope: {
        session_b64: {
          access_token: { payload: { role: string }; signature: string };
        };
      };
    };
    expect(flat.envelope.session_b64.access_token.payload.role).toBe('super_admin');
    expect(flat.envelope.session_b64.access_token.signature.length).toBeGreaterThan(20);
  });

  it('honors manual raw-lock override without altering other siblings', () => {
    const webhook = SAMPLE_PAYLOADS[0];
    const locked = parseJsonToAst(webhook.raw, {
      overrides: { '$.auth_token': 'raw' },
    });
    const wrappers = listWrapperNodes(locked.ast);
    expect(wrappers.some((w) => w.path === '$.auth_token')).toBe(false);
    expect(wrappers.some((w) => w.path === '$.envelope')).toBe(true);
    const reEncoded = encodeAstToJson(locked.ast, locked.rootIndent);
    expect(JSON.parse(reEncoded)).toEqual(JSON.parse(webhook.raw));
  });

  it('preserves pretty indentation inside escaped JSON', async () => {
    const eventLog = SAMPLE_PAYLOADS[2];
    const patched = await patchJsonByPath({
      rawJson: eventLog.raw,
      targetPath: '$.payload_pretty_escaped.status',
      newValue: 201,
    });
    const parsedOuter = JSON.parse(patched.raw) as { payload_pretty_escaped: string };
    expect(parsedOuter.payload_pretty_escaped).toContain('\n  "status": 201');
  });

  it('preserves minified root JSON formatting after deep patching', async () => {
    const minifiedRoot = JSON.stringify(JSON.parse(SAMPLE_PAYLOADS[0].raw));
    expect(minifiedRoot.includes('\n')).toBe(false);
    const patched = await patchJsonByPath({
      rawJson: minifiedRoot,
      targetPath: '$.envelope.retry_count',
      newValue: 2,
    });
    expect(patched.raw.includes('\n')).toBe(false);
    expect(JSON.parse(JSON.parse(patched.raw).envelope).retry_count).toBe(2);
  });

  it('patches plain-text Base64 leaves and preserves standard padding', async () => {
    const webhook = SAMPLE_PAYLOADS[0];
    const patched = await patchJsonByPath({
      rawJson: webhook.raw,
      targetPath: '$.audit_note_b64',
      newValue: 'Updated audit note!',
    });
    const outer = JSON.parse(patched.raw) as { audit_note_b64: string };
    expect(outer.audit_note_b64.endsWith('=')).toBe(true);
    const decoded = decodeBase64Utf8(outer.audit_note_b64, { force: true });
    expect(decoded?.decodedText).toBe('Updated audit note!');
  });

  it('does not leak forced base64 override into the decoded child string', () => {
    // base64("Q2F0") -> "UTJGMA=="; forcing $.v as base64 must stop at "Q2F0" (not decode "Q2F0" -> "Cat")
    const input = JSON.stringify({ v: 'UTJGMA==' });
    const parsed = parseJsonToAst(input, { overrides: { '$.v': 'base64' } });
    const flat = flattenDecodedAst(parsed.ast) as { v: string };
    expect(flat.v).toBe('Q2F0');
  });

  it('ignores stale JWT metadata cache when a different JWT is pasted at the same path', () => {
    const webhook = SAMPLE_PAYLOADS[0];
    const first = parseJsonToAst(webhook.raw);
    const staleCache = {
      '$.auth_token': {
        originalSignature: 'STALE_SIG',
        signatureMode: 'hs256' as const,
        secret: 'old-secret',
        lastEncodedToken: 'different.token.value',
      },
    };
    const second = parseJsonToAst(webhook.raw, { jwtMetaCache: staleCache });
    const authEntry =
      second.ast.kind === 'object'
        ? second.ast.entries.find((e) => e.key === 'auth_token')?.node
        : null;
    expect(authEntry?.kind).toBe('wrapper');
    if (authEntry?.kind === 'wrapper') {
      expect(authEntry.jwtMeta?.signatureMode).toBe('keep');
      expect(authEntry.jwtMeta?.secret).toBe('');
      expect(authEntry.jwtMeta?.originalSignature).not.toBe('STALE_SIG');
    }
    expect(first.stats.counts.jwt).toBe(2);
  });

  it('formats decoded AST with line annotations and losslessly reverse-encodes edits from decoded editor', async () => {
    const webhook = SAMPLE_PAYLOADS[0];
    const parsed = parseJsonToAst(webhook.raw);
    const formatted = formatDecodedAstForEditor(parsed.ast);
    expect(formatted.annotations.length).toBe(5);
    expect(
      formatted.annotations.some(
        (a) => a.codec === 'jwt' && a.depth === 3 && a.state === 'decoded'
      )
    ).toBe(true);

    // Locked-raw nodes also emit clickable 'raw' annotations for inline raw <-> decoded toggling
    const lockedParsed = parseJsonToAst(webhook.raw, {
      overrides: { '$.auth_token': 'raw' },
    });
    const lockedFormatted = formatDecodedAstForEditor(lockedParsed.ast);
    expect(
      lockedFormatted.annotations.some(
        (a) => a.path === '$.auth_token' && a.state === 'raw' && a.codec === 'jwt'
      )
    ).toBe(true);

    const decodedObj = JSON.parse(formatted.text) as {
      envelope: {
        retry_count: number;
        session_b64: {
          access_token: { payload: { role: string } };
        };
      };
      audit_note_b64: string;
      added_key?: string;
    };

    decodedObj.envelope.retry_count = 9;
    decodedObj.envelope.session_b64.access_token.payload.role = 'editor_admin';
    decodedObj.audit_note_b64 = 'Edited inside highlighted Decoded Editor!';
    decodedObj.added_key = 'new-field';

    const merged = applyDecodedValueToAst(parsed.ast, decodedObj);
    expect(merged.changedIds.size).toBeGreaterThan(0);

    const nextRaw = encodeAstToJson(merged.ast, parsed.rootIndent);
    const outer = JSON.parse(nextRaw) as Record<string, string>;
    // Outer envelope stays minified escaped JSON, audit_note_b64 keeps '=' padding
    expect(outer.envelope.includes('\n')).toBe(false);
    expect(outer.audit_note_b64.endsWith('=')).toBe(true);
    expect(outer.added_key).toBe('new-field');

    // Re-parse verifies inner JWT role + retry_count + Base64 text survived round-trip
    const reparsed = parseJsonToAst(nextRaw);
    const flat = flattenDecodedAst(reparsed.ast) as {
      envelope: {
        retry_count: number;
        session_b64: { access_token: { payload: { role: string } } };
      };
      audit_note_b64: string;
    };
    expect(flat.envelope.retry_count).toBe(9);
    expect(flat.envelope.session_b64.access_token.payload.role).toBe('editor_admin');
    expect(flat.audit_note_b64).toBe('Edited inside highlighted Decoded Editor!');
  });
});

describe('i18n coverage (zh-TW / en / ja / ko)', () => {
  it('provides all keys across all 4 locales and detects browser locale', () => {
    const enKeys = Object.keys(TRANSLATIONS.en).sort();
    for (const loc of LOCALES) {
      expect(Object.keys(TRANSLATIONS[loc.code]).sort()).toEqual(enKeys);
    }
    expect(detectBrowserLocale('zh-Hant-TW')).toBe('zh-TW');
    expect(detectBrowserLocale('ja-JP')).toBe('ja');
    expect(detectBrowserLocale('ko-KR')).toBe('ko');
    expect(detectBrowserLocale('en-US')).toBe('en');
  });
});

describe('session persistence safety', () => {
  it('strips HS256 secrets from persisted JWT metadata while keeping mode and signature', () => {
    const sanitized = sanitizeJwtMetaForPersistence({
      '$.auth_token': {
        signatureMode: 'hs256',
        originalSignature: 'orig-sig',
        signedSignature: 'signed-sig',
        secret: 'super-sensitive-key',
        originalAlg: 'HS256',
        lastEncodedToken: 'h.p.s',
      },
    });
    expect(sanitized['$.auth_token']).toEqual({
      signatureMode: 'hs256',
      originalSignature: 'orig-sig',
      signedSignature: 'signed-sig',
      originalAlg: 'HS256',
      lastEncodedToken: 'h.p.s',
    });
    expect('secret' in sanitized['$.auth_token']).toBe(false);
  });
});

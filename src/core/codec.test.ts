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
  encodeAstToValue,
  patchJsonByPath,
  flattenDecodedAst,
  formatDecodedAstForEditor,
  applyDecodedValueToAst,
  listWrapperNodes,
  detectUrl,
  encodeUrlFromDecoded,
  tryParseYaml,
  tryParseToml,
  tryParseCsv,
  tryParseTsv,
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
  it('round-trips all built-in sample payloads (JSON, URL, YAML, TOML, bare JWT) with zero loss', () => {
    for (const sample of SAMPLE_PAYLOADS) {
      const parsed = parseJsonToAst(sample.raw);
      const reEncoded = encodeAstToJson(
        parsed.ast,
        parsed.rootIndent,
        parsed.rootFormat,
        parsed.rootCsvMeta
      );
      if (parsed.rootFormat === 'json') {
        expect(JSON.parse(reEncoded)).toEqual(JSON.parse(sample.raw));
      } else if (parsed.rootFormat === 'yaml') {
        expect(tryParseYaml(reEncoded)).toEqual(tryParseYaml(sample.raw));
      } else if (parsed.rootFormat === 'toml') {
        expect(tryParseToml(reEncoded)).toEqual(tryParseToml(sample.raw));
      } else if (parsed.rootFormat === 'csv') {
        expect(tryParseCsv(reEncoded)?.rows).toEqual(tryParseCsv(sample.raw)?.rows);
      } else if (parsed.rootFormat === 'tsv') {
        expect(tryParseTsv(reEncoded)?.rows).toEqual(tryParseTsv(sample.raw)?.rows);
      } else {
        // Standalone JWT / URL / Base64
        const reparsed = parseJsonToAst(reEncoded);
        expect(flattenDecodedAst(reparsed.ast)).toEqual(
          flattenDecodedAst(parsed.ast)
        );
      }
      expect(parsed.stats.maxDepth).toBeGreaterThanOrEqual(1);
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
    const prettyEscapedFixture = JSON.stringify(
      {
        payload_pretty_escaped: JSON.stringify(
          { status: 500, reason: 'timeout' },
          null,
          2
        ),
      },
      null,
      2
    );
    const patched = await patchJsonByPath({
      rawJson: prettyEscapedFixture,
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
    expect(first.stats.counts.jwt).toBe(3);
  });

  it('formats decoded AST with line annotations and losslessly reverse-encodes edits from decoded editor', async () => {
    const webhook = SAMPLE_PAYLOADS[0];
    const parsed = parseJsonToAst(webhook.raw);
    const formatted = formatDecodedAstForEditor(parsed.ast);
    expect(formatted.annotations.length).toBeGreaterThanOrEqual(5);
    expect(
      formatted.annotations.some(
        (a) => a.codec === 'jwt' && a.depth === 3 && a.state === 'decoded'
      )
    ).toBe(true);

    // Locked-raw nodes emit clickable 'raw' annotations with identical insertCol for zero-shift toggling
    const decodedAuthAnn = formatted.annotations.find(
      (a) => a.path === '$.auth_token' && a.state === 'decoded'
    );
    const lockedParsed = parseJsonToAst(webhook.raw, {
      overrides: { '$.auth_token': 'raw' },
    });
    const lockedFormatted = formatDecodedAstForEditor(lockedParsed.ast);
    const rawAuthAnn = lockedFormatted.annotations.find(
      (a) => a.path === '$.auth_token' && a.state === 'raw' && a.codec === 'jwt'
    );
    expect(rawAuthAnn).toBeDefined();
    expect(decodedAuthAnn).toBeDefined();
    expect(rawAuthAnn?.insertCol).toBe(decodedAuthAnn?.insertCol);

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

describe('standalone bare JWT, URL, Base64, YAML, and TOML support', () => {
  it('decodes, edits, HS256 re-signs, and reverse-encodes a standalone bare JWT', async () => {
    const bareJwtSample = SAMPLE_PAYLOADS.find((s) => s.id === 'bare-jwt');
    expect(bareJwtSample).toBeDefined();
    const parsed = parseJsonToAst(bareJwtSample!.raw);
    expect(parsed.rootFormat).toBe('standalone');
    expect(parsed.ast.kind).toBe('wrapper');
    if (parsed.ast.kind === 'wrapper') {
      expect(parsed.ast.codec).toBe('jwt');
    }

    // Inline pill stays at col 0 for both decoded and raw-locked standalone root
    const formattedDecoded = formatDecodedAstForEditor(parsed.ast);
    const lockedRoot = parseJsonToAst(bareJwtSample!.raw, {
      overrides: { $: 'raw' },
    });
    const formattedLocked = formatDecodedAstForEditor(lockedRoot.ast);
    expect(formattedDecoded.annotations.find((a) => a.nodeId === '$')?.insertCol).toBe(0);
    expect(formattedLocked.annotations.find((a) => a.nodeId === '$')?.insertCol).toBe(0);

    // Patch claim and re-sign -> output stays a bare JWT string
    const patched = await patchJsonByPath({
      rawJson: bareJwtSample!.raw,
      targetPath: '$.$payload.sub',
      newValue: 'svc_rejson_updated',
      jwtStrategy: 'hs256',
      jwtSecret: 'bare-secret',
    });
    expect(patched.raw.split('.').length).toBe(3);
    expect(patched.raw.startsWith('eyJ')).toBe(true);
    const reparsed = detectJwt(patched.raw);
    expect(reparsed?.payload.sub).toBe('svc_rejson_updated');
    const [h, p, s] = patched.raw.split('.');
    expect(s).toBe(await signHs256(`${h}.${p}`, 'bare-secret'));
  });

  it('decodes, edits nested JWT inside standalone OAuth URL, and preserves percent-encoded URLs', async () => {
    const urlSample = SAMPLE_PAYLOADS.find((s) => s.id === 'oauth-url');
    expect(urlSample).toBeDefined();
    const parsed = parseJsonToAst(urlSample!.raw);
    expect(parsed.rootFormat).toBe('standalone');
    expect(parsed.stats.counts.url).toBe(1);
    expect(parsed.stats.counts.base64url).toBeGreaterThanOrEqual(1);
    expect(parsed.stats.counts.jwt).toBeGreaterThanOrEqual(1);

    // Edit deep nested query.state.nonce via Decoded Editor merge
    const formatted = formatDecodedAstForEditor(parsed.ast);
    const decodedObj = JSON.parse(formatted.text) as {
      origin: string;
      pathname: string;
      query: { state: { nonce: string }; id_token: { payload: { email: string } } };
      hash: string;
    };
    decodedObj.query.state.nonce = 'nonce_updated_999';
    decodedObj.query.id_token.payload.email = 'updated@rejson.dev';

    const merged = applyDecodedValueToAst(parsed.ast, decodedObj);
    const nextRaw = encodeAstToJson(merged.ast, parsed.rootIndent, parsed.rootFormat);
    expect(nextRaw.startsWith('https://')).toBe(true);
    expect(nextRaw).toContain('scope=openid+profile#session');

    const reparsed = parseJsonToAst(nextRaw);
    const flat = flattenDecodedAst(reparsed.ast) as {
      query: { state: { nonce: string }; id_token: { payload: { email: string } } };
    };
    expect(flat.query.state.nonce).toBe('nonce_updated_999');
    expect(flat.query.id_token.payload.email).toBe('updated@rejson.dev');

    // Percent-encoded URL round-trip
    const encodedUrl = encodeURIComponent('https://app.rejson.dev/cb?q=hello%20world&tag=a&tag=b#top');
    const detected = detectUrl(encodedUrl);
    expect(detected?.meta.wasPercentEncoded).toBe(true);
    expect(detected?.query.tag).toEqual(['a', 'b']);
    const reEncodedUrl = encodeUrlFromDecoded(
      {
        origin: detected!.origin,
        pathname: detected!.pathname,
        query: detected!.query,
        hash: detected!.hash,
      },
      detected!.meta
    );
    expect(reEncodedUrl).toBe(encodedUrl);
  });

  it('decodes and reverse-encodes standalone bare Base64 & Base64URL inputs', () => {
    const bareB64 = encodeUtf8ToBase64('{"env":"prod","flag":true}', {
      isUrlSafe: true,
      hasPadding: false,
    });
    const parsed = parseJsonToAst(bareB64);
    expect(parsed.rootFormat).toBe('standalone');
    expect(parsed.ast.kind).toBe('wrapper');

    const formatted = formatDecodedAstForEditor(parsed.ast);
    const obj = JSON.parse(formatted.text) as { env: string; flag: boolean };
    obj.env = 'staging';
    const merged = applyDecodedValueToAst(parsed.ast, obj);
    const nextBare = encodeAstToJson(merged.ast, parsed.rootIndent, parsed.rootFormat);
    expect(nextBare.includes('=')).toBe(false);
    expect(nextBare.startsWith('{')).toBe(false);
    const decoded = decodeBase64Utf8(nextBare, { force: true });
    expect(JSON.parse(decoded!.decodedText)).toEqual({ env: 'staging', flag: true });
  });

  it('decodes and losslessly reverse-encodes standalone YAML and TOML documents', async () => {
    const yamlSample = SAMPLE_PAYLOADS.find((s) => s.id === 'yaml');
    expect(yamlSample).toBeDefined();
    const parsedYaml = parseJsonToAst(yamlSample!.raw);
    expect(parsedYaml.rootFormat).toBe('yaml');
    expect(parsedYaml.stats.counts.jwt).toBeGreaterThanOrEqual(1);
    expect(parsedYaml.stats.counts.base64).toBeGreaterThanOrEqual(1);

    const patchedYaml = await patchJsonByPath({
      rawJson: yamlSample!.raw,
      targetPath: '$.auth_token.$payload.sub',
      newValue: 'svc_yaml_admin',
    });
    expect(patchedYaml.raw).toContain('service: edge-gateway');
    const reparsedYaml = parseJsonToAst(patchedYaml.raw);
    expect(reparsedYaml.rootFormat).toBe('yaml');
    const yamlFlat = flattenDecodedAst(reparsedYaml.ast) as {
      auth_token: { payload: { sub: string } };
    };
    expect(yamlFlat.auth_token.payload.sub).toBe('svc_yaml_admin');

    const tomlSample = SAMPLE_PAYLOADS.find((s) => s.id === 'toml');
    expect(tomlSample).toBeDefined();
    const parsedToml = parseJsonToAst(tomlSample!.raw);
    expect(parsedToml.rootFormat).toBe('toml');
    expect(parsedToml.stats.counts.jwt).toBeGreaterThanOrEqual(2);

    const patchedToml = await patchJsonByPath({
      rawJson: tomlSample!.raw,
      targetPath: '$.webhook.envelope.session_b64.access_token.$payload.role',
      newValue: 'toml_admin',
    });
    expect(patchedToml.raw).toContain('[webhook]');
    const reparsedToml = parseJsonToAst(patchedToml.raw);
    expect(reparsedToml.rootFormat).toBe('toml');
    const tomlFlat = flattenDecodedAst(reparsedToml.ast) as {
      webhook: { envelope: { session_b64: { access_token: { payload: { role: string } } } } };
    };
    expect(tomlFlat.webhook.envelope.session_b64.access_token.payload.role).toBe('toml_admin');
    expect(encodeAstToValue(reparsedToml.ast)).toBeTruthy();
  });

  it('decodes, edits embedded JWT/JSON cells, and losslessly reverse-encodes standalone CSV and TSV', async () => {
    const csvSample = SAMPLE_PAYLOADS.find((s) => s.id === 'csv');
    expect(csvSample).toBeDefined();
    const parsedCsv = parseJsonToAst(csvSample!.raw);
    expect(parsedCsv.rootFormat).toBe('csv');
    expect(parsedCsv.stats.counts.jwt).toBe(2);
    expect(parsedCsv.stats.counts.base64).toBe(1);

    // Patch deep JWT claim inside CSV row 0 and preserve quoted commas
    const patchedCsv = await patchJsonByPath({
      rawJson: csvSample!.raw,
      targetPath: '$[0].auth_token.$payload.sub',
      newValue: 'svc_csv_updated',
    });
    expect(patchedCsv.raw).toContain('"checkout, ap-east"');
    const reparsedCsv = parseJsonToAst(patchedCsv.raw);
    expect(reparsedCsv.rootFormat).toBe('csv');
    const csvFlat = flattenDecodedAst(reparsedCsv.ast) as Array<{
      event_id: string;
      service: string;
      auth_token: { payload: { sub: string } };
    }>;
    expect(csvFlat[0].service).toBe('checkout, ap-east');
    expect(csvFlat[0].auth_token.payload.sub).toBe('svc_csv_updated');

    // Preserve CRLF line endings and RFC 4180 escaped quotes
    const crlfCsv = 'id,label\r\n1,"hello ""world"", ok"\r\n2,plain';
    const parsedCrlf = parseJsonToAst(crlfCsv);
    expect(parsedCrlf.rootFormat).toBe('csv');
    expect(parsedCrlf.rootCsvMeta?.lineEnding).toBe('\r\n');
    const reEncodedCrlf = encodeAstToJson(
      parsedCrlf.ast,
      parsedCrlf.rootIndent,
      parsedCrlf.rootFormat,
      parsedCrlf.rootCsvMeta
    );
    expect(reEncodedCrlf).toBe(crlfCsv);

    // Standalone TSV with embedded URL + Escaped JSON + JWT
    const tsvSample = SAMPLE_PAYLOADS.find((s) => s.id === 'tsv');
    expect(tsvSample).toBeDefined();
    const parsedTsv = parseJsonToAst(tsvSample!.raw);
    expect(parsedTsv.rootFormat).toBe('tsv');
    expect(parsedTsv.stats.counts.url).toBeGreaterThanOrEqual(2);
    expect(parsedTsv.stats.counts['escaped-json']).toBeGreaterThanOrEqual(2);

    const patchedTsv = await patchJsonByPath({
      rawJson: tsvSample!.raw,
      targetPath: '$[0].envelope.session_b64.access_token.$payload.role',
      newValue: 'tsv_admin',
    });
    expect(patchedTsv.raw).toContain('\t');
    const reparsedTsv = parseJsonToAst(patchedTsv.raw);
    expect(reparsedTsv.rootFormat).toBe('tsv');
    const tsvFlat = flattenDecodedAst(reparsedTsv.ast) as Array<{
      envelope: { session_b64: { access_token: { payload: { role: string } } } };
    }>;
    expect(tsvFlat[0].envelope.session_b64.access_token.payload.role).toBe('tsv_admin');

    // Nested CSV string inside JSON field auto-detects and reverse-encodes losslessly
    const nestedJsonWithCsv = JSON.stringify(
      {
        export_csv: 'user,role\nalice,viewer\nbob,editor',
        single_line: 'a,b,c',
      },
      null,
      2
    );
    const parsedNested = parseJsonToAst(nestedJsonWithCsv);
    expect(parsedNested.stats.counts.csv).toBe(1);
    const patchedNested = await patchJsonByPath({
      rawJson: nestedJsonWithCsv,
      targetPath: '$.export_csv[0].role',
      newValue: 'owner',
    });
    const outerObj = JSON.parse(patchedNested.raw) as { export_csv: string; single_line: string };
    expect(outerObj.export_csv).toBe('user,role\nalice,owner\nbob,editor');
    expect(outerObj.single_line).toBe('a,b,c');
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

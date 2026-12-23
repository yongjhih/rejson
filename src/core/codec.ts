import { decodeBase64Utf8, encodeUtf8ToBase64 } from './base64';
import {
  stringifyCsv,
  stringifyDelimited,
  stringifyTsv,
  tryParseCsv,
  tryParseTsv,
} from './csv';
import {
  stringifyToml,
  stringifyYaml,
  tryParseToml,
  tryParseYaml,
} from './formats';
import { detectJwt, encodeJwtAsync, encodeJwtSync } from './jwt';
import { detectUrl, encodeUrlFromDecoded } from './url';
import type {
  AstNode,
  CodecType,
  CsvMeta,
  DocumentStats,
  JwtMeta,
  JwtSignStrategy,
  ObjectAstNode,
  ParsedDocument,
  ParseOptions,
  RootFormat,
  WrapperAstNode,
  WrapperCodecType,
} from './types';

export const DEFAULT_PARSE_OPTIONS: ParseOptions = {
  minBase64Length: 16,
  maxDepth: 12,
  overrides: {},
};

export function detectJsonIndent(text: string): string | number | null {
  const match = text.match(/^[\{\[][ \t]*\r?\n([ \t]+)"/);
  if (!match) {
    // Check array of primitives / objects formatted with newlines
    const arrMatch = text.match(/^\[[ \t]*\r?\n([ \t]+)/);
    if (!arrMatch) return null;
    const indent = arrMatch[1];
    return indent.includes('\t') ? '\t' : indent.length;
  }
  const indent = match[1];
  return indent.includes('\t') ? '\t' : indent.length;
}

export function formatJsonWithIndent(
  value: unknown,
  indent: string | number | null
): string {
  return indent === null ? JSON.stringify(value) : JSON.stringify(value, null, indent);
}

function tryParseJsonContainer(text: string): {
  parsed: Record<string, unknown> | unknown[];
  indent: string | number | null;
} | null {
  const trimmed = text.trim();
  if (
    !(trimmed.startsWith('{') && trimmed.endsWith('}')) &&
    !(trimmed.startsWith('[') && trimmed.endsWith(']'))
  ) {
    return null;
  }
  try {
    const parsed: unknown = JSON.parse(trimmed);
    if (typeof parsed === 'object' && parsed !== null) {
      return {
        parsed: parsed as Record<string, unknown> | unknown[],
        indent: detectJsonIndent(trimmed),
      };
    }
    return null;
  } catch {
    return null;
  }
}

export function detectStringCodec(
  str: string,
  minBase64Length = 16
): WrapperCodecType | null {
  // Priority 1: JWT
  if (detectJwt(str)) return 'jwt';
  // Priority 2: Escaped JSON (object or array)
  if (tryParseJsonContainer(str)) return 'escaped-json';
  // Priority 3: URL (only auto-expand nested URLs that have query/hash/%enc)
  if (detectUrl(str, { requireParams: true })) return 'url';
  // Priority 4: Base64 / Base64URL
  const b64 = decodeBase64Utf8(str, { minLength: minBase64Length });
  if (b64) return b64.codec;
  // Priority 5: Inline multiline TOML / TSV / CSV / YAML
  if (tryParseToml(str, { multilineOnly: true })) return 'toml';
  if (tryParseTsv(str)) return 'tsv';
  if (tryParseCsv(str)) return 'csv';
  if (tryParseYaml(str, { multilineOnly: true })) return 'yaml';
  return null;
}

function formatChildPath(parentPath: string, key: string | number): string {
  if (typeof key === 'number') return `${parentPath}[${key}]`;
  if (/^[A-Za-z_$][A-Za-z0-9_$]*$/.test(key)) {
    return `${parentPath}.${key}`;
  }
  return `${parentPath}[${JSON.stringify(key)}]`;
}

export function canApplyCodecOverride(
  rawValue: string,
  codec: CodecType
): boolean {
  if (codec === 'raw') return true;
  if (codec === 'jwt') return Boolean(detectJwt(rawValue));
  if (codec === 'escaped-json') return Boolean(tryParseJsonContainer(rawValue));
  if (codec === 'url') return Boolean(detectUrl(rawValue, { requireParams: false }));
  if (codec === 'yaml') return Boolean(tryParseYaml(rawValue));
  if (codec === 'toml') return Boolean(tryParseToml(rawValue));
  if (codec === 'csv') return Boolean(tryParseCsv(rawValue, { forced: true }));
  if (codec === 'tsv') return Boolean(tryParseTsv(rawValue, { forced: true }));
  return Boolean(decodeBase64Utf8(rawValue, { force: true }));
}

function buildAstFromValue(
  value: unknown,
  id: string,
  path: string,
  depth: number,
  options: ParseOptions,
  allowPathOverride = true
): AstNode {
  if (Array.isArray(value)) {
    return {
      kind: 'array',
      id,
      path,
      depth,
      items: value.map((item, index) =>
        buildAstFromValue(
          item,
          `${id}[${index}]`,
          formatChildPath(path, index),
          depth,
          options,
          true
        )
      ),
    };
  }

  if (typeof value === 'object' && value !== null) {
    return {
      kind: 'object',
      id,
      path,
      depth,
      entries: Object.entries(value as Record<string, unknown>).map(([k, v]) => ({
        key: k,
        node: buildAstFromValue(
          v,
          `${id}.${k}`,
          formatChildPath(path, k),
          depth,
          options,
          true
        ),
      })),
    };
  }

  if (typeof value === 'string') {
    const override: CodecType | undefined = allowPathOverride
      ? (options.overrides[id] ?? options.overrides[path])
      : options.overrides[id];
    const autoCodec =
      depth < options.maxDepth
        ? detectStringCodec(value, options.minBase64Length)
        : null;

    if (override === 'raw') {
      return {
        kind: 'primitive',
        id,
        path,
        depth,
        value,
        lockedRaw: true,
        detectedCodec: autoCodec ?? undefined,
      };
    }

    const effectiveCodec: WrapperCodecType | null =
      override ?? autoCodec;

    if (effectiveCodec && depth < options.maxDepth) {
      const wrapped = tryBuildWrapper(
        value,
        effectiveCodec,
        id,
        path,
        depth,
        options,
        Boolean(override)
      );
      if (wrapped) return wrapped;
    }

    return {
      kind: 'primitive',
      id,
      path,
      depth,
      value,
    };
  }

  return {
    kind: 'primitive',
    id,
    path,
    depth,
    value: value as number | boolean | null,
  };
}

function tryBuildWrapper(
  rawValue: string,
  codec: WrapperCodecType,
  id: string,
  path: string,
  depth: number,
  options: ParseOptions,
  forced: boolean
): WrapperAstNode | null {
  if (codec === 'jwt') {
    const jwt = detectJwt(rawValue);
    if (!jwt) return null;
    const rawCached = options.jwtMetaCache?.[id] ?? options.jwtMetaCache?.[path];
    // Reuse cached JWT metadata only when it belongs to this exact encoded token
    const cached =
      rawCached && rawCached.lastEncodedToken === rawValue ? rawCached : undefined;
    const headerNode = buildAstFromValue(
      jwt.header,
      `${id}.$header`,
      `${path}.$header`,
      depth + 1,
      options
    ) as ObjectAstNode;
    const payloadNode = buildAstFromValue(
      jwt.payload,
      `${id}.$payload`,
      `${path}.$payload`,
      depth + 1,
      options
    ) as ObjectAstNode;

    const originalAlg =
      typeof jwt.header.alg === 'string' ? jwt.header.alg : 'HS256';
    const inferredMode: JwtSignStrategy =
      cached?.signatureMode ??
      (originalAlg === 'none' && jwt.signature === '' ? 'none' : 'keep');

    const jwtMeta: JwtMeta = {
      originalSignature: cached?.originalSignature ?? jwt.signature,
      signatureMode: inferredMode,
      secret: cached?.secret ?? '',
      signedSignature: cached?.signedSignature ?? jwt.signature,
      originalAlg,
      lastEncodedToken: rawValue,
    };

    return {
      kind: 'wrapper',
      codec: 'jwt',
      id,
      path,
      depth,
      rawValue,
      jwtMeta,
      jwtHeader: headerNode,
      jwtPayload: payloadNode,
    };
  }

  if (codec === 'escaped-json') {
    const parsed = tryParseJsonContainer(rawValue);
    if (!parsed) return null;
    const child = buildAstFromValue(
      parsed.parsed,
      `${id}.$decoded`,
      path,
      depth + 1,
      options,
      false
    );
    return {
      kind: 'wrapper',
      codec: 'escaped-json',
      id,
      path,
      depth,
      rawValue,
      escapedMeta: { indent: parsed.indent },
      child,
    };
  }

  if (codec === 'url') {
    const parsedUrl = detectUrl(rawValue, { requireParams: !forced });
    if (!parsedUrl) return null;
    const urlObj: Record<string, unknown> = {
      origin: parsedUrl.origin,
      pathname: parsedUrl.pathname,
    };
    if (Object.keys(parsedUrl.query).length > 0) {
      urlObj.query = parsedUrl.query;
    }
    if (parsedUrl.hash) {
      urlObj.hash = parsedUrl.hash;
    }
    const child = buildAstFromValue(
      urlObj,
      `${id}.$decoded`,
      path,
      depth + 1,
      options,
      false
    );
    return {
      kind: 'wrapper',
      codec: 'url',
      id,
      path,
      depth,
      rawValue,
      urlMeta: parsedUrl.meta,
      child,
    };
  }

  if (codec === 'toml') {
    const parsedToml = tryParseToml(rawValue, { multilineOnly: !forced });
    if (!parsedToml) return null;
    const child = buildAstFromValue(
      parsedToml,
      `${id}.$decoded`,
      path,
      depth + 1,
      options,
      false
    );
    return {
      kind: 'wrapper',
      codec: 'toml',
      id,
      path,
      depth,
      rawValue,
      child,
    };
  }

  if (codec === 'yaml') {
    const parsedYaml = tryParseYaml(rawValue, { multilineOnly: !forced });
    if (!parsedYaml) return null;
    const child = buildAstFromValue(
      parsedYaml,
      `${id}.$decoded`,
      path,
      depth + 1,
      options,
      false
    );
    return {
      kind: 'wrapper',
      codec: 'yaml',
      id,
      path,
      depth,
      rawValue,
      child,
    };
  }

  if (codec === 'csv' || codec === 'tsv') {
    const parsedTable =
      codec === 'tsv'
        ? tryParseTsv(rawValue, { forced })
        : tryParseCsv(rawValue, { forced });
    if (!parsedTable) return null;
    const child = buildAstFromValue(
      parsedTable.rows,
      `${id}.$decoded`,
      path,
      depth + 1,
      options,
      false
    );
    return {
      kind: 'wrapper',
      codec,
      id,
      path,
      depth,
      rawValue,
      csvMeta: parsedTable.meta,
      child,
    };
  }

  // base64 or base64url
  const decoded = decodeBase64Utf8(rawValue, {
    minLength: options.minBase64Length,
    force: forced,
  });
  if (!decoded) return null;

  const isUrlSafe =
    forced ? codec === 'base64url' : decoded.isUrlSafe;
  const innerJson = tryParseJsonContainer(decoded.decodedText);
  const child = innerJson
    ? buildAstFromValue(
        innerJson.parsed,
        `${id}.$decoded`,
        path,
        depth + 1,
        options,
        false
      )
    : buildAstFromValue(
        decoded.decodedText,
        `${id}.$decoded`,
        path,
        depth + 1,
        options,
        false
      );

  return {
    kind: 'wrapper',
    codec: isUrlSafe ? 'base64url' : 'base64',
    id,
    path,
    depth,
    rawValue,
    base64Meta: {
      isUrlSafe,
      hasPadding: decoded.hasPadding,
      innerIsJson: Boolean(innerJson),
      innerJsonIndent: innerJson ? innerJson.indent : null,
    },
    child,
  };
}

export function computeStats(root: AstNode): DocumentStats {
  const counts: Record<WrapperCodecType, number> = {
    'escaped-json': 0,
    base64: 0,
    base64url: 0,
    jwt: 0,
    url: 0,
    yaml: 0,
    toml: 0,
    csv: 0,
    tsv: 0,
  };
  let totalNodes = 0;
  let maxDepth = 0;

  function walk(node: AstNode) {
    totalNodes++;
    if (node.depth > maxDepth) maxDepth = node.depth;
    if (node.kind === 'object') {
      for (const entry of node.entries) walk(entry.node);
    } else if (node.kind === 'array') {
      for (const item of node.items) walk(item);
    } else if (node.kind === 'wrapper') {
      counts[node.codec]++;
      if (node.depth + 1 > maxDepth) maxDepth = node.depth + 1;
      if (node.child) walk(node.child);
      if (node.jwtHeader) walk(node.jwtHeader);
      if (node.jwtPayload) walk(node.jwtPayload);
    }
  }

  walk(root);
  return { totalNodes, maxDepth, counts };
}

function detectStandaloneRootCodec(trimmed: string): WrapperCodecType | null {
  if (detectJwt(trimmed)) return 'jwt';
  if (detectUrl(trimmed, { requireParams: false })) return 'url';
  const b64 = decodeBase64Utf8(trimmed, { minLength: 4 });
  if (b64) return b64.codec;
  return null;
}

export function parseJsonToAst(
  rawInputText: string,
  partialOptions?: Partial<ParseOptions>
): ParsedDocument {
  const options: ParseOptions = {
    ...DEFAULT_PARSE_OPTIONS,
    ...partialOptions,
    overrides: partialOptions?.overrides ?? {},
  };

  // 1. Standard JSON
  try {
    const parsed: unknown = JSON.parse(rawInputText);
    const rootIndent = detectJsonIndent(rawInputText);
    const ast = buildAstFromValue(parsed, '$', '$', 0, options);
    return { ast, rootIndent, rootFormat: 'json', stats: computeStats(ast) };
  } catch {
    // Fall through to standalone JWT / URL / Base64 / Base64URL / TOML / YAML
  }

  const trimmed = rawInputText.trim();
  if (!trimmed) {
    throw new Error('Empty input');
  }

  // 2. Standalone JWT / URL / Base64 / Base64URL
  const rootOverride = options.overrides['$'];
  const standaloneCodec = detectStandaloneRootCodec(trimmed);
  if (standaloneCodec) {
    if (rootOverride === 'raw') {
      const ast: AstNode = {
        kind: 'primitive',
        id: '$',
        path: '$',
        depth: 0,
        value: trimmed,
        lockedRaw: true,
        detectedCodec: standaloneCodec,
      };
      return { ast, rootIndent: null, rootFormat: 'standalone', stats: computeStats(ast) };
    }
    const effectiveCodec = rootOverride ?? standaloneCodec;
    const wrapped = tryBuildWrapper(
      trimmed,
      effectiveCodec,
      '$',
      '$',
      0,
      options,
      true
    );
    if (wrapped) {
      return {
        ast: wrapped,
        rootIndent: null,
        rootFormat: 'standalone',
        stats: computeStats(wrapped),
      };
    }
  }

  // 3. Standalone TOML document
  const parsedToml = tryParseToml(trimmed);
  if (parsedToml) {
    const ast = buildAstFromValue(parsedToml, '$', '$', 0, options);
    return { ast, rootIndent: 2, rootFormat: 'toml', stats: computeStats(ast) };
  }

  // 4. Standalone TSV / CSV table
  const parsedTsv = tryParseTsv(rawInputText);
  if (parsedTsv) {
    const ast = buildAstFromValue(parsedTsv.rows, '$', '$', 0, options);
    return {
      ast,
      rootIndent: 2,
      rootFormat: 'tsv',
      rootCsvMeta: parsedTsv.meta,
      stats: computeStats(ast),
    };
  }

  const parsedCsv = tryParseCsv(rawInputText);
  if (parsedCsv) {
    const ast = buildAstFromValue(parsedCsv.rows, '$', '$', 0, options);
    return {
      ast,
      rootIndent: 2,
      rootFormat: 'csv',
      rootCsvMeta: parsedCsv.meta,
      stats: computeStats(ast),
    };
  }

  // 5. Standalone YAML document
  const parsedYaml = tryParseYaml(trimmed);
  if (parsedYaml) {
    const ast = buildAstFromValue(parsedYaml, '$', '$', 0, options);
    return { ast, rootIndent: 2, rootFormat: 'yaml', stats: computeStats(ast) };
  }

  // Re-throw native JSON parse error for unrecognized syntax
  JSON.parse(rawInputText);
  throw new Error('Unsupported input format');
}

export function hasHs256Jwt(node: AstNode): boolean {
  if (node.kind === 'object') {
    return node.entries.some((e) => hasHs256Jwt(e.node));
  }
  if (node.kind === 'array') {
    return node.items.some((item) => hasHs256Jwt(item));
  }
  if (node.kind === 'wrapper') {
    if (node.codec === 'jwt' && node.jwtMeta?.signatureMode === 'hs256') {
      return true;
    }
    return Boolean(
      (node.child && hasHs256Jwt(node.child)) ||
        (node.jwtHeader && hasHs256Jwt(node.jwtHeader)) ||
        (node.jwtPayload && hasHs256Jwt(node.jwtPayload))
    );
  }
  return false;
}

export function encodeAstToValue(node: AstNode): unknown {
  if (node.kind === 'primitive') {
    return node.value;
  }

  if (node.kind === 'array') {
    return node.items.map((item) => encodeAstToValue(item));
  }

  if (node.kind === 'object') {
    const obj: Record<string, unknown> = {};
    for (const entry of node.entries) {
      obj[entry.key] = encodeAstToValue(entry.node);
    }
    return obj;
  }

  // Wrapper node: reverse-encode from inner child/jwt parts
  if (node.codec === 'escaped-json' && node.child) {
    const innerValue = encodeAstToValue(node.child);
    return formatJsonWithIndent(innerValue, node.escapedMeta?.indent ?? null);
  }

  if (node.codec === 'url' && node.child && node.urlMeta) {
    const innerValue = encodeAstToValue(node.child);
    if (typeof innerValue === 'object' && innerValue !== null && !Array.isArray(innerValue)) {
      return encodeUrlFromDecoded(innerValue as Record<string, unknown>, node.urlMeta);
    }
    return String(innerValue ?? '');
  }

  if (node.codec === 'toml' && node.child) {
    return stringifyToml(encodeAstToValue(node.child));
  }

  if (node.codec === 'yaml' && node.child) {
    return stringifyYaml(encodeAstToValue(node.child));
  }

  if ((node.codec === 'csv' || node.codec === 'tsv') && node.child) {
    return stringifyDelimited(
      encodeAstToValue(node.child),
      node.csvMeta ?? { delimiter: node.codec === 'tsv' ? '\t' : ',', lineEnding: '\n', headers: [] }
    );
  }

  if ((node.codec === 'base64' || node.codec === 'base64url') && node.child && node.base64Meta) {
    const innerValue = encodeAstToValue(node.child);
    const plainText = node.base64Meta.innerIsJson
      ? formatJsonWithIndent(innerValue, node.base64Meta.innerJsonIndent)
      : String(innerValue ?? '');
    return encodeUtf8ToBase64(plainText, {
      isUrlSafe: node.base64Meta.isUrlSafe,
      hasPadding: node.base64Meta.hasPadding,
    });
  }

  if (node.codec === 'jwt' && node.jwtHeader && node.jwtPayload && node.jwtMeta) {
    const headerObj = encodeAstToValue(node.jwtHeader) as Record<string, unknown>;
    const payloadObj = encodeAstToValue(node.jwtPayload) as Record<string, unknown>;
    return encodeJwtSync({
      header: headerObj,
      payload: payloadObj,
      signatureMode: node.jwtMeta.signatureMode,
      originalSignature: node.jwtMeta.originalSignature,
      signedSignature: node.jwtMeta.signedSignature,
    });
  }

  return node.rawValue;
}

export function encodeAstToJson(
  node: AstNode,
  rootIndent: string | number | null = 2,
  rootFormat: RootFormat = 'json',
  rootCsvMeta?: CsvMeta
): string {
  const value = encodeAstToValue(node);
  if (rootFormat === 'standalone') {
    return typeof value === 'string'
      ? value
      : formatJsonWithIndent(value, rootIndent);
  }
  if (rootFormat === 'yaml') {
    return stringifyYaml(value);
  }
  if (rootFormat === 'toml') {
    return stringifyToml(value);
  }
  if (rootFormat === 'csv') {
    return stringifyCsv(value, rootCsvMeta);
  }
  if (rootFormat === 'tsv') {
    return stringifyTsv(value, rootCsvMeta);
  }
  return formatJsonWithIndent(value, rootIndent);
}

export async function reSignJwtNodes(node: AstNode): Promise<AstNode> {
  if (node.kind === 'primitive') return node;

  if (node.kind === 'array') {
    const items = await Promise.all(node.items.map((item) => reSignJwtNodes(item)));
    return { ...node, items };
  }

  if (node.kind === 'object') {
    const entries = await Promise.all(
      node.entries.map(async (entry) => ({
        key: entry.key,
        node: await reSignJwtNodes(entry.node),
      }))
    );
    return { ...node, entries };
  }

  if (node.codec === 'jwt' && node.jwtHeader && node.jwtPayload && node.jwtMeta) {
    const nextHeader = (await reSignJwtNodes(node.jwtHeader)) as ObjectAstNode;
    const nextPayload = (await reSignJwtNodes(node.jwtPayload)) as ObjectAstNode;
    const headerObj = encodeAstToValue(nextHeader) as Record<string, unknown>;
    const payloadObj = encodeAstToValue(nextPayload) as Record<string, unknown>;
    const { token, signature } = await encodeJwtAsync({
      header: headerObj,
      payload: payloadObj,
      signatureMode: node.jwtMeta.signatureMode,
      originalSignature: node.jwtMeta.originalSignature,
      secret: node.jwtMeta.secret,
    });
    return {
      ...node,
      rawValue: token,
      jwtHeader: nextHeader,
      jwtPayload: nextPayload,
      jwtMeta: {
        ...node.jwtMeta,
        signedSignature:
          node.jwtMeta.signatureMode === 'hs256'
            ? signature
            : node.jwtMeta.signedSignature,
        lastEncodedToken: token,
      },
    };
  }

  if (node.child) {
    const nextChild = await reSignJwtNodes(node.child);
    const updated: WrapperAstNode = { ...node, child: nextChild };
    return {
      ...updated,
      rawValue: String(encodeAstToValue(updated)),
    };
  }

  return node;
}

export function updateNodeById(
  root: AstNode,
  targetId: string,
  updater: (node: AstNode) => AstNode
): AstNode {
  if (root.id === targetId) {
    return updater(root);
  }

  if (root.kind === 'object') {
    let changed = false;
    const entries = root.entries.map((entry) => {
      const next = updateNodeById(entry.node, targetId, updater);
      if (next !== entry.node) changed = true;
      return next === entry.node ? entry : { key: entry.key, node: next };
    });
    return changed ? { ...root, entries } : root;
  }

  if (root.kind === 'array') {
    let changed = false;
    const items = root.items.map((item) => {
      const next = updateNodeById(item, targetId, updater);
      if (next !== item) changed = true;
      return next;
    });
    return changed ? { ...root, items } : root;
  }

  if (root.kind === 'wrapper') {
    let changed = false;
    let nextChild = root.child;
    let nextHeader = root.jwtHeader;
    let nextPayload = root.jwtPayload;

    if (root.child) {
      nextChild = updateNodeById(root.child, targetId, updater);
      if (nextChild !== root.child) changed = true;
    }
    if (root.jwtHeader) {
      nextHeader = updateNodeById(root.jwtHeader, targetId, updater) as ObjectAstNode;
      if (nextHeader !== root.jwtHeader) changed = true;
    }
    if (root.jwtPayload) {
      nextPayload = updateNodeById(root.jwtPayload, targetId, updater) as ObjectAstNode;
      if (nextPayload !== root.jwtPayload) changed = true;
    }

    if (!changed) return root;
    const updated: WrapperAstNode = {
      ...root,
      child: nextChild,
      jwtHeader: nextHeader,
      jwtPayload: nextPayload,
      dirty: true,
    };
    return {
      ...updated,
      rawValue: String(encodeAstToValue(updated)),
    };
  }

  return root;
}

export function extractJwtMetaCache(
  root: AstNode,
  cache: Record<string, Partial<JwtMeta>> = {}
): Record<string, Partial<JwtMeta>> {
  if (root.kind === 'object') {
    for (const entry of root.entries) extractJwtMetaCache(entry.node, cache);
  } else if (root.kind === 'array') {
    for (const item of root.items) extractJwtMetaCache(item, cache);
  } else if (root.kind === 'wrapper') {
    if (root.codec === 'jwt' && root.jwtMeta) {
      const encoded = String(encodeAstToValue(root));
      const metaSnapshot: Partial<JwtMeta> = {
        ...root.jwtMeta,
        lastEncodedToken: encoded,
      };
      cache[root.id] = metaSnapshot;
      cache[root.path] = metaSnapshot;
    }
    if (root.child) extractJwtMetaCache(root.child, cache);
    if (root.jwtHeader) extractJwtMetaCache(root.jwtHeader, cache);
    if (root.jwtPayload) extractJwtMetaCache(root.jwtPayload, cache);
  }
  return cache;
}

export function flattenDecodedAst(node: AstNode): unknown {
  if (node.kind === 'primitive') return node.value;
  if (node.kind === 'array') return node.items.map((item) => flattenDecodedAst(item));
  if (node.kind === 'object') {
    const out: Record<string, unknown> = {};
    for (const entry of node.entries) {
      out[entry.key] = flattenDecodedAst(entry.node);
    }
    return out;
  }

  if (node.codec === 'jwt' && node.jwtHeader && node.jwtPayload && node.jwtMeta) {
    return {
      $codec: 'jwt',
      header: flattenDecodedAst(node.jwtHeader),
      payload: flattenDecodedAst(node.jwtPayload),
      signature:
        node.jwtMeta.signatureMode === 'none'
          ? ''
          : node.jwtMeta.signatureMode === 'hs256'
            ? node.jwtMeta.signedSignature
            : node.jwtMeta.originalSignature,
      signatureMode: node.jwtMeta.signatureMode,
    };
  }

  if (node.child) {
    return flattenDecodedAst(node.child);
  }

  return node.rawValue;
}

export interface DecodedLineAnnotation {
  line: number; // 1-based line number in formatted decoded JSON
  insertCol: number; // 0-based column offset right after "key":  (stable across raw/decoded toggles)
  nodeId: string;
  path: string;
  codec: CodecType;
  state: 'decoded' | 'raw';
  rawValue: string;
  depth: number;
  metaText: string;
  endLine: number;
}

/**
 * Serialize AST into pretty-printed editable decoded JSON AND record exact 1-based line ranges
 * for every unwrapped wrapper so the Decoded CodeMirror Editor can apply depth-strata highlights
 * and inline codec badges.
 */
export function formatDecodedAstForEditor(root: AstNode): {
  text: string;
  annotations: DecodedLineAnnotation[];
} {
  const lines: string[] = [];
  const annotations: DecodedLineAnnotation[] = [];

  function indentStr(level: number): string {
    return '  '.repeat(level);
  }

  function describeWrapper(node: WrapperAstNode): string {
    if (node.codec === 'escaped-json') {
      const ind = node.escapedMeta?.indent;
      return ind === null || ind === undefined
        ? 'minified'
        : ind === '\t'
          ? 'tab'
          : `${ind}sp`;
    }
    if (node.codec === 'jwt') {
      const mode = node.jwtMeta?.signatureMode ?? 'keep';
      return mode === 'hs256'
        ? node.jwtMeta?.secret
          ? 'HS256'
          : 'HS256?'
        : mode === 'none'
          ? 'none'
          : 'keep';
    }
    if (node.codec === 'url') {
      return node.urlMeta?.wasPercentEncoded ? '%enc' : node.urlMeta?.protocol.replace(/:$/, '') ?? 'url';
    }
    if (node.codec === 'yaml') return 'yaml';
    if (node.codec === 'toml') return 'toml';
    if (node.codec === 'csv') return 'csv';
    if (node.codec === 'tsv') return 'tsv';
    return node.base64Meta?.hasPadding ? 'padded' : 'no-pad';
  }

  function emitNode(
    node: AstNode,
    level: number,
    prefix: string,
    trailingComma: string
  ): void {
    const indent = indentStr(level);
    const insertCol = indent.length + prefix.length;

    if (node.kind === 'primitive') {
      const lineNumber = lines.length + 1;
      lines.push(`${indent}${prefix}${JSON.stringify(node.value)}${trailingComma}`);
      if (node.lockedRaw && typeof node.value === 'string') {
        annotations.push({
          line: lineNumber,
          endLine: lineNumber,
          insertCol,
          nodeId: node.id,
          path: node.path,
          codec: node.detectedCodec ?? 'raw',
          state: 'raw',
          rawValue: node.value,
          depth: node.depth,
          metaText: 'raw',
        });
      }
      return;
    }

    if (node.kind === 'wrapper') {
      const startLine = lines.length + 1;
      if (node.codec === 'jwt' && node.jwtHeader && node.jwtPayload && node.jwtMeta) {
        const sig =
          node.jwtMeta.signatureMode === 'none'
            ? ''
            : node.jwtMeta.signatureMode === 'hs256'
              ? node.jwtMeta.signedSignature
              : node.jwtMeta.originalSignature;

        lines.push(`${indent}${prefix}{`);
        emitNode(node.jwtHeader, level + 1, '"header": ', ',');
        emitNode(node.jwtPayload, level + 1, '"payload": ', ',');
        lines.push(
          `${indentStr(level + 1)}"signature": ${JSON.stringify(sig)}`
        );
        lines.push(`${indent}}${trailingComma}`);
      } else if (node.child) {
        emitNode(node.child, level, prefix, trailingComma);
      } else {
        lines.push(`${indent}${prefix}${JSON.stringify(node.rawValue)}${trailingComma}`);
      }
      const endLine = lines.length;
      annotations.push({
        line: startLine,
        endLine,
        insertCol,
        nodeId: node.id,
        path: node.path,
        codec: node.codec,
        state: 'decoded',
        rawValue: node.rawValue,
        depth: node.depth + 1,
        metaText: describeWrapper(node),
      });
      return;
    }

    if (node.kind === 'object') {
      if (node.entries.length === 0) {
        lines.push(`${indentStr(level)}${prefix}{}${trailingComma}`);
        return;
      }
      lines.push(`${indentStr(level)}${prefix}{`);
      node.entries.forEach((entry, idx) => {
        const comma = idx < node.entries.length - 1 ? ',' : '';
        emitNode(entry.node, level + 1, `${JSON.stringify(entry.key)}: `, comma);
      });
      lines.push(`${indentStr(level)}}${trailingComma}`);
      return;
    }

    // array
    if (node.items.length === 0) {
      lines.push(`${indentStr(level)}${prefix}[]${trailingComma}`);
      return;
    }
    lines.push(`${indentStr(level)}${prefix}[`);
    node.items.forEach((item, idx) => {
      const comma = idx < node.items.length - 1 ? ',' : '';
      emitNode(item, level + 1, '', comma);
    });
    lines.push(`${indentStr(level)}]${trailingComma}`);
  }

  emitNode(root, 0, '', '');
  return { text: lines.join('\n'), annotations };
}

function buildFreshNodeFromDecoded(
  value: unknown,
  id: string,
  path: string,
  depth: number
): AstNode {
  if (Array.isArray(value)) {
    return {
      kind: 'array',
      id,
      path,
      depth,
      dirty: true,
      items: value.map((item, idx) =>
        buildFreshNodeFromDecoded(
          item,
          `${id}[${idx}]`,
          formatChildPath(path, idx),
          depth
        )
      ),
    };
  }
  if (typeof value === 'object' && value !== null) {
    return {
      kind: 'object',
      id,
      path,
      depth,
      dirty: true,
      entries: Object.entries(value as Record<string, unknown>).map(([k, v]) => ({
        key: k,
        node: buildFreshNodeFromDecoded(
          v,
          `${id}.${k}`,
          formatChildPath(path, k),
          depth
        ),
      })),
    };
  }
  return {
    kind: 'primitive',
    id,
    path,
    depth,
    dirty: true,
    value: (value ?? null) as string | number | boolean | null,
  };
}

/**
 * Merge a user-edited decoded JSON value back onto an existing lossless Wrapper AST,
 * preserving every wrapper's encoding metadata (padding, url-safety, indent/minify, JWT strategy)
 * while propagating leaf edits, additions, and deletions cleanly up to the outer JSON string.
 */
export function applyDecodedValueToAst(
  existing: AstNode,
  editedValue: unknown,
  changedIds: Set<string> = new Set()
): { ast: AstNode; changedIds: Set<string> } {
  function merge(node: AstNode, nextVal: unknown): AstNode {
    if (node.kind === 'wrapper') {
      if (node.codec === 'jwt' && node.jwtHeader && node.jwtPayload && node.jwtMeta) {
        if (typeof nextVal === 'object' && nextVal !== null && !Array.isArray(nextVal)) {
          const rec = nextVal as Record<string, unknown>;
          const nextHeader =
            'header' in rec && typeof rec.header === 'object' && rec.header !== null && !Array.isArray(rec.header)
              ? (merge(node.jwtHeader, rec.header) as ObjectAstNode)
              : node.jwtHeader;
          const nextPayload =
            'payload' in rec && typeof rec.payload === 'object' && rec.payload !== null && !Array.isArray(rec.payload)
              ? (merge(node.jwtPayload, rec.payload) as ObjectAstNode)
              : node.jwtPayload;

          let nextMeta = node.jwtMeta;
          if (
            typeof rec.signature === 'string' &&
            node.jwtMeta.signatureMode === 'keep' &&
            rec.signature !== node.jwtMeta.originalSignature
          ) {
            nextMeta = { ...nextMeta, originalSignature: rec.signature };
            changedIds.add(node.id);
          }

          const mutated =
            nextHeader !== node.jwtHeader ||
            nextPayload !== node.jwtPayload ||
            nextMeta !== node.jwtMeta;

          if (!mutated) return node;
          changedIds.add(node.id);
          const updated: WrapperAstNode = {
            ...node,
            jwtHeader: nextHeader,
            jwtPayload: nextPayload,
            jwtMeta: nextMeta,
            dirty: true,
          };
          const rawValue = String(encodeAstToValue(updated));
          return {
            ...updated,
            rawValue,
            jwtMeta: { ...nextMeta, lastEncodedToken: rawValue },
          };
        }
        // User replaced entire JWT object with a primitive/different type
        changedIds.add(node.id);
        return buildFreshNodeFromDecoded(nextVal, node.id, node.path, node.depth);
      }

      if (node.child) {
        const nextChild = merge(node.child, nextVal);
        if (nextChild === node.child) return node;
        changedIds.add(node.id);

        // Update base64 innerIsJson if user changed plain text <-> object/array
        let nextBase64Meta = node.base64Meta;
        if (nextBase64Meta) {
          const childIsContainer =
            nextChild.kind === 'object' || nextChild.kind === 'array';
          if (childIsContainer !== nextBase64Meta.innerIsJson) {
            nextBase64Meta = { ...nextBase64Meta, innerIsJson: childIsContainer };
          }
        }

        const updated: WrapperAstNode = {
          ...node,
          child: nextChild,
          base64Meta: nextBase64Meta,
          dirty: true,
        };
        return {
          ...updated,
          rawValue: String(encodeAstToValue(updated)),
        };
      }

      return node;
    }

    if (node.kind === 'object') {
      if (typeof nextVal !== 'object' || nextVal === null || Array.isArray(nextVal)) {
        changedIds.add(node.id);
        return buildFreshNodeFromDecoded(nextVal, node.id, node.path, node.depth);
      }
      const nextRec = nextVal as Record<string, unknown>;
      const existingMap = new Map(node.entries.map((e) => [e.key, e.node]));
      const nextKeys = Object.keys(nextRec);
      let mutated = nextKeys.length !== node.entries.length;

      const entries = nextKeys.map((k, idx) => {
        const prev = existingMap.get(k);
        if (!prev) {
          mutated = true;
          const childId = `${node.id}.${k}`;
          changedIds.add(childId);
          return {
            key: k,
            node: buildFreshNodeFromDecoded(
              nextRec[k],
              childId,
              formatChildPath(node.path, k),
              node.depth
            ),
          };
        }
        if (node.entries[idx]?.key !== k) mutated = true;
        const mergedChild = merge(prev, nextRec[k]);
        if (mergedChild !== prev) mutated = true;
        return { key: k, node: mergedChild };
      });

      if (!mutated) return node;
      return { ...node, entries, dirty: true };
    }

    if (node.kind === 'array') {
      if (!Array.isArray(nextVal)) {
        changedIds.add(node.id);
        return buildFreshNodeFromDecoded(nextVal, node.id, node.path, node.depth);
      }
      let mutated = nextVal.length !== node.items.length;
      const items = nextVal.map((itemVal, idx) => {
        const prev = node.items[idx];
        if (!prev) {
          mutated = true;
          const itemId = `${node.id}[${idx}]`;
          changedIds.add(itemId);
          return buildFreshNodeFromDecoded(
            itemVal,
            itemId,
            formatChildPath(node.path, idx),
            node.depth
          );
        }
        const mergedItem = merge(prev, itemVal);
        if (mergedItem !== prev) mutated = true;
        return mergedItem;
      });

      if (!mutated) return node;
      return { ...node, items, dirty: true };
    }

    // primitive
    if (
      typeof nextVal === 'object' &&
      nextVal !== null
    ) {
      changedIds.add(node.id);
      return buildFreshNodeFromDecoded(nextVal, node.id, node.path, node.depth);
    }

    if (Object.is(node.value, nextVal)) return node;
    changedIds.add(node.id);
    return {
      ...node,
      value: (nextVal ?? null) as string | number | boolean | null,
      dirty: true,
    };
  }

  const ast = merge(existing, editedValue);
  return { ast, changedIds };
}

export interface WrapperSummaryItem {
  id: string;
  path: string;
  codec: WrapperCodecType;
  depth: number;
  meta: Record<string, unknown>;
}

export function listWrapperNodes(root: AstNode): WrapperSummaryItem[] {
  const list: WrapperSummaryItem[] = [];
  function walk(node: AstNode) {
    if (node.kind === 'object') {
      for (const entry of node.entries) walk(entry.node);
    } else if (node.kind === 'array') {
      for (const item of node.items) walk(item);
    } else if (node.kind === 'wrapper') {
      list.push({
        id: node.id,
        path: node.path,
        codec: node.codec,
        depth: node.depth,
        meta:
          node.codec === 'jwt'
            ? {
                signatureMode: node.jwtMeta?.signatureMode,
                alg: node.jwtMeta?.originalAlg,
              }
            : node.codec === 'escaped-json'
              ? { indent: node.escapedMeta?.indent ?? 'minified' }
              : node.codec === 'url'
                ? {
                    protocol: node.urlMeta?.protocol,
                    wasPercentEncoded: node.urlMeta?.wasPercentEncoded,
                  }
                : node.codec === 'yaml' ||
                    node.codec === 'toml' ||
                    node.codec === 'csv' ||
                    node.codec === 'tsv'
                  ? { format: node.codec }
                  : {
                      isUrlSafe: node.base64Meta?.isUrlSafe,
                      hasPadding: node.base64Meta?.hasPadding,
                      innerIsJson: node.base64Meta?.innerIsJson,
                    },
      });
      if (node.child) walk(node.child);
      if (node.jwtHeader) walk(node.jwtHeader);
      if (node.jwtPayload) walk(node.jwtPayload);
    }
  }
  walk(root);
  return list;
}

function findNodeByPath(root: AstNode, targetPath: string): AstNode | null {
  const normalized = targetPath.startsWith('$') ? targetPath : `$.${targetPath}`;
  if (root.path === normalized || root.id === normalized) return root;

  if (root.kind === 'object') {
    for (const entry of root.entries) {
      const found = findNodeByPath(entry.node, normalized);
      if (found) return found;
    }
  } else if (root.kind === 'array') {
    for (const item of root.items) {
      const found = findNodeByPath(item, normalized);
      if (found) return found;
    }
  } else if (root.kind === 'wrapper') {
    if (root.child) {
      const found = findNodeByPath(root.child, normalized);
      if (found) return found;
    }
    if (root.jwtHeader) {
      const found = findNodeByPath(root.jwtHeader, normalized);
      if (found) return found;
    }
    if (root.jwtPayload) {
      const found = findNodeByPath(root.jwtPayload, normalized);
      if (found) return found;
    }
  }
  return null;
}

export async function patchJsonByPath(params: {
  rawJson: string;
  targetPath: string;
  newValue: string | number | boolean | null;
  parseOptions?: Partial<ParseOptions>;
  jwtStrategy?: JwtSignStrategy;
  jwtSecret?: string;
}): Promise<{ raw: string; ast: AstNode; stats: DocumentStats }> {
  const doc = parseJsonToAst(params.rawJson, params.parseOptions);
  let target = findNodeByPath(doc.ast, params.targetPath);
  // When targeting a wrapper whose decoded content is a plain primitive (e.g. Base64 UTF-8 text),
  // unwrap to the innermost primitive leaf so patching reverse-encodes cleanly through the wrapper.
  while (target && target.kind === 'wrapper' && target.child) {
    target = target.child;
  }
  if (!target) {
    throw new Error(`Path not found in decoded AST: ${params.targetPath}`);
  }
  if (target.kind !== 'primitive') {
    throw new Error(`Target path "${params.targetPath}" is a ${target.kind}, not a primitive leaf.`);
  }

  let nextAst = updateNodeById(doc.ast, target.id, (n) => {
    if (n.kind !== 'primitive') return n;
    return { ...n, value: params.newValue, dirty: true };
  });

  if (params.jwtStrategy) {
    nextAst = applyJwtStrategyToAncestors(
      nextAst,
      target.id,
      params.jwtStrategy,
      params.jwtSecret
    );
  }

  nextAst = await reSignJwtNodes(nextAst);
  const raw = encodeAstToJson(
    nextAst,
    doc.rootIndent,
    doc.rootFormat,
    doc.rootCsvMeta
  );
  return { raw, ast: nextAst, stats: computeStats(nextAst) };
}

function applyJwtStrategyToAncestors(
  node: AstNode,
  descendantId: string,
  strategy: JwtSignStrategy,
  secret?: string
): AstNode {
  if (node.kind === 'object') {
    return {
      ...node,
      entries: node.entries.map((e) => ({
        key: e.key,
        node: applyJwtStrategyToAncestors(e.node, descendantId, strategy, secret),
      })),
    };
  }
  if (node.kind === 'array') {
    return {
      ...node,
      items: node.items.map((item) =>
        applyJwtStrategyToAncestors(item, descendantId, strategy, secret)
      ),
    };
  }
  if (node.kind === 'wrapper') {
    const isAncestor = descendantId.startsWith(`${node.id}.`);
    let jwtMeta = node.jwtMeta;
    let jwtHeader = node.jwtHeader;
    if (node.codec === 'jwt' && isAncestor && jwtMeta) {
      jwtMeta = {
        ...jwtMeta,
        signatureMode: strategy,
        secret: secret ?? jwtMeta.secret,
      };
      if (strategy === 'none' && jwtHeader) {
        jwtHeader = updateJwtHeaderAlg(jwtHeader, 'none');
      } else if (strategy === 'hs256' && jwtHeader) {
        jwtHeader = updateJwtHeaderAlg(jwtHeader, 'HS256');
      }
    }
    return {
      ...node,
      jwtMeta,
      jwtHeader: jwtHeader
        ? (applyJwtStrategyToAncestors(jwtHeader, descendantId, strategy, secret) as ObjectAstNode)
        : undefined,
      jwtPayload: node.jwtPayload
        ? (applyJwtStrategyToAncestors(node.jwtPayload, descendantId, strategy, secret) as ObjectAstNode)
        : undefined,
      child: node.child
        ? applyJwtStrategyToAncestors(node.child, descendantId, strategy, secret)
        : undefined,
    };
  }
  return node;
}

export function updateJwtHeaderAlg(
  headerNode: ObjectAstNode,
  newAlg: string
): ObjectAstNode {
  let found = false;
  const entries = headerNode.entries.map((entry) => {
    if (entry.key === 'alg' && entry.node.kind === 'primitive') {
      found = true;
      return {
        key: 'alg',
        node: { ...entry.node, value: newAlg, dirty: true },
      };
    }
    return entry;
  });
  if (!found) {
    entries.unshift({
      key: 'alg',
      node: {
        kind: 'primitive',
        id: `${headerNode.id}.alg`,
        path: `${headerNode.path}.alg`,
        depth: headerNode.depth,
        value: newAlg,
        dirty: true,
      },
    });
  }
  return { ...headerNode, entries };
}

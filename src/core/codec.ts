import { decodeBase64Utf8, encodeUtf8ToBase64 } from './base64';
import { detectJwt, encodeJwtAsync, encodeJwtSync } from './jwt';
import type {
  AstNode,
  CodecType,
  DocumentStats,
  JwtMeta,
  JwtSignStrategy,
  ObjectAstNode,
  ParsedDocument,
  ParseOptions,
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
  // Priority 3: Base64 / Base64URL
  const b64 = decodeBase64Utf8(str, { minLength: minBase64Length });
  if (b64) return b64.codec;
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

export function parseJsonToAst(
  rawJsonText: string,
  partialOptions?: Partial<ParseOptions>
): ParsedDocument {
  const options: ParseOptions = {
    ...DEFAULT_PARSE_OPTIONS,
    ...partialOptions,
    overrides: partialOptions?.overrides ?? {},
  };

  const parsed: unknown = JSON.parse(rawJsonText);
  const rootIndent = detectJsonIndent(rawJsonText);
  const ast = buildAstFromValue(parsed, '$', '$', 0, options);
  const stats = computeStats(ast);

  return { ast, rootIndent, stats };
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
  rootIndent: string | number | null = 2
): string {
  const value = encodeAstToValue(node);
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
  const raw = encodeAstToJson(nextAst, doc.rootIndent);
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

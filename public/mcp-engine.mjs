// src/core/base64.ts
var BASE64_CHARS = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
var BASE64_LOOKUP = new Uint8Array(128).fill(255);
for (let i = 0; i < BASE64_CHARS.length; i++) {
  BASE64_LOOKUP[BASE64_CHARS.charCodeAt(i)] = i;
}
BASE64_LOOKUP["-".charCodeAt(0)] = 62;
BASE64_LOOKUP["_".charCodeAt(0)] = 63;
var textEncoder = new TextEncoder();
var textDecoderFatal = new TextDecoder("utf-8", { fatal: true });
function encodeBytesToBase64(bytes, options) {
  let out = "";
  const len = bytes.length;
  for (let i = 0; i < len; i += 3) {
    const b0 = bytes[i];
    const b1 = i + 1 < len ? bytes[i + 1] : 0;
    const b2 = i + 2 < len ? bytes[i + 2] : 0;
    out += BASE64_CHARS[b0 >> 2 & 63];
    out += BASE64_CHARS[(b0 & 3) << 4 | b1 >> 4 & 15];
    if (i + 1 < len) {
      out += BASE64_CHARS[(b1 & 15) << 2 | b2 >> 6 & 3];
    } else if (options.hasPadding) {
      out += "=";
    }
    if (i + 2 < len) {
      out += BASE64_CHARS[b2 & 63];
    } else if (options.hasPadding) {
      out += "=";
    }
  }
  if (options.isUrlSafe) {
    out = out.replace(/\+/g, "-").replace(/\//g, "_");
  }
  if (!options.hasPadding) {
    out = out.replace(/=+$/, "");
  }
  return out;
}
function encodeUtf8ToBase64(text, options) {
  return encodeBytesToBase64(textEncoder.encode(text), options);
}
function decodeBase64ToBytes(input) {
  if (!input || input.length === 0) return null;
  const isStd = /^[A-Za-z0-9+/]+={0,2}$/.test(input);
  const isUrl = /^[A-Za-z0-9\-_]+={0,2}$/.test(input);
  if (!isStd && !isUrl) return null;
  const stripped = input.replace(/=+$/, "");
  if (stripped.length === 0 || stripped.length % 4 === 1) return null;
  if (input.includes("=") && input.length % 4 !== 0) return null;
  const outLen = Math.floor(stripped.length * 3 / 4);
  const bytes = new Uint8Array(outLen);
  let byteIdx = 0;
  for (let i = 0; i < stripped.length; i += 4) {
    const c0 = BASE64_LOOKUP[stripped.charCodeAt(i)];
    const c1 = BASE64_LOOKUP[stripped.charCodeAt(i + 1)];
    const c2 = i + 2 < stripped.length ? BASE64_LOOKUP[stripped.charCodeAt(i + 2)] : 0;
    const c3 = i + 3 < stripped.length ? BASE64_LOOKUP[stripped.charCodeAt(i + 3)] : 0;
    if (c0 === 255 || c1 === 255 || c2 === 255 || c3 === 255) return null;
    bytes[byteIdx++] = c0 << 2 | c1 >> 4;
    if (i + 2 < stripped.length && byteIdx < outLen) {
      bytes[byteIdx++] = (c1 & 15) << 4 | c2 >> 2;
    }
    if (i + 3 < stripped.length && byteIdx < outLen) {
      bytes[byteIdx++] = (c2 & 3) << 6 | c3;
    }
  }
  const hasPadding = input.includes("=");
  const isUrlSafe = /[-_]/.test(input);
  const reEncoded = encodeBytesToBase64(bytes, { isUrlSafe, hasPadding });
  if (reEncoded !== input) {
    const alt = encodeBytesToBase64(bytes, { isUrlSafe: !isUrlSafe, hasPadding });
    if (alt !== input) return null;
  }
  return bytes;
}
function isReadableUtf8Text(text) {
  if (text.length === 0) return false;
  let controlCount = 0;
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    if (code < 32 && code !== 9 && code !== 10 && code !== 13) {
      return false;
    }
    if (code === 127 || code >= 128 && code <= 159) {
      controlCount++;
    }
  }
  return controlCount === 0;
}
function decodeBase64Utf8(input, options = {}) {
  const minLength = options.minLength ?? 16;
  const force = options.force ?? false;
  if (!force) {
    if (input.length < minLength) return null;
    if (/^[0-9a-fA-F]+$/.test(input)) return null;
    if (/^[a-z]+$/.test(input) || /^[A-Z]+$/.test(input)) return null;
    if (/^[a-z0-9_-]+$/.test(input) && input.includes("-") && !input.includes("_")) {
      const maybeBytes = decodeBase64ToBytes(input);
      if (!maybeBytes) return null;
      try {
        const txt = textDecoderFatal.decode(maybeBytes);
        const trimmed = txt.trim();
        if (!(trimmed.startsWith("{") && trimmed.endsWith("}") || trimmed.startsWith("[") && trimmed.endsWith("]"))) {
          return null;
        }
      } catch {
        return null;
      }
    }
  }
  const bytes = decodeBase64ToBytes(input);
  if (!bytes) return null;
  let decodedText;
  try {
    decodedText = textDecoderFatal.decode(bytes);
  } catch {
    return null;
  }
  if (!force && !isReadableUtf8Text(decodedText)) {
    return null;
  }
  const hasPadding = input.includes("=");
  const hasUrlChars = /[-_]/.test(input);
  const hasStdChars = /[+/]/.test(input);
  const isUrlSafe = hasUrlChars || !hasStdChars && !hasPadding;
  const codec = isUrlSafe ? "base64url" : "base64";
  return {
    codec,
    decodedText,
    isUrlSafe,
    hasPadding
  };
}

// src/core/jwt.ts
var textEncoder2 = new TextEncoder();
var textDecoderFatal2 = new TextDecoder("utf-8", { fatal: true });
function decodeBase64UrlJsonObject(segment) {
  if (!segment || !/^[A-Za-z0-9\-_]+$/.test(segment)) return null;
  const bytes = decodeBase64ToBytes(segment);
  if (!bytes) return null;
  try {
    const text = textDecoderFatal2.decode(bytes);
    const trimmed = text.trim();
    if (!trimmed.startsWith("{") || !trimmed.endsWith("}")) return null;
    const parsed = JSON.parse(trimmed);
    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}
function detectJwt(input) {
  if (!input || input.length < 10 || input.includes(" ") || input.includes("\n")) {
    return null;
  }
  const parts = input.split(".");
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
    rawPayload
  };
}
async function signHs256(signingInput, secret) {
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) {
    throw new Error("Web Crypto API (crypto.subtle) is not available in this runtime.");
  }
  const keyBytes = textEncoder2.encode(secret);
  const key = await subtle.importKey(
    "raw",
    keyBytes,
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const signatureBuffer = await subtle.sign("HMAC", key, textEncoder2.encode(signingInput));
  return encodeBytesToBase64(new Uint8Array(signatureBuffer), {
    isUrlSafe: true,
    hasPadding: false
  });
}
function buildJwtSigningParts(header, payload, signatureMode) {
  const effectiveHeader = { ...header };
  if (signatureMode === "none") {
    effectiveHeader.alg = "none";
  } else if (signatureMode === "hs256" && effectiveHeader.alg === "none") {
    effectiveHeader.alg = "HS256";
  }
  return {
    headerSeg: encodeUtf8ToBase64(JSON.stringify(effectiveHeader), {
      isUrlSafe: true,
      hasPadding: false
    }),
    payloadSeg: encodeUtf8ToBase64(JSON.stringify(payload), {
      isUrlSafe: true,
      hasPadding: false
    })
  };
}
function encodeJwtSync(params) {
  const { headerSeg, payloadSeg } = buildJwtSigningParts(
    params.header,
    params.payload,
    params.signatureMode
  );
  if (params.signatureMode === "none") {
    return `${headerSeg}.${payloadSeg}.`;
  }
  if (params.signatureMode === "hs256") {
    return `${headerSeg}.${payloadSeg}.${params.signedSignature ?? ""}`;
  }
  return `${headerSeg}.${payloadSeg}.${params.originalSignature}`;
}
async function encodeJwtAsync(params) {
  const { headerSeg, payloadSeg } = buildJwtSigningParts(
    params.header,
    params.payload,
    params.signatureMode
  );
  if (params.signatureMode === "none") {
    return { token: `${headerSeg}.${payloadSeg}.`, signature: "" };
  }
  if (params.signatureMode === "hs256") {
    const secret = params.secret ?? "";
    if (secret.length === 0) {
      return { token: `${headerSeg}.${payloadSeg}.`, signature: "" };
    }
    const sig = await signHs256(`${headerSeg}.${payloadSeg}`, secret);
    return { token: `${headerSeg}.${payloadSeg}.${sig}`, signature: sig };
  }
  return {
    token: `${headerSeg}.${payloadSeg}.${params.originalSignature}`,
    signature: params.originalSignature
  };
}

// src/core/codec.ts
var DEFAULT_PARSE_OPTIONS = {
  minBase64Length: 16,
  maxDepth: 12,
  overrides: {}
};
function detectJsonIndent(text) {
  const match = text.match(/^[\{\[][ \t]*\r?\n([ \t]+)"/);
  if (!match) {
    const arrMatch = text.match(/^\[[ \t]*\r?\n([ \t]+)/);
    if (!arrMatch) return null;
    const indent2 = arrMatch[1];
    return indent2.includes("	") ? "	" : indent2.length;
  }
  const indent = match[1];
  return indent.includes("	") ? "	" : indent.length;
}
function formatJsonWithIndent(value, indent) {
  return indent === null ? JSON.stringify(value) : JSON.stringify(value, null, indent);
}
function tryParseJsonContainer(text) {
  const trimmed = text.trim();
  if (!(trimmed.startsWith("{") && trimmed.endsWith("}")) && !(trimmed.startsWith("[") && trimmed.endsWith("]"))) {
    return null;
  }
  try {
    const parsed = JSON.parse(trimmed);
    if (typeof parsed === "object" && parsed !== null) {
      return {
        parsed,
        indent: detectJsonIndent(trimmed)
      };
    }
    return null;
  } catch {
    return null;
  }
}
function detectStringCodec(str, minBase64Length = 16) {
  if (detectJwt(str)) return "jwt";
  if (tryParseJsonContainer(str)) return "escaped-json";
  const b64 = decodeBase64Utf8(str, { minLength: minBase64Length });
  if (b64) return b64.codec;
  return null;
}
function formatChildPath(parentPath, key) {
  if (typeof key === "number") return `${parentPath}[${key}]`;
  if (/^[A-Za-z_$][A-Za-z0-9_$]*$/.test(key)) {
    return `${parentPath}.${key}`;
  }
  return `${parentPath}[${JSON.stringify(key)}]`;
}
function buildAstFromValue(value, id, path, depth, options, allowPathOverride = true) {
  if (Array.isArray(value)) {
    return {
      kind: "array",
      id,
      path,
      depth,
      items: value.map(
        (item, index) => buildAstFromValue(
          item,
          `${id}[${index}]`,
          formatChildPath(path, index),
          depth,
          options,
          true
        )
      )
    };
  }
  if (typeof value === "object" && value !== null) {
    return {
      kind: "object",
      id,
      path,
      depth,
      entries: Object.entries(value).map(([k, v]) => ({
        key: k,
        node: buildAstFromValue(
          v,
          `${id}.${k}`,
          formatChildPath(path, k),
          depth,
          options,
          true
        )
      }))
    };
  }
  if (typeof value === "string") {
    const override = allowPathOverride ? options.overrides[id] ?? options.overrides[path] : options.overrides[id];
    const autoCodec = depth < options.maxDepth ? detectStringCodec(value, options.minBase64Length) : null;
    if (override === "raw") {
      return {
        kind: "primitive",
        id,
        path,
        depth,
        value,
        lockedRaw: true,
        detectedCodec: autoCodec ?? void 0
      };
    }
    const effectiveCodec = override ?? autoCodec;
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
      kind: "primitive",
      id,
      path,
      depth,
      value
    };
  }
  return {
    kind: "primitive",
    id,
    path,
    depth,
    value
  };
}
function tryBuildWrapper(rawValue, codec, id, path, depth, options, forced) {
  if (codec === "jwt") {
    const jwt = detectJwt(rawValue);
    if (!jwt) return null;
    const rawCached = options.jwtMetaCache?.[id] ?? options.jwtMetaCache?.[path];
    const cached = rawCached && rawCached.lastEncodedToken === rawValue ? rawCached : void 0;
    const headerNode = buildAstFromValue(
      jwt.header,
      `${id}.$header`,
      `${path}.$header`,
      depth + 1,
      options
    );
    const payloadNode = buildAstFromValue(
      jwt.payload,
      `${id}.$payload`,
      `${path}.$payload`,
      depth + 1,
      options
    );
    const originalAlg = typeof jwt.header.alg === "string" ? jwt.header.alg : "HS256";
    const inferredMode = cached?.signatureMode ?? (originalAlg === "none" && jwt.signature === "" ? "none" : "keep");
    const jwtMeta = {
      originalSignature: cached?.originalSignature ?? jwt.signature,
      signatureMode: inferredMode,
      secret: cached?.secret ?? "",
      signedSignature: cached?.signedSignature ?? jwt.signature,
      originalAlg,
      lastEncodedToken: rawValue
    };
    return {
      kind: "wrapper",
      codec: "jwt",
      id,
      path,
      depth,
      rawValue,
      jwtMeta,
      jwtHeader: headerNode,
      jwtPayload: payloadNode
    };
  }
  if (codec === "escaped-json") {
    const parsed = tryParseJsonContainer(rawValue);
    if (!parsed) return null;
    const child2 = buildAstFromValue(
      parsed.parsed,
      `${id}.$decoded`,
      path,
      depth + 1,
      options,
      false
    );
    return {
      kind: "wrapper",
      codec: "escaped-json",
      id,
      path,
      depth,
      rawValue,
      escapedMeta: { indent: parsed.indent },
      child: child2
    };
  }
  const decoded = decodeBase64Utf8(rawValue, {
    minLength: options.minBase64Length,
    force: forced
  });
  if (!decoded) return null;
  const isUrlSafe = forced ? codec === "base64url" : decoded.isUrlSafe;
  const innerJson = tryParseJsonContainer(decoded.decodedText);
  const child = innerJson ? buildAstFromValue(
    innerJson.parsed,
    `${id}.$decoded`,
    path,
    depth + 1,
    options,
    false
  ) : buildAstFromValue(
    decoded.decodedText,
    `${id}.$decoded`,
    path,
    depth + 1,
    options,
    false
  );
  return {
    kind: "wrapper",
    codec: isUrlSafe ? "base64url" : "base64",
    id,
    path,
    depth,
    rawValue,
    base64Meta: {
      isUrlSafe,
      hasPadding: decoded.hasPadding,
      innerIsJson: Boolean(innerJson),
      innerJsonIndent: innerJson ? innerJson.indent : null
    },
    child
  };
}
function computeStats(root) {
  const counts = {
    "escaped-json": 0,
    base64: 0,
    base64url: 0,
    jwt: 0
  };
  let totalNodes = 0;
  let maxDepth = 0;
  function walk(node) {
    totalNodes++;
    if (node.depth > maxDepth) maxDepth = node.depth;
    if (node.kind === "object") {
      for (const entry of node.entries) walk(entry.node);
    } else if (node.kind === "array") {
      for (const item of node.items) walk(item);
    } else if (node.kind === "wrapper") {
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
function parseJsonToAst(rawJsonText, partialOptions) {
  const options = {
    ...DEFAULT_PARSE_OPTIONS,
    ...partialOptions,
    overrides: partialOptions?.overrides ?? {}
  };
  const parsed = JSON.parse(rawJsonText);
  const rootIndent = detectJsonIndent(rawJsonText);
  const ast = buildAstFromValue(parsed, "$", "$", 0, options);
  const stats = computeStats(ast);
  return { ast, rootIndent, stats };
}
function encodeAstToValue(node) {
  if (node.kind === "primitive") {
    return node.value;
  }
  if (node.kind === "array") {
    return node.items.map((item) => encodeAstToValue(item));
  }
  if (node.kind === "object") {
    const obj = {};
    for (const entry of node.entries) {
      obj[entry.key] = encodeAstToValue(entry.node);
    }
    return obj;
  }
  if (node.codec === "escaped-json" && node.child) {
    const innerValue = encodeAstToValue(node.child);
    return formatJsonWithIndent(innerValue, node.escapedMeta?.indent ?? null);
  }
  if ((node.codec === "base64" || node.codec === "base64url") && node.child && node.base64Meta) {
    const innerValue = encodeAstToValue(node.child);
    const plainText = node.base64Meta.innerIsJson ? formatJsonWithIndent(innerValue, node.base64Meta.innerJsonIndent) : String(innerValue ?? "");
    return encodeUtf8ToBase64(plainText, {
      isUrlSafe: node.base64Meta.isUrlSafe,
      hasPadding: node.base64Meta.hasPadding
    });
  }
  if (node.codec === "jwt" && node.jwtHeader && node.jwtPayload && node.jwtMeta) {
    const headerObj = encodeAstToValue(node.jwtHeader);
    const payloadObj = encodeAstToValue(node.jwtPayload);
    return encodeJwtSync({
      header: headerObj,
      payload: payloadObj,
      signatureMode: node.jwtMeta.signatureMode,
      originalSignature: node.jwtMeta.originalSignature,
      signedSignature: node.jwtMeta.signedSignature
    });
  }
  return node.rawValue;
}
function encodeAstToJson(node, rootIndent = 2) {
  const value = encodeAstToValue(node);
  return formatJsonWithIndent(value, rootIndent);
}
async function reSignJwtNodes(node) {
  if (node.kind === "primitive") return node;
  if (node.kind === "array") {
    const items = await Promise.all(node.items.map((item) => reSignJwtNodes(item)));
    return { ...node, items };
  }
  if (node.kind === "object") {
    const entries = await Promise.all(
      node.entries.map(async (entry) => ({
        key: entry.key,
        node: await reSignJwtNodes(entry.node)
      }))
    );
    return { ...node, entries };
  }
  if (node.codec === "jwt" && node.jwtHeader && node.jwtPayload && node.jwtMeta) {
    const nextHeader = await reSignJwtNodes(node.jwtHeader);
    const nextPayload = await reSignJwtNodes(node.jwtPayload);
    const headerObj = encodeAstToValue(nextHeader);
    const payloadObj = encodeAstToValue(nextPayload);
    const { token, signature } = await encodeJwtAsync({
      header: headerObj,
      payload: payloadObj,
      signatureMode: node.jwtMeta.signatureMode,
      originalSignature: node.jwtMeta.originalSignature,
      secret: node.jwtMeta.secret
    });
    return {
      ...node,
      rawValue: token,
      jwtHeader: nextHeader,
      jwtPayload: nextPayload,
      jwtMeta: {
        ...node.jwtMeta,
        signedSignature: node.jwtMeta.signatureMode === "hs256" ? signature : node.jwtMeta.signedSignature,
        lastEncodedToken: token
      }
    };
  }
  if (node.child) {
    const nextChild = await reSignJwtNodes(node.child);
    const updated = { ...node, child: nextChild };
    return {
      ...updated,
      rawValue: String(encodeAstToValue(updated))
    };
  }
  return node;
}
function updateNodeById(root, targetId, updater) {
  if (root.id === targetId) {
    return updater(root);
  }
  if (root.kind === "object") {
    let changed = false;
    const entries = root.entries.map((entry) => {
      const next = updateNodeById(entry.node, targetId, updater);
      if (next !== entry.node) changed = true;
      return next === entry.node ? entry : { key: entry.key, node: next };
    });
    return changed ? { ...root, entries } : root;
  }
  if (root.kind === "array") {
    let changed = false;
    const items = root.items.map((item) => {
      const next = updateNodeById(item, targetId, updater);
      if (next !== item) changed = true;
      return next;
    });
    return changed ? { ...root, items } : root;
  }
  if (root.kind === "wrapper") {
    let changed = false;
    let nextChild = root.child;
    let nextHeader = root.jwtHeader;
    let nextPayload = root.jwtPayload;
    if (root.child) {
      nextChild = updateNodeById(root.child, targetId, updater);
      if (nextChild !== root.child) changed = true;
    }
    if (root.jwtHeader) {
      nextHeader = updateNodeById(root.jwtHeader, targetId, updater);
      if (nextHeader !== root.jwtHeader) changed = true;
    }
    if (root.jwtPayload) {
      nextPayload = updateNodeById(root.jwtPayload, targetId, updater);
      if (nextPayload !== root.jwtPayload) changed = true;
    }
    if (!changed) return root;
    const updated = {
      ...root,
      child: nextChild,
      jwtHeader: nextHeader,
      jwtPayload: nextPayload,
      dirty: true
    };
    return {
      ...updated,
      rawValue: String(encodeAstToValue(updated))
    };
  }
  return root;
}
function flattenDecodedAst(node) {
  if (node.kind === "primitive") return node.value;
  if (node.kind === "array") return node.items.map((item) => flattenDecodedAst(item));
  if (node.kind === "object") {
    const out = {};
    for (const entry of node.entries) {
      out[entry.key] = flattenDecodedAst(entry.node);
    }
    return out;
  }
  if (node.codec === "jwt" && node.jwtHeader && node.jwtPayload && node.jwtMeta) {
    return {
      $codec: "jwt",
      header: flattenDecodedAst(node.jwtHeader),
      payload: flattenDecodedAst(node.jwtPayload),
      signature: node.jwtMeta.signatureMode === "none" ? "" : node.jwtMeta.signatureMode === "hs256" ? node.jwtMeta.signedSignature : node.jwtMeta.originalSignature,
      signatureMode: node.jwtMeta.signatureMode
    };
  }
  if (node.child) {
    return flattenDecodedAst(node.child);
  }
  return node.rawValue;
}
function listWrapperNodes(root) {
  const list = [];
  function walk(node) {
    if (node.kind === "object") {
      for (const entry of node.entries) walk(entry.node);
    } else if (node.kind === "array") {
      for (const item of node.items) walk(item);
    } else if (node.kind === "wrapper") {
      list.push({
        id: node.id,
        path: node.path,
        codec: node.codec,
        depth: node.depth,
        meta: node.codec === "jwt" ? {
          signatureMode: node.jwtMeta?.signatureMode,
          alg: node.jwtMeta?.originalAlg
        } : node.codec === "escaped-json" ? { indent: node.escapedMeta?.indent ?? "minified" } : {
          isUrlSafe: node.base64Meta?.isUrlSafe,
          hasPadding: node.base64Meta?.hasPadding,
          innerIsJson: node.base64Meta?.innerIsJson
        }
      });
      if (node.child) walk(node.child);
      if (node.jwtHeader) walk(node.jwtHeader);
      if (node.jwtPayload) walk(node.jwtPayload);
    }
  }
  walk(root);
  return list;
}
function findNodeByPath(root, targetPath) {
  const normalized = targetPath.startsWith("$") ? targetPath : `$.${targetPath}`;
  if (root.path === normalized || root.id === normalized) return root;
  if (root.kind === "object") {
    for (const entry of root.entries) {
      const found = findNodeByPath(entry.node, normalized);
      if (found) return found;
    }
  } else if (root.kind === "array") {
    for (const item of root.items) {
      const found = findNodeByPath(item, normalized);
      if (found) return found;
    }
  } else if (root.kind === "wrapper") {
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
async function patchJsonByPath(params) {
  const doc = parseJsonToAst(params.rawJson, params.parseOptions);
  let target = findNodeByPath(doc.ast, params.targetPath);
  while (target && target.kind === "wrapper" && target.child) {
    target = target.child;
  }
  if (!target) {
    throw new Error(`Path not found in decoded AST: ${params.targetPath}`);
  }
  if (target.kind !== "primitive") {
    throw new Error(`Target path "${params.targetPath}" is a ${target.kind}, not a primitive leaf.`);
  }
  let nextAst = updateNodeById(doc.ast, target.id, (n) => {
    if (n.kind !== "primitive") return n;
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
function applyJwtStrategyToAncestors(node, descendantId, strategy, secret) {
  if (node.kind === "object") {
    return {
      ...node,
      entries: node.entries.map((e) => ({
        key: e.key,
        node: applyJwtStrategyToAncestors(e.node, descendantId, strategy, secret)
      }))
    };
  }
  if (node.kind === "array") {
    return {
      ...node,
      items: node.items.map(
        (item) => applyJwtStrategyToAncestors(item, descendantId, strategy, secret)
      )
    };
  }
  if (node.kind === "wrapper") {
    const isAncestor = descendantId.startsWith(`${node.id}.`);
    let jwtMeta = node.jwtMeta;
    let jwtHeader = node.jwtHeader;
    if (node.codec === "jwt" && isAncestor && jwtMeta) {
      jwtMeta = {
        ...jwtMeta,
        signatureMode: strategy,
        secret: secret ?? jwtMeta.secret
      };
      if (strategy === "none" && jwtHeader) {
        jwtHeader = updateJwtHeaderAlg(jwtHeader, "none");
      } else if (strategy === "hs256" && jwtHeader) {
        jwtHeader = updateJwtHeaderAlg(jwtHeader, "HS256");
      }
    }
    return {
      ...node,
      jwtMeta,
      jwtHeader: jwtHeader ? applyJwtStrategyToAncestors(jwtHeader, descendantId, strategy, secret) : void 0,
      jwtPayload: node.jwtPayload ? applyJwtStrategyToAncestors(node.jwtPayload, descendantId, strategy, secret) : void 0,
      child: node.child ? applyJwtStrategyToAncestors(node.child, descendantId, strategy, secret) : void 0
    };
  }
  return node;
}
function updateJwtHeaderAlg(headerNode, newAlg) {
  let found = false;
  const entries = headerNode.entries.map((entry) => {
    if (entry.key === "alg" && entry.node.kind === "primitive") {
      found = true;
      return {
        key: "alg",
        node: { ...entry.node, value: newAlg, dirty: true }
      };
    }
    return entry;
  });
  if (!found) {
    entries.unshift({
      key: "alg",
      node: {
        kind: "primitive",
        id: `${headerNode.id}.alg`,
        path: `${headerNode.path}.alg`,
        depth: headerNode.depth,
        value: newAlg,
        dirty: true
      }
    });
  }
  return { ...headerNode, entries };
}

// src/core/samples.ts
function makeDemoJwt(header, payload, sig = "SflKxwRJSMeKKF2QT4fwpMeJf36POk6yJV_adQssw5c") {
  const h = encodeUtf8ToBase64(JSON.stringify(header), {
    isUrlSafe: true,
    hasPadding: false
  });
  const p = encodeUtf8ToBase64(JSON.stringify(payload), {
    isUrlSafe: true,
    hasPadding: false
  });
  return `${h}.${p}.${sig}`;
}
var innerJwt = makeDemoJwt(
  { alg: "HS256", typ: "JWT", kid: "gw-2026-01" },
  {
    sub: "usr_928174",
    role: "billing_operator",
    tenant: "acme-tw",
    scopes: ["invoices:read", "refunds:write"],
    exp: 1893456e3
  },
  "x9K2mPqR8vT4wN1bZ7cL5fH3jD6gS0aE9yU2iO4pW1Q"
);
var outerJwt = makeDemoJwt(
  { alg: "HS256", typ: "JWT" },
  {
    iss: "https://auth.rejson.example",
    sub: "svc_checkout_worker",
    aud: "api.gateway",
    iat: 17664e5,
    exp: 1893456e3
  },
  "dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk"
);
var sessionB64Url = encodeUtf8ToBase64(
  JSON.stringify({
    region: "ap-northeast-1",
    feature_flags: { dry_run: false, canary: true },
    access_token: innerJwt
  }),
  { isUrlSafe: true, hasPadding: false }
);
var auditNoteB64Padded = encodeUtf8ToBase64(
  "Verified webhook envelope? (\u7E41\u9AD4\u4E2D\u6587 / \u65E5\u672C\u8A9E / \uD55C\uAD6D\uC5B4 UTF-8 safe)!",
  { isUrlSafe: false, hasPadding: true }
);
var webhookEnvelopeEscaped = JSON.stringify({
  trace_id: "tr_01JQ9W7K2E",
  retry_count: 1,
  session_b64: sessionB64Url
});
var oidcStateB64 = encodeUtf8ToBase64(
  JSON.stringify({
    nonce: "nc_7a92f10e",
    redirect_context: JSON.stringify({
      return_to: "/settings/tokens",
      org: "rejson-demo"
    })
  }),
  { isUrlSafe: true, hasPadding: false }
);
var oidcIdToken = makeDemoJwt(
  { alg: "HS256", typ: "JWT", kid: "oidc-key-09" },
  {
    iss: "https://idp.rejson.example",
    sub: "dev_hanako",
    email: "hanako@rejson.example",
    locale: "ja-JP",
    groups: ["engineering", "release-managers"],
    exp: 1893459600
  }
);
var eventPayloadEscaped = JSON.stringify(
  {
    service: "edge-router",
    status: 200,
    metadata_b64: encodeUtf8ToBase64(
      JSON.stringify({
        client: "cli/1.0.0",
        locale: "zh-TW",
        note: "Lossless round-trip metadata"
      }),
      { isUrlSafe: false, hasPadding: true }
    )
  },
  null,
  2
);
var SAMPLE_PAYLOADS = [
  {
    id: "webhook",
    labelKey: "sampleWebhook",
    demoSecret: "rejson-demo-secret-key",
    raw: JSON.stringify(
      {
        event_id: "evt_2026_checkout_9281",
        source: "synthetic-sample",
        envelope: webhookEnvelopeEscaped,
        auth_token: outerJwt,
        audit_note_b64: auditNoteB64Padded,
        plain_label: "checkout"
      },
      null,
      2
    )
  },
  {
    id: "oidc",
    labelKey: "sampleOidc",
    demoSecret: "oidc-local-test-secret",
    raw: JSON.stringify(
      {
        grant_type: "authorization_code",
        state: oidcStateB64,
        id_token: oidcIdToken,
        token_type: "Bearer",
        expires_in: 3600
      },
      null,
      2
    )
  },
  {
    id: "event-log",
    labelKey: "sampleEventLog",
    raw: JSON.stringify(
      {
        timestamp: "2026-12-22T11:00:00Z",
        level: "INFO",
        payload_pretty_escaped: eventPayloadEscaped,
        short_id: "req-4092"
      },
      null,
      2
    )
  }
];
export {
  SAMPLE_PAYLOADS,
  detectJwt,
  encodeJwtAsync,
  flattenDecodedAst,
  listWrapperNodes,
  parseJsonToAst,
  patchJsonByPath
};

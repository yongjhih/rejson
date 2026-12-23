export type CodecType =
  | 'raw'
  | 'escaped-json'
  | 'base64'
  | 'base64url'
  | 'jwt'
  | 'url'
  | 'yaml'
  | 'toml'
  | 'csv'
  | 'tsv';

export type WrapperCodecType = Exclude<CodecType, 'raw'>;

export type RootFormat = 'json' | 'yaml' | 'toml' | 'csv' | 'tsv' | 'standalone';

export interface CsvMeta {
  delimiter: ',' | '\t';
  lineEnding: '\r\n' | '\n';
  headers: string[];
}

export type JwtSignStrategy = 'keep' | 'none' | 'hs256';

export interface UrlMeta {
  protocol: string;
  origin: string;
  hasQuery: boolean;
  hasHash: boolean;
  spaceAsPlus: boolean;
  wasPercentEncoded: boolean;
}

export interface EscapedJsonMeta {
  indent: string | number | null;
}

export interface Base64Meta {
  isUrlSafe: boolean;
  hasPadding: boolean;
  innerIsJson: boolean;
  innerJsonIndent: string | number | null;
}

export interface JwtMeta {
  originalSignature: string;
  signatureMode: JwtSignStrategy;
  secret: string;
  signedSignature: string;
  originalAlg: string;
  /** Exact encoded JWT string this metadata snapshot corresponds to */
  lastEncodedToken?: string;
}

export interface BaseAstNode {
  id: string;
  path: string;
  depth: number;
  dirty?: boolean;
}

export interface ObjectAstNode extends BaseAstNode {
  kind: 'object';
  entries: Array<{ key: string; node: AstNode }>;
}

export interface ArrayAstNode extends BaseAstNode {
  kind: 'array';
  items: AstNode[];
}

export interface PrimitiveAstNode extends BaseAstNode {
  kind: 'primitive';
  value: string | number | boolean | null;
  /** True when user manually locked a decodable string as plain raw text */
  lockedRaw?: boolean;
  /** Remembered auto-detected codec if user locked it to raw */
  detectedCodec?: WrapperCodecType;
}

export interface WrapperAstNode extends BaseAstNode {
  kind: 'wrapper';
  codec: WrapperCodecType;
  rawValue: string;
  escapedMeta?: EscapedJsonMeta;
  base64Meta?: Base64Meta;
  jwtMeta?: JwtMeta;
  urlMeta?: UrlMeta;
  csvMeta?: CsvMeta;
  child?: AstNode;
  jwtHeader?: ObjectAstNode;
  jwtPayload?: ObjectAstNode;
}

export type AstNode =
  | ObjectAstNode
  | ArrayAstNode
  | PrimitiveAstNode
  | WrapperAstNode;

export interface ParseOptions {
  minBase64Length: number;
  maxDepth: number;
  overrides: Record<string, CodecType>;
  jwtMetaCache?: Record<string, Partial<JwtMeta>>;
}

export interface DocumentStats {
  totalNodes: number;
  maxDepth: number;
  counts: Record<WrapperCodecType, number>;
}

export interface ParsedDocument {
  ast: AstNode;
  rootIndent: string | number | null;
  rootFormat: RootFormat;
  rootCsvMeta?: CsvMeta;
  stats: DocumentStats;
}

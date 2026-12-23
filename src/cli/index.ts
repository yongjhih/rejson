import fs from 'node:fs';
import {
  detectJwt,
  encodeJwtAsync,
  flattenDecodedAst,
  listWrapperNodes,
  parseJsonToAst,
  patchJsonByPath,
  SAMPLE_PAYLOADS,
} from '../core';
import type { CodecType, JwtSignStrategy } from '../core/types';

const VERSION = '1.0.0';

function printHelp(): void {
  process.stdout.write(`rejson v${VERSION} — Lossless recursive JSON / JWT / Base64 bidirectional CLI

Usage:
  rejson inspect [file|-] [--min-base64-len <n>] [--override <path=codec>]...
      Detect inline Escaped JSON, JWT, and Base64/Base64URL wrappers and output metadata JSON.

  rejson decode [file|-] [--min-base64-len <n>] [--override <path=codec>]...
      Recursively decode all detected layers into readable JSON.

  rejson patch [file|-] --path <path> --value <json-or-string> [--override <path=codec>]... [--jwt-strategy keep|none|hs256] [--jwt-secret <secret>]
      Modify a deep leaf node and losslessly reverse-encode back to the outer JSON string.

  rejson sign-jwt <token> (--secret <secret> | --none)
      Re-sign a JWT with Web Crypto HS256 or clear its signature with alg:none.

  rejson sample [webhook|oidc|oauth-url|yaml|toml|csv|tsv|bare-jwt]
      Print a built-in synthetic sample payload.

Options:
  -h, --help      Show this help message
  -v, --version   Show CLI version
`);
}

async function readInput(fileArg?: string): Promise<string> {
  if (fileArg && fileArg !== '-') {
    return fs.readFileSync(fileArg, 'utf8');
  }
  const chunks: Buffer[] = [];
  for await (const chunk of process.stdin) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }
  const text = Buffer.concat(chunks).toString('utf8').trim();
  if (!text) {
    throw new Error('No input JSON provided via file argument or stdin.');
  }
  return text;
}

function parseFlagValue(args: string[], flag: string): string | undefined {
  const idx = args.indexOf(flag);
  if (idx === -1 || idx + 1 >= args.length) return undefined;
  return args[idx + 1];
}

function getPositionalArgs(args: string[], valueFlags: Set<string>): string[] {
  const pos: string[] = [];
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (valueFlags.has(a)) {
      i++;
      continue;
    }
    if (a.startsWith('--')) continue;
    pos.push(a);
  }
  return pos;
}

function parseValueLiteral(raw: string): string | number | boolean | null {
  try {
    const parsed: unknown = JSON.parse(raw);
    if (
      parsed === null ||
      typeof parsed === 'string' ||
      typeof parsed === 'number' ||
      typeof parsed === 'boolean'
    ) {
      return parsed;
    }
  } catch {
    // Treat unquoted strings as plain string literals
  }
  return raw;
}

const VALID_CODECS = new Set<CodecType>([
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

function parseOverrides(args: string[]): Record<string, CodecType> {
  const overrides: Record<string, CodecType> = {};
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--override' && i + 1 < args.length) {
      const spec = args[i + 1];
      const eq = spec.lastIndexOf('=');
      if (eq <= 0) {
        throw new Error(`Invalid --override format "${spec}". Expected <path=codec>.`);
      }
      const p = spec.slice(0, eq);
      const codec = spec.slice(eq + 1) as CodecType;
      if (!VALID_CODECS.has(codec)) {
        throw new Error(`Unsupported codec "${codec}" in --override.`);
      }
      overrides[p] = codec;
      i++;
    }
  }
  return overrides;
}

async function main(): Promise<void> {
  const argv = process.argv.slice(2);
  if (argv.length === 0 || argv.includes('-h') || argv.includes('--help')) {
    printHelp();
    return;
  }
  if (argv.includes('-v') || argv.includes('--version')) {
    process.stdout.write(`${VERSION}\n`);
    return;
  }

  const [cmd, ...rest] = argv;
  const valueFlags = new Set([
    '--min-base64-len',
    '--override',
    '--path',
    '--value',
    '--jwt-strategy',
    '--jwt-secret',
    '--secret',
  ]);
  const positional = getPositionalArgs(rest, valueFlags);
  const minLenRaw = parseFlagValue(rest, '--min-base64-len');
  const minBase64Length = minLenRaw ? Number(minLenRaw) : 16;
  const overrides = parseOverrides(rest);

  if (cmd === 'sample') {
    const id = positional[0] ?? 'webhook';
    const found = SAMPLE_PAYLOADS.find((s) => s.id === id);
    if (!found) {
      throw new Error(
        `Unknown sample "${id}". Available: ${SAMPLE_PAYLOADS.map((s) => s.id).join(', ')}`
      );
    }
    process.stdout.write(`${found.raw}\n`);
    return;
  }

  if (cmd === 'inspect') {
    const input = await readInput(positional[0]);
    const doc = parseJsonToAst(input, { minBase64Length, overrides });
    const result = {
      stats: doc.stats,
      wrappers: listWrapperNodes(doc.ast),
    };
    process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
    return;
  }

  if (cmd === 'decode') {
    const input = await readInput(positional[0]);
    const doc = parseJsonToAst(input, { minBase64Length, overrides });
    process.stdout.write(`${JSON.stringify(flattenDecodedAst(doc.ast), null, 2)}\n`);
    return;
  }

  if (cmd === 'patch') {
    const targetPath = parseFlagValue(rest, '--path');
    const rawVal = parseFlagValue(rest, '--value');
    if (!targetPath || rawVal === undefined) {
      throw new Error('patch requires --path <path> and --value <value>');
    }
    const jwtStrategy = parseFlagValue(rest, '--jwt-strategy') as
      | JwtSignStrategy
      | undefined;
    const jwtSecret = parseFlagValue(rest, '--jwt-secret');
    const input = await readInput(positional[0]);
    const patched = await patchJsonByPath({
      rawJson: input,
      targetPath,
      newValue: parseValueLiteral(rawVal),
      parseOptions: { minBase64Length, overrides },
      jwtStrategy,
      jwtSecret,
    });
    process.stdout.write(`${patched.raw}\n`);
    return;
  }

  if (cmd === 'sign-jwt') {
    const token = positional[0] ?? (await readInput());
    const parsed = detectJwt(token);
    if (!parsed) {
      throw new Error('Input is not a valid JWT token.');
    }
    const useNone = rest.includes('--none');
    const secret = parseFlagValue(rest, '--secret');
    if (!useNone && secret === undefined) {
      throw new Error('sign-jwt requires either --secret <secret> or --none');
    }
    const out = await encodeJwtAsync({
      header: parsed.header,
      payload: parsed.payload,
      signatureMode: useNone ? 'none' : 'hs256',
      originalSignature: parsed.signature,
      secret: secret ?? '',
    });
    process.stdout.write(`${out.token}\n`);
    return;
  }

  throw new Error(`Unknown command "${cmd}". Run "rejson --help" for usage.`);
}

main().catch((err: unknown) => {
  const message = err instanceof Error ? err.message : String(err);
  process.stderr.write(`rejson error: ${message}\n`);
  process.exit(1);
});

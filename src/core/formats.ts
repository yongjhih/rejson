import { parse as parseYaml, stringify as stringifyYamlLib } from 'yaml';
import { parse as parseToml, stringify as stringifyTomlLib } from 'smol-toml';

const URL_LIKE_RE = /^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//;
const TOML_HINT_RE = /(?:^\s*\[[A-Za-z0-9_.-]+\]\s*$|^\s*[A-Za-z0-9_.-]+\s*=\s*.+$)/m;
const YAML_KEY_OR_ITEM_RE = /(?:^\s*[A-Za-z0-9_.-]+\s*:\s*(?:\S|$)|^\s*-\s+\S)/m;

function normalizeParsedValue(val: unknown): unknown {
  if (val instanceof Date) {
    return val.toISOString();
  }
  if (Array.isArray(val)) {
    return val.map((item) => normalizeParsedValue(item));
  }
  if (typeof val === 'object' && val !== null) {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(val as Record<string, unknown>)) {
      if (v !== undefined) {
        out[k] = normalizeParsedValue(v);
      }
    }
    return out;
  }
  return val;
}

export function tryParseToml(
  text: string,
  options: { multilineOnly?: boolean } = {}
): Record<string, unknown> | null {
  const trimmed = text.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
    // Allow TOML [section] headers, reject JSON arrays/objects
    if (trimmed.startsWith('{')) return null;
    if (trimmed.startsWith('[') && !trimmed.includes('\n')) return null;
  }
  if (URL_LIKE_RE.test(trimmed)) return null;
  if (options.multilineOnly && !trimmed.includes('\n')) return null;
  if (!TOML_HINT_RE.test(trimmed)) return null;

  try {
    const parsed = parseToml(trimmed);
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
      return null;
    }
    if (Object.keys(parsed).length === 0) return null;
    return normalizeParsedValue(parsed) as Record<string, unknown>;
  } catch {
    return null;
  }
}

export function stringifyToml(value: unknown): string {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return JSON.stringify(value, null, 2);
  }
  return stringifyTomlLib(value as Record<string, unknown>).trimEnd();
}

export function tryParseYaml(
  text: string,
  options: { multilineOnly?: boolean } = {}
): Record<string, unknown> | unknown[] | null {
  const trimmed = text.trim();
  if (!trimmed) return null;
  if (
    (trimmed.startsWith('{') && trimmed.endsWith('}')) ||
    (trimmed.startsWith('[') && trimmed.endsWith(']'))
  ) {
    return null;
  }
  if (URL_LIKE_RE.test(trimmed)) return null;
  if (options.multilineOnly && !trimmed.includes('\n')) return null;
  if (!YAML_KEY_OR_ITEM_RE.test(trimmed)) return null;

  try {
    const parsed: unknown = parseYaml(trimmed);
    if (typeof parsed !== 'object' || parsed === null) return null;
    if (Array.isArray(parsed)) {
      if (parsed.length === 0) return null;
      return normalizeParsedValue(parsed) as unknown[];
    }
    if (Object.keys(parsed as Record<string, unknown>).length === 0) return null;
    return normalizeParsedValue(parsed) as Record<string, unknown>;
  } catch {
    return null;
  }
}

export function stringifyYaml(value: unknown, indent = 2): string {
  return stringifyYamlLib(value, { indent }).trimEnd();
}

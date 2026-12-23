---
name: rejson
description: Recursively detect, decode, inspect, and losslessly reverse-encode inline Escaped JSON, JWT, and Base64/Base64URL fields inside JSON documents via the rejson CLI, docker-wrapper, or MCP Pages.
---

# rejson Skill (`skills/rejson`)

Use this skill when debugging, decoding, or editing JSON payloads that contain nested inline Escaped JSON strings, JWTs, or Base64/Base64URL envelopes—and you need edits to propagate losslessly back up to the outer raw JSON string.

## 1. CLI Commands

Run locally via `./bin/rejson` (or `npx rejson`), or container-isolated via `./docker-wrapper`:

```bash
# Inspect all detected inline wrappers (with optional --override path=codec / raw-lock)
./bin/rejson inspect payload.json
cat payload.json | ./bin/rejson inspect - --override '$.auth_token=raw'

# Recursively decode every detected layer into readable JSON
./bin/rejson decode payload.json

# Modify a deep leaf node and losslessly reverse-encode all outer layers
./bin/rejson patch payload.json \
  --path '$.envelope.session_b64.access_token.$payload.role' \
  --value 'super_admin' \
  --jwt-strategy hs256 \
  --jwt-secret 'my-dev-secret'

# Clear a JWT signature (alg:none) during deep patching
./bin/rejson patch payload.json \
  --path '$.auth_token.$payload.sub' \
  --value 'svc_test' \
  --jwt-strategy none

# Re-sign a standalone JWT with Web Crypto HS256 or clear to alg:none
./bin/rejson sign-jwt "$TOKEN" --secret 'my-dev-secret'
./bin/rejson sign-jwt "$TOKEN" --none

# Print built-in synthetic sample payloads (webhook | oidc | oauth-url | yaml | toml | csv | tsv | bare-jwt)
./bin/rejson sample webhook
./bin/rejson sample oauth-url | ./bin/rejson decode -
./bin/rejson sample yaml | ./bin/rejson inspect -
./bin/rejson sample csv | ./bin/rejson inspect -
```

## 2. Docker Wrapper Usage

When Node.js is not installed on the host, run the exact same commands through `./docker-wrapper` (supports Docker and Podman):

```bash
./docker-wrapper sample webhook | ./docker-wrapper inspect -
./docker-wrapper --rebuild decode payload.json
```

## 3. MCP Pages Tools

The static GitHub Pages site exposes client-side WebMCP tools at `mcp.html` (connectable via `ai-proxy`):

- `inspect_json` (read-only): Detect inline Escaped JSON, JWT, and Base64/Base64URL wrappers (supports `minBase64Length` and `overrides`).
- `decode_json` (read-only): Recursively decode all detected layers (supports `minBase64Length` and `overrides`).
- `patch_json` (read-only transform): Mutate a decoded path (including plain-text Base64 leaves) and return the losslessly re-encoded outer JSON.
- `sign_jwt` (read-only transform): Re-sign a JWT using browser Web Crypto HS256 or set `alg:none`.
- `get_sample_payload` (read-only): Return one of the built-in synthetic sample payloads (`webhook`, `oidc`, `oauth-url`, `yaml`, `toml`, `csv`, `tsv`, `bare-jwt`).

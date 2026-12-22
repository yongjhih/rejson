import { encodeUtf8ToBase64 } from './base64';

export interface SamplePayload {
  id: string;
  labelKey: 'sampleWebhook' | 'sampleOidc' | 'sampleEventLog';
  raw: string;
  demoSecret?: string;
}

function makeDemoJwt(
  header: Record<string, unknown>,
  payload: Record<string, unknown>,
  sig = 'SflKxwRJSMeKKF2QT4fwpMeJf36POk6yJV_adQssw5c'
): string {
  const h = encodeUtf8ToBase64(JSON.stringify(header), {
    isUrlSafe: true,
    hasPadding: false,
  });
  const p = encodeUtf8ToBase64(JSON.stringify(payload), {
    isUrlSafe: true,
    hasPadding: false,
  });
  return `${h}.${p}.${sig}`;
}

const innerJwt = makeDemoJwt(
  { alg: 'HS256', typ: 'JWT', kid: 'gw-2026-01' },
  {
    sub: 'usr_928174',
    role: 'billing_operator',
    tenant: 'acme-tw',
    scopes: ['invoices:read', 'refunds:write'],
    exp: 1893456000,
  },
  'x9K2mPqR8vT4wN1bZ7cL5fH3jD6gS0aE9yU2iO4pW1Q'
);

const outerJwt = makeDemoJwt(
  { alg: 'HS256', typ: 'JWT' },
  {
    iss: 'https://auth.rejson.example',
    sub: 'svc_checkout_worker',
    aud: 'api.gateway',
    iat: 1766400000,
    exp: 1893456000,
  },
  'dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk'
);

const sessionB64Url = encodeUtf8ToBase64(
  JSON.stringify({
    region: 'ap-northeast-1',
    feature_flags: { dry_run: false, canary: true },
    access_token: innerJwt,
  }),
  { isUrlSafe: true, hasPadding: false }
);

const auditNoteB64Padded = encodeUtf8ToBase64(
  'Verified webhook envelope? (繁體中文 / 日本語 / 한국어 UTF-8 safe)!',
  { isUrlSafe: false, hasPadding: true }
);

const webhookEnvelopeEscaped = JSON.stringify({
  trace_id: 'tr_01JQ9W7K2E',
  retry_count: 1,
  session_b64: sessionB64Url,
});

const oidcStateB64 = encodeUtf8ToBase64(
  JSON.stringify({
    nonce: 'nc_7a92f10e',
    redirect_context: JSON.stringify({
      return_to: '/settings/tokens',
      org: 'rejson-demo',
    }),
  }),
  { isUrlSafe: true, hasPadding: false }
);

const oidcIdToken = makeDemoJwt(
  { alg: 'HS256', typ: 'JWT', kid: 'oidc-key-09' },
  {
    iss: 'https://idp.rejson.example',
    sub: 'dev_hanako',
    email: 'hanako@rejson.example',
    locale: 'ja-JP',
    groups: ['engineering', 'release-managers'],
    exp: 1893459600,
  }
);

const eventPayloadEscaped = JSON.stringify(
  {
    service: 'edge-router',
    status: 200,
    metadata_b64: encodeUtf8ToBase64(
      JSON.stringify({
        client: 'cli/1.0.0',
        locale: 'zh-TW',
        note: 'Lossless round-trip metadata',
      }),
      { isUrlSafe: false, hasPadding: true }
    ),
  },
  null,
  2
);

export const SAMPLE_PAYLOADS: SamplePayload[] = [
  {
    id: 'webhook',
    labelKey: 'sampleWebhook',
    demoSecret: 'rejson-demo-secret-key',
    raw: JSON.stringify(
      {
        event_id: 'evt_2026_checkout_9281',
        source: 'synthetic-sample',
        envelope: webhookEnvelopeEscaped,
        auth_token: outerJwt,
        audit_note_b64: auditNoteB64Padded,
        plain_label: 'checkout',
      },
      null,
      2
    ),
  },
  {
    id: 'oidc',
    labelKey: 'sampleOidc',
    demoSecret: 'oidc-local-test-secret',
    raw: JSON.stringify(
      {
        grant_type: 'authorization_code',
        state: oidcStateB64,
        id_token: oidcIdToken,
        token_type: 'Bearer',
        expires_in: 3600,
      },
      null,
      2
    ),
  },
  {
    id: 'event-log',
    labelKey: 'sampleEventLog',
    raw: JSON.stringify(
      {
        timestamp: '2026-12-22T11:00:00Z',
        level: 'INFO',
        payload_pretty_escaped: eventPayloadEscaped,
        short_id: 'req-4092',
      },
      null,
      2
    ),
  },
];

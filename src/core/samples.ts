import { encodeUtf8ToBase64 } from './base64';

export interface SamplePayload {
  id: string;
  labelKey:
    | 'sampleWebhook'
    | 'sampleOidc'
    | 'sampleOAuthUrl'
    | 'sampleYaml'
    | 'sampleToml'
    | 'sampleCsv'
    | 'sampleTsv'
    | 'sampleBareJwt';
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

const oauthCallbackUrl = `https://app.rejson.example/oauth/callback?state=${encodeURIComponent(
  oidcStateB64
)}&id_token=${encodeURIComponent(oidcIdToken)}&scope=openid+profile#session`;

const yamlSample = `service: edge-gateway
environment: staging
auth_token: ${outerJwt}
callback_url: ${oauthCallbackUrl}
metadata_b64: ${auditNoteB64Padded}
`;

const tomlSample = `service = "billing-worker"
retries = 3
auth_token = "${outerJwt}"

[webhook]
envelope = ${JSON.stringify(webhookEnvelopeEscaped)}
`;

const csvSample = [
  'event_id,service,auth_token,note_b64',
  `evt_101,"checkout, ap-east",${outerJwt},${auditNoteB64Padded}`,
  `evt_102,identity,${oidcIdToken},${oidcStateB64}`,
].join('\n');

const tsvSample = [
  'trace_id\tservice\tcallback_url\tenvelope',
  `tr_01\tgateway\t${oauthCallbackUrl}\t${webhookEnvelopeEscaped}`,
  `tr_02\toidc\thttps://idp.rejson.example/cb?state=${encodeURIComponent(oidcStateB64)}\t${JSON.stringify({ ok: true, retries: 0 })}`,
].join('\n');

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
        callback_url: oauthCallbackUrl,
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
    id: 'oauth-url',
    labelKey: 'sampleOAuthUrl',
    demoSecret: 'oidc-local-test-secret',
    raw: oauthCallbackUrl,
  },
  {
    id: 'yaml',
    labelKey: 'sampleYaml',
    demoSecret: 'rejson-demo-secret-key',
    raw: yamlSample,
  },
  {
    id: 'toml',
    labelKey: 'sampleToml',
    demoSecret: 'rejson-demo-secret-key',
    raw: tomlSample,
  },
  {
    id: 'csv',
    labelKey: 'sampleCsv',
    demoSecret: 'rejson-demo-secret-key',
    raw: csvSample,
  },
  {
    id: 'tsv',
    labelKey: 'sampleTsv',
    demoSecret: 'rejson-demo-secret-key',
    raw: tsvSample,
  },
  {
    id: 'bare-jwt',
    labelKey: 'sampleBareJwt',
    demoSecret: 'rejson-demo-secret-key',
    raw: outerJwt,
  },
];

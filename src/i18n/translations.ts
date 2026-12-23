export type Locale = 'zh-TW' | 'en' | 'ja' | 'ko';

export const LOCALES: Array<{ code: Locale; label: string; nativeName: string }> = [
  { code: 'zh-TW', label: '繁中', nativeName: '繁體中文' },
  { code: 'en', label: 'EN', nativeName: 'English' },
  { code: 'ja', label: '日本語', nativeName: '日本語' },
  { code: 'ko', label: '한국어', nativeName: '한국어' },
];

export interface TranslationStrings {
  appTagline: string;
  localOnlyBadge: string;
  sampleLabel: string;
  sampleWebhook: string;
  sampleOidc: string;
  sampleOAuthUrl: string;
  sampleYaml: string;
  sampleToml: string;
  sampleCsv: string;
  sampleTsv: string;
  sampleBareJwt: string;
  formatJson: string;
  minifyJson: string;
  copyRaw: string;
  copiedRaw: string;
  copyDecoded: string;
  copiedDecoded: string;
  vimHint: string;
  themeLight: string;
  themeDark: string;
  rawPaneTitle: string;
  decodedEditorTitle: string;
  treePaneTitle: string;
  viewEditor: string;
  viewTree: string;
  decodedInvalidBanner: string;
  jumpToWrapper: string;
  clickToSwitchRaw: string;
  clickToSwitchDecoded: string;
  emptyRawHint: string;
  emptyDecodedHint: string;
  clearRaw: string;
  invalidJson: string;
  depthLabel: string;
  wrappersLabel: string;
  minBase64Label: string;
  searchPlaceholder: string;
  expandAll: string;
  collapseAll: string;
  filterAll: string;
  codecEscapedJson: string;
  codecBase64: string;
  codecBase64Url: string;
  codecJwt: string;
  codecUrl: string;
  codecYaml: string;
  codecToml: string;
  codecCsv: string;
  codecTsv: string;
  codecRaw: string;
  metaMinified: string;
  metaPretty: string;
  metaPadded: string;
  metaNoPadding: string;
  metaUrlSafe: string;
  metaStdCharset: string;
  metaUtf8Text: string;
  metaInnerJson: string;
  jwtHeader: string;
  jwtPayload: string;
  jwtSignatureStrategy: string;
  jwtKeepSig: string;
  jwtClearNone: string;
  jwtResignHs256: string;
  jwtSecretPlaceholder: string;
  jwtSignedBadge: string;
  jwtUnsignedBadge: string;
  jwtKeptBadge: string;
  lockAsRaw: string;
  unlockAuto: string;
  overrideCodec: string;
  modifiedBadge: string;
  emptyTreeTitle: string;
  emptyTreeDescription: string;
  invalidJsonBanner: string;
  syncStatus: string;
  mcpPagesLink: string;
  covpagesLink: string;
  privacyNote: string;
  copyNodeValue: string;
  copiedNode: string;
  languageLabel: string;
  resetOverrides: string;
  vimHelpTitle: string;
  vimHelpRaw: string;
  vimHelpTree: string;
  copyFailed: string;
  workbenchActions: string;
  resizePanes: string;
  expandNode: string;
  collapseNode: string;
  showSecret: string;
  hideSecret: string;
  jwtPendingSecret: string;
  booleanValue: string;
  fieldValue: string;
  invalidNumber: string;
}

export const TRANSLATIONS: Record<Locale, TranslationStrings> = {
  'zh-TW': {
    appTagline: '遞迴解碼與雙向反向編碼 JSON 工作台',
    localOnlyBadge: '純本機執行 · 零外傳',
    sampleLabel: '範例載入',
    sampleWebhook: 'JSON Webhook',
    sampleOidc: 'OIDC JSON',
    sampleOAuthUrl: 'OAuth URL',
    sampleYaml: 'YAML 設定',
    sampleToml: 'TOML 設定',
    sampleCsv: 'CSV 表格',
    sampleTsv: 'TSV 表格',
    sampleBareJwt: '純 JWT',
    formatJson: '格式化',
    minifyJson: '壓縮',
    copyRaw: '複製',
    copiedRaw: '已複製',
    copyDecoded: '複製',
    copiedDecoded: '已複製',
    vimHint: 'j/k 移動 · h/l 收合展開 · e 編輯 · y 複製 · / 搜尋',
    themeLight: '淺色主題',
    themeDark: '深色主題',
    rawPaneTitle: '原始來源',
    decodedEditorTitle: '遞迴解碼編輯器',
    treePaneTitle: '遞迴樹狀檢視',
    viewEditor: '編輯器',
    viewTree: '樹狀',
    decodedInvalidBanner: '右側解碼 JSON 語法尚未完整，請修正後將自動無損反向編碼回左側。',
    jumpToWrapper: '跳至編碼區段',
    clickToSwitchRaw: '點擊切換為 Raw 原始字串',
    clickToSwitchDecoded: '點擊切換回 Decoded 解碼展開',
    emptyRawHint: '貼上 JSON / YAML / TOML / CSV / TSV / JWT / Base64 / URL，或載入範例：',
    emptyDecodedHint: '在左側貼上內容後，這裡會即時顯示遞迴解碼結果。',
    clearRaw: '清空',
    invalidJson: '語法錯誤',
    depthLabel: '深度',
    wrappersLabel: '編碼節點',
    minBase64Label: 'Base64 最小長度',
    searchPlaceholder: '搜尋鍵名、路徑或值…（快捷鍵 /）',
    expandAll: '全部展開',
    collapseAll: '全部收合',
    filterAll: '全部',
    codecEscapedJson: 'json',
    codecBase64: 'base64',
    codecBase64Url: 'base64url',
    codecJwt: 'jwt',
    codecUrl: 'url',
    codecYaml: 'yaml',
    codecToml: 'toml',
    codecCsv: 'csv',
    codecTsv: 'tsv',
    codecRaw: 'raw',
    metaMinified: '壓縮格式',
    metaPretty: '縮排格式',
    metaPadded: '含 = 補齊',
    metaNoPadding: '無補齊',
    metaUrlSafe: 'URL-Safe (-_)',
    metaStdCharset: '標準 (+/)',
    metaUtf8Text: 'UTF-8 文字',
    metaInnerJson: '內含 JSON',
    jwtHeader: 'Header',
    jwtPayload: 'Payload',
    jwtSignatureStrategy: 'JWT 簽章策略',
    jwtKeepSig: '保留原簽章',
    jwtClearNone: '清空 / alg:none',
    jwtResignHs256: 'HS256 即時重簽',
    jwtSecretPlaceholder: '輸入 HS256 Secret（僅留存於本機記憶體）',
    jwtSignedBadge: 'HS256 已重簽',
    jwtUnsignedBadge: '未簽章 (none)',
    jwtKeptBadge: '保留原簽章',
    lockAsRaw: '鎖定為純文字',
    unlockAuto: '恢復自動偵測',
    overrideCodec: '切換編碼型別',
    modifiedBadge: '已修改',
    emptyTreeTitle: '找不到符合條件的節點',
    emptyTreeDescription: '請清除搜尋關鍵字或調整編碼篩選條件。',
    invalidJsonBanner: '左側輸入格式尚未完整（支援 JSON / YAML / TOML / CSV / TSV / JWT / Base64 / URL），修正後將自動解析。',
    syncStatus: '無損 AST 雙向同步',
    mcpPagesLink: 'MCP Pages',
    covpagesLink: '測試覆蓋率',
    privacyNote: 'Web Crypto HS256 本機計算 · 資料永不上傳',
    copyNodeValue: '複製此節點值',
    copiedNode: '已複製節點值',
    languageLabel: '介面語言',
    resetOverrides: '重設手動鎖定',
    vimHelpTitle: 'Vim 快捷鍵',
    vimHelpRaw: '左側編輯器：標準 Vim（h/j/k/l, i, v, dd, yy, :w 格式化）',
    vimHelpTree: '右側樹狀：j/k 上下 · h/l 收合展開 · gg/G 首尾 · e/Enter 編輯 · y 複製 · / 搜尋',
    copyFailed: '複製失敗',
    workbenchActions: 'rejson 工作台操作',
    resizePanes: '調整左右面板寬度',
    expandNode: '展開節點',
    collapseNode: '收合節點',
    showSecret: '顯示密鑰',
    hideSecret: '隱藏密鑰',
    jwtPendingSecret: '待輸入密鑰',
    booleanValue: '布林值',
    fieldValue: '欄位值',
    invalidNumber: '請輸入有效數值',
  },
  en: {
    appTagline: 'Recursive JSON / JWT / Base64 Bidirectional Editor',
    localOnlyBadge: '100% Local · Zero Network',
    sampleLabel: 'Samples',
    sampleWebhook: 'JSON Webhook',
    sampleOidc: 'OIDC JSON',
    sampleOAuthUrl: 'OAuth URL',
    sampleYaml: 'YAML Config',
    sampleToml: 'TOML Config',
    sampleCsv: 'CSV Table',
    sampleTsv: 'TSV Table',
    sampleBareJwt: 'Bare JWT',
    formatJson: 'Format',
    minifyJson: 'Minify',
    copyRaw: 'Copy',
    copiedRaw: 'Copied',
    copyDecoded: 'Copy',
    copiedDecoded: 'Copied',
    vimHint: 'j/k move · h/l fold · e edit · y yank · / filter',
    themeLight: 'Light theme',
    themeDark: 'Dark theme',
    rawPaneTitle: 'Original',
    decodedEditorTitle: 'Decoded Editor',
    treePaneTitle: 'Recursive Tree',
    viewEditor: 'Editor',
    viewTree: 'Tree',
    decodedInvalidBanner: 'Decoded JSON has a syntax error. Fix it to resume lossless reverse-encoding.',
    jumpToWrapper: 'Jump to wrapper',
    clickToSwitchRaw: 'Click to switch to Raw string',
    clickToSwitchDecoded: 'Click to switch back to Decoded view',
    emptyRawHint: 'Paste JSON, YAML, TOML, CSV, TSV, JWT, Base64, or URL — or load a sample:',
    emptyDecodedHint: 'Paste content on the left to see the recursively decoded result here.',
    clearRaw: 'Clear',
    invalidJson: 'Invalid',
    depthLabel: 'Depth',
    wrappersLabel: 'Wrappers',
    minBase64Label: 'Min Base64 Len',
    searchPlaceholder: 'Filter keys, paths, or values… (press /)',
    expandAll: 'Expand all',
    collapseAll: 'Collapse all',
    filterAll: 'All',
    codecEscapedJson: 'json',
    codecBase64: 'base64',
    codecBase64Url: 'base64url',
    codecJwt: 'jwt',
    codecUrl: 'url',
    codecYaml: 'yaml',
    codecToml: 'toml',
    codecCsv: 'csv',
    codecTsv: 'tsv',
    codecRaw: 'raw',
    metaMinified: 'minified',
    metaPretty: 'indented',
    metaPadded: 'padded (=)',
    metaNoPadding: 'no-pad',
    metaUrlSafe: 'url-safe (-_)',
    metaStdCharset: 'std (+/)',
    metaUtf8Text: 'UTF-8 text',
    metaInnerJson: 'inner JSON',
    jwtHeader: 'Header',
    jwtPayload: 'Payload',
    jwtSignatureStrategy: 'JWT Signature Strategy',
    jwtKeepSig: 'Keep Original',
    jwtClearNone: 'Clear / alg:none',
    jwtResignHs256: 'HS256 Re-sign',
    jwtSecretPlaceholder: 'Enter HS256 secret (in-memory only)',
    jwtSignedBadge: 'HS256 Signed',
    jwtUnsignedBadge: 'Unsigned (none)',
    jwtKeptBadge: 'Original Sig',
    lockAsRaw: 'Lock as raw text',
    unlockAuto: 'Restore auto-detect',
    overrideCodec: 'Override codec',
    modifiedBadge: 'edited',
    emptyTreeTitle: 'No matching nodes',
    emptyTreeDescription: 'Clear your search query or switch codec filter to view nodes.',
    invalidJsonBanner: 'Input format is incomplete (supports JSON, YAML, TOML, CSV, TSV, JWT, Base64, URL). Fix it to resume live sync.',
    syncStatus: 'Lossless AST Sync',
    mcpPagesLink: 'MCP Pages',
    covpagesLink: 'Coverage',
    privacyNote: 'Web Crypto HS256 local · Payloads never leave your browser',
    copyNodeValue: 'Copy node value',
    copiedNode: 'Node copied',
    languageLabel: 'Language',
    resetOverrides: 'Reset overrides',
    vimHelpTitle: 'Vim Keybindings',
    vimHelpRaw: 'Raw pane: full Vim (h/j/k/l, i, v, dd, yy, :w format)',
    vimHelpTree: 'Tree pane: j/k move · h/l fold · gg/G top/bottom · e/Enter edit · y yank · / filter',
    copyFailed: 'Copy failed',
    workbenchActions: 'rejson workbench actions',
    resizePanes: 'Resize editor panes',
    expandNode: 'Expand node',
    collapseNode: 'Collapse node',
    showSecret: 'Show secret',
    hideSecret: 'Hide secret',
    jwtPendingSecret: 'secret required',
    booleanValue: 'boolean value',
    fieldValue: 'value',
    invalidNumber: 'Enter a valid number',
  },
  ja: {
    appTagline: '再帰的 JSON / JWT / Base64 双方向エンコードエディタ',
    localOnlyBadge: '完全ローカル · 外部送信なし',
    sampleLabel: 'サンプル',
    sampleWebhook: 'JSON Webhook',
    sampleOidc: 'OIDC JSON',
    sampleOAuthUrl: 'OAuth URL',
    sampleYaml: 'YAML 設定',
    sampleToml: 'TOML 設定',
    sampleCsv: 'CSV テーブル',
    sampleTsv: 'TSV テーブル',
    sampleBareJwt: '単体 JWT',
    formatJson: '整形',
    minifyJson: '圧縮',
    copyRaw: 'コピー',
    copiedRaw: 'コピー済',
    copyDecoded: 'コピー',
    copiedDecoded: 'コピー済',
    vimHint: 'j/k 移動 · h/l 折りたたみ · e 編集 · y コピー · / 検索',
    themeLight: 'ライトテーマ',
    themeDark: 'ダークテーマ',
    rawPaneTitle: '元の入力',
    decodedEditorTitle: '再帰デコード・エディタ',
    treePaneTitle: '再帰ツリー',
    viewEditor: 'エディタ',
    viewTree: 'ツリー',
    decodedInvalidBanner: 'デコード側 JSON に構文エラーがあります。修正すると左側へ自動再エンコードされます。',
    jumpToWrapper: 'ラッパーへ移動',
    clickToSwitchRaw: 'クリックで Raw 文字列に切替',
    clickToSwitchDecoded: 'クリックで Decoded 展開に戻す',
    emptyRawHint: 'JSON / YAML / TOML / CSV / TSV / JWT / Base64 / URL を貼り付け、またはサンプルを選択：',
    emptyDecodedHint: '左側に貼り付けると、ここに再帰デコード結果が表示されます。',
    clearRaw: 'クリア',
    invalidJson: '構文エラー',
    depthLabel: '深度',
    wrappersLabel: 'エンコード層',
    minBase64Label: 'Base64 最小長',
    searchPlaceholder: 'キー・パス・値を検索…（/ キー）',
    expandAll: 'すべて展開',
    collapseAll: 'すべて折りたたむ',
    filterAll: 'すべて',
    codecEscapedJson: 'json',
    codecBase64: 'base64',
    codecBase64Url: 'base64url',
    codecJwt: 'jwt',
    codecUrl: 'url',
    codecYaml: 'yaml',
    codecToml: 'toml',
    codecCsv: 'csv',
    codecTsv: 'tsv',
    codecRaw: 'raw',
    metaMinified: '圧縮',
    metaPretty: 'インデント',
    metaPadded: '= パディング有',
    metaNoPadding: 'パディング無',
    metaUrlSafe: 'URLセーフ (-_)',
    metaStdCharset: '標準 (+/)',
    metaUtf8Text: 'UTF-8 文字列',
    metaInnerJson: 'ネスト JSON',
    jwtHeader: 'Header',
    jwtPayload: 'Payload',
    jwtSignatureStrategy: 'JWT 署名ポリシー',
    jwtKeepSig: '元の署名を保持',
    jwtClearNone: 'クリア / alg:none',
    jwtResignHs256: 'HS256 再署名',
    jwtSecretPlaceholder: 'HS256 シークレットを入力（メモリ内のみ保持）',
    jwtSignedBadge: 'HS256 署名済',
    jwtUnsignedBadge: '未署名 (none)',
    jwtKeptBadge: '元署名保持',
    lockAsRaw: 'プレーンテキストに固定',
    unlockAuto: '自動検出に戻す',
    overrideCodec: 'コーデック変更',
    modifiedBadge: '編集済',
    emptyTreeTitle: '一致するノードがありません',
    emptyTreeDescription: '検索キーワードやコーデックフィルタを変更してください。',
    invalidJsonBanner: '入力構文が未完成です（JSON / YAML / TOML / CSV / TSV / JWT / Base64 / URL 対応）。修正すると自動解析されます。',
    syncStatus: 'ロスレス AST 双方向同期',
    mcpPagesLink: 'MCP Pages',
    covpagesLink: 'カバレッジ',
    privacyNote: 'Web Crypto HS256 ローカル実行 · データはブラウザ外に送信されません',
    copyNodeValue: 'ノード値をコピー',
    copiedNode: 'コピーしました',
    languageLabel: '言語',
    resetOverrides: '手動固定をリセット',
    vimHelpTitle: 'Vim キーバインド',
    vimHelpRaw: '左側エディタ: 標準 Vim（h/j/k/l, i, v, dd, yy, :w で整形）',
    vimHelpTree: '右側ツリー: j/k 移動 · h/l 展開切替 · gg/G 先頭末尾 · e/Enter 編集 · y コピー · / 検索',
    copyFailed: 'コピーに失敗しました',
    workbenchActions: 'rejson ワークベンチ操作',
    resizePanes: '左右ペインの幅を調整',
    expandNode: 'ノードを展開',
    collapseNode: 'ノードを折りたたむ',
    showSecret: 'シークレットを表示',
    hideSecret: 'シークレットを非表示',
    jwtPendingSecret: 'シークレット未入力',
    booleanValue: '真偽値',
    fieldValue: '値',
    invalidNumber: '有効な数値を入力してください',
  },
  ko: {
    appTagline: '재귀 JSON / JWT / Base64 양방향 역인코딩 편집기',
    localOnlyBadge: '100% 로컬 · 외부 전송 없음',
    sampleLabel: '샘플 불러오기',
    sampleWebhook: 'JSON Webhook',
    sampleOidc: 'OIDC JSON',
    sampleOAuthUrl: 'OAuth URL',
    sampleYaml: 'YAML 설정',
    sampleToml: 'TOML 설정',
    sampleCsv: 'CSV 표',
    sampleTsv: 'TSV 표',
    sampleBareJwt: '단독 JWT',
    formatJson: '정렬',
    minifyJson: '압축',
    copyRaw: '복사',
    copiedRaw: '복사됨',
    copyDecoded: '복사',
    copiedDecoded: '복사됨',
    vimHint: 'j/k 이동 · h/l 접기/펼치기 · e 편집 · y 복사 · / 검색',
    themeLight: '라이트 테마',
    themeDark: '다크 테마',
    rawPaneTitle: '원본 입력',
    decodedEditorTitle: '재귀 디코드 편집기',
    treePaneTitle: '재귀 트리',
    viewEditor: '편집기',
    viewTree: '트리',
    decodedInvalidBanner: '디코드 JSON에 문법 오류가 있습니다. 수정하면 왼쪽으로 무손실 역인코딩이 재개됩니다.',
    jumpToWrapper: '래퍼로 이동',
    clickToSwitchRaw: '클릭하여 Raw 원본 문자열로 전환',
    clickToSwitchDecoded: '클릭하여 Decoded 디코드 보기로 전환',
    emptyRawHint: 'JSON / YAML / TOML / CSV / TSV / JWT / Base64 / URL을 붙여넣거나 샘플을 선택하세요:',
    emptyDecodedHint: '왼쪽에 내용을 붙여넣으면 여기에 재귀 디코드 결과가 표시됩니다.',
    clearRaw: '지우기',
    invalidJson: '문법 오류',
    depthLabel: '깊이',
    wrappersLabel: '인코딩 노드',
    minBase64Label: 'Base64 최소 길이',
    searchPlaceholder: '키, 경로 또는 값 검색… (/ 단축키)',
    expandAll: '모두 펼치기',
    collapseAll: '모두 접기',
    filterAll: '전체',
    codecEscapedJson: 'json',
    codecBase64: 'base64',
    codecBase64Url: 'base64url',
    codecJwt: 'jwt',
    codecUrl: 'url',
    codecYaml: 'yaml',
    codecToml: 'toml',
    codecCsv: 'csv',
    codecTsv: 'tsv',
    codecRaw: 'raw',
    metaMinified: '압축됨',
    metaPretty: '들여쓰기',
    metaPadded: '= 패딩 포함',
    metaNoPadding: '패딩 없음',
    metaUrlSafe: 'URL-Safe (-_)',
    metaStdCharset: '표준 (+/)',
    metaUtf8Text: 'UTF-8 텍스트',
    metaInnerJson: '내부 JSON',
    jwtHeader: 'Header',
    jwtPayload: 'Payload',
    jwtSignatureStrategy: 'JWT 서명 전략',
    jwtKeepSig: '기존 서명 유지',
    jwtClearNone: '제거 / alg:none',
    jwtResignHs256: 'HS256 재서명',
    jwtSecretPlaceholder: 'HS256 시크릿 입력 (메모리에만 유지)',
    jwtSignedBadge: 'HS256 서명됨',
    jwtUnsignedBadge: '서명 없음 (none)',
    jwtKeptBadge: '기존 서명',
    lockAsRaw: '일반 텍스트로 고정',
    unlockAuto: '자동 감지 복원',
    overrideCodec: '코덱 수동 전환',
    modifiedBadge: '수정됨',
    emptyTreeTitle: '일치하는 노드가 없습니다',
    emptyTreeDescription: '검색어를 지우거나 코덱 필터를 변경해 주세요.',
    invalidJsonBanner: '입력 문법이 완전하지 않습니다 (JSON / YAML / TOML / CSV / TSV / JWT / Base64 / URL 지원). 수정하면 실시간 동기화가 재개됩니다.',
    syncStatus: '무손실 AST 양방향 동기화',
    mcpPagesLink: 'MCP Pages',
    covpagesLink: '커버리지',
    privacyNote: 'Web Crypto HS256 로컬 연산 · 데이터는 브라우저를 떠나지 않습니다',
    copyNodeValue: '노드 값 복사',
    copiedNode: '복사됨',
    languageLabel: '언어',
    resetOverrides: '수동 고정 초기화',
    vimHelpTitle: 'Vim 단축키',
    vimHelpRaw: '왼쪽 편집기: 표준 Vim (h/j/k/l, i, v, dd, yy, :w 정렬)',
    vimHelpTree: '오른쪽 트리: j/k 이동 · h/l 접기/펼치기 · gg/G 처음/끝 · e/Enter 편집 · y 복사 · / 검색',
    copyFailed: '복사 실패',
    workbenchActions: 'rejson 워크벤치 작업',
    resizePanes: '편집기 패널 크기 조절',
    expandNode: '노드 펼치기',
    collapseNode: '노드 접기',
    showSecret: '시크릿 표시',
    hideSecret: '시크릿 숨기기',
    jwtPendingSecret: '시크릿 필요',
    booleanValue: '불리언 값',
    fieldValue: '값',
    invalidNumber: '유효한 숫자를 입력하세요',
  },
};

export function detectBrowserLocale(lang?: string): Locale {
  const raw = (lang ?? (typeof navigator !== 'undefined' ? navigator.language : 'en')).toLowerCase();
  if (raw.startsWith('zh')) return 'zh-TW';
  if (raw.startsWith('ja')) return 'ja';
  if (raw.startsWith('ko')) return 'ko';
  return 'en';
}

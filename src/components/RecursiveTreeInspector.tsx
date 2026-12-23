import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  Copy,
  Check,
  KeyRound,
  Lock,
  Unlock,
  Search,
  SlidersHorizontal,
  Eye,
  EyeOff,
  ChevronsUpDown,
  ChevronsDownUp,
  RotateCcw,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from '@/components/ui/empty';
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { cn } from '@/lib/utils';
import type {
  AstNode,
  CodecType,
  JwtSignStrategy,
  PrimitiveAstNode,
  WrapperAstNode,
  WrapperCodecType,
} from '@/core/types';
import { encodeAstToValue, flattenDecodedAst } from '@/core/codec';
import type { TranslationStrings } from '@/i18n/translations';

export type CodecFilter = 'all' | 'escaped-json' | 'base64' | 'jwt' | 'url';

interface RecursiveTreeInspectorProps {
  ast: AstNode;
  dirtyIds: Set<string>;
  t: TranslationStrings;
  codecFilter: CodecFilter;
  onCodecFilterChange: (next: CodecFilter) => void;
  minBase64Length: number;
  onMinBase64LengthChange: (len: number) => void;
  overrideCount: number;
  onResetOverrides: () => void;
  vimEnabled: boolean;
  onEditPrimitive: (nodeId: string, nextValue: string | number | boolean | null) => void;
  onOverrideCodec: (nodeId: string, codec: CodecType | null, rawValue?: string) => void;
  onJwtStrategyChange: (nodeId: string, strategy: JwtSignStrategy) => void;
  onJwtSecretChange: (nodeId: string, secret: string) => void;
  onAnnounce: (message: string) => void;
}

const NUMERIC_PATTERN = /^-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?$/;

function PrimitiveLeafInput({
  node,
  keyLabel,
  isDirty,
  t,
  onCommit,
}: {
  node: PrimitiveAstNode;
  keyLabel: string;
  isDirty: boolean;
  t: TranslationStrings;
  onCommit: (nextValue: string | number | boolean | null) => void;
}) {
  const isNumber = typeof node.value === 'number';
  const isNull = node.value === null;
  const serialized = isNull ? 'null' : String(node.value);

  const [draft, setDraft] = useState<string>(serialized);
  const [invalidDraft, setInvalidDraft] = useState<boolean>(false);

  useEffect(() => {
    setDraft(serialized);
    setInvalidDraft(false);
  }, [serialized]);

  const handleChange = (raw: string) => {
    setDraft(raw);
    if (isNumber) {
      const trimmed = raw.trim();
      if (trimmed !== '' && NUMERIC_PATTERN.test(trimmed)) {
        const parsed = Number(trimmed);
        if (Number.isFinite(parsed)) {
          setInvalidDraft(false);
          onCommit(parsed);
          return;
        }
      }
      setInvalidDraft(true);
      return;
    }

    if (isNull) {
      setInvalidDraft(false);
      if (raw === 'null') {
        onCommit(null);
      } else {
        onCommit(raw);
      }
      return;
    }

    setInvalidDraft(false);
    onCommit(raw);
  };

  const handleBlur = () => {
    if (isNumber && invalidDraft) {
      setDraft(serialized);
      setInvalidDraft(false);
    }
  };

  return (
    <Input
      data-leaf-input="true"
      aria-label={`${keyLabel} ${t.fieldValue}`}
      aria-invalid={invalidDraft || undefined}
      title={invalidDraft ? t.invalidNumber : undefined}
      value={draft}
      onChange={(e) => handleChange(e.target.value)}
      onBlur={handleBlur}
      className={cn(
        'h-7 flex-1 font-mono text-xs',
        isDirty && !invalidDraft && 'border-codec-dirty-border'
      )}
    />
  );
}

function getStrataClass(depth: number): string {
  const clamped = Math.min(Math.max(depth, 0), 3);
  if (clamped === 0) return 'strata-0';
  if (clamped === 1) return 'strata-1';
  if (clamped === 2) return 'strata-2';
  return 'strata-3';
}

function getCodecBadgeClass(codec: WrapperCodecType | 'raw'): string {
  switch (codec) {
    case 'escaped-json':
    case 'yaml':
    case 'toml':
    case 'csv':
    case 'tsv':
      return 'border-codec-json-border bg-codec-json-bg text-codec-json';
    case 'base64':
    case 'base64url':
      return 'border-codec-b64-border bg-codec-b64-bg text-codec-b64';
    case 'jwt':
      return 'border-codec-jwt-border bg-codec-jwt-bg text-codec-jwt';
    case 'url':
      return 'border-codec-url-border bg-codec-url-bg text-codec-url';
    default:
      return 'border-border bg-muted text-muted-foreground';
  }
}

function getCodecLabel(codec: WrapperCodecType | 'raw', t: TranslationStrings): string {
  switch (codec) {
    case 'escaped-json':
      return t.codecEscapedJson;
    case 'base64':
      return t.codecBase64;
    case 'base64url':
      return t.codecBase64Url;
    case 'jwt':
      return t.codecJwt;
    case 'url':
      return t.codecUrl;
    case 'yaml':
      return t.codecYaml;
    case 'toml':
      return t.codecToml;
    case 'csv':
      return t.codecCsv;
    case 'tsv':
      return t.codecTsv;
    default:
      return t.codecRaw;
  }
}

function matchesSearchAndFilter(
  node: AstNode,
  keyName: string,
  query: string,
  codecFilter: CodecFilter
): boolean {
  const q = query.trim().toLowerCase();

  const matchesCodec = (n: AstNode): boolean => {
    if (codecFilter === 'all') return true;
    if (n.kind === 'wrapper') {
      if (codecFilter === 'base64') {
        return n.codec === 'base64' || n.codec === 'base64url';
      }
      if (codecFilter === 'escaped-json') {
        return (
          n.codec === 'escaped-json' ||
          n.codec === 'yaml' ||
          n.codec === 'toml' ||
          n.codec === 'csv' ||
          n.codec === 'tsv'
        );
      }
      return n.codec === codecFilter;
    }
    return false;
  };

  const selfTextMatch =
    q === '' ||
    keyName.toLowerCase().includes(q) ||
    node.path.toLowerCase().includes(q) ||
    (node.kind === 'primitive' && String(node.value).toLowerCase().includes(q)) ||
    (node.kind === 'wrapper' &&
      (node.codec.toLowerCase().includes(q) || node.rawValue.toLowerCase().includes(q)));

  if (node.kind === 'primitive') {
    return codecFilter === 'all' && selfTextMatch;
  }

  if (node.kind === 'object') {
    const anyChild = node.entries.some((e) =>
      matchesSearchAndFilter(e.node, e.key, query, codecFilter)
    );
    return anyChild || (codecFilter === 'all' && selfTextMatch && q !== '');
  }

  if (node.kind === 'array') {
    const anyChild = node.items.some((item, idx) =>
      matchesSearchAndFilter(item, `[${idx}]`, query, codecFilter)
    );
    return anyChild || (codecFilter === 'all' && selfTextMatch && q !== '');
  }

  const childMatches =
    (node.child && matchesSearchAndFilter(node.child, keyName, query, codecFilter)) ||
    (node.jwtHeader &&
      matchesSearchAndFilter(node.jwtHeader, '$header', query, codecFilter)) ||
    (node.jwtPayload &&
      matchesSearchAndFilter(node.jwtPayload, '$payload', query, codecFilter));

  if (codecFilter === 'all') {
    return selfTextMatch || Boolean(childMatches);
  }
  return (matchesCodec(node) && (selfTextMatch || Boolean(childMatches))) || Boolean(childMatches);
}

function collectCollapsibleIds(node: AstNode, ids: string[] = []): string[] {
  if (node.kind === 'object') {
    ids.push(node.id);
    for (const e of node.entries) collectCollapsibleIds(e.node, ids);
  } else if (node.kind === 'array') {
    ids.push(node.id);
    for (const item of node.items) collectCollapsibleIds(item, ids);
  } else if (node.kind === 'wrapper') {
    ids.push(node.id);
    if (node.child) collectCollapsibleIds(node.child, ids);
    if (node.jwtHeader) collectCollapsibleIds(node.jwtHeader, ids);
    if (node.jwtPayload) collectCollapsibleIds(node.jwtPayload, ids);
  }
  return ids;
}

interface FlatFocusableRow {
  id: string;
  isCollapsible: boolean;
  node: AstNode;
}

function collectVisibleRows(
  node: AstNode,
  keyName: string,
  collapsed: Set<string>,
  query: string,
  codecFilter: CodecFilter,
  out: FlatFocusableRow[] = []
): FlatFocusableRow[] {
  if (!matchesSearchAndFilter(node, keyName, query, codecFilter)) return out;

  if (node.id !== '$') {
    out.push({
      id: node.id,
      isCollapsible: node.kind !== 'primitive',
      node,
    });
  }

  if (node.id !== '$' && collapsed.has(node.id)) return out;

  if (node.kind === 'object') {
    for (const e of node.entries) {
      collectVisibleRows(e.node, e.key, collapsed, query, codecFilter, out);
    }
  } else if (node.kind === 'array') {
    node.items.forEach((item, idx) => {
      collectVisibleRows(item, `[${idx}]`, collapsed, query, codecFilter, out);
    });
  } else if (node.kind === 'wrapper') {
    if (node.jwtHeader) {
      collectVisibleRows(node.jwtHeader, '$header', collapsed, query, codecFilter, out);
    }
    if (node.jwtPayload) {
      collectVisibleRows(node.jwtPayload, '$payload', collapsed, query, codecFilter, out);
    }
    if (node.child) {
      if (node.child.kind === 'object') {
        for (const e of node.child.entries) {
          collectVisibleRows(e.node, e.key, collapsed, query, codecFilter, out);
        }
      } else if (node.child.kind === 'array') {
        node.child.items.forEach((item, idx) => {
          collectVisibleRows(item, `[${idx}]`, collapsed, query, codecFilter, out);
        });
      } else {
        collectVisibleRows(node.child, keyName, collapsed, query, codecFilter, out);
      }
    }
  }
  return out;
}

function isInteractiveDescendant(target: HTMLElement): boolean {
  if (
    target.tagName === 'INPUT' ||
    target.tagName === 'TEXTAREA' ||
    target.tagName === 'SELECT' ||
    target.isContentEditable
  ) {
    return true;
  }
  return Boolean(
    target.closest(
      'button, a, [role="button"], [role="switch"], [role="combobox"], [role="menuitem"]'
    )
  );
}

export function RecursiveTreeInspector({
  ast,
  dirtyIds,
  t,
  codecFilter,
  onCodecFilterChange,
  minBase64Length,
  onMinBase64LengthChange,
  overrideCount,
  onResetOverrides,
  vimEnabled,
  onEditPrimitive,
  onOverrideCodec,
  onJwtStrategyChange,
  onJwtSecretChange,
  onAnnounce,
}: RecursiveTreeInspectorProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [collapsed, setCollapsed] = useState<Set<string>>(() => new Set());
  const [focusedId, setFocusedId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [revealedSecrets, setRevealedSecrets] = useState<Set<string>>(() => new Set());
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const treeContainerRef = useRef<HTMLDivElement | null>(null);
  const lastKeyRef = useRef<{ key: string; time: number }>({ key: '', time: 0 });

  const visibleRows = useMemo(
    () => collectVisibleRows(ast, '$', collapsed, searchQuery, codecFilter),
    [ast, collapsed, searchQuery, codecFilter]
  );

  useEffect(() => {
    if (focusedId && !visibleRows.some((r) => r.id === focusedId)) {
      setFocusedId(visibleRows[0]?.id ?? null);
    }
  }, [visibleRows, focusedId]);

  const toggleCollapse = (id: string, forceState?: boolean) => {
    setCollapsed((prev) => {
      const next = new Set(prev);
      const shouldCollapse = forceState ?? !next.has(id);
      if (shouldCollapse) next.add(id);
      else next.delete(id);
      return next;
    });
  };

  const handleExpandAll = () => setCollapsed(new Set());

  const handleCollapseAll = () => {
    const all = collectCollapsibleIds(ast).filter((id) => id !== '$');
    setCollapsed(new Set(all));
  };

  const handleCopyNode = async (node: AstNode) => {
    const val =
      node.kind === 'wrapper'
        ? JSON.stringify(flattenDecodedAst(node), null, 2)
        : node.kind === 'primitive'
          ? String(node.value ?? 'null')
          : JSON.stringify(encodeAstToValue(node), null, 2);
    try {
      await navigator.clipboard.writeText(val);
      setCopiedId(node.id);
      onAnnounce(t.copiedNode);
      setTimeout(() => setCopiedId((cur) => (cur === node.id ? null : cur)), 1500);
    } catch {
      onAnnounce(t.copyFailed);
    }
  };

  const handleTreeKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement;
    if (
      target.tagName === 'INPUT' ||
      target.tagName === 'TEXTAREA' ||
      target.isContentEditable
    ) {
      if (e.key === 'Escape') {
        target.blur();
        treeContainerRef.current?.focus();
      }
      return;
    }

    // Never hijack Enter/Space/Arrows on focused interactive buttons, switches, or menus
    if (target !== treeContainerRef.current && isInteractiveDescendant(target)) {
      return;
    }

    if (e.key === '/') {
      e.preventDefault();
      searchInputRef.current?.focus();
      return;
    }

    if (visibleRows.length === 0) return;

    const currentIdx = visibleRows.findIndex((r) => r.id === focusedId);
    const activeIdx = currentIdx === -1 ? 0 : currentIdx;
    const activeRow = visibleRows[activeIdx];

    const moveFocus = (nextIdx: number) => {
      const clamped = Math.max(0, Math.min(visibleRows.length - 1, nextIdx));
      const nextRow = visibleRows[clamped];
      if (!nextRow) return;
      setFocusedId(nextRow.id);
      const el = treeContainerRef.current?.querySelector<HTMLElement>(
        `[data-node-id="${CSS.escape(nextRow.id)}"]`
      );
      el?.scrollIntoView({ block: 'nearest' });
    };

    if (e.key === 'ArrowDown' || (vimEnabled && e.key === 'j')) {
      e.preventDefault();
      moveFocus(currentIdx === -1 ? 0 : activeIdx + 1);
      return;
    }

    if (e.key === 'ArrowUp' || (vimEnabled && e.key === 'k')) {
      e.preventDefault();
      moveFocus(currentIdx === -1 ? 0 : activeIdx - 1);
      return;
    }

    if (activeRow && e.key === 'ArrowLeft' && activeRow.isCollapsible) {
      e.preventDefault();
      toggleCollapse(activeRow.id, true);
      return;
    }

    if (activeRow && e.key === 'ArrowRight' && activeRow.isCollapsible) {
      e.preventDefault();
      toggleCollapse(activeRow.id, false);
      return;
    }

    const activateLeafControl = (rowId: string): boolean => {
      const rowEl = treeContainerRef.current?.querySelector<HTMLElement>(
        `[data-node-id="${CSS.escape(rowId)}"]`
      );
      if (!rowEl) return false;
      const inputEl = rowEl.querySelector<HTMLInputElement>('input[data-leaf-input="true"]');
      if (inputEl) {
        inputEl.focus();
        inputEl.select();
        return true;
      }
      const switchEl = rowEl.querySelector<HTMLElement>('[data-slot="switch"], [role="switch"]');
      if (switchEl) {
        switchEl.click();
        switchEl.focus();
        return true;
      }
      return false;
    };

    if (activeRow && e.key === 'Enter') {
      if (activateLeafControl(activeRow.id)) {
        e.preventDefault();
      } else if (activeRow.isCollapsible) {
        e.preventDefault();
        toggleCollapse(activeRow.id);
      }
      return;
    }

    if (!vimEnabled) return;

    const now = Date.now();
    const prevKey = now - lastKeyRef.current.time < 500 ? lastKeyRef.current.key : '';
    lastKeyRef.current = { key: e.key, time: now };

    if (e.key === 'g' && prevKey === 'g') {
      e.preventDefault();
      lastKeyRef.current = { key: '', time: 0 };
      moveFocus(0);
      return;
    }

    if (e.key === 'G') {
      e.preventDefault();
      moveFocus(visibleRows.length - 1);
      return;
    }

    if (activeRow) {
      if (e.key === 'h' || (e.key === 'c' && prevKey === 'z')) {
        if (activeRow.isCollapsible) {
          e.preventDefault();
          toggleCollapse(activeRow.id, true);
        }
        return;
      }
      if (e.key === 'l' || (e.key === 'o' && prevKey === 'z')) {
        if (activeRow.isCollapsible) {
          e.preventDefault();
          toggleCollapse(activeRow.id, false);
        }
        return;
      }
      if (e.key === 'a' && prevKey === 'z') {
        if (activeRow.isCollapsible) {
          e.preventDefault();
          toggleCollapse(activeRow.id);
        }
        return;
      }
      if (e.key === 'e') {
        if (activateLeafControl(activeRow.id)) {
          e.preventDefault();
        }
        return;
      }
      if (e.key === 'y') {
        e.preventDefault();
        void handleCopyNode(activeRow.node);
      }
    }
  };

  const renderCodecOverrideItems = (
    nodeId: string,
    rawValue: string,
    opts: { showLockRaw?: boolean; showUnlockAuto?: boolean }
  ) => (
    <DropdownMenuGroup>
      <DropdownMenuLabel>{t.overrideCodec}</DropdownMenuLabel>
      {opts.showLockRaw && (
        <>
          <DropdownMenuItem onClick={() => onOverrideCodec(nodeId, 'raw', rawValue)}>
            <Lock />
            {t.lockAsRaw}
          </DropdownMenuItem>
          <DropdownMenuSeparator />
        </>
      )}
      {opts.showUnlockAuto && (
        <DropdownMenuItem onClick={() => onOverrideCodec(nodeId, null, rawValue)}>
          <Unlock />
          {t.unlockAuto}
        </DropdownMenuItem>
      )}
      <DropdownMenuItem onClick={() => onOverrideCodec(nodeId, 'escaped-json', rawValue)}>
        {t.codecEscapedJson}
      </DropdownMenuItem>
      <DropdownMenuItem onClick={() => onOverrideCodec(nodeId, 'base64', rawValue)}>
        {t.codecBase64}
      </DropdownMenuItem>
      <DropdownMenuItem onClick={() => onOverrideCodec(nodeId, 'base64url', rawValue)}>
        {t.codecBase64Url}
      </DropdownMenuItem>
      <DropdownMenuItem onClick={() => onOverrideCodec(nodeId, 'jwt', rawValue)}>
        {t.codecJwt}
      </DropdownMenuItem>
      <DropdownMenuItem onClick={() => onOverrideCodec(nodeId, 'url', rawValue)}>
        {t.codecUrl}
      </DropdownMenuItem>
      <DropdownMenuItem onClick={() => onOverrideCodec(nodeId, 'yaml', rawValue)}>
        {t.codecYaml}
      </DropdownMenuItem>
      <DropdownMenuItem onClick={() => onOverrideCodec(nodeId, 'toml', rawValue)}>
        {t.codecToml}
      </DropdownMenuItem>
      <DropdownMenuItem onClick={() => onOverrideCodec(nodeId, 'csv', rawValue)}>
        {t.codecCsv}
      </DropdownMenuItem>
      <DropdownMenuItem onClick={() => onOverrideCodec(nodeId, 'tsv', rawValue)}>
        {t.codecTsv}
      </DropdownMenuItem>
    </DropdownMenuGroup>
  );

  const renderPrimitiveEditor = (
    node: PrimitiveAstNode,
    keyLabel: string
  ) => {
    const isFocused = focusedId === node.id;
    const isDirty = Boolean(node.dirty || dirtyIds.has(node.id));
    const isBoolean = typeof node.value === 'boolean';
    const isNull = node.value === null;
    const isString = typeof node.value === 'string';

    return (
      <div
        key={node.id}
        data-node-id={node.id}
        onClick={() => setFocusedId(node.id)}
        className={cn(
          'flex flex-wrap items-center gap-2 rounded-md border border-transparent px-2.5 py-1.5 transition-colors',
          isFocused && 'border-primary bg-primary/5',
          isDirty && 'bg-codec-dirty-bg/40'
        )}
      >
        <span className="min-w-28 shrink-0 font-mono text-xs font-semibold text-foreground">
          {keyLabel}
        </span>

        <div className="flex min-w-44 flex-1 items-center gap-2">
          {isBoolean ? (
            <div className="flex items-center gap-2">
              <Switch
                checked={node.value as boolean}
                onCheckedChange={(checked) => onEditPrimitive(node.id, checked)}
                aria-label={`${keyLabel} ${t.booleanValue}`}
              />
              <span className="font-mono text-xs font-medium text-codec-dirty">
                {String(node.value)}
              </span>
            </div>
          ) : (
            <PrimitiveLeafInput
              node={node}
              keyLabel={keyLabel}
              isDirty={isDirty}
              t={t}
              onCommit={(val) => onEditPrimitive(node.id, val)}
            />
          )}
        </div>

        <div className="flex shrink-0 items-center gap-1">
          {isDirty && (
            <Badge
              variant="outline"
              className="border-codec-dirty-border bg-codec-dirty-bg text-codec-dirty font-mono text-[10px]"
            >
              {t.modifiedBadge}
            </Badge>
          )}

          {node.lockedRaw && (
            <Badge
              variant="outline"
              className="border-border bg-muted text-muted-foreground font-mono text-[10px]"
            >
              <Lock className="size-2.5" />
              {t.codecRaw}
            </Badge>
          )}

          {!isString && (
            <span className="font-mono text-[10px] text-muted-foreground">
              {isNull ? 'null' : typeof node.value}
            </span>
          )}

          {isString && (
            <DropdownMenu>
              <DropdownMenuTrigger
                render={
                  <Button
                    variant="ghost"
                    size="icon-xs"
                    aria-label={`${t.overrideCodec} (${keyLabel})`}
                    title={t.overrideCodec}
                  />
                }
              >
                <SlidersHorizontal />
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-44">
                {renderCodecOverrideItems(node.id, String(node.value), {
                  showUnlockAuto: Boolean(node.lockedRaw),
                })}
              </DropdownMenuContent>
            </DropdownMenu>
          )}

          <Button
            variant="ghost"
            size="icon-xs"
            onClick={(e) => {
              e.stopPropagation();
              void handleCopyNode(node);
            }}
            aria-label={`${t.copyNodeValue} (${keyLabel})`}
            title={t.copyNodeValue}
          >
            {copiedId === node.id ? <Check /> : <Copy />}
          </Button>
        </div>
      </div>
    );
  };

  const renderWrapperNode = (node: WrapperAstNode, keyLabel: string) => {
    const isCollapsed = collapsed.has(node.id);
    const isFocused = focusedId === node.id;
    const isDirty = Boolean(node.dirty || dirtyIds.has(node.id));
    const isSecretVisible = revealedSecrets.has(node.id);
    const hasHs256Secret = Boolean(node.jwtMeta?.secret && node.jwtMeta.secret.length > 0);

    const toggleSecretReveal = () => {
      setRevealedSecrets((prev) => {
        const next = new Set(prev);
        if (next.has(node.id)) next.delete(node.id);
        else next.add(node.id);
        return next;
      });
    };

    return (
      <div
        key={node.id}
        data-node-id={node.id}
        onClick={(e) => {
          e.stopPropagation();
          setFocusedId(node.id);
        }}
        className={cn(
          'flex flex-col gap-2 rounded-md border border-border p-2.5 transition-colors',
          getStrataClass(node.depth + 1),
          isFocused && 'ring-2 ring-ring/40 border-primary'
        )}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-1.5">
            <Button
              variant="ghost"
              size="icon-xs"
              onClick={(e) => {
                e.stopPropagation();
                toggleCollapse(node.id);
              }}
              aria-label={`${isCollapsed ? t.expandNode : t.collapseNode} (${keyLabel})`}
              title={isCollapsed ? t.expandNode : t.collapseNode}
              aria-expanded={!isCollapsed}
            >
              {isCollapsed ? <ChevronRight /> : <ChevronDown />}
            </Button>

            <span className="truncate font-mono text-xs font-semibold text-foreground">
              {keyLabel}
            </span>

            <Badge
              variant="outline"
              className={cn('font-mono text-[10px] font-semibold', getCodecBadgeClass(node.codec))}
            >
              {getCodecLabel(node.codec, t)}
            </Badge>

            {node.codec === 'escaped-json' && node.escapedMeta && (
              <span className="font-mono text-[11px] text-muted-foreground">
                {node.escapedMeta.indent === null
                  ? t.metaMinified
                  : `${t.metaPretty} (${node.escapedMeta.indent === '\t' ? 'tab' : `${node.escapedMeta.indent}sp`})`}
              </span>
            )}

            {(node.codec === 'base64' || node.codec === 'base64url') && node.base64Meta && (
              <span className="font-mono text-[11px] text-muted-foreground">
                {node.base64Meta.isUrlSafe ? t.metaUrlSafe : t.metaStdCharset}
                {' · '}
                {node.base64Meta.hasPadding ? t.metaPadded : t.metaNoPadding}
                {' · '}
                {node.base64Meta.innerIsJson ? t.metaInnerJson : t.metaUtf8Text}
              </span>
            )}

            {node.codec === 'jwt' && node.jwtMeta && (
              <Badge
                variant="outline"
                className={cn(
                  'font-mono text-[10px]',
                  node.jwtMeta.signatureMode === 'hs256'
                    ? hasHs256Secret
                      ? 'border-codec-json-border bg-codec-json-bg text-codec-json'
                      : 'border-codec-b64-border bg-codec-b64-bg text-codec-b64'
                    : node.jwtMeta.signatureMode === 'none'
                      ? 'border-codec-jwt-border bg-codec-jwt-bg text-codec-jwt'
                      : 'border-border bg-background text-muted-foreground'
                )}
              >
                {node.jwtMeta.signatureMode === 'hs256'
                  ? hasHs256Secret
                    ? t.jwtSignedBadge
                    : t.jwtPendingSecret
                  : node.jwtMeta.signatureMode === 'none'
                    ? t.jwtUnsignedBadge
                    : t.jwtKeptBadge}
              </Badge>
            )}

            {isDirty && (
              <Badge
                variant="outline"
                className="border-codec-dirty-border bg-codec-dirty-bg text-codec-dirty font-mono text-[10px]"
              >
                {t.modifiedBadge}
              </Badge>
            )}
          </div>

          <div className="flex shrink-0 items-center gap-1">
            <Button
              variant="ghost"
              size="xs"
              onClick={(e) => {
                e.stopPropagation();
                onOverrideCodec(node.id, 'raw', node.rawValue);
              }}
              title={t.lockAsRaw}
              aria-label={`${t.lockAsRaw} (${keyLabel})`}
            >
              <Lock data-icon="inline-start" />
              <span className="hidden sm:inline">{t.lockAsRaw}</span>
            </Button>

            <DropdownMenu>
              <DropdownMenuTrigger
                render={
                  <Button
                    variant="ghost"
                    size="icon-xs"
                    aria-label={`${t.overrideCodec} (${keyLabel})`}
                    title={t.overrideCodec}
                  />
                }
              >
                <SlidersHorizontal />
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-44">
                {renderCodecOverrideItems(node.id, node.rawValue, {
                  showLockRaw: true,
                  showUnlockAuto: true,
                })}
              </DropdownMenuContent>
            </DropdownMenu>

            <Button
              variant="ghost"
              size="icon-xs"
              onClick={(e) => {
                e.stopPropagation();
                void handleCopyNode(node);
              }}
              aria-label={`${t.copyNodeValue} (${keyLabel})`}
              title={t.copyNodeValue}
            >
              {copiedId === node.id ? <Check /> : <Copy />}
            </Button>
          </div>
        </div>

        {!isCollapsed && (
          <div className="flex flex-col gap-2 pl-2">
            {node.codec === 'jwt' && node.jwtHeader && node.jwtPayload && node.jwtMeta && (
              <>
                <div className="flex flex-col gap-1 rounded-md border border-border bg-background/80 p-2">
                  <span className="font-mono text-[11px] font-semibold text-muted-foreground">
                    {t.jwtHeader}
                  </span>
                  <div className="flex flex-col gap-0.5">
                    {node.jwtHeader.entries.map((entry) => renderNode(entry.node, entry.key))}
                  </div>
                </div>

                <div className="flex flex-col gap-1 rounded-md border border-border bg-background/80 p-2">
                  <span className="font-mono text-[11px] font-semibold text-muted-foreground">
                    {t.jwtPayload}
                  </span>
                  <div className="flex flex-col gap-0.5">
                    {node.jwtPayload.entries.map((entry) => renderNode(entry.node, entry.key))}
                  </div>
                </div>

                <div className="flex flex-col gap-2 rounded-md border border-border bg-background p-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="flex items-center gap-1.5 font-mono text-[11px] font-semibold text-foreground">
                      <KeyRound className="size-3.5 text-codec-jwt" />
                      {t.jwtSignatureStrategy}
                    </span>
                    <ToggleGroup
                      variant="outline"
                      size="sm"
                      spacing={0}
                      value={[node.jwtMeta.signatureMode]}
                      onValueChange={(vals) => {
                        const next = vals[0] as JwtSignStrategy | undefined;
                        if (next) onJwtStrategyChange(node.id, next);
                      }}
                    >
                      <ToggleGroupItem value="keep" className="text-xs">
                        {t.jwtKeepSig}
                      </ToggleGroupItem>
                      <ToggleGroupItem value="none" className="text-xs">
                        {t.jwtClearNone}
                      </ToggleGroupItem>
                      <ToggleGroupItem value="hs256" className="text-xs">
                        {t.jwtResignHs256}
                      </ToggleGroupItem>
                    </ToggleGroup>
                  </div>

                  {node.jwtMeta.signatureMode === 'hs256' && (
                    <div className="flex items-center gap-2">
                      <Input
                        type={isSecretVisible ? 'text' : 'password'}
                        value={node.jwtMeta.secret}
                        onChange={(e) => onJwtSecretChange(node.id, e.target.value)}
                        placeholder={t.jwtSecretPlaceholder}
                        aria-label={`${t.jwtSecretPlaceholder} (${keyLabel})`}
                        className="h-7 flex-1 font-mono text-xs"
                      />
                      <Button
                        variant="outline"
                        size="icon-xs"
                        onClick={toggleSecretReveal}
                        aria-label={isSecretVisible ? t.hideSecret : t.showSecret}
                        title={isSecretVisible ? t.hideSecret : t.showSecret}
                      >
                        {isSecretVisible ? <EyeOff /> : <Eye />}
                      </Button>
                    </div>
                  )}

                  <div className="truncate font-mono text-[11px] text-muted-foreground tabular-nums">
                    sig:{' '}
                    {node.jwtMeta.signatureMode === 'none'
                      ? '(empty)'
                      : node.jwtMeta.signatureMode === 'hs256'
                        ? hasHs256Secret
                          ? node.jwtMeta.signedSignature || `(${t.jwtPendingSecret})`
                          : `(${t.jwtPendingSecret})`
                        : node.jwtMeta.originalSignature || '(empty)'}
                  </div>
                </div>
              </>
            )}

            {node.child &&
              (node.child.kind === 'object' ? (
                <div className="flex flex-col gap-1">
                  {node.child.entries.map((entry) => renderNode(entry.node, entry.key))}
                </div>
              ) : node.child.kind === 'array' ? (
                <div className="flex flex-col gap-1">
                  {node.child.items.map((item, idx) => renderNode(item, `[${idx}]`))}
                </div>
              ) : (
                renderNode(node.child, keyLabel)
              ))}
          </div>
        )}
      </div>
    );
  };

  const renderNode = (node: AstNode, keyLabel: string): React.ReactNode => {
    if (!matchesSearchAndFilter(node, keyLabel, searchQuery, codecFilter)) {
      return null;
    }

    if (node.kind === 'primitive') {
      return renderPrimitiveEditor(node, keyLabel);
    }

    if (node.kind === 'wrapper') {
      return renderWrapperNode(node, keyLabel);
    }

    const isRoot = node.id === '$';
    const isCollapsed = !isRoot && collapsed.has(node.id);
    const isFocused = focusedId === node.id;

    if (node.kind === 'object') {
      if (isRoot) {
        return (
          <div key={node.id} className="flex flex-col gap-1.5">
            {node.entries.map((entry) => renderNode(entry.node, entry.key))}
          </div>
        );
      }

      return (
        <div
          key={node.id}
          data-node-id={node.id}
          onClick={(e) => {
            e.stopPropagation();
            setFocusedId(node.id);
          }}
          className={cn(
            'flex flex-col gap-1 rounded-md border border-border/80 bg-background/60 p-2',
            isFocused && 'border-primary ring-2 ring-ring/30'
          )}
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <Button
                variant="ghost"
                size="icon-xs"
                onClick={(e) => {
                  e.stopPropagation();
                  toggleCollapse(node.id);
                }}
                aria-label={`${isCollapsed ? t.expandNode : t.collapseNode} (${keyLabel})`}
                aria-expanded={!isCollapsed}
              >
                {isCollapsed ? <ChevronRight /> : <ChevronDown />}
              </Button>
              <span className="font-mono text-xs font-semibold text-foreground">
                {keyLabel}
              </span>
              <span className="font-mono text-[11px] text-muted-foreground tabular-nums">
                {`{${node.entries.length}}`}
              </span>
            </div>
            <Button
              variant="ghost"
              size="icon-xs"
              onClick={(e) => {
                e.stopPropagation();
                void handleCopyNode(node);
              }}
              aria-label={`${t.copyNodeValue} (${keyLabel})`}
              title={t.copyNodeValue}
            >
              {copiedId === node.id ? <Check /> : <Copy />}
            </Button>
          </div>
          {!isCollapsed && (
            <div className="flex flex-col gap-1 pl-3">
              {node.entries.map((entry) => renderNode(entry.node, entry.key))}
            </div>
          )}
        </div>
      );
    }

    return (
      <div
        key={node.id}
        data-node-id={node.id}
        onClick={(e) => {
          e.stopPropagation();
          setFocusedId(node.id);
        }}
        className={cn(
          'flex flex-col gap-1 rounded-md border border-border/80 bg-background/60 p-2',
          isFocused && 'border-primary ring-2 ring-ring/30'
        )}
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            {!isRoot && (
              <Button
                variant="ghost"
                size="icon-xs"
                onClick={(e) => {
                  e.stopPropagation();
                  toggleCollapse(node.id);
                }}
                aria-label={`${isCollapsed ? t.expandNode : t.collapseNode} (${keyLabel})`}
                aria-expanded={!isCollapsed}
              >
                {isCollapsed ? <ChevronRight /> : <ChevronDown />}
              </Button>
            )}
            <span className="font-mono text-xs font-semibold text-foreground">
              {keyLabel}
            </span>
            <span className="font-mono text-[11px] text-muted-foreground tabular-nums">
              {`[${node.items.length}]`}
            </span>
          </div>
          <Button
            variant="ghost"
            size="icon-xs"
            onClick={(e) => {
              e.stopPropagation();
              void handleCopyNode(node);
            }}
            aria-label={`${t.copyNodeValue} (${keyLabel})`}
            title={t.copyNodeValue}
          >
            {copiedId === node.id ? <Check /> : <Copy />}
          </Button>
        </div>
        {!isCollapsed && (
          <div className="flex flex-col gap-1 pl-3">
            {node.items.map((item, idx) => renderNode(item, `[${idx}]`))}
          </div>
        )}
      </div>
    );
  };

  const renderedTree = renderNode(ast, '$');

  return (
    <div className="flex h-full min-h-0 flex-col bg-muted/40">
      <div className="flex flex-wrap items-center gap-2 border-b border-border bg-muted px-3 py-2">
        <div className="relative min-w-44 flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground" />
          <Input
            ref={searchInputRef}
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={t.searchPlaceholder}
            aria-label={t.searchPlaceholder}
            className="h-7 bg-background pl-8 font-mono text-xs"
          />
        </div>

        <ToggleGroup
          variant="outline"
          size="sm"
          spacing={0}
          value={[codecFilter]}
          onValueChange={(vals) => {
            const next = vals[0] as CodecFilter | undefined;
            if (next) onCodecFilterChange(next);
          }}
        >
          <ToggleGroupItem value="all" className="text-xs">
            {t.filterAll}
          </ToggleGroupItem>
          <ToggleGroupItem value="escaped-json" className="text-xs">
            JSON
          </ToggleGroupItem>
          <ToggleGroupItem value="base64" className="text-xs">
            B64
          </ToggleGroupItem>
          <ToggleGroupItem value="jwt" className="text-xs">
            JWT
          </ToggleGroupItem>
          <ToggleGroupItem value="url" className="text-xs">
            URL
          </ToggleGroupItem>
        </ToggleGroup>

        <div className="flex items-center gap-1">
          <Select
            value={String(minBase64Length)}
            onValueChange={(v) => {
              if (v) onMinBase64LengthChange(Number(v));
            }}
          >
            <SelectTrigger
              size="sm"
              className="h-7 bg-background font-mono text-xs"
              aria-label={t.minBase64Label}
            >
              <SelectValue>{`B64 ≥ ${minBase64Length}`}</SelectValue>
            </SelectTrigger>
            <SelectContent align="end">
              <SelectGroup>
                {[8, 12, 16, 24, 32].map((len) => (
                  <SelectItem key={len} value={String(len)} className="font-mono text-xs">
                    {`B64 ≥ ${len}`}
                  </SelectItem>
                ))}
              </SelectGroup>
            </SelectContent>
          </Select>

          <Button
            variant="outline"
            size="icon-xs"
            onClick={handleExpandAll}
            title={t.expandAll}
            aria-label={t.expandAll}
          >
            <ChevronsUpDown />
          </Button>
          <Button
            variant="outline"
            size="icon-xs"
            onClick={handleCollapseAll}
            title={t.collapseAll}
            aria-label={t.collapseAll}
          >
            <ChevronsDownUp />
          </Button>

          {overrideCount > 0 && (
            <Button
              variant="outline"
              size="xs"
              onClick={onResetOverrides}
              title={t.resetOverrides}
              aria-label={`${t.resetOverrides} (${overrideCount})`}
            >
              <RotateCcw data-icon="inline-start" />
              <span className="tabular-nums">{overrideCount}</span>
            </Button>
          )}
        </div>
      </div>

      <div
        ref={treeContainerRef}
        tabIndex={0}
        onKeyDown={handleTreeKeyDown}
        aria-label={t.treePaneTitle}
        className="min-h-0 flex-1 overflow-y-auto p-3 outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
      >
        {visibleRows.length === 0 ? (
          <Empty className="my-8 border border-dashed border-border bg-background">
            <EmptyHeader>
              <EmptyTitle>{t.emptyTreeTitle}</EmptyTitle>
              <EmptyDescription>{t.emptyTreeDescription}</EmptyDescription>
            </EmptyHeader>
          </Empty>
        ) : (
          renderedTree
        )}
      </div>
    </div>
  );
}

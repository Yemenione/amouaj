/**
 * Supabase Postgres + Realtime compatibility layer for Mawj Live (amouaj).
 *
 * Maps the app's document/collection paths onto real normalized Postgres tables
 * (snake_case columns) with Row Level Security (RLS) and Supabase Realtime
 * subscriptions — keeping UI components clean and strongly typed.
 */
import type { RealtimeChannel } from '@supabase/supabase-js';
import { FirestoreErrorInfo, OperationType } from '../types';
import { auth, supabase } from './supabase';

export type Unsubscribe = () => void;

export interface TimestampLike {
  toMillis: () => number;
  toDate: () => Date;
  toISOString: () => string;
  toJSON: () => string;
}

function wrapTimestamp(value: string): TimestampLike {
  const date = new Date(value);
  const ms = Number.isNaN(date.getTime()) ? Date.now() : date.getTime();
  return {
    toMillis: () => ms,
    toDate: () => new Date(ms),
    toISOString: () => new Date(ms).toISOString(),
    toJSON: () => new Date(ms).toISOString(),
  };
}

const TIMESTAMP_COLUMNS = new Set(['created_at', 'updated_at', 'last_seen']);

// Top-level camelCase <-> snake_case converters (never mutates nested jsonb values!)
function camelToSnake(key: string): string {
  return key.replace(/([A-Z])/g, '_$1').toLowerCase();
}

function snakeToCamel(key: string): string {
  return key.replace(/_([a-z])/g, (_, ch: string) => ch.toUpperCase());
}

// Field aliases that differ slightly from naive camelToSnake
const FIELD_TO_COL: Record<string, string> = {
  photoURL: 'photo_url',
  coverUrl: 'cover_url',
  videoUrl: 'video_url',
  imageUrl: 'image_url',
  mediaUrl: 'media_url',
  authorAvatar: 'author_avatar',
  hostAvatar: 'host_avatar',
  pkOpponentAvatar: 'pk_opponent_avatar',
  fromAvatar: 'from_avatar',
  toAvatar: 'to_avatar',
  callerAvatar: 'caller_avatar',
  calleeAvatar: 'callee_avatar',
  ownerId: 'owner_id',
  hostId: 'host_id',
  senderId: 'sender_id',
  authorId: 'author_id',
  reporterId: 'reporter_id',
  callerId: 'caller_id',
  calleeId: 'callee_id',
  roomId: 'room_id',
  threadId: 'thread_id',
  momentId: 'moment_id',
  callId: 'call_id',
  fromUid: 'from_uid',
  toUid: 'to_uid',
  followerUid: 'follower_uid',
  targetUid: 'target_uid',
  activeRoomId: 'active_room_id',
  participantUids: 'participant_uids',
  participantMap: 'participant_map',
  moderatorUids: 'moderator_uids',
  bannedUids: 'banned_uids',
  roomMutedAll: 'room_muted_all',
  activeMembers: 'active_members',
  receivedGifts: 'received_gifts',
  durationSec: 'duration_sec',
  amountUsd: 'amount_usd',
  usdAmount: 'usd_amount',
  diamondsAmount: 'diamonds_amount',
  createdAt: 'created_at',
  updatedAt: 'updated_at',
  lastSeen: 'last_seen',
};

const COL_TO_FIELD: Record<string, string> = Object.entries(FIELD_TO_COL).reduce<Record<string, string>>(
  (acc, [field, col]) => {
    acc[col] = field;
    return acc;
  },
  {},
);

function fieldToColumn(field: string): string {
  return FIELD_TO_COL[field] || camelToSnake(field);
}

function columnToField(col: string): string {
  return COL_TO_FIELD[col] || snakeToCamel(col);
}

function rowToDocData(row: Record<string, unknown> | null): Record<string, unknown> | undefined {
  if (!row) return undefined;
  const out: Record<string, unknown> = {};
  for (const [col, val] of Object.entries(row)) {
    const field = columnToField(col);
    if (TIMESTAMP_COLUMNS.has(col) && typeof val === 'string') {
      out[field] = wrapTimestamp(val);
    } else if (col === 'amount_usd' || col === 'usd_amount') {
      out[field] = typeof val === 'string' ? Number(val) : val;
    } else {
      out[field] = val;
    }
  }
  return out;
}

// FieldValue sentinels
interface SentinelServerTimestamp {
  __op: 'serverTimestamp';
}
interface SentinelIncrement {
  __op: 'increment';
  by: number;
}
interface SentinelArrayUnion {
  __op: 'arrayUnion';
  values: unknown[];
}
interface SentinelArrayRemove {
  __op: 'arrayRemove';
  values: unknown[];
}
type FieldSentinel =
  | SentinelServerTimestamp
  | SentinelIncrement
  | SentinelArrayUnion
  | SentinelArrayRemove;

function isSentinel(v: unknown): v is FieldSentinel {
  return typeof v === 'object' && v !== null && '__op' in v;
}

export function serverTimestamp(): unknown {
  return { __op: 'serverTimestamp' } satisfies SentinelServerTimestamp;
}

export function increment(by: number): unknown {
  return { __op: 'increment', by } satisfies SentinelIncrement;
}

export function arrayUnion(...values: unknown[]): unknown {
  return { __op: 'arrayUnion', values } satisfies SentinelArrayUnion;
}

export function arrayRemove(...values: unknown[]): unknown {
  return { __op: 'arrayRemove', values } satisfies SentinelArrayRemove;
}

// Firestore path -> Supabase table mapping
interface ResolvedTarget {
  table: string;
  id?: string;
  parentCol?: string;
  parentId?: string;
}

const TOP_LEVEL_TABLES: Record<string, string> = {
  users: 'users',
  publicProfiles: 'public_profiles',
  liveRooms: 'live_rooms',
  moments: 'moments',
  dmThreads: 'dm_threads',
  follows: 'follows',
  friendRequests: 'friend_requests',
  transactions: 'transactions',
  payoutRequests: 'payout_requests',
  reports: 'reports',
  giftCatalog: 'gift_catalog',
  announcements: 'announcements',
  presence: 'presence',
  calls: 'calls',
};

const SUB_TABLES: Record<string, { table: string; parentCol: string }> = {
  'liveRooms/messages': { table: 'room_messages', parentCol: 'room_id' },
  'liveRooms/peerSignals': { table: 'peer_signals', parentCol: 'room_id' },
  'moments/comments': { table: 'moment_comments', parentCol: 'moment_id' },
  'dmThreads/messages': { table: 'dm_messages', parentCol: 'thread_id' },
  'calls/candidates': { table: 'call_candidates', parentCol: 'call_id' },
};

function resolvePath(path: string, expectDoc: boolean): ResolvedTarget {
  const parts = path.split('/').filter(Boolean);
  if (expectDoc) {
    if (parts.length === 2) {
      const table = TOP_LEVEL_TABLES[parts[0]];
      if (!table) throw new Error(`Unknown collection: ${parts[0]}`);
      return { table, id: parts[1] };
    }
    if (parts.length === 4) {
      const sub = SUB_TABLES[`${parts[0]}/${parts[2]}`];
      if (!sub) throw new Error(`Unknown subcollection: ${parts[0]}/${parts[2]}`);
      return { table: sub.table, id: parts[3], parentCol: sub.parentCol, parentId: parts[1] };
    }
  } else {
    if (parts.length === 1) {
      const table = TOP_LEVEL_TABLES[parts[0]];
      if (!table) throw new Error(`Unknown collection: ${parts[0]}`);
      return { table };
    }
    if (parts.length === 3) {
      const sub = SUB_TABLES[`${parts[0]}/${parts[2]}`];
      if (!sub) throw new Error(`Unknown subcollection: ${parts[0]}/${parts[2]}`);
      return { table: sub.table, parentCol: sub.parentCol, parentId: parts[1] };
    }
  }
  throw new Error(`Unsupported path: ${path}`);
}

export interface DocRef {
  __kind: 'doc';
  path: string;
  id: string;
  target: ResolvedTarget;
}

export interface CollectionRef {
  __kind: 'collection';
  path: string;
  target: ResolvedTarget;
}

export type WhereOp = '==' | '!=' | '<' | '<=' | '>' | '>=' | 'array-contains' | 'in';

export interface QueryConstraint {
  __constraint: 'where' | 'orderBy' | 'limit';
  field?: string;
  op?: WhereOp;
  value?: unknown;
  dir?: 'asc' | 'desc';
  n?: number;
}

export interface QueryRef {
  __kind: 'query';
  collection: CollectionRef;
  constraints: QueryConstraint[];
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type DocumentData = Record<string, any>;

export interface DocSnapshot {
  id: string;
  ref: DocRef;
  exists: () => boolean;
  data: () => DocumentData;
}

export interface QueryDocSnapshot {
  id: string;
  ref: DocRef;
  data: () => DocumentData;
}

export interface DocChange {
  type: 'added' | 'modified' | 'removed';
  doc: QueryDocSnapshot;
}

export interface QuerySnapshot {
  docs: QueryDocSnapshot[];
  empty: boolean;
  size: number;
  docChanges: () => DocChange[];
}

export const db = supabase;

export function doc(_db: unknown, path: string, ...segments: string[]): DocRef {
  const fullPath = [path, ...segments].join('/').replace(/\/+/g, '/').replace(/^\/|\/$/g, '');
  const target = resolvePath(fullPath, true);
  return { __kind: 'doc', path: fullPath, id: target.id!, target };
}

export function collection(_db: unknown, path: string, ...segments: string[]): CollectionRef {
  const fullPath = [path, ...segments].join('/').replace(/\/+/g, '/').replace(/^\/|\/$/g, '');
  const target = resolvePath(fullPath, false);
  return { __kind: 'collection', path: fullPath, target };
}

export function where(field: string, op: WhereOp, value: unknown): QueryConstraint {
  return { __constraint: 'where', field, op, value };
}

export function orderBy(field: string, dir: 'asc' | 'desc' = 'asc'): QueryConstraint {
  return { __constraint: 'orderBy', field, dir };
}

export function limit(n: number): QueryConstraint {
  return { __constraint: 'limit', n };
}

export function query(col: CollectionRef | QueryRef, ...constraints: QueryConstraint[]): QueryRef {
  if (col.__kind === 'query') {
    return { __kind: 'query', collection: col.collection, constraints: [...col.constraints, ...constraints] };
  }
  return { __kind: 'query', collection: col, constraints };
}

// Nested dot-path setter helper (e.g. "receivedGifts.rose")
function setNested(obj: Record<string, unknown>, pathParts: string[], rawVal: unknown, existingRoot: Record<string, unknown>) {
  const [head, ...rest] = pathParts;
  if (rest.length === 0) {
    obj[head] = applySentinel(rawVal, existingRoot[head]);
    return;
  }
  const existingMap =
    typeof existingRoot[head] === 'object' && existingRoot[head] !== null && !Array.isArray(existingRoot[head])
      ? (existingRoot[head] as Record<string, unknown>)
      : {};
  const nextMap: Record<string, unknown> = {
    ...(typeof obj[head] === 'object' && obj[head] !== null ? (obj[head] as Record<string, unknown>) : existingMap),
  };
  let cur: Record<string, unknown> = nextMap;
  let existingCur: Record<string, unknown> = existingMap;
  for (let i = 0; i < rest.length - 1; i++) {
    const k = rest[i];
    const exChild =
      typeof existingCur[k] === 'object' && existingCur[k] !== null ? (existingCur[k] as Record<string, unknown>) : {};
    cur[k] = { ...exChild, ...((cur[k] as Record<string, unknown>) || {}) };
    cur = cur[k] as Record<string, unknown>;
    existingCur = exChild;
  }
  const leaf = rest[rest.length - 1];
  cur[leaf] = applySentinel(rawVal, existingCur[leaf]);
  obj[head] = nextMap;
}

function applySentinel(val: unknown, current: unknown): unknown {
  if (!isSentinel(val)) return val;
  switch (val.__op) {
    case 'serverTimestamp':
      return new Date().toISOString();
    case 'increment': {
      const base = typeof current === 'number' ? current : Number(current) || 0;
      return base + val.by;
    }
    case 'arrayUnion': {
      const base = Array.isArray(current) ? [...current] : [];
      for (const item of val.values) {
        if (!base.includes(item)) base.push(item);
      }
      return base;
    }
    case 'arrayRemove': {
      const base = Array.isArray(current) ? current : [];
      return base.filter((item) => !val.values.includes(item));
    }
  }
}

function prepareRowPayload(
  data: Record<string, unknown>,
  target: ResolvedTarget,
  existingRow: Record<string, unknown> | null,
  includeId: boolean,
): Record<string, unknown> {
  const row: Record<string, unknown> = {};
  const existing = existingRow || {};

  if (includeId && target.id) {
    row.id = target.id;
  }
  if (target.parentCol && target.parentId) {
    row[target.parentCol] = target.parentId;
  }

  for (const [key, val] of Object.entries(data)) {
    if (val === undefined) continue;
    if (key.includes('.')) {
      const [top, ...rest] = key.split('.');
      const col = fieldToColumn(top);
      const currentTop =
        typeof row[col] === 'object' && row[col] !== null
          ? (row[col] as Record<string, unknown>)
          : typeof existing[col] === 'object' && existing[col] !== null
            ? { ...(existing[col] as Record<string, unknown>) }
            : {};
      setNested(currentTop, rest, val, (existing[col] as Record<string, unknown>) || {});
      row[col] = currentTop;
    } else {
      const col = fieldToColumn(key);
      row[col] = applySentinel(val, existing[col]);
    }
  }
  return row;
}

function rowNeedsRead(data: Record<string, unknown>): boolean {
  for (const [k, v] of Object.entries(data)) {
    if (k.includes('.')) return true;
    if (isSentinel(v) && v.__op !== 'serverTimestamp') return true;
  }
  return false;
}

async function fetchRawRow(target: ResolvedTarget): Promise<Record<string, unknown> | null> {
  const { data, error } = await supabase
    .from(target.table)
    .select('*')
    .eq('id', target.id!)
    .maybeSingle();
  if (error) throw error;
  return (data as Record<string, unknown> | null) ?? null;
}

export async function getDoc(ref: DocRef): Promise<DocSnapshot> {
  const row = await fetchRawRow(ref.target);
  const mapped = rowToDocData(row);
  return {
    id: ref.id,
    ref,
    exists: () => mapped !== undefined,
    data: () => (mapped || {}) as DocumentData,
  };
}

export const getDocFromServer = getDoc;

function makeDocRefForRow(col: CollectionRef, id: string): DocRef {
  const fullPath = `${col.path}/${id}`.replace(/\/+/g, '/');
  return {
    __kind: 'doc',
    path: fullPath,
    id,
    target: {
      table: col.target.table,
      id,
      parentCol: col.target.parentCol,
      parentId: col.target.parentId,
    },
  };
}

async function runQuery(
  qRef: CollectionRef | QueryRef,
  prevSnapshotMap?: Map<string, { sig: string; doc: QueryDocSnapshot }>,
): Promise<QuerySnapshot> {
  const col = qRef.__kind === 'query' ? qRef.collection : qRef;
  const constraints = qRef.__kind === 'query' ? qRef.constraints : [];
  let req = supabase.from(col.target.table).select('*');

  if (col.target.parentCol && col.target.parentId) {
    req = req.eq(col.target.parentCol, col.target.parentId);
  }

  for (const c of constraints) {
    if (c.__constraint === 'where' && c.field && c.op) {
      const column = fieldToColumn(c.field);
      switch (c.op) {
        case '==':
          req = req.eq(column, c.value);
          break;
        case '!=':
          req = req.neq(column, c.value);
          break;
        case '<':
          req = req.lt(column, c.value);
          break;
        case '<=':
          req = req.lte(column, c.value);
          break;
        case '>':
          req = req.gt(column, c.value);
          break;
        case '>=':
          req = req.gte(column, c.value);
          break;
        case 'array-contains':
          req = req.contains(column, [c.value]);
          break;
        case 'in':
          req = req.in(column, Array.isArray(c.value) ? c.value : [c.value]);
          break;
      }
    }
  }

  for (const c of constraints) {
    if (c.__constraint === 'orderBy' && c.field) {
      req = req.order(fieldToColumn(c.field), { ascending: c.dir !== 'desc' });
    }
  }

  for (const c of constraints) {
    if (c.__constraint === 'limit' && typeof c.n === 'number') {
      req = req.limit(c.n);
    }
  }

  const { data, error } = await req;
  if (error) throw error;

  const docs: QueryDocSnapshot[] = ((data || []) as Array<Record<string, unknown>>).map((row) => {
    const mapped = (rowToDocData(row) || {}) as DocumentData;
    const id = String(row.id ?? mapped.id ?? '');
    return {
      id,
      ref: makeDocRefForRow(col, id),
      data: () => mapped,
    };
  });

  const changes: DocChange[] = [];
  const nextIds = new Set<string>();
  for (const d of docs) {
    nextIds.add(d.id);
    const sig = JSON.stringify(d.data());
    const prev = prevSnapshotMap?.get(d.id);
    if (!prev) {
      changes.push({ type: 'added', doc: d });
    } else if (prev.sig !== sig) {
      changes.push({ type: 'modified', doc: d });
    }
  }
  if (prevSnapshotMap) {
    for (const [oldId, oldEntry] of prevSnapshotMap.entries()) {
      if (!nextIds.has(oldId)) {
        changes.push({ type: 'removed', doc: oldEntry.doc });
      }
    }
    prevSnapshotMap.clear();
    for (const d of docs) {
      prevSnapshotMap.set(d.id, { sig: JSON.stringify(d.data()), doc: d });
    }
  }

  return {
    docs,
    empty: docs.length === 0,
    size: docs.length,
    docChanges: () => changes,
  };
}

export async function getDocs(qRef: CollectionRef | QueryRef): Promise<QuerySnapshot> {
  return runQuery(qRef);
}

export async function setDoc(
  ref: DocRef,
  data: Record<string, unknown>,
  options?: { merge?: boolean },
): Promise<void> {
  const existing = rowNeedsRead(data) || options?.merge ? await fetchRawRow(ref.target) : null;
  const payload = prepareRowPayload(data, ref.target, existing, true);
  if (options?.merge && existing) {
    const { error } = await supabase.from(ref.target.table).upsert({ ...existing, ...payload });
    if (error) throw error;
    return;
  }
  const { error } = await supabase.from(ref.target.table).upsert(payload);
  if (error) throw error;
}

export async function updateDoc(ref: DocRef, data: Record<string, unknown>): Promise<void> {
  const existing = rowNeedsRead(data) ? await fetchRawRow(ref.target) : null;
  const payload = prepareRowPayload(data, ref.target, existing, false);
  const { error } = await supabase.from(ref.target.table).update(payload).eq('id', ref.id);
  if (error) throw error;
}

export async function deleteDoc(ref: DocRef): Promise<void> {
  const { error } = await supabase.from(ref.target.table).delete().eq('id', ref.id);
  if (error) throw error;
}

interface BatchOp {
  kind: 'set' | 'update' | 'delete';
  ref: DocRef;
  data?: Record<string, unknown>;
  options?: { merge?: boolean };
}

export function writeBatch(_db: unknown) {
  const ops: BatchOp[] = [];
  return {
    set(ref: DocRef, data: Record<string, unknown>, options?: { merge?: boolean }) {
      ops.push({ kind: 'set', ref, data, options });
    },
    update(ref: DocRef, data: Record<string, unknown>) {
      ops.push({ kind: 'update', ref, data });
    },
    delete(ref: DocRef) {
      ops.push({ kind: 'delete', ref });
    },
    async commit() {
      for (const op of ops) {
        if (op.kind === 'set') await setDoc(op.ref, op.data || {}, op.options);
        else if (op.kind === 'update') await updateDoc(op.ref, op.data || {});
        else if (op.kind === 'delete') await deleteDoc(op.ref);
      }
    },
  };
}

let channelCounter = 0;

export function onSnapshot(
  ref: DocRef,
  onNext: (snap: DocSnapshot) => void,
  onError?: (err: unknown) => void,
): Unsubscribe;
export function onSnapshot(
  ref: CollectionRef | QueryRef,
  onNext: (snap: QuerySnapshot) => void,
  onError?: (err: unknown) => void,
): Unsubscribe;
export function onSnapshot(
  ref: DocRef | CollectionRef | QueryRef,
  onNext: ((snap: DocSnapshot) => void) | ((snap: QuerySnapshot) => void),
  onError?: (err: unknown) => void,
): Unsubscribe {
  let active = true;
  const channelName = `amouaj-rt-${++channelCounter}-${Date.now()}`;
  const prevSnapshotMap = new Map<string, { sig: string; doc: QueryDocSnapshot }>();
  let channel: RealtimeChannel | null = null;

  const emit = async () => {
    if (!active) return;
    try {
      if (ref.__kind === 'doc') {
        const snap = await getDoc(ref);
        if (active) (onNext as (s: DocSnapshot) => void)(snap);
      } else {
        const snap = await runQuery(ref, prevSnapshotMap);
        if (active) (onNext as (s: QuerySnapshot) => void)(snap);
      }
    } catch (err) {
      if (active) onError?.(err);
    }
  };

  void emit();

  const table = ref.__kind === 'doc' ? ref.target.table : (ref.__kind === 'query' ? ref.collection.target.table : ref.target.table);
  const filter =
    ref.__kind === 'doc' && ref.target.id
      ? `id=eq.${ref.target.id}`
      : ref.__kind === 'query' && ref.collection.target.parentCol && ref.collection.target.parentId
        ? `${ref.collection.target.parentCol}=eq.${ref.collection.target.parentId}`
        : ref.__kind === 'collection' && ref.target.parentCol && ref.target.parentId
          ? `${ref.target.parentCol}=eq.${ref.target.parentId}`
          : undefined;

  channel = supabase
    .channel(channelName)
    .on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table,
        ...(filter ? { filter } : {}),
      },
      () => {
        void emit();
      },
    )
    .subscribe();

  return () => {
    active = false;
    if (channel) {
      void supabase.removeChannel(channel);
    }
  };
}

export async function testConnection(): Promise<void> {
  try {
    const { error } = await supabase.from('gift_catalog').select('id').limit(1);
    if (error) {
      console.error('يرجى التحقق من اتصال Supabase:', error.message);
    }
  } catch {
    console.error('يرجى التحقق من اتصال Supabase.');
  }
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null,
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo: auth.currentUser?.providerData || [],
    },
    operationType,
    path,
  };
  console.error('Supabase Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export function safeId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 9);
  return `${prefix}-${Date.now()}-${rand}`;
}

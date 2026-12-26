-- ============================================================================
-- Mawj Live (amouaj) — Supabase PostgreSQL Schema, Indexes, RLS & Realtime
-- Target Project: vois-web-app (rtznwovsjepkytwdqtph)
-- Note: Does NOT touch existing tables (rooms, seats, gifts, profiles).
-- Note: File storage is intentionally decoupled via src/lib/storageAdapter.ts
--       for a future external storage provider (e.g. Cloudflare R2 / S3).
-- ============================================================================

create schema if not exists private;

-- ----------------------------------------------------------------------------
-- Admin registry (never trust user_metadata for authorization!)
-- ----------------------------------------------------------------------------
create table if not exists public.app_admins (
  user_id uuid primary key references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);

alter table public.app_admins enable row level security;
revoke all on public.app_admins from anon, authenticated;

create or replace function private.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select
    (select auth.uid()) is not null
    and (
      exists (
        select 1
        from public.app_admins a
        where a.user_id = (select auth.uid())
      )
      or exists (
        select 1
        from auth.users u
        where u.id = (select auth.uid())
          and lower(coalesce(u.email, '')) = 'shihabhajbe@gmail.com'
          and u.email_confirmed_at is not null
      )
    );
$$;

revoke all on function private.is_admin() from public;
grant execute on function private.is_admin() to authenticated;

-- ----------------------------------------------------------------------------
-- 1. users (private profile with email PII — owner or admin only)
-- ----------------------------------------------------------------------------
create table if not exists public.users (
  id text primary key,
  uid text not null unique,
  username text,
  display_name text not null,
  email text not null default '',
  photo_url text default '',
  cover_url text default '',
  bio text default '',
  country text default '',
  avatar_frame text default 'none',
  dm_privacy text not null default 'friends' check (dm_privacy in ('everyone', 'friends', 'none')),
  role text not null default 'user' check (role in ('user', 'admin')),
  coins integer not null default 1200 check (coins >= 0),
  spent_coins integer not null default 0 check (spent_coins >= 0),
  diamonds integer not null default 0 check (diamonds >= 0),
  vip_tier text not null default 'none' check (vip_tier in ('none', 'knight', 'prince', 'king', 'emperor')),
  is_verified boolean not null default false,
  followers_count integer not null default 0 check (followers_count >= 0),
  following_count integer not null default 0 check (following_count >= 0),
  likes_received integer not null default 0 check (likes_received >= 0),
  received_gifts jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ----------------------------------------------------------------------------
-- 2. public_profiles (no PII — readable publicly for discovery & leaderboards)
-- ----------------------------------------------------------------------------
create table if not exists public.public_profiles (
  id text primary key,
  uid text not null unique,
  username text,
  display_name text not null,
  photo_url text default '',
  cover_url text default '',
  bio text default '',
  country text default '',
  avatar_frame text default 'none',
  dm_privacy text not null default 'friends' check (dm_privacy in ('everyone', 'friends', 'none')),
  vip_tier text not null default 'none' check (vip_tier in ('none', 'knight', 'prince', 'king', 'emperor')),
  is_verified boolean not null default false,
  spent_coins integer not null default 0 check (spent_coins >= 0),
  diamonds integer not null default 0 check (diamonds >= 0),
  followers_count integer not null default 0 check (followers_count >= 0),
  following_count integer not null default 0 check (following_count >= 0),
  likes_received integer not null default 0 check (likes_received >= 0),
  received_gifts jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

-- ----------------------------------------------------------------------------
-- 3. live_rooms
-- ----------------------------------------------------------------------------
create table if not exists public.live_rooms (
  id text primary key,
  title text not null,
  host_id text not null,
  host_name text not null,
  host_avatar text default '',
  cover_url text default '',
  category text not null default 'talk',
  room_type text not null default 'voice' check (room_type in ('live', 'video', 'voice')),
  theme_id text default 'royal',
  notice text default '',
  is_live boolean not null default true,
  is_pk boolean not null default false,
  is_featured boolean not null default false,
  is_locked boolean not null default false,
  room_pin text default '',
  min_vip_tier text default 'none',
  viewer_count integer not null default 1 check (viewer_count >= 0),
  likes_count integer not null default 0 check (likes_count >= 0),
  diamonds_earned integer not null default 0 check (diamonds_earned >= 0),
  pk_opponent_name text default '',
  pk_opponent_avatar text default '',
  pk_host_score integer not null default 0 check (pk_host_score >= 0),
  pk_opponent_score integer not null default 0 check (pk_opponent_score >= 0),
  seats jsonb not null default '[]'::jsonb,
  moderator_uids text[] not null default '{}'::text[],
  banned_uids text[] not null default '{}'::text[],
  room_muted_all boolean not null default false,
  active_members jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ----------------------------------------------------------------------------
-- 4. room_messages
-- ----------------------------------------------------------------------------
create table if not exists public.room_messages (
  id text primary key,
  room_id text not null references public.live_rooms (id) on delete cascade,
  sender_id text not null,
  sender_name text not null,
  sender_username text default '',
  sender_vip text not null default 'none',
  sender_frame text default 'none',
  type text not null default 'chat' check (type in ('chat', 'gift', 'join', 'system', 'reaction')),
  text text not null,
  reply_to_id text,
  reply_to_sender_name text,
  reply_to_text text,
  mentions text[] default '{}'::text[],
  gift_name text,
  gift_coins integer,
  created_at timestamptz not null default now()
);

-- ----------------------------------------------------------------------------
-- 5. moments & 6. moment_comments
-- ----------------------------------------------------------------------------
create table if not exists public.moments (
  id text primary key,
  author_id text not null,
  author_name text not null,
  author_avatar text default '',
  caption text not null default '',
  category text not null default 'general',
  media_url text not null default '',
  duration_label text default '',
  likes_count integer not null default 0 check (likes_count >= 0),
  comments_count integer not null default 0 check (comments_count >= 0),
  gifts_count integer not null default 0 check (gifts_count >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.moment_comments (
  id text primary key,
  moment_id text not null references public.moments (id) on delete cascade,
  author_id text not null,
  author_name text not null,
  text text not null,
  created_at timestamptz not null default now()
);

-- ----------------------------------------------------------------------------
-- 7. dm_threads & 8. dm_messages
-- ----------------------------------------------------------------------------
create table if not exists public.dm_threads (
  id text primary key,
  participant_uids text[] not null check (array_length(participant_uids, 1) = 2),
  participant_map jsonb not null default '{}'::jsonb,
  last_message text default '',
  last_sender_id text default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.dm_messages (
  id text primary key,
  thread_id text not null references public.dm_threads (id) on delete cascade,
  sender_id text not null,
  sender_name text not null,
  text text not null default '',
  image_url text,
  reply_to_id text,
  reply_to_text text,
  created_at timestamptz not null default now()
);

-- ----------------------------------------------------------------------------
-- 9. follows & 10. friend_requests
-- ----------------------------------------------------------------------------
create table if not exists public.follows (
  id text primary key,
  follower_uid text not null,
  target_uid text not null,
  created_at timestamptz not null default now(),
  unique (follower_uid, target_uid)
);

create table if not exists public.friend_requests (
  id text primary key,
  from_uid text not null,
  to_uid text not null,
  from_name text not null,
  to_name text not null,
  from_avatar text default '',
  to_avatar text default '',
  from_username text default '',
  to_username text default '',
  status text not null default 'pending' check (status in ('pending', 'accepted', 'rejected')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ----------------------------------------------------------------------------
-- 11. transactions, 12. payout_requests, 13. reports
-- ----------------------------------------------------------------------------
create table if not exists public.transactions (
  id text primary key,
  owner_id text not null,
  owner_name text not null,
  type text not null check (type in ('topup', 'gift', 'vip', 'payout')),
  amount_coins integer not null default 0,
  amount_usd numeric(12, 2) not null default 0,
  description text not null default '',
  target_room_id text,
  target_name text,
  status text not null default 'completed' check (status in ('completed', 'pending', 'approved', 'rejected')),
  created_at timestamptz not null default now()
);

create table if not exists public.payout_requests (
  id text primary key,
  owner_id text not null,
  creator_name text not null,
  diamonds_amount integer not null check (diamonds_amount > 0),
  usd_amount numeric(12, 2) not null check (usd_amount > 0),
  method text not null,
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.reports (
  id text primary key,
  reporter_id text not null,
  reporter_name text not null,
  target_type text not null check (target_type in ('room', 'moment', 'user')),
  target_id text not null,
  target_title text not null,
  reason text not null,
  status text not null default 'open' check (status in ('open', 'resolved', 'dismissed')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ----------------------------------------------------------------------------
-- 14. gift_catalog & 15. announcements
-- ----------------------------------------------------------------------------
create table if not exists public.gift_catalog (
  id text primary key,
  name text not null,
  coins integer not null check (coins > 0),
  accent text not null default '#F59E0B',
  icon_key text not null default 'rose',
  tagline text not null default '',
  active boolean not null default true
);

create table if not exists public.announcements (
  id text primary key,
  message text not null default '',
  active boolean not null default false,
  updated_at timestamptz not null default now()
);

-- ----------------------------------------------------------------------------
-- 16. presence
-- ----------------------------------------------------------------------------
create table if not exists public.presence (
  id text primary key,
  uid text not null unique,
  display_name text not null,
  photo_url text default '',
  vip_tier text not null default 'none',
  status text not null default 'online' check (status in ('online', 'in_call', 'in_room', 'busy')),
  active_room_id text,
  last_seen timestamptz not null default now()
);

-- ----------------------------------------------------------------------------
-- 17. calls, 18. call_candidates, 19. peer_signals (WebRTC signaling)
-- ----------------------------------------------------------------------------
create table if not exists public.calls (
  id text primary key,
  caller_id text not null,
  caller_name text not null,
  caller_avatar text default '',
  callee_id text not null,
  callee_name text not null,
  callee_avatar text default '',
  status text not null default 'ringing' check (status in ('ringing', 'accepted', 'rejected', 'ended')),
  offer jsonb,
  answer jsonb,
  duration_sec integer default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.call_candidates (
  id text primary key,
  call_id text not null references public.calls (id) on delete cascade,
  from_uid text not null,
  candidate jsonb not null,
  created_at timestamptz not null default now()
);

create table if not exists public.peer_signals (
  id text primary key,
  room_id text not null references public.live_rooms (id) on delete cascade,
  from_uid text not null,
  from_name text default '',
  to_uid text not null,
  type text not null check (type in ('offer', 'answer', 'ice', 'bye')),
  payload jsonb default '{}'::jsonb,
  created_at timestamptz not null default now()
);

-- ============================================================================
-- Performance Indexes (FKs, filters, sorting, GIN for array-contains)
-- ============================================================================
create index if not exists idx_live_rooms_created_at on public.live_rooms (created_at desc);
create index if not exists idx_live_rooms_host_id on public.live_rooms (host_id);
create index if not exists idx_room_messages_room_created on public.room_messages (room_id, created_at desc);
create index if not exists idx_moments_created_at on public.moments (created_at desc);
create index if not exists idx_moment_comments_moment_created on public.moment_comments (moment_id, created_at asc);
create index if not exists idx_dm_threads_participants on public.dm_threads using gin (participant_uids);
create index if not exists idx_dm_threads_updated_at on public.dm_threads (updated_at desc);
create index if not exists idx_dm_messages_thread_created on public.dm_messages (thread_id, created_at asc);
create index if not exists idx_follows_follower on public.follows (follower_uid);
create index if not exists idx_follows_target on public.follows (target_uid);
create index if not exists idx_friend_requests_from on public.friend_requests (from_uid);
create index if not exists idx_friend_requests_to on public.friend_requests (to_uid);
create index if not exists idx_transactions_owner_created on public.transactions (owner_id, created_at desc);
create index if not exists idx_payout_requests_owner on public.payout_requests (owner_id);
create index if not exists idx_reports_reporter on public.reports (reporter_id);
create index if not exists idx_calls_caller on public.calls (caller_id);
create index if not exists idx_calls_callee on public.calls (callee_id);
create index if not exists idx_call_candidates_call_id on public.call_candidates (call_id);
create index if not exists idx_peer_signals_room_to on public.peer_signals (room_id, to_uid);

-- ============================================================================
-- Explicit Grants for Supabase Data API
-- ============================================================================
grant usage on schema public to anon, authenticated;

grant select on
  public.public_profiles,
  public.live_rooms,
  public.room_messages,
  public.moments,
  public.moment_comments,
  public.follows,
  public.gift_catalog,
  public.announcements,
  public.presence
to anon;

grant select, insert, update, delete on
  public.users,
  public.public_profiles,
  public.live_rooms,
  public.room_messages,
  public.moments,
  public.moment_comments,
  public.dm_threads,
  public.dm_messages,
  public.follows,
  public.friend_requests,
  public.transactions,
  public.payout_requests,
  public.reports,
  public.gift_catalog,
  public.announcements,
  public.presence,
  public.calls,
  public.call_candidates,
  public.peer_signals
to authenticated;

-- ============================================================================
-- Row Level Security (RLS) — Enabled on EVERY table
-- ============================================================================
alter table public.users enable row level security;
alter table public.public_profiles enable row level security;
alter table public.live_rooms enable row level security;
alter table public.room_messages enable row level security;
alter table public.moments enable row level security;
alter table public.moment_comments enable row level security;
alter table public.dm_threads enable row level security;
alter table public.dm_messages enable row level security;
alter table public.follows enable row level security;
alter table public.friend_requests enable row level security;
alter table public.transactions enable row level security;
alter table public.payout_requests enable row level security;
alter table public.reports enable row level security;
alter table public.gift_catalog enable row level security;
alter table public.announcements enable row level security;
alter table public.presence enable row level security;
alter table public.calls enable row level security;
alter table public.call_candidates enable row level security;
alter table public.peer_signals enable row level security;

-- users (PII: owner or admin only; block self role escalation)
create policy "users_select_own_or_admin" on public.users
  for select to authenticated
  using (id = (select auth.uid())::text or private.is_admin());

create policy "users_insert_own" on public.users
  for insert to authenticated
  with check (
    id = (select auth.uid())::text
    and uid = (select auth.uid())::text
    and role = 'user'
  );

create policy "users_update_own_or_admin" on public.users
  for update to authenticated
  using (id = (select auth.uid())::text or private.is_admin())
  with check (
    private.is_admin()
    or (id = (select auth.uid())::text and uid = (select auth.uid())::text and role = 'user')
  );

-- public_profiles (public read, owner write; authenticated gift stats updates via owner or admin)
create policy "public_profiles_select_all" on public.public_profiles
  for select to anon, authenticated
  using (true);

create policy "public_profiles_insert_own" on public.public_profiles
  for insert to authenticated
  with check (id = (select auth.uid())::text and uid = (select auth.uid())::text);

create policy "public_profiles_update_own_or_admin" on public.public_profiles
  for update to authenticated
  using (id = (select auth.uid())::text or private.is_admin())
  with check (id = (select auth.uid())::text or private.is_admin());

-- live_rooms (public read, authenticated create as host, authenticated update for live seats/likes/gifts, host/admin delete)
create policy "live_rooms_select_all" on public.live_rooms
  for select to anon, authenticated
  using (true);

create policy "live_rooms_insert_host" on public.live_rooms
  for insert to authenticated
  with check (host_id = (select auth.uid())::text or private.is_admin());

create policy "live_rooms_update_auth" on public.live_rooms
  for update to authenticated
  using (true)
  with check (true);

create policy "live_rooms_delete_host_or_admin" on public.live_rooms
  for delete to authenticated
  using (host_id = (select auth.uid())::text or private.is_admin());

-- room_messages
create policy "room_messages_select_all" on public.room_messages
  for select to anon, authenticated
  using (true);

create policy "room_messages_insert_sender" on public.room_messages
  for insert to authenticated
  with check (sender_id = (select auth.uid())::text);

create policy "room_messages_delete_sender_or_admin" on public.room_messages
  for delete to authenticated
  using (sender_id = (select auth.uid())::text or private.is_admin());

-- moments & moment_comments
create policy "moments_select_all" on public.moments
  for select to anon, authenticated
  using (true);

create policy "moments_insert_author" on public.moments
  for insert to authenticated
  with check (author_id = (select auth.uid())::text);

create policy "moments_update_auth" on public.moments
  for update to authenticated
  using (true)
  with check (true);

create policy "moments_delete_author_or_admin" on public.moments
  for delete to authenticated
  using (author_id = (select auth.uid())::text or private.is_admin());

create policy "moment_comments_select_all" on public.moment_comments
  for select to anon, authenticated
  using (true);

create policy "moment_comments_insert_author" on public.moment_comments
  for insert to authenticated
  with check (author_id = (select auth.uid())::text);

create policy "moment_comments_delete_author_or_admin" on public.moment_comments
  for delete to authenticated
  using (author_id = (select auth.uid())::text or private.is_admin());

-- dm_threads (participants or admin only)
create policy "dm_threads_select_participant" on public.dm_threads
  for select to authenticated
  using ((select auth.uid())::text = any (participant_uids) or private.is_admin());

create policy "dm_threads_insert_participant" on public.dm_threads
  for insert to authenticated
  with check ((select auth.uid())::text = any (participant_uids));

create policy "dm_threads_update_participant" on public.dm_threads
  for update to authenticated
  using ((select auth.uid())::text = any (participant_uids) or private.is_admin())
  with check ((select auth.uid())::text = any (participant_uids) or private.is_admin());

-- dm_messages (thread participants or admin only)
create policy "dm_messages_select_participant" on public.dm_messages
  for select to authenticated
  using (
    private.is_admin()
    or exists (
      select 1 from public.dm_threads t
      where t.id = dm_messages.thread_id
        and (select auth.uid())::text = any (t.participant_uids)
    )
  );

create policy "dm_messages_insert_sender" on public.dm_messages
  for insert to authenticated
  with check (
    sender_id = (select auth.uid())::text
    and exists (
      select 1 from public.dm_threads t
      where t.id = dm_messages.thread_id
        and (select auth.uid())::text = any (t.participant_uids)
    )
  );

create policy "dm_messages_delete_sender_or_admin" on public.dm_messages
  for delete to authenticated
  using (sender_id = (select auth.uid())::text or private.is_admin());

-- follows
create policy "follows_select_all" on public.follows
  for select to anon, authenticated
  using (true);

create policy "follows_insert_own" on public.follows
  for insert to authenticated
  with check (follower_uid = (select auth.uid())::text);

create policy "follows_delete_own" on public.follows
  for delete to authenticated
  using (follower_uid = (select auth.uid())::text or private.is_admin());

-- friend_requests
create policy "friend_requests_select_participant" on public.friend_requests
  for select to authenticated
  using (
    from_uid = (select auth.uid())::text
    or to_uid = (select auth.uid())::text
    or private.is_admin()
  );

create policy "friend_requests_insert_sender" on public.friend_requests
  for insert to authenticated
  with check (from_uid = (select auth.uid())::text and status = 'pending');

create policy "friend_requests_update_participant" on public.friend_requests
  for update to authenticated
  using (
    from_uid = (select auth.uid())::text
    or to_uid = (select auth.uid())::text
    or private.is_admin()
  )
  with check (
    from_uid = (select auth.uid())::text
    or to_uid = (select auth.uid())::text
    or private.is_admin()
  );

create policy "friend_requests_delete_participant" on public.friend_requests
  for delete to authenticated
  using (
    from_uid = (select auth.uid())::text
    or to_uid = (select auth.uid())::text
    or private.is_admin()
  );

-- transactions (owner or admin only)
create policy "transactions_select_owner_or_admin" on public.transactions
  for select to authenticated
  using (owner_id = (select auth.uid())::text or private.is_admin());

create policy "transactions_insert_owner" on public.transactions
  for insert to authenticated
  with check (owner_id = (select auth.uid())::text);

-- payout_requests (owner creates pending; only admin approves/rejects)
create policy "payout_requests_select_owner_or_admin" on public.payout_requests
  for select to authenticated
  using (owner_id = (select auth.uid())::text or private.is_admin());

create policy "payout_requests_insert_pending" on public.payout_requests
  for insert to authenticated
  with check (owner_id = (select auth.uid())::text and status = 'pending');

create policy "payout_requests_update_admin" on public.payout_requests
  for update to authenticated
  using (private.is_admin())
  with check (private.is_admin());

-- reports
create policy "reports_select_own_or_admin" on public.reports
  for select to authenticated
  using (reporter_id = (select auth.uid())::text or private.is_admin());

create policy "reports_insert_reporter" on public.reports
  for insert to authenticated
  with check (reporter_id = (select auth.uid())::text and status = 'open');

create policy "reports_update_admin" on public.reports
  for update to authenticated
  using (private.is_admin())
  with check (private.is_admin());

-- gift_catalog & announcements (public read, admin write)
create policy "gift_catalog_select_all" on public.gift_catalog
  for select to anon, authenticated
  using (true);

create policy "gift_catalog_admin_all" on public.gift_catalog
  for all to authenticated
  using (private.is_admin())
  with check (private.is_admin());

create policy "announcements_select_all" on public.announcements
  for select to anon, authenticated
  using (true);

create policy "announcements_admin_all" on public.announcements
  for all to authenticated
  using (private.is_admin())
  with check (private.is_admin());

-- presence
create policy "presence_select_all" on public.presence
  for select to anon, authenticated
  using (true);

create policy "presence_insert_own" on public.presence
  for insert to authenticated
  with check (id = (select auth.uid())::text and uid = (select auth.uid())::text);

create policy "presence_update_own" on public.presence
  for update to authenticated
  using (id = (select auth.uid())::text or private.is_admin())
  with check (id = (select auth.uid())::text or private.is_admin());

create policy "presence_delete_own" on public.presence
  for delete to authenticated
  using (id = (select auth.uid())::text or private.is_admin());

-- calls & call_candidates (caller / callee / admin)
create policy "calls_select_participant" on public.calls
  for select to authenticated
  using (
    caller_id = (select auth.uid())::text
    or callee_id = (select auth.uid())::text
    or private.is_admin()
  );

create policy "calls_insert_caller" on public.calls
  for insert to authenticated
  with check (caller_id = (select auth.uid())::text);

create policy "calls_update_participant" on public.calls
  for update to authenticated
  using (
    caller_id = (select auth.uid())::text
    or callee_id = (select auth.uid())::text
    or private.is_admin()
  )
  with check (
    caller_id = (select auth.uid())::text
    or callee_id = (select auth.uid())::text
    or private.is_admin()
  );

create policy "calls_delete_participant" on public.calls
  for delete to authenticated
  using (
    caller_id = (select auth.uid())::text
    or callee_id = (select auth.uid())::text
    or private.is_admin()
  );

create policy "call_candidates_select_participant" on public.call_candidates
  for select to authenticated
  using (
    exists (
      select 1 from public.calls c
      where c.id = call_candidates.call_id
        and (c.caller_id = (select auth.uid())::text or c.callee_id = (select auth.uid())::text)
    )
    or private.is_admin()
  );

create policy "call_candidates_insert_participant" on public.call_candidates
  for insert to authenticated
  with check (
    from_uid = (select auth.uid())::text
    and exists (
      select 1 from public.calls c
      where c.id = call_candidates.call_id
        and (c.caller_id = (select auth.uid())::text or c.callee_id = (select auth.uid())::text)
    )
  );

create policy "call_candidates_delete_participant" on public.call_candidates
  for delete to authenticated
  using (
    from_uid = (select auth.uid())::text
    or exists (
      select 1 from public.calls c
      where c.id = call_candidates.call_id
        and (c.caller_id = (select auth.uid())::text or c.callee_id = (select auth.uid())::text)
    )
    or private.is_admin()
  );

-- peer_signals (WebRTC mesh signaling inside voice rooms)
create policy "peer_signals_select_participant" on public.peer_signals
  for select to authenticated
  using (
    from_uid = (select auth.uid())::text
    or to_uid = (select auth.uid())::text
    or private.is_admin()
  );

create policy "peer_signals_insert_sender" on public.peer_signals
  for insert to authenticated
  with check (from_uid = (select auth.uid())::text);

create policy "peer_signals_delete_participant" on public.peer_signals
  for delete to authenticated
  using (
    from_uid = (select auth.uid())::text
    or to_uid = (select auth.uid())::text
    or private.is_admin()
  );

-- ============================================================================
-- Enable Supabase Realtime for live collaborative tables
-- ============================================================================
do $$
declare
  tbl text;
begin
  foreach tbl in array array[
    'public_profiles',
    'live_rooms',
    'room_messages',
    'moments',
    'moment_comments',
    'dm_threads',
    'dm_messages',
    'friend_requests',
    'presence',
    'calls',
    'call_candidates',
    'peer_signals',
    'announcements',
    'gift_catalog'
  ] loop
    if not exists (
      select 1
      from pg_publication_tables
      where pubname = 'supabase_realtime'
        and schemaname = 'public'
        and tablename = tbl
    ) then
      execute format('alter publication supabase_realtime add table public.%I', tbl);
    end if;
  end loop;
end $$;

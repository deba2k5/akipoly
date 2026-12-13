-- 007_practice_ai: free practice matches against the server's AI.
-- A practice lobby has no buy-in and never shows in the public room list.

alter table public.lobbies add column if not exists practice boolean not null default false;

alter table public.lobbies drop constraint if exists lobbies_buy_in_check;
alter table public.lobbies add constraint lobbies_buy_in_check
  check (buy_in > 0 or (practice and buy_in = 0));

create index if not exists lobbies_practice_live_idx on public.lobbies (id)
  where practice and status in ('waiting', 'starting', 'live');

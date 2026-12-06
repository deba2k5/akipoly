-- 004_board: AKIPOLY: DOOMSDAY — the property board game replaces high/low.
--
-- The whole board (positions, credits, owners, clock…) is one jsonb document per
-- game, written by the pure engine (src/domain/engine.ts) under a row lock.
-- Dice still come from the on-chain VRF: every roll is one `rounds` row
-- (round_number = the engine's rollSeq, outcome 'roll'), drawn exactly like a ball.

alter table public.games add column if not exists state jsonb;
-- When the current phase times out (engine `deadline`); null while waiting on the chain.
alter table public.games add column if not exists deadline_at timestamptz;
create index if not exists games_deadline_idx on public.games (deadline_at)
  where status = 'live' and deadline_at is not null;

-- Hero picked in the lobby (unique per table), copied to the game.
alter table public.lobby_players add column if not exists hero text;
create unique index if not exists lobby_players_hero_idx on public.lobby_players (lobby_id, hero)
  where hero is not null;
alter table public.game_players add column if not exists hero text;
alter table public.game_players add column if not exists net_worth int;

alter table public.rounds drop constraint if exists rounds_outcome_check;
alter table public.rounds add constraint rounds_outcome_check
  check (outcome in ('higher', 'lower', 'push', 'void', 'opening', 'roll'));

-- Six heroes' worth of seats at most.
update public.lobbies set max_players = 6 where status in ('waiting', 'starting') and max_players > 6;

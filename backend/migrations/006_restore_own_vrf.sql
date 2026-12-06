-- 006_restore_own_vrf: this server proves and fulfils its own VRF draws
-- (AkipolyVRFCoordinator + AkipolyRounds), so it needs the oracle-side job
-- columns and the 'fulfilling' state back.
--
-- The shared database had upstream's 004_arc_vrf applied (hosted Arc VRF), which
-- dropped them. Every statement here is idempotent, so it is safe on databases
-- that never ran 004_arc_vrf too.

alter table public.vrf_jobs add column if not exists pre_seed           text;
alter table public.vrf_jobs add column if not exists min_confirmations  int;
alter table public.vrf_jobs add column if not exists callback_gas_limit int;
alter table public.vrf_jobs add column if not exists num_words          int;
alter table public.vrf_jobs add column if not exists fulfill_tx         text;
alter table public.vrf_jobs add column if not exists fulfill_raw        text;

alter table public.vrf_jobs drop constraint if exists vrf_jobs_status_check;
alter table public.vrf_jobs add constraint vrf_jobs_status_check
  check (status in ('pending', 'requested', 'fulfilling', 'done', 'held'));

drop index if exists public.vrf_jobs_open_idx;
create index vrf_jobs_open_idx on public.vrf_jobs (next_attempt_at)
  where status in ('pending', 'requested', 'fulfilling');

-- Jobs left open from the hosted-VRF era were requested on other contracts and
-- can never be fulfilled by this oracle: hold them so they are not retried.
update public.vrf_jobs
   set status = 'held', last_error = coalesce(last_error, 'opened before the switch back to own VRF'),
       updated_at = now()
 where status in ('pending', 'requested') and pre_seed is null and request_tx is not null;

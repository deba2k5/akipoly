import { useEffect, useRef, useState } from 'react';
import { createSim, step, type Shot, type Sim } from '../../../backend/src/domain/battle';
import type { Raid } from '../../../backend/src/domain/engine';
import { BATTLE_TICKS, TICK_MS } from '../../../backend/src/shared/siege';
import { sfx } from './sfx';

export interface RaidFrame {
  sim: Sim;
  /** Shots from the last few ticks, newest last, with the tick they were fired on. */
  shots: (Shot & { tick: number; key: string })[];
}

const SHOT_TICKS = 3;

/**
 * Plays a raid live with the same simulation the server scores it with.
 * The raid clock is the server's: tick = (serverNow − phaseStartedAt) / TICK_MS.
 * New drops rebuild the simulation and fast-forward to the current tick.
 */
export function useRaid(
  raid: Raid | null,
  phaseStartedAt: number,
  clockOffset: number,
  opts: { live: boolean; sound?: boolean },
): RaidFrame | null {
  const [frame, setFrame] = useState<RaidFrame | null>(null);
  const simRef = useRef<Sim | null>(null);
  const shotsRef = useRef<RaidFrame['shots']>([]);
  const dropsKey = raid ? `${raid.attacker}:${raid.drops.length}` : '';

  useEffect(() => {
    if (!raid) {
      simRef.current = null;
      setFrame(null);
      return;
    }
    simRef.current = createSim({
      base: raid.base,
      defenderHero: raid.defenderHero,
      attackerHero: raid.attackerHero,
      drops: raid.drops,
    });
    shotsRef.current = [];
  }, [raid?.attacker, raid?.defender, phaseStartedAt, dropsKey]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!raid) return;
    let timer = 0;
    const tickNow = () =>
      opts.live ? Math.min(BATTLE_TICKS, Math.floor((Date.now() + clockOffset - phaseStartedAt) / TICK_MS)) : BATTLE_TICKS;
    const advance = () => {
      const sim = simRef.current;
      if (!sim) return;
      const target = tickNow();
      const catchingUp = target - sim.tick > SHOT_TICKS;
      let fell = 0;
      let zaps = 0;
      while (sim.tick < target) {
        const down = sim.buildings.filter((b) => !b.alive).length;
        step(sim);
        fell += sim.buildings.filter((b) => !b.alive).length - down;
        if (!catchingUp || target - sim.tick < SHOT_TICKS) {
          sim.shots.forEach((s, i) => shotsRef.current.push({ ...s, tick: sim.tick, key: `${sim.tick}:${i}` }));
          zaps += sim.shots.filter((s) => s.by === 'coil' || s.by === 'lance').length;
        }
      }
      shotsRef.current = shotsRef.current.filter((s) => s.tick > sim.tick - SHOT_TICKS);
      if (opts.sound && !catchingUp) {
        if (fell > 0) sfx.boom();
        else if (zaps > 0) sfx.zap();
      }
      setFrame({ sim, shots: [...shotsRef.current] });
    };
    advance();
    if (opts.live) timer = window.setInterval(advance, TICK_MS);
    return () => window.clearInterval(timer);
  }, [raid?.attacker, phaseStartedAt, dropsKey, clockOffset, opts.live, opts.sound]); // eslint-disable-line react-hooks/exhaustive-deps

  return frame;
}

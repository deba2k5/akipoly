import { useEffect, useRef, useState } from 'react';
import { createSim, step, type Shot, type Sim, type SimBuilding, type SimUnit } from '../../../backend/src/domain/battle';
import type { Raid } from '../../../backend/src/domain/engine';
import { BATTLE_TICKS, GRID, TICK_MS, UNIT } from '../../../backend/src/shared/siege';
import { sfx } from './sfx';

export interface RaidFrame {
  sim: Sim;
  /** Shots from the last few ticks, newest last, with the tick they were fired on. */
  shots: (Shot & { tick: number; key: string })[];
}

const SHOT_TICKS = 3;

/** Stereo position of a field point: left edge of the diamond −0.7 … right edge +0.7. */
const panAt = (x: number, y: number) => ((x - y) / (GRID * UNIT)) * 0.7;

/** Turn one tick of battle into sound, loudest events first. */
function playSounds(shots: Shot[], fell: SimBuilding[], died: SimUnit[], melee: SimUnit[], coreFell: boolean) {
  if (coreFell) {
    sfx.coreDown();
    return;
  }
  const big = fell.find((b) => b.kind !== 'wall' && b.kind !== 'trap' && b.kind !== 'airmine');
  if (big) sfx.collapse(panAt(big.cx, big.cy));
  const wall = fell.find((b) => b.kind === 'wall');
  if (wall) sfx.crumble(panAt(wall.cx, wall.cy));
  const seen = new Set<string>();
  for (const s of shots) {
    if (seen.has(s.by)) continue;
    seen.add(s.by);
    const pan = panAt(s.fromX, s.fromY);
    switch (s.by) {
      case 'cannon': sfx.cannon(pan); break;
      case 'mortar': sfx.mortar(pan); break;
      case 'coil': sfx.coil(pan); break;
      case 'lance': sfx.lance(pan); break;
      case 'flak': sfx.flak(pan); break;
      case 'prism': sfx.prism(pan); break;
      case 'trap': sfx.trap(pan); break;
      case 'airmine': sfx.skymine(pan); break;
      case 'frost': sfx.frost(pan); break;
      case 'flame': sfx.flame(pan); break;
      case 'bomb': sfx.bomb(pan); break;
      case 'unit':
      case 'guard': sfx.pew(pan); break;
    }
  }
  if (died.length > 0) sfx.oof(panAt(died[0]!.x, died[0]!.y));
  if (melee.length > 0) sfx.clank(panAt(melee[0]!.x, melee[0]!.y));
}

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
      // What happened in the ticks we play out loud.
      const heard: Shot[] = [];
      const fell: SimBuilding[] = [];
      let died: SimUnit[] = [];
      let melee: SimUnit[] = [];
      const coreWasDown = sim.coreDown;
      while (sim.tick < target) {
        const loud = !catchingUp || target - sim.tick <= SHOT_TICKS;
        const up = loud ? sim.buildings.filter((b) => b.alive) : [];
        const living = loud ? sim.units.filter((u) => u.alive) : [];
        step(sim);
        if (loud) {
          sim.shots.forEach((s, i) => shotsRef.current.push({ ...s, tick: sim.tick, key: `${sim.tick}:${i}` }));
          heard.push(...sim.shots);
          fell.push(...up.filter((b) => !b.alive));
          died = died.concat(living.filter((u) => !u.alive));
          melee = melee.concat(sim.units.filter((u) => u.alive && u.hit && u.range < 2000));
        }
      }
      shotsRef.current = shotsRef.current.filter((s) => s.tick > sim.tick - SHOT_TICKS);
      if (opts.sound && !catchingUp) playSounds(heard, fell, died, melee, !coreWasDown && sim.coreDown);
      setFrame({ sim, shots: [...shotsRef.current] });
    };
    advance();
    if (opts.live) timer = window.setInterval(advance, TICK_MS);
    return () => window.clearInterval(timer);
  }, [raid?.attacker, phaseStartedAt, dropsKey, clockOffset, opts.live, opts.sound]); // eslint-disable-line react-hooks/exhaustive-deps

  return frame;
}

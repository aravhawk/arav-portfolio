import { describe, expect, it } from 'vitest';
import { type Basis, END_AT, MELT, basisOf, flightKeys, poseAt, stillScroll } from '@/water/camera';
import { WaterResponse } from '@/water/interaction';
import { type Tile, F, F_ALL, approachAt, bits, coverFlight, frameTiles, iceParts, maskName, passNeeds, programCost, tileBounds } from '@/water/variants';
import { LAKE } from '@/water/world';

const lake = F.ICE | F.NAME | F.FIELD;
const programs = coverFlight();

describe('the programs warmed before the flight', () => {
  it('covers the registry without carrying the lake or the block down the river', () => {
    expect(programs.reduce((m, p) => m | p, 0)).toBe(F_ALL);
    expect(programs).toContain(0);
    expect(programs.filter(Boolean)).toHaveLength(4);
    expect(programs.filter(p => p & lake)).toEqual([lake]);
    expect(programs.filter(p => p & F.SLAB)).toEqual([F.SLAB | F.CONF | F.POOL]);
    expect(programs.every(p => bits(p) <= 6)).toBe(true);
    expect(programs.some(p => (p & F.SEA) && (p & F.COLS))).toBe(false);
  });

  it('clips the plate rays to all their tiles, independently of the program used to draw them', () => {
    const tiles: Tile[] = [
      { mask: F.ICE, px: [[0, 0, 600, 100]], area: 0.2 },
      { mask: lake, px: [[120, 100, 320, 80], [180, 200, 90, 100]], area: 0.3 },
      { mask: F.NAME | F.ICE, px: [[80, 220, 120, 20]], area: 0.1 },
    ];
    expect(tileBounds(tiles, F.NAME)).toEqual([80, 100, 440, 300]);
    expect(tileBounds(tiles, F.SEA)).toEqual([0, 0, 0, 0]);
  });

  it('takes the lighter route through the confluence after the block has passed', () => {
    const choices = programs.filter(p => p & F.CONF).sort((a, b) => programCost(a) - programCost(b));
    expect(choices.length).toBeGreaterThan(1);
    expect(choices[0] & F.SLAB).toBe(0);
  });

  it('brings the island into the reflections gradually after the outlet', () => {
    expect(approachAt(LAKE.y1 + 100)).toBe(0);
    expect(approachAt(LAKE.y1 + 275)).toBeCloseTo(0.5);
    expect(approachAt(LAKE.y1 + 450)).toBe(1);
  });

  // Include both sides of the portrait breakpoint and the wide view
  // after a resize. No resampling or shader compilation on rotation.
  for (const aspect of [0.36, 390 / 844, 0.89, 0.9, 1, 1728 / 1117, 2.4, 3.55]) {
    it(`covers every tile, including reduced motion (aspect ${aspect.toFixed(2)})`, () => {
      const keys = flightKeys(aspect);
      const missing = new Set<string>();
      const corners = [[0, 0], [1, 0], [1, 1], [0, 1]].map(([x, y]) => {
        const r = new WaterResponse();
        r.aim(x, y);
        return r;
      });
      const check = (s: number, cam: Basis) => {
        const ice = iceParts((s - MELT.from) / (MELT.to - MELT.from), 0, true);
        const need = passNeeds(cam, aspect, ice, true);
        if (need & lake && need & ~lake) missing.add(maskName(need));
        for (const { mask } of frameTiles(cam, aspect, need, null, Math.round(1000 * aspect), 1000)) {
          if (!programs.some(p => (mask & p) === mask)) missing.add(maskName(mask));
        }
      };
      for (let i = 0; i <= Math.ceil(END_AT * 40); i++) {
        const scroll = Math.min(END_AT, i / 40);
        const pose = poseAt(keys, scroll);
        const still = stillScroll(scroll);
        check(scroll, basisOf(pose));
        check(still, basisOf(poseAt(keys, still)));
        // A pointer at the edge tips the camera past its authored pose.
        for (const response of corners) check(scroll, response.camera(pose, (i + 1) * 16.67));
      }
      expect([...missing]).toEqual([]);
    });
  }
});

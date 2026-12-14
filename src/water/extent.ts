// Shared positions for the bed and the name. The lettering worker
// can read these without importing the river painters or timeline.

/**
 * How much longer the lake is than the first build's. The lake has to run
 * from under the first camera to a far shore near the horizon, so the
 * river, the basin and the open water all lie this much further on.
 */
export const DY = 4000;

/** How much river the three later stations add between the basin and open water. */
export const EXT = 5300;
/** How much river the four last stations add after the tarn. */
export const EXT2 = 8000;
/** Where the last four stations' reach begins: the foot of the tarn. */
export const T2 = 11400 + DY;

/** The world ends in open sea: its last rows are water from side to side, and past them the bed repeats, so the sea has no far shore. */
export const WORLD = { w: 2600, h: T2 + 9900 };

/** The lake's north and south shores. */
// (It is wider than the world: past the world's sides the bed repeats its
// last column, so the ice runs on to left and right without a shore.)
export const LAKE = { x0: -700, x1: WORLD.w + 700, y0: -900, y1: 2050 + DY };
/** Where the river leaves the lake, and how wide it is there. */
export const OUTLET = { x: 1480, y: LAKE.y1, w: 300 };

/** The middle of the name on the lake. */
export const NAME = { x: 1300, y: 1700 };

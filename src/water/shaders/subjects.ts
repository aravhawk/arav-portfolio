/**
 * Only the renderer needs GLSL. The camera, page, bed worker and sound
 * follow the same registry without carrying the shader text with them.
 */
import { BASIN_OBJECT, CONFLUENCE, ROCK_POOL, TARN_OBJECT } from './river-stations';
import { COLUMNS, DAM_ICE, DAM_WATER, LATTICE_ICE, CANYON_ICE } from './stations';
import { VAULT_ICE } from './vault';

export const shaderSources = {
  BASIN_OBJECT, CONFLUENCE, ROCK_POOL, TARN_OBJECT, COLUMNS,
  DAM: [DAM_ICE, DAM_WATER].join('\n'), LATTICE_ICE, CANYON_ICE, VAULT_ICE,
};

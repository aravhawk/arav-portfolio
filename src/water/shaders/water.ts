import { WAKE } from '../interaction';

/** Common to the river, the delta and open water. Positions are world
 * coordinates at water level. Every term here feeds the surface normal
 * before the sky, light, fresnel and reflections are evaluated. */
export const OPEN_WATER = `
uniform int uWakeCount;
uniform vec4 uWake[${WAKE.count}];     // contact.xy, inverse radius, age
uniform vec4 uWakeAxis[${WAKE.count}]; // along the ray, foreshortening, amplitude

// The station materials use the same bent ray as the water under them.
// Evaluate a pixel's wake only once, including where river and sea mix.
vec2 gWake = vec2(0.0);
vec3 mirrorRay(vec3 dir) {
  return reflect(dir, normalize(vec3(-gWake, 1.0)));
}

float simWeight(vec2 p) {
  vec2 edge = min(p, 1.0 - p);
  return smoothstep(0.0, 0.03, edge.x) * smoothstep(0.0, 0.03, edge.y);
}

vec2 wakeSlope(vec2 pw) {
  vec2 slope = vec2(0.0);
  for (int i = 0; i < uWakeCount; i++) {
    vec4 hit = uWake[i];
    vec4 axis = uWakeAxis[i];
    vec2 d = (pw - hit.xy) * hit.z;
    // A touch covers a longer stretch of water at grazing incidence.
    // The footprint is fixed at contact and travels with the wave.
    d -= axis.xy * (axis.z * dot(d, axis.xy));
    float r2 = dot(d, d);
    if (r2 > 64.0) continue;
    float r = sqrt(r2 + 0.0025);
    float t = hit.w;
    float front = r - (0.32 + t * (4.5 - 0.7 * t));
    float packet = sin(front * 5.6 + t * 2.4) * exp(-front * front * 1.05);
    slope += d * (packet * axis.w / r);
  }
  return slope * 0.047;
}

// Wind seas pass into a longer swell once the fine capillary crests
// fall below a pixel. At the horizon only the change of bearing of
// the wind is resolved. The two wave trains travel at different speeds.
vec2 longSwell(vec2 p, vec2 bearing, float footprint) {
  vec2 wave = vec2(dot(p, vec2(0.0019, 0.00074)), dot(p, vec2(-0.00058, 0.00127)));
  vec2 wind = vec2(dot(bearing, vec2(6.0, 13.0)), dot(bearing, vec2(17.0, -9.0)));
  vec2 phase = uTime * vec2(0.38, 0.27);
  vec2 a = mix(cos(wave - phase), cos(wind - phase), smoothstep(60.0, 580.0, footprint));
  return a.x * vec2(0.74, 0.29) + a.y * vec2(-0.22, 0.48);
}
`;

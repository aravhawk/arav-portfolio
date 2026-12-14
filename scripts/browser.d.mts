// The browser probes inject their own globals before navigating.
interface Window {
  webkitAudioContext?: typeof AudioContext;
  [probe: `__${string}`]: any;
  camera: any;
  restoreIceBenchmarkFrame: any;
  timeDraws: any;
}
interface PerformanceEntry {
  hadRecentInput?: boolean;
  value?: number;
}
interface PerformanceObserverInit {
  durationThreshold?: number;
}
declare module 'https://audio.check/src/*';

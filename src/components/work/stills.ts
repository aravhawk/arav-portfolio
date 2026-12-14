/**
 * The committed stills of each scene (public/media/scenes): one per theme,
 * wide and upright. A scene band shows its still as a picture
 * (still-pictures.tsx), chosen by the system's scheme. These are the same
 * files by name, for the one case that picture cannot know: a reader whose
 * chosen theme differs from the system's. CSS then sets the right one.
 */
export function stillVars(scene: string): React.CSSProperties {
  const at = (shape: string, theme: string) => `url(/media/scenes/${scene}-${shape}-${theme}.webp)`;
  return {
    '--still-wide-light': at('wide', 'light'),
    '--still-wide-dark': at('wide', 'dark'),
    '--still-tall-light': at('tall', 'light'),
    '--still-tall-dark': at('tall', 'dark'),
  } as React.CSSProperties;
}

export type Shape = 'wide' | 'tall' | 'band' | 'bandtall';

/** The stills' own sizes in pixels. A wide or upright still that is not the common size says so. */
const SIZE: Record<Shape, { w: number; h: number }> = {
  wide: { w: 2400, h: 1202 },
  tall: { w: 780, h: 1318 },
  band: { w: 2880, h: 1200 },
  bandtall: { w: 1170, h: 1440 },
};
const OWN: Record<string, Partial<Record<Shape, { w: number; h: number }>>> = {
  delta: { wide: { w: 2400, h: 792 } },
  lake: { wide: { w: 2400, h: 792 } },
  snow: { wide: { w: 2400, h: 1464 }, tall: { w: 780, h: 1688 } },
};

export const stillSize = (scene: string, shape: Shape) => OWN[scene]?.[shape] ?? SIZE[shape];

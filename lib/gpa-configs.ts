export const GPA_CONFIGS: Record<
  string,
  { labels: Record<string, string>; classes: Record<string, Record<string, number>> }
> = {
  katyWeighted: {
    labels: {
      A: '90-100',
      B: '80-89',
      C: '70-79',
      D: '60-69',
      F: '0-59',
    },
    classes: {
      KAP: { A: 5.0, B: 4.0, C: 3.0, D: 2.0, F: 0.0 },
      AP: { A: 5.0, B: 4.0, C: 3.0, D: 2.0, F: 0.0 },
      DC: { A: 4.5, B: 3.5, C: 2.5, D: 1.5, F: 0.0 },
      ACA: { A: 4.0, B: 3.0, C: 2.0, D: 1.0, F: 0.0 },
    },
  },
  unweighted: {
    labels: {
      A: '90-100',
      B: '80-89',
      C: '70-79',
      D: '60-69',
      F: '0-59',
    },
    classes: {
      '*': { A: 4.0, B: 3.0, C: 2.0, D: 1.0, F: 0.0 },
    },
  },
  unweightedSpecial: {
    labels: {
      'A+': '97-100',
      A: '93-96',
      'A-': '90-92',
      'B+': '87-89',
      B: '83-86',
      'B-': '80-82',
      'C+': '77-79',
      C: '73-76',
      'C-': '70-72',
      'D+': '67-69',
      D: '63-66',
      'D-': '60-62',
      F: '0-59',
    },
    classes: {
      '*': {
        'A+': 4.0,
        A: 4.0,
        'A-': 3.7,
        'B+': 3.3,
        B: 3.0,
        'B-': 2.7,
        'C+': 2.3,
        C: 2.0,
        'C-': 1.7,
        'D+': 1.3,
        D: 1.0,
        'D-': 0.7,
        F: 0.0,
      },
    },
  },
  cyFairWeighted: {
    labels: {
      A: '90-100',
      B: '80-89',
      'C+': '75-79',
      'C-': '70-74',
      F: '0-69',
    },
    classes: {
      K: { A: 7.0, B: 6.0, 'C+': 5.0, 'C-': 4.0, F: 0.0 },
      AP: { A: 7.0, B: 6.0, 'C+': 5.0, 'C-': 4.0, F: 0.0 },
      HORIZONS: { A: 7.0, B: 6.0, 'C+': 5.0, 'C-': 4.0, F: 0.0 },
      'On Level': { A: 6.0, B: 5.0, 'C+': 4.0, 'C-': 3.0, F: 0.0 },
      'Below Level': { A: 5.0, B: 4.0, 'C+': 3.0, 'C-': 2.0, F: 0.0 },
      'Life Skills': { A: 4.0, B: 3.0, 'C+': 2.0, 'C-': 1.0, F: 0.0 },
    },
  },
};

/**
 * The letter band a numeric grade falls in.
 *
 * Grades that fall outside every band — extra credit above the top bound (a 101
 * against an `A: '90-100'` band) or a negative — clamp to the nearest band
 * instead of returning null. Returning null here silently dropped the course
 * from the GPA entirely, which is far worse than rounding it into the top band.
 */
export function letterForGrade(
  num: number,
  labels: Record<string, string>
): string | null {
  if (!Number.isFinite(num)) return null;
  let highest: { letter: string; max: number } | null = null;
  let lowest: { letter: string; min: number } | null = null;
  for (const [letter, range] of Object.entries(labels)) {
    const [min, max] = range.split('-').map(Number);
    if (!Number.isFinite(min) || !Number.isFinite(max)) continue;
    if (num >= min && num <= max) return letter;
    if (!highest || max > highest.max) highest = { letter, max };
    if (!lowest || min < lowest.min) lowest = { letter, min };
  }
  if (highest && num > highest.max) return highest.letter;
  if (lowest && num < lowest.min) return lowest.letter;
  return null;
}

type GpaConfig = { labels: Record<string, string>; classes: Record<string, Record<string, number>> };

/** The weighted scales a user can pick. `custom` is edited by the user. */
export const GPA_SCALE_OPTIONS = [
  { id: 'katyWeighted', label: 'Katy ISD' },
  { id: 'cyFairWeighted', label: 'Cy-Fair ISD' },
  { id: 'custom', label: 'Custom' },
];

/** Starting point for a custom scale: a common Texas 5.0/4.0 split. */
export const DEFAULT_CUSTOM_SCALE: GpaConfig = {
  labels: { A: '90-100', B: '80-89', C: '70-79', D: '60-69', F: '0-59' },
  classes: {
    Advanced: { A: 5, B: 4, C: 3, D: 2, F: 0 },
    Regular: { A: 4, B: 3, C: 2, D: 1, F: 0 },
  },
};

/** The config behind a scale id, resolving `custom` from the user's settings. */
export function getGpaConfig(
  type: string,
  user?: { customGpaScale?: GpaConfig | null } | null
): GpaConfig | null {
  if (type === 'custom') {
    const custom = user?.customGpaScale;
    return custom && custom.classes && Object.keys(custom.classes).length ? custom : DEFAULT_CUSTOM_SCALE;
  }
  return GPA_CONFIGS[type] || null;
}

/** The weighted scale to use: the user's pick, else the one for their district. */
export function weightedScaleFor(user?: { gpaScale?: string; district?: string } | null): string {
  if (user?.gpaScale) return user.gpaScale;
  return user?.district?.toLowerCase().includes('cypress') ? 'cyFairWeighted' : 'katyWeighted';
}

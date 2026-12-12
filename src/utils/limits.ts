/**
 * The allowed range of every number in a project.
 *
 * The importer (utils/ProjectIO.ts) and the page (main.ts) both take their limits from here, so a design that the page
 * accepts can always be saved and loaded again. A limit changed here changes in both places.
 */
export interface Range {
  /** The value must be greater than this. */
  above?: number;
  /** The value must be at least this. */
  min?: number;
  /** The value must be at most this. */
  max?: number;
  /** The value must be a whole number. */
  integer?: boolean;
}

export const LIMITS = {
  /** Width, depth and height of the box, in mm. */
  dimension: { above: 0, max: 10000 },
  /** Frame, base and divider thickness, in mm. */
  thickness: { above: 0, max: 100 },
  kerf: { min: 0, max: 5 },
  fitClearance: { min: 0, max: 1 },
  /** Fingers per edge. */
  tabCount: { min: 1, max: 99, integer: true },
  /** Fixed finger width, in mm; 0 means automatic. */
  tabWidth: { min: 0, max: 1000 },
  /** Divider columns and rows. */
  compartmentCount: { min: 1, max: 50, integer: true },
  /** One typed compartment size, in mm. */
  compartmentSize: { above: 0, max: 10000 },
  /** How many compartment sizes can be typed for the columns, and for the rows. */
  compartmentSizes: 50,
  /** Divider height override, in mm; 0 means the full inside height. */
  dividerHeight: { min: 0, max: 10000 },
  lidHeight: { above: 0, max: 10000 },
  lidTolerance: { min: 0, max: 50 },
  /** Height of the engraved text, in mm. */
  labelSize: { above: 0, max: 500 },
  /** Characters in the engraved text. */
  labelTextLength: 200,
  /** Width or height of a custom sheet, in mm. */
  sheetSide: { above: 0, max: 100000 },
  sheetGap: { min: 0, max: 100 },
  /** Cutting and travel speed, in mm/s. */
  speed: { above: 0, max: 5000 },
  /** Placement orders tried by the layout search. */
  searchLayouts: { min: 1, max: 5000, integer: true },
} as const;

export type RangeProblem = 'whole' | 'low' | 'high';

/** What is wrong with a number, or null when it is inside its range. A value that is not a number counts as too low. */
export function rangeProblem(value: number, range: Range): RangeProblem | null {
  if (typeof value !== 'number' || !Number.isFinite(value)) return 'low';
  if (range.integer && !Number.isInteger(value)) return 'whole';
  if (range.above !== undefined && !(value > range.above)) return 'low';
  if (range.min !== undefined && value < range.min) return 'low';
  if (range.max !== undefined && value > range.max) return 'high';
  return null;
}

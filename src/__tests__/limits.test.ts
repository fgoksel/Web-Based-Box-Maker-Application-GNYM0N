import { describe, expect, it } from 'vitest';
import { defaultBoxParams, defaultSheetConfig, exportProject, importProject } from '../utils/ProjectIO';
import { LIMITS, rangeProblem, type Range } from '../utils/limits';

describe('rangeProblem', () => {
  it('accepts values inside the range, including the edges that are allowed', () => {
    expect(rangeProblem(5, { above: 0, max: 10 })).toBeNull();
    expect(rangeProblem(10, { above: 0, max: 10 })).toBeNull();
    expect(rangeProblem(0, { min: 0, max: 5 })).toBeNull();
    expect(rangeProblem(5, { min: 0, max: 5 })).toBeNull();
    expect(rangeProblem(3, { min: 1, integer: true })).toBeNull();
  });

  it('says what is wrong with a value outside the range', () => {
    expect(rangeProblem(0, { above: 0, max: 10 })).toBe('low');
    expect(rangeProblem(-1, { min: 0 })).toBe('low');
    expect(rangeProblem(10.5, { above: 0, max: 10 })).toBe('high');
    expect(rangeProblem(2.5, { min: 1, max: 5, integer: true })).toBe('whole');
  });

  it('treats a value that is not a number as too low', () => {
    expect(rangeProblem(NaN, { above: 0 })).toBe('low');
    expect(rangeProblem(Infinity, { min: 0 })).toBe('low');
    expect(rangeProblem(-Infinity, { min: 0 })).toBe('low');
  });
});

/**
 * A project that stays buildable whichever single value is changed: a big box (for the thickest material and the
 * longest lists) made of thin material (so that the smallest boxes still have room inside).
 */
function baseProject(): any {
  const params = defaultBoxParams();
  params.width = 2000;
  params.depth = 2000;
  params.height = 2000;
  params.material.frameThickness = 0.01;
  params.material.baseThickness = 0.01;
  params.material.dividerThickness = 0.01;
  return JSON.parse(exportProject(params, defaultSheetConfig()));
}

interface Field {
  name: string;
  range: Range;
  set: (project: any, value: number) => void;
}

const FIELDS: Field[] = [
  { name: 'width', range: LIMITS.dimension, set: (p, v) => { p.params.width = v; } },
  { name: 'depth', range: LIMITS.dimension, set: (p, v) => { p.params.depth = v; } },
  { name: 'height', range: LIMITS.dimension, set: (p, v) => { p.params.height = v; } },
  { name: 'frame thickness', range: LIMITS.thickness, set: (p, v) => { p.params.material.frameThickness = v; } },
  { name: 'base thickness', range: LIMITS.thickness, set: (p, v) => { p.params.material.baseThickness = v; } },
  { name: 'divider thickness', range: LIMITS.thickness, set: (p, v) => { p.params.material.dividerThickness = v; } },
  { name: 'kerf', range: LIMITS.kerf, set: (p, v) => { p.params.material.kerf = v; } },
  { name: 'fit clearance', range: LIMITS.fitClearance, set: (p, v) => { p.params.material.fitClearance = v; } },
  { name: 'tab count', range: LIMITS.tabCount, set: (p, v) => { p.params.joint.minTabCount = v; } },
  { name: 'finger width', range: LIMITS.tabWidth, set: (p, v) => { p.params.joint.tabWidthOverride = v; } },
  { name: 'divider columns', range: LIMITS.compartmentCount, set: (p, v) => { p.params.divider.columns = v; } },
  { name: 'divider rows', range: LIMITS.compartmentCount, set: (p, v) => { p.params.divider.rows = v; } },
  { name: 'one column width', range: LIMITS.compartmentSize, set: (p, v) => { p.params.divider.columnWidths = [v]; } },
  { name: 'one row depth', range: LIMITS.compartmentSize, set: (p, v) => { p.params.divider.rowDepths = [v]; } },
  { name: 'divider height', range: LIMITS.dividerHeight, set: (p, v) => { p.params.divider.heightOverride = v; } },
  { name: 'lid height', range: LIMITS.lidHeight, set: (p, v) => { p.params.lid.height = v; } },
  { name: 'lid tolerance', range: LIMITS.lidTolerance, set: (p, v) => { p.params.lid.tolerance = v; } },
  { name: 'label size', range: LIMITS.labelSize, set: (p, v) => { p.params.label.fontSize = v; } },
  { name: 'sheet width', range: LIMITS.sheetSide, set: (p, v) => { p.sheet.width = v; } },
  { name: 'sheet height', range: LIMITS.sheetSide, set: (p, v) => { p.sheet.height = v; } },
  { name: 'sheet gap', range: LIMITS.sheetGap, set: (p, v) => { p.sheet.gap = v; } },
  { name: 'cutting speed', range: LIMITS.speed, set: (p, v) => { p.sheet.cutting.cutSpeed = v; } },
  { name: 'travel speed', range: LIMITS.speed, set: (p, v) => { p.sheet.cutting.travelSpeed = v; } },
  { name: 'layouts to try', range: LIMITS.searchLayouts, set: (p, v) => { p.sheet.search.candidates = v; } },
];

/** Values on both sides of every edge of a range, and in the middle of it. */
function probes(range: Range): number[] {
  const out = new Set<number>();
  const low = range.above ?? range.min ?? 0;
  const high = range.max ?? low + 100;
  out.add(low); // the edge: allowed for "min", not for "above"
  out.add(low - 1);
  out.add(low + (range.above !== undefined ? 1 : 0.5));
  out.add(Math.floor((low + high) / 2));
  out.add(high);
  out.add(high + 1);
  out.add(high + 0.5);
  if (range.integer) out.add(Math.floor((low + high) / 2) + 0.5);
  return [...out].filter(v => Number.isFinite(v));
}

describe('the page and the importer agree on every limit', () => {
  for (const field of FIELDS) {
    it(`${field.name}: ${JSON.stringify(field.range)}`, () => {
      for (const value of probes(field.range)) {
        const project = baseProject();
        field.set(project, value);
        const imported = importProject(JSON.stringify(project));
        const accepted = rangeProblem(value, field.range) === null;
        expect(imported.success, `${field.name} = ${value}: ${imported.validation.errors.join('; ')}`).toBe(accepted);
      }
    });
  }

  it('a value that is not a number is refused by both', () => {
    const project = baseProject();
    project.params.material.kerf = null;
    expect(importProject(JSON.stringify(project)).success).toBe(false);
    expect(rangeProblem(NaN, LIMITS.kerf)).toBe('low');
  });

  it('the lists of compartment sizes can hold the same number of sizes', () => {
    for (const n of [LIMITS.compartmentSizes, LIMITS.compartmentSizes + 1]) {
      const project = baseProject();
      project.params.divider.columnWidths = Array.from({ length: n }, () => 10);
      expect(importProject(JSON.stringify(project)).success).toBe(n <= LIMITS.compartmentSizes);
    }
  });

  it('the longest label text is the same too', () => {
    for (const n of [LIMITS.labelTextLength, LIMITS.labelTextLength + 1]) {
      const project = baseProject();
      project.params.label.text = 'x'.repeat(n);
      expect(importProject(JSON.stringify(project)).success).toBe(n <= LIMITS.labelTextLength);
    }
  });
});

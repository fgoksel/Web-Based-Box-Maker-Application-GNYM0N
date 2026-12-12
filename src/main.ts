import { buildBoxGeometry } from './geometry/GeometryEngine';
import { applyJointToPanel } from './geometry/JointEngine';
import { layoutCompartments, parseSizeList } from './geometry/compartments';
import { labelIssue } from './geometry/label';
import { LIMITS, rangeProblem, type Range } from './utils/limits';
import { BoxRenderer } from './rendering/BoxRenderer';
import type { BoxParams, BoxGeometry, CommonLineConfig, CuttingConfig, LayoutSearchConfig, Panel, SheetConfig, SheetLayout } from './models/types';
import {
  defaultBoxParams,
  defaultSheetConfig,
  exportProject,
  importProject,
  downloadJSON,
} from './utils/ProjectIO';
import {
  packPanels,
  packPanelsByThickness,
  renderGroupedSheetPreview,
  renderSheetPreview,
  SHEET_SIZES,
  type GroupedSheetLayout,
} from './svg/BinPacker';
import { PACKING_LABELS } from './svg/packers';
import { downloadSVG, generateGroupedSVG, generateSVG, layoutsCutStats, layoutsSharedLength } from './svg/SvgEngine';

type ViewMode = '3d' | 'flat';

/** Safe typed lookup for required DOM elements. */
function el<T extends HTMLElement>(id: string): T {
  const out = document.getElementById(id);
  if (!out) throw new Error(`Missing element #${id}`);
  return out as T;
}

function num(id: string): number {
  const v = (el<HTMLInputElement>(id).value ?? '').trim();
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
}

function setText(id: string, text: string): void {
  el<HTMLElement>(id).textContent = text;
}

function setValidMessage(msg: string, kind: 'error' | 'ok' | 'info' = 'info'): void {
  const box = el<HTMLElement>('validMsg');
  box.textContent = msg;
  box.setAttribute('data-kind', kind);
}

function toast(message: string, kind: 'ok' | 'err' | 'info' = 'info', timeoutMs = 2200): void {
  const host = el<HTMLDivElement>('toast');
  const item = document.createElement('div');
  item.className = `toast-item ${kind}`;
  item.textContent = message;
  host.appendChild(item);
  setTimeout(() => item.remove(), timeoutMs);
}

function setActionEnabled(id: string, enabled: boolean): void {
  el<HTMLButtonElement>(id).disabled = !enabled;
}

function toggleOn(offEl: HTMLElement, on: boolean): void {
  offEl.classList.toggle('on', on);
  // The row is the switch for the keyboard and for screen readers.
  offEl.closest('.toggle-row')?.setAttribute('aria-checked', String(on));
}

function markFieldValid(id: string, valid: boolean): void {
  const field = el<HTMLElement>(id);
  field.classList.toggle('invalid-field', !valid);
  field.setAttribute('aria-invalid', String(!valid));
}

/**
 * Checks one number against its range, marks the field, and adds the message that fits what is wrong.
 * The ranges are the ones the importer uses, so what passes here can be saved and loaded again.
 */
function checkField(
  errors: string[],
  id: string,
  value: number,
  range: Range,
  messages: { low: string; high: string },
): void {
  const problem = rangeProblem(value, range);
  markFieldValid(id, problem === null);
  if (problem) errors.push(problem === 'high' ? messages.high : messages.low);
}

interface UIValidationResult {
  valid: boolean;
  params: BoxParams | null;
  errors: string[];
}

let currentParams: BoxParams | null = null;
let currentGeometry: BoxGeometry | null = null;
let currentLayout: SheetLayout | null = null;
let currentGroupedLayouts: GroupedSheetLayout[] | null = null;
let currentThicknessView = '__all__';

let highlightSeq: number | null = null;
let viewMode: ViewMode = '3d';

let boxRenderer: BoxRenderer | null = null;

type StatusTone = 'ready' | 'processing' | 'error';

function setStatusTone(tone: StatusTone): void {
  el<HTMLElement>('stDot').setAttribute('data-state', tone);
}

function setEmptyStateVisible(visible: boolean): void {
  el<HTMLElement>('viewportEmptyState').style.display = visible ? 'flex' : 'none';
}

/**
 * Unified user feedback helper used by workflow actions.
 * - status bar is always updated
 * - validation area is updated when `validKind` is provided
 * - optional toast for short-lived confirmation
 */
function notifyUser(opts: {
  status: string;
  dims?: string;
  validKind?: 'error' | 'ok' | 'info';
  toastKind?: 'ok' | 'err' | 'info';
  toastMessage?: string;
  tone?: StatusTone;
}): void {
  showStatus(opts.status, opts.dims);
  if (opts.validKind) setValidMessage(opts.status, opts.validKind);
  if (opts.toastKind && opts.toastMessage) toast(opts.toastMessage, opts.toastKind);
  if (opts.tone) setStatusTone(opts.tone);
}

function readBoxParamsFromUI(): BoxParams {
  const params = defaultBoxParams();

  params.width = num('bW');
  params.depth = num('bD');
  params.height = num('bH');

  params.material.frameThickness = num('tF');
  params.material.baseThickness = num('tB');
  params.material.dividerThickness = num('tD');
  params.material.kerf = Number(el<HTMLInputElement>('kerf').value);
  params.material.fitClearance = Number(el<HTMLInputElement>('fitC').value);

  params.joint.style = (el<HTMLSelectElement>('tabStyle').value as BoxParams['joint']['style']);
  params.joint.minTabCount = num('tabN');
  params.joint.tabWidthOverride = Number(el<HTMLInputElement>('tabW').value);

  const lidEnabled = el<HTMLElement>('togLid').classList.contains('on');
  params.lid.enabled = lidEnabled;
  params.lid.height = num('lidH');
  params.lid.tolerance = Number(el<HTMLInputElement>('lidTol').value);

  const divEnabled = el<HTMLElement>('togDiv').classList.contains('on');
  params.divider.enabled = divEnabled;
  params.divider.columns = num('dCols');
  params.divider.rows = num('dRows');
  params.divider.heightOverride = num('dH');
  // The typed sizes only matter while the dividers are on, so they are not checked or saved otherwise.
  params.divider.columnWidths = divEnabled ? parseSizeList(el<HTMLInputElement>('dColW').value) : [];
  params.divider.rowDepths = divEnabled ? parseSizeList(el<HTMLInputElement>('dRowD').value) : [];

  params.label.enabled = el<HTMLElement>('togLabel').classList.contains('on');
  params.label.text = el<HTMLInputElement>('lblText').value;
  params.label.face = el<HTMLSelectElement>('lblFace').value as BoxParams['label']['face'];
  params.label.fontSize = Number(el<HTMLInputElement>('lblSize').value);

  return params;
}

function validateParams(params: BoxParams): UIValidationResult {
  const errors: string[] = [];

  const sizeFields: Array<[number, string, string, Range]> = [
    [params.width, 'Width', 'bW', LIMITS.dimension],
    [params.depth, 'Depth', 'bD', LIMITS.dimension],
    [params.height, 'Height', 'bH', LIMITS.dimension],
    [params.material.frameThickness, 'Frame thickness', 'tF', LIMITS.thickness],
    [params.material.baseThickness, 'Base thickness', 'tB', LIMITS.thickness],
    [params.material.dividerThickness, 'Divider thickness', 'tD', LIMITS.thickness],
  ];
  for (const [val, name, id, range] of sizeFields) {
    checkField(errors, id, val, range, {
      low: `${name} must be greater than 0`,
      high: `${name} must be at most ${range.max} mm`,
    });
  }

  checkField(errors, 'kerf', params.material.kerf, LIMITS.kerf, {
    low: 'Kerf must be 0 or greater',
    high: `Kerf must be at most ${LIMITS.kerf.max} mm`,
  });

  const fitMessage = `Fit clearance must be between ${LIMITS.fitClearance.min} and ${LIMITS.fitClearance.max} mm`;
  checkField(errors, 'fitC', params.material.fitClearance, LIMITS.fitClearance, { low: fitMessage, high: fitMessage });

  checkField(errors, 'tabN', params.joint.minTabCount, LIMITS.tabCount, {
    low: 'Min tab count must be an integer >= 1',
    high: `Min tab count must be at most ${LIMITS.tabCount.max}`,
  });

  checkField(errors, 'tabW', params.joint.tabWidthOverride, LIMITS.tabWidth, {
    low: 'Finger width must be 0 (automatic) or greater',
    high: `Finger width must be at most ${LIMITS.tabWidth.max} mm`,
  });

  checkField(errors, 'dCols', params.divider.columns, LIMITS.compartmentCount, {
    low: 'Divider columns must be an integer >= 1',
    high: `Divider columns must be at most ${LIMITS.compartmentCount.max}`,
  });
  checkField(errors, 'dRows', params.divider.rows, LIMITS.compartmentCount, {
    low: 'Divider rows must be an integer >= 1',
    high: `Divider rows must be at most ${LIMITS.compartmentCount.max}`,
  });

  checkField(errors, 'dH', params.divider.heightOverride, LIMITS.dividerHeight, {
    low: 'Divider height override must be >= 0',
    high: `Divider height override must be at most ${LIMITS.dividerHeight.max} mm`,
  });

  checkField(errors, 'lidH', params.lid.height, LIMITS.lidHeight, {
    low: 'Lid height must be greater than 0',
    high: `Lid height must be at most ${LIMITS.lidHeight.max} mm`,
  });
  checkField(errors, 'lidTol', params.lid.tolerance, LIMITS.lidTolerance, {
    low: 'Lid tolerance must be >= 0',
    high: `Lid tolerance must be at most ${LIMITS.lidTolerance.max} mm`,
  });

  const iW = params.width - 2 * params.material.frameThickness;
  const iD = params.depth - 2 * params.material.frameThickness;
  const iH = params.height - params.material.baseThickness;
  if (iW <= 0) errors.push('Width is too small for current frame thickness');
  if (iD <= 0) errors.push('Depth is too small for current frame thickness');
  if (iH <= 0) errors.push('Height is too small for current base thickness');

  if (params.lid.enabled) {
    if (params.lid.height <= params.material.baseThickness) {
      errors.push('Lid height must be greater than base thickness');
    }
  }

  if (params.divider.enabled && iW > 0 && iD > 0) {
    const tD = params.material.dividerThickness;
    const cols = params.divider.columns;
    const rows = params.divider.rows;
    const dH = params.divider.heightOverride > 0 ? params.divider.heightOverride : iH;

    if (dH <= 0 || dH > iH) {
      errors.push('Divider height must be > 0 and <= internal height');
    }
    const colLayout = layoutCompartments(iW, tD, cols, params.divider.columnWidths, 'width');
    const rowLayout = layoutCompartments(iD, tD, rows, params.divider.rowDepths, 'depth');
    markFieldValid('dColW', !params.divider.columnWidths.length || !colLayout.error);
    markFieldValid('dRowD', !params.divider.rowDepths.length || !rowLayout.error);
    if (colLayout.error) errors.push(`Columns: ${colLayout.error}`);
    if (rowLayout.error) errors.push(`Rows: ${rowLayout.error}`);
    for (const [list, id, name] of [
      [params.divider.columnWidths, 'dColW', 'column widths'],
      [params.divider.rowDepths, 'dRowD', 'row depths'],
    ] as const) {
      if (list.length > LIMITS.compartmentSizes) {
        markFieldValid(id, false);
        errors.push(`At most ${LIMITS.compartmentSizes} ${name} can be typed`);
      } else if (list.some(v => rangeProblem(v, LIMITS.compartmentSize) === 'high')) {
        markFieldValid(id, false);
        errors.push(`Each of the ${name} must be at most ${LIMITS.compartmentSize.max} mm`);
      }
    }
  }

  const issue = errors.length === 0 ? labelIssue(params) : null;
  const sizeTooBig = params.label.enabled && rangeProblem(params.label.fontSize, LIMITS.labelSize) === 'high';
  markFieldValid('lblText', issue?.field !== 'text');
  markFieldValid('lblSize', issue?.field !== 'size' && !sizeTooBig);
  markFieldValid('lblFace', issue?.field !== 'face');
  if (issue) errors.push(issue.message);
  else if (sizeTooBig) errors.push(`Label size must be at most ${LIMITS.labelSize.max} mm`);

  return { valid: errors.length === 0, params: errors.length ? null : params, errors };
}

/** Shows the compartment sizes that the current divider settings give. */
function updateDividerInfo(params: BoxParams): void {
  const info = el<HTMLElement>('divInfo');
  const { frameThickness: tF, baseThickness: tB, dividerThickness: tD } = params.material;
  const iW = params.width - 2 * tF;
  const iD = params.depth - 2 * tF;
  const d = params.divider;

  el<HTMLInputElement>('dCols').disabled = d.columnWidths.length > 0;
  el<HTMLInputElement>('dRows').disabled = d.rowDepths.length > 0;

  if (!d.enabled || iW <= 0 || iD <= 0 || params.height - tB <= 0) {
    info.textContent = '';
    return;
  }
  const cols = layoutCompartments(iW, tD, d.columns, d.columnWidths, 'width');
  const rows = layoutCompartments(iD, tD, d.rows, d.rowDepths, 'depth');
  const fmt = (xs: number[]) => xs.map(x => (Number.isFinite(x) ? x.toFixed(1) : '?')).join(' | ');
  info.textContent = `Compartments (mm)\nwidths: ${fmt(cols.sizes)}\ndepths: ${fmt(rows.sizes)}`;
}

/** Sets the box width and depth so the typed compartment sizes fit exactly. */
function fitBoxToCompartments(): void {
  const params = readBoxParamsFromUI();
  const { frameThickness: tF, dividerThickness: tD } = params.material;
  const widths = params.divider.columnWidths;
  const depths = params.divider.rowDepths;
  if (!widths.length && !depths.length) {
    toast('Enter column widths or row depths first', 'info');
    return;
  }
  const total = (xs: number[]) => xs.reduce((a, b) => a + b, 0) + tD * (xs.length - 1);
  if (widths.length && widths.every(Number.isFinite)) {
    el<HTMLInputElement>('bW').value = String(Math.round((total(widths) + 2 * tF) * 1000) / 1000);
  }
  if (depths.length && depths.every(Number.isFinite)) {
    el<HTMLInputElement>('bD').value = String(Math.round((total(depths) + 2 * tF) * 1000) / 1000);
  }
  refreshValidation();
  scheduleLiveUpdate('model');
}

function validateSheetUI(): string[] {
  const errors: string[] = [];
  const read = (id: string) => Number(el<HTMLInputElement>(id).value);

  checkField(errors, 'shGap', read('shGap'), LIMITS.sheetGap, {
    low: 'Sheet gap must be 0 or greater',
    high: `Sheet gap must be at most ${LIMITS.sheetGap.max} mm`,
  });

  for (const [id, name] of [['cutSpd', 'Cutting speed'], ['trvSpd', 'Travel speed']] as const) {
    checkField(errors, id, read(id), LIMITS.speed, {
      low: `${name} must be greater than 0`,
      high: `${name} must be at most ${LIMITS.speed.max} mm/s`,
    });
  }

  const searchMessage = `Layouts to try must be a whole number from ${LIMITS.searchLayouts.min} to ${LIMITS.searchLayouts.max}`;
  checkField(errors, 'srchN', read('srchN'), LIMITS.searchLayouts, { low: searchMessage, high: searchMessage });

  const custom = el<HTMLSelectElement>('shSz').value === 'custom';
  for (const [id, name] of [['shW', 'Sheet width'], ['shH', 'Sheet height']] as const) {
    if (custom) {
      checkField(errors, id, read(id), LIMITS.sheetSide, {
        low: `${name} must be greater than 0`,
        high: `${name} must be at most ${LIMITS.sheetSide.max} mm`,
      });
    } else {
      markFieldValid(id, true);
    }
  }
  return errors;
}

/** Re-checks the inputs while typing: shows problems straight away and clears them once fixed. */
function refreshValidation(): UIValidationResult {
  const result = validateUI(false);
  const box = el<HTMLElement>('validMsg');
  if (!result.valid) setValidMessage(result.errors.join('\n'), 'error');
  else if (box.getAttribute('data-kind') === 'error') setValidMessage('Inputs look valid', 'ok');
  return result;
}

function validateUI(showMessage = true): UIValidationResult {
  const params = readBoxParamsFromUI();
  const boxResult = validateParams(params);
  updateDividerInfo(params);
  el<HTMLButtonElement>('btnTightGap').textContent = `Tight spacing (${suggestedGap(params.material.kerf)} mm)`;
  const sheetErrors = validateSheetUI();
  const errors = [...boxResult.errors, ...sheetErrors];
  const result: UIValidationResult = {
    valid: errors.length === 0,
    params: errors.length === 0 ? boxResult.params : null,
    errors,
  };

  if (showMessage) {
    if (result.valid) setValidMessage('Inputs look valid', 'ok');
    else setValidMessage(result.errors.join('\n'), 'error');
  }

  setActionEnabled('btnGenerate', result.valid);
  setActionEnabled('btnPack', result.valid && !!currentGeometry);
  setActionEnabled('btnSVG', result.valid && (!!currentLayout || !!currentGroupedLayouts));
  setActionEnabled('btnExport', result.valid);

  return result;
}

function readCuttingFromUI(): CuttingConfig {
  return {
    optimise: el<HTMLElement>('togOpt').classList.contains('on'),
    cutSpeed: Number(el<HTMLInputElement>('cutSpd').value),
    travelSpeed: Number(el<HTMLInputElement>('trvSpd').value),
  };
}

function readSearchFromUI(): LayoutSearchConfig {
  return {
    enabled: el<HTMLElement>('togSearch').classList.contains('on'),
    candidates: Number(el<HTMLInputElement>('srchN').value),
  };
}

function readCommonLineFromUI(): CommonLineConfig {
  return { enabled: el<HTMLElement>('togCommon').classList.contains('on') };
}

function readSheetFromUI(): SheetConfig {
  const config = defaultSheetConfig();
  config.gap = num('shGap');

  const size = el<HTMLSelectElement>('shSz').value;
  config.size = size as SheetConfig['size'];
  config.algorithm = el<HTMLSelectElement>('shAlg').value as SheetConfig['algorithm'];
  config.cutting = readCuttingFromUI();
  config.search = readSearchFromUI();
  config.commonLine = readCommonLineFromUI();

  if (config.size === 'custom') {
    config.width = Number(el<HTMLInputElement>('shW').value);
    config.height = Number(el<HTMLInputElement>('shH').value);
  } else if (SHEET_SIZES[size]) {
    const [w, h] = SHEET_SIZES[size];
    config.width = w;
    config.height = h;
  }

  return config;
}

function setView(mode: ViewMode): void {
  viewMode = mode;
  const c3d = el<HTMLCanvasElement>('c3d');
  const cFlat = el<HTMLCanvasElement>('cFlat');
  const v3dBtn = el<HTMLButtonElement>('v3dBtn');
  const vFlatBtn = el<HTMLButtonElement>('vFlatBtn');

  if (mode === '3d') {
    c3d.style.display = 'block';
    cFlat.style.display = 'none';
    v3dBtn.classList.add('active');
    vFlatBtn.classList.remove('active');
    v3dBtn.setAttribute('aria-pressed', 'true');
    vFlatBtn.setAttribute('aria-pressed', 'false');
    if (boxRenderer) boxRenderer.paused = false;
  } else {
    c3d.style.display = 'none';
    cFlat.style.display = 'block';
    v3dBtn.classList.remove('active');
    vFlatBtn.classList.add('active');
    v3dBtn.setAttribute('aria-pressed', 'false');
    vFlatBtn.setAttribute('aria-pressed', 'true');
    if (boxRenderer) boxRenderer.paused = true;

    renderCurrentFlatPreview();
  }
}

function getVisibleGroupedLayouts(): GroupedSheetLayout[] {
  if (!currentGroupedLayouts) return [];
  if (currentThicknessView === '__all__') return currentGroupedLayouts;
  return currentGroupedLayouts.filter(g => g.key === currentThicknessView);
}

function renderCurrentFlatPreview(): void {
  if (viewMode !== 'flat') return;
  const flat = el<HTMLCanvasElement>('cFlat');
  if (currentGroupedLayouts) {
    renderGroupedSheetPreview(flat, getVisibleGroupedLayouts(), highlightSeq ?? -1);
  } else if (currentLayout) {
    renderSheetPreview(flat, currentLayout, highlightSeq ?? -1);
  }
}

function refreshThicknessSelector(): void {
  const wrap = el<HTMLElement>('thicknessSelWrap');
  const sel = el<HTMLSelectElement>('thicknessSel');
  const stats = el<HTMLElement>('thicknessStats');

  if (!currentGroupedLayouts || currentGroupedLayouts.length <= 1) {
    wrap.style.display = 'none';
    sel.innerHTML = '';
    stats.textContent = '';
    currentThicknessView = '__all__';
    return;
  }

  wrap.style.display = 'block';
  const totalParts = currentGroupedLayouts.reduce(
    (sum, g) => sum + g.layout.placed.filter(p => !p.overflow).length,
    0,
  );
  const avgEff = currentGroupedLayouts.reduce((sum, g) => sum + g.layout.efficiency, 0) / currentGroupedLayouts.length;

  const opts = [
    `<option value="__all__">All thicknesses</option>`,
    ...currentGroupedLayouts.map((g) => {
      const count = g.layout.placed.filter(p => !p.overflow).length;
      const eff = (g.layout.efficiency * 100).toFixed(1);
      return `<option value="${g.key}">${g.label} — ${count} parts | ${eff}%</option>`;
    }),
  ];
  sel.innerHTML = opts.join('');
  sel.value = currentThicknessView;
  if (currentThicknessView === '__all__') {
    stats.textContent = `All groups: ${currentGroupedLayouts.length} | ${totalParts} parts | Avg efficiency ${(
      avgEff * 100
    ).toFixed(1)}%`;
  } else {
    const g = currentGroupedLayouts.find(x => x.key === currentThicknessView);
    if (!g) {
      stats.textContent = '';
      return;
    }
    const count = g.layout.placed.filter(p => !p.overflow).length;
    stats.textContent = `${g.label}: ${count} parts | ${(g.layout.efficiency * 100).toFixed(1)}%`;
  }
}

/** Says what the layout search did, or that it is off. */
function showSearchInfo(layouts: SheetLayout[]): void {
  const reports = layouts.flatMap(l => (l.search ? [l.search] : []));
  if (!reports.length) {
    setText('searchInfo', 'Search is off');
    return;
  }
  const orders = reports.reduce((n, r) => n + r.orders, 0);
  const ms = reports.reduce((n, r) => n + r.milliseconds, 0);
  const methods = [...new Set(reports.map(r => PACKING_LABELS[r.algorithm]))].join(', ');
  const early = reports.some(r => r.stoppedEarly) ? ' (stopped at the time limit)' : '';
  setText('searchInfo', `Tried ${orders} orders in ${ms} ms; best: ${methods}${early}`);
}

function updateSummary(geometry: BoxGeometry, layout: SheetLayout | null): void {
  setText('sExt', `${currentParams?.width ?? '-'} × ${currentParams?.depth ?? '-'} × ${currentParams?.height ?? '-'}`);
  setText('sInt', `${geometry.internalWidth.toFixed(1)} × ${geometry.internalDepth.toFixed(1)} × ${geometry.internalHeight.toFixed(1)}`);
  setText('sParts', String(geometry.panels.length));
  setText('sArea', `${geometry.totalMaterialArea.toFixed(1)} mm²`);
  setText('sEff', layout ? `${(layout.efficiency * 100).toFixed(1)}%` : '—');
}

function formatDuration(seconds: number): string {
  if (seconds < 60) return `${seconds.toFixed(1)} s`;
  const whole = Math.round(seconds);
  return `${Math.floor(whole / 60)} min ${String(whole % 60).padStart(2, '0')} s`;
}

/** The sheets that are currently packed, whether as one layout or grouped by thickness. */
function currentSheets(): SheetLayout[] {
  if (currentGroupedLayouts) return currentGroupedLayouts.map(g => g.layout);
  return currentLayout ? [currentLayout] : [];
}

/** Shows the cutting length, the travel with and without the ordering, and the estimated time. */
function updateCuttingSummary(): void {
  const sheets = currentSheets();
  const settings = readCuttingFromUI();
  if (!sheets.length || !currentParams || !(settings.cutSpeed > 0) || !(settings.travelSpeed > 0)) {
    for (const id of ['sCut', 'sTrvL', 'sTrvO', 'sTime', 'sSaved', 'sShared']) setText(id, '\u2014');
    return;
  }

  const s = layoutsCutStats(sheets, currentParams, settings);
  const saved = s.totalSecondsListed - s.totalSecondsOptimised;
  const travelCut = s.travelListed > 0 ? (1 - s.travelOptimised / s.travelListed) * 100 : 0;
  setText('sCut', `${Math.round(s.cutLength)} mm`);
  setText('sTrvL', `${Math.round(s.travelListed)} mm`);
  setText('sTrvO', `${Math.round(s.travelOptimised)} mm (${travelCut > 0 ? '-' : ''}${travelCut.toFixed(0)}%)`);
  setText('sTime', formatDuration(settings.optimise ? s.totalSecondsOptimised : s.totalSecondsListed));
  setText('sSaved', `${formatDuration(Math.max(0, saved))} (${(s.totalSecondsListed > 0 ? (saved / s.totalSecondsListed) * 100 : 0).toFixed(1)}%)`);
  const { shared, total } = layoutsSharedLength(sheets, currentParams);
  setText('sShared', shared > 0 ? `${Math.round(shared)} mm (${((shared / total) * 100).toFixed(1)}%)` : '0 mm');
}

/** Says whether common-line cutting is on and what the parts are spaced by. */
function showCommonInfo(layouts: SheetLayout[]): void {
  const on = layouts.length > 0 && layouts.every(l => l.config.commonLine?.enabled);
  if (!on) {
    setText('commonInfo', 'Common-line cutting is off');
    return;
  }
  const spacing = layouts[0].spacing ?? 0;
  setText('commonInfo', spacing > 0
    ? `Parts are ${spacing.toFixed(2)} mm apart so their cuts meet; Gap is the sheet margin`
    : 'The fit clearance is too large for cuts to meet, so nothing is shared');
}

/** The gap that "Tight spacing" sets: 2 x the kerf, but at least 1 mm so a thin web of material stays between parts. */
function suggestedGap(kerf: number): number {
  return Math.max(1, Math.round(2 * (Number.isFinite(kerf) ? kerf : 0) * 10) / 10);
}

function renderPartsList(panels: Panel[]): void {
  const wrap = el<HTMLDivElement>('partsList');
  wrap.innerHTML = '';

  if (!panels.length) {
    wrap.innerHTML = `<div class="empty-msg">Generate a box to see parts</div>`;
    return;
  }

  for (const p of panels) {
    const row = document.createElement('div');
    row.className = 'part-row';
    if (highlightSeq === p.sequenceNumber) row.classList.add('selected');
    row.tabIndex = 0;
    row.dataset.seq = String(p.sequenceNumber);

    const badge = document.createElement('div');
    badge.className = 'part-badge';
    badge.textContent = String(p.sequenceNumber);

    const main = document.createElement('div');
    main.className = 'part-main';

    const name = document.createElement('div');
    name.className = 'part-name';
    name.textContent = p.name;

    const meta = document.createElement('div');
    meta.className = 'part-meta';
    meta.innerHTML = `
      <span class="tag"><span class="dot ${p.group}"></span>${p.group.toUpperCase()}</span>
      <span class="tag">${p.panelWidth.toFixed(1)}×${p.panelHeight.toFixed(1)} mm</span>
      <span class="tag">t=${p.thickness.toFixed(2)} mm</span>
    `;

    main.appendChild(name);
    main.appendChild(meta);
    row.appendChild(badge);
    row.appendChild(main);

    const onPick = () => {
      highlightSeq = p.sequenceNumber;
      boxRenderer?.highlightPanel(p.sequenceNumber);
      renderPartsList(panels);
      renderCurrentFlatPreview();
    };
    row.addEventListener('click', onPick);
    row.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        onPick();
      }
    });

    wrap.appendChild(row);
  }
}

/** Updates bottom status line text. */
function showStatus(text: string, dims?: string): void {
  setText('stText', text);
  if (dims) setText('stDims', dims);
}

function regenerate3D(): void {
  setStatusTone('processing');
  const validation = validateUI(true);
  if (!validation.valid || !validation.params) {
    setStatusTone('error');
    throw new Error('Please fix validation errors before generating');
  }
  const params = validation.params;
  currentParams = params;

  const geometry = buildBoxGeometry(params);
  geometry.panels.forEach(p => applyJointToPanel(p, params.joint));
  currentGeometry = geometry;

  boxRenderer?.loadGeometry(geometry);
  setEmptyStateVisible(false);

  updateSummary(geometry, null);
  renderPartsList(geometry.panels);
  showStatus('Generated — click Run Bin Packing');
  setValidMessage('Geometry generated successfully', 'ok');

  currentLayout = null;
  currentGroupedLayouts = null;
  currentThicknessView = '__all__';
  refreshThicknessSelector();
  setActionEnabled('btnPack', true);
  // Enable SVG export only after packing has produced a layout.
  setActionEnabled('btnSVG', false);
  setStatusTone('ready');
}

function separateByThicknessEnabled(): boolean {
  return el<HTMLElement>('togSepMat').classList.contains('on');
}

function runPacking(): void {
  setStatusTone('processing');
  const validation = validateUI(true);
  if (!validation.valid) {
    setStatusTone('error');
    return;
  }

  if (!currentGeometry || !currentParams) {
    setValidMessage('Generate geometry first', 'error');
    setStatusTone('error');
    return;
  }

  const sheet = readSheetFromUI();

  if (separateByThicknessEnabled()) {
    const grouped = packPanelsByThickness(currentGeometry.panels, sheet, currentGeometry.params.material);
    currentGroupedLayouts = grouped;
    currentLayout = null;
    currentThicknessView = '__all__';
    refreshThicknessSelector();
    renderCurrentFlatPreview();
    notifyUser({ status: 'Packed (grouped by thickness) — SVG export is ready', dims: `Groups: ${grouped.length}` });
    // Use worst overflow state as message
    const anyOverflow = grouped.some(g => g.layout.placed.some(p => p.overflow));
    setValidMessage(anyOverflow ? 'Some panels overflow: increase sheet size or gap' : 'All panels fit on the sheet', anyOverflow ? 'info' : 'ok');
    setActionEnabled('btnSVG', true);
    setStatusTone(anyOverflow ? 'processing' : 'ready');
    updateCuttingSummary();
    showSearchInfo(grouped.map(g => g.layout));
    showCommonInfo(grouped.map(g => g.layout));
    return;
  }

  const layout = packPanels(currentGeometry.panels, sheet, currentGeometry.params.material);
  currentLayout = layout;
  currentGroupedLayouts = null;
  currentThicknessView = '__all__';
  refreshThicknessSelector();

  renderCurrentFlatPreview();

  updateSummary(currentGeometry, layout);
  notifyUser({ status: 'Packed — SVG export is ready', dims: `Sheets: ${layout.sheetsRequired}` });
  if (layout.placed.some(p => p.overflow)) {
    setValidMessage('Some panels overflow: increase sheet size or gap', 'info');
    setStatusTone('processing');
  } else {
    setValidMessage('All panels fit on the sheet', 'ok');
    setStatusTone('ready');
  }
  setActionEnabled('btnSVG', true);
  updateCuttingSummary();
  showSearchInfo([layout]);
  showCommonInfo([layout]);
}

function doExportSVG(): void {
  if ((!currentLayout && !currentGroupedLayouts) || !currentParams) {
    setValidMessage('Run bin packing first', 'error');
    setStatusTone('error');
    return;
  }

  // The cutting settings may have been changed since packing, so the export uses the ones on screen.
  const cutting = readCuttingFromUI();
  const withCutting = (layout: SheetLayout): SheetLayout => ({ ...layout, config: { ...layout.config, cutting } });
  const svg = currentGroupedLayouts
    ? generateGroupedSVG(currentGroupedLayouts.map(g => ({ ...g, layout: withCutting(g.layout) })), currentParams)
    : generateSVG(withCutting(currentLayout!), currentParams);
  downloadSVG(svg);
  const parts = currentGroupedLayouts
    ? currentGroupedLayouts.reduce((s, g) => s + g.layout.placed.length, 0)
    : currentLayout!.placed.length;
  notifyUser({
    status: 'SVG downloaded',
    dims: `Parts: ${parts}`,
    toastKind: 'ok',
    toastMessage: 'SVG exported',
    tone: 'ready',
  });
}

function doExportProjectJSON(): void {
  const validation = validateUI(true);
  if (!validation.valid || !validation.params) {
    setStatusTone('error');
    return;
  }

  // The file holds what is on screen, so the box does not have to be generated first. The cutting speeds and the
  // cut order do not trigger a new packing, and with automatic update off nothing else does either, so values kept
  // from the last packing would be stale.
  const json = exportProject(validation.params, readSheetFromUI());
  downloadJSON(json);
  notifyUser({
    status: 'Project JSON downloaded',
    toastKind: 'ok',
    toastMessage: 'Project JSON exported',
    tone: 'ready',
  });
}

function syncCustomSheet(): void {
  el<HTMLElement>('customSheetSub').classList.toggle('open', el<HTMLSelectElement>('shSz').value === 'custom');
}

let liveTimer: number | undefined;
let livePending: 'model' | 'sheet' | null = null;

/**
 * Rebuilds the model (or just the sheet layout) shortly after a value changes, so typing
 * "125" does not rebuild three times. Only runs once a box has been generated.
 */
function scheduleLiveUpdate(kind: 'model' | 'sheet'): void {
  if (!el<HTMLElement>('togLive').classList.contains('on') || !currentGeometry) return;
  livePending = livePending === 'model' ? 'model' : kind;
  window.clearTimeout(liveTimer);
  liveTimer = window.setTimeout(runLiveUpdate, 350);
}

function runLiveUpdate(): void {
  const kind = livePending;
  livePending = null;
  if (!kind || !currentGeometry) return;
  if (!validateUI(false).valid) return;

  const hadLayout = !!(currentLayout || currentGroupedLayouts);
  try {
    if (kind === 'model') {
      regenerate3D();
      if (hadLayout) runPacking();
    } else if (hadLayout) {
      runPacking();
    }
  } catch (e) {
    setValidMessage((e as Error).message, 'error');
  }
}

function applyProjectToUI(project: { params: BoxParams; sheet: SheetConfig }): void {
  const p = project.params;
  const sheet = project.sheet;

  el<HTMLInputElement>('bW').value = String(p.width);
  el<HTMLInputElement>('bD').value = String(p.depth);
  el<HTMLInputElement>('bH').value = String(p.height);

  el<HTMLInputElement>('tF').value = String(p.material.frameThickness);
  el<HTMLInputElement>('tB').value = String(p.material.baseThickness);
  el<HTMLInputElement>('tD').value = String(p.material.dividerThickness);
  el<HTMLInputElement>('kerf').value = String(p.material.kerf);
  el<HTMLInputElement>('fitC').value = String(p.material.fitClearance);

  el<HTMLSelectElement>('tabStyle').value = p.joint.style;
  el<HTMLInputElement>('tabN').value = String(p.joint.minTabCount);
  el<HTMLInputElement>('tabW').value = String(p.joint.tabWidthOverride);

  toggleOn(el<HTMLElement>('togLid'), p.lid.enabled);
  el<HTMLInputElement>('lidH').value = String(p.lid.height);
  el<HTMLInputElement>('lidTol').value = String(p.lid.tolerance);

  toggleOn(el<HTMLElement>('togLabel'), p.label.enabled);
  el<HTMLElement>('labelSub').classList.toggle('open', p.label.enabled);
  el<HTMLInputElement>('lblText').value = p.label.text;
  el<HTMLSelectElement>('lblFace').value = p.label.face;
  el<HTMLInputElement>('lblSize').value = String(p.label.fontSize);

  toggleOn(el<HTMLElement>('togDiv'), p.divider.enabled);
  el<HTMLInputElement>('dCols').value = String(p.divider.columns);
  el<HTMLInputElement>('dRows').value = String(p.divider.rows);
  el<HTMLInputElement>('dH').value = String(p.divider.heightOverride);
  el<HTMLInputElement>('dColW').value = p.divider.columnWidths.join(', ');
  el<HTMLInputElement>('dRowD').value = p.divider.rowDepths.join(', ');

  el<HTMLSelectElement>('shSz').value = sheet.size;
  el<HTMLSelectElement>('shAlg').value = sheet.algorithm ?? 'guillotine';
  const cutting = sheet.cutting ?? { optimise: true, cutSpeed: 10, travelSpeed: 200 };
  el<HTMLInputElement>('cutSpd').value = String(cutting.cutSpeed);
  el<HTMLInputElement>('trvSpd').value = String(cutting.travelSpeed);
  toggleOn(el<HTMLElement>('togOpt'), cutting.optimise);
  const search = sheet.search ?? { enabled: false, candidates: 100 };
  toggleOn(el<HTMLElement>('togSearch'), search.enabled);
  toggleOn(el<HTMLElement>('togCommon'), sheet.commonLine?.enabled ?? false);
  el<HTMLInputElement>('srchN').value = String(search.candidates);
  el<HTMLInputElement>('shGap').value = String(sheet.gap);
  el<HTMLInputElement>('shW').value = String(sheet.width);
  el<HTMLInputElement>('shH').value = String(sheet.height);
  syncCustomSheet();

  el<HTMLElement>('lidSub').classList.toggle('open', p.lid.enabled);
  el<HTMLElement>('divSub').classList.toggle('open', p.divider.enabled);

  currentThicknessView = '__all__';
  refreshThicknessSelector();
}

function showJsonMessage(lines: string[]): void {
  const box = el<HTMLElement>('jsonMsg');
  const shown = lines.slice(0, 8);
  if (lines.length > shown.length) shown.push(`...and ${lines.length - shown.length} more`);
  box.textContent = shown.map(l => `• ${l}`).join('\n');
  box.setAttribute('data-kind', lines.length ? 'error' : '');
}

let modalOpener: HTMLElement | null = null;

function openJsonModal(initialValue: string, title: string): void {
  showJsonMessage([]);
  el<HTMLElement>('jsonModalTitle').textContent = title;
  el<HTMLTextAreaElement>('jsonArea').value = initialValue;
  modalOpener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  el<HTMLElement>('jsonModal').style.display = 'flex';
  el<HTMLTextAreaElement>('jsonArea').focus();
}

function closeJsonModal(): void {
  el<HTMLElement>('jsonModal').style.display = 'none';
  modalOpener?.focus();
  modalOpener = null;
}

function initUI(): void {
  el<HTMLElement>('lidSub').classList.remove('open');
  el<HTMLElement>('divSub').classList.remove('open');
  el<HTMLElement>('labelSub').classList.remove('open');

  const lidToggle = el<HTMLElement>('togLid');
  const divToggle = el<HTMLElement>('togDiv');
  const lidRow = el<HTMLElement>('togLidRow');
  const divRow = el<HTMLElement>('togDivRow');
  const sepToggle = el<HTMLElement>('togSepMat');
  const sepRow = el<HTMLElement>('togSepMatRow');
  const thicknessSel = el<HTMLSelectElement>('thicknessSel');

  lidRow.addEventListener('click', () => {
    const enabled = !lidToggle.classList.contains('on');
    toggleOn(lidToggle, enabled);
    el<HTMLElement>('lidSub').classList.toggle('open', enabled);
    refreshValidation();
    scheduleLiveUpdate('model');
  });
  divRow.addEventListener('click', () => {
    const enabled = !divToggle.classList.contains('on');
    toggleOn(divToggle, enabled);
    el<HTMLElement>('divSub').classList.toggle('open', enabled);
    refreshValidation();
    scheduleLiveUpdate('model');
  });

  el<HTMLElement>('togLabelRow').addEventListener('click', () => {
    const enabled = !el<HTMLElement>('togLabel').classList.contains('on');
    toggleOn(el<HTMLElement>('togLabel'), enabled);
    el<HTMLElement>('labelSub').classList.toggle('open', enabled);
    refreshValidation();
    scheduleLiveUpdate('model');
  });

  sepRow.addEventListener('click', () => {
    const enabled = !sepToggle.classList.contains('on');
    toggleOn(sepToggle, enabled);
    toast(enabled ? 'Packing: grouped by thickness' : 'Packing: single sheet', 'info');
    if (!enabled) {
      currentThicknessView = '__all__';
      refreshThicknessSelector();
    }
  });

  thicknessSel.addEventListener('change', () => {
    currentThicknessView = thicknessSel.value;
    renderCurrentFlatPreview();
  });

  el<HTMLButtonElement>('v3dBtn').addEventListener('click', () => setView('3d'));
  el<HTMLButtonElement>('vFlatBtn').addEventListener('click', () => setView('flat'));

  el<HTMLButtonElement>('btnReset').addEventListener('click', () => boxRenderer?.resetCamera());
  el<HTMLButtonElement>('btnWire').addEventListener('click', () => {
    if (!boxRenderer) return;
    boxRenderer.wireframe = !boxRenderer.wireframe;
    el<HTMLButtonElement>('btnWire').classList.toggle('active', boxRenderer.wireframe);
    el<HTMLButtonElement>('btnWire').setAttribute('aria-pressed', String(boxRenderer.wireframe));
  });
  el<HTMLButtonElement>('btnExplode').addEventListener('click', () => {
    if (!boxRenderer) return;
    boxRenderer.explode = !boxRenderer.explode;
    el<HTMLButtonElement>('btnExplode').classList.toggle('active', boxRenderer.explode);
    el<HTMLButtonElement>('btnExplode').setAttribute('aria-pressed', String(boxRenderer.explode));
  });

  el<HTMLButtonElement>('btnGenerate').addEventListener('click', () => {
    try {
      currentParams = readBoxParamsFromUI();
      regenerate3D();
      runPacking();
    } catch (e) {
      setValidMessage((e as Error).message, 'error');
      setStatusTone('error');
      setEmptyStateVisible(true);
    }
  });

  el<HTMLButtonElement>('btnPack').addEventListener('click', () => {
    try {
      runPacking();
    } catch (e) {
      setValidMessage((e as Error).message, 'error');
    }
  });

  el<HTMLButtonElement>('btnSVG').addEventListener('click', () => doExportSVG());
  el<HTMLButtonElement>('btnExport').addEventListener('click', () => doExportProjectJSON());

  const modelInputs = [
    'bW', 'bD', 'bH', 'tF', 'tB', 'tD', 'kerf', 'fitC',
    'tabStyle', 'tabN', 'tabW', 'lidH', 'lidTol', 'dCols', 'dRows', 'dH', 'dColW', 'dRowD',
    'lblText', 'lblFace', 'lblSize',
  ];
  const sheetInputs = ['shSz', 'shAlg', 'shGap', 'shW', 'shH', 'srchN'];
  for (const [ids, kind] of [[modelInputs, 'model'], [sheetInputs, 'sheet']] as const) {
    for (const id of ids) {
      const node = el<HTMLElement>(id);
      const onChange = () => {
        if (id === 'shSz') syncCustomSheet();
        refreshValidation();
        scheduleLiveUpdate(kind);
      };
      node.addEventListener('input', onChange);
      node.addEventListener('change', onChange);
    }
  }
  syncCustomSheet();

  el<HTMLElement>('togLiveRow').addEventListener('click', () => {
    const on = !el<HTMLElement>('togLive').classList.contains('on');
    toggleOn(el<HTMLElement>('togLive'), on);
    toast(on ? 'Automatic update on' : 'Automatic update off', 'info');
  });

  el<HTMLButtonElement>('btnFitBox').addEventListener('click', fitBoxToCompartments);

  el<HTMLButtonElement>('btnTightGap').addEventListener('click', () => {
    const gap = suggestedGap(Number(el<HTMLInputElement>('kerf').value));
    el<HTMLInputElement>('shGap').value = String(gap);
    refreshValidation();
    scheduleLiveUpdate('sheet');
    toast(`Gap set to ${gap} mm`, 'info');
  });

  // The speeds and the ordering only change the figures and the order in the file, so nothing is packed again.
  for (const id of ['cutSpd', 'trvSpd']) {
    el<HTMLElement>(id).addEventListener('input', () => {
      refreshValidation();
      updateCuttingSummary();
    });
  }
  el<HTMLElement>('togOptRow').addEventListener('click', () => {
    const on = !el<HTMLElement>('togOpt').classList.contains('on');
    toggleOn(el<HTMLElement>('togOpt'), on);
    updateCuttingSummary();
    toast(on ? 'Cut order optimised' : 'Cut order as listed', 'info');
  });

  el<HTMLElement>('togCommonRow').addEventListener('click', () => {
    const on = !el<HTMLElement>('togCommon').classList.contains('on');
    toggleOn(el<HTMLElement>('togCommon'), on);
    refreshValidation();
    scheduleLiveUpdate('sheet');
    toast(on ? 'Cutting shared lines once' : 'Every outline cut on its own', 'info');
  });

  el<HTMLElement>('togSearchRow').addEventListener('click', () => {
    const on = !el<HTMLElement>('togSearch').classList.contains('on');
    toggleOn(el<HTMLElement>('togSearch'), on);
    refreshValidation();
    scheduleLiveUpdate('sheet');
    toast(on ? 'Searching for a tighter layout' : 'Packing once', 'info');
  });

  el<HTMLButtonElement>('btnDefaults').addEventListener('click', () => {
    applyProjectToUI({ params: defaultBoxParams(), sheet: defaultSheetConfig() });
    refreshValidation();
    scheduleLiveUpdate('model');
    toast('Values reset to defaults', 'info');
  });

  el<HTMLButtonElement>('btnImport').addEventListener('click', () => {
    openJsonModal('', 'Import JSON');
  });

  el<HTMLButtonElement>('btnCloseModal').addEventListener('click', closeJsonModal);
  el<HTMLButtonElement>('btnCloseModal2').addEventListener('click', closeJsonModal);

  el<HTMLButtonElement>('btnApplyJSON').addEventListener('click', () => {
    const raw = el<HTMLTextAreaElement>('jsonArea').value;
    const res = importProject(raw);
    if (!res.success || !res.project) {
      showJsonMessage(res.validation.errors);
      return;
    }

    applyProjectToUI(res.project);
    currentParams = res.project.params;
    currentLayout = null;
    highlightSeq = null;

    try {
      regenerate3D();
      runPacking();
      validateUI(true);
    } catch (e) {
      showJsonMessage([(e as Error).message]);
      return;
    }
    closeJsonModal();
    const notes = res.validation.warnings.length;
    toast(
      notes ? `Project imported (${notes} note${notes === 1 ? '' : 's'}: ${res.validation.warnings[0]})` : 'Project imported',
      notes ? 'info' : 'ok',
      notes ? 4500 : 2200,
    );
  });

  el<HTMLButtonElement>('btnCopyJSON').addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(el<HTMLTextAreaElement>('jsonArea').value);
      showStatus('Copied to clipboard');
      toast('Copied JSON to clipboard', 'ok');
    } catch {
      setValidMessage('Clipboard copy failed', 'error');
      toast('Clipboard copy failed', 'err');
      setStatusTone('error');
    }
  });

  // Close modal when clicking outside the modal box.
  el<HTMLElement>('jsonModal').addEventListener('click', (e) => {
    if (e.target === e.currentTarget) closeJsonModal();
  });

  // The switches work with the keyboard too: Tab to reach one, Space or Enter to turn it.
  for (const row of document.querySelectorAll<HTMLElement>('.toggle-row[role="switch"]')) {
    row.addEventListener('keydown', (e) => {
      if (e.key === ' ' || e.key === 'Enter') {
        e.preventDefault();
        row.click();
      }
    });
  }

  document.addEventListener('keydown', (e) => {
    // Keyboard shortcut: Ctrl+Enter triggers Generate.
    if (e.ctrlKey && e.key === 'Enter') {
      e.preventDefault();
      el<HTMLButtonElement>('btnGenerate').click();
    }
    // Escape closes the JSON dialog.
    if (e.key === 'Escape' && el<HTMLElement>('jsonModal').style.display === 'flex') {
      closeJsonModal();
    }
  });
}

function initRenderer(): void {
  const c3d = el<HTMLCanvasElement>('c3d');
  try {
    boxRenderer = new BoxRenderer(c3d);
    boxRenderer.start();
  } catch {
    // WebGL is missing or switched off. Only the 3D view needs it: the parts, the sheet layout and the exports
    // work without it, so turn the 3D controls off and show the sheet layout instead of leaving the page dead.
    boxRenderer = null;
    const reason = '3D preview is not available: WebGL is not supported or is switched off in this browser';
    for (const id of ['v3dBtn', 'btnReset', 'btnWire', 'btnExplode']) {
      const button = el<HTMLButtonElement>(id);
      button.disabled = true;
      button.title = reason;
    }
    const hint = el<HTMLElement>('viewportEmptyState').querySelector('.empty-state-text');
    if (hint) hint.textContent = `Click Generate to build your box. ${reason}; the sheet layout and the exports still work.`;
    setView('flat');
  }
}

function handleResize(): void {
  const c3d = el<HTMLCanvasElement>('c3d');
  const rect = c3d.getBoundingClientRect();
  if (boxRenderer && rect.width > 0 && rect.height > 0) {
    boxRenderer.resize(Math.floor(rect.width), Math.floor(rect.height));
  }

  if (viewMode === 'flat') {
    renderCurrentFlatPreview();
  }
}

window.addEventListener('DOMContentLoaded', () => {
  initRenderer();
  initUI();

  handleResize();
  window.addEventListener('resize', handleResize);

  showStatus(boxRenderer ? 'Ready — click Generate' : 'Ready — click Generate (no 3D view: WebGL is not available)');
  setStatusTone('ready');
  setEmptyStateVisible(true);
  setActionEnabled('btnSVG', false);
  validateUI(false);
});

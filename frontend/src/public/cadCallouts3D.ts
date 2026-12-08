import * as THREE from 'three';

const SVG_NS = 'http://www.w3.org/2000/svg';

export type CadCalloutTone = 'amber' | 'cyan';

export interface CadCalloutSpec {
  /** Short technical part name (rendered uppercase). */
  text: string;
  /** Preferred horizontal rail above or below the exploded assembly. */
  lane: 'top' | 'bottom';
  /** Accent tint: amber (electromagnetic/motor) or cyan (mechanical/clearance/gearbox). */
  tone: CadCalloutTone;
  /**
   * Populate `out` with the world-space silhouette anchor point of the part and
   * return `true` if the part is currently visible.
   */
  getAnchor: (out: THREE.Vector3) => boolean;
}

export interface CadCalloutNode {
  spec: CadCalloutSpec;
  group: SVGGElement;
  line: SVGPathElement;
  anchor: SVGCircleElement;
  box: SVGRectElement;
  dot: SVGCircleElement;
  label: SVGTextElement;
  width: number;
}

export interface CadCalloutLayoutOptions {
  /** Explode fraction where callouts begin fading in (default 0.2). */
  fadeStart?: number;
  /** Explode fraction where callouts reach full opacity (default 0.56). */
  fadeEnd?: number;
  /** Minimum pixel clearance from the top of the viewport (default 58). */
  topClearance?: number;
  /** Minimum pixel clearance from the bottom of the viewport (default 50). */
  bottomClearance?: number;
  /** Horizontal viewport padding in pixels (default 14). */
  margin?: number;
  /** Minimum horizontal gap between neighboring callout boxes in pixels (default 8). */
  gap?: number;
  /** Minimum host dimensions required to render callouts (skips tiny inset thumbnails). */
  minWidth?: number;
  minHeight?: number;
}

interface ProjectedCallout {
  node: CadCalloutNode;
  ax: number;
  ay: number;
  cx: number;
  y: number;
}

const _proj = new THREE.Vector3();
const _oppProj = new THREE.Vector3();

function createCalloutNode(spec: CadCalloutSpec): CadCalloutNode {
  const text = spec.text.toUpperCase();
  const group = document.createElementNS(SVG_NS, 'g');
  group.setAttribute('class', `cad-callout is-${spec.tone}`);

  const line = document.createElementNS(SVG_NS, 'path');
  line.setAttribute('class', 'cad-callout-line');

  const anchor = document.createElementNS(SVG_NS, 'circle');
  anchor.setAttribute('class', 'cad-callout-anchor');
  anchor.setAttribute('r', '2.1');

  const width = Math.max(52, Math.round(text.length * 6.3 + 22));

  const box = document.createElementNS(SVG_NS, 'rect');
  box.setAttribute('class', 'cad-callout-box');
  box.setAttribute('width', String(width));
  box.setAttribute('height', '21');
  box.setAttribute('rx', '4');

  const dot = document.createElementNS(SVG_NS, 'circle');
  dot.setAttribute('class', 'cad-callout-dot');
  dot.setAttribute('r', '2.2');

  const label = document.createElementNS(SVG_NS, 'text');
  label.setAttribute('class', 'cad-callout-text');
  label.textContent = text;

  group.append(line, anchor, box, dot, label);
  return { spec, group, line, anchor, box, dot, label, width };
}

/** Rebuild SVG CAD callout DOM elements for a scene. */
export function buildCadCallouts(
  svg: SVGSVGElement,
  specs: readonly CadCalloutSpec[],
): CadCalloutNode[] {
  while (svg.firstChild) svg.removeChild(svg.firstChild);
  const nodes: CadCalloutNode[] = [];
  for (const spec of specs) {
    const node = createCalloutNode(spec);
    svg.appendChild(node.group);
    nodes.push(node);
  }
  return nodes;
}

/**
 * Resolve 1D horizontal overlaps symmetrically along a rail using centered
 * cluster merging, then clamp cleanly inside [margin, viewportW - margin].
 */
function solveRailX(
  items: ProjectedCallout[],
  viewportW: number,
  margin: number,
  gap: number,
) {
  if (items.length === 0) return;

  type Cluster = { start: number; end: number; totalWidth: number; targetSum: number; left: number };
  const clusters: Cluster[] = [];

  for (let i = 0; i < items.length; i += 1) {
    const w = items[i].node.width;
    const ax = items[i].ax;
    clusters.push({ start: i, end: i, totalWidth: w, targetSum: ax, left: ax - w / 2 });

    while (clusters.length >= 2) {
      const b = clusters[clusters.length - 1];
      const a = clusters[clusters.length - 2];
      if (a.left + a.totalWidth + gap <= b.left) break;
      a.end = b.end;
      a.totalWidth += gap + b.totalWidth;
      a.targetSum += b.targetSum;
      const count = a.end - a.start + 1;
      a.left = a.targetSum / count - a.totalWidth / 2;
      clusters.pop();
    }
  }

  for (const c of clusters) {
    let x = c.left;
    for (let i = c.start; i <= c.end; i += 1) {
      items[i].cx = x + items[i].node.width / 2;
      x += items[i].node.width + gap;
    }
  }

  // Clamp cleanly within viewport bounds without introducing overlaps.
  const first = items[0];
  const minFirst = margin + first.node.width / 2;
  if (first.cx < minFirst) first.cx = minFirst;
  for (let i = 1; i < items.length; i += 1) {
    const prev = items[i - 1];
    const curr = items[i];
    const minX = prev.cx + prev.node.width / 2 + gap + curr.node.width / 2;
    if (curr.cx < minX) curr.cx = minX;
  }
  const last = items[items.length - 1];
  const maxLast = viewportW - margin - last.node.width / 2;
  if (last.cx > maxLast) last.cx = maxLast;
  for (let i = items.length - 2; i >= 0; i -= 1) {
    const next = items[i + 1];
    const curr = items[i];
    const maxX = next.cx - next.node.width / 2 - gap - curr.node.width / 2;
    if (curr.cx > maxX) curr.cx = maxX;
  }
}

/**
 * Project 3D coaxial part anchors into Retina-sharp vector CAD callouts arranged
 * on non-overlapping top and bottom rails with hairline leader lines.
 */
export function updateCadCallouts(
  svg: SVGSVGElement | null,
  host: HTMLElement | null,
  camera: THREE.Camera | null,
  target: THREE.Vector3 | null,
  nodes: readonly CadCalloutNode[],
  explodeAmount: number,
  options: CadCalloutLayoutOptions = {},
): void {
  if (!svg || !host || !camera) return;

  const {
    fadeStart = 0.2,
    fadeEnd = 0.56,
    topClearance = 58,
    bottomClearance = 50,
    margin = 14,
    gap = 8,
    minWidth = 280,
    minHeight = 200,
  } = options;

  const width = host.clientWidth;
  const height = host.clientHeight;
  if (width < minWidth || height < minHeight || nodes.length === 0) {
    svg.style.opacity = '0';
    return;
  }

  // Fade out smoothly when viewing nearly dead-on down the Z shaft axis, where
  // exploded stations stack directly behind one another along the line of sight.
  let axisSpread = 1;
  if (target) {
    const dx = camera.position.x - target.x;
    const dy = camera.position.y - target.y;
    const dz = camera.position.z - target.z;
    const len = Math.hypot(dx, dy, dz);
    if (len > 1e-3) {
      const zCos = Math.abs(dz) / len;
      axisSpread = THREE.MathUtils.smoothstep(Math.sqrt(Math.max(0, 1 - zCos * zCos)), 0.16, 0.34);
    }
  }

  const opacity = THREE.MathUtils.smoothstep(explodeAmount, fadeStart, fadeEnd) * axisSpread;
  if (opacity <= 0.01) {
    svg.style.opacity = '0';
    return;
  }

  const viewBox = `0 0 ${width} ${height}`;
  if (svg.getAttribute('viewBox') !== viewBox) {
    svg.setAttribute('viewBox', viewBox);
  }
  svg.style.opacity = String(opacity);

  const topItems: ProjectedCallout[] = [];
  const botItems: ProjectedCallout[] = [];
  let assemblyTopY = Number.POSITIVE_INFINITY;
  let assemblyBotY = Number.NEGATIVE_INFINITY;

  for (const node of nodes) {
    if (!node.spec.getAnchor(_proj)) {
      node.group.style.display = 'none';
      continue;
    }
    // Also project the symmetric opposite silhouette rim (0, -y, z) so rails
    // always clear perspective-magnified end caps or larger opposing parts.
    _oppProj.set(_proj.x, -_proj.y, _proj.z).project(camera);
    _proj.project(camera);
    if (_proj.z > 1 || _proj.z < -1) {
      node.group.style.display = 'none';
      continue;
    }
    const ax = (_proj.x * 0.5 + 0.5) * width;
    const ay = (-_proj.y * 0.5 + 0.5) * height;
    const oppY = (-_oppProj.y * 0.5 + 0.5) * height;
    assemblyTopY = Math.min(assemblyTopY, ay, oppY);
    assemblyBotY = Math.max(assemblyBotY, ay, oppY);

    const entry: ProjectedCallout = { node, ax, ay, cx: ax, y: ay };
    if (node.spec.lane === 'top') topItems.push(entry);
    else botItems.push(entry);
  }

  const layoutLane = (items: ProjectedCallout[], lane: 'top' | 'bottom') => {
    if (items.length === 0) return;
    items.sort((a, b) => a.ax - b.ax);

    const boxH = 21;
    const sumW = items.reduce((acc, it) => acc + it.node.width, 0) + (items.length - 1) * gap;
    const singleRailY = lane === 'top'
      ? Math.max(topClearance, Math.min(height * 0.24, assemblyTopY - 28))
      : Math.min(height - bottomClearance, Math.max(height * 0.76, assemblyBotY + 28));

    if (sumW <= width - margin * 2) {
      items.forEach((it) => { it.y = singleRailY; });
      solveRailX(items, width, margin, gap);
    } else {
      // Split into two clean staggered rails when tightly packed on narrow stages.
      const inner: ProjectedCallout[] = [];
      const outer: ProjectedCallout[] = [];
      const innerY = lane === 'top'
        ? Math.max(topClearance + 26, singleRailY + 12)
        : Math.min(height - bottomClearance - 26, singleRailY - 12);
      const outerY = lane === 'top' ? innerY - 27 : innerY + 27;
      items.forEach((it, idx) => {
        if (idx % 2 === 0) {
          it.y = innerY;
          inner.push(it);
        } else {
          it.y = outerY;
          outer.push(it);
        }
      });
      solveRailX(inner, width, margin, gap);
      solveRailX(outer, width, margin, gap);
    }

    for (const { node, ax, ay, cx, y } of items) {
      node.group.style.display = '';
      const boxX = cx - node.width / 2;
      const boxY = y - boxH / 2;
      const boxEdgeY = lane === 'top' ? boxY + boxH : boxY;
      const stemY = lane === 'top'
        ? Math.min(ay - 6, boxEdgeY + 8)
        : Math.max(ay + 6, boxEdgeY - 8);

      node.anchor.setAttribute('cx', ax.toFixed(1));
      node.anchor.setAttribute('cy', ay.toFixed(1));
      const d = Math.abs(cx - ax) < 3
        ? `M ${ax.toFixed(1)} ${ay.toFixed(1)} L ${cx.toFixed(1)} ${boxEdgeY.toFixed(1)}`
        : `M ${ax.toFixed(1)} ${ay.toFixed(1)} L ${ax.toFixed(1)} ${stemY.toFixed(1)} L ${cx.toFixed(1)} ${boxEdgeY.toFixed(1)}`;
      node.line.setAttribute('d', d);

      node.box.setAttribute('x', boxX.toFixed(1));
      node.box.setAttribute('y', boxY.toFixed(1));
      node.dot.setAttribute('cx', (boxX + 9.5).toFixed(1));
      node.dot.setAttribute('cy', y.toFixed(1));
      node.label.setAttribute('x', (boxX + 16.5).toFixed(1));
      node.label.setAttribute('y', (y + 0.5).toFixed(1));
    }
  };

  layoutLane(topItems, 'top');
  layoutLane(botItems, 'bottom');
}

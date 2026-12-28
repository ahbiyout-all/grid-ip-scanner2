import type { TopologyNode } from '../types';
import type { Point2D } from './topologyLayoutEngine';

export interface CameraState {
  panX: number;
  panY: number;
  zoom: number;
}

export const MIN_ZOOM = 0.35;
export const MAX_ZOOM = 2.2;

export function getTopologyNodeVisualRadius(
  node: TopologyNode | undefined,
  isSelected: boolean
): number {
  if (!node) return 12;
  if (node.tier === 'gateway') return 19;
  if (node.isSwitch || node.isVirtualHost || node.isUnmanagedHub) return 16;
  return isSelected ? 14 : 12;
}

export function evalTopologyCubicPoint(p1: Point2D, p2: Point2D, t: number): Point2D {
  const mt = 1 - t;
  const mt2 = mt * mt;
  const t2 = t * t;
  const midY = (p1.y + p2.y) / 2;
  return {
    x:
      mt2 * mt * p1.x +
      3 * mt2 * t * p1.x +
      3 * mt * t2 * p2.x +
      t2 * t * p2.x,
    y:
      mt2 * mt * p1.y +
      3 * mt2 * t * midY +
      3 * mt * t2 * midY +
      t2 * t * p2.y,
  };
}

export function resolveEdgePortRingPoints(
  p1: Point2D,
  p2: Point2D,
  fromRadius: number,
  toRadius: number,
  isRadial: boolean
): [Point2D, Point2D] | null {
  const dx = p2.x - p1.x;
  const dy = p2.y - p1.y;
  const edgeLength = Math.hypot(dx, dy);
  const startDist = fromRadius + 5.5;
  const endDist = toRadius + 5.5;
  if (edgeLength < startDist + endDist + 10) {
    return null;
  }

  if (isRadial) {
    const ux = dx / edgeLength;
    const uy = dy / edgeLength;
    return [
      { x: p1.x + ux * startDist, y: p1.y + uy * startDist },
      { x: p2.x - ux * endDist, y: p2.y - uy * endDist },
    ];
  }

  let lo1 = 0;
  let hi1 = 0.44;
  for (let i = 0; i < 8; i++) {
    const mid = (lo1 + hi1) / 2;
    const pt = evalTopologyCubicPoint(p1, p2, mid);
    if (Math.hypot(pt.x - p1.x, pt.y - p1.y) < startDist) {
      lo1 = mid;
    } else {
      hi1 = mid;
    }
  }
  const startPt = evalTopologyCubicPoint(p1, p2, (lo1 + hi1) / 2);

  let lo2 = 0.56;
  let hi2 = 1;
  for (let i = 0; i < 8; i++) {
    const mid = (lo2 + hi2) / 2;
    const pt = evalTopologyCubicPoint(p1, p2, mid);
    if (Math.hypot(pt.x - p2.x, pt.y - p2.y) > endDist) {
      lo2 = mid;
    } else {
      hi2 = mid;
    }
  }
  const endPt = evalTopologyCubicPoint(p1, p2, (lo2 + hi2) / 2);

  return [startPt, endPt];
}

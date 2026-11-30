import { z } from 'zod';

export type LatLngTuple = [lat: number, lng: number];
export type LngLatTuple = [lng: number, lat: number];

export interface GeoJsonPolygon {
  type: 'Polygon';
  coordinates: LngLatTuple[][];
}

export interface BoundingBox {
  minLat: number;
  maxLat: number;
  minLng: number;
  maxLng: number;
}

const lngLatTupleSchema = z.tuple([
  z.number().finite().min(-180).max(180),
  z.number().finite().min(-90).max(90),
]);

function countDistinctVertices(ring: ReadonlyArray<LngLatTuple>): number {
  const seen = new Set<string>();
  for (const [lng, lat] of ring) {
    seen.add(`${lng},${lat}`);
  }
  return seen.size;
}

function isClosedRing(ring: ReadonlyArray<LngLatTuple>): boolean {
  if (ring.length < 4) {
    return false;
  }
  const first = ring[0]!;
  const last = ring[ring.length - 1]!;
  return first[0] === last[0] && first[1] === last[1];
}

function computeShoelaceArea2(ring: ReadonlyArray<LngLatTuple>): number {
  let area2 = 0;
  for (let i = 0; i < ring.length - 1; i += 1) {
    const [x1, y1] = ring[i]!;
    const [x2, y2] = ring[i + 1]!;
    area2 += x1 * y2 - x2 * y1;
  }
  return Math.abs(area2) / 2;
}

function orient2d(
  ax: number,
  ay: number,
  bx: number,
  by: number,
  cx: number,
  cy: number,
): number {
  return (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
}

function segmentsIntersect(
  ax: number,
  ay: number,
  bx: number,
  by: number,
  cx: number,
  cy: number,
  dx: number,
  dy: number,
): boolean {
  const eps = 1e-12;
  if (
    Math.max(ax, bx) < Math.min(cx, dx) - eps ||
    Math.max(cx, dx) < Math.min(ax, bx) - eps ||
    Math.max(ay, by) < Math.min(cy, dy) - eps ||
    Math.max(cy, dy) < Math.min(ay, by) - eps
  ) {
    return false;
  }

  const o1 = orient2d(ax, ay, bx, by, cx, cy);
  const o2 = orient2d(ax, ay, bx, by, dx, dy);
  const o3 = orient2d(cx, cy, dx, dy, ax, ay);
  const o4 = orient2d(cx, cy, dx, dy, bx, by);

  if (((o1 > 0 && o2 < 0) || (o1 < 0 && o2 > 0)) && ((o3 > 0 && o4 < 0) || (o3 < 0 && o4 > 0))) {
    return true;
  }

  return (
    isPointOnSegment(cx, cy, ax, ay, bx, by, eps) ||
    isPointOnSegment(dx, dy, ax, ay, bx, by, eps) ||
    isPointOnSegment(ax, ay, cx, cy, dx, dy, eps) ||
    isPointOnSegment(bx, by, cx, cy, dx, dy, eps)
  );
}

function hasSelfIntersection(ring: ReadonlyArray<LngLatTuple>): boolean {
  const edgeCount = ring.length - 1;
  if (edgeCount < 4) {
    return false;
  }

  for (let i = 0; i < edgeCount; i += 1) {
    const [ax, ay] = ring[i]!;
    const [bx, by] = ring[i + 1]!;
    for (let j = i + 2; j < edgeCount; j += 1) {
      if (i === 0 && j === edgeCount - 1) {
        continue;
      }
      const [cx, cy] = ring[j]!;
      const [dx, dy] = ring[j + 1]!;
      if (segmentsIntersect(ax, ay, bx, by, cx, cy, dx, dy)) {
        return true;
      }
    }
  }

  return false;
}

function ringsIntersectOrTouch(
  ringA: ReadonlyArray<LngLatTuple>,
  ringB: ReadonlyArray<LngLatTuple>,
): boolean {
  for (let i = 0; i < ringA.length - 1; i += 1) {
    const [ax, ay] = ringA[i]!;
    const [bx, by] = ringA[i + 1]!;
    for (let j = 0; j < ringB.length - 1; j += 1) {
      const [cx, cy] = ringB[j]!;
      const [dx, dy] = ringB[j + 1]!;
      if (segmentsIntersect(ax, ay, bx, by, cx, cy, dx, dy)) {
        return true;
      }
    }
  }
  return false;
}

function isPointStrictlyInsideRing(
  lat: number,
  lng: number,
  ring: ReadonlyArray<LngLatTuple>,
): boolean {
  if (!isPointInRing(lat, lng, ring)) {
    return false;
  }
  const eps = 1e-9;
  for (let i = 0; i < ring.length - 1; i += 1) {
    const [ax, ay] = ring[i]!;
    const [bx, by] = ring[i + 1]!;
    if (isPointOnSegment(lng, lat, ax, ay, bx, by, eps)) {
      return false;
    }
  }
  return true;
}

export function validatePolygonCoordinates(
  coordinates: ReadonlyArray<ReadonlyArray<LngLatTuple>>,
): void {
  if (!Array.isArray(coordinates) || coordinates.length < 1) {
    throw new Error('Polygon must contain at least one ring.');
  }

  for (let i = 0; i < coordinates.length; i += 1) {
    const ring = coordinates[i]!;
    if (!Array.isArray(ring) || ring.length < 4) {
      throw new Error('Polygon ring must contain at least 4 coordinates.');
    }
    for (const pt of ring) {
      if (
        !Array.isArray(pt) ||
        pt.length !== 2 ||
        !Number.isFinite(pt[0]) ||
        !Number.isFinite(pt[1]) ||
        pt[0] < -180 ||
        pt[0] > 180 ||
        pt[1] < -90 ||
        pt[1] > 90
      ) {
        throw new Error('Invalid polygon coordinate bounds.');
      }
    }
    if (!isClosedRing(ring)) {
      throw new Error('Polygon ring must be closed (first and last point must match).');
    }
    if (countDistinctVertices(ring) < 3) {
      throw new Error('Polygon ring must contain at least 3 distinct points.');
    }
    if (computeShoelaceArea2(ring) <= 1e-12) {
      throw new Error('Polygon boundary area cannot be zero.');
    }
    if (hasSelfIntersection(ring)) {
      throw new Error('Polygon boundary cannot cross itself.');
    }
    if (i > 0) {
      const outerRing = coordinates[0]!;
      if (ringsIntersectOrTouch(outerRing, ring)) {
        throw new Error('Interior hole boundary cannot touch or cross the outer boundary.');
      }
      for (let v = 0; v < ring.length - 1; v += 1) {
        const [lng, lat] = ring[v]!;
        if (!isPointStrictlyInsideRing(lat, lng, outerRing)) {
          throw new Error('Interior hole must lie strictly inside the outer boundary.');
        }
      }
      for (let j = 1; j < i; j += 1) {
        const otherHole = coordinates[j]!;
        if (ringsIntersectOrTouch(otherHole, ring)) {
          throw new Error('Interior holes cannot touch or cross each other.');
        }
        if (
          isPointInRing(ring[0]![1], ring[0]![0], otherHole) ||
          isPointInRing(otherHole[0]![1], otherHole[0]![0], ring)
        ) {
          throw new Error('Interior holes cannot overlap or nest inside each other.');
        }
      }
    }
  }
}

export const geoJsonPolygonSchema: z.ZodType<GeoJsonPolygon> = z
  .object({
    type: z.literal('Polygon'),
    coordinates: z.array(z.array(lngLatTupleSchema).min(4)).min(1),
  })
  .superRefine((val, ctx) => {
    try {
      validatePolygonCoordinates(val.coordinates);
    } catch (err) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: err instanceof Error ? err.message : 'Invalid delivery zone boundary.',
      });
    }
  });

export function leafletLatLngsToGeoJsonPolygon(
  latLngs: ReadonlyArray<LatLngTuple | { lat: number; lng: number }>,
): GeoJsonPolygon {
  if (!Array.isArray(latLngs) || latLngs.length < 3) {
    throw new Error('At least 3 coordinates are required to form an area');
  }

  const ring: LngLatTuple[] = latLngs.map((pt) => {
    const lat = Array.isArray(pt) ? pt[0] : pt.lat;
    const lng = Array.isArray(pt) ? pt[1] : pt.lng;
    if (
      !Number.isFinite(lat) ||
      !Number.isFinite(lng) ||
      lat < -90 ||
      lat > 90 ||
      lng < -180 ||
      lng > 180
    ) {
      throw new Error('Invalid latitude or longitude coordinate');
    }
    return [lng, lat];
  });

  const first = ring[0]!;
  const last = ring[ring.length - 1]!;
  if (first[0] !== last[0] || first[1] !== last[1]) {
    ring.push([first[0], first[1]]);
  }

  validatePolygonCoordinates([ring]);

  return {
    type: 'Polygon',
    coordinates: [ring],
  };
}
export const leafletRingToGeoJsonPolygon = leafletLatLngsToGeoJsonPolygon;

export function geoJsonPolygonToLeafletLatLngs(
  polygon: GeoJsonPolygon,
): LatLngTuple[] {
  const outerRing = polygon.coordinates[0];
  if (!outerRing || outerRing.length === 0) {
    return [];
  }

  const first = outerRing[0]!;
  const last = outerRing[outerRing.length - 1]!;
  const endIndex =
    outerRing.length > 1 && first[0] === last[0] && first[1] === last[1]
      ? outerRing.length - 1
      : outerRing.length;

  const result: LatLngTuple[] = [];
  for (let i = 0; i < endIndex; i += 1) {
    const [lng, lat] = outerRing[i]!;
    result.push([lat, lng]);
  }
  return result;
}
export const geoJsonPolygonToLeafletRing = geoJsonPolygonToLeafletLatLngs;

export function computePolygonBoundingBox(polygon: GeoJsonPolygon): BoundingBox {
  const outerRing = polygon.coordinates[0];
  if (!outerRing || outerRing.length === 0) {
    throw new Error('Polygon must contain an outer ring');
  }

  let minLat = Infinity;
  let maxLat = -Infinity;
  let minLng = Infinity;
  let maxLng = -Infinity;

  for (const [lng, lat] of outerRing) {
    if (lat < minLat) minLat = lat;
    if (lat > maxLat) maxLat = lat;
    if (lng < minLng) minLng = lng;
    if (lng > maxLng) maxLng = lng;
  }

  return { minLat, maxLat, minLng, maxLng };
}
export const computePolygonBBox = computePolygonBoundingBox;

export function isPointOnSegment(
  px: number,
  py: number,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  eps = 1e-9,
): boolean {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const segLen = Math.hypot(dx, dy);

  if (segLen === 0) {
    return Math.hypot(px - x1, py - y1) <= eps;
  }

  const cross = (py - y1) * dx - (px - x1) * dy;
  if (Math.abs(cross) / segLen > eps) {
    return false;
  }

  const minX = Math.min(x1, x2) - eps;
  const maxX = Math.max(x1, x2) + eps;
  const minY = Math.min(y1, y2) - eps;
  const maxY = Math.max(y1, y2) + eps;

  return px >= minX && px <= maxX && py >= minY && py <= maxY;
}

export function isPointInRing(
  lat: number,
  lng: number,
  ring: ReadonlyArray<LngLatTuple>,
): boolean {
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || ring.length < 4) {
    return false;
  }

  let minLng = Infinity;
  let maxLng = -Infinity;
  let minLat = Infinity;
  let maxLat = -Infinity;
  for (const [rlng, rlat] of ring) {
    if (rlng < minLng) minLng = rlng;
    if (rlng > maxLng) maxLng = rlng;
    if (rlat < minLat) minLat = rlat;
    if (rlat > maxLat) maxLat = rlat;
  }

  const eps = 1e-9;
  if (
    lng < minLng - eps ||
    lng > maxLng + eps ||
    lat < minLat - eps ||
    lat > maxLat + eps
  ) {
    return false;
  }

  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i]!;
    const [xj, yj] = ring[j]!;

    if (isPointOnSegment(lng, lat, xj, yj, xi, yi, eps)) {
      return true;
    }

    const intersects =
      yi > lat !== yj > lat &&
      lng < ((xj - xi) * (lat - yi)) / (yj - yi) + xi;
    if (intersects) {
      inside = !inside;
    }
  }

  return inside;
}

export function isPointInPolygon(
  lat: number,
  lng: number,
  polygon: GeoJsonPolygon,
): boolean {
  const outerRing = polygon.coordinates[0];
  if (!outerRing || !isPointInRing(lat, lng, outerRing)) {
    return false;
  }

  for (let i = 1; i < polygon.coordinates.length; i += 1) {
    const hole = polygon.coordinates[i];
    if (hole && isPointInRing(lat, lng, hole)) {
      return false;
    }
  }

  return true;
}

export interface ZoneCandidate {
  id: string;
  geoJsonPolygon: GeoJsonPolygon;
  minLat?: number;
  maxLat?: number;
  minLng?: number;
  maxLng?: number;
  priority?: number;
}

export function findZoneForCoordinates<T extends ZoneCandidate>(
  lat: number,
  lng: number,
  zones: ReadonlyArray<T>,
): T | null {
  const sorted = [...zones].sort((a, b) => (b.priority ?? 0) - (a.priority ?? 0));
  const eps = 1e-9;
  for (const zone of sorted) {
    if (
      zone.minLat !== undefined &&
      zone.maxLat !== undefined &&
      zone.minLng !== undefined &&
      zone.maxLng !== undefined
    ) {
      if (
        lat < zone.minLat - eps ||
        lat > zone.maxLat + eps ||
        lng < zone.minLng - eps ||
        lng > zone.maxLng + eps
      ) {
        continue;
      }
    }
    if (isPointInPolygon(lat, lng, zone.geoJsonPolygon)) {
      return zone;
    }
  }
  return null;
}

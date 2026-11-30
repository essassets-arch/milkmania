export type LngLat = [number, number];
export type LatLng = [number, number];

export interface GeoJsonPolygon {
  type: 'Polygon';
  coordinates: LngLat[][];
}

export function leafletToGeoJsonPolygon(leafletRing: LatLng[]): GeoJsonPolygon {
  if (leafletRing.length < 3) {
    throw new Error('A polygon requires at least 3 vertices');
  }
  const coords: LngLat[] = leafletRing.map(([lat, lng]) => [lng, lat]);
  const first = coords[0]!;
  const last = coords[coords.length - 1]!;
  if (first[0] !== last[0] || first[1] !== last[1]) {
    coords.push([first[0], first[1]]);
  }
  return {
    type: 'Polygon',
    coordinates: [coords],
  };
}

export function geoJsonToLeafletRing(polygon: GeoJsonPolygon): LatLng[] {
  const ring = polygon.coordinates[0] ?? [];
  return ring.map(([lng, lat]) => [lat, lng]);
}

export function isClosedPolygonRing(polygon: GeoJsonPolygon): boolean {
  if (polygon.type !== 'Polygon' || !Array.isArray(polygon.coordinates) || polygon.coordinates.length === 0) {
    return false;
  }
  const ring = polygon.coordinates[0]!;
  if (ring.length < 4) {
    return false;
  }
  const first = ring[0]!;
  const last = ring[ring.length - 1]!;
  if (first[0] !== last[0] || first[1] !== last[1]) {
    return false;
  }
  const uniqueVertices = new Set(ring.slice(0, -1).map(([lng, lat]) => `${lng},${lat}`));
  return uniqueVertices.size >= 3;
}

function pointOnSegment(px: number, py: number, ax: number, ay: number, bx: number, by: number): boolean {
  const eps = 1e-12;
  const lenSq = (bx - ax) ** 2 + (by - ay) ** 2;
  if (lenSq < eps) {
    return Math.abs(px - ax) < eps && Math.abs(py - ay) < eps;
  }
  const cross = (py - ay) * (bx - ax) - (px - ax) * (by - ay);
  if (Math.abs(cross) > eps) {
    return false;
  }
  const dot = (px - ax) * (bx - ax) + (py - ay) * (by - ay);
  if (dot < -eps) {
    return false;
  }
  return dot <= lenSq + eps;
}

/**
 * Ray-casting point-in-polygon check using GeoJSON [lng, lat] coordinates.
 */
export function isPointInGeoJsonPolygon(latitude: number, longitude: number, polygon: GeoJsonPolygon): boolean {
  if (!isClosedPolygonRing(polygon)) {
    return false;
  }
  const ring = polygon.coordinates[0]!;
  let inside = false;

  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i]!;
    const [xj, yj] = ring[j]!;

    if (pointOnSegment(longitude, latitude, xi, yi, xj, yj)) {
      return true;
    }

    const intersect =
      yi > latitude !== yj > latitude &&
      longitude < ((xj - xi) * (latitude - yi)) / (yj - yi) + xi;
    if (intersect) {
      inside = !inside;
    }
  }

  return inside;
}

/**
 * Derives a verified interior (latitude, longitude) coordinate inside a closed GeoJSON polygon.
 * Tries the vertex centroid first, then falls back to a bounding-box grid scan for concave shapes.
 */
export function findInteriorPointInGeoJsonPolygon(
  polygon: GeoJsonPolygon | null | undefined,
): { latitude: number; longitude: number } | null {
  if (!polygon || !isClosedPolygonRing(polygon)) {
    return null;
  }
  const ring = polygon.coordinates[0]!;
  const vertices = ring.slice(0, -1);
  let sumLng = 0;
  let sumLat = 0;
  let minLng = Infinity;
  let maxLng = -Infinity;
  let minLat = Infinity;
  let maxLat = -Infinity;

  for (const [lng, lat] of vertices) {
    sumLng += lng;
    sumLat += lat;
    if (lng < minLng) minLng = lng;
    if (lng > maxLng) maxLng = lng;
    if (lat < minLat) minLat = lat;
    if (lat > maxLat) maxLat = lat;
  }

  const avgLat = sumLat / vertices.length;
  const avgLng = sumLng / vertices.length;
  if (isPointInGeoJsonPolygon(avgLat, avgLng, polygon)) {
    return { latitude: Number(avgLat.toFixed(6)), longitude: Number(avgLng.toFixed(6)) };
  }

  const steps = 10;
  for (let iy = 1; iy < steps; iy += 1) {
    const lat = minLat + ((maxLat - minLat) * iy) / steps;
    for (let ix = 1; ix < steps; ix += 1) {
      const lng = minLng + ((maxLng - minLng) * ix) / steps;
      if (isPointInGeoJsonPolygon(lat, lng, polygon)) {
        return { latitude: Number(lat.toFixed(6)), longitude: Number(lng.toFixed(6)) };
      }
    }
  }

  return null;
}

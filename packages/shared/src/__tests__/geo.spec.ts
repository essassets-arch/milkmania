import { describe, expect, it } from 'vitest';
import {
  computePolygonBoundingBox,
  findZoneForCoordinates,
  geoJsonPolygonSchema,
  geoJsonPolygonToLeafletLatLngs,
  isPointInPolygon,
  isPointOnSegment,
  leafletLatLngsToGeoJsonPolygon,
  type LatLngTuple,
} from '../geo';

describe('geo helpers & point-in-polygon', () => {
  const leafletSquare: LatLngTuple[] = [
    [18.51, 73.84],
    [18.51, 73.87],
    [18.54, 73.87],
    [18.54, 73.84],
  ];

  const polygon = leafletLatLngsToGeoJsonPolygon(leafletSquare);

  it('converts Leaflet [lat, lng] to closed GeoJSON [lng, lat] and back cleanly', () => {
    expect(polygon.type).toBe('Polygon');
    expect(polygon.coordinates[0]).toEqual([
      [73.84, 18.51],
      [73.87, 18.51],
      [73.87, 18.54],
      [73.84, 18.54],
      [73.84, 18.51],
    ]);
    expect(geoJsonPolygonToLeafletLatLngs(polygon)).toEqual(leafletSquare);
    expect(geoJsonPolygonSchema.safeParse(polygon).success).toBe(true);
  });

  it('rejects polygons with fewer than 3 unique vertices or unclosed rings', () => {
    expect(() =>
      leafletLatLngsToGeoJsonPolygon([
        [18.51, 73.84],
        [18.52, 73.85],
      ]),
    ).toThrow();

    expect(() =>
      leafletLatLngsToGeoJsonPolygon([
        [18.51, 73.84],
        [18.51, 73.84],
        [18.52, 73.85],
      ]),
    ).toThrow();

    expect(
      geoJsonPolygonSchema.safeParse({
        type: 'Polygon',
        coordinates: [
          [
            [73.84, 18.51],
            [73.87, 18.51],
            [73.87, 18.54],
            [73.84, 18.54],
          ],
        ],
      }).success,
    ).toBe(false);
  });

  it('computes accurate bounding box', () => {
    expect(computePolygonBoundingBox(polygon)).toEqual({
      minLat: 18.51,
      maxLat: 18.54,
      minLng: 73.84,
      maxLng: 73.87,
    });
  });

  it('returns true for point strictly inside polygon and false for point outside', () => {
    expect(isPointInPolygon(18.525, 73.855, polygon)).toBe(true);
    expect(isPointInPolygon(18.55, 73.855, polygon)).toBe(false);
    expect(isPointInPolygon(18.525, 73.89, polygon)).toBe(false);
  });

  it('returns true for points on exact vertices and horizontal/vertical/diagonal edges', () => {
    expect(isPointInPolygon(18.51, 73.84, polygon)).toBe(true);
    expect(isPointInPolygon(18.51, 73.855, polygon)).toBe(true);
    expect(isPointInPolygon(18.525, 73.87, polygon)).toBe(true);

    const triangle = leafletLatLngsToGeoJsonPolygon([
      [18.5, 73.8],
      [18.6, 73.8],
      [18.5, 73.9],
    ]);
    // Midpoint of diagonal edge between (18.6, 73.8) and (18.5, 73.9)
    expect(isPointInPolygon(18.55, 73.85, triangle)).toBe(true);
  });

  it('respects interior hole rings', () => {
    const polygonWithHole = {
      type: 'Polygon' as const,
      coordinates: [
        [
          [73.8, 18.5],
          [73.9, 18.5],
          [73.9, 18.6],
          [73.8, 18.6],
          [73.8, 18.5],
        ] as [number, number][],
        [
          [73.83, 18.53],
          [73.87, 18.53],
          [73.87, 18.57],
          [73.83, 18.57],
          [73.83, 18.53],
        ] as [number, number][],
      ],
    };

    expect(isPointInPolygon(18.55, 73.85, polygonWithHole)).toBe(false);
    expect(isPointInPolygon(18.51, 73.81, polygonWithHole)).toBe(true);
  });

  it('handles concave L-shaped polygons and deterministic zone selection', () => {
    const lShape = leafletLatLngsToGeoJsonPolygon([
      [23.0, 72.5],
      [23.1, 72.5],
      [23.1, 72.55],
      [23.05, 72.55],
      [23.05, 72.6],
      [23.0, 72.6],
    ]);
    // Inside lower horizontal arm
    expect(isPointInPolygon(23.02, 72.58, lShape)).toBe(true);
    // Inside upper vertical arm
    expect(isPointInPolygon(23.08, 72.52, lShape)).toBe(true);
    // In the concave notch (inside bbox, outside polygon)
    expect(isPointInPolygon(23.08, 72.58, lShape)).toBe(false);

    const matched = findZoneForCoordinates(23.02, 72.58, [
      { id: 'zone_other', geoJsonPolygon: polygon, priority: 0 },
      { id: 'zone_l', geoJsonPolygon: lShape, priority: 1 },
    ]);
    expect(matched?.id).toBe('zone_l');
  });

  it('rejects degenerate collinear polygons', () => {
    expect(() =>
      leafletLatLngsToGeoJsonPolygon([
        [23.0, 72.5],
        [23.05, 72.55],
        [23.1, 72.6],
      ]),
    ).toThrow(/zero|single line|too small/i);
  });

  it('rejects degenerate collinear interior hole rings', () => {
    const polygonWithCollinearHole = {
      type: 'Polygon' as const,
      coordinates: [
        [
          [73.8, 18.5],
          [73.9, 18.5],
          [73.9, 18.6],
          [73.8, 18.6],
          [73.8, 18.5],
        ] as [number, number][],
        [
          [73.82, 18.52],
          [73.85, 18.55],
          [73.88, 18.58],
          [73.82, 18.52],
        ] as [number, number][],
      ],
    };

    const parsed = geoJsonPolygonSchema.safeParse(polygonWithCollinearHole);
    expect(parsed.success).toBe(false);
  });

  it('rejects invalid interior hole rings (outside, crossing, touching, identical, enclosing, overlapping, nested) and accepts valid 1-hole and 2-disjoint-hole polygons', () => {
    const outerRing: [number, number][] = [
      [73.8, 18.5],
      [73.9, 18.5],
      [73.9, 18.6],
      [73.8, 18.6],
      [73.8, 18.5],
    ];

    const holeOutside = {
      type: 'Polygon' as const,
      coordinates: [
        outerRing,
        [
          [74.0, 18.7],
          [74.1, 18.7],
          [74.1, 18.8],
          [74.0, 18.8],
          [74.0, 18.7],
        ] as [number, number][],
      ],
    };

    const holeCrossing = {
      type: 'Polygon' as const,
      coordinates: [
        outerRing,
        [
          [73.85, 18.55],
          [73.95, 18.55],
          [73.95, 18.65],
          [73.85, 18.65],
          [73.85, 18.55],
        ] as [number, number][],
      ],
    };

    const holeTouchingEdge = {
      type: 'Polygon' as const,
      coordinates: [
        outerRing,
        [
          [73.8, 18.52],
          [73.85, 18.52],
          [73.85, 18.57],
          [73.8, 18.57],
          [73.8, 18.52],
        ] as [number, number][],
      ],
    };

    const holeTouchingVertex = {
      type: 'Polygon' as const,
      coordinates: [
        outerRing,
        [
          [73.8, 18.5],
          [73.85, 18.52],
          [73.85, 18.57],
          [73.82, 18.57],
          [73.8, 18.5],
        ] as [number, number][],
      ],
    };

    const holeIdentical = {
      type: 'Polygon' as const,
      coordinates: [outerRing, [...outerRing]],
    };

    const outerInsideHole = {
      type: 'Polygon' as const,
      coordinates: [
        outerRing,
        [
          [73.7, 18.4],
          [74.0, 18.4],
          [74.0, 18.7],
          [73.7, 18.7],
          [73.7, 18.4],
        ] as [number, number][],
      ],
    };

    const overlappingHoles = {
      type: 'Polygon' as const,
      coordinates: [
        outerRing,
        [
          [73.82, 18.52],
          [73.86, 18.52],
          [73.86, 18.56],
          [73.82, 18.56],
          [73.82, 18.52],
        ] as [number, number][],
        [
          [73.84, 18.54],
          [73.88, 18.54],
          [73.88, 18.58],
          [73.84, 18.58],
          [73.84, 18.54],
        ] as [number, number][],
      ],
    };

    const nestedHoles = {
      type: 'Polygon' as const,
      coordinates: [
        outerRing,
        [
          [73.81, 18.51],
          [73.89, 18.51],
          [73.89, 18.59],
          [73.81, 18.59],
          [73.81, 18.51],
        ] as [number, number][],
        [
          [73.83, 18.53],
          [73.87, 18.53],
          [73.87, 18.57],
          [73.83, 18.57],
          [73.83, 18.53],
        ] as [number, number][],
      ],
    };

    const validOneHole = {
      type: 'Polygon' as const,
      coordinates: [
        outerRing,
        [
          [73.83, 18.53],
          [73.87, 18.53],
          [73.87, 18.57],
          [73.83, 18.57],
          [73.83, 18.53],
        ] as [number, number][],
      ],
    };

    const validTwoDisjointHoles = {
      type: 'Polygon' as const,
      coordinates: [
        outerRing,
        [
          [73.81, 18.51],
          [73.84, 18.51],
          [73.84, 18.54],
          [73.81, 18.54],
          [73.81, 18.51],
        ] as [number, number][],
        [
          [73.86, 18.56],
          [73.89, 18.56],
          [73.89, 18.59],
          [73.86, 18.59],
          [73.86, 18.56],
        ] as [number, number][],
      ],
    };

    expect(geoJsonPolygonSchema.safeParse(holeOutside).success).toBe(false);
    expect(geoJsonPolygonSchema.safeParse(holeCrossing).success).toBe(false);
    expect(geoJsonPolygonSchema.safeParse(holeTouchingEdge).success).toBe(false);
    expect(geoJsonPolygonSchema.safeParse(holeTouchingVertex).success).toBe(false);
    expect(geoJsonPolygonSchema.safeParse(holeIdentical).success).toBe(false);
    expect(geoJsonPolygonSchema.safeParse(outerInsideHole).success).toBe(false);
    expect(geoJsonPolygonSchema.safeParse(overlappingHoles).success).toBe(false);
    expect(geoJsonPolygonSchema.safeParse(nestedHoles).success).toBe(false);

    expect(geoJsonPolygonSchema.safeParse(validOneHole).success).toBe(true);
    expect(geoJsonPolygonSchema.safeParse(validTwoDisjointHoles).success).toBe(true);
    expect(isPointInPolygon(18.525, 73.825, validTwoDisjointHoles)).toBe(false);
    expect(isPointInPolygon(18.575, 73.875, validTwoDisjointHoles)).toBe(false);
    expect(isPointInPolygon(18.55, 73.85, validTwoDisjointHoles)).toBe(true);
  });

  it('maintains perpendicular distance precision on small ~10m polygons (~0.0001 deg)', () => {
    const smallSquare = leafletLatLngsToGeoJsonPolygon([
      [18.52, 73.85],
      [18.52, 73.8501],
      [18.5201, 73.8501],
      [18.5201, 73.85],
    ]);

    // Inside (~5m from each edge)
    expect(isPointInPolygon(18.52005, 73.85005, smallSquare)).toBe(true);
    // Exact vertex & edge midpoint
    expect(isPointInPolygon(18.52, 73.85, smallSquare)).toBe(true);
    expect(isPointInPolygon(18.52, 73.85005, smallSquare)).toBe(true);
    // ~1m outside (0.00001 deg) must NOT falsely match as on-edge
    expect(isPointInPolygon(18.51999, 73.85005, smallSquare)).toBe(false);
    expect(isPointInPolygon(18.52005, 73.84999, smallSquare)).toBe(false);
    expect(isPointInPolygon(18.52011, 73.85005, smallSquare)).toBe(false);

    // Small ~10m right triangle with diagonal hypotenuse
    const smallTriangle = leafletLatLngsToGeoJsonPolygon([
      [18.52, 73.85],
      [18.5201, 73.85],
      [18.52, 73.8501],
    ]);
    // Inside
    expect(isPointInPolygon(18.52002, 73.85002, smallTriangle)).toBe(true);
    // On diagonal midpoint
    expect(isPointInPolygon(18.52005, 73.85005, smallTriangle)).toBe(true);
    // ~1m outside diagonal hypotenuse
    expect(isPointInPolygon(18.52006, 73.85006, smallTriangle)).toBe(false);
  });

  it('rejects self-crossing bowtie and touching/collinear self-intersecting polygons while allowing concave U-shape', () => {
    const asymmetricBowtie = {
      type: 'Polygon' as const,
      coordinates: [
        [
          [0, 0],
          [3, 2],
          [3, 0],
          [0, 1],
          [0, 0],
        ] as [number, number][],
      ],
    };

    const symmetricBowtie = {
      type: 'Polygon' as const,
      coordinates: [
        [
          [0, 0],
          [2, 2],
          [2, 0],
          [0, 2],
          [0, 0],
        ] as [number, number][],
      ],
    };

    const tTouchingRing = {
      type: 'Polygon' as const,
      coordinates: [
        [
          [0, 0],
          [4, 0],
          [4, 4],
          [2, 0],
          [0, 4],
          [0, 0],
        ] as [number, number][],
      ],
    };

    const figureEightPinch = {
      type: 'Polygon' as const,
      coordinates: [
        [
          [0, 0],
          [2, 2],
          [0, 4],
          [4, 4],
          [2, 2],
          [4, 0],
          [0, 0],
        ] as [number, number][],
      ],
    };

    const collinearOverlapRing = {
      type: 'Polygon' as const,
      coordinates: [
        [
          [0, 0],
          [4, 0],
          [4, 2],
          [1, 2],
          [1, 0],
          [3, 0],
          [3, 1],
          [0, 1],
          [0, 0],
        ] as [number, number][],
      ],
    };

    expect(geoJsonPolygonSchema.safeParse(asymmetricBowtie).success).toBe(false);
    expect(geoJsonPolygonSchema.safeParse(symmetricBowtie).success).toBe(false);
    expect(geoJsonPolygonSchema.safeParse(tTouchingRing).success).toBe(false);
    expect(geoJsonPolygonSchema.safeParse(figureEightPinch).success).toBe(false);
    expect(geoJsonPolygonSchema.safeParse(collinearOverlapRing).success).toBe(false);

    expect(() =>
      leafletLatLngsToGeoJsonPolygon([
        [0, 0],
        [2, 3],
        [0, 3],
        [1, 0],
      ]),
    ).toThrow(/cross itself/i);
    expect(() =>
      leafletLatLngsToGeoJsonPolygon([
        [0, 0],
        [2, 2],
        [0, 2],
        [2, 0],
      ]),
    ).toThrow();

    // Valid concave U-shaped polygon must pass schema, Leaflet helper, and point-in-polygon
    const uShape = leafletLatLngsToGeoJsonPolygon([
      [23.0, 72.5],
      [23.1, 72.5],
      [23.1, 72.53],
      [23.03, 72.53],
      [23.03, 72.57],
      [23.1, 72.57],
      [23.1, 72.6],
      [23.0, 72.6],
    ]);
    expect(geoJsonPolygonSchema.safeParse(uShape).success).toBe(true);
    expect(isPointInPolygon(23.08, 72.515, uShape)).toBe(true);
    expect(isPointInPolygon(23.08, 72.585, uShape)).toBe(true);
    expect(isPointInPolygon(23.015, 72.55, uShape)).toBe(true);
    expect(isPointInPolygon(23.07, 72.55, uShape)).toBe(false);
  });

  it('matches perpendicular edge tolerance across ~5.5m, ~11m triangles and long segments', () => {
    const triangle5m = leafletLatLngsToGeoJsonPolygon([
      [18.5, 73.8],
      [18.50005, 73.8],
      [18.5, 73.80005],
    ]);
    expect(isPointInPolygon(18.500035, 73.800035, triangle5m)).toBe(false);

    const triangle11m = leafletLatLngsToGeoJsonPolygon([
      [18.5, 73.8],
      [18.5001, 73.8],
      [18.5, 73.8001],
    ]);
    expect(isPointInPolygon(18.500053, 73.800053, triangle11m)).toBe(false);

    expect(isPointOnSegment(10, 10 + 1e-10, 0, 0, 20, 20)).toBe(true);
    expect(isPointOnSegment(10, 20, 10, 20, 10, 20)).toBe(true);
    expect(isPointOnSegment(10.001, 20, 10, 20, 10, 20)).toBe(false);
  });
});

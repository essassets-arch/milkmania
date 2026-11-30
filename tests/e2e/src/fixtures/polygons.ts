import type { GeoJsonPolygon, LatLng } from '../helpers/geo.ts';

// Primary closed polygon around South Delhi / Green Park (distinct from neighboring zones)
export const ZONE_ALPHA_POLYGON: GeoJsonPolygon = {
  type: 'Polygon',
  coordinates: [
    [
      [77.200, 28.550],
      [77.220, 28.550],
      [77.220, 28.570],
      [77.200, 28.570],
      [77.200, 28.550],
    ],
  ],
};

export const ZONE_ALPHA_LEAFLET_RING: LatLng[] = [
  [28.550, 77.200],
  [28.550, 77.220],
  [28.570, 77.220],
  [28.570, 77.200],
];

export const POINT_INSIDE_ALPHA = { latitude: 28.560, longitude: 77.210 };
export const POINT_ON_ALPHA_EDGE = { latitude: 28.550, longitude: 77.210 };
export const POINT_OUTSIDE_ALL = { latitude: 28.700, longitude: 77.400 };

// Secondary non-overlapping zone
export const ZONE_BETA_POLYGON: GeoJsonPolygon = {
  type: 'Polygon',
  coordinates: [
    [
      [77.230, 28.550],
      [77.250, 28.550],
      [77.250, 28.570],
      [77.230, 28.570],
      [77.230, 28.550],
    ],
  ],
};
export const POINT_INSIDE_BETA = { latitude: 28.560, longitude: 77.240 };

// Concave L-shaped polygon (notch in upper-right quadrant [77.11..77.12, 28.61..28.62])
export const CONCAVE_L_POLYGON: GeoJsonPolygon = {
  type: 'Polygon',
  coordinates: [
    [
      [77.100, 28.600],
      [77.120, 28.600],
      [77.120, 28.610],
      [77.110, 28.610],
      [77.110, 28.620],
      [77.100, 28.620],
      [77.100, 28.600],
    ],
  ],
};
export const CONCAVE_INSIDE_ARM = { latitude: 28.615, longitude: 77.105 };
export const CONCAVE_OUTSIDE_NOTCH = { latitude: 28.615, longitude: 77.115 };

// Invalid negative polygon fixtures
export const UNCLOSED_POLYGON: GeoJsonPolygon = {
  type: 'Polygon',
  coordinates: [
    [
      [77.200, 28.550],
      [77.220, 28.550],
      [77.220, 28.570],
      [77.200, 28.570],
    ],
  ],
};

export const TOO_FEW_VERTICES_POLYGON: GeoJsonPolygon = {
  type: 'Polygon',
  coordinates: [
    [
      [77.200, 28.550],
      [77.220, 28.550],
      [77.200, 28.550],
    ],
  ],
};

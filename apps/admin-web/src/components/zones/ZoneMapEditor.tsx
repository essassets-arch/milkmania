'use client';

import React, { useEffect, useRef } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import '@geoman-io/leaflet-geoman-free';
import '@geoman-io/leaflet-geoman-free/dist/leaflet-geoman.css';
import {
  geoJsonPolygonToLeafletLatLngs,
  leafletLatLngsToGeoJsonPolygon,
  type GeoJsonPolygon,
  type LatLngTuple,
} from '@milkmania/shared';
import { env } from '@/lib/env';
import type { DeliveryZoneDto } from '@/lib/types';

type GeomanLayer = L.Polygon & {
  pm?: {
    enable: (opts?: Record<string, unknown>) => void;
    disable: () => void;
  };
};

type GeomanMap = L.Map & {
  pm: {
    addControls: (opts: Record<string, unknown>) => void;
    setGlobalOptions?: (opts: Record<string, unknown>) => void;
    enableDraw: (shape: string, opts?: Record<string, unknown>) => void;
    disableDraw: () => void;
    globalDrawModeEnabled?: () => boolean;
    globalEditModeEnabled?: () => boolean;
  };
};

function extractOuterLatLngs(layer: L.Polygon): LatLngTuple[] {
  const raw = layer.getLatLngs();
  const ring = Array.isArray(raw[0])
    ? (raw[0] as L.LatLng[])
    : (raw as L.LatLng[]);
  return ring.map((pt) => [Number(pt.lat.toFixed(6)), Number(pt.lng.toFixed(6))]);
}

export function ZoneMapEditor({
  zones,
  selectedZoneId,
  draftPolygon,
  draftColor,
  testPin,
  testPinMode,
  drawTrigger,
  focusLocation,
  onSelectZone,
  onPolygonChange,
  onPolygonValidationError,
  onMapTestClick,
}: {
  zones: DeliveryZoneDto[];
  selectedZoneId: string | null;
  draftPolygon: GeoJsonPolygon | null;
  draftColor: string;
  testPin: { lat: number; lng: number } | null;
  testPinMode: boolean;
  drawTrigger: number;
  focusLocation?: {
    lat: number;
    lng: number;
    boundingBox?: [number, number, number, number];
    seq: number;
  } | null;
  onSelectZone: (zone: DeliveryZoneDto) => void;
  onPolygonChange: (polygon: GeoJsonPolygon | null) => void;
  onPolygonValidationError: (msg: string) => void;
  onMapTestClick: (lat: number, lng: number) => void;
}) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<GeomanMap | null>(null);
  const zonesLayerGroupRef = useRef<L.LayerGroup | null>(null);
  const draftLayerRef = useRef<GeomanLayer | null>(null);
  const pinLayerRef = useRef<L.Marker | null>(null);
  const hasFitInitialRef = useRef(false);
  const isDrawingRef = useRef(false);
  const internalEditPolygonRef = useRef<GeoJsonPolygon | null>(null);
  const lastRenderedPolygonRef = useRef<GeoJsonPolygon | null>(null);

  const testPinModeRef = useRef(testPinMode);
  testPinModeRef.current = testPinMode;
  const onMapTestClickRef = useRef(onMapTestClick);
  onMapTestClickRef.current = onMapTestClick;
  const onSelectZoneRef = useRef(onSelectZone);
  onSelectZoneRef.current = onSelectZone;
  const onPolygonChangeRef = useRef(onPolygonChange);
  onPolygonChangeRef.current = onPolygonChange;
  const onPolygonValidationErrorRef = useRef(onPolygonValidationError);
  onPolygonValidationErrorRef.current = onPolygonValidationError;

  // Initialize Leaflet + Geoman once
  useEffect(() => {
    const el = containerRef.current;
    if (!el || mapRef.current) return;

    const map = L.map(el, {
      center: [18.525, 73.855],
      zoom: 12,
      zoomControl: true,
    }) as GeomanMap;

    L.tileLayer(env.mapTileUrl, {
      attribution: '&copy; OpenStreetMap contributors',
      maxZoom: 19,
    }).addTo(map);

    map.pm.setGlobalOptions?.({
      snappable: true,
      snapDistance: 15,
      finishOn: 'dblclick',
    });

    map.pm.addControls({
      position: 'topleft',
      drawMarker: false,
      drawCircleMarker: false,
      drawPolyline: false,
      drawRectangle: true,
      drawPolygon: true,
      drawCircle: false,
      drawText: false,
      editMode: false,
      dragMode: false,
      cutPolygon: false,
      removalMode: false,
      rotateMode: false,
    });

    const zonesGroup = L.layerGroup().addTo(map);
    zonesLayerGroupRef.current = zonesGroup;
    mapRef.current = map;

    map.on('pm:drawstart', () => {
      isDrawingRef.current = true;
    });

    map.on('pm:drawend', () => {
      isDrawingRef.current = false;
    });

    map.on('pm:create', (e: { layer: L.Layer }) => {
      const created = e.layer;
      if (!(created instanceof L.Polygon)) {
        map.removeLayer(created);
        return;
      }
      try {
        const latLngs = extractOuterLatLngs(created);
        const geo = leafletLatLngsToGeoJsonPolygon(latLngs);
        map.removeLayer(created);
        onPolygonValidationErrorRef.current('');
        onPolygonChangeRef.current(geo);
      } catch (err) {
        map.removeLayer(created);
        onPolygonValidationErrorRef.current(
          err instanceof Error
            ? err.message
            : 'Please draw a valid closed shape with at least 3 corners.',
        );
      }
    });

    map.on('click', (e: L.LeafletMouseEvent) => {
      if (testPinModeRef.current) {
        onMapTestClickRef.current(
          Number(e.latlng.lat.toFixed(6)),
          Number(e.latlng.lng.toFixed(6)),
        );
      }
    });

    return () => {
      map.remove();
      mapRef.current = null;
      zonesLayerGroupRef.current = null;
      draftLayerRef.current = null;
      pinLayerRef.current = null;
    };
  }, []);

  // Trigger polygon draw mode from external button
  useEffect(() => {
    if (drawTrigger <= 0 || !mapRef.current) return;
    mapRef.current.pm.enableDraw('Polygon', {
      snappable: true,
      snapDistance: 15,
      finishOn: 'dblclick',
      templineStyle: { color: '#0E7A3E' },
      hintlineStyle: { color: '#0E7A3E', dashArray: [5, 5] },
      pathOptions: { color: '#0E7A3E', fillColor: '#0E7A3E', fillOpacity: 0.2 },
    });
  }, [drawTrigger]);

  // Render saved zones
  useEffect(() => {
    const map = mapRef.current;
    const group = zonesLayerGroupRef.current;
    if (!map || !group) return;

    group.clearLayers();
    const boundsPoints: L.LatLngExpression[] = [];

    for (const zone of zones) {
      if (zone.id === selectedZoneId && draftPolygon) {
        continue;
      }
      const ring = geoJsonPolygonToLeafletLatLngs(zone.geoJsonPolygon);
      if (ring.length < 3) continue;
      ring.forEach((pt) => boundsPoints.push(pt));

      const poly = L.polygon(ring, {
        color: zone.isActive ? zone.color : '#7A6859',
        fillColor: zone.isActive ? zone.color : '#7A6859',
        fillOpacity: zone.id === selectedZoneId ? 0.35 : 0.18,
        weight: zone.id === selectedZoneId ? 3 : 2,
        dashArray: zone.isActive ? undefined : '6 4',
      });

      const partnerLabel = zone.assignedDeliveryBoy
        ? zone.assignedDeliveryBoy.fullName
        : 'No partner assigned';
      const tooltipEl = document.createElement('div');
      tooltipEl.style.fontSize = '12px';
      const titleEl = document.createElement('strong');
      titleEl.textContent = zone.name;
      tooltipEl.appendChild(titleEl);
      tooltipEl.appendChild(document.createElement('br'));
      tooltipEl.appendChild(document.createTextNode(partnerLabel));

      poly.bindTooltip(tooltipEl, { sticky: true });

      poly.on('click', () => {
        if (
          testPinModeRef.current ||
          isDrawingRef.current ||
          map.pm.globalDrawModeEnabled?.() ||
          map.pm.globalEditModeEnabled?.()
        ) {
          return;
        }
        onSelectZoneRef.current(zone);
      });

      poly.addTo(group);
    }

    if (!hasFitInitialRef.current && boundsPoints.length > 0) {
      hasFitInitialRef.current = true;
      map.fitBounds(L.latLngBounds(boundsPoints), { padding: [32, 32], maxZoom: 14 });
    }
  }, [zones, selectedZoneId, draftPolygon]);

  // Render editable draft polygon
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (
      draftPolygon &&
      draftLayerRef.current &&
      (internalEditPolygonRef.current === draftPolygon ||
        lastRenderedPolygonRef.current === draftPolygon)
    ) {
      internalEditPolygonRef.current = null;
      const nextColor = draftColor || '#0E7A3E';
      draftLayerRef.current.setStyle({ color: nextColor, fillColor: nextColor });
      return;
    }

    internalEditPolygonRef.current = null;

    if (draftLayerRef.current) {
      draftLayerRef.current.pm?.disable();
      map.removeLayer(draftLayerRef.current);
      draftLayerRef.current = null;
    }

    if (!draftPolygon) {
      lastRenderedPolygonRef.current = null;
      return;
    }

    const ring = geoJsonPolygonToLeafletLatLngs(draftPolygon);
    if (ring.length < 3) {
      lastRenderedPolygonRef.current = null;
      return;
    }

    const layer = L.polygon(ring, {
      color: draftColor || '#0E7A3E',
      fillColor: draftColor || '#0E7A3E',
      fillOpacity: 0.28,
      weight: 3,
    }) as GeomanLayer;

    layer.addTo(map);
    layer.pm?.enable({
      allowSelfIntersection: false,
      snappable: true,
    });

    layer.on('pm:edit', () => {
      try {
        const latLngs = extractOuterLatLngs(layer);
        const geo = leafletLatLngsToGeoJsonPolygon(latLngs);
        internalEditPolygonRef.current = geo;
        lastRenderedPolygonRef.current = geo;
        onPolygonValidationErrorRef.current('');
        onPolygonChangeRef.current(geo);
      } catch (err) {
        onPolygonValidationErrorRef.current(
          err instanceof Error ? err.message : 'Please keep a valid boundary shape.',
        );
      }
    });

    lastRenderedPolygonRef.current = draftPolygon;
    draftLayerRef.current = layer;
    map.fitBounds(layer.getBounds(), { padding: [48, 48], maxZoom: 15 });
  }, [draftPolygon, draftColor]);

  // Render test pin marker
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (pinLayerRef.current) {
      map.removeLayer(pinLayerRef.current);
      pinLayerRef.current = null;
    }

    if (!testPin) return;

    const icon = L.divIcon({
      className: 'organic-hills-pin',
      html: `<div style="width:26px;height:26px;border-radius:9999px;background:#0E7A3E;border:3px solid #FFFFFF;box-shadow:0 2px 8px rgba(0,0,0,0.35);"></div>`,
      iconSize: [26, 26],
      iconAnchor: [13, 13],
    });

    const marker = L.marker([testPin.lat, testPin.lng], { icon }).addTo(map);
    pinLayerRef.current = marker;
    map.panTo([testPin.lat, testPin.lng]);
  }, [testPin]);

  // Smoothly pan/zoom map when user picks a city/locality search result
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !focusLocation) return;
    if (focusLocation.boundingBox) {
      const [south, north, west, east] = focusLocation.boundingBox;
      map.fitBounds(
        [
          [south, west],
          [north, east],
        ],
        { padding: [24, 24], maxZoom: 15, animate: true },
      );
    } else {
      map.flyTo([focusLocation.lat, focusLocation.lng], 14, { duration: 0.85 });
    }
  }, [focusLocation]);

  return (
    <div
      ref={containerRef}
      aria-label="Interactive delivery area map"
      className={`h-[440px] w-full rounded-xl border border-hills-border lg:h-[620px] ${
        testPinMode ? 'cursor-crosshair' : ''
      }`}
    />
  );
}

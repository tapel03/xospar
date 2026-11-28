// Highlighted areas for events. Add GeoJSON shapes (e.g. from Natural Earth) to SHAPES to shade a region.
// Coordinates are [longitude, latitude].

export const SEV_COLOR = { High: '#FF5F6D', Medium: '#F5B54A', Low: '#8C9696' };


// Shaded areas, keyed by event id. Calendar releases are points, so none have a shape today.
const SHAPES = {};

/** GeoJSON the map draws as shaded areas. Only events that have a shape get one. */
export function regionCollection(events) {
  return {
    type: 'FeatureCollection',
    features: events.filter((e) => SHAPES[e.id]).map((e) => ({
      type: 'Feature',
      properties: { id: e.id, severity: e.severity, color: SEV_COLOR[e.severity] || SEV_COLOR.Low },
      geometry: SHAPES[e.id],
    })),
  };
}
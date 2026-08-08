const turfDistance = require('@turf/distance').default;
const { point } = require('@turf/helpers');
const AppError = require('./AppError');

// Mongo needs GeoJSON ([lng, lat]) for a 2dsphere index; the API speaks {lat, lng}.
function toPoint(input, field = 'location') {
  if (!input || typeof input !== 'object') throw new AppError(400, `${field} must be an object {lat, lng}`);
  const lat = Number(input.lat);
  const lng = Number(input.lng);
  if (!Number.isFinite(lat) || lat < -90 || lat > 90) throw new AppError(400, `${field}.lat must be a number between -90 and 90`);
  if (!Number.isFinite(lng) || lng < -180 || lng > 180) throw new AppError(400, `${field}.lng must be a number between -180 and 180`);
  return { type: 'Point', coordinates: [lng, lat] };
}

function toLatLng(geoPoint) {
  if (!geoPoint || !Array.isArray(geoPoint.coordinates)) return null;
  const [lng, lat] = geoPoint.coordinates;
  return { lat, lng };
}

function distanceMeters(a, b) {
  return turfDistance(point(a.coordinates), point(b.coordinates), { units: 'meters' });
}

module.exports = { toPoint, toLatLng, distanceMeters };

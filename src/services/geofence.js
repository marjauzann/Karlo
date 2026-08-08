const env = require('../config/env');
const { distanceMeters } = require('../utils/geo');

/**
 * Compares a truck's new position against its linked order destination and
 * returns the geofence transition, if any.
 *
 * arrival   = was outside (or unknown) -> now inside the radius
 * departure = was inside               -> now outside the radius
 */
function evaluate(truck, order, radius = env.geofenceRadiusMeters) {
  if (!order) return null;

  const distance = distanceMeters(truck.location, order.destination);
  const previous = truck.geofence.state;
  const current = distance <= radius ? 'inside' : 'outside';

  let event = null;
  if (previous !== current) {
    if (current === 'inside') event = 'arrival';
    else if (previous === 'inside') event = 'departure';
  }

  truck.geofence.state = current;
  truck.geofence.lastDistanceMeters = Math.round(distance * 100) / 100;
  if (event) {
    truck.geofence.lastEvent = event;
    truck.geofence.lastEventAt = new Date();
    // ponytail: console log + flag on the truck. Push to an events collection or a
    // webhook/queue when someone actually needs the history.
    console.log(
      `[geofence] ${event.toUpperCase()} truck=${truck.policeNumber} order=${order._id} distance=${truck.geofence.lastDistanceMeters}m radius=${radius}m`
    );
  }

  return { event, distanceMeters: truck.geofence.lastDistanceMeters, state: current, radiusMeters: radius };
}

module.exports = { evaluate };

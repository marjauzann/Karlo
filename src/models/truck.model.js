const { Schema, model } = require('mongoose');
const pointSchema = require('./point.schema');
const { toLatLng } = require('../utils/geo');

const TRUCK_TYPES = ['pickup', 'box', 'flatbed', 'tanker', 'trailer'];
const GEOFENCE_STATES = ['unknown', 'inside', 'outside'];

const truckSchema = new Schema(
  {
    policeNumber: { type: String, required: true, unique: true, trim: true, uppercase: true },
    truckType: { type: String, required: true, enum: TRUCK_TYPES },
    location: { type: pointSchema, required: true },
    owner: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    // Order this truck is currently delivering. Drives the geofence check.
    currentOrder: { type: Schema.Types.ObjectId, ref: 'Order', default: null, index: true },
    geofence: {
      state: { type: String, enum: GEOFENCE_STATES, default: 'unknown' },
      lastEvent: { type: String, enum: ['arrival', 'departure', null], default: null },
      lastEventAt: { type: Date, default: null },
      lastDistanceMeters: { type: Number, default: null },
    },
  },
  { timestamps: true }
);

truckSchema.index({ location: '2dsphere' });

truckSchema.set('toJSON', {
  virtuals: true,
  transform: (_doc, ret) => {
    ret.id = ret._id;
    delete ret._id;
    delete ret.__v;
    ret.location = toLatLng(ret.location);
    return ret;
  },
});

module.exports = model('Truck', truckSchema);
module.exports.TRUCK_TYPES = TRUCK_TYPES;

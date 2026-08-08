const { Schema } = require('mongoose');

// GeoJSON Point. Stored as [lng, lat] so a 2dsphere index can be applied.
const pointSchema = new Schema(
  {
    type: { type: String, enum: ['Point'], default: 'Point', required: true },
    coordinates: {
      type: [Number],
      required: true,
      validate: {
        validator: (v) => Array.isArray(v) && v.length === 2 && v.every(Number.isFinite),
        message: 'coordinates must be [lng, lat]',
      },
    },
  },
  { _id: false }
);

module.exports = pointSchema;

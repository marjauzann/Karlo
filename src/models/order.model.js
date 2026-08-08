const { Schema, model } = require('mongoose');
const pointSchema = require('./point.schema');
const { toLatLng } = require('../utils/geo');

const ORDER_STATUSES = ['created', 'start', 'done'];

// Allowed forward-only transitions. Anything else is rejected.
const STATUS_TRANSITIONS = {
  created: ['start'],
  start: ['done'],
  done: [],
};

const orderSchema = new Schema(
  {
    status: { type: String, enum: ORDER_STATUSES, default: 'created', index: true },
    item: { type: String, required: true, trim: true },
    destination: { type: pointSchema, required: true },
    user: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  },
  { timestamps: true }
);

orderSchema.index({ destination: '2dsphere' });

orderSchema.set('toJSON', {
  virtuals: true,
  transform: (_doc, ret) => {
    ret.id = ret._id;
    delete ret._id;
    delete ret.__v;
    ret.destination = toLatLng(ret.destination);
    return ret;
  },
});

module.exports = model('Order', orderSchema);
module.exports.ORDER_STATUSES = ORDER_STATUSES;
module.exports.STATUS_TRANSITIONS = STATUS_TRANSITIONS;

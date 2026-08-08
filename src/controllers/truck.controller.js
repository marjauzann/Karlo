const Truck = require('../models/truck.model');
const { TRUCK_TYPES } = require('../models/truck.model');
const Order = require('../models/order.model');
const AppError = require('../utils/AppError');
const asyncHandler = require('../utils/asyncHandler');
const { toPoint, toLatLng, distanceMeters } = require('../utils/geo');
const geofence = require('../services/geofence');

async function findOwnTruck(req) {
  const truck = await Truck.findOne({ _id: req.params.id, owner: req.user._id });
  if (!truck) throw new AppError(404, 'Truck not found');
  return truck;
}

// An order may only be linked to a truck by the user who owns both.
async function resolveOrder(req, orderId) {
  if (orderId === null) return null;
  const order = await Order.findOne({ _id: orderId, user: req.user._id });
  if (!order) throw new AppError(404, 'Order not found');
  return order;
}

exports.list = asyncHandler(async (req, res) => {
  const limit = Math.min(Number(req.query.limit) || 50, 200);
  const skip = Number(req.query.skip) || 0;
  const filter = { owner: req.user._id, ...(req.query.truckType ? { truckType: req.query.truckType } : {}) };

  const [data, total] = await Promise.all([
    Truck.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit),
    Truck.countDocuments(filter),
  ]);
  res.json({ data, meta: { total, limit, skip } });
});

exports.create = asyncHandler(async (req, res) => {
  const { policeNumber, truckType, location, currentOrder } = req.body;
  if (!policeNumber) throw new AppError(400, 'policeNumber is required');
  if (!TRUCK_TYPES.includes(truckType)) throw new AppError(400, `truckType must be one of: ${TRUCK_TYPES.join(', ')}`);

  const order = currentOrder ? await resolveOrder(req, currentOrder) : null;
  const truck = await Truck.create({
    policeNumber,
    truckType,
    location: toPoint(location),
    owner: req.user._id,
    currentOrder: order ? order._id : null,
  });
  res.status(201).json({ data: truck });
});

exports.get = asyncHandler(async (req, res) => {
  res.json({ data: await findOwnTruck(req) });
});

exports.update = asyncHandler(async (req, res) => {
  const truck = await findOwnTruck(req);
  const { policeNumber, truckType, location, currentOrder } = req.body;

  if (policeNumber !== undefined) truck.policeNumber = policeNumber;
  if (truckType !== undefined) {
    if (!TRUCK_TYPES.includes(truckType)) throw new AppError(400, `truckType must be one of: ${TRUCK_TYPES.join(', ')}`);
    truck.truckType = truckType;
  }
  if (location !== undefined) truck.location = toPoint(location);
  if (currentOrder !== undefined) {
    const order = await resolveOrder(req, currentOrder);
    truck.currentOrder = order ? order._id : null;
    // Different order means the old inside/outside verdict is meaningless.
    truck.geofence.state = 'unknown';
  }

  await truck.save();
  res.json({ data: truck });
});

exports.remove = asyncHandler(async (req, res) => {
  const truck = await findOwnTruck(req);
  await truck.deleteOne();
  res.json({ data: { message: 'Truck deleted', id: String(truck._id) } });
});

exports.updateLocation = asyncHandler(async (req, res) => {
  const truck = await findOwnTruck(req);
  truck.location = toPoint(req.body.location !== undefined ? req.body.location : req.body);

  const order = truck.currentOrder ? await Order.findById(truck.currentOrder) : null;
  const result = geofence.evaluate(truck, order);
  await truck.save();

  res.json({ data: { truck, geofence: result } });
});

exports.distanceToOrder = asyncHandler(async (req, res) => {
  const truck = await findOwnTruck(req);
  const orderId = req.params.orderId || req.query.orderId || truck.currentOrder;
  if (!orderId) throw new AppError(400, 'No order to measure against: pass an orderId or link one via currentOrder');

  const order = await resolveOrder(req, String(orderId));
  const meters = distanceMeters(truck.location, order.destination);

  res.json({
    data: {
      truck: { id: String(truck._id), policeNumber: truck.policeNumber, location: toLatLng(truck.location) },
      order: { id: String(order._id), status: order.status, destination: toLatLng(order.destination) },
      distance: { meters: Math.round(meters * 100) / 100, kilometers: Math.round(meters / 10) / 100 },
    },
  });
});

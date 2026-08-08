const Order = require('../models/order.model');
const Truck = require('../models/truck.model');
const { STATUS_TRANSITIONS, ORDER_STATUSES } = require('../models/order.model');
const AppError = require('../utils/AppError');
const asyncHandler = require('../utils/asyncHandler');
const { toPoint } = require('../utils/geo');

// Every lookup is scoped to the logged-in user, so a foreign id simply reads as "not found".
async function findOwnOrder(req) {
  const order = await Order.findOne({ _id: req.params.id, user: req.user._id });
  if (!order) throw new AppError(404, 'Order not found');
  return order;
}

exports.list = asyncHandler(async (req, res) => {
  const { status } = req.query;
  if (status && !ORDER_STATUSES.includes(status)) throw new AppError(400, `status must be one of: ${ORDER_STATUSES.join(', ')}`);

  const limit = Math.min(Number(req.query.limit) || 50, 200);
  const skip = Number(req.query.skip) || 0;
  const filter = { user: req.user._id, ...(status ? { status } : {}) };

  const [data, total] = await Promise.all([
    Order.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit),
    Order.countDocuments(filter),
  ]);
  res.json({ data, meta: { total, limit, skip } });
});

exports.create = asyncHandler(async (req, res) => {
  const { item, destination, status } = req.body;
  if (!item) throw new AppError(400, 'item is required');
  if (status && status !== 'created') throw new AppError(400, 'New orders always start with status "created"');

  const order = await Order.create({
    item,
    destination: toPoint(destination, 'destination'),
    user: req.user._id,
  });
  res.status(201).json({ data: order });
});

exports.get = asyncHandler(async (req, res) => {
  res.json({ data: await findOwnOrder(req) });
});

exports.update = asyncHandler(async (req, res) => {
  const order = await findOwnOrder(req);
  const { item, destination, status } = req.body;

  if (status !== undefined) throw new AppError(400, 'Use PATCH /orders/:id/status to change the status');
  if (item !== undefined) order.item = item;
  if (destination !== undefined) order.destination = toPoint(destination, 'destination');

  await order.save();
  res.json({ data: order });
});

exports.remove = asyncHandler(async (req, res) => {
  const order = await findOwnOrder(req);
  await order.deleteOne();
  // Trucks must not keep pointing at a deleted order.
  await Truck.updateMany({ currentOrder: order._id }, { $set: { currentOrder: null } });
  res.json({ data: { message: 'Order deleted', id: String(order._id) } });
});

exports.updateStatus = asyncHandler(async (req, res) => {
  const order = await findOwnOrder(req);
  const { status } = req.body;

  if (!ORDER_STATUSES.includes(status)) throw new AppError(400, `status must be one of: ${ORDER_STATUSES.join(', ')}`);
  const allowed = STATUS_TRANSITIONS[order.status];
  if (!allowed.includes(status)) {
    throw new AppError(422, `Invalid status transition: "${order.status}" -> "${status}". Allowed from "${order.status}": ${allowed.join(', ') || 'none'}`);
  }

  order.status = status;
  await order.save();
  res.json({ data: order });
});

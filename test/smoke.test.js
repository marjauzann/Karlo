/* End-to-end smoke test. Runs against MONGODB_URI_TEST (default: a throwaway db)
   and asserts the auth, ownership, status-transition and geofence rules. */
const assert = require('node:assert/strict');

process.env.MONGODB_URI = process.env.MONGODB_URI_TEST || 'mongodb://127.0.0.1:27017/star_karlo_test';

const app = require('../src/app');
const { connect, mongoose } = require('../src/config/db');
const User = require('../src/models/user.model');
const Order = require('../src/models/order.model');
const Truck = require('../src/models/truck.model');

let base;
let server;

async function call(method, path, { token, body } = {}) {
  const res = await fetch(`${base}${path}`, {
    method,
    headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  return { status: res.status, json: await res.json() };
}

async function main() {
  await connect();
  await Promise.all([User.deleteMany({}), Order.deleteMany({}), Truck.deleteMany({})]);
  server = app.listen(0);
  base = `http://127.0.0.1:${server.address().port}`;

  // register + login
  assert.equal((await call('POST', '/register', { body: { fullname: 'A', username: 'alice', password: 'password123' } })).status, 201);
  assert.equal((await call('POST', '/register', { body: { fullname: 'B', username: 'bob', password: 'password123' } })).status, 201);
  assert.equal((await call('POST', '/register', { body: { fullname: 'A', username: 'alice', password: 'password123' } })).status, 409, 'duplicate username');
  assert.equal((await call('POST', '/login', { body: { username: 'alice', password: 'wrong' } })).status, 401);

  const alice = (await call('POST', '/login', { body: { username: 'alice', password: 'password123' } })).json.data.token;
  const bob = (await call('POST', '/login', { body: { username: 'bob', password: 'password123' } })).json.data.token;
  assert.equal((await call('GET', '/orders')).status, 401, 'no token rejected');

  // orders are scoped to the owner
  const destination = { lat: -6.175392, lng: 106.827153 };
  const order = (await call('POST', '/orders', { token: alice, body: { item: 'Semen', destination } })).json.data;
  assert.equal(order.status, 'created');
  assert.deepEqual(order.destination, destination, 'destination round-trips as {lat, lng}');
  assert.equal((await call('GET', '/orders', { token: bob })).json.data.length, 0, 'bob cannot see the orders of alice');
  assert.equal((await call('GET', `/orders/${order.id}`, { token: bob })).status, 404);
  assert.equal((await call('DELETE', `/orders/${order.id}`, { token: bob })).status, 404);

  // status transitions: created -> start -> done, no jumps, no going back
  assert.equal((await call('PATCH', `/orders/${order.id}/status`, { token: alice, body: { status: 'done' } })).status, 422, 'created -> done rejected');
  assert.equal((await call('PATCH', `/orders/${order.id}/status`, { token: alice, body: { status: 'start' } })).status, 200);
  assert.equal((await call('PATCH', `/orders/${order.id}/status`, { token: alice, body: { status: 'created' } })).status, 422, 'start -> created rejected');
  assert.equal((await call('PATCH', `/orders/${order.id}/status`, { token: alice, body: { status: 'done' } })).status, 200);
  assert.equal((await call('PATCH', `/orders/${order.id}/status`, { token: alice, body: { status: 'shipped' } })).status, 400, 'unknown status rejected');

  // truck + geofence
  const truck = (await call('POST', '/trucks', {
    token: alice,
    body: { policeNumber: 'B 1 TEST', truckType: 'box', location: { lat: -6.2, lng: 106.8 }, currentOrder: order.id },
  })).json.data;

  const far = (await call('PATCH', `/trucks/${truck.id}/location`, { token: alice, body: { location: { lat: -6.3, lng: 106.9 } } })).json.data;
  assert.equal(far.geofence.state, 'outside');
  assert.equal(far.geofence.event, null);

  const near = (await call('PATCH', `/trucks/${truck.id}/location`, { token: alice, body: { location: { lat: -6.17545, lng: 106.827153 } } })).json.data;
  assert.equal(near.geofence.state, 'inside');
  assert.equal(near.geofence.event, 'arrival', 'crossing into the radius flags an arrival');
  assert.ok(near.geofence.distanceMeters < 200);

  const again = (await call('PATCH', `/trucks/${truck.id}/location`, { token: alice, body: { location: { lat: -6.1754, lng: 106.827153 } } })).json.data;
  assert.equal(again.geofence.event, null, 'staying inside does not re-fire arrival');

  const left = (await call('PATCH', `/trucks/${truck.id}/location`, { token: alice, body: { location: { lat: -6.3, lng: 106.9 } } })).json.data;
  assert.equal(left.geofence.event, 'departure');

  // turf distance endpoint
  const dist = (await call('GET', `/trucks/${truck.id}/distance`, { token: alice })).json.data;
  assert.ok(dist.distance.meters > 1000 && dist.distance.kilometers > 1);
  assert.equal((await call('GET', `/trucks/${truck.id}/distance`, { token: bob })).status, 404);

  // bad coordinates rejected
  assert.equal((await call('PATCH', `/trucks/${truck.id}/location`, { token: alice, body: { location: { lat: 200, lng: 0 } } })).status, 400);

  // geospatial indexes really exist
  const truckIndexes = await Truck.collection.indexes();
  const orderIndexes = await Order.collection.indexes();
  assert.ok(truckIndexes.some((i) => i.key.location === '2dsphere'), 'truck 2dsphere index');
  assert.ok(orderIndexes.some((i) => i.key.destination === '2dsphere'), 'order destination 2dsphere index');
  // and are actually usable
  const near500 = await Order.find({
    destination: { $near: { $geometry: { type: 'Point', coordinates: [106.827153, -6.175392] }, $maxDistance: 500 } },
  });
  assert.equal(near500.length, 1);

  // password change revokes other sessions, logout revokes the current one
  const second = (await call('POST', '/login', { body: { username: 'alice', password: 'password123' } })).json.data.token;
  assert.equal((await call('PATCH', '/users/password', { token: second, body: { currentPassword: 'nope', newPassword: 'newpassword123' } })).status, 401);
  assert.equal((await call('PATCH', '/users/password', { token: second, body: { currentPassword: 'password123', newPassword: 'newpassword123' } })).status, 200);
  assert.equal((await call('GET', '/orders', { token: alice })).status, 401, 'old session revoked by password change');
  assert.equal((await call('GET', '/orders', { token: second })).status, 200, 'current session survives');
  assert.equal((await call('POST', '/logout', { token: second })).status, 200);
  assert.equal((await call('GET', '/orders', { token: second })).status, 401, 'logged-out token rejected');

  // deleting an order unlinks it from trucks
  const order2 = (await call('POST', '/orders', { token: bob, body: { item: 'Pasir', destination } })).json.data;
  const truck2 = (await call('POST', '/trucks', {
    token: bob,
    body: { policeNumber: 'B 2 TEST', truckType: 'pickup', location: destination, currentOrder: order2.id },
  })).json.data;
  await call('DELETE', `/orders/${order2.id}`, { token: bob });
  assert.equal((await call('GET', `/trucks/${truck2.id}`, { token: bob })).json.data.currentOrder, null);

  assert.equal((await call('GET', '/nope')).status, 404);

  console.log('smoke test passed');
}

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(async () => {
    if (server) server.close();
    await mongoose.disconnect();
  });

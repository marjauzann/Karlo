/* Wipes the users/orders/trucks collections and inserts a small, coherent dataset. */
const { connect, mongoose } = require('./config/db');
const User = require('./models/user.model');
const Order = require('./models/order.model');
const Truck = require('./models/truck.model');
const { toPoint } = require('./utils/geo');

const PASSWORD = 'password123';

async function seed() {
  await connect();
  await Promise.all([User.deleteMany({}), Order.deleteMany({}), Truck.deleteMany({})]);

  // create() (not insertMany) so the password hashing hook runs.
  const [budi, siti] = await Promise.all([
    User.create({ fullname: 'Budi Santoso', username: 'budi', password: PASSWORD }),
    User.create({ fullname: 'Siti Rahayu', username: 'siti', password: PASSWORD }),
  ]);

  const orders = await Order.create([
    { item: 'Semen 50 sak', status: 'start', user: budi._id, destination: toPoint({ lat: -6.175392, lng: 106.827153 }) }, // Monas
    { item: 'Besi beton 2 ton', status: 'created', user: budi._id, destination: toPoint({ lat: -6.229728, lng: 106.689431 }) }, // BSD
    { item: 'Pasir 5 kubik', status: 'done', user: budi._id, destination: toPoint({ lat: -6.121435, lng: 106.774124 }) }, // Kelapa Gading
    { item: 'Keramik 300 dus', status: 'created', user: siti._id, destination: toPoint({ lat: -6.914744, lng: 107.60981 }) }, // Bandung
  ]);

  const trucks = await Truck.create([
    // Sitting ~60 m from the Monas destination, i.e. already inside the 200 m geofence.
    { policeNumber: 'B 1234 XYZ', truckType: 'box', owner: budi._id, currentOrder: orders[0]._id, location: toPoint({ lat: -6.17485, lng: 106.827153 }) },
    { policeNumber: 'B 5678 ABC', truckType: 'flatbed', owner: budi._id, currentOrder: orders[1]._id, location: toPoint({ lat: -6.2, lng: 106.75 }) },
    { policeNumber: 'B 9012 DEF', truckType: 'tanker', owner: budi._id, location: toPoint({ lat: -6.1754, lng: 106.8272 }) },
    { policeNumber: 'D 3456 GHI', truckType: 'pickup', owner: siti._id, currentOrder: orders[3]._id, location: toPoint({ lat: -6.9, lng: 107.6 }) },
  ]);

  console.log(`Seeded ${await User.countDocuments()} users, ${orders.length} orders, ${trucks.length} trucks.`);
  console.log(`Login with username "budi" or "siti", password "${PASSWORD}".`);
  await mongoose.disconnect();
}

seed().catch(async (err) => {
  console.error('Seed failed:', err);
  await mongoose.disconnect();
  process.exit(1);
});

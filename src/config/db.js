const mongoose = require('mongoose');
const env = require('./env');

async function connect(uri = env.mongoUri) {
  mongoose.set('strictQuery', true);
  await mongoose.connect(uri);
  // Builds the 2dsphere indexes declared on the schemas.
  await Promise.all(mongoose.modelNames().map((name) => mongoose.model(name).syncIndexes()));
  return mongoose.connection;
}

module.exports = { connect, mongoose };

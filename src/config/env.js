require('dotenv').config();

const env = {
  port: Number(process.env.PORT || 3000),
  mongoUri: process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/star_karlo',
  jwtSecret: process.env.JWT_SECRET || 'change-me-in-production',
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '7d',
  geofenceRadiusMeters: Number(process.env.GEOFENCE_RADIUS_METERS || 200),
};

module.exports = env;

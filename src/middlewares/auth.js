const jwt = require('jsonwebtoken');
const env = require('../config/env');
const User = require('../models/user.model');
const AppError = require('../utils/AppError');
const asyncHandler = require('../utils/asyncHandler');

module.exports = asyncHandler(async (req, _res, next) => {
  const header = req.headers.authorization || '';
  const [scheme, token] = header.split(' ');
  if (scheme !== 'Bearer' || !token) throw new AppError(401, 'Missing Bearer token');

  let payload;
  try {
    payload = jwt.verify(token, env.jwtSecret);
  } catch (err) {
    throw new AppError(401, 'Invalid or expired token');
  }

  const user = await User.findById(payload.sub).select('+sessions');
  if (!user) throw new AppError(401, 'User no longer exists');

  // A token is only valid while its session is still listed on the user.
  const session = user.sessions.id(payload.sid);
  if (!session) throw new AppError(401, 'Session has been revoked, please log in again');

  // ponytail: one small write per request; drop it or batch it if request volume matters.
  await User.updateOne({ _id: user._id, 'sessions._id': session._id }, { $set: { 'sessions.$.lastUsedAt': new Date() } });

  req.user = user;
  req.sessionId = String(session._id);
  return next();
});

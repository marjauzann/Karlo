const jwt = require('jsonwebtoken');
const env = require('../config/env');
const User = require('../models/user.model');
const AppError = require('../utils/AppError');
const asyncHandler = require('../utils/asyncHandler');

const MIN_PASSWORD_LENGTH = 8;

function signToken(user, session) {
  return jwt.sign({ sub: String(user._id), sid: String(session._id) }, env.jwtSecret, {
    expiresIn: env.jwtExpiresIn,
  });
}

function requireFields(body, fields) {
  const missing = fields.filter((f) => !body[f] || typeof body[f] !== 'string' || !body[f].trim());
  if (missing.length) throw new AppError(400, `Missing or empty field(s): ${missing.join(', ')}`);
}

exports.register = asyncHandler(async (req, res) => {
  const { fullname, username, password } = req.body;
  requireFields(req.body, ['fullname', 'username', 'password']);
  if (password.length < MIN_PASSWORD_LENGTH) {
    throw new AppError(400, `password must be at least ${MIN_PASSWORD_LENGTH} characters`);
  }

  const user = await User.create({ fullname, username, password });
  res.status(201).json({ data: user });
});

exports.login = asyncHandler(async (req, res) => {
  const { username, password } = req.body;
  requireFields(req.body, ['username', 'password']);

  const user = await User.findOne({ username: username.toLowerCase() }).select('+password +sessions');
  if (!user || !(await user.comparePassword(password))) {
    throw new AppError(401, 'Invalid username or password');
  }

  const session = user.sessions.create({ userAgent: req.get('user-agent') || null, ip: req.ip });
  user.sessions.push(session);
  await user.save();

  res.json({ data: { user: user.toJSON(), token: signToken(user, session), sessionId: String(session._id) } });
});

exports.changePassword = asyncHandler(async (req, res) => {
  const { currentPassword, newPassword } = req.body;
  requireFields(req.body, ['currentPassword', 'newPassword']);
  if (newPassword.length < MIN_PASSWORD_LENGTH) {
    throw new AppError(400, `newPassword must be at least ${MIN_PASSWORD_LENGTH} characters`);
  }

  const user = await User.findById(req.user._id).select('+password +sessions');
  if (!(await user.comparePassword(currentPassword))) throw new AppError(401, 'Current password is incorrect');

  user.password = newPassword;
  // Password change revokes every other session; the caller stays logged in.
  user.sessions = user.sessions.filter((s) => String(s._id) === req.sessionId);
  await user.save();

  res.json({ data: { message: 'Password updated, other sessions were revoked' } });
});

exports.logout = asyncHandler(async (req, res) => {
  await User.updateOne({ _id: req.user._id }, { $pull: { sessions: { _id: req.sessionId } } });
  res.json({ data: { message: 'Logged out' } });
});

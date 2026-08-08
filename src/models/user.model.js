const { Schema, model } = require('mongoose');
const bcrypt = require('bcryptjs');

const SALT_ROUNDS = 10;

// One entry per active login. The subdocument _id is the JWT's session id (sid),
// so logout can invalidate exactly the session that made the request.
const sessionSchema = new Schema(
  {
    userAgent: { type: String, default: null },
    ip: { type: String, default: null },
    createdAt: { type: Date, default: Date.now },
    lastUsedAt: { type: Date, default: Date.now },
  },
  { _id: true }
);

const userSchema = new Schema(
  {
    fullname: { type: String, required: true, trim: true },
    username: { type: String, required: true, unique: true, trim: true, lowercase: true, minlength: 3 },
    password: { type: String, required: true, select: false },
    sessions: { type: [sessionSchema], default: [], select: false },
  },
  { timestamps: true }
);

userSchema.pre('save', async function hashPassword(next) {
  if (!this.isModified('password')) return next();
  this.password = await bcrypt.hash(this.password, SALT_ROUNDS);
  return next();
});

userSchema.methods.comparePassword = function comparePassword(plain) {
  return bcrypt.compare(plain, this.password);
};

userSchema.set('toJSON', {
  virtuals: true,
  transform: (_doc, ret) => {
    ret.id = ret._id;
    delete ret._id;
    delete ret.__v;
    delete ret.password;
    delete ret.sessions;
    return ret;
  },
});

module.exports = model('User', userSchema);

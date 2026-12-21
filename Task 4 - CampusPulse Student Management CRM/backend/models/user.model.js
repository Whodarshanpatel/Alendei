const mongoose = require('mongoose');

const ROLES = ['admin', 'faculty', 'viewer'];
const AVATARS = ['admin', 'faculty', 'viewer', 'captain-cool'];

const userSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
      trim: true,
      maxlength: 100,
    },
    email: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      lowercase: true,
      index: true,
    },
    passwordHash: {
      type: String,
      required: true,
      select: false,
    },
    role: {
      type: String,
      enum: ROLES,
      default: 'viewer',
      index: true,
    },
    avatar: {
      type: String,
      enum: [...AVATARS, ''],
      default: '',
    },
    department: {
      type: String,
      default: 'CSE',
      trim: true,
      maxlength: 80,
    },
    designation: {
      type: String,
      default: '',
      trim: true,
      maxlength: 80,
    },
    phone: {
      type: String,
      default: '',
      trim: true,
      maxlength: 30,
    },
    office: {
      type: String,
      default: '',
      trim: true,
      maxlength: 80,
    },
    bio: {
      type: String,
      default: '',
      trim: true,
      maxlength: 400,
    },
    active: {
      type: Boolean,
      default: true,
      index: true,
    },
    lastLoginAt: {
      type: Date,
      default: null,
    },
  },
  { timestamps: true }
);

userSchema.methods.toSafeJSON = function toSafeJSON() {
  const effectiveAvatar = AVATARS.includes(this.avatar) ? this.avatar : this.role;
  return {
    _id: this._id,
    name: this.name,
    email: this.email,
    role: this.role,
    avatar: effectiveAvatar,
    department: this.department,
    designation: this.designation || '',
    phone: this.phone || '',
    office: this.office || '',
    bio: this.bio || '',
    active: this.active,
    lastLoginAt: this.lastLoginAt,
    createdAt: this.createdAt,
  };
};

module.exports = mongoose.model('User', userSchema);
module.exports.ROLES = ROLES;
module.exports.AVATARS = AVATARS;

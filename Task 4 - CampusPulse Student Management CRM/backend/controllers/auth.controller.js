const User = require('../models/user.model');
const { AVATARS } = require('../models/user.model');
const { hashPassword, verifyPassword, signToken, setAuthCookie, clearAuthCookie } = require('../utils/auth.util');

const EMAIL_RX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

async function login(req, res, next) {
  try {
    const email = String(req.body?.email || '').trim().toLowerCase();
    const password = String(req.body?.password || '');

    if (!email || !password) {
      return res.status(400).json({ success: false, message: 'Email and password are required.' });
    }

    const user = await User.findOne({ email }).select('+passwordHash');
    if (!user || !verifyPassword(password, user.passwordHash)) {
      return res.status(401).json({ success: false, message: 'Invalid email or password.' });
    }

    if (!user.active) {
      return res.status(403).json({ success: false, message: 'Your account has been deactivated. Contact an administrator.' });
    }

    user.lastLoginAt = new Date();
    await user.save();

    const token = signToken({ sub: String(user._id), role: user.role, email: user.email });
    setAuthCookie(res, token);

    res.json({
      success: true,
      data: {
        user: user.toSafeJSON(),
        token,
      },
      message: `Welcome back, ${user.name}!`,
    });
  } catch (err) {
    next(err);
  }
}

async function register(req, res, next) {
  try {
    const name = String(req.body?.name || '').trim();
    const email = String(req.body?.email || '').trim().toLowerCase();
    const password = String(req.body?.password || '');
    const department = String(req.body?.department || 'CSE').trim();

    if (!name || name.length < 2) {
      return res.status(400).json({ success: false, message: 'Full name must be at least 2 characters.' });
    }
    if (!EMAIL_RX.test(email)) {
      return res.status(400).json({ success: false, message: 'Please enter a valid email address.' });
    }
    if (password.length < 8) {
      return res.status(400).json({ success: false, message: 'Password must be at least 8 characters long.' });
    }

    const exists = await User.findOne({ email });
    if (exists) {
      return res.status(409).json({ success: false, message: 'An account with this email already exists.' });
    }

    // Security invariant: self-registration ALWAYS receives least-privilege 'viewer' role
    const user = await User.create({
      name,
      email,
      passwordHash: hashPassword(password),
      role: 'viewer',
      department: department || 'CSE',
      active: true,
      lastLoginAt: new Date(),
    });

    const token = signToken({ sub: String(user._id), role: user.role, email: user.email });
    setAuthCookie(res, token);

    res.status(201).json({
      success: true,
      data: {
        user: user.toSafeJSON(),
        token,
      },
      message: 'Account created with Viewer access. Contact an Admin for Faculty/Admin privileges.',
    });
  } catch (err) {
    next(err);
  }
}

async function logout(_req, res) {
  clearAuthCookie(res);
  res.json({ success: true, message: 'Signed out successfully.' });
}

async function me(req, res) {
  res.json({ success: true, data: { user: req.user } });
}

async function updateProfile(req, res, next) {
  try {
    const user = req.userDoc;
    if (!user) return res.status(401).json({ success: false, message: 'Authentication required.' });

    const { name, department, designation, phone, office, bio, avatar } = req.body || {};

    if (name !== undefined) {
      const cleanName = String(name).trim();
      if (cleanName.length < 2) {
        return res.status(400).json({ success: false, message: 'Full name must be at least 2 characters.' });
      }
      user.name = cleanName.slice(0, 100);
    }
    if (department !== undefined) user.department = String(department).trim().slice(0, 80) || 'CSE';
    if (designation !== undefined) user.designation = String(designation).trim().slice(0, 80);
    if (phone !== undefined) user.phone = String(phone).trim().slice(0, 30);
    if (office !== undefined) user.office = String(office).trim().slice(0, 80);
    if (bio !== undefined) user.bio = String(bio).trim().slice(0, 400);
    if (avatar !== undefined) {
      if (!AVATARS.includes(avatar)) {
        return res.status(400).json({ success: false, message: `Invalid mascot avatar. Allowed: ${AVATARS.join(', ')}` });
      }
      user.avatar = avatar;
    }

    // Security invariant: role, email, and active are NEVER editable via self-profile
    await user.save();
    res.json({
      success: true,
      data: { user: user.toSafeJSON() },
      message: 'Profile updated successfully.',
    });
  } catch (err) {
    next(err);
  }
}

async function changePassword(req, res, next) {
  try {
    const currentPassword = String(req.body?.currentPassword || '');
    const newPassword = String(req.body?.newPassword || '');
    const confirmPassword = String(req.body?.confirmPassword || '');

    if (!currentPassword || !newPassword) {
      return res.status(400).json({ success: false, message: 'Current password and new password are required.' });
    }
    if (newPassword.length < 8) {
      return res.status(400).json({ success: false, message: 'New password must be at least 8 characters long.' });
    }
    if (confirmPassword && newPassword !== confirmPassword) {
      return res.status(400).json({ success: false, message: 'New password and confirmation do not match.' });
    }
    if (newPassword === currentPassword) {
      return res.status(400).json({ success: false, message: 'New password must be different from your current password.' });
    }

    const user = await User.findById(req.user._id).select('+passwordHash');
    if (!user || !verifyPassword(currentPassword, user.passwordHash)) {
      return res.status(400).json({ success: false, message: 'Current password is incorrect.' });
    }

    user.passwordHash = hashPassword(newPassword);
    await user.save();

    res.json({
      success: true,
      message: 'Password changed successfully.',
    });
  } catch (err) {
    next(err);
  }
}

module.exports = { login, register, logout, me, updateProfile, changePassword };

const User = require('../models/user.model');
const { ROLES } = require('../models/user.model');
const { hashPassword } = require('../utils/auth.util');

const EMAIL_RX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

async function list(_req, res, next) {
  try {
    const users = await User.find().sort({ createdAt: -1 });
    res.json({ success: true, data: users.map((u) => u.toSafeJSON()) });
  } catch (err) {
    next(err);
  }
}

async function create(req, res, next) {
  try {
    const name = String(req.body?.name || '').trim();
    const email = String(req.body?.email || '').trim().toLowerCase();
    const password = String(req.body?.password || '');
    const role = ROLES.includes(req.body?.role) ? req.body.role : 'viewer';
    const department = String(req.body?.department || 'CSE').trim();

    if (!name || name.length < 2) {
      return res.status(400).json({ success: false, message: 'Name is required (min 2 chars).' });
    }
    if (!EMAIL_RX.test(email)) {
      return res.status(400).json({ success: false, message: 'Valid email address is required.' });
    }
    if (password.length < 8) {
      return res.status(400).json({ success: false, message: 'Password must be at least 8 characters.' });
    }

    const exists = await User.findOne({ email });
    if (exists) {
      return res.status(409).json({ success: false, message: 'User with that email already exists.' });
    }

    const user = await User.create({
      name,
      email,
      passwordHash: hashPassword(password),
      role,
      department,
      active: true,
    });

    res.status(201).json({
      success: true,
      data: user.toSafeJSON(),
      message: `Created ${role} account for ${user.name}.`,
    });
  } catch (err) {
    next(err);
  }
}

async function update(req, res, next) {
  try {
    const target = await User.findById(req.params.id);
    if (!target) {
      return res.status(404).json({ success: false, message: 'User not found.' });
    }

    const isSelf = String(target._id) === String(req.user._id);

    if (req.body?.role !== undefined) {
      if (!ROLES.includes(req.body.role)) {
        return res.status(400).json({ success: false, message: `Invalid role. Allowed: ${ROLES.join(', ')}` });
      }
      if (isSelf && req.body.role !== 'admin') {
        return res.status(400).json({ success: false, message: 'You cannot demote your own admin account.' });
      }
      target.role = req.body.role;
    }

    if (req.body?.active !== undefined) {
      if (isSelf && req.body.active === false) {
        return res.status(400).json({ success: false, message: 'You cannot deactivate your own account.' });
      }
      target.active = Boolean(req.body.active);
    }

    if (req.body?.name !== undefined && String(req.body.name).trim()) {
      target.name = String(req.body.name).trim();
    }

    if (req.body?.department !== undefined) {
      target.department = String(req.body.department).trim() || 'CSE';
    }

    if (req.body?.password !== undefined && String(req.body.password).length > 0) {
      if (String(req.body.password).length < 8) {
        return res.status(400).json({ success: false, message: 'New password must be at least 8 characters.' });
      }
      target.passwordHash = hashPassword(req.body.password);
    }

    await target.save();
    res.json({
      success: true,
      data: target.toSafeJSON(),
      message: `Updated account for ${target.name}.`,
    });
  } catch (err) {
    next(err);
  }
}

async function remove(req, res, next) {
  try {
    if (String(req.params.id) === String(req.user._id)) {
      return res.status(400).json({ success: false, message: 'You cannot delete your own account.' });
    }
    const deleted = await User.findByIdAndDelete(req.params.id);
    if (!deleted) {
      return res.status(404).json({ success: false, message: 'User not found.' });
    }
    res.json({ success: true, message: `Deleted user ${deleted.email}.` });
  } catch (err) {
    next(err);
  }
}

module.exports = { list, create, update, remove };

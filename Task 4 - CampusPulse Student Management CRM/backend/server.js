const http = require('http');
const app = require('./app');
const env = require('./config/env');
const { connectDB } = require('./config/db');
const Student = require('./models/student.model');
const User = require('./models/user.model');
const { hashPassword } = require('./utils/auth.util');
const { importFromDirectory } = require('./services/import.service');

async function seedDefaultUsers() {
  const count = await User.countDocuments();
  if (count > 0) return;

  const defaults = [
    {
      name: 'System Admin',
      email: 'admin@paruluniversity.ac.in',
      password: process.env.SEED_ADMIN_PASSWORD || 'Admin@2026',
      role: 'admin',
      department: 'CSE Administration',
    },
    {
      name: 'Prof. Mehta (Counselor)',
      email: 'faculty@paruluniversity.ac.in',
      password: process.env.SEED_FACULTY_PASSWORD || 'Faculty@2026',
      role: 'faculty',
      department: 'CSE Faculty',
    },
    {
      name: 'Department Viewer',
      email: 'viewer@paruluniversity.ac.in',
      password: process.env.SEED_VIEWER_PASSWORD || 'Viewer@2026',
      role: 'viewer',
      department: 'CSE',
    },
  ];

  await User.insertMany(
    defaults.map((u) => ({
      name: u.name,
      email: u.email,
      passwordHash: hashPassword(u.password),
      role: u.role,
      department: u.department,
      active: true,
    }))
  );
  console.log('[AUTH] Seeded 3 default RBAC accounts (admin, faculty, viewer).');
}

async function start() {
  try {
    await connectDB();
    console.log(`[DB] Connected to MongoDB: ${env.mongoUri}`);

    if (env.usingEphemeralSecret) {
      console.warn('[AUTH] Warning: JWT_SECRET not set in .env — using an ephemeral secret for this session.');
    }

    await seedDefaultUsers();

    // Auto-seed students on first run if database is empty
    const count = await Student.countDocuments();
    if (count === 0) {
      console.log(`[SEED] Database is empty. Auto-importing dataset from ${env.datasetDir}...`);
      try {
        const report = await importFromDirectory(env.datasetDir);
        console.log(
          `[SEED] Imported ${report.totalInserted} students from ${report.filesProcessed} Excel files.`
        );
      } catch (seedErr) {
        console.warn(`[SEED] Auto-import skipped: ${seedErr.message}`);
      }
    } else {
      console.log(`[DB] Loaded ${count} existing student records.`);
    }

    const server = http.createServer(app);
    server.listen(env.port, () => {
      console.log(`[SERVER] CampusPulse Student CRM running at http://localhost:${env.port}`);
    });
  } catch (err) {
    console.error('[FATAL] Failed to start server:', err);
    process.exit(1);
  }
}

start();

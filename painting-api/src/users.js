import bcrypt from 'bcryptjs';

const SALT_ROUNDS = 12;

// Hashes a plain-text password with a random salt. Only the hash is ever stored.
export async function hashPassword(plain) {
  return bcrypt.hash(plain, SALT_ROUNDS);
}

// Compares a plain-text password with a stored hash. Returns true or false.
export async function checkPassword(plain, hash) {
  return bcrypt.compare(plain, hash);
}

// Creates or refreshes the single admin account from environment variables.
// Render's free plan resets the database on restart, so this runs on every startup.
// Returns the admin's id, or null if ADMIN_EMAIL or ADMIN_PASSWORD is not set.
export async function ensureAdmin(db, env = process.env) {
  const email = (env.ADMIN_EMAIL || '').trim().toLowerCase();
  const password = env.ADMIN_PASSWORD || '';
  const name = (env.ADMIN_NAME || 'Admin').trim();
  if (!email || !password) return null;

  const hash = await hashPassword(password);
  db.prepare(`
    INSERT INTO users (name, email, password_hash, role) VALUES (?, ?, ?, 'admin')
    ON CONFLICT(email) DO UPDATE SET name = excluded.name, password_hash = excluded.password_hash, role = 'admin'
  `).run(name, email, hash);

  return db.prepare('SELECT id FROM users WHERE email = ?').get(email).id;
}

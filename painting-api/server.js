import 'dotenv/config'; // Loads a local .env file into process.env, if one exists.
import express from 'express';
import session from 'express-session';
import crypto from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import db from './db.js';
import { validatePainting, validateInquiry, validateRegistration } from './src/validators.js';
import { ensureAdmin, hashPassword, checkPassword } from './src/users.js';

// Create or refresh the admin account from ADMIN_EMAIL / ADMIN_PASSWORD on every start.
await ensureAdmin(db);

const app = express();
const PORT = process.env.PORT || 3000;

app.use(express.json());

// Session secret: always set SESSION_SECRET in production. Locally, a random one is made per start.
const SESSION_SECRET = process.env.SESSION_SECRET ||
  (process.env.NODE_ENV === 'production' ? '' : crypto.randomBytes(32).toString('hex'));
if (SESSION_SECRET === '') {
  throw new Error('SESSION_SECRET must be set when NODE_ENV is production.');
}

// Customer sessions. The browser holds only a random ID in an HttpOnly cookie; the data stays on the server.
app.use(session({
  name: 'customer_session',
  secret: SESSION_SECRET,
  resave: false,
  saveUninitialized: false,
  cookie: {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    maxAge: 8 * 60 * 60 * 1000, // 8 hours
  },
}));

// Static front end. The HTML pages live in ../public and link to ../css, ../js and ../media,
// so those folders are mounted at the same relative URLs. The API source, the database
// and .git are deliberately not served.
const projectRoot = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
app.use(express.static(path.join(projectRoot, 'public')));
app.use('/css', express.static(path.join(projectRoot, 'css')));
app.use('/js', express.static(path.join(projectRoot, 'js')));
app.use('/media', express.static(path.join(projectRoot, 'media')));
// Leaflet map library, installed with npm and pinned in package.json.
app.use('/vendor/leaflet', express.static(path.join(path.dirname(fileURLToPath(import.meta.url)), 'node_modules', 'leaflet', 'dist')));

// ---------- Helpers ----------

// Returns a positive integer id from the URL, or null if it isn't one.
function parseId(raw) {
  const id = Number(raw);
  return Number.isInteger(id) && id > 0 ? id : null;
}

// ---------- Admin login ----------

// The admin password comes from the environment, never from the code.
// If it is missing, login always fails, so add, edit and delete stay locked.
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || '';
const SESSION_COOKIE = 'admin_session';
const SESSION_TTL_MS = 8 * 60 * 60 * 1000; // 8 hours
const sessions = new Map(); // session token -> { expires, csrfToken }

if (ADMIN_PASSWORD === '') {
  console.warn('ADMIN_PASSWORD is not set. Admin login is disabled, so add, edit and delete are refused.');
}

// Compares fixed-length SHA-256 digests in constant time, so timing does not reveal the password.
function passwordMatches(candidate) {
  if (ADMIN_PASSWORD === '' || typeof candidate !== 'string') return false;
  const a = crypto.createHash('sha256').update(candidate).digest();
  const b = crypto.createHash('sha256').update(ADMIN_PASSWORD).digest();
  return crypto.timingSafeEqual(a, b);
}

// Reads one cookie from the Cookie header. Returns null if it is absent.
function readCookie(req, name) {
  for (const part of (req.headers.cookie || '').split(';')) {
    const [key, ...rest] = part.trim().split('=');
    if (key === name) return decodeURIComponent(rest.join('='));
  }
  return null;
}

// Returns the signed-in session for this request, or null if there is none or it has expired.
function currentSession(req) {
  const token = readCookie(req, SESSION_COOKIE);
  if (!token || !sessions.has(token)) return null;
  const session = sessions.get(token);
  if (Date.now() > session.expires) {
    sessions.delete(token);
    return null;
  }
  return session;
}

// Cookie flags: HttpOnly keeps scripts from reading it, SameSite=Strict blocks cross-site requests,
// and Secure is only on in production so local HTTP testing still works.
function cookieOptions() {
  return {
    httpOnly: true,
    sameSite: 'strict',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
  };
}

// Compares two strings in constant time. Returns false if either is missing or the lengths differ.
function tokensMatch(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  return bufA.length === bufB.length && crypto.timingSafeEqual(bufA, bufB);
}

// Guard for every route that changes a painting. Runs before the route's validation.
// 1. The visitor must be signed in, or the request gets 401.
// 2. The request must send the session's CSRF token in the X-CSRF-Token header, or it gets 403.
//    A page on another site cannot read that token, so it cannot send the header.
function requireAdmin(req, res, next) {
  const session = currentSession(req);
  if (!session) {
    return res.status(401).json({ error: 'Admin login required' });
  }
  if (!tokensMatch(req.get('X-CSRF-Token'), session.csrfToken)) {
    return res.status(403).json({ error: 'Invalid or missing CSRF token' });
  }
  next();
}

app.post('/api/admin/login', (req, res) => {
  const password = req.body ? req.body.password : undefined;
  if (!passwordMatches(password)) {
    return res.status(401).json({ error: 'Incorrect password' });
  }
  const token = crypto.randomBytes(32).toString('hex');
  const csrfToken = crypto.randomBytes(32).toString('hex');
  sessions.set(token, { expires: Date.now() + SESSION_TTL_MS, csrfToken });
  res.cookie(SESSION_COOKIE, token, { ...cookieOptions(), maxAge: SESSION_TTL_MS });
  res.status(200).json({ admin: true, csrfToken });
});

app.post('/api/admin/logout', (req, res) => {
  const token = readCookie(req, SESSION_COOKIE);
  if (token) sessions.delete(token);
  res.clearCookie(SESSION_COOKIE, cookieOptions());
  res.status(204).end();
});

// Lets the front end show or hide the admin controls. A signed-in visitor also gets the CSRF token.
app.get('/api/admin/session', (req, res) => {
  const session = currentSession(req);
  if (!session) {
    return res.status(200).json({ admin: false });
  }
  res.status(200).json({ admin: true, csrfToken: session.csrfToken });
});

// ---------- Endpoints ----------

// List all paintings, optionally filtered by ?q= (matches title or medium)
app.get('/api/paintings', (req, res) => {
  const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';

  if (q === '') {
    const rows = db.prepare('SELECT * FROM paintings ORDER BY id').all();
    return res.status(200).json(rows);
  }

  // The search term is bound as a parameter, never concatenated into the SQL.
  const pattern = `%${q}%`;
  const rows = db
    .prepare(`SELECT * FROM paintings
              WHERE title LIKE ? OR medium LIKE ?
              ORDER BY id`)
    .all(pattern, pattern);
  res.status(200).json(rows);
});

// Get one painting
app.get('/api/paintings/:id', (req, res) => {
  const id = parseId(req.params.id);
  if (id === null) {
    return res.status(404).json({ error: 'Painting not found' });
  }

  const row = db.prepare('SELECT * FROM paintings WHERE id = ?').get(id);
  if (!row) {
    return res.status(404).json({ error: 'Painting not found' });
  }
  res.status(200).json(row);
});

// Create a painting
app.post('/api/paintings', requireAdmin, (req, res) => {
  const errors = validatePainting(req.body);
  if (errors.length > 0) {
    return res.status(400).json({ error: 'Invalid painting data', details: errors });
  }

  const { title, medium, price, width_in = null, height_in = null, status = 'available' } = req.body;

  const result = db
    .prepare(`INSERT INTO paintings (title, medium, width_in, height_in, price, status)
              VALUES (?, ?, ?, ?, ?, ?)`)
    .run(title, medium, width_in, height_in, price, status);

  const created = db.prepare('SELECT * FROM paintings WHERE id = ?').get(result.lastInsertRowid);
  res.status(201).json(created);
});

// Update (replace) a painting
app.put('/api/paintings/:id', requireAdmin, (req, res) => {
  const id = parseId(req.params.id);
  const existing = id === null
    ? undefined
    : db.prepare('SELECT * FROM paintings WHERE id = ?').get(id);
  if (!existing) {
    return res.status(404).json({ error: 'Painting not found' });
  }

  const errors = validatePainting(req.body);
  if (errors.length > 0) {
    return res.status(400).json({ error: 'Invalid painting data', details: errors });
  }

  const { title, medium, price, width_in = null, height_in = null, status = 'available' } = req.body;

  db.prepare(`UPDATE paintings
              SET title = ?, medium = ?, width_in = ?, height_in = ?, price = ?, status = ?
              WHERE id = ?`)
    .run(title, medium, width_in, height_in, price, status, id);

  const updated = db.prepare('SELECT * FROM paintings WHERE id = ?').get(id);
  res.status(200).json(updated);
});

// Delete a painting
app.delete('/api/paintings/:id', requireAdmin, (req, res) => {
  const id = parseId(req.params.id);
  if (id === null) {
    return res.status(404).json({ error: 'Painting not found' });
  }

  const result = db.prepare('DELETE FROM paintings WHERE id = ?').run(id);
  if (result.changes === 0) {
    return res.status(404).json({ error: 'Painting not found' });
  }
  res.status(204).end();
});

// ---------- Inquiries ----------

// List all inquiries, newest first
app.get('/api/inquiries', (req, res) => {
  const rows = db.prepare('SELECT * FROM inquiries ORDER BY id DESC').all();
  res.status(200).json(rows);
});

// Get one inquiry
app.get('/api/inquiries/:id', (req, res) => {
  const id = parseId(req.params.id);
  if (id === null) {
    return res.status(404).json({ error: 'Inquiry not found' });
  }

  const row = db.prepare('SELECT * FROM inquiries WHERE id = ?').get(id);
  if (!row) {
    return res.status(404).json({ error: 'Inquiry not found' });
  }
  res.status(200).json(row);
});

// Create an inquiry (from the contact form)
app.post('/api/inquiries', (req, res) => {
  const errors = validateInquiry(req.body);
  if (errors.length > 0) {
    return res.status(400).json({ error: 'Invalid inquiry data', details: errors });
  }

  const { name, email, message, painting_id = null } = req.body;

  // If the inquiry is about a painting, that painting must exist.
  if (painting_id !== null) {
    const painting = db.prepare('SELECT id FROM paintings WHERE id = ?').get(painting_id);
    if (!painting) {
      return res.status(400).json({
        error: 'Invalid inquiry data',
        details: ['painting_id does not match an existing painting'],
      });
    }
  }

  const result = db
    .prepare('INSERT INTO inquiries (painting_id, name, email, message) VALUES (?, ?, ?, ?)')
    .run(painting_id, name.trim(), email.trim(), message.trim());

  const created = db.prepare('SELECT * FROM inquiries WHERE id = ?').get(result.lastInsertRowid);
  res.status(201).json(created);
});

// ---------- Error handling ----------

// Unknown routes
// ---------- Customer accounts ----------

// Register a new customer account. Passwords are hashed before they are stored.
app.post('/api/users/register', async (req, res) => {
  const errors = validateRegistration(req.body);
  if (errors.length > 0) {
    return res.status(400).json({ error: 'Invalid registration data', details: errors });
  }

  const name = req.body.name.trim();
  const email = req.body.email.trim().toLowerCase();

  const taken = db.prepare('SELECT id FROM users WHERE email = ?').get(email);
  if (taken) {
    return res.status(409).json({ error: 'An account with this email already exists' });
  }

  const hash = await hashPassword(req.body.password);
  const result = db
    .prepare("INSERT INTO users (name, email, password_hash, role) VALUES (?, ?, ?, 'customer')")
    .run(name, email, hash);

  res.status(201).json({ id: result.lastInsertRowid, name, email, role: 'customer' });
});

// Check a customer's email and password. Sessions are added in a later step.
// The error message is the same whether the email or the password is wrong, so attackers can't tell which.
app.post('/api/users/login', async (req, res) => {
  const email = typeof req.body.email === 'string' ? req.body.email.trim().toLowerCase() : '';
  const password = typeof req.body.password === 'string' ? req.body.password : '';

  const user = email ? db.prepare('SELECT * FROM users WHERE email = ?').get(email) : null;
  const ok = user ? await checkPassword(password, user.password_hash) : false;
  if (!ok) {
    return res.status(401).json({ error: 'Email or password is incorrect' });
  }

  req.session.regenerate((err) => {
    if (err) return res.status(500).json({ error: 'Could not start a session' });
    req.session.userId = user.id;
    res.status(200).json({ id: user.id, name: user.name, email: user.email, role: user.role });
  });
});

// Ends the customer's session on the server and clears the cookie.
app.post('/api/users/logout', (req, res) => {
  req.session.destroy((err) => {
    res.clearCookie('customer_session', { path: '/' });
    if (err) return res.status(500).json({ error: 'Could not log out' });
    res.status(200).json({ ok: true });
  });
});

// Returns the signed-in customer, or 401 if nobody is logged in.
app.get('/api/users/me', (req, res) => {
  if (!req.session.userId) return res.status(401).json({ error: 'Not logged in' });
  const user = db.prepare('SELECT id, name, email, role FROM users WHERE id = ?').get(req.session.userId);
  if (!user) {
    req.session.destroy(() => {});
    return res.status(401).json({ error: 'Not logged in' });
  }
  res.status(200).json(user);
});

app.use((req, res) => {
  res.status(404).json({ error: 'Route not found' });
});

// Malformed JSON bodies and other unexpected errors
app.use((err, req, res, next) => {
  if (err.type === 'entity.parse.failed') {
    return res.status(400).json({ error: 'Malformed JSON in request body' });
  }
  console.error(err);
  res.status(500).json({ error: 'Internal server error' });
});

app.listen(PORT, () => {
  console.log(`Painting API running at http://localhost:${PORT}/api/paintings`);
});

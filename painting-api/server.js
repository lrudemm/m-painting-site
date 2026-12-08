import express from 'express';
import crypto from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import db from './db.js';

const app = express();
const PORT = process.env.PORT || 3000;

app.use(express.json());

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

const STATUSES = ['available', 'sold'];

// ---------- Helpers ----------

// Returns a positive integer id from the URL, or null if it isn't one.
function parseId(raw) {
  const id = Number(raw);
  return Number.isInteger(id) && id > 0 ? id : null;
}

// Validates a painting payload. Returns an array of problems (empty = valid).
function validatePainting(body) {
  const errors = [];

  if (typeof body.title !== 'string' || body.title.trim() === '') {
    errors.push('title is required and must be a non-empty string');
  }
  if (typeof body.medium !== 'string' || body.medium.trim() === '') {
    errors.push('medium is required and must be a non-empty string');
  }
  if (typeof body.price !== 'number' || !Number.isFinite(body.price) || body.price < 0) {
    errors.push('price is required and must be a number of 0 or more');
  }
  if (body.width_in !== undefined && body.width_in !== null &&
      (typeof body.width_in !== 'number' || body.width_in <= 0)) {
    errors.push('width_in, if given, must be a positive number');
  }
  if (body.height_in !== undefined && body.height_in !== null &&
      (typeof body.height_in !== 'number' || body.height_in <= 0)) {
    errors.push('height_in, if given, must be a positive number');
  }
  if (body.status !== undefined && !STATUSES.includes(body.status)) {
    errors.push(`status, if given, must be one of: ${STATUSES.join(', ')}`);
  }

  return errors;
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

// Basic email shape check. The server should not trust the browser's validation alone.
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// Validates an inquiry payload. Returns an array of problems (empty = valid).
function validateInquiry(body) {
  const errors = [];

  if (typeof body.name !== 'string' || body.name.trim() === '') {
    errors.push('name is required and must be a non-empty string');
  }
  if (typeof body.email !== 'string' || !EMAIL_PATTERN.test(body.email.trim())) {
    errors.push('email is required and must be a valid email address');
  }
  if (typeof body.message !== 'string' || body.message.trim() === '') {
    errors.push('message is required and must be a non-empty string');
  }
  if (body.painting_id !== undefined && body.painting_id !== null &&
      (typeof body.painting_id !== 'number' || !Number.isInteger(body.painting_id) || body.painting_id <= 0)) {
    errors.push('painting_id, if given, must be a positive whole number');
  }

  return errors;
}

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

import 'dotenv/config'; // Loads a local .env file into process.env, if one exists.
import express from 'express';
import session from 'express-session';
import helmet from 'helmet';
import crypto from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import db from './db.js';
import { validatePainting, validateInquiry, validateRegistration, validateProfile, validatePurchase } from './src/validators.js';
import { ensureAdmin, ensureDemoCustomer, hashPassword, checkPassword } from './src/users.js';

// Create or refresh the admin account from ADMIN_EMAIL / ADMIN_PASSWORD on every start.
await ensureAdmin(db);
// Create or refresh the grader's demo customer account from DEMO_EMAIL / DEMO_PASSWORD on every start.
await ensureDemoCustomer(db);

const app = express();
const PORT = process.env.PORT || 3000;

// Render puts the app behind a proxy that handles HTTPS. Trusting one proxy hop lets secure cookies work.
app.set('trust proxy', 1);

// Security headers. The content policy allows only what the site uses: its own files and map tiles from OpenStreetMap.
// HTTPS-only settings are turned on only in production, so plain http://localhost still works while you develop.
const isProduction = process.env.NODE_ENV === 'production';
app.use(helmet({
  contentSecurityPolicy: {
    useDefaults: true,
    directives: {
      'img-src': ["'self'", 'data:', 'https://tile.openstreetmap.org'],
      'upgrade-insecure-requests': isProduction ? [] : null,
    },
  },
  strictTransportSecurity: isProduction ? { maxAge: 31536000, includeSubDomains: false } : false,
}));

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

// ---------- Sign-in guards ----------

// Random token for the CSRF check. It lives in the session, and the page receives it after sign-in.
function newCsrfToken() {
  return crypto.randomBytes(32).toString('hex');
}

// Compares two strings in constant time. Returns false if either is missing or the lengths differ.
function tokensMatch(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  return bufA.length === bufB.length && crypto.timingSafeEqual(bufA, bufB);
}

// Guard 1: the visitor must be signed in, or the request gets 401.
function requireLogin(req, res, next) {
  if (!req.session.userId) {
    return res.status(401).json({ error: 'Login required' });
  }
  next();
}

// Guard 2: the request must send the session's CSRF token in the X-CSRF-Token header, or it gets 403.
// A page on another site cannot read that token, so it cannot send the header.
function requireCsrf(req, res, next) {
  if (!tokensMatch(req.get('X-CSRF-Token'), req.session.csrfToken)) {
    return res.status(403).json({ error: 'Invalid or missing CSRF token' });
  }
  next();
}

// Guard for painting changes: signed in, an admin account, and a valid CSRF token.
function requireAdmin(req, res, next) {
  requireLogin(req, res, () => {
    const user = db.prepare('SELECT role FROM users WHERE id = ?').get(req.session.userId);
    if (!user || user.role !== 'admin') {
      return res.status(403).json({ error: 'Admin account required' });
    }
    requireCsrf(req, res, next);
  });
}

// ---------- Admin sign-in ----------

// Signs in the admin account with its email and password. Starts a fresh session.
app.post('/api/admin/login', requireCsrf, async (req, res) => {
  const email = typeof req.body.email === 'string' ? req.body.email.trim().toLowerCase() : '';
  const password = typeof req.body.password === 'string' ? req.body.password : '';

  const user = email
    ? db.prepare("SELECT * FROM users WHERE email = ? AND role = 'admin'").get(email)
    : null;
  const ok = user ? await checkPassword(password, user.password_hash) : false;
  if (!ok) {
    return res.status(401).json({ error: 'Email or password is incorrect' });
  }

  req.session.regenerate((err) => {
    if (err) return res.status(500).json({ error: 'Could not start a session' });
    req.session.userId = user.id;
    req.session.csrfToken = newCsrfToken();
    res.status(200).json({ admin: true, csrfToken: req.session.csrfToken });
  });
});

// Tells the admin page whether an admin is signed in, and gives it the CSRF token if so.
app.get('/api/admin/session', (req, res) => {
  if (!req.session.userId) return res.json({ admin: false });
  const user = db.prepare('SELECT role FROM users WHERE id = ?').get(req.session.userId);
  if (!user || user.role !== 'admin') return res.json({ admin: false });
  res.json({ admin: true, csrfToken: req.session.csrfToken });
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

// Gives a visitor the CSRF token for their session. The contact form fetches it before sending an inquiry.
app.get('/api/csrf', (req, res) => {
  if (!req.session.csrfToken) req.session.csrfToken = newCsrfToken();
  res.status(200).json({ csrfToken: req.session.csrfToken });
});

// Create an inquiry (from the contact form). The CSRF token stops other websites from sending inquiries for a visitor.
app.post('/api/inquiries', requireCsrf, (req, res) => {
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
app.post('/api/users/register', requireCsrf, async (req, res) => {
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
app.post('/api/users/login', requireCsrf, async (req, res) => {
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
    req.session.csrfToken = newCsrfToken();
    res.status(200).json({ id: user.id, name: user.name, email: user.email, role: user.role, csrfToken: req.session.csrfToken });
  });
});

// Ends the customer's session on the server and clears the cookie.
app.post('/api/users/logout', requireCsrf, (req, res) => {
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
  res.status(200).json({ ...user, csrfToken: req.session.csrfToken });
});

// Lets a signed-in customer change their own name. Nobody can change another customer's name.
app.put('/api/users/me', requireLogin, requireCsrf, (req, res) => {
  const errors = validateProfile(req.body);
  if (errors.length > 0) {
    return res.status(400).json({ error: 'Invalid profile data', details: errors });
  }
  db.prepare('UPDATE users SET name = ? WHERE id = ?').run(req.body.name.trim(), req.session.userId);
  const user = db.prepare('SELECT id, name, email, role FROM users WHERE id = ?').get(req.session.userId);
  res.status(200).json(user);
});

// ---------- Sales ----------

// Admin records that a painting was sold to a customer. A painting can only be sold once.
app.post('/api/purchases', requireAdmin, (req, res) => {
  const errors = validatePurchase(req.body);
  if (errors.length > 0) {
    return res.status(400).json({ error: 'Invalid purchase data', details: errors });
  }

  const { user_id, painting_id } = req.body;
  const price_paid = req.body.price_paid;

  const customer = db.prepare("SELECT id FROM users WHERE id = ? AND role = 'customer'").get(user_id);
  if (!customer) {
    return res.status(400).json({ error: 'Invalid purchase data', details: ['user_id does not match a customer account'] });
  }

  const painting = db.prepare('SELECT id, price, status FROM paintings WHERE id = ?').get(painting_id);
  if (!painting) {
    return res.status(400).json({ error: 'Invalid purchase data', details: ['painting_id does not match an existing painting'] });
  }
  if (painting.status === 'sold') {
    return res.status(409).json({ error: 'This painting has already been sold' });
  }

  // Record the sale and mark the painting sold together, so one cannot happen without the other.
  const record = db.transaction(() => {
    const result = db
      .prepare('INSERT INTO purchases (user_id, painting_id, price_paid) VALUES (?, ?, ?)')
      .run(user_id, painting_id, price_paid ?? painting.price);
    db.prepare("UPDATE paintings SET status = 'sold' WHERE id = ?").run(painting_id);
    return result.lastInsertRowid;
  });
  const id = record();

  res.status(201).json(db.prepare('SELECT * FROM purchases WHERE id = ?').get(id));
});

// A signed-in customer sees only their own purchases.
app.get('/api/users/me/purchases', requireLogin, (req, res) => {
  const rows = db.prepare(`
    SELECT purchases.id, purchases.price_paid, purchases.created_at,
           paintings.title, paintings.medium
    FROM purchases
    LEFT JOIN paintings ON paintings.id = purchases.painting_id
    WHERE purchases.user_id = ?
    ORDER BY purchases.created_at DESC, purchases.id DESC
  `).all(req.session.userId);
  res.status(200).json(rows);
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

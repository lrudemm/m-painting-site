// Starts the real server on a spare port with a temporary database, then checks the sign-in and access rules.
// Your real paintings.db is never touched.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const PORT = 4123;
const BASE = `http://localhost:${PORT}`;
const DB_FILE = path.join(os.tmpdir(), `painting-test-${process.pid}.db`);
const ADMIN = { email: 'admin@test.local', password: 'admin-test-pass' };
const CUSTOMER = { name: 'Jane Buyer', email: 'jane@test.local', password: 'longenough' };
const OTHER = { name: 'Bob Other', email: 'bob@test.local', password: 'longenough' };

let server;

// Sends one request and returns the status, parsed body and the session cookie (if one was set).
async function call(method, url, { body, cookie, csrf } = {}) {
  const headers = {};
  if (body) headers['Content-Type'] = 'application/json';
  if (cookie) headers.Cookie = cookie;
  if (csrf) headers['X-CSRF-Token'] = csrf;
  const res = await fetch(BASE + url, { method, headers, body: body ? JSON.stringify(body) : undefined });
  const text = await res.text();
  let data = null;
  try { data = JSON.parse(text); } catch { data = text; }
  const setCookie = res.headers.get('set-cookie');
  return { status: res.status, data, cookie: setCookie ? setCookie.split(';')[0] : cookie };
}

// Gets a CSRF token first, then sends a sign-in or registration request with it.
async function postWithToken(url, body) {
  const token = await call('GET', '/api/csrf');
  return call('POST', url, { body, cookie: token.cookie, csrf: token.data.csrfToken });
}

// Waits until the server answers, or gives up after 20 seconds.
async function waitForServer() {
  for (let i = 0; i < 100; i++) {
    try {
      await fetch(`${BASE}/api/paintings`);
      return;
    } catch {
      await new Promise((r) => setTimeout(r, 200));
    }
  }
  throw new Error('Server did not start');
}

beforeAll(async () => {
  for (const file of [DB_FILE, `${DB_FILE}-wal`, `${DB_FILE}-shm`]) fs.rmSync(file, { force: true });
  server = spawn(process.execPath, ['server.js'], {
    cwd: path.join(__dirname, '..', '..'),
    env: {
      ...process.env,
      PORT: String(PORT),
      DB_PATH: DB_FILE,
      NODE_ENV: 'development',
      SESSION_SECRET: 'test-only-secret-that-is-long-enough',
      ADMIN_EMAIL: ADMIN.email,
      ADMIN_PASSWORD: ADMIN.password,
      ADMIN_NAME: 'Test Admin',
      DEMO_EMAIL: 'demo@test.local',
      DEMO_PASSWORD: 'demo-test-pass',
      DEMO_NAME: 'Demo Customer',
    },
    stdio: 'ignore',
  });
  await waitForServer();
}, 30000);

afterAll(() => {
  if (server) server.kill();
  for (const file of [DB_FILE, `${DB_FILE}-wal`, `${DB_FILE}-shm`]) fs.rmSync(file, { force: true });
});

describe('sign-in and access rules', () => {
  let adminCookie;
  let adminCsrf;
  let customerCookie;
  let customerCsrf;
  let customerId;

  beforeAll(async () => {
    const admin = await postWithToken('/api/admin/login', ADMIN);
    adminCookie = admin.cookie;
    adminCsrf = admin.data.csrfToken;

    await postWithToken('/api/users/register', CUSTOMER);
    const login = await postWithToken('/api/users/login', CUSTOMER);
    customerCookie = login.cookie;
    customerCsrf = login.data.csrfToken;
    customerId = login.data.id;
  });

  test('a visitor who is not signed in cannot add a painting (401)', async () => {
    const res = await call('POST', '/api/paintings', {
      body: { title: 'Nope', medium: 'Oil', price: 5 },
    });
    expect(res.status).toBe(401);
  });

  test('a customer cannot add a painting, even with a valid CSRF token (403)', async () => {
    const res = await call('POST', '/api/paintings', {
      body: { title: 'Nope', medium: 'Oil', price: 5 },
      cookie: customerCookie,
      csrf: customerCsrf,
    });
    expect(res.status).toBe(403);
  });

  test('the admin needs the CSRF token to add a painting (403 without, 201 with)', async () => {
    const painting = { title: 'Low Tide', medium: 'Oil on canvas', price: 650 };
    const without = await call('POST', '/api/paintings', { body: painting, cookie: adminCookie });
    expect(without.status).toBe(403);

    const withToken = await call('POST', '/api/paintings', {
      body: painting,
      cookie: adminCookie,
      csrf: adminCsrf,
    });
    expect(withToken.status).toBe(201);
  });

  test('sign-in and registration need the CSRF token (403 without)', async () => {
    const without = await call('POST', '/api/users/login', { body: CUSTOMER });
    expect(without.status).toBe(403);
    const registerWithout = await call('POST', '/api/users/register', { body: OTHER });
    expect(registerWithout.status).toBe(403);
  });

  test('registration refuses an email that already has an account (409)', async () => {
    const res = await postWithToken('/api/users/register', CUSTOMER);
    expect(res.status).toBe(409);
  });

  test('login refuses a wrong password with the same message as an unknown email (401)', async () => {
    const wrong = await postWithToken('/api/users/login', { email: CUSTOMER.email, password: 'wrong-password' });
    const unknown = await postWithToken('/api/users/login', { email: 'nobody@test.local', password: 'wrong-password' });
    expect(wrong.status).toBe(401);
    expect(unknown.status).toBe(401);
    expect(wrong.data).toEqual(unknown.data);
  });

  test('logout ends the session, so the same cookie no longer signs the customer in', async () => {
    const other = await postWithToken('/api/users/register', OTHER);
    expect(other.status).toBe(201);
    const login = await postWithToken('/api/users/login', OTHER);
    const logout = await call('POST', '/api/users/logout', {
      cookie: login.cookie,
      csrf: login.data.csrfToken,
    });
    expect(logout.status).toBe(200);

    const after = await call('GET', '/api/users/me', { cookie: login.cookie });
    expect(after.status).toBe(401);
  });

  test('the contact form needs its CSRF token to send an inquiry (403 without, 201 with)', async () => {
    const inquiry = { name: 'Visitor', email: 'visitor@test.local', message: 'Please paint a harbor.' };
    const without = await call('POST', '/api/inquiries', { body: inquiry });
    expect(without.status).toBe(403);

    const token = await call('GET', '/api/csrf');
    const withToken = await call('POST', '/api/inquiries', {
      body: inquiry,
      cookie: token.cookie,
      csrf: token.data.csrfToken,
    });
    expect(withToken.status).toBe(201);
  });

  test('the demo customer account from the environment can sign in', async () => {
    const res = await postWithToken('/api/users/login', { email: 'demo@test.local', password: 'demo-test-pass' });
    expect(res.status).toBe(200);
    expect(res.data.role).toBe('customer');
  });

  test('a customer sees only their own purchases', async () => {
    const painting = await call('POST', '/api/paintings', {
      body: { title: 'Sunrise Study', medium: 'Watercolor', price: 300 },
      cookie: adminCookie,
      csrf: adminCsrf,
    });
    const sale = await call('POST', '/api/purchases', {
      body: { user_id: customerId, painting_id: painting.data.id },
      cookie: adminCookie,
      csrf: adminCsrf,
    });
    expect(sale.status).toBe(201);

    const mine = await call('GET', '/api/users/me/purchases', { cookie: customerCookie });
    expect(mine.data.map((p) => p.title)).toEqual(['Sunrise Study']);

    const otherLogin = await postWithToken('/api/users/login', OTHER);
    const theirs = await call('GET', '/api/users/me/purchases', { cookie: otherLogin.cookie });
    expect(theirs.data).toEqual([]);
  });
});

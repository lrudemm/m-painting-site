# Meghan Rud ~ Painting

A gallery and sales website for the oil paintings of Meghan Rud. Visitors browse paintings, send commission requests through a contact form, and create customer accounts. The site owner manages paintings and records sales from a protected admin area.

**Live site:** https://m-painting-site.onrender.com

**Demo customer login (for the grader):** `demo@example.com` / `Demo-Test-2026`

The admin account is not published here. The site owner signs in with the admin email and password set in the server's environment.

## What the app does

- **Public visitors:** view the gallery, read the blog and workshop pages, and send a commission inquiry from the contact form.
- **Customers:** create an account, sign in and out, see "Welcome" with their name, and change their own name. A customer sees only their own purchases.
- **Admin (the site owner):** signs in, adds, edits and deletes paintings, and records a sale to a customer. A painting can be sold only once.

## Technology

- **Server:** Node.js with Express 5
- **Database:** SQLite through better-sqlite3
- **Accounts:** bcryptjs password hashing and express-session login sessions
- **Security:** helmet security headers, CSRF tokens on every form and data change, and parameterized SQL queries
- **Tests:** Jest (unit and integration) and Playwright (browser)
- **Front end:** HTML, CSS and plain JavaScript, with the Leaflet map library

## Run it locally

Requirements: Node.js 18.11 or newer, and npm. Run the commands below from the `painting-api` folder unless noted.

1. Clone the repository:
   ```
   git clone https://github.com/lrudemm/m-painting-site.git
   cd m-painting-site/painting-api
   ```
2. Install the packages:
   ```
   npm install
   ```
3. Create your settings file. It must sit in the `painting-api` folder:
   ```
   cp ../.env.example .env
   ```
4. Open `.env` and set `ADMIN_EMAIL`, `ADMIN_NAME`, `ADMIN_PASSWORD`, and `SESSION_SECRET`. Never commit this file.
5. Start the server:
   ```
   npm start
   ```
6. Open http://localhost:3000/ in Chrome.

## Environment variables

| Variable | Purpose |
|---|---|
| `ADMIN_EMAIL` | Email address of the admin account. The account is created or refreshed at startup. |
| `ADMIN_NAME` | Name shown for the admin account. |
| `ADMIN_PASSWORD` | Password for the admin account. Admin sign-in is refused while this is empty. |
| `SESSION_SECRET` | Long random text that signs session cookies. Required when `NODE_ENV` is `production`. |
| `NODE_ENV` | Set to `production` on the live server. This turns on Secure cookies and HSTS. |
| `PORT` | Port the server listens on. Defaults to 3000. |
| `DEMO_EMAIL`, `DEMO_NAME`, `DEMO_PASSWORD` | Optional demo customer account, created at startup for graders. |

To create a session secret, run:

```
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

## Run the tests

From the `painting-api` folder:

```
npm test
```

This runs the Jest unit tests and the integration tests. The integration tests start the real server on a temporary database, so your own `paintings.db` is never changed.

```
npx playwright install chromium
npm run test:e2e
```

The first command downloads a browser, which you only need to do once. The second runs the Playwright browser tests on their own server, port 3100, with a temporary database.

## Project layout

- `painting-api/server.js`: the Express server, routes, sessions and security settings
- `painting-api/src/`: validation rules and the account code
- `painting-api/schema.sql`: database tables
- `painting-api/tests/`: Jest unit and integration tests, and Playwright browser tests
- `public/`: the web pages
- `js/`: the browser scripts
- `css/`, `media/`: styles and images

## Deployment

The live site runs on Render's free Web Service plan.

- Root directory: `painting-api`
- Build command: `npm install`
- Start command: `npm run seed && npm start`
- Health check path: `/api/paintings`
- Environment variables: set in the Render dashboard, not in the code

## Known limits

- The free Render plan has no persistent disk. The server restarts after idle periods and resets the database, so customer accounts, sales and any paintings added since the last restart are lost. The admin and demo accounts are recreated at startup, and the sample paintings are reseeded.
- Sessions are stored in the server's memory, so everyone is signed out on restart. Express warns that this does not scale past one server process, which is fine for this single free instance.
- The admin account is shared by the site owner and the artist, so the site does not record which person made a change.
- Purchases are recorded by the admin. The site does not take payments.
- The content policy allows inline styles, because the Leaflet map library sets some styles from JavaScript.
- Sign-in and registration use a token from the session, which lasts 8 hours.

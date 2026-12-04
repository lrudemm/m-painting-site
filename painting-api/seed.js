import db from './db.js';

// Run with: npm run seed            (only seeds if the table is empty)
//           npm run seed -- --reset (clears both tables, then seeds)
const reset = process.argv.includes('--reset');

const existing = db.prepare('SELECT COUNT(*) AS n FROM paintings').get().n;
if (existing > 0 && !reset) {
  console.log(`Database already has ${existing} paintings. Use --reset to clear and reseed.`);
  process.exit(0);
}

const paintings = [
  { title: 'Morning Tide, St. Augustine', medium: 'Oil on canvas', width: 16, height: 20, price: 650, status: 'available' },
  { title: 'Low Tide at Huguenot Park', medium: 'Oil on canvas', width: 12, height: 16, price: 420, status: 'available' },
  { title: 'Pine Shadows', medium: 'Oil on canvas', width: 24, height: 30, price: 980, status: 'sold' },
  { title: 'Marsh Grass at Dusk', medium: 'Oil on canvas', width: 18, height: 24, price: 780, status: 'available' },
  { title: 'Sandbar Light', medium: 'Oil on panel', width: 11, height: 14, price: 340, status: 'available' },
  { title: 'River Bend, St. Johns', medium: 'Oil on canvas', width: 20, height: 20, price: 700, status: 'available' },
  { title: 'Oak Lane Study', medium: 'Oil on panel', width: 9, height: 12, price: 225, status: 'available' },
  { title: 'Storm Over the Jetty', medium: 'Oil on canvas', width: 30, height: 40, price: 1500, status: 'available' },
  { title: 'Blue Heron Cove', medium: 'Oil on canvas', width: 16, height: 20, price: 650, status: 'sold' },
];

// painting: the title of the painting this inquiry is about, or null for a general inquiry
const inquiries = [
  { painting: 'Storm Over the Jetty', name: 'Dana Whitfield', email: 'dana@example.com', message: 'Is this still available? Could you tell me the shipping options?' },
  { painting: 'Morning Tide, St. Augustine', name: 'Chris Kell', email: 'chris@example.com', message: 'Would you consider a similar piece in a larger size?' },
  { painting: null, name: 'Alex Morgan', email: 'alex@example.com', message: 'I would like to ask about commissioning a painting of my home.' },
];

const insertPainting = db.prepare(
  'INSERT INTO paintings (title, medium, width_in, height_in, price, status) VALUES (?, ?, ?, ?, ?, ?)'
);
const insertInquiry = db.prepare(
  'INSERT INTO inquiries (painting_id, name, email, message) VALUES (?, ?, ?, ?)'
);

// A transaction means either everything is inserted or nothing is.
const seed = db.transaction(() => {
  if (reset) {
    db.exec('DELETE FROM inquiries; DELETE FROM paintings;');
  }

  const idByTitle = {};
  for (const p of paintings) {
    const info = insertPainting.run(p.title, p.medium, p.width, p.height, p.price, p.status);
    idByTitle[p.title] = info.lastInsertRowid;
  }

  for (const q of inquiries) {
    const paintingId = q.painting ? idByTitle[q.painting] : null;
    insertInquiry.run(paintingId, q.name, q.email, q.message);
  }
});

seed();
console.log(`Seeded ${paintings.length} paintings and ${inquiries.length} inquiries.`);
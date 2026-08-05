const sqlite3 = require('sqlite3').verbose();
const bcrypt = require('bcryptjs');

const db = new sqlite3.Database('./flight_system.db', (err) => {
  if (err) console.error('Database opening error:', err);
  else console.log('Connected to SQLite database.');
});

db.serialize(() => {
  // Drop tables to auto-migrate schema
  db.run(`DROP TABLE IF EXISTS hotel_bookings`);
  db.run(`DROP TABLE IF EXISTS payments`);
  db.run(`DROP TABLE IF EXISTS bookings`);
  db.run(`DROP TABLE IF EXISTS hotels`);
  db.run(`DROP TABLE IF EXISTS flights`);
  db.run(`DROP TABLE IF EXISTS users`);

  // 1. Users Table
  db.run(`CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    email TEXT UNIQUE NOT NULL,
    password TEXT NOT NULL,
    role TEXT DEFAULT 'user'
  )`);

  // 2. Flights Table (Supports Domestic & International)
  db.run(`CREATE TABLE IF NOT EXISTS flights (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    flight_type TEXT DEFAULT 'DOMESTIC',
    airline TEXT NOT NULL,
    flight_number TEXT UNIQUE NOT NULL,
    origin TEXT NOT NULL,
    destination TEXT NOT NULL,
    departure_time DATETIME NOT NULL,
    arrival_time DATETIME NOT NULL,
    base_price REAL NOT NULL,
    free_baggage TEXT DEFAULT '20 kg Checked + 7 kg Cabin',
    available_seats INTEGER NOT NULL
  )`);

  // 3. Bookings Table
  db.run(`CREATE TABLE IF NOT EXISTS bookings (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    flight_id INTEGER NOT NULL,
    trip_type TEXT DEFAULT 'one_way',
    travel_class TEXT DEFAULT 'Economy',
    departure_date TEXT NOT NULL,
    return_date TEXT,
    extra_baggage_kg INTEGER DEFAULT 0,
    total_price REAL NOT NULL,
    booking_status TEXT DEFAULT 'CONFIRMED',
    booking_date DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY(user_id) REFERENCES users(id),
    FOREIGN KEY(flight_id) REFERENCES flights(id)
  )`);

  // 4. Hotels Table (Supports Domestic & International)
  db.run(`CREATE TABLE IF NOT EXISTS hotels (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    hotel_type TEXT DEFAULT 'DOMESTIC',
    country TEXT NOT NULL,
    city TEXT NOT NULL,
    hotel_name TEXT NOT NULL,
    price_per_night REAL NOT NULL,
    rating REAL DEFAULT 4.5
  )`);

  // 5. Hotel Bookings Table
  db.run(`CREATE TABLE IF NOT EXISTS hotel_bookings (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    hotel_id INTEGER NOT NULL,
    nights INTEGER DEFAULT 1,
    total_price REAL NOT NULL,
    booking_status TEXT DEFAULT 'CONFIRMED',
    booking_date DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY(user_id) REFERENCES users(id),
    FOREIGN KEY(hotel_id) REFERENCES hotels(id)
  )`);

  // Seed Admin & Default Users
  const adminPassword = bcrypt.hashSync('admin123', 10);
  const userPassword = bcrypt.hashSync('user123', 10);

  db.run(`INSERT OR IGNORE INTO users (id, name, email, password, role) VALUES 
    (1, 'System Admin', 'admin@sky.com', '${adminPassword}', 'admin'),
    (2, 'Jane Doe', 'jane@sky.com', '${userPassword}', 'user')`);

  // Seed Domestic & International Flights (Prices in BDT)
  db.run(`INSERT OR IGNORE INTO flights (id, flight_type, airline, flight_number, origin, destination, departure_time, arrival_time, base_price, free_baggage, available_seats) VALUES 
    (1, 'DOMESTIC', 'US-Bangla Airlines', 'BS-101', 'Dhaka (DAC)', 'Cox''s Bazar (CXB)', '2026-09-01 08:30', '2026-09-01 09:30', 4500.0, '20 kg Checked + 7 kg Cabin', 70),
    (2, 'DOMESTIC', 'NOVOAIR', 'VQ-902', 'Dhaka (DAC)', 'Cox''s Bazar (CXB)', '2026-09-01 10:15', '2026-09-01 11:15', 4800.0, '20 kg Checked + 7 kg Cabin', 65),
    (3, 'DOMESTIC', 'Biman Bangladesh', 'BG-433', 'Dhaka (DAC)', 'Cox''s Bazar (CXB)', '2026-09-01 14:00', '2026-09-01 15:00', 4100.0, '25 kg Checked + 7 kg Cabin', 120),
    (4, 'DOMESTIC', 'Air Astra', '2A-211', 'Dhaka (DAC)', 'Chattogram (CGP)', '2026-09-02 11:00', '2026-09-02 11:50', 3800.0, '20 kg Checked + 7 kg Cabin', 68),
    (5, 'DOMESTIC', 'Biman Bangladesh', 'BG-603', 'Dhaka (DAC)', 'Sylhet (ZYL)', '2026-09-03 15:45', '2026-09-03 16:35', 3500.0, '20 kg Checked + 7 kg Cabin', 80),
    (6, 'INTERNATIONAL', 'Biman Bangladesh', 'BG-388', 'Dhaka (DAC)', 'Bangkok (BKK)', '2026-09-05 10:00', '2026-09-05 13:30', 28500.0, '30 kg Checked + 7 kg Cabin', 150),
    (7, 'INTERNATIONAL', 'US-Bangla Airlines', 'BS-307', 'Dhaka (DAC)', 'Dubai (DXB)', '2026-09-06 18:45', '2026-09-06 22:15', 42000.0, '30 kg Checked + 7 kg Cabin', 180),
    (8, 'INTERNATIONAL', 'Singapore Airlines', 'SQ-447', 'Dhaka (DAC)', 'Singapore (SIN)', '2026-09-07 23:55', '2026-09-08 06:00', 48500.0, '35 kg Checked + 7 kg Cabin', 200),
    (9, 'INTERNATIONAL', 'Biman Bangladesh', 'BG-201', 'Dhaka (DAC)', 'London (LHR)', '2026-09-10 09:30', '2026-09-10 16:00', 89000.0, '35 kg Checked + 7 kg Cabin', 220)`);

  // Seed Domestic & International Hotels (Prices in BDT)
  db.run(`INSERT OR IGNORE INTO hotels (id, hotel_type, country, city, hotel_name, price_per_night, rating) VALUES 
    (1, 'DOMESTIC', 'Bangladesh', 'Cox''s Bazar', 'Ocean Paradise Hotel & Resort', 6500.0, 4.7),
    (2, 'DOMESTIC', 'Bangladesh', 'Cox''s Bazar', 'Sayeman Beach Resort', 8500.0, 4.8),
    (3, 'DOMESTIC', 'Bangladesh', 'Chattogram', 'Radisson Blu Chattogram Bay View', 12000.0, 4.9),
    (4, 'DOMESTIC', 'Bangladesh', 'Sylhet', 'Grand Sultan Tea Resort & Golf', 11000.0, 4.8),
    (5, 'INTERNATIONAL', 'Thailand', 'Bangkok', 'The Berkeley Hotel Pratunam', 7800.0, 4.6),
    (6, 'INTERNATIONAL', 'Thailand', 'Bangkok', 'Amari Bangkok', 11500.0, 4.7),
    (7, 'INTERNATIONAL', 'UAE', 'Dubai', 'Atana Hotel Dubai', 14500.0, 4.5),
    (8, 'INTERNATIONAL', 'UAE', 'Dubai', 'Atlantis, The Palm', 45000.0, 4.9),
    (9, 'INTERNATIONAL', 'Singapore', 'Singapore', 'Marina Bay Sands', 65000.0, 4.9),
    (10, 'INTERNATIONAL', 'UK', 'London', 'Hilton London Metropole', 28000.0, 4.6)`);
});

module.exports = db;
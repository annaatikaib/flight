const express = require('express');
const session = require('express-session');
const bcrypt = require('bcryptjs');
const db = require('./database');
const path = require('path');

const app = express();
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(express.static(path.join(__dirname, 'public')));

app.use(session({
  secret: 'flight_secret_key_2026',
  resave: false,
  saveUninitialized: false,
  cookie: { secure: false, maxAge: 24 * 60 * 60 * 1000 }
}));

// Middlewares
const isAuthenticated = (req, res, next) => {
  if (req.session.user) return next();
  res.status(401).json({ error: 'Unauthorized. Please log in.' });
};

const isAdmin = (req, res, next) => {
  if (req.session.user && req.session.user.role === 'admin') return next();
  res.status(403).json({ error: 'Access denied. Admin rights required.' });
};

// --- AUTHENTICATION ROUTES ---
app.post('/api/register', (req, res) => {
  const { name, email, password } = req.body;
  if (!name || !email || !password) return res.status(400).json({ error: 'All fields are required.' });

  const hashedPassword = bcrypt.hashSync(password, 10);
  db.run(
    `INSERT INTO users (name, email, password, role) VALUES (?, ?, ?, 'user')`,
    [name.trim(), email.trim().toLowerCase(), hashedPassword],
    function(err) {
      if (err) return res.status(400).json({ error: 'Email is already registered.' });
      res.json({ message: 'Registration successful! Please log in.' });
    }
  );
});

app.post('/api/login', (req, res) => {
  const { email, password } = req.body;
  if (!email || !password) return res.status(400).json({ error: 'Email and password required.' });

  db.get(`SELECT * FROM users WHERE LOWER(email) = ?`, [email.trim().toLowerCase()], (err, user) => {
    if (err || !user) return res.status(400).json({ error: 'Invalid email or password.' });
    if (!bcrypt.compareSync(password, user.password)) return res.status(400).json({ error: 'Invalid email or password.' });

    req.session.user = { id: user.id, name: user.name, email: user.email, role: user.role };
    res.json({ message: 'Logged in successfully', user: req.session.user });
  });
});

app.post('/api/logout', (req, res) => {
  req.session.destroy();
  res.json({ message: 'Logged out successfully' });
});

app.get('/api/me', (req, res) => res.json({ user: req.session.user || null }));

// --- FLIGHT ROUTES ---
app.get('/api/flights', (req, res) => {
  const { origin, destination, flight_type } = req.query;
  let query = 'SELECT * FROM flights WHERE available_seats > 0';
  let params = [];

  if (flight_type && flight_type !== 'ALL') {
    query += ' AND flight_type = ?';
    params.push(flight_type);
  }
  if (origin) {
    query += ' AND LOWER(origin) LIKE ?';
    params.push(`%${origin.toLowerCase().trim()}%`);
  }
  if (destination) {
    query += ' AND LOWER(destination) LIKE ?';
    params.push(`%${destination.toLowerCase().trim()}%`);
  }

  db.all(query, params, (err, rows) => {
    if (err) return res.status(500).json({ error: err.message });
    res.json(rows);
  });
});

app.post('/api/bookings', isAuthenticated, (req, res) => {
  const { flight_id, trip_type, travel_class, departure_date, return_date, extra_baggage_kg } = req.body;
  const userId = req.session.user.id;

  db.get(`SELECT * FROM flights WHERE id = ?`, [flight_id], (err, flight) => {
    if (err || !flight) return res.status(404).json({ error: 'Flight not found.' });

    let classMultiplier = 1.0;
    if (travel_class === 'Premium Economy') classMultiplier = 1.35;
    if (travel_class === 'Business') classMultiplier = 1.8;
    if (travel_class === 'First Class') classMultiplier = 2.5;

    let tripMultiplier = (trip_type === 'round_trip') ? 2.0 : 1.0;
    const extraBaggageFee = (parseInt(extra_baggage_kg) || 0) * 120; // ৳120 per kg

    const totalPrice = (flight.base_price * classMultiplier * tripMultiplier) + extraBaggageFee;

    db.run(
      `INSERT INTO bookings (user_id, flight_id, trip_type, travel_class, departure_date, return_date, extra_baggage_kg, total_price) 
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [userId, flight_id, trip_type, travel_class, departure_date, return_date || null, parseInt(extra_baggage_kg) || 0, totalPrice],
      function(err) {
        if (err) return res.status(500).json({ error: err.message });
        db.run(`UPDATE flights SET available_seats = available_seats - 1 WHERE id = ?`, [flight_id]);
        res.json({ message: 'Flight ticket booked successfully!', bookingId: this.lastID, totalPrice });
      }
    );
  });
});

app.get('/api/my-bookings', isAuthenticated, (req, res) => {
  const userId = req.session.user.id;
  const query = `
    SELECT b.id as booking_id, b.trip_type, b.travel_class, b.departure_date, b.return_date, 
           b.extra_baggage_kg, b.total_price, b.booking_status, 
           f.flight_type, f.airline, f.flight_number, f.origin, f.destination, f.departure_time, f.free_baggage
    FROM bookings b
    JOIN flights f ON b.flight_id = f.id
    WHERE b.user_id = ?
    ORDER BY b.booking_date DESC`;

  db.all(query, [userId], (err, rows) => {
    if (err) return res.status(500).json({ error: err.message });
    res.json(rows);
  });
});

app.post('/api/bookings/:id/cancel', isAuthenticated, (req, res) => {
  const bookingId = req.params.id;
  const userId = req.session.user.id;

  db.get(`SELECT * FROM bookings WHERE id = ? AND user_id = ? AND booking_status = 'CONFIRMED'`, [bookingId, userId], (err, booking) => {
    if (err || !booking) return res.status(404).json({ error: 'Active booking not found.' });

    db.run(`UPDATE bookings SET booking_status = 'CANCELLED' WHERE id = ?`, [bookingId], (err) => {
      if (err) return res.status(500).json({ error: err.message });
      db.run(`UPDATE flights SET available_seats = available_seats + 1 WHERE id = ?`, [booking.flight_id]);
      res.json({ message: 'Booking cancelled successfully.' });
    });
  });
});

// --- HOTEL ROUTES ---
app.get('/api/hotels', (req, res) => {
  const { city, hotel_type } = req.query;
  let query = 'SELECT * FROM hotels WHERE 1=1';
  let params = [];

  if (hotel_type && hotel_type !== 'ALL') {
    query += ' AND hotel_type = ?';
    params.push(hotel_type);
  }
  if (city) {
    query += ' AND LOWER(city) LIKE ?';
    params.push(`%${city.toLowerCase().trim()}%`);
  }

  db.all(query, params, (err, rows) => {
    if (err) return res.status(500).json({ error: err.message });
    res.json(rows);
  });
});

app.post('/api/hotel-bookings', isAuthenticated, (req, res) => {
  const { hotel_id, nights } = req.body;
  const numNights = parseInt(nights) || 1;
  const userId = req.session.user.id;

  db.get(`SELECT * FROM hotels WHERE id = ?`, [hotel_id], (err, hotel) => {
    if (err || !hotel) return res.status(404).json({ error: 'Hotel not found.' });
    const totalAmount = hotel.price_per_night * numNights;
    db.run(`INSERT INTO hotel_bookings (user_id, hotel_id, nights, total_price) VALUES (?, ?, ?, ?)`,
      [userId, hotel_id, numNights, totalAmount],
      function(err) {
        if (err) return res.status(500).json({ error: err.message });
        res.json({ message: 'Hotel reserved successfully!', bookingId: this.lastID, amount: totalAmount });
      }
    );
  });
});

app.get('/api/my-hotel-bookings', isAuthenticated, (req, res) => {
  const userId = req.session.user.id;
  const query = `
    SELECT hb.id as booking_id, hb.nights, hb.total_price, hb.booking_status, h.hotel_name, h.city, h.country, h.hotel_type
    FROM hotel_bookings hb JOIN hotels h ON hb.hotel_id = h.id
    WHERE hb.user_id = ? ORDER BY hb.booking_date DESC`;

  db.all(query, [userId], (err, rows) => {
    if (err) return res.status(500).json({ error: err.message });
    res.json(rows);
  });
});

// --- ADMIN ROUTES ---
app.post('/api/admin/flights', isAdmin, (req, res) => {
  const { flight_type, airline, flight_number, origin, destination, departure_time, arrival_time, base_price, free_baggage, total_seats } = req.body;
  db.run(
    `INSERT INTO flights (flight_type, airline, flight_number, origin, destination, departure_time, arrival_time, base_price, free_baggage, available_seats) 
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [flight_type || 'DOMESTIC', airline, flight_number, origin, destination, departure_time, arrival_time, base_price, free_baggage, total_seats],
    function(err) {
      if (err) return res.status(400).json({ error: err.message });
      res.json({ message: 'Flight route added successfully', flightId: this.lastID });
    }
  );
});

app.listen(3000, () => console.log('Server running on http://localhost:3000'));
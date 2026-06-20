// ═══════════════════════════════════════════════════════════════
//  VoltSpot — Database Layer  (SQL.js / SQLite in the browser)
//
//  Schema
//  ──────
//  users    (id, name, email, phone, city, created_at)
//  stations (id, name, addr, city, kw, plugs, price_per_kwh,
//            plug_types, rating, pos_x, pos_y, fast, created_at)
//  sessions (id, station_id, avail, active_sessions, updated_at)
//  bookings (id, booking_ref, user_email, station_id,
//            vehicle, date, time_slot, duration_hrs,
//            kwh, total_inr, status, created_at)
// ═══════════════════════════════════════════════════════════════

const DB = (() => {
  let _db = null;   // sql.js Database instance
  const STORAGE_KEY = 'voltspot_sqlitedb';

  // ── helpers ────────────────────────────────────────────────
  function _run(sql, params = []) {
    _db.run(sql, params);
  }

  function _query(sql, params = []) {
    const stmt = _db.prepare(sql);
    stmt.bind(params);
    const rows = [];
    while (stmt.step()) rows.push(stmt.getAsObject());
    stmt.free();
    return rows;
  }

  function _get(sql, params = []) {
    return _query(sql, params)[0] || null;
  }

  function _persist() {
    const data = _db.export();          // Uint8Array
    const b64  = btoa(String.fromCharCode(...data));
    localStorage.setItem(STORAGE_KEY, b64);
  }

  function _load() {
    const b64 = localStorage.getItem(STORAGE_KEY);
    if (!b64) return null;
    const binary = atob(b64);
    const arr    = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) arr[i] = binary.charCodeAt(i);
    return arr;
  }

  // ── schema ─────────────────────────────────────────────────
  function _createSchema() {
    _db.run(`
      CREATE TABLE IF NOT EXISTS users (
        id         INTEGER PRIMARY KEY AUTOINCREMENT,
        name       TEXT NOT NULL,
        email      TEXT NOT NULL UNIQUE,
        phone      TEXT,
        city       TEXT DEFAULT 'Mumbai',
        created_at TEXT DEFAULT (datetime('now'))
      );

      CREATE TABLE IF NOT EXISTS stations (
        id             INTEGER PRIMARY KEY AUTOINCREMENT,
        name           TEXT NOT NULL,
        addr           TEXT,
        city           TEXT,
        kw             INTEGER,
        plugs          INTEGER,
        price_per_kwh  REAL,
        plug_types     TEXT,        -- JSON array stored as string
        rating         REAL,
        pos_x          TEXT,
        pos_y          TEXT,
        fast           INTEGER DEFAULT 0,
        created_at     TEXT DEFAULT (datetime('now'))
      );

      CREATE TABLE IF NOT EXISTS sessions (
        id              INTEGER PRIMARY KEY AUTOINCREMENT,
        station_id      INTEGER UNIQUE REFERENCES stations(id),
        avail           INTEGER,
        active_sessions INTEGER,
        updated_at      TEXT DEFAULT (datetime('now'))
      );

      CREATE TABLE IF NOT EXISTS bookings (
        id           INTEGER PRIMARY KEY AUTOINCREMENT,
        booking_ref  TEXT NOT NULL UNIQUE,
        user_email   TEXT,
        station_id   INTEGER REFERENCES stations(id),
        vehicle      TEXT,
        date         TEXT,
        time_slot    TEXT,
        duration_hrs REAL,
        kwh          REAL,
        total_inr    INTEGER,
        status       TEXT DEFAULT 'Confirmed',
        created_at   TEXT DEFAULT (datetime('now'))
      );
    `);
  }

  // ── init ───────────────────────────────────────────────────
  async function init() {
    const SQL = await initSqlJs({
      locateFile: file => `https://cdnjs.cloudflare.com/ajax/libs/sql.js/1.10.2/${file}`
    });

    const saved = _load();
    _db = saved ? new SQL.Database(saved) : new SQL.Database();
    _createSchema();
    _persist();   // ensure schema is saved even on first run
    return true;
  }

  // ══════════════════════════════════════════════════════════
  //  USERS
  // ══════════════════════════════════════════════════════════
  function upsertUser({ name, email, phone, city }) {
    const existing = _get('SELECT id FROM users WHERE email = ?', [email]);
    if (existing) {
      _run(
        'UPDATE users SET name=?, phone=?, city=? WHERE email=?',
        [name, phone, city, email]
      );
    } else {
      _run(
        'INSERT INTO users (name, email, phone, city) VALUES (?,?,?,?)',
        [name, email, phone, city]
      );
    }
    _persist();
    return _get('SELECT * FROM users WHERE email = ?', [email]);
  }

  function getUser(email) {
    return _get('SELECT * FROM users WHERE email = ?', [email]);
  }

  function getFirstUser() {
    return _get('SELECT * FROM users ORDER BY id LIMIT 1');
  }

  // ══════════════════════════════════════════════════════════
  //  STATIONS
  // ══════════════════════════════════════════════════════════
  function seedStations(locationName) {
    // Clear old stations + sessions for this location
    const oldIds = _query('SELECT id FROM stations WHERE city = ?', [locationName]).map(r => r.id);
    if (oldIds.length) {
      _run(`DELETE FROM sessions WHERE station_id IN (${oldIds.map(() => '?').join(',')})`, oldIds);
      _run(`DELETE FROM stations WHERE city = ?`, [locationName]);
    }

    const baseNames = [
      'Central EV Hub', 'City Supercharger', 'Mall Charge Point',
      'Tech Park Chargers', 'Highway Fast Charge', 'Downtown Grid',
      'Airport EV Bays', 'Metro Charge Lane'
    ];
    const kwOptions    = [50, 75, 120, 150, 250, 350];
    const typeOptions  = [
      ['CCS'], ['CCS','Type 2'], ['CCS','CHAdeMO'], ['Type 2']
    ];

    baseNames.forEach((base, idx) => {
      const plugs  = Math.floor(Math.random() * 10) + 4;
      const avail  = Math.floor(Math.random() * (plugs + 1));
      const kw     = kwOptions[Math.floor(Math.random() * kwOptions.length)];
      const fast   = kw >= 150 ? 1 : 0;
      const types  = typeOptions[Math.floor(Math.random() * typeOptions.length)];
      const price  = 18 + Math.floor(Math.random() * 8);
      const rating = (4.0 + Math.random()).toFixed(2);
      const posX   = `${(15 + Math.random() * 70).toFixed(1)}%`;
      const posY   = `${(20 + Math.random() * 60).toFixed(1)}%`;

      _run(
        `INSERT INTO stations (name,addr,city,kw,plugs,price_per_kwh,plug_types,rating,pos_x,pos_y,fast)
         VALUES (?,?,?,?,?,?,?,?,?,?,?)`,
        [
          `${locationName} ${base}`,
          `${locationName} · Station #${idx + 1}`,
          locationName, kw, plugs, price,
          JSON.stringify(types),
          rating, posX, posY, fast
        ]
      );

      const sid = _get('SELECT last_insert_rowid() AS id').id;
      _run(
        'INSERT INTO sessions (station_id, avail, active_sessions) VALUES (?,?,?)',
        [sid, avail, plugs - avail]
      );
    });

    _persist();
  }

  function getStationsForCity(city) {
    return _query(`
      SELECT s.*, se.avail, se.active_sessions
      FROM   stations s
      JOIN   sessions se ON se.station_id = s.id
      WHERE  s.city = ?
      ORDER  BY s.id
    `, [city]).map(_hydrateStation);
  }

  function updateSessionAvail(stationId, newAvail, plugs) {
    const status = newAvail === 0 ? 'full' : newAvail < plugs / 2 ? 'busy' : 'available';
    _run(
      `UPDATE sessions SET avail=?, active_sessions=?, updated_at=datetime('now') WHERE station_id=?`,
      [newAvail, plugs - newAvail, stationId]
    );
    // No _persist here — called in bulk; caller persists once after the loop
    return status;
  }

  function batchPersist() { _persist(); }

  function _hydrateStation(row) {
    const avail = row.avail ?? 0;
    const plugs = row.plugs ?? 1;
    return {
      id:     row.id,
      name:   row.name,
      addr:   row.addr,
      city:   row.city,
      kw:     row.kw,
      plugs,
      avail,
      price:  row.price_per_kwh,
      type:   JSON.parse(row.plug_types || '["CCS"]'),
      rating: parseFloat(row.rating),
      fast:   !!row.fast,
      x:      row.pos_x,
      y:      row.pos_y,
      status: avail === 0 ? 'full' : avail < plugs / 2 ? 'busy' : 'available'
    };
  }

  function getStationById(id) {
    const row = _get(`
      SELECT s.*, se.avail, se.active_sessions
      FROM   stations s
      JOIN   sessions se ON se.station_id = s.id
      WHERE  s.id = ?
    `, [id]);
    return row ? _hydrateStation(row) : null;
  }

  function getStats(city) {
    const rows = _query(`
      SELECT s.plugs, se.avail, se.active_sessions
      FROM   stations s JOIN sessions se ON se.station_id = s.id
      WHERE  s.city = ?
    `, [city]);
    return {
      totalStations:  rows.length,
      totalAvail:     rows.reduce((a, r) => a + r.avail, 0),
      totalActive:    rows.reduce((a, r) => a + r.active_sessions, 0),
    };
  }

  // ══════════════════════════════════════════════════════════
  //  BOOKINGS
  // ══════════════════════════════════════════════════════════
  function createBooking({ bookingRef, userEmail, stationId, vehicle, date, timeSlot, durationHrs, kwh, totalInr }) {
    _run(
      `INSERT INTO bookings
         (booking_ref,user_email,station_id,vehicle,date,time_slot,duration_hrs,kwh,total_inr,status)
       VALUES (?,?,?,?,?,?,?,?,?,'Confirmed')`,
      [bookingRef, userEmail, stationId, vehicle, date, timeSlot, durationHrs, kwh, totalInr]
    );
    _persist();
    return _get('SELECT * FROM bookings WHERE booking_ref = ?', [bookingRef]);
  }

  function getBookingsForUser(email) {
    return _query(`
      SELECT b.*, s.name AS station_name, s.addr AS station_addr, s.kw
      FROM   bookings b
      JOIN   stations s ON s.id = b.station_id
      WHERE  b.user_email = ?
      ORDER  BY b.created_at DESC
    `, [email]);
  }

  function cancelBooking(bookingRef) {
    _run(
      `UPDATE bookings SET status='Cancelled' WHERE booking_ref = ?`,
      [bookingRef]
    );
    _persist();
  }

  function countConfirmedBookings(email) {
    const r = _get(
      `SELECT COUNT(*) AS n FROM bookings WHERE user_email=? AND status='Confirmed'`,
      [email]
    );
    return r ? r.n : 0;
  }

  // ══════════════════════════════════════════════════════════
  //  DEBUG — exposes a console helper
  // ══════════════════════════════════════════════════════════
  function debugQuery(sql) {
    try { return _query(sql); }
    catch(e) { return { error: e.message }; }
  }

  // ── public API ─────────────────────────────────────────────
  return {
    init,
    // users
    upsertUser, getUser, getFirstUser,
    // stations
    seedStations, getStationsForCity, getStationById,
    updateSessionAvail, batchPersist, getStats,
    // bookings
    createBooking, getBookingsForUser, cancelBooking, countConfirmedBookings,
    // debug
    debugQuery,
  };
})();
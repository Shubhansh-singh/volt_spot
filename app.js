// ═══════════════════════════════════════════════════════════════
//  VoltSpot — App Logic  (backed by DB via db.js)
// ═══════════════════════════════════════════════════════════════

// ── STATE ──────────────────────────────────────────────────────
let stations        = [];
let selectedStation = null;
let currentFilter   = 'all';
let selectedTime    = null;
let currentUserEmail = null;
let currentCity      = 'Mumbai';

// ── BOOT ───────────────────────────────────────────────────────
window.addEventListener('load', async () => {
  showDBBanner('Initialising database…');

  try {
    await DB.init();
  } catch (err) {
    showDBBanner('⚠ DB failed to load: ' + err.message, true);
    console.error(err);
    return;
  }

  hideDBBanner();

  // Restore profile from DB (first user, if any)
  const user = DB.getFirstUser();
  if (user) {
    document.getElementById('profileName').value  = user.name  || '';
    document.getElementById('profileEmail').value = user.email || '';
    document.getElementById('profilePhone').value = user.phone || '';
    document.getElementById('profileCity').value  = user.city  || 'Mumbai';
    currentUserEmail = user.email;
    currentCity      = user.city || 'Mumbai';
    updateProfilePreview(user);
  }

  const locInput = document.getElementById('locationInput');
  if (locInput) locInput.value = currentCity;

  await loadStationsForCity(currentCity);
  updateBookingsBadge();
});

// ── DB BANNER (loading indicator) ─────────────────────────────
function showDBBanner(msg, isError = false) {
  let el = document.getElementById('dbBanner');
  if (!el) {
    el = document.createElement('div');
    el.id = 'dbBanner';
    Object.assign(el.style, {
      position: 'fixed', bottom: '60px', right: '20px', zIndex: 9999,
      background: isError ? 'rgba(255,68,68,0.15)' : 'rgba(0,255,136,0.1)',
      border: '1px solid ' + (isError ? 'rgba(255,68,68,0.4)' : 'rgba(0,255,136,0.3)'),
      color: isError ? 'var(--danger)' : 'var(--accent)',
      padding: '10px 18px', fontFamily: "'DM Mono', monospace",
      fontSize: '11px', letterSpacing: '0.5px',
      backdropFilter: 'blur(8px)',
    });
    document.body.appendChild(el);
  }
  el.textContent = msg;
  el.style.display = 'block';
}

function hideDBBanner() {
  const el = document.getElementById('dbBanner');
  if (el) el.style.display = 'none';
}

// ══════════════════════════════════════════════════════════════
//  STATIONS
// ══════════════════════════════════════════════════════════════
async function loadStationsForCity(city) {
  currentCity = city;

  let rows = DB.getStationsForCity(city);
  if (!rows.length) {
    DB.seedStations(city);
    rows = DB.getStationsForCity(city);
  }

  stations = rows;
  renderStations(stations);
  renderMapPins(stations);
  updateStats();
}

function handleLocationSearch() {
  const input = document.getElementById('locationInput');
  if (!input) return;
  const value = input.value.trim();
  if (!value) { alert('Please enter a location (city or area).'); return; }
  loadStationsForCity(value);
}

function renderStations(list) {
  const container = document.getElementById('stationList');
  container.innerHTML = '';

  if (!list.length) {
    container.innerHTML = `
      <div style="text-align:center;padding:40px 20px;color:var(--muted)">
        <div style="font-size:28px;margin-bottom:10px">📡</div>
        <div style="font-size:12px">No stations found for this filter.</div>
      </div>`;
    return;
  }

  list.forEach((s, idx) => {
    const dots = Array.from({ length: s.plugs }, (_, i) =>
      i < s.avail
        ? '<div class="plug-dot avail" title="Available"></div>'
        : '<div class="plug-dot inuse"  title="In Use"></div>'
    ).join('');

    const card = document.createElement('div');
    card.className = 'station-card' + (selectedStation && selectedStation.id === s.id ? ' selected' : '');
    card.style.animationDelay = (0.03 * idx) + 's';
    card.onclick = () => selectStation(s);
    card.innerHTML =
      '<div class="station-top">' +
        '<div>' +
          '<div class="station-name">' + s.name + '</div>' +
          '<div class="station-addr">' + s.addr + '</div>' +
        '</div>' +
        '<span class="status-badge ' + s.status + '">' +
          (s.status === 'available' ? 'Available' : s.status === 'busy' ? 'Busy' : 'Full') +
        '</span>' +
      '</div>' +
      '<div class="station-meta">' +
        '<span>⚡ ' + s.kw + ' kW</span>' +
        '<span>🔌 ' + s.avail + '/' + s.plugs + ' free</span>' +
        '<span>⭐ ' + (s.rating || 0).toFixed(1) + '</span>' +
        '<span>' + (s.type || []).join(' · ') + '</span>' +
      '</div>' +
      '<div class="plug-dots">' + dots + '</div>';
    container.appendChild(card);
  });
}

function renderMapPins(list) {
  const canvas = document.getElementById('mapCanvas');
  if (!canvas) return;
  canvas.querySelectorAll('.map-pin').forEach(p => p.remove());

  list.forEach(s => {
    const pin = document.createElement('div');
    pin.className = 'map-pin';
    pin.style.left = s.x;
    pin.style.top  = s.y;
    pin.setAttribute('data-id', s.id);
    pin.innerHTML =
      '<div class="pin-body ' + s.status + '">' +
        '<span class="pin-icon">⚡</span>' +
      '</div>' +
      '<div class="pin-label">' + s.name + '</div>';
    canvas.appendChild(pin);
  });
}

function updateStats() {
  const stats = DB.getStats(currentCity);
  document.getElementById('statAvail').textContent    = stats.totalAvail;
  document.getElementById('statStations').textContent = stats.totalStations;
  document.getElementById('statActive').textContent   = stats.totalActive;
  document.getElementById('statKwh').textContent      = (stats.totalActive * 87.4).toFixed(0);
}

function selectStation(s) {
  selectedStation = s;
  document.querySelectorAll('.station-card').forEach(card => {
    const title = card.querySelector('.station-name') ? card.querySelector('.station-name').textContent : '';
    card.classList.toggle('selected', title === s.name);
  });
}

// ══════════════════════════════════════════════════════════════
//  FILTERS
// ══════════════════════════════════════════════════════════════
function setFilter(f, btn) {
  currentFilter = f;
  document.querySelectorAll('.filter-chip').forEach(c => c.classList.remove('active'));
  btn.classList.add('active');
  applyFilters(document.getElementById('nameFilterInput') ? document.getElementById('nameFilterInput').value : '');
}

function filterStations(q) { applyFilters(q); }

function applyFilters(q) {
  q = q || '';
  const list = stations.filter(function(s) {
    const matchQ =
      !q ||
      s.name.toLowerCase().indexOf(q.toLowerCase()) !== -1 ||
      s.addr.toLowerCase().indexOf(q.toLowerCase()) !== -1;
    const matchF =
      currentFilter === 'all' ||
      (currentFilter === 'available' && s.status === 'available') ||
      (currentFilter === 'fast'      && s.fast);
    return matchQ && matchF;
  });
  renderStations(list);
  renderMapPins(list);
}

// ══════════════════════════════════════════════════════════════
//  BOOKING MODAL
// ══════════════════════════════════════════════════════════════
function openModal(station, fresh) {
  const s = station || selectedStation || stations[0];
  if (!s) {
    alert('No station selected yet. Set a location and select a station from the list or map.');
    return;
  }
  selectedStation = s;
  selectedTime = null;

  document.getElementById('modalTitle').textContent    = s.name;
  document.getElementById('modalSubtitle').textContent = s.addr;

  const slots    = ['09:00','09:30','10:00','10:30','11:00','11:30','12:00','12:30',
                    '13:00','13:30','14:00','14:30','15:00','15:30','16:00','16:30'];
  const takenIdx = [1, 3, 7, 9, 12];

  const slotsHtml = slots.map(function(t, i) {
    let cls = 'time-slot' + (takenIdx.indexOf(i) !== -1 ? ' taken' : '');
    return '<div class="' + cls + '" onclick="pickTime(this,\'' + t + '\')">' +
      t + (takenIdx.indexOf(i) !== -1 ? ' ✕' : '') + '</div>';
  }).join('');

  const typeOptions = (s.type || ['CCS']).map(function(t) {
    return '<option>' + t + '</option>';
  }).join('');

  document.getElementById('modalBody').innerHTML =
    '<div class="modal-station-info">' +
      '<div>' +
        '<div style="font-family:\'Syne\',sans-serif;font-weight:700;font-size:16px">' + s.avail + ' plugs available</div>' +
        '<div style="font-size:11px;color:var(--muted);margin-top:3px">Up to ' + s.kw + ' kW · ' + (s.type || []).join(', ') + '</div>' +
      '</div>' +
      '<span class="status-badge ' + s.status + '">' + s.status + '</span>' +
    '</div>' +

    '<div class="form-group">' +
      '<label class="form-label">Your Vehicle</label>' +
      '<select class="form-control">' +
        '<option>Tata Nexon EV</option><option>Tata Punch EV</option>' +
        '<option>MG ZS EV</option><option>Hyundai IONIQ 5</option>' +
        '<option>Kia EV6</option><option>BYD Atto 3</option>' +
        '<option>BMW iX</option><option>Mercedes EQS</option>' +
        '<option>Volvo XC40 Recharge</option><option>Other</option>' +
      '</select>' +
    '</div>' +

    '<div class="form-group">' +
      '<label class="form-label">Date</label>' +
      '<input type="date" class="form-control" id="bookingDate" value="' + new Date().toISOString().split('T')[0] + '" onchange="updatePrice()">' +
    '</div>' +

    '<div class="form-group">' +
      '<label class="form-label">Plug Type</label>' +
      '<select class="form-control" onchange="updatePrice()">' + typeOptions + '</select>' +
    '</div>' +

    '<div class="form-group">' +
      '<label class="form-label">Select Time Slot (30 min)</label>' +
      '<div class="time-slots" id="timeSlots">' + slotsHtml + '</div>' +
    '</div>' +

    '<div class="form-group">' +
      '<label class="form-label">Charging Duration</label>' +
      '<select class="form-control" id="duration" onchange="updatePrice()">' +
        '<option value="0.5">30 minutes</option>' +
        '<option value="1" selected>1 hour</option>' +
        '<option value="1.5">1.5 hours</option>' +
        '<option value="2">2 hours</option>' +
        '<option value="3">3 hours</option>' +
        '<option value="4">4 hours</option>' +
      '</select>' +
    '</div>' +

    '<div class="price-summary" id="priceSummary">' +
      '<div class="price-row"><span>Rate</span><span>₹' + s.price + '/kWh</span></div>' +
      '<div class="price-row"><span>Estimated energy</span><span id="estKwh">—</span></div>' +
      '<div class="price-row"><span>Service fee</span><span>₹10</span></div>' +
      '<div class="price-row total"><span>Estimated Total</span><span class="val" id="estTotal">—</span></div>' +
    '</div>' +

    '<button class="btn-primary" style="width:100%;padding:14px;font-size:13px" onclick="confirmBooking()">' +
      (s.status === 'full' ? 'Join Waitlist' : '⚡ Confirm Booking') +
    '</button>';

  updatePrice();
  document.getElementById('modalOverlay').classList.add('open');
}

function pickTime(el, time) {
  if (el.classList.contains('taken')) return;
  document.querySelectorAll('.time-slot').forEach(function(s) { s.classList.remove('chosen'); });
  el.classList.add('chosen');
  selectedTime = time;
}

function updatePrice() {
  const s = selectedStation || stations[0];
  if (!s) return;
  const durEl = document.getElementById('duration');
  const dur   = parseFloat(durEl ? durEl.value : 1);
  const kwh   = (s.kw * dur * 0.85).toFixed(1);
  const total = Math.round(kwh * s.price + 10);
  const kwhEl   = document.getElementById('estKwh');
  const totalEl = document.getElementById('estTotal');
  if (kwhEl)   kwhEl.textContent   = kwh + ' kWh';
  if (totalEl) totalEl.textContent = '₹' + total;
}

function confirmBooking() {
  const s = selectedStation || stations[0];
  if (!s) { alert('No station selected.'); return; }

  if (!currentUserEmail) {
    alert('Please save your profile (name + email) before booking.');
    closeModal();
    openProfileModal();
    return;
  }

  const durEl    = document.getElementById('duration');
  const dur      = parseFloat(durEl ? durEl.value : 1);
  const selEl    = document.querySelector('#modalBody select');
  const vehicle  = selEl ? selEl.value : 'EV';
  const time     = selectedTime || '10:00';
  const dateEl   = document.getElementById('bookingDate');
  const date     = dateEl ? dateEl.value : new Date().toISOString().split('T')[0];
  const kwh      = parseFloat((s.kw * dur * 0.85).toFixed(1));
  const total    = Math.round(kwh * s.price + 10);
  const bookingRef = 'VS-' + Math.random().toString(36).substr(2, 6).toUpperCase();

  DB.createBooking({
    bookingRef,
    userEmail:   currentUserEmail,
    stationId:   s.id,
    vehicle,
    date,
    timeSlot:    time,
    durationHrs: dur,
    kwh,
    totalInr:    total
  });

  updateBookingsBadge();

  document.getElementById('modalTitle').textContent    = 'Booking Confirmed';
  document.getElementById('modalSubtitle').textContent = 'Your charging slot is reserved';
  document.getElementById('modalBody').innerHTML =
    '<div class="confirm-screen">' +
      '<div class="confirm-icon">✓</div>' +
      '<div class="confirm-title">You\'re all set!</div>' +
      '<div class="confirm-id">Booking ID: ' + bookingRef + '</div>' +
      '<div class="booking-details-grid">' +
        '<div class="bd-item"><div class="bd-label">Station</div><div class="bd-value">' + s.name + '</div></div>' +
        '<div class="bd-item"><div class="bd-label">Date</div><div class="bd-value">' + date + '</div></div>' +
        '<div class="bd-item"><div class="bd-label">Time</div><div class="bd-value">' + time + ' · ' + dur + 'h</div></div>' +
        '<div class="bd-item"><div class="bd-label">Charger</div><div class="bd-value">' + s.kw + ' kW</div></div>' +
        '<div class="bd-item"><div class="bd-label">Est. Energy</div><div class="bd-value">' + kwh + ' kWh</div></div>' +
        '<div class="bd-item"><div class="bd-label">Est. Cost</div><div class="bd-value" style="color:var(--accent)">₹' + total + '</div></div>' +
      '</div>' +
      '<div style="font-size:11px;color:var(--muted);margin-bottom:20px">Booking saved to database.<br>Manage it anytime in "My Bookings".</div>' +
      '<button class="btn-primary" style="width:100%;padding:14px" onclick="closeModal()">Done</button>' +
    '</div>';
}

function closeModal(e) {
  if (e && e.target !== document.getElementById('modalOverlay')) return;
  document.getElementById('modalOverlay').classList.remove('open');
}

document.getElementById('mapCanvas').addEventListener('click', function(e) {
  const pin = e.target.closest('.map-pin');
  if (!pin) return;
  const id = parseInt(pin.getAttribute('data-id'), 10);
  const s  = stations.find(function(st) { return st.id === id; });
  if (s) { selectStation(s); openModal(s); }
});

document.getElementById('stationList').addEventListener('dblclick', function(e) {
  const card = e.target.closest('.station-card');
  if (card) openModal(selectedStation);
});

// Live availability simulation — writes to DB sessions table
setInterval(function() {
  if (!stations.length) return;
  let changed = false;
  stations.forEach(function(s) {
    if (Math.random() > 0.85) {
      let delta    = Math.random() > 0.5 ? 1 : -1;
      let newAvail = Math.max(0, Math.min(s.plugs, s.avail + delta));
      s.avail  = newAvail;
      s.status = DB.updateSessionAvail(s.id, newAvail, s.plugs);
      changed  = true;
    }
  });
  if (changed) DB.batchPersist();
  let nameFilter = document.getElementById('nameFilterInput');
  applyFilters(nameFilter ? nameFilter.value : '');
  updateStats();
}, 5000);

// ══════════════════════════════════════════════════════════════
//  BOOKINGS MODAL
// ══════════════════════════════════════════════════════════════
function updateBookingsBadge() {
  if (!currentUserEmail) return;
  const count = DB.countConfirmedBookings(currentUserEmail);
  let badge   = document.getElementById('bookingsBadge');
  let link    = document.querySelector('nav a[onclick*="openBookingsModal"]');
  if (!badge && link) {
    badge = document.createElement('span');
    badge.id        = 'bookingsBadge';
    badge.className = 'badge';
    link.appendChild(badge);
  }
  if (badge) badge.textContent = count > 0 ? count : '';
}

function openBookingsModal() {
  let container = document.getElementById('bookingsList');

  if (!currentUserEmail) {
    container.innerHTML =
      '<div style="text-align:center;padding:50px 20px;color:var(--muted)">' +
        '<div style="font-size:36px;margin-bottom:16px">👤</div>' +
        '<div style="font-family:\'Syne\',sans-serif;font-size:16px;margin-bottom:8px;color:var(--text)">No profile set</div>' +
        '<div style="font-size:12px">Save your profile first to track bookings.</div>' +
      '</div>';
    document.getElementById('bookingsOverlay').classList.add('open');
    return;
  }

  let bookings = DB.getBookingsForUser(currentUserEmail);

  if (!bookings.length) {
    container.innerHTML =
      '<div style="text-align:center;padding:50px 20px;color:var(--muted)">' +
        '<div style="font-size:36px;margin-bottom:16px">🔌</div>' +
        '<div style="font-family:\'Syne\',sans-serif;font-size:16px;margin-bottom:8px;color:var(--text)">No bookings yet</div>' +
        '<div style="font-size:12px">Reserve a charging slot to see it here.</div>' +
      '</div>';
  } else {
    container.innerHTML = bookings.map(function(b) {
      return '<div class="booking-entry" id="bentry-' + b.booking_ref + '">' +
        '<div class="booking-entry-top">' +
          '<div>' +
            '<div class="booking-entry-id">' + b.booking_ref + '</div>' +
            '<div class="booking-entry-name">' + b.station_name + '</div>' +
            '<div class="booking-entry-addr">' + b.station_addr + '</div>' +
          '</div>' +
          '<span class="' + (b.status === 'Cancelled' ? 'cancelled-tag' : 'confirmed-tag') + '">' + b.status + '</span>' +
        '</div>' +
        '<div class="booking-entry-grid">' +
          '<div class="beg-cell"><div class="beg-label">Vehicle</div><div class="beg-val">' + b.vehicle + '</div></div>' +
          '<div class="beg-cell"><div class="beg-label">Date</div><div class="beg-val">' + b.date + '</div></div>' +
          '<div class="beg-cell"><div class="beg-label">Time</div><div class="beg-val">' + b.time_slot + ' · ' + b.duration_hrs + 'h</div></div>' +
          '<div class="beg-cell"><div class="beg-label">Charger</div><div class="beg-val">' + b.kw + ' kW</div></div>' +
          '<div class="beg-cell"><div class="beg-label">Energy</div><div class="beg-val">' + b.kwh + ' kWh</div></div>' +
          '<div class="beg-cell"><div class="beg-label">Total Cost</div><div class="beg-val" style="color:var(--accent)">₹' + b.total_inr + '</div></div>' +
        '</div>' +
        (b.status === 'Confirmed'
          ? '<button class="cancel-btn" onclick="cancelBooking(\'' + b.booking_ref + '\')">✕ Cancel Booking</button>'
          : '') +
      '</div>';
    }).join('');
  }

  document.getElementById('bookingsOverlay').classList.add('open');
}

function cancelBooking(bookingRef) {
  DB.cancelBooking(bookingRef);
  updateBookingsBadge();
  openBookingsModal();
}

function closeBookingsModal(e) {
  if (e && e.target !== document.getElementById('bookingsOverlay')) return;
  document.getElementById('bookingsOverlay').classList.remove('open');
}

// ══════════════════════════════════════════════════════════════
//  PROFILE MODAL
// ══════════════════════════════════════════════════════════════
function openProfileModal() {
  document.getElementById('profileOverlay').classList.add('open');
  document.getElementById('profileMsg').style.display = 'none';
}

function closeProfileModal(e) {
  if (e && e.target !== document.getElementById('profileOverlay')) return;
  document.getElementById('profileOverlay').classList.remove('open');
}

function liveUpdateProfile() {
  updateProfilePreview({
    name:  document.getElementById('profileName').value,
    email: document.getElementById('profileEmail').value
  });
}

function updateProfilePreview(data) {
  let nameEl   = document.getElementById('profileDisplayName');
  let emailEl  = document.getElementById('profileDisplayEmail');
  let avatarEl = document.getElementById('avatarCircle');
  if (nameEl)  nameEl.textContent  = data.name  || 'Guest User';
  if (emailEl) emailEl.textContent = data.email || 'Not set';
  if (avatarEl) {
    if (data.name) {
      let initials = data.name.trim().split(' ').map(function(w) { return w[0]; }).slice(0, 2).join('').toUpperCase();
      avatarEl.textContent = initials;
    } else {
      avatarEl.textContent = '👤';
    }
  }
}

function saveProfile() {
  let name  = document.getElementById('profileName').value.trim();
  let email = document.getElementById('profileEmail').value.trim();
  let phone = document.getElementById('profilePhone').value.trim();
  let city  = document.getElementById('profileCity').value.trim();

  if (!name)                          { alert('Please enter your name.');           return; }
  if (!email || email.indexOf('@') < 0){ alert('Please enter a valid email.');       return; }
  if (phone && phone.length !== 10)   { alert('Contact number must be 10 digits.'); return; }

  DB.upsertUser({ name, email, phone, city });

  currentUserEmail = email;
  currentCity      = city || 'Mumbai';
  updateProfilePreview({ name, email });
  updateBookingsBadge();

  let msg = document.getElementById('profileMsg');
  msg.style.display = 'block';
  setTimeout(function() {
    msg.style.display = 'none';
    document.getElementById('profileOverlay').classList.remove('open');
  }, 1500);
}
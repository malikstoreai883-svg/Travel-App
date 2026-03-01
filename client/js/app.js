// ===== API HELPER =====
const API = '/api';
let token = localStorage.getItem('token');
let currentUser = JSON.parse(localStorage.getItem('user') || 'null');
let socket = null;

async function api(endpoint, opts = {}) {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers['Authorization'] = `Bearer ${token}`;
  const res = await fetch(`${API}${endpoint}`, { ...opts, headers });
  if (res.status === 401) { logout(); return null; }
  return res.json();
}

function showToast(message, type = 'success') {
  const existing = document.querySelector('.toast');
  if (existing) existing.remove();
  const t = document.createElement('div');
  t.className = `toast ${type}`;
  t.innerHTML = `<span>${type === 'success' ? '✓' : '✗'}</span> ${message}`;
  document.body.appendChild(t);
  setTimeout(() => t.remove(), 3000);
}

// ===== SOCKET.IO =====
function initSocket() {
  if (socket) socket.disconnect();
  const { io } = window;
  if (!io) return;
  socket = io({ auth: { token } });
  socket.on('chat:message', () => {
    if (currentPage === 'messages') renderMessages();
  });
  socket.on('ride:statusUpdate', () => {
    if (currentPage === 'dashboard') renderDashboard();
    if (currentPage === 'rides') renderRides();
  });
  socket.on('schedule:updated', () => {
    if (currentPage === 'schedule') renderSchedule();
    if (currentPage === 'dashboard') renderDashboard();
    showToast('Schedule has been updated!');
  });
  socket.on('notification:new', () => {
    loadNotifCount();
    showToast('New notification');
  });
}

// ===== STATE =====
let currentPage = 'dashboard';
let scheduleView = 'weekly';
let calMonth = new Date().getMonth();
let calYear = new Date().getFullYear();
let weekOffset = 0;
let rideFilter = 'all';
let notifCount = 0;
let showNotifDropdown = false;

// ===== ROUTING =====
function navigate(page) {
  currentPage = page;
  showNotifDropdown = false;
  renderApp();
}

// ===== AUTH =====
function login(username, password) {
  return api('/auth/login', {
    method: 'POST',
    body: JSON.stringify({ username, password })
  });
}

function logout() {
  token = null;
  currentUser = null;
  localStorage.removeItem('token');
  localStorage.removeItem('user');
  if (socket) socket.disconnect();
  renderApp();
}

// ===== DATE HELPERS =====
function today() { return new Date().toISOString().split('T')[0]; }
function formatDate(d) {
  const dt = new Date(d + 'T00:00:00');
  return dt.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
}
function formatTime(t) {
  if (!t) return '';
  const [h, m] = t.split(':');
  const hr = parseInt(h);
  return `${hr > 12 ? hr - 12 : hr || 12}:${m} ${hr >= 12 ? 'PM' : 'AM'}`;
}
function getWeekDates(offset = 0) {
  const now = new Date();
  const day = now.getDay(); // 0=Sun, 5=Fri
  // Calculate diff to most recent Friday
  const fridayDiff = day >= 5 ? -(day - 5) : -(day + 2);
  const friday = new Date(now);
  friday.setDate(now.getDate() + fridayDiff + (offset * 7));
  const dates = [];
  for (let i = 0; i < 7; i++) {
    const d = new Date(friday);
    d.setDate(friday.getDate() + i);
    dates.push(d.toISOString().split('T')[0]);
  }
  return dates;
}
function getMonthDays(year, month) {
  const first = new Date(year, month, 1);
  // Friday = 5. Calculate how many days to go back to reach Friday
  const dayOfWeek = first.getDay(); // 0=Sun
  const startDay = dayOfWeek >= 5 ? dayOfWeek - 5 : dayOfWeek + 2;
  const days = [];
  for (let i = -startDay; i < 42; i++) {
    const d = new Date(year, month, 1 + i);
    days.push({ date: d.toISOString().split('T')[0], inMonth: d.getMonth() === month });
  }
  return days;
}
function timeAgo(dateStr) {
  const now = new Date();
  const d = new Date(dateStr);
  const diff = Math.floor((now - d) / 1000);
  if (diff < 60) return 'just now';
  if (diff < 3600) return `${Math.floor(diff / 60)}m ago`;
  if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`;
  return `${Math.floor(diff / 86400)}d ago`;
}

const dayNames = ['Fri', 'Sat', 'Sun', 'Mon', 'Tue', 'Wed', 'Thu'];
// Convert JS getDay() (0=Sun) to our dayNames index (0=Fri)
function getDayIndex(jsDay) {
  // JS: 0=Sun,1=Mon,...,5=Fri,6=Sat → Our: 0=Fri,1=Sat,2=Sun,3=Mon,...
  return (jsDay + 2) % 7;
}
const monthNames = ['January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December'];

// ===== RENDER APP =====
function renderApp() {
  const app = document.getElementById('app');
  if (!token || !currentUser) {
    app.innerHTML = renderLoginPage();
    bindLoginEvents();
  } else {
    app.innerHTML = `
      <div class="sidebar-overlay" id="sidebarOverlay"></div>
      <div class="app-layout">
        <nav class="sidebar" id="sidebar">${renderSidebar()}</nav>
        <main class="main-content" id="mainContent">
          ${renderTopBar()}
          <div id="pageContent"></div>
        </main>
      </div>
    `;
    bindSidebarEvents();
    renderPage();
    loadNotifCount();
  }
}

// ===== LOGIN PAGE =====
function renderLoginPage() {
  return `
    <div class="login-page">
      <div class="login-card">
        <div class="login-logo">
          <div class="icon">🚗</div>
          <h1>Private Ride Scheduler</h1>
          <p>Keshab & Hamza</p>
        </div>
        <div id="loginError"></div>
        <form id="loginForm">
          <div class="form-group">
            <label>Username</label>
            <input type="text" class="form-input" id="loginUser" placeholder="Enter username" autocomplete="username" />
          </div>
          <div class="form-group">
            <label>Password</label>
            <input type="password" class="form-input" id="loginPass" placeholder="Enter password" autocomplete="current-password" />
          </div>
          <button type="submit" class="btn btn-primary btn-full">Sign In</button>
        </form>
      </div>
    </div>
  `;
}

function bindLoginEvents() {
  const form = document.getElementById('loginForm');
  if (!form) return;
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const username = document.getElementById('loginUser').value.trim();
    const password = document.getElementById('loginPass').value;
    if (!username || !password) return;
    const data = await login(username, password);
    if (data && data.token) {
      token = data.token;
      currentUser = data.user;
      localStorage.setItem('token', token);
      localStorage.setItem('user', JSON.stringify(currentUser));
      initSocket();
      navigate('dashboard');
    } else {
      document.getElementById('loginError').innerHTML =
        '<div class="login-error">Invalid username or password</div>';
    }
  });
}

// ===== SIDEBAR =====
function renderSidebar() {
  const role = currentUser.role;
  const allNavItems = [
    { id: 'dashboard', icon: '📊', label: 'Dashboard' },
    { id: 'schedule', icon: '📅', label: 'Schedule' },
    { id: 'rides', icon: '🚗', label: 'Rides', adminOnly: true },
    { id: 'messages', icon: '💬', label: 'Messages' },
    { id: 'history', icon: '📋', label: 'History' },
    { id: 'reports', icon: '📈', label: 'Reports' }
  ];
  const navItems = role === 'driver'
    ? allNavItems.filter(n => !n.adminOnly)
    : allNavItems;

  return `
    <div class="sidebar-logo">
      <div class="icon">🚗</div>
      <span>Ride Scheduler</span>
    </div>
    <div class="nav-items">
      ${navItems.map(n => `
        <div class="nav-item ${currentPage === n.id ? 'active' : ''}" data-page="${n.id}">
          <span class="nav-icon">${n.icon}</span>
          ${n.label}
          ${n.id === 'messages' ? '<span class="badge msg-badge" id="msgBadge" style="display:none">0</span>' : ''}
        </div>
      `).join('')}
    </div>
    <div class="sidebar-footer">
      <div class="sidebar-avatar" style="background:${currentUser.avatar_color}">
        ${currentUser.display_name[0]}
      </div>
      <div class="sidebar-user-info">
        <div class="name">${currentUser.display_name}</div>
        <div class="role">${role}</div>
      </div>
      <button class="sidebar-logout" id="logoutBtn" title="Logout">⏻</button>
    </div>
  `;
}

function bindSidebarEvents() {
  document.querySelectorAll('.nav-item[data-page]').forEach(el => {
    el.addEventListener('click', () => {
      navigate(el.dataset.page);
      document.getElementById('sidebar')?.classList.remove('open');
      document.getElementById('sidebarOverlay')?.classList.remove('open');
    });
  });
  document.getElementById('logoutBtn')?.addEventListener('click', logout);
  document.getElementById('sidebarOverlay')?.addEventListener('click', () => {
    document.getElementById('sidebar')?.classList.remove('open');
    document.getElementById('sidebarOverlay')?.classList.remove('open');
  });
}

// ===== TOP BAR =====
function renderTopBar() {
  return `
    <div class="top-bar">
      <button class="mobile-menu-btn" id="mobileMenuBtn">☰</button>
      <div class="top-bar-right">
        <div class="notif-bell" id="notifBell">
          🔔
          <span class="bell-badge" id="bellBadge" style="display:none">0</span>
        </div>
        <div class="notif-dropdown" id="notifDropdown" style="display:none"></div>
      </div>
    </div>
  `;
}

async function loadNotifCount() {
  const data = await api('/notifications/unread-count');
  if (!data) return;
  notifCount = data.count;
  const badge = document.getElementById('bellBadge');
  if (badge) {
    badge.textContent = notifCount;
    badge.style.display = notifCount > 0 ? 'flex' : 'none';
  }
}

function renderPage() {
  const el = document.getElementById('pageContent');
  if (!el) return;

  // Bind top bar events
  document.getElementById('mobileMenuBtn')?.addEventListener('click', () => {
    document.getElementById('sidebar')?.classList.toggle('open');
    document.getElementById('sidebarOverlay')?.classList.toggle('open');
  });
  document.getElementById('notifBell')?.addEventListener('click', toggleNotif);

  switch (currentPage) {
    case 'dashboard': renderDashboard(); break;
    case 'schedule': renderSchedule(); break;
    case 'rides': renderRides(); break;
    case 'messages': renderMessages(); break;
    case 'history': renderHistory(); break;
    case 'reports': renderReports(); break;
  }
}

// ===== NOTIFICATIONS DROPDOWN =====
async function toggleNotif() {
  showNotifDropdown = !showNotifDropdown;
  const dd = document.getElementById('notifDropdown');
  if (!dd) return;
  if (!showNotifDropdown) { dd.style.display = 'none'; return; }
  const notifs = await api('/notifications');
  dd.style.display = 'block';
  dd.innerHTML = `
    <div class="notif-header">
      <h4>Notifications</h4>
      <button class="btn btn-ghost btn-sm" id="markAllRead">Mark all read</button>
    </div>
    <div class="notif-list">
      ${(!notifs || notifs.length === 0) ? '<div style="padding:24px;text-align:center;color:var(--text-muted)">No notifications</div>' :
      notifs.map(n => `
          <div class="notif-item ${n.read ? '' : 'unread'}" data-nid="${n.id}">
            <div class="notif-icon" style="background:${n.type === 'new_message' ? 'var(--blue-glow)' :
          n.type === 'ride_status' ? 'var(--green-glow)' : 'var(--accent-glow)'}">
              ${n.type === 'new_message' ? '💬' : n.type === 'ride_status' ? '🚗' : '📅'}
            </div>
            <div class="notif-content">
              <div class="title">${n.title}</div>
              <div class="body">${n.body || ''}</div>
              <div class="time">${timeAgo(n.created_at)}</div>
            </div>
          </div>
        `).join('')
    }
    </div>
  `;
  dd.querySelector('#markAllRead')?.addEventListener('click', async () => {
    await api('/notifications/read-all', { method: 'PUT' });
    loadNotifCount();
    toggleNotif();
  });
  dd.querySelectorAll('.notif-item').forEach(el => {
    el.addEventListener('click', async () => {
      await api(`/notifications/${el.dataset.nid}/read`, { method: 'PUT' });
      loadNotifCount();
    });
  });
}

// ===== DASHBOARD =====
async function renderDashboard() {
  const el = document.getElementById('pageContent');
  const todayDate = today();
  const rides = await api(`/rides?date=${todayDate}`) || [];
  const allRides = await api('/rides') || [];
  const nextRide = rides.find(r => r.status === 'scheduled' || r.status === 'in_progress') || rides[0];
  const isAdmin = currentUser.role === 'admin';
  const isDriver = currentUser.role === 'driver';
  const upcomingRides = allRides.filter(r => (r.status === 'scheduled' || r.status === 'in_progress') && r.date >= todayDate).slice(0, 10);
  const todayCompleted = rides.filter(r => r.status === 'completed').length;
  const todayTotal = rides.filter(r => r.status !== 'day_off' && r.status !== 'no_ride').length;

  const greeting = `Good ${new Date().getHours() < 12 ? 'Morning' : new Date().getHours() < 18 ? 'Afternoon' : 'Evening'}, ${currentUser.display_name}! 👋`;

  // === SHARED: Render grouped upcoming trips ===
  function renderUpcomingTrips(ridesArr) {
    if (ridesArr.length === 0) return `
      <div style="margin-top:32px;text-align:center;padding:32px;background:var(--bg-card);border:1px solid var(--border-color);border-radius:var(--radius-lg)">
        <div style="font-size:40px;margin-bottom:8px;opacity:0.5">📅</div>
        <h3 style="font-size:18px;font-weight:700;color:var(--text-secondary)">No Upcoming Trips</h3>
        <p style="font-size:14px;color:var(--text-muted);margin-top:4px">Check back later for new schedules</p>
      </div>`;
    const grouped = {};
    ridesArr.forEach(r => { if (!grouped[r.date]) grouped[r.date] = []; grouped[r.date].push(r); });
    return `
    <div style="margin-top:32px">
      <h3 style="font-size:22px;font-weight:900;letter-spacing:-0.5px;margin-bottom:16px;color:var(--text-primary)">📅 Upcoming Trips</h3>
      <div style="display:flex;flex-direction:column;gap:12px">
        ${Object.keys(grouped).sort().map(date => {
      const dayRides = grouped[date];
      const dt = new Date(date + 'T00:00:00');
      const isToday = date === todayDate;
      const isDayOff = dayRides.some(r => r.route.includes('DAY OFF'));
      const isNoRide = dayRides.some(r => r.status === 'no_ride');
      return `
          <div style="background:var(--bg-card);border:${isToday ? '2px solid var(--accent)' : '1px solid var(--border-color)'};border-radius:var(--radius-lg);padding:20px 24px;display:flex;align-items:stretch;gap:20px;transition:var(--transition);${isToday ? 'box-shadow:0 0 20px var(--accent-glow)' : ''}"
               onmouseover="this.style.borderColor='var(--accent)';this.style.boxShadow='0 0 20px var(--accent-glow)'"
               onmouseout="this.style.borderColor='${isToday ? 'var(--accent)' : 'var(--border-color)'}';this.style.boxShadow='${isToday ? '0 0 20px var(--accent-glow)' : 'none'}'">
            <div style="text-align:center;min-width:60px;display:flex;flex-direction:column;justify-content:center">
              ${isToday ? '<div style="font-size:10px;font-weight:700;color:var(--accent);text-transform:uppercase;letter-spacing:1px;margin-bottom:4px">TODAY</div>' : ''}
              <div style="font-size:28px;font-weight:900;line-height:1;color:var(--text-primary)">${dt.getDate()}</div>
              <div style="font-size:12px;font-weight:600;color:var(--text-muted);text-transform:uppercase;margin-top:2px">${monthNames[dt.getMonth()].slice(0, 3)}</div>
              <div style="font-size:11px;color:var(--text-muted)">${dayNames[getDayIndex(dt.getDay())]}</div>
            </div>
            <div style="width:2px;align-self:stretch;background:linear-gradient(to bottom,var(--accent),var(--green));border-radius:2px;flex-shrink:0"></div>
            <div style="flex:1">
              ${isDayOff ? `
                <div style="font-size:24px;font-weight:800;color:var(--yellow);letter-spacing:-0.5px">🗓 Day Off</div>
                ${dayRides[0].notes ? `<div style="font-size:13px;color:var(--text-muted);margin-top:4px;font-style:italic">📝 ${dayRides[0].notes}</div>` : ''}
              ` : isNoRide ? `
                <div style="font-size:24px;font-weight:800;color:#FFA500;letter-spacing:-0.5px">🚫 No Ride</div>
                ${dayRides[0].notes ? `<div style="font-size:13px;color:var(--text-muted);margin-top:4px;font-style:italic">📝 ${dayRides[0].notes}</div>` : ''}
              ` : `
                ${dayRides.map((r, i) => `
                  <div style="${i > 0 ? 'margin-top:12px;padding-top:12px;border-top:1px solid var(--border-color)' : ''};display:flex;align-items:center;justify-content:space-between;gap:12px;cursor:pointer" class="upcoming-ride-row" data-ride-id="${r.id}">
                    <div style="flex:1">
                      <div style="display:flex;align-items:center;gap:10px">
                        <div style="font-size:22px;font-weight:800;color:var(--accent-light);letter-spacing:-0.5px">${formatTime(r.pickup_time)}</div>
                        <div style="font-size:14px;font-weight:600;color:var(--text-secondary)">${r.route}</div>
                      </div>
                      ${r.notes ? `<div style="font-size:12px;color:var(--text-muted);margin-top:2px;font-style:italic">📝 ${r.notes}</div>` : ''}
                    </div>
                    <div style="display:flex;align-items:center;gap:8px;flex-shrink:0">
                      ${r.status === 'scheduled' ? `<button class="btn btn-success btn-sm complete-ride-btn" data-id="${r.id}" style="font-weight:700;padding:10px 20px;font-size:13px">✓ Complete</button>` : ''}
                      ${r.status === 'in_progress' ? `<button class="btn btn-success btn-sm complete-ride-btn" data-id="${r.id}" style="font-weight:700;padding:10px 20px;font-size:13px">✓ Complete</button>` : ''}
                      ${r.status === 'completed' ? `<span class="status-badge completed"><span class="status-dot"></span>Done</span>` : ''}
                    </div>
                  </div>
                `).join('')}
              `}
            </div>
          </div>`;
    }).join('')}
      </div>
    </div>`;
  }

  // === SHARED: Bind upcoming ride events ===
  function bindUpcomingEvents(ridesArr) {
    document.querySelectorAll('.upcoming-ride-row').forEach(row => {
      row.addEventListener('click', (e) => {
        if (e.target.closest('button')) return;
        const rideId = Number(row.dataset.rideId);
        const ride = ridesArr.find(r => r.id === rideId);
        if (ride) openRideDetailModal(ride);
      });
    });
    document.querySelectorAll('.complete-ride-btn').forEach(btn => {
      btn.addEventListener('click', async (e) => {
        e.stopPropagation();
        if (!confirm('Mark this ride as completed?')) return;
        const id = btn.dataset.id;
        await api(`/rides/${id}`, { method: 'PUT', body: JSON.stringify({ status: 'completed' }) });
        socket?.emit('ride:statusUpdate', {});
        showToast('Ride completed! ✓');
        renderDashboard();
      });
    });
  }

  if (isDriver) {
    // ===== DRIVER DASHBOARD — Simple & Clear =====
    const unreadMsgs = await api('/messages') || [];
    const unreadCount = unreadMsgs.filter(m => m.sender_id !== currentUser.id && !m.read_at).length;

    el.innerHTML = `
      <div class="page-header">
        <h2>${greeting}</h2>
        <p>${formatDate(todayDate)}</p>
      </div>

      ${nextRide ? `
        <div class="next-ride-card active" style="padding:48px;text-align:center;background:linear-gradient(135deg,var(--accent),#4A45B0);box-shadow:0 20px 40px rgba(108,99,255,0.3)">
          <div class="next-ride-label" style="font-size:16px;color:rgba(255,255,255,0.8);letter-spacing:2px">YOUR NEXT TRIP</div>
          <div class="next-ride-time" style="font-size:72px;margin:16px 0;font-weight:900;text-shadow:0 4px 10px rgba(0,0,0,0.2)">${formatTime(nextRide.pickup_time)}</div>
          <div class="next-ride-route" style="font-size:20px;margin-bottom:24px;color:#fff">${nextRide.route.replace('→', '<span> → </span>')}</div>
          
          <div style="display:flex;gap:16px;justify-content:center;margin-top:24px">
            ${nextRide.status === 'scheduled' || nextRide.status === 'in_progress' ? `<button class="btn complete-ride-btn" data-id="${nextRide.id}" style="background:var(--green);color:#fff;font-size:20px;padding:20px 48px;border-radius:100px;font-weight:700;box-shadow:0 10px 20px rgba(0,201,167,0.3)">✓ RIDE DONE</button>` : ''}
          </div>
          ${nextRide.notes ? `<div style="margin-top:24px;background:rgba(0,0,0,0.2);padding:16px;border-radius:12px;font-size:16px;color:#fff;border:1px solid rgba(255,255,255,0.1)">
            ${nextRide.route.includes('DAY OFF') ? '🗓' : '📝'} ${nextRide.notes}
          </div>` : ''}
        </div>
      ` : `
        <div class="next-ride-card" style="padding:48px;text-align:center">
          <div class="next-ride-label">TODAY</div>
          <div class="next-ride-time" style="font-size:48px">No Trips</div>
          <div class="next-ride-route">Enjoy your day off!</div>
        </div>
      `}

      ${todayTotal > 0 ? `
        <div style="margin-top:16px;text-align:center;font-size:14px;color:var(--text-muted)">
          Today: <strong style="color:var(--green)">${todayCompleted}</strong> of <strong>${todayTotal}</strong> rides completed
        </div>
      ` : ''}

      <div class="quick-actions" style="margin-top:24px;display:grid;grid-template-columns:1fr 1fr;gap:16px">
        <button class="btn btn-ghost" id="dashGoChat" style="padding:20px;font-size:16px;border:2px solid rgba(255,255,255,0.1)">
          💬 Message Keshab ${unreadCount > 0 ? `<span class="badge" style="background:var(--red);margin-left:8px">${unreadCount}</span>` : ''}
        </button>
        <button class="btn btn-ghost" id="dashGoHistory" style="padding:20px;font-size:16px;border:2px solid rgba(255,255,255,0.1)">📋 My History</button>
      </div>
      ${renderUpcomingTrips(upcomingRides)}
    `;

    // Driver events
    document.getElementById('dashGoChat')?.addEventListener('click', () => navigate('messages'));
    document.getElementById('dashGoHistory')?.addEventListener('click', () => navigate('history'));
    bindUpcomingEvents(upcomingRides);

  } else {
    // ===== ADMIN DASHBOARD — Full =====
    const totalCompleted = allRides.filter(r => r.status === 'completed').length;
    const totalScheduled = allRides.filter(r => r.status === 'scheduled').length;
    const totalDaysOff = allRides.filter(r => r.status === 'day_off' || r.status === 'no_ride').length;

    el.innerHTML = `
      <div class="page-header">
        <h2>${greeting}</h2>
        <p>${formatDate(todayDate)}</p>
      </div>

      ${nextRide ? `
        <div class="next-ride-card">
          <div class="next-ride-label">Next Ride</div>
          <div class="next-ride-time">${formatTime(nextRide.pickup_time)}</div>
          <div class="next-ride-route">${nextRide.route.replace('→', '<span> → </span>')}</div>
          <div style="display:flex;gap:10px;align-items:center">
            <span class="status-badge ${nextRide.status}"><span class="status-dot"></span>${nextRide.status.replace('_', ' ')}</span>
          </div>
        </div>
      ` : `
        <div class="next-ride-card">
          <div class="next-ride-label">Today</div>
          <div class="next-ride-time">No rides</div>
          <div class="next-ride-route">No rides scheduled for today</div>
        </div>
      `}

      <div class="dashboard-grid">
        <div class="stat-card">
          <div class="stat-icon blue">📅</div>
          <div class="stat-info"><h4>${totalScheduled}</h4><p>Upcoming Rides</p></div>
        </div>
        <div class="stat-card">
          <div class="stat-icon green">✓</div>
          <div class="stat-info"><h4>${totalCompleted}</h4><p>Completed</p></div>
        </div>
        <div class="stat-card">
          <div class="stat-icon" style="background:var(--yellow-glow)">🗓</div>
          <div class="stat-info"><h4>${totalDaysOff}</h4><p>Days Off / No Ride</p></div>
        </div>
        <div class="stat-card">
          <div class="stat-icon purple">Σ</div>
          <div class="stat-info"><h4>${allRides.length}</h4><p>Total Rides</p></div>
        </div>
      </div>

      <div class="quick-actions">
        <button class="btn btn-primary" id="dashAddSchedule">+ Add Schedule</button>
        <button class="btn btn-ghost" id="dashGoChat">💬 Quick Message</button>
        <button class="btn btn-ghost" id="dashGoRides">🚗 View All Rides</button>
      </div>

      ${todayTotal > 0 ? `
        <div style="margin-top:20px;text-align:center;font-size:14px;color:var(--text-muted)">
          Today: <strong style="color:var(--green)">${todayCompleted}</strong> of <strong>${todayTotal}</strong> rides completed
        </div>
      ` : ''}

      ${renderUpcomingTrips(upcomingRides)}
    `;

    document.getElementById('dashAddSchedule')?.addEventListener('click', () => openScheduleModal());
    document.getElementById('dashGoRides')?.addEventListener('click', () => navigate('rides'));
    bindUpcomingEvents(upcomingRides);
  }

  // Common events
  document.getElementById('dashGoChat')?.addEventListener('click', () => navigate('messages'));
  bindRideActions();

  // Auto-refresh every 60 seconds
  if (window._dashRefresh) clearInterval(window._dashRefresh);
  window._dashRefresh = setInterval(() => {
    if (currentPage === 'dashboard') renderDashboard();
  }, 60000);
}

// ===== SCHEDULE =====
async function renderSchedule() {
  const el = document.getElementById('pageContent');
  const isAdmin = currentUser.role === 'admin';

  el.innerHTML = `
    <div class="page-header" style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap">
      <div>
        <h2>Schedule Planner</h2>
        <p>Plan weekly & monthly ride schedules</p>
      </div>
      ${isAdmin ? '<button class="btn btn-primary" id="addScheduleBtn">+ Add Ride</button>' : ''}
    </div>
    <div class="schedule-tabs">
      <button class="schedule-tab ${scheduleView === 'weekly' ? 'active' : ''}" data-view="weekly">Weekly</button>
      <button class="schedule-tab ${scheduleView === 'monthly' ? 'active' : ''}" data-view="monthly">Monthly</button>
    </div>
    <div id="scheduleContent"></div>
  `;

  document.querySelectorAll('.schedule-tab').forEach(btn => {
    btn.addEventListener('click', () => {
      scheduleView = btn.dataset.view;
      renderSchedule();
    });
  });
  document.getElementById('addScheduleBtn')?.addEventListener('click', () => openScheduleModal());

  if (scheduleView === 'weekly') {
    await renderWeeklyView();
  } else {
    await renderMonthlyView();
  }
}

async function renderWeeklyView() {
  const dates = getWeekDates(weekOffset);
  const from = dates[0];
  const to = dates[6];
  const schedules = await api(`/schedules?from=${from}&to=${to}`) || [];
  const rides = await api(`/rides?from=${from}&to=${to}`) || [];
  const todayDate = today();
  const isAdmin = currentUser.role === 'admin';

  const container = document.getElementById('scheduleContent');
  container.innerHTML = `
    <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:16px">
      <button class="btn btn-ghost btn-sm" id="prevWeek">← Previous</button>
      <span style="font-weight:600">${formatDate(dates[0])} — ${formatDate(dates[6])}</span>
      <button class="btn btn-ghost btn-sm" id="nextWeek">Next →</button>
    </div>
    <div class="week-grid">
      ${dates.map((d, i) => {
    const dayRides = rides.filter(r => r.date === d);
    return `
          <div class="day-column ${d === todayDate ? 'today' : ''}">
            <div class="day-header">
              <div class="day-name">${dayNames[i]}</div>
              <div class="day-date">${new Date(d + 'T00:00:00').getDate()}</div>
            </div>
            <div class="day-body">
              ${dayRides.length === 0 ? '<div style="color:var(--text-muted);font-size:12px;text-align:center;padding:16px">—</div>' :
        dayRides.map(r => `
                  <div class="day-ride" data-ride-id="${r.id}">
                    <div class="ride-time">${formatTime(r.pickup_time)}</div>
                    <div class="ride-route">${r.route}</div>
                    <span class="status-badge ${r.status}" style="font-size:10px;padding:2px 6px;margin-top:4px">
                      <span class="status-dot"></span>${r.status.replace('_', ' ')}
                    </span>
                  </div>
                `).join('')
      }
              ${isAdmin ? `<button class="add-ride-btn" data-date="${d}">+</button>` : ''}
            </div>
          </div>
        `;
  }).join('')}
    </div>
  `;

  document.getElementById('prevWeek')?.addEventListener('click', () => { weekOffset--; renderWeeklyView(); });
  document.getElementById('nextWeek')?.addEventListener('click', () => { weekOffset++; renderWeeklyView(); });
  container.querySelectorAll('.add-ride-btn').forEach(btn => {
    btn.addEventListener('click', () => openScheduleModal(btn.dataset.date));
  });
  container.querySelectorAll('.day-ride').forEach(el => {
    el.addEventListener('click', async () => {
      const ride = await api(`/rides/${el.dataset.rideId}`);
      if (ride) openRideDetailModal(ride);
    });
  });
}

async function renderMonthlyView() {
  const days = getMonthDays(calYear, calMonth);
  const from = days[0].date;
  const to = days[days.length - 1].date;
  const rides = await api(`/rides?from=${from}&to=${to}`) || [];
  const todayDate = today();
  const isAdmin = currentUser.role === 'admin';

  const container = document.getElementById('scheduleContent');
  container.innerHTML = `
    <div class="month-nav">
      <button id="prevMonth">‹</button>
      <h3>${monthNames[calMonth]} ${calYear}</h3>
      <button id="nextMonth">›</button>
    </div>
    <div class="cal-grid">
      ${dayNames.map(d => `<div class="cal-header-cell">${d}</div>`).join('')}
      ${days.map(d => {
    const dayRides = rides.filter(r => r.date === d.date);
    return `
          <div class="cal-cell ${d.inMonth ? '' : 'other-month'} ${d.date === todayDate ? 'today' : ''}"
               data-date="${d.date}" ${isAdmin ? 'style="cursor:pointer"' : ''}>
            <div class="cal-date">${new Date(d.date + 'T00:00:00').getDate()}</div>
            <div>${dayRides.map(r => `<span class="cal-dot ${r.status}"></span>`).join('')}</div>
          </div>
        `;
  }).join('')}
    </div>
  `;

  document.getElementById('prevMonth')?.addEventListener('click', () => {
    calMonth--;
    if (calMonth < 0) { calMonth = 11; calYear--; }
    renderMonthlyView();
  });
  document.getElementById('nextMonth')?.addEventListener('click', () => {
    calMonth++;
    if (calMonth > 11) { calMonth = 0; calYear++; }
    renderMonthlyView();
  });
  if (isAdmin) {
    container.querySelectorAll('.cal-cell[data-date]').forEach(cell => {
      cell.addEventListener('click', () => openScheduleModal(cell.dataset.date));
    });
  }
}

// ===== SCHEDULE MODAL =====
function openScheduleModal(prefillDate = '', editId = null) {
  const overlay = document.createElement('div');
  overlay.className = 'modal-overlay';
  overlay.innerHTML = `
    <div class="modal">
      <div class="modal-header">
        <h3>${editId ? 'Edit' : 'Add'} Ride Schedule</h3>
        <button class="modal-close" id="closeModal">✕</button>
      </div>
      <form id="scheduleForm">
        <div class="form-group">
          <label>Date</label>
          <input type="date" class="form-input" id="sDate" value="${prefillDate || today()}" required />
        </div>
        <div class="form-group">
          <label style="font-weight:700">Ride Type</label>
          <select class="form-input" id="sRideType" style="padding:12px;font-size:15px;border-radius:10px">
            <option value="normal">🚗 Normal Ride</option>
            <option value="day_off">🗓 Day Off</option>
            <option value="no_ride">🚫 No Ride (with reason)</option>
          </select>
        </div>
        <div id="rideFields">
          <div class="form-group">
            <label>Pickup Time</label>
            <input type="time" class="form-input" id="sTime" value="07:00" />
          </div>
          <div class="form-group">
            <label>Pickup Location</label>
            <input type="text" class="form-input" id="sPickup" value="Abu Dhabi (Home)" />
          </div>
          <div class="form-group">
            <label>Drop Location</label>
            <input type="text" class="form-input" id="sDrop" value="Dubai Mall" />
          </div>
          <div class="toggle-row">
            <label>Add Return Ride</label>
            <div class="toggle" id="returnToggle"></div>
          </div>
          <div id="returnFields" style="display:none">
            <div class="form-group">
              <label>Return Pickup Time</label>
              <input type="time" class="form-input" id="sReturnTime" value="18:00" />
            </div>
            <div class="form-group">
              <label>Return From</label>
              <input type="text" class="form-input" id="sReturnFrom" value="Dubai Mall" />
            </div>
            <div class="form-group">
              <label>Return To</label>
              <input type="text" class="form-input" id="sReturnTo" value="Abu Dhabi (Home)" />
            </div>
          </div>
        </div>
        <div class="form-group">
          <label id="notesLabel">Comments / Notes</label>
          <textarea class="form-input" id="sNotes" rows="2" placeholder="Optional notes..."></textarea>
        </div>
        <div class="modal-actions">
          <button type="button" class="btn btn-ghost" id="cancelModal">Cancel</button>
          <button type="submit" class="btn btn-primary">Save Schedule</button>
        </div>
      </form>
    </div>
  `;
  document.body.appendChild(overlay);

  let returnOn = false;
  const rideFields = overlay.querySelector('#rideFields');
  const rideTypeSelect = overlay.querySelector('#sRideType');
  const notesLabel = overlay.querySelector('#notesLabel');
  const notesField = overlay.querySelector('#sNotes');

  rideTypeSelect.addEventListener('change', () => {
    const val = rideTypeSelect.value;
    if (val === 'normal') {
      rideFields.style.display = 'block';
      notesLabel.textContent = 'Comments / Notes';
      notesField.placeholder = 'Optional notes...';
    } else if (val === 'day_off') {
      rideFields.style.display = 'none';
      notesLabel.textContent = 'Day Off Reason (optional)';
      notesField.placeholder = 'e.g. Weekend, Holiday...';
    } else {
      rideFields.style.display = 'none';
      notesLabel.textContent = 'Reason for No Ride';
      notesField.placeholder = 'e.g. Driver sick, Public holiday, Car maintenance...';
    }
  });

  const returnToggle = overlay.querySelector('#returnToggle');
  const returnFields = overlay.querySelector('#returnFields');
  returnToggle.addEventListener('click', () => {
    returnOn = !returnOn;
    returnToggle.classList.toggle('on');
    returnFields.style.display = returnOn ? 'block' : 'none';
  });

  overlay.querySelector('#closeModal').addEventListener('click', () => overlay.remove());
  overlay.querySelector('#cancelModal').addEventListener('click', () => overlay.remove());
  overlay.addEventListener('click', (e) => { if (e.target === overlay) overlay.remove(); });

  overlay.querySelector('#scheduleForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      const rideType = rideTypeSelect.value;
      const body = {
        date: document.getElementById('sDate').value,
        notes: document.getElementById('sNotes').value || null
      };

      if (rideType === 'day_off') {
        body.pickup_time = '00:00';
        body.pickup_location = 'DAY OFF';
        body.drop_location = 'DAY OFF';
        body.is_day_off = true;
      } else if (rideType === 'no_ride') {
        body.pickup_time = '00:00';
        body.pickup_location = 'NO RIDE';
        body.drop_location = 'NO RIDE';
        body.is_no_ride = true;
      } else {
        body.pickup_time = document.getElementById('sTime').value;
        body.pickup_location = document.getElementById('sPickup').value;
        body.drop_location = document.getElementById('sDrop').value;

        if (returnOn) {
          body.return_pickup_time = document.getElementById('sReturnTime').value;
          body.return_pickup_location = document.getElementById('sReturnFrom').value;
          body.return_drop_location = document.getElementById('sReturnTo').value;
        }
      }

      let result;
      if (editId) {
        result = await api(`/schedules/${editId}`, { method: 'PUT', body: JSON.stringify(body) });
      } else {
        result = await api('/schedules', { method: 'POST', body: JSON.stringify(body) });
      }
      if (result && result.error) {
        showToast(result.error, 'error');
        return;
      }
      socket?.emit('schedule:updated', {});
      overlay.remove();
      showToast(editId ? 'Schedule updated!' : 'Schedule added!');
      renderPage();
    } catch (err) {
      console.error('Schedule save error:', err);
      showToast('Failed to save schedule', 'error');
    }
  });
}

// ===== RIDE DETAIL MODAL =====
function openRideDetailModal(ride) {
  const isAdmin = currentUser.role === 'admin';
  const isDriver = currentUser.role === 'driver';
  const overlay = document.createElement('div');
  overlay.className = 'modal-overlay';
  overlay.innerHTML = `
    <div class="modal">
      <div class="modal-header">
        <h3>Ride Details</h3>
        <button class="modal-close" id="closeModal">✕</button>
      </div>
      <div style="margin-bottom:16px">
        <div style="font-size:13px;color:var(--text-muted);margin-bottom:4px">${formatDate(ride.date)}</div>
        <div style="font-size:24px;font-weight:800">${formatTime(ride.pickup_time)}</div>
        <div style="font-size:14px;color:var(--text-secondary);margin-top:4px">${ride.route}</div>
        <div style="margin-top:12px"><span class="status-badge ${ride.status}"><span class="status-dot"></span>${ride.status.replace('_', ' ')}</span></div>
        ${ride.notes ? `<div style="margin-top:12px;font-size:13px;color:var(--text-muted);font-style:italic">📝 ${ride.notes}</div>` : ''}
        ${ride.driver_notes ? `<div style="margin-top:8px;font-size:13px;color:var(--text-muted);font-style:italic">🚗 Driver: ${ride.driver_notes}</div>` : ''}
      </div>
      <div class="modal-actions" style="flex-wrap:wrap">
        ${isDriver && ride.status === 'scheduled' ? `<button class="btn btn-success" id="modalStartRide">▶ Start Ride</button>` : ''}
        ${isDriver && ride.status === 'in_progress' ? `<button class="btn btn-primary" id="modalEndRide">⏹ End Ride</button>` : ''}
        ${isAdmin && (ride.status === 'scheduled' || ride.status === 'in_progress') ? `<button class="btn btn-danger" id="modalCancelRide">Cancel Ride</button>` : ''}
        <button class="btn btn-ghost" id="closeModalBtn">Close</button>
      </div>
    </div>
  `;
  document.body.appendChild(overlay);

  overlay.querySelector('#closeModal').addEventListener('click', () => overlay.remove());
  overlay.querySelector('#closeModalBtn').addEventListener('click', () => overlay.remove());
  overlay.addEventListener('click', (e) => { if (e.target === overlay) overlay.remove(); });

  overlay.querySelector('#modalStartRide')?.addEventListener('click', async () => {
    await api(`/rides/${ride.id}`, { method: 'PUT', body: JSON.stringify({ status: 'in_progress' }) });
    socket?.emit('ride:statusUpdate', {});
    overlay.remove();
    showToast('Ride started!');
    renderPage();
  });
  overlay.querySelector('#modalEndRide')?.addEventListener('click', async () => {
    await api(`/rides/${ride.id}`, { method: 'PUT', body: JSON.stringify({ status: 'completed' }) });
    socket?.emit('ride:statusUpdate', {});
    overlay.remove();
    showToast('Ride completed!');
    renderPage();
  });
  overlay.querySelector('#modalCancelRide')?.addEventListener('click', async () => {
    await api(`/rides/${ride.id}`, { method: 'PUT', body: JSON.stringify({ status: 'cancelled' }) });
    socket?.emit('ride:statusUpdate', {});
    overlay.remove();
    showToast('Ride cancelled');
    renderPage();
  });
}

// ===== RIDES =====
async function renderRides() {
  const el = document.getElementById('pageContent');
  const params = rideFilter !== 'all' ? `?status=${rideFilter}` : '';
  const rides = await api(`/rides${params}`) || [];
  const isAdmin = currentUser.role === 'admin';

  el.innerHTML = `
    <div class="page-header">
      <h2>Ride Tracking</h2>
      <p>View and manage all rides</p>
    </div>
    <div class="rides-filters">
      ${['all', 'scheduled', 'in_progress', 'completed', 'cancelled'].map(f =>
    `<button class="filter-chip ${rideFilter === f ? 'active' : ''}" data-filter="${f}">${f === 'all' ? 'All' : f.replace('_', ' ')}</button>`
  ).join('')}
    </div>
    <div class="ride-list">
      ${rides.length === 0 ? `
        <div class="empty-state">
          <div class="icon">🚗</div>
          <h4>No rides found</h4>
          <p>Rides matching your filter will appear here</p>
        </div>
      ` : rides.map(r => renderRideItem(r)).join('')}
    </div>
  `;

  document.querySelectorAll('.filter-chip').forEach(btn => {
    btn.addEventListener('click', () => {
      rideFilter = btn.dataset.filter;
      renderRides();
    });
  });
  bindRideActions();
}

function renderRideItem(r) {
  const dt = new Date(r.date + 'T00:00:00');
  const isAdmin = currentUser.role === 'admin';
  const isDriver = currentUser.role === 'driver';
  return `
    <div class="ride-item">
      <div class="ride-date-col">
        <div class="day">${dt.getDate()}</div>
        <div class="month">${monthNames[dt.getMonth()].slice(0, 3)}</div>
      </div>
      <div class="ride-info">
        <div class="time">${formatTime(r.pickup_time)}</div>
        <div class="route">${r.route}</div>
        ${r.notes ? `<div class="notes">📝 ${r.notes}</div>` : ''}
      </div>
      <span class="status-badge ${r.status}"><span class="status-dot"></span>${r.status.replace('_', ' ')}</span>
      <div class="ride-actions">
        ${isDriver && r.status === 'scheduled' ? `<button class="btn btn-success btn-sm start-ride-btn" data-id="${r.id}">▶ Start</button>` : ''}
        ${isDriver && r.status === 'in_progress' ? `<button class="btn btn-primary btn-sm end-ride-btn" data-id="${r.id}">⏹ End</button>` : ''}
        ${isAdmin && (r.status === 'scheduled' || r.status === 'in_progress') ? `<button class="btn btn-danger btn-sm cancel-ride-btn" data-id="${r.id}">✗</button>` : ''}
        ${isAdmin ? `<button class="btn btn-ghost btn-sm delete-ride-btn" data-id="${r.id}" title="Delete ride">🗑</button>` : ''}
      </div>
    </div>
  `;
}

function bindRideActions() {
  document.querySelectorAll('.start-ride-btn').forEach(btn => {
    btn.addEventListener('click', async () => {
      await api(`/rides/${btn.dataset.id}`, { method: 'PUT', body: JSON.stringify({ status: 'in_progress' }) });
      socket?.emit('ride:statusUpdate', {});
      showToast('Ride started!');
      renderPage();
    });
  });
  document.querySelectorAll('.end-ride-btn').forEach(btn => {
    btn.addEventListener('click', async () => {
      await api(`/rides/${btn.dataset.id}`, { method: 'PUT', body: JSON.stringify({ status: 'completed' }) });
      socket?.emit('ride:statusUpdate', {});
      showToast('Ride completed!');
      renderPage();
    });
  });
  document.querySelectorAll('.delete-ride-btn').forEach(btn => {
    btn.addEventListener('click', async () => {
      if (!confirm('Delete this ride from records?')) return;
      await api(`/rides/${btn.dataset.id}`, { method: 'DELETE' });
      showToast('Ride deleted');
      renderPage();
    });
  });
  document.querySelectorAll('.cancel-ride-btn').forEach(btn => {
    btn.addEventListener('click', async () => {
      await api(`/rides/${btn.dataset.id}`, { method: 'PUT', body: JSON.stringify({ status: 'cancelled' }) });
      socket?.emit('ride:statusUpdate', {});
      showToast('Ride cancelled');
      renderPage();
    });
  });
}

// ===== MESSAGES =====
async function renderMessages() {
  const el = document.getElementById('pageContent');
  const messages = await api('/messages') || [];
  const otherUser = currentUser.role === 'admin'
    ? { name: 'Hamza', color: '#00C9A7' }
    : { name: 'Keshab', color: '#6C63FF' };

  // Mark as read
  api('/messages/read', { method: 'PUT' });

  el.innerHTML = `
    <div class="page-header">
      <h2>Messages</h2>
    </div>
    <div class="chat-container">
      <div class="chat-header">
        <div class="avatar" style="background:${otherUser.color}">${otherUser.name[0]}</div>
        <div>
          <div class="name">${otherUser.name}</div>
          <div class="status">● Online</div>
        </div>
      </div>
      <div class="chat-messages" id="chatMessages">
        ${messages.length === 0 ? `
          <div class="empty-state" style="padding:60px 24px">
            <div class="icon">💬</div>
            <h4>No messages yet</h4>
            <p>Start the conversation!</p>
          </div>
        ` : messages.map(m => `
          <div class="chat-msg ${m.sender_id === currentUser.id ? 'sent' : 'received'}">
            ${m.text}
            <div class="msg-time">${timeAgo(m.created_at)}</div>
          </div>
        `).join('')}
      </div>
      <div class="chat-preset-bar">
        <button class="preset-btn" data-text="I'm ready">👋 I'm ready</button>
        <button class="preset-btn" data-text="Running late">⏰ Running late</button>
        <button class="preset-btn" data-text="Reached location">📍 Reached location</button>
        <button class="preset-btn" data-text="On my way">🚗 On my way</button>
        <button class="preset-btn" data-text="Thank you!">🙏 Thank you!</button>
      </div>
      <div class="chat-input-bar">
        <input type="text" id="chatInput" placeholder="Type a message..." />
        <button id="sendMsgBtn">➤</button>
      </div>
    </div>
  `;

  // Scroll to bottom
  const chatBox = document.getElementById('chatMessages');
  if (chatBox) chatBox.scrollTop = chatBox.scrollHeight;

  // Send message — append instantly to DOM for immediate feedback
  async function sendMsg(text) {
    if (!text) return;
    // Immediately append to chat UI
    const chatBox = document.getElementById('chatMessages');
    const emptyState = chatBox?.querySelector('.empty-state');
    if (emptyState) emptyState.remove();
    const bubble = document.createElement('div');
    bubble.className = 'chat-msg sent';
    bubble.innerHTML = `${text}<div class="msg-time">just now</div>`;
    chatBox?.appendChild(bubble);
    chatBox.scrollTop = chatBox.scrollHeight;
    // Clear input
    const input = document.getElementById('chatInput');
    if (input) input.value = '';
    // Send to server in background
    const msg = await api('/messages', { method: 'POST', body: JSON.stringify({ text }) });
    if (msg) {
      socket?.emit('chat:message', msg);
    }
  }

  document.getElementById('sendMsgBtn')?.addEventListener('click', () => {
    const input = document.getElementById('chatInput');
    sendMsg(input.value.trim());
    input.value = '';
  });
  document.getElementById('chatInput')?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      sendMsg(e.target.value.trim());
      e.target.value = '';
    }
  });
  document.querySelectorAll('.preset-btn').forEach(btn => {
    btn.addEventListener('click', () => sendMsg(btn.dataset.text));
  });
}

// ===== HISTORY =====
async function renderHistory() {
  const el = document.getElementById('pageContent');
  const days = getMonthDays(calYear, calMonth);
  const from = days[0].date;
  const to = days[days.length - 1].date;
  const rides = await api(`/rides?from=${from}&to=${to}`) || [];
  const todayDate = today();

  const monthRides = rides.filter(r => {
    const d = new Date(r.date + 'T00:00:00');
    return d.getMonth() === calMonth;
  });
  const completed = monthRides.filter(r => r.status === 'completed').length;
  const cancelled = monthRides.filter(r => r.status === 'cancelled').length;

  el.innerHTML = `
    <div class="page-header">
      <h2>Ride History</h2>
      <p>Review past rides and monthly summary</p>
    </div>

    <div class="dashboard-grid" style="margin-bottom:24px">
      <div class="stat-card">
        <div class="stat-icon purple">📊</div>
        <div class="stat-info">
          <h4>${monthRides.length}</h4>
          <p>Total Rides — ${monthNames[calMonth]}</p>
        </div>
      </div>
      <div class="stat-card">
        <div class="stat-icon green">✓</div>
        <div class="stat-info">
          <h4>${completed}</h4>
          <p>Completed</p>
        </div>
      </div>
      <div class="stat-card">
        <div class="stat-icon red">✗</div>
        <div class="stat-info">
          <h4>${cancelled}</h4>
          <p>Cancelled</p>
        </div>
      </div>
    </div>

    <div class="card">
      <div class="month-nav">
        <button id="histPrevMonth">‹</button>
        <h3>${monthNames[calMonth]} ${calYear}</h3>
        <button id="histNextMonth">›</button>
      </div>
      <div class="cal-grid">
        ${dayNames.map(d => `<div class="cal-header-cell">${d}</div>`).join('')}
        ${days.map(d => {
    const dayRides = rides.filter(r => r.date === d.date);
    return `
            <div class="cal-cell ${d.inMonth ? '' : 'other-month'} ${d.date === todayDate ? 'today' : ''}" data-date="${d.date}">
              <div class="cal-date">${new Date(d.date + 'T00:00:00').getDate()}</div>
              <div>${dayRides.map(r => `<span class="cal-dot ${r.status}"></span>`).join('')}</div>
            </div>
          `;
  }).join('')}
      </div>
    </div>
  `;

  document.getElementById('histPrevMonth')?.addEventListener('click', () => {
    calMonth--;
    if (calMonth < 0) { calMonth = 11; calYear--; }
    renderHistory();
  });
  document.getElementById('histNextMonth')?.addEventListener('click', () => {
    calMonth++;
    if (calMonth > 11) { calMonth = 0; calYear++; }
    renderHistory();
  });
}

// ===== REPORTS =====
async function renderReports() {
  const el = document.getElementById('pageContent');
  const now = new Date();
  const defaultFrom = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-01`;
  const defaultTo = today();

  el.innerHTML = `
    <div class="page-header">
      <h2>Reports</h2>
      <p>Monthly summary & completed days</p>
    </div>
    <div class="report-controls">
      <div class="form-group" style="flex:1">
        <label>From Date</label>
        <input type="date" class="form-input" id="reportFrom" value="${defaultFrom}" />
      </div>
      <div class="form-group" style="flex:1">
        <label>To Date</label>
        <input type="date" class="form-input" id="reportTo" value="${defaultTo}" />
      </div>
      <div style="display:flex;align-items:flex-end;gap:12px">
        <button class="btn btn-primary" id="generateReport">Generate Report</button>
        <button class="btn btn-ghost" id="printReport">🖨 Print</button>
      </div>
    </div>
    <div id="reportResults"></div>
  `;

  document.getElementById('generateReport')?.addEventListener('click', generateReport);
  document.getElementById('printReport')?.addEventListener('click', () => window.print());

  // Auto-load this month's report
  await generateReport();
}

async function generateReport() {
  const from = document.getElementById('reportFrom').value;
  const to = document.getElementById('reportTo').value;
  if (!from || !to) return showToast('Select both dates', 'error');

  const data = await api(`/reports?from=${from}&to=${to}`);
  if (!data) return;

  const s = data.summary;
  const container = document.getElementById('reportResults');
  container.innerHTML = `
    <div class="card" style="margin-bottom:24px;padding:28px;background:linear-gradient(135deg,rgba(108,99,255,0.15),rgba(0,201,167,0.1));border-color:rgba(108,99,255,0.2)">
      <h3 style="font-size:18px;margin-bottom:4px">📊 Ride History Summary</h3>
      <p style="color:var(--text-muted);font-size:13px;margin-bottom:20px">${formatDate(from)} — ${formatDate(to)}</p>
      <div style="display:flex;align-items:baseline;gap:8px;margin-bottom:8px">
        <span style="font-size:48px;font-weight:800;color:var(--green)">${s.completed_days}</span>
        <span style="font-size:16px;color:var(--text-secondary)">total days completed</span>
      </div>
      <p style="font-size:14px;color:var(--text-secondary);margin-top:12px">Total of <strong>${s.total_rides}</strong> rides tracked across <strong>${s.total_days}</strong> scheduled days.</p>
    </div>

    <div class="report-summary">
      <div class="summary-stat">
        <div class="num" style="color:var(--accent)">${s.total_days}</div>
        <div class="label">Total Days</div>
      </div>
      <div class="summary-stat">
        <div class="num" style="color:var(--green)">${s.completed_days}</div>
        <div class="label">Days Completed</div>
      </div>
      <div class="summary-stat">
        <div class="num" style="color:var(--red)">${s.cancelled_days}</div>
        <div class="label">Days Cancelled</div>
      </div>
      <div class="summary-stat">
        <div class="num" style="color:var(--yellow)">${s.missed_days}</div>
        <div class="label">Days Missed</div>
      </div>
    </div>

    ${data.days.length > 0 ? `
      <div class="card">
        <div class="card-header">
          <h3>Daily Breakdown</h3>
          <span style="font-size:13px;color:var(--text-muted)">${s.total_rides} total rides across ${s.total_days} days</span>
        </div>
        <div style="overflow-x:auto">
          <table class="report-table">
            <thead>
              <tr>
                <th>#</th>
                <th>Date</th>
                <th>Rides</th>
                <th>Day Status</th>
                <th>Notes</th>
              </tr>
            </thead>
            <tbody>
              ${data.days.map((d, i) => {
    const notes = d.rides.map(r => r.notes || r.driver_notes).filter(Boolean).join('; ');
    const routes = d.rides.map(r => formatTime(r.pickup_time) + ' ' + r.route).join(' ↔ ');
    return `
                <tr>
                  <td style="font-weight:700;color:var(--text-muted)">${i + 1}</td>
                  <td style="font-weight:600">${formatDate(d.date)}</td>
                  <td style="font-size:12px;color:var(--text-secondary)">${routes}</td>
                  <td><span class="status-badge ${d.status}"><span class="status-dot"></span>${d.status.replace('_', ' ')}</span></td>
                  <td style="color:var(--text-muted);font-size:13px">${notes || '—'}</td>
                </tr>
              `;
  }).join('')}
            </tbody>
          </table>
        </div>
      </div>
    ` : `
      <div class="empty-state">
        <div class="icon">📈</div>
        <h4>No rides in this period</h4>
        <p>Try selecting a different date range</p>
      </div>
    `}
  `;
}

// ===== INIT =====
if (token) initSocket();
renderApp();

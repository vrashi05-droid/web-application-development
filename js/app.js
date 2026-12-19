/* CampusPool — Main Application Controller */
(function () {
  const D = window.CampusData;
  const M = window.CampusMatch;
  const S = window.CampusStore;
  const MapView = window.CampusMap;

  const ui = {
    view: 'browse',
    myTab: 'posted',
    adminTab: 'reports',
    activeThreadKey: null,
    mapFilter: 'all',
    mapCenterHood: 'indiranagar',
    mapSelectedRideId: null,
    selectedMatchRideId: null,
    pendingOtpCode: null
  };

  function esc(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function renderAvatarHtml(user, sizeClass = '') {
    const cls = `avatar${sizeClass ? ` ${sizeClass}` : ''}`;
    if (user?.photoUrl) {
      return `<span class="${cls}" style="background:${user.avatarColor}"><img src="${esc(user.photoUrl)}" alt="${esc(user.name)}" /></span>`;
    }
    return `<span class="${cls}" style="background:${user?.avatarColor || '#0f766e'}">${initials(user?.name)}</span>`;
  }

  function resizeImageToDataUrl(file, maxDim = 180) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error('Could not read file.'));
      reader.onload = () => {
        const img = new Image();
        img.onerror = () => reject(new Error('Invalid image file.'));
        img.onload = () => {
          const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
          const w = Math.max(1, Math.round(img.width * scale));
          const h = Math.max(1, Math.round(img.height * scale));
          const canvas = document.createElement('canvas');
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext('2d');
          ctx.drawImage(img, 0, 0, w, h);
          resolve(canvas.toDataURL('image/jpeg', 0.8));
        };
        img.src = reader.result;
      };
      reader.readAsDataURL(file);
    });
  }

  function initials(name) {
    if (!name) return '?';
    return name
      .split(/\s+/)
      .slice(0, 2)
      .map((s) => s[0])
      .join('')
      .toUpperCase();
  }

  function timeAgo(ts) {
    const diff = Math.max(0, Date.now() - ts);
    const min = Math.floor(diff / 60000);
    if (min < 1) return 'Just now';
    if (min < 60) return `${min}m ago`;
    const hr = Math.floor(min / 60);
    if (hr < 24) return `${hr}h ago`;
    return `${Math.floor(hr / 24)}d ago`;
  }

  function toast(message, type = 'info') {
    const wrap = document.getElementById('toast-container');
    const el = document.createElement('div');
    el.className = `toast toast-${type}`;
    el.textContent = message;
    wrap.appendChild(el);
    setTimeout(() => {
      el.style.opacity = '0';
      setTimeout(() => el.remove(), 220);
    }, 3400);
  }

  function openModal(id) {
    document.getElementById(id).classList.remove('hidden');
  }

  function closeModal(id) {
    document.getElementById(id).classList.add('hidden');
  }

  function showGenericModal(title, html, onMount) {
    document.getElementById('modal-generic-title').textContent = title;
    const body = document.getElementById('modal-generic-body');
    body.innerHTML = html;
    openModal('modal-generic');
    if (onMount) onMount(body);
  }

  // Populate static selects once
  function populateSelects() {
    const hoodOptions = D.NEIGHBORHOODS.map(
      (n) => `<option value="${n.id}">${esc(n.name)} (${esc(n.zone)})</option>`
    ).join('');
    const destOptions = D.DESTINATIONS.map(
      (d) => `<option value="${d.id}">${esc(d.name)}</option>`
    ).join('');

    document.getElementById('signup-hood').innerHTML = hoodOptions;
    document.getElementById('ride-origin').innerHTML = hoodOptions;
    document.getElementById('ride-dest').innerHTML = destOptions;
    document.getElementById('map-center-hood').innerHTML = hoodOptions;
    document.getElementById('f-origin').innerHTML =
      `<option value="all">Any Neighborhood</option>${hoodOptions}`;
    document.getElementById('f-dest').innerHTML =
      `<option value="all">Any Gate / Block</option>${destOptions}`;
  }

  // --- AUTH SCREEN ---
  function renderAuthScreen() {
    const state = S.getState();
    const carbon = M.calculateCarbonStats(state);
    document.getElementById('auth-stat-rides').textContent = state.rides.filter((r) => r.status === 'active').length;
    document.getElementById('auth-stat-students').textContent = state.users.filter((u) => u.verified && u.role === 'student').length;
    document.getElementById('auth-stat-co2').textContent = `${carbon.co2Kg} kg`;

    const demoWrap = document.getElementById('demo-account-list');
    demoWrap.innerHTML = state.users
      .filter((u) => ['u1', 'u2', 'u3', 'u4', 'u5', 'admin1'].includes(u.id))
      .map(
        (u) => `
        <button class="demo-btn" data-demo-uid="${u.id}" type="button">
          ${renderAvatarHtml(u, 'avatar-sm')}
          <div>
            <strong>${esc(u.name.split(' ')[0])} ${u.role === 'admin' ? '· Admin' : ''}</strong>
            <span>${esc(u.verified ? 'Verified' : 'Unverified')} · ${esc(u.dept.split('·')[0].trim())}</span>
          </div>
        </button>`
      )
      .join('');

    demoWrap.querySelectorAll('[data-demo-uid]').forEach((btn) => {
      btn.addEventListener('click', () => {
        S.switchDemoUser(btn.dataset.demoUid);
        bootApp();
        toast(`Signed in as ${S.getCurrentUser().name}`, 'success');
      });
    });
  }

  function bootApp() {
    const user = S.getCurrentUser();
    if (!user) {
      document.getElementById('app-shell').classList.add('hidden');
      document.getElementById('auth-screen').classList.remove('hidden');
      renderAuthScreen();
      return;
    }
    document.getElementById('auth-screen').classList.add('hidden');
    document.getElementById('app-shell').classList.remove('hidden');
    ui.mapCenterHood = user.neighborhoodId && D.NEIGHBORHOODS.some((n) => n.id === user.neighborhoodId)
      ? user.neighborhoodId
      : 'indiranagar';
    document.getElementById('map-center-hood').value = ui.mapCenterHood;

    renderHeader();
    switchView(ui.view === 'admin' && user.role !== 'admin' ? 'browse' : ui.view);
  }

  function renderHeader() {
    const user = S.getCurrentUser();
    const state = S.getState();
    const carbon = M.calculateCarbonStats(state);

    document.getElementById('header-co2').textContent = `${carbon.co2Kg} kg CO₂ saved`;
    const av = document.getElementById('header-avatar');
    av.style.background = user.avatarColor;
    if (user.photoUrl) {
      av.innerHTML = `<img src="${esc(user.photoUrl)}" alt="${esc(user.name)}" />`;
    } else {
      av.textContent = initials(user.name);
    }
    document.getElementById('header-user-name').textContent = user.name.split(' ')[0];
    document.getElementById('dd-user-name').textContent = user.name;
    document.getElementById('dd-user-email').textContent = `${user.email} ${user.verified ? '✓' : '(unverified)'}`;

    document.getElementById('admin-nav-btn').classList.toggle('hidden', user.role !== 'admin');
    document.getElementById('verify-banner').classList.toggle('hidden', user.verified || user.role === 'admin');

    // Notifications unread badge
    const myNotifs = state.notifications.filter((n) => n.userId === user.id);
    const unreadNotifs = myNotifs.filter((n) => !n.read).length;
    const nb = document.getElementById('notif-badge');
    nb.textContent = unreadNotifs;
    nb.classList.toggle('hidden', unreadNotifs === 0);

    document.getElementById('notif-list').innerHTML = myNotifs.length
      ? myNotifs
          .slice(0, 15)
          .map(
            (n) => `
            <div class="notif-item ${n.read ? '' : 'unread'}">
              <p>${esc(n.text)}</p>
              <span class="notif-time">${timeAgo(n.timestamp)}</span>
            </div>`
          )
          .join('')
      : `<div style="padding:18px;text-align:center;" class="muted small">You're all caught up!</div>`;

    // Incoming requests badge
    const incomingPending = state.requests.filter(
      (r) => r.hostId === user.id && r.status === 'pending'
    ).length;
    const incBadge = document.getElementById('incoming-count-badge');
    incBadge.textContent = incomingPending;
    incBadge.classList.toggle('hidden', incomingPending === 0);

    // Chat threads count indicator (show unread notification count for messages)
    const unreadMsgs = myNotifs.filter((n) => !n.read && n.type === 'message').length;
    const chatBadge = document.getElementById('chat-unread-badge');
    chatBadge.textContent = unreadMsgs;
    chatBadge.classList.toggle('hidden', unreadMsgs === 0);
  }

  function switchView(view) {
    ui.view = view;
    document.querySelectorAll('.view').forEach((v) => v.classList.add('hidden'));
    const target = document.getElementById(`view-${view}`);
    if (target) target.classList.remove('hidden');

    document.querySelectorAll('.nav-tab, .mnav-btn').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.view === view);
    });

    if (view === 'browse') renderBrowse();
    if (view === 'matches') renderMatches();
    if (view === 'map') renderMapView();
    if (view === 'my-rides') renderMyRides();
    if (view === 'messages') renderMessages();
    if (view === 'admin') renderAdmin();
  }

  // --- RIDE CARD RENDERER ---
  function renderRideCard(ride, matchInfo = null) {
    const me = S.getCurrentUser();
    const state = S.getState();
    const owner = S.getUserById(ride.userId);
    if (!owner) return '';
    const origin = D.getHoodById(ride.originId);
    const dest = D.getDestById(ride.destId);
    const isMine = ride.userId === me.id;
    const existingReq = state.requests.find(
      (r) =>
        r.rideId === ride.id &&
        r.requesterId === me.id &&
        (r.status === 'pending' || r.status === 'accepted')
    );

    const scheduleLabel =
      ride.scheduleType === 'recurring'
        ? (ride.days || []).map((d) => `<span class="day-pill">${d}</span>`).join('')
        : `<span class="day-pill">📅 ${esc(ride.date)}</span>`;

    const safetyBadge =
      ride.safety === 'women_only'
        ? `<span class="badge badge-women">Women-Only</span>`
        : ride.safety === 'same_gender'
        ? `<span class="badge badge-gender">Same-Gender</span>`
        : '';

    const scoreHtml = matchInfo
      ? `<button class="score-pill ${matchInfo.score < 70 ? 'score-med' : ''}" data-action="breakdown" data-ride-id="${ride.id}" title="Click to inspect match scoring" type="button">
           <strong>${matchInfo.score}%</strong>
           <span>Match</span>
         </button>`
      : '';

    const matchStrip = matchInfo
      ? `<div class="match-metrics">
           <span>📍 ${matchInfo.distKm === 0 ? 'Same neighborhood' : `${matchInfo.distKm} km away`}</span>
           <span>⏱ ${matchInfo.timeDiffMin === 0 ? 'Exact time' : `${matchInfo.timeDiffMin} min gap`}</span>
           <span>📅 ${matchInfo.sharedDays.length} shared day${matchInfo.sharedDays.length !== 1 ? 's' : ''}</span>
         </div>`
      : '';

    let actionBtn = '';
    if (isMine) {
      actionBtn = `<button class="btn btn-outline btn-sm" data-action="edit-ride" data-ride-id="${ride.id}" type="button">Edit</button>`;
    } else if (existingReq?.status === 'accepted') {
      actionBtn = `<button class="btn btn-success btn-sm" data-action="open-chat" data-ride-id="${ride.id}" data-peer-id="${owner.id}" type="button">Open Chat</button>`;
    } else if (existingReq?.status === 'pending') {
      actionBtn = `<span class="badge badge-pending">Request Sent</span>`;
    } else if (ride.type === 'offer' && ride.seats <= 0) {
      actionBtn = `<button class="btn btn-outline btn-sm" disabled type="button">Full</button>`;
    } else if (ride.safety === 'women_only' && me.gender !== 'female') {
      actionBtn = `<span class="badge badge-women">Women-Only</span>`;
    } else {
      const label = ride.type === 'offer' ? 'Request Seat' : 'Offer Ride';
      actionBtn = `<button class="btn btn-primary btn-sm" data-action="request-ride" data-ride-id="${ride.id}" type="button">${label}</button>`;
    }

    return `
      <article class="ride-card ${matchInfo ? 'is-match' : ''}">
        <div class="rc-top">
          <div class="rc-user" data-action="view-profile" data-user-id="${owner.id}">
            ${renderAvatarHtml(owner)}
            <div>
              <div class="rc-user-name">
                ${esc(owner.name)}
                ${owner.verified ? '<span class="verified-badge" title="Verified @college.edu student">✓</span>' : ''}
              </div>
              <div class="rc-user-meta">
                ${esc(owner.dept)} · <span class="rating-inline">★ ${owner.rating ? owner.rating.toFixed(1) : 'New'}</span>
              </div>
            </div>
          </div>
          ${scoreHtml}
        </div>

        <div class="badges-row">
          <span class="badge ${ride.type === 'offer' ? 'badge-offer' : 'badge-request'}">
            ${ride.type === 'offer' ? 'Offering Seats' : 'Seeking Ride'}
          </span>
          <span class="badge" style="background:#f1f5f9;color:#334155;">
            ${ride.vehicle === 'bike' ? '🏍 Bike' : '🚗 Car'}
          </span>
          ${ride.cost === 0 ? '<span class="badge badge-free">Free</span>' : ''}
          ${safetyBadge}
        </div>

        ${matchStrip}

        <div class="rc-route">
          <div class="route-stop">
            <span class="route-dot"></span>
            <div>
              <strong>${esc(origin.name)}</strong>
              <span>${esc(ride.landmark)}</span>
            </div>
          </div>
          <div class="route-stop">
            <span class="route-dot dest"></span>
            <div>
              <strong>${esc(dest.name)}</strong>
              <span>Campus destination</span>
            </div>
          </div>
        </div>

        <div class="rc-meta-grid">
          <div class="meta-box">
            <span class="k">Depart</span>
            <span class="v">${M.formatTime12h(ride.departTime)}</span>
          </div>
          <div class="meta-box">
            <span class="k">Window</span>
            <span class="v">±${ride.timeWindow} min</span>
          </div>
          <div class="meta-box">
            <span class="k">${ride.type === 'offer' ? 'Seats Left' : 'Seats Needed'}</span>
            <span class="v">${ride.seats}</span>
          </div>
        </div>

        <div class="days-row">${scheduleLabel}</div>
        ${ride.notes ? `<p class="rc-note">“${esc(ride.notes)}”</p>` : ''}

        <div class="rc-footer">
          <div class="rc-cost">
            ${ride.cost === 0 ? 'Free' : `₹${ride.cost} <span>/ seat</span>`}
          </div>
          <div class="rc-actions">
            ${!isMine ? `<button class="btn btn-ghost btn-xs" data-action="share-trip" data-ride-id="${ride.id}" type="button" title="Share trip with emergency contact">Share</button>` : ''}
            ${actionBtn}
          </div>
        </div>
      </article>
    `;
  }

  // --- BROWSE VIEW ---
  function renderBrowse() {
    const state = S.getState();
    const me = S.getCurrentUser();
    const carbon = M.calculateCarbonStats(state);

    const activeRides = state.rides.filter((r) => r.status === 'active');
    document.getElementById('kpi-total-rides').textContent = activeRides.length;
    document.getElementById('kpi-co2-saved').textContent = `${carbon.co2Kg} kg`;
    document.getElementById('kpi-money-saved').textContent = `₹${carbon.fuelSavedInr.toLocaleString()}`;

    const role = document.getElementById('f-role').value;
    const origin = document.getElementById('f-origin').value;
    const dest = document.getElementById('f-dest').value;
    const vehicle = document.getElementById('f-vehicle').value;
    const search = document.getElementById('f-search').value.trim().toLowerCase();
    const verifiedOnly = document.getElementById('f-verified').checked;
    const womenOnly = document.getElementById('f-women-only').checked;
    const freeOnly = document.getElementById('f-free').checked;
    const recurringOnly = document.getElementById('f-recurring').checked;
    const sortBy = document.getElementById('f-sort').value;

    let list = activeRides.filter((r) => {
      const owner = S.getUserById(r.userId);
      if (!owner) return false;
      if (S.isBlocked(me.id, owner.id)) return false;
      if (role !== 'all' && r.type !== role) return false;
      if (origin !== 'all' && r.originId !== origin) return false;
      if (dest !== 'all' && r.destId !== dest) return false;
      if (vehicle !== 'all' && r.vehicle !== vehicle) return false;
      if (verifiedOnly && !owner.verified) return false;
      if (womenOnly && r.safety !== 'women_only') return false;
      if (freeOnly && r.cost > 0) return false;
      if (recurringOnly && r.scheduleType !== 'recurring') return false;
      if (search) {
        const hay = `${owner.name} ${r.landmark} ${r.notes} ${D.getHoodById(r.originId).name} ${D.getDestById(r.destId).name}`.toLowerCase();
        if (!hay.includes(search)) return false;
      }
      return true;
    });

    if (sortBy === 'soonest') {
      list.sort((a, b) => M.timeToMinutes(a.departTime) - M.timeToMinutes(b.departTime));
    } else if (sortBy === 'newest') {
      list.sort((a, b) => b.createdAt - a.createdAt);
    } else if (sortBy === 'cheapest') {
      list.sort((a, b) => a.cost - b.cost);
    } else if (sortBy === 'rating') {
      list.sort((a, b) => (S.getUserById(b.userId)?.rating || 0) - (S.getUserById(a.userId)?.rating || 0));
    }

    document.getElementById('browse-count').textContent = `Showing ${list.length} active ride${list.length !== 1 ? 's' : ''}`;
    const container = document.getElementById('browse-list');
    container.innerHTML = list.length
      ? list.map((r) => renderRideCard(r)).join('')
      : `<div class="empty-state" style="grid-column:1/-1;">
           <h3>No rides match those filters</h3>
           <p>Try widening your filters or post a ride so nearby classmates can match with you.</p>
           <button class="btn btn-primary btn-sm" style="margin-top:12px;" id="empty-post-btn" type="button">+ Post a Ride</button>
         </div>`;
    const ep = document.getElementById('empty-post-btn');
    if (ep) ep.addEventListener('click', () => openRideModal());
  }

  // --- SMART MATCHING VIEW ---
  let lastMatchesMap = {};

  function renderMatches() {
    const me = S.getCurrentUser();
    const state = S.getState();
    const myActiveRides = state.rides.filter((r) => r.userId === me.id && r.status === 'active');

    const sel = document.getElementById('m-ride-select');
    const sourceBanner = document.getElementById('match-source-card');
    const listWrap = document.getElementById('matches-list');

    if (!myActiveRides.length) {
      sel.innerHTML = `<option value="">No active rides posted</option>`;
      sourceBanner.innerHTML = '';
      listWrap.innerHTML = `
        <div class="empty-state" style="grid-column:1/-1;">
          <h3>Post a ride to unlock Smart Matching</h3>
          <p>Tell us your neighborhood, campus gate, and preferred departure time. We’ll rank the best classmates using Haversine proximity &amp; time-window overlap.</p>
          <button class="btn btn-primary" style="margin-top:14px;" id="match-post-btn" type="button">+ Post My Commute</button>
        </div>`;
      document.getElementById('match-post-btn').addEventListener('click', () => openRideModal());
      return;
    }

    if (!ui.selectedMatchRideId || !myActiveRides.some((r) => r.id === ui.selectedMatchRideId)) {
      ui.selectedMatchRideId = myActiveRides[0].id;
    }

    sel.innerHTML = myActiveRides
      .map(
        (r) =>
          `<option value="${r.id}" ${r.id === ui.selectedMatchRideId ? 'selected' : ''}>
            [${r.type === 'offer' ? 'Driver' : 'Rider'}] ${esc(D.getHoodById(r.originId).name)} → ${esc(D.getDestById(r.destId).name)} (${M.formatTime12h(r.departTime)})
          </option>`
      )
      .join('');

    const sourceRide = myActiveRides.find((r) => r.id === ui.selectedMatchRideId);
    const maxKm = Number(document.getElementById('m-max-km').value);
    const extraTimeFlex = Number(document.getElementById('m-time-flex').value);
    const sameDestOnly = document.getElementById('m-same-dest').checked;
    const strictSameGender = document.getElementById('m-same-gender').checked;

    document.getElementById('m-max-km-val').textContent = `${maxKm.toFixed(1)} km`;
    document.getElementById('m-time-flex-val').textContent = `±${extraTimeFlex} min`;

    const matches = M.findMatches(sourceRide, state, {
      maxKm,
      extraTimeFlex,
      sameDestOnly,
      strictSameGender
    });

    lastMatchesMap = {};
    matches.forEach((m) => {
      lastMatchesMap[m.ride.id] = m;
    });

    sourceBanner.innerHTML = `
      <div class="source-banner">
        <div>
          <span class="badge ${sourceRide.type === 'offer' ? 'badge-offer' : 'badge-request'}">Matching your ${sourceRide.type === 'offer' ? 'Driver Offer' : 'Rider Request'}</span>
          <strong style="margin-left:8px;">${esc(D.getHoodById(sourceRide.originId).name)} → ${esc(D.getDestById(sourceRide.destId).name)}</strong>
          <span class="muted" style="margin-left:8px;">${M.formatTime12h(sourceRide.departTime)} (±${sourceRide.timeWindow} min)</span>
        </div>
        <strong>${matches.length} Best Match${matches.length !== 1 ? 'es' : ''} Found</strong>
      </div>
    `;

    listWrap.innerHTML = matches.length
      ? matches.map((m) => renderRideCard(m.ride, m)).join('')
      : `<div class="empty-state" style="grid-column:1/-1;">
           <h3>No matches within ${maxKm.toFixed(1)} km right now</h3>
           <p>Try increasing the pickup radius, widening the time tolerance, or turning off “Same Destination”.</p>
         </div>`;
  }

  // --- MAP VIEW ---
  function renderMapView() {
    const state = S.getState();
    const me = S.getCurrentUser();
    const visibleRides = state.rides.filter(
      (r) => r.status === 'active' && !S.isBlocked(me.id, r.userId)
    );

    MapView.renderMap({
      container: document.getElementById('map-canvas'),
      rides: visibleRides,
      users: state.users,
      filterType: ui.mapFilter,
      centerHoodId: ui.mapCenterHood,
      selectedRideId: ui.mapSelectedRideId,
      onSelectRide: (rideId) => {
        ui.mapSelectedRideId = rideId;
        renderMapView();
      }
    });

    // Selected ride sidebar
    const detail = document.getElementById('map-detail-panel');
    const selectedRide = visibleRides.find((r) => r.id === ui.mapSelectedRideId);
    if (selectedRide) {
      const owner = S.getUserById(selectedRide.userId);
      const center = D.getHoodById(ui.mapCenterHood);
      const origin = D.getHoodById(selectedRide.originId);
      const dest = D.getDestById(selectedRide.destId);
      const dist = M.haversineKm(center.lat, center.lng, origin.lat, origin.lng).toFixed(1);
      detail.innerHTML = `
        <div style="display:flex;align-items:center;gap:10px;margin-bottom:10px;">
          ${renderAvatarHtml(owner)}
          <div>
            <strong style="color:var(--text);">${esc(owner.name)} ${owner.verified ? '✓' : ''}</strong>
            <div class="small muted">${esc(owner.dept)} · ★ ${owner.rating || 'New'}</div>
          </div>
        </div>
        <div class="badges-row" style="margin-bottom:10px;">
          <span class="badge ${selectedRide.type === 'offer' ? 'badge-offer' : 'badge-request'}">
            ${selectedRide.type === 'offer' ? 'Driver Offer' : 'Rider Request'}
          </span>
          <span class="badge" style="background:#f1f5f9;color:#334155;">${dist} km from ${esc(center.name)}</span>
        </div>
        <div class="small" style="display:flex;flex-direction:column;gap:5px;color:var(--text);margin-bottom:12px;">
          <div><strong>From:</strong> ${esc(origin.name)} (${esc(selectedRide.landmark)})</div>
          <div><strong>To:</strong> ${esc(dest.name)}</div>
          <div><strong>Time:</strong> ${M.formatTime12h(selectedRide.departTime)} (±${selectedRide.timeWindow} min)</div>
          <div><strong>Cost:</strong> ${selectedRide.cost === 0 ? 'Free' : `₹${selectedRide.cost}/seat`}</div>
        </div>
        ${
          selectedRide.userId !== me.id
            ? `<button class="btn btn-primary btn-sm btn-block" data-action="request-ride" data-ride-id="${selectedRide.id}" type="button">
                 ${selectedRide.type === 'offer' ? 'Request Seat' : 'Offer Ride'}
               </button>`
            : `<button class="btn btn-outline btn-sm btn-block" data-action="edit-ride" data-ride-id="${selectedRide.id}" type="button">Edit My Ride</button>`
        }
      `;
    } else {
      detail.innerHTML = `<p class="muted small">Click any <strong>D</strong> (Driver) or <strong>R</strong> (Rider) pin on the map to inspect the route, distance from your neighborhood, and request a seat.</p>`;
    }

    // Neighborhood counts
    const counts = {};
    visibleRides.forEach((r) => {
      counts[r.originId] = (counts[r.originId] || 0) + 1;
    });
    const hoodsSorted = D.NEIGHBORHOODS.filter((n) => counts[n.id]).sort(
      (a, b) => counts[b.id] - counts[a.id]
    );
    document.getElementById('map-hood-list').innerHTML = hoodsSorted
      .map(
        (n) => `
        <div class="hood-item" data-focus-hood="${n.id}">
          <span>${esc(n.name)}</span>
          <span class="badge badge-offer">${counts[n.id]} ride${counts[n.id] > 1 ? 's' : ''}</span>
        </div>`
      )
      .join('');

    document.querySelectorAll('[data-focus-hood]').forEach((el) => {
      el.addEventListener('click', () => {
        ui.mapCenterHood = el.dataset.focusHood;
        document.getElementById('map-center-hood').value = ui.mapCenterHood;
        renderMapView();
      });
    });
  }

  // --- MY RIDES VIEW ---
  function renderMyRides() {
    const me = S.getCurrentUser();
    const state = S.getState();
    const container = document.getElementById('my-rides-content');

    document.querySelectorAll('[data-my-tab]').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.myTab === ui.myTab);
    });

    if (ui.myTab === 'posted') {
      const rides = state.rides.filter((r) => r.userId === me.id && r.status === 'active');
      container.innerHTML = rides.length
        ? `<div class="list-stack">${rides
            .map((r) => {
              const pendingCount = state.requests.filter(
                (req) => req.rideId === r.id && req.status === 'pending'
              ).length;
              return `
                <div class="row-card">
                  <div>
                    <div class="badges-row" style="margin-bottom:6px;">
                      <span class="badge ${r.type === 'offer' ? 'badge-offer' : 'badge-request'}">${r.type === 'offer' ? 'Driver Offer' : 'Rider Request'}</span>
                      <span class="badge" style="background:#f1f5f9;color:#334155;">${r.vehicle === 'bike' ? 'Bike' : 'Car'} · ${r.seats} seat${r.seats !== 1 ? 's' : ''}</span>
                      ${pendingCount ? `<span class="badge badge-pending">${pendingCount} pending</span>` : ''}
                    </div>
                    <strong>${esc(D.getHoodById(r.originId).name)} → ${esc(D.getDestById(r.destId).name)}</strong>
                    <div class="small muted">${esc(r.landmark)} · ${M.formatTime12h(r.departTime)} (±${r.timeWindow}m) · ${r.cost === 0 ? 'Free' : `₹${r.cost}/seat`}</div>
                  </div>
                  <div class="rc-actions">
                    <button class="btn btn-outline btn-sm" data-action="match-this" data-ride-id="${r.id}" type="button">Find Matches</button>
                    <button class="btn btn-outline btn-sm" data-action="edit-ride" data-ride-id="${r.id}" type="button">Edit</button>
                    <button class="btn btn-success btn-sm" data-action="complete-ride" data-ride-id="${r.id}" type="button">Complete</button>
                    <button class="btn btn-danger btn-sm" data-action="cancel-ride" data-ride-id="${r.id}" type="button">Cancel</button>
                  </div>
                </div>`;
            })
            .join('')}</div>`
        : `<div class="empty-state"><h3>No active rides posted</h3><p>Post your morning or evening commute to connect with classmates.</p></div>`;
    }

    if (ui.myTab === 'incoming') {
      const reqs = state.requests.filter((req) => req.hostId === me.id);
      container.innerHTML = reqs.length
        ? `<div class="list-stack">${reqs
            .map((req) => {
              const ride = S.getRideById(req.rideId);
              const requester = S.getUserById(req.requesterId);
              if (!ride || !requester) return '';
              const showContact = req.status === 'accepted';
              return `
                <div class="row-card">
                  <div style="display:flex;align-items:flex-start;gap:12px;">
                    ${renderAvatarHtml(requester)}
                    <div>
                      <strong>${esc(requester.name)} ${requester.verified ? '✓' : ''} <span class="badge badge-${req.status}">${req.status}</span></strong>
                      <div class="small muted">${esc(requester.dept)} · ★ ${requester.rating || 'New'} · Ride: ${esc(D.getHoodById(ride.originId).name)} → ${esc(D.getDestById(ride.destId).name)}</div>
                      ${req.note ? `<div class="small" style="margin-top:4px;font-style:italic;">“${esc(req.note)}”</div>` : ''}
                      <div class="small muted" style="margin-top:4px;">
                        Phone: <strong>${showContact ? esc(requester.phone) : S.maskPhone(requester.phone)}</strong>
                        ${showContact ? '' : '(revealed after acceptance)'}
                      </div>
                    </div>
                  </div>
                  <div class="rc-actions">
                    ${
                      req.status === 'pending'
                        ? `<button class="btn btn-success btn-sm" data-action="accept-req" data-req-id="${req.id}" type="button">Accept</button>
                           <button class="btn btn-danger btn-sm" data-action="reject-req" data-req-id="${req.id}" type="button">Decline</button>`
                        : req.status === 'accepted'
                        ? `<button class="btn btn-primary btn-sm" data-action="open-chat" data-ride-id="${ride.id}" data-peer-id="${requester.id}" type="button">Chat</button>`
                        : ''
                    }
                  </div>
                </div>`;
            })
            .join('')}</div>`
        : `<div class="empty-state"><h3>No incoming requests yet</h3><p>When classmates request your ride, they’ll show up here for approval.</p></div>`;
    }

    if (ui.myTab === 'sent') {
      const reqs = state.requests.filter((req) => req.requesterId === me.id);
      container.innerHTML = reqs.length
        ? `<div class="list-stack">${reqs
            .map((req) => {
              const ride = S.getRideById(req.rideId);
              const host = S.getUserById(req.hostId);
              if (!ride || !host) return '';
              const showContact = req.status === 'accepted';
              return `
                <div class="row-card">
                  <div>
                    <div class="badges-row" style="margin-bottom:5px;">
                      <span class="badge badge-${req.status}">${req.status}</span>
                      <span class="small muted">Requested ${timeAgo(req.createdAt)}</span>
                    </div>
                    <strong>${esc(D.getHoodById(ride.originId).name)} → ${esc(D.getDestById(ride.destId).name)}</strong>
                    <div class="small muted">Host: ${esc(host.name)} (${esc(host.dept)}) · ${M.formatTime12h(ride.departTime)}</div>
                    <div class="small muted">Contact: <strong>${showContact ? esc(host.phone) : S.maskPhone(host.phone)}</strong> ${showContact ? '· Unlocked!' : '(hidden until accepted)'}</div>
                  </div>
                  <div class="rc-actions">
                    ${showContact ? `<button class="btn btn-primary btn-sm" data-action="open-chat" data-ride-id="${ride.id}" data-peer-id="${host.id}" type="button">Open Chat</button>` : ''}
                    ${showContact ? `<button class="btn btn-outline btn-sm" data-action="share-trip" data-ride-id="${ride.id}" type="button">Share Trip</button>` : ''}
                    ${req.status === 'pending' || req.status === 'accepted' ? `<button class="btn btn-danger btn-sm" data-action="cancel-req" data-req-id="${req.id}" type="button">Cancel</button>` : ''}
                  </div>
                </div>`;
            })
            .join('')}</div>`
        : `<div class="empty-state"><h3>You haven’t requested any rides yet</h3><p>Browse rides or check Best Matches to join a classmate’s commute.</p></div>`;
    }

    if (ui.myTab === 'history') {
      const historyItems = [];
      state.rides
        .filter((r) => r.status === 'completed' || r.status === 'cancelled')
        .forEach((r) => {
          if (r.userId === me.id) {
            const acceptedReqs = state.requests.filter(
              (req) => req.rideId === r.id && req.status === 'accepted'
            );
            if (acceptedReqs.length) {
              acceptedReqs.forEach((req) => {
                historyItems.push({ ride: r, peer: S.getUserById(req.requesterId) });
              });
            } else {
              historyItems.push({ ride: r, peer: null });
            }
          } else if (
            state.requests.some(
              (req) => req.rideId === r.id && req.requesterId === me.id && req.status === 'accepted'
            )
          ) {
            historyItems.push({ ride: r, peer: S.getUserById(r.userId) });
          }
        });

      container.innerHTML = historyItems.length
        ? `<div class="list-stack">${historyItems
            .map(({ ride: r, peer }) => {
              const alreadyReviewed = peer
                ? state.reviews.find((rev) => rev.rideId === r.id && rev.reviewerId === me.id && rev.revieweeId === peer.id)
                : null;
              return `
                <div class="row-card">
                  <div>
                    <div class="badges-row" style="margin-bottom:4px;">
                      <span class="badge badge-${r.status}">${r.status}</span>
                      <span class="small muted">${M.formatTime12h(r.departTime)}</span>
                    </div>
                    <strong>${esc(D.getHoodById(r.originId).name)} → ${esc(D.getDestById(r.destId).name)}</strong>
                    ${peer ? `<div class="small muted">Carpool partner: ${esc(peer.name)}</div>` : ''}
                    ${alreadyReviewed ? `<div class="small" style="color:#b45309;margin-top:3px;">Your rating: ${'★'.repeat(alreadyReviewed.rating)} — “${esc(alreadyReviewed.comment)}”</div>` : ''}
                  </div>
                  <div class="rc-actions">
                    ${
                      peer && r.status === 'completed'
                        ? `<button class="btn btn-outline btn-sm" data-action="rate-ride" data-ride-id="${r.id}" data-peer-id="${peer.id}" type="button">
                             ${alreadyReviewed ? 'Edit Review' : 'Rate & Review'}
                           </button>`
                        : ''
                    }
                  </div>
                </div>`;
            })
            .join('')}</div>`
        : `<div class="empty-state"><h3>No ride history yet</h3><p>Completed or cancelled rides appear here along with rating &amp; review prompts.</p></div>`;
    }
  }

  // --- MESSAGES / CHAT VIEW ---
  function renderMessages() {
    const me = S.getCurrentUser();
    S.markMessageNotificationsRead(me.id);
    renderHeader();
    const threads = S.getThreadsForUser(me.id);
    const listEl = document.getElementById('chat-threads');
    const headerEl = document.getElementById('chat-header');
    const msgsEl = document.getElementById('chat-messages');
    const formEl = document.getElementById('chat-form');

    if (!threads.length) {
      listEl.innerHTML = `<div style="padding:18px;" class="muted small">No accepted matches yet. Once a ride request is accepted, your chat thread appears here!</div>`;
      headerEl.textContent = 'Messages';
      msgsEl.innerHTML = `<div class="empty-state" style="margin:auto;max-width:340px;"><h3>Privacy-First Chat</h3><p>Contact numbers &amp; direct chat unlock automatically once both students confirm a ride.</p></div>`;
      formEl.classList.add('hidden');
      return;
    }

    if (!ui.activeThreadKey || !threads.some((t) => t.threadKey === ui.activeThreadKey)) {
      ui.activeThreadKey = threads[0].threadKey;
    }

    listEl.innerHTML = threads
      .map(
        (t) => `
        <div class="thread-item ${t.threadKey === ui.activeThreadKey ? 'active' : ''}" data-thread-key="${t.threadKey}">
          ${renderAvatarHtml(t.peer, 'avatar-sm')}
          <div class="thread-body">
            <strong>${esc(t.peer.name)}</strong>
            <span class="thread-preview">${esc(t.lastMessage ? t.lastMessage.text : `${D.getHoodById(t.ride.originId).name} → ${D.getDestById(t.ride.destId).name}`)}</span>
          </div>
        </div>`
      )
      .join('');

    listEl.querySelectorAll('[data-thread-key]').forEach((el) => {
      el.addEventListener('click', () => {
        ui.activeThreadKey = el.dataset.threadKey;
        renderMessages();
      });
    });

    const active = threads.find((t) => t.threadKey === ui.activeThreadKey);
    headerEl.innerHTML = `
      <div style="display:flex;align-items:center;gap:10px;">
        ${renderAvatarHtml(active.peer, 'avatar-sm')}
        <div>
          <div>${esc(active.peer.name)} ${active.peer.verified ? '<span class="verified-badge" style="width:14px;height:14px;font-size:9px;">✓</span>' : ''}</div>
          <div class="small muted">📱 ${esc(active.peer.phone)} · ${esc(D.getHoodById(active.ride.originId).name)} → ${esc(D.getDestById(active.ride.destId).name)}</div>
        </div>
      </div>
      <div style="display:flex;gap:6px;">
        <button class="btn btn-outline btn-xs" data-action="share-trip" data-ride-id="${active.ride.id}" type="button">Share Trip</button>
        <button class="btn btn-danger btn-xs" data-action="report-user" data-user-id="${active.peer.id}" data-ride-id="${active.ride.id}" type="button">Report</button>
      </div>
    `;

    msgsEl.innerHTML = active.messages
      .map(
        (m) => `
        <div class="msg-bubble ${m.senderId === me.id ? 'me' : 'them'}">
          ${esc(m.text)}
          <span class="msg-time">${timeAgo(m.timestamp)}</span>
        </div>`
      )
      .join('');
    msgsEl.scrollTop = msgsEl.scrollHeight;
    formEl.classList.remove('hidden');
  }

  // --- ADMIN DASHBOARD ---
  function renderAdmin() {
    const state = S.getState();
    const carbon = M.calculateCarbonStats(state);
    const openReports = state.reports.filter((r) => r.status === 'open').length;

    document.getElementById('admin-kpis').innerHTML = `
      <div class="kpi-card"><span>Registered Students</span><strong>${state.users.filter((u) => u.role === 'student').length}</strong></div>
      <div class="kpi-card"><span>Active Rides</span><strong>${state.rides.filter((r) => r.status === 'active').length}</strong></div>
      <div class="kpi-card"><span>Open Safety Reports</span><strong style="color:${openReports ? 'var(--rose)' : 'var(--green)'};">${openReports}</strong></div>
      <div class="kpi-card"><span>CO₂ Saved</span><strong>${carbon.co2Kg} kg</strong></div>
    `;

    document.querySelectorAll('[data-admin-tab]').forEach((b) => {
      b.classList.toggle('active', b.dataset.adminTab === ui.adminTab);
    });

    const panel = document.getElementById('admin-content');
    if (ui.adminTab === 'reports') {
      panel.innerHTML = `
        <table class="data-table">
          <thead><tr><th>Reported User</th><th>Reason</th><th>Details</th><th>Status</th><th>Action</th></tr></thead>
          <tbody>
            ${state.reports
              .map((rep) => {
                const ru = S.getUserById(rep.reportedUserId);
                return `
                  <tr>
                    <td><strong>${esc(ru?.name || 'Unknown')}</strong></td>
                    <td>${esc(rep.reason)}</td>
                    <td class="muted">${esc(rep.details)}</td>
                    <td><span class="badge ${rep.status === 'open' ? 'badge-pending' : 'badge-accepted'}">${rep.status}</span></td>
                    <td>${rep.status === 'open' ? `<button class="btn btn-success btn-xs" data-admin-resolve="${rep.id}" type="button">Resolve</button>` : 'Done'}</td>
                  </tr>`;
              })
              .join('') || '<tr><td colspan="5" class="muted">No reports filed.</td></tr>'}
          </tbody>
        </table>`;
      panel.querySelectorAll('[data-admin-resolve]').forEach((b) => {
        b.addEventListener('click', () => {
          S.resolveReport(b.dataset.adminResolve, 'resolved');
          toast('Report marked resolved.', 'success');
          renderAdmin();
        });
      });
    }

    if (ui.adminTab === 'users') {
      panel.innerHTML = `
        <table class="data-table">
          <thead><tr><th>Student</th><th>Email</th><th>College ID</th><th>Rating</th><th>Verification</th><th>Action</th></tr></thead>
          <tbody>
            ${state.users
              .filter((u) => u.role === 'student')
              .map(
                (u) => `
                <tr>
                  <td><strong>${esc(u.name)}</strong><div class="small muted">${esc(u.dept)}</div></td>
                  <td>${esc(u.email)}</td>
                  <td>${u.collegeIdNumber ? `<strong>${esc(u.collegeIdNumber)}</strong><div class="small muted">${esc(u.collegeIdStatus || 'pending')}</div>` : '<span class="muted small">—</span>'}</td>
                  <td>★ ${u.rating || '—'}</td>
                  <td><span class="badge ${u.verified ? 'badge-accepted' : 'badge-pending'}">${u.verified ? 'Verified' : u.collegeIdStatus === 'pending' ? 'ID Pending' : 'Pending'}</span></td>
                  <td>
                    <div style="display:flex;gap:6px;flex-wrap:wrap;">
                      <button class="btn btn-outline btn-xs" data-admin-toggle-ver="${u.id}" type="button">
                        ${u.verified ? 'Revoke' : 'Verify'}
                      </button>
                      ${u.collegeIdCardData ? `<button class="btn btn-ghost btn-xs" data-admin-view-id="${u.id}" type="button">View ID</button>` : ''}
                    </div>
                  </td>
                </tr>`
              )
              .join('')}
          </tbody>
        </table>`;
      panel.querySelectorAll('[data-admin-toggle-ver]').forEach((b) => {
        b.addEventListener('click', () => {
          const u = S.getUserById(b.dataset.adminToggleVer);
          if (u.collegeIdStatus === 'pending') {
            S.approveCollegeId(u.id, !u.verified);
          } else {
            S.updateProfile(u.id, { verified: !u.verified });
          }
          toast(`Updated verification for ${u.name}.`, 'info');
          renderAdmin();
        });
      });
      panel.querySelectorAll('[data-admin-view-id]').forEach((b) => {
        b.addEventListener('click', () => {
          const u = S.getUserById(b.dataset.adminViewId);
          showGenericModal(
            `College ID — ${u.name}`,
            `<p class="small muted">Submitted ID Number: <strong>${esc(u.collegeIdNumber)}</strong></p>
             <img src="${esc(u.collegeIdCardData)}" alt="College ID card" class="id-preview" style="max-height:320px;width:100%;" />
             <div class="modal-foot">
               <button class="btn btn-danger btn-sm" id="adm-id-reject" type="button">Reject</button>
               <button class="btn btn-success btn-sm" id="adm-id-approve" type="button">Approve &amp; Verify</button>
             </div>`,
            (body) => {
              body.querySelector('#adm-id-approve').addEventListener('click', () => {
                S.approveCollegeId(u.id, true);
                closeModal('modal-generic');
                toast(`${u.name}'s College ID approved!`, 'success');
                renderAdmin();
              });
              body.querySelector('#adm-id-reject').addEventListener('click', () => {
                S.approveCollegeId(u.id, false);
                closeModal('modal-generic');
                toast(`Requested re-upload from ${u.name}.`, 'info');
                renderAdmin();
              });
            }
          );
        });
      });
    }

    if (ui.adminTab === 'rides') {
      panel.innerHTML = `
        <table class="data-table">
          <thead><tr><th>Student</th><th>Route</th><th>Type</th><th>Time</th><th>Status</th><th>Action</th></tr></thead>
          <tbody>
            ${state.rides
              .map((r) => {
                const u = S.getUserById(r.userId);
                return `
                  <tr>
                    <td>${esc(u?.name || '—')}</td>
                    <td>${esc(D.getHoodById(r.originId).name)} → ${esc(D.getDestById(r.destId).name)}</td>
                    <td>${esc(r.type)}</td>
                    <td>${M.formatTime12h(r.departTime)}</td>
                    <td><span class="badge badge-${r.status === 'active' ? 'offer' : r.status}">${r.status}</span></td>
                    <td><button class="btn btn-danger btn-xs" data-admin-del-ride="${r.id}" type="button">Delete</button></td>
                  </tr>`;
              })
              .join('')}
          </tbody>
        </table>`;
      panel.querySelectorAll('[data-admin-del-ride]').forEach((b) => {
        b.addEventListener('click', () => {
          S.deleteRide(b.dataset.adminDelRide);
          toast('Ride removed by admin.', 'info');
          renderAdmin();
        });
      });
    }
  }

  // --- MODALS & FLOWS ---
  function openRideModal(editId = null) {
    const form = document.getElementById('ride-form');
    form.reset();
    document.getElementById('ride-edit-id').value = editId || '';
    document.getElementById('modal-ride-title').textContent = editId ? 'Edit Ride' : 'Post a Ride';
    document.getElementById('ride-submit-btn').textContent = editId ? 'Save Changes' : 'Publish Ride';
    document.getElementById('ride-date').value = new Date().toISOString().slice(0, 10);

    const me = S.getCurrentUser();
    if (editId) {
      const r = S.getRideById(editId);
      if (!r) return;
      form.querySelector(`input[name="ride-type"][value="${r.type}"]`).checked = true;
      document.getElementById('ride-origin').value = r.originId;
      document.getElementById('ride-landmark').value = r.landmark;
      document.getElementById('ride-dest').value = r.destId;
      document.getElementById('ride-schedule-type').value = r.scheduleType;
      document.getElementById('ride-date').value = r.date || new Date().toISOString().slice(0, 10);
      document.getElementById('ride-time').value = r.departTime;
      document.getElementById('ride-window').value = String(r.timeWindow);
      document.getElementById('ride-vehicle').value = r.vehicle;
      document.getElementById('ride-seats').value = r.seats;
      document.getElementById('ride-cost').value = r.cost;
      document.getElementById('ride-safety').value = r.safety;
      document.getElementById('ride-notes').value = r.notes || '';
      document.querySelectorAll('#ride-days-picker input').forEach((chk) => {
        chk.checked = (r.days || []).includes(chk.value);
      });
    } else if (me?.neighborhoodId && D.NEIGHBORHOODS.some((n) => n.id === me.neighborhoodId)) {
      document.getElementById('ride-origin').value = me.neighborhoodId;
    }

    syncScheduleInputs();
    openModal('modal-ride');
  }

  function syncScheduleInputs() {
    const isRecurring = document.getElementById('ride-schedule-type').value === 'recurring';
    document.getElementById('ride-days-wrap').classList.toggle('hidden', !isRecurring);
    document.getElementById('ride-date-wrap').classList.toggle('hidden', isRecurring);
  }

  function openOtpModal() {
    const me = S.getCurrentUser();
    if (me.verified) {
      showGenericModal(
        'Account Verified',
        `<div class="empty-state" style="border-style:solid;border-color:var(--green-bg);background:var(--green-bg);">
           <h3 style="color:var(--green);">✓ Verified College Student</h3>
           <p>Your account <strong>${esc(me.email)}</strong>${me.collegeIdNumber ? ` (ID: <strong>${esc(me.collegeIdNumber)}</strong>)` : ''} is verified with CampusPool.</p>
         </div>`
      );
      return;
    }
    ui.pendingOtpCode = String(Math.floor(100000 + Math.random() * 900000));
    let pendingIdCardData = me.collegeIdCardData || '';

    showGenericModal(
      'Verify Student Identity',
      `<div class="verify-tabs" role="tablist">
         <button class="verify-tab active" data-vtab="otp" type="button">Email OTP</button>
         <button class="verify-tab" data-vtab="id" type="button">College ID Card</button>
       </div>

       <div id="vpanel-otp" style="display:flex;flex-direction:column;gap:12px;">
         <p class="muted small">We sent a 6-digit verification code to <strong>${esc(me.email)}</strong>.</p>
         <div class="banner banner-amber" style="margin:0;">
           <span>Demo inbox OTP: <strong style="font-size:17px;letter-spacing:2px;">${ui.pendingOtpCode}</strong></span>
         </div>
         <div class="field">
           <label for="otp-input">Enter 6-digit OTP</label>
           <input type="text" id="otp-input" maxlength="6" placeholder="123456" />
         </div>
         <div id="otp-err" class="form-error hidden"></div>
         <div class="modal-foot">
           <button class="btn btn-primary" id="otp-verify-btn" type="button">Verify with OTP</button>
         </div>
       </div>

       <div id="vpanel-id" class="hidden" style="display:flex;flex-direction:column;gap:12px;">
         <p class="muted small">Enter your official College ID / Roll Number and optionally upload a photo of your student ID card.</p>
         ${me.collegeIdStatus === 'pending' ? `<div class="banner banner-amber" style="margin:0;"><span>ID <strong>${esc(me.collegeIdNumber)}</strong> is currently pending admin review.</span></div>` : ''}
         <div class="field">
           <label for="cid-number">College ID / Roll Number</label>
           <input type="text" id="cid-number" placeholder="e.g., CS23B1042" value="${esc(me.collegeIdNumber || '')}" />
         </div>
         <div class="field">
           <label for="cid-file">Upload Student ID Card (Optional, JPG/PNG)</label>
           <input type="file" id="cid-file" accept="image/*" />
           <div id="cid-preview-wrap">${pendingIdCardData ? `<img src="${esc(pendingIdCardData)}" alt="ID preview" class="id-preview" />` : ''}</div>
         </div>
         <div id="cid-err" class="form-error hidden"></div>
         <div class="modal-foot">
           <button class="btn btn-outline" id="cid-demo-approve" type="button">Submit &amp; Instant Verify (Demo)</button>
           <button class="btn btn-primary" id="cid-submit-btn" type="button">Submit for Admin Review</button>
         </div>
       </div>`,
      (body) => {
        body.querySelectorAll('[data-vtab]').forEach((tab) => {
          tab.addEventListener('click', () => {
            body.querySelectorAll('[data-vtab]').forEach((t) => t.classList.remove('active'));
            tab.classList.add('active');
            const isOtp = tab.dataset.vtab === 'otp';
            body.querySelector('#vpanel-otp').classList.toggle('hidden', !isOtp);
            body.querySelector('#vpanel-id').classList.toggle('hidden', isOtp);
          });
        });

        body.querySelector('#otp-verify-btn').addEventListener('click', () => {
          const code = body.querySelector('#otp-input').value.trim();
          if (code !== ui.pendingOtpCode) {
            const err = body.querySelector('#otp-err');
            err.textContent = 'Incorrect OTP code. Please try again.';
            err.classList.remove('hidden');
            return;
          }
          S.verifyUser(me.id);
          closeModal('modal-generic');
          renderHeader();
          toast('Email verified! You earned the Trusted Student badge.', 'success');
        });

        body.querySelector('#cid-file').addEventListener('change', async (e) => {
          const file = e.target.files?.[0];
          if (!file) return;
          try {
            pendingIdCardData = await resizeImageToDataUrl(file, 480);
            body.querySelector('#cid-preview-wrap').innerHTML = `<img src="${esc(pendingIdCardData)}" alt="ID preview" class="id-preview" />`;
          } catch {
            const err = body.querySelector('#cid-err');
            err.textContent = 'Please select a valid image file.';
            err.classList.remove('hidden');
          }
        });

        const handleIdSubmit = (instantVerify) => {
          const idNum = body.querySelector('#cid-number').value.trim();
          const err = body.querySelector('#cid-err');
          if (!idNum || idNum.length < 4) {
            err.textContent = 'Please enter a valid College ID number (at least 4 characters).';
            err.classList.remove('hidden');
            return;
          }
          err.classList.add('hidden');
          S.submitCollegeIdVerification(me.id, idNum, pendingIdCardData);
          if (instantVerify) {
            S.approveCollegeId(me.id, true);
            toast('College ID verified! Trusted Student badge unlocked.', 'success');
          } else {
            toast('College ID submitted for Campus Admin review.', 'info');
          }
          closeModal('modal-generic');
          renderHeader();
        };

        body.querySelector('#cid-submit-btn').addEventListener('click', () => handleIdSubmit(false));
        body.querySelector('#cid-demo-approve').addEventListener('click', () => handleIdSubmit(true));
      }
    );
  }

  function openCostCalculatorModal(applyToRideForm = false) {
    const originId = document.getElementById('ride-origin')?.value || 'indiranagar';
    const destId = document.getElementById('ride-dest')?.value || 'eng_block';
    const o = D.getHoodById(originId);
    const d = D.getDestById(destId);
    const estKm = Math.max(2, Math.round(M.haversineKm(o.lat, o.lng, d.lat, d.lng) * 1.25));

    showGenericModal(
      'Fuel & Cost-Split Calculator',
      `<p class="muted small">Estimate a fair per-student fuel split based on route distance, mileage, and occupants (including driver).</p>
       <div class="field-row">
         <div class="field"><label>Distance (km, one-way)</label><input type="number" id="cc-dist" value="${estKm}" min="1" /></div>
         <div class="field"><label>Mileage (km / litre)</label><input type="number" id="cc-mil" value="16" min="5" /></div>
       </div>
       <div class="field-row">
         <div class="field"><label>Fuel Price (₹ / litre)</label><input type="number" id="cc-price" value="102" min="20" /></div>
         <div class="field"><label>Total Occupants (Driver + Riders)</label><input type="number" id="cc-occ" value="3" min="2" max="6" /></div>
       </div>
       <div id="cc-output" class="source-banner" style="margin:0;"></div>
       <div class="modal-foot">
         ${applyToRideForm ? '<button class="btn btn-primary" id="cc-apply" type="button">Apply Per-Seat Split</button>' : ''}
         <button class="btn btn-ghost" data-close-modal="modal-generic" type="button">Close</button>
       </div>`,
      (body) => {
        const update = () => {
          const res = M.calculateFuelSplit({
            distanceKm: body.querySelector('#cc-dist').value,
            mileage: body.querySelector('#cc-mil').value,
            fuelPrice: body.querySelector('#cc-price').value,
            occupants: body.querySelector('#cc-occ').value
          });
          body.querySelector('#cc-output').innerHTML = `
            <div>
              <span class="small muted">Fair Split (One-Way)</span>
              <strong style="display:block;font-size:22px;color:var(--primary);">₹${res.perPerson} / student</strong>
              <span class="small muted">Total fuel: ₹${res.totalFuelCost} · Round trip: ₹${res.roundTripPerPerson}</span>
            </div>
            <div style="text-align:right;">
              <span class="small muted">CO₂ Avoided</span>
              <strong style="display:block;font-size:18px;color:var(--green);">${res.co2SavedPerTripKg} kg / trip</strong>
            </div>`;
          return res;
        };
        ['#cc-dist', '#cc-mil', '#cc-price', '#cc-occ'].forEach((id) => {
          body.querySelector(id).addEventListener('input', update);
        });
        update();
        const applyBtn = body.querySelector('#cc-apply');
        if (applyBtn) {
          applyBtn.addEventListener('click', () => {
            const res = update();
            document.getElementById('ride-cost').value = res.perPerson;
            closeModal('modal-generic');
            toast(`Suggested split ₹${res.perPerson} applied to ride form.`, 'success');
          });
        }
      }
    );
  }

  function openRequestModal(rideId) {
    const ride = S.getRideById(rideId);
    const owner = S.getUserById(ride.userId);
    const label = ride.type === 'offer' ? 'Request a Seat' : 'Offer to Drive';
    showGenericModal(
      label,
      `<p>Send a message to <strong>${esc(owner.name)}</strong> for <strong>${esc(D.getHoodById(ride.originId).name)} → ${esc(D.getDestById(ride.destId).name)}</strong> (${M.formatTime12h(ride.departTime)}).</p>
       <p class="small muted">For privacy, phone numbers and chat unlock only after acceptance.</p>
       <div class="field">
         <label for="req-note">Intro note (pickup landmark, days you need, etc.)</label>
         <textarea id="req-note" rows="3" placeholder="Hi! I live near the metro gate and have 8:30 AM classes Mon–Fri."></textarea>
       </div>
       <div class="modal-foot">
         <button class="btn btn-ghost" data-close-modal="modal-generic" type="button">Cancel</button>
         <button class="btn btn-primary" id="req-send-btn" type="button">Send Request</button>
       </div>`,
      (body) => {
        body.querySelector('#req-send-btn').addEventListener('click', () => {
          const note = body.querySelector('#req-note').value;
          const res = S.createRequest(rideId, note);
          closeModal('modal-generic');
          if (res.ok) {
            toast('Request sent! You’ll be notified when accepted.', 'success');
            renderHeader();
            switchView(ui.view);
          } else {
            toast(res.error, 'error');
          }
        });
      }
    );
  }

  function openBreakdownModal(rideId) {
    const m = lastMatchesMap[rideId];
    if (!m) return;
    const rows = Object.values(m.breakdown)
      .map(
        (b) => `
        <div class="breakdown-row">
          <div class="breakdown-head"><span>${b.label}</span><span>${b.pts} / ${b.max} pts</span></div>
          <div class="bar-track"><div class="bar-fill" style="width:${(b.pts / b.max) * 100}%"></div></div>
        </div>`
      )
      .join('');
    showGenericModal(
      `Match Score Breakdown — ${m.score}%`,
      `<p class="muted small">Compared with <strong>${esc(m.user.name)}</strong> (${m.distKm} km pickup distance, ${m.timeDiffMin} min departure gap, ${m.sharedDays.length} shared day${m.sharedDays.length !== 1 ? 's' : ''}).</p>
       ${rows}
       <div class="modal-foot">
         <button class="btn btn-primary" data-close-modal="modal-generic" type="button">Got it</button>
       </div>`
    );
  }

  function openProfileModal(userId) {
    const u = S.getUserById(userId);
    const me = S.getCurrentUser();
    const state = S.getState();
    const revs = state.reviews.filter((r) => r.revieweeId === u.id);
    const isSelf = u.id === me.id;
    let draftPhotoUrl = u.photoUrl || '';
    const prefs = u.notifPrefs || { email: true, push: true, autoMatch: true };
    const blockedPeers = isSelf
      ? state.blocks.filter((b) => b.blockerId === me.id).map((b) => S.getUserById(b.blockedId)).filter(Boolean)
      : [];
    const hoodOptions = D.NEIGHBORHOODS.map(
      (n) => `<option value="${n.id}" ${u.neighborhoodId === n.id ? 'selected' : ''}>${esc(n.name)} (${esc(n.zone)})</option>`
    ).join('');

    showGenericModal(
      isSelf ? 'My Profile & Safety Settings' : `${u.name}'s Profile`,
      `<div style="display:flex;align-items:center;gap:14px;">
         <span id="prof-avatar-preview">${renderAvatarHtml(u, 'avatar-lg')}</span>
         <div>
           <h3>${esc(u.name)} ${u.verified ? '<span class="verified-badge">✓</span>' : ''}</h3>
           <div class="muted small">${esc(u.dept)} · ${esc(D.getHoodById(u.neighborhoodId).name)}${u.collegeIdNumber ? ` · ID: ${esc(u.collegeIdNumber)}` : ''}</div>
           <div class="small" style="color:#d97706;font-weight:700;">★ ${u.rating ? u.rating.toFixed(1) : 'No ratings yet'} (${u.reviewCount} reviews)</div>
         </div>
       </div>
       ${
         isSelf
           ? `<div class="photo-upload-row">
                <div style="flex:1;">
                  <strong class="small">Profile Photo</strong>
                  <div class="small muted">Shown to classmates on ride cards &amp; chat (resized automatically).</div>
                  <div class="photo-upload-actions">
                    <label class="btn btn-outline btn-xs" style="cursor:pointer;">
                      Upload Photo
                      <input type="file" id="prof-photo-input" accept="image/*" style="display:none;" />
                    </label>
                    <button type="button" class="btn btn-ghost btn-xs" id="prof-photo-clear">Remove</button>
                  </div>
                </div>
              </div>
              <div class="field-row">
                <div class="field"><label>Name</label><input type="text" id="prof-name" value="${esc(u.name)}" required /></div>
                <div class="field"><label>Dept / Year</label><input type="text" id="prof-dept" value="${esc(u.dept)}" /></div>
              </div>
              <div class="field-row">
                <div class="field"><label>Phone</label><input type="tel" id="prof-phone" value="${esc(u.phone)}" /></div>
                <div class="field"><label>Gender</label>
                  <select id="prof-gender">
                    <option value="female" ${u.gender === 'female' ? 'selected' : ''}>Female</option>
                    <option value="male" ${u.gender === 'male' ? 'selected' : ''}>Male</option>
                    <option value="other" ${u.gender === 'other' ? 'selected' : ''}>Other</option>
                    <option value="prefer_not" ${u.gender === 'prefer_not' ? 'selected' : ''}>Prefer not to say</option>
                  </select>
                </div>
              </div>
              <div class="field">
                <label>Home Neighborhood</label>
                <select id="prof-hood">${hoodOptions}</select>
              </div>
              <div class="field-row">
                <div class="field"><label>Emergency Contact Name</label><input type="text" id="prof-ec-name" value="${esc(u.emergencyName || '')}" /></div>
                <div class="field"><label>Emergency Phone</label><input type="tel" id="prof-ec-phone" value="${esc(u.emergencyPhone || '')}" /></div>
              </div>
              <div class="field">
                <label>Notification Preferences</label>
                <div class="pref-grid">
                  <label class="chip-toggle"><input type="checkbox" id="pref-email" ${prefs.email ? 'checked' : ''} /><span>Email Alerts</span></label>
                  <label class="chip-toggle"><input type="checkbox" id="pref-push" ${prefs.push ? 'checked' : ''} /><span>Push Alerts</span></label>
                  <label class="chip-toggle"><input type="checkbox" id="pref-automatch" ${prefs.autoMatch ? 'checked' : ''} /><span>Auto-Match Alerts</span></label>
                </div>
              </div>
              <div class="field"><label>Bio / Commute Note</label><textarea id="prof-bio" rows="2">${esc(u.bio || '')}</textarea></div>
              <div id="prof-err" class="form-error hidden"></div>
              <div class="modal-foot">
                <button class="btn btn-primary" id="prof-save" type="button">Save Profile</button>
              </div>
              ${
                blockedPeers.length
                  ? `<hr class="soft-hr" />
                     <h4>Blocked Users (${blockedPeers.length})</h4>
                     <div class="list-stack" id="blocked-list">
                       ${blockedPeers
                         .map(
                           (bp) => `<div class="blocked-row"><span class="small"><strong>${esc(bp.name)}</strong> (${esc(bp.email)})</span><button class="btn btn-outline btn-xs" data-unblock-uid="${bp.id}" type="button">Unblock</button></div>`
                         )
                         .join('')}
                     </div>`
                  : ''
              }`
           : `<p class="muted">${esc(u.bio || 'No bio added yet.')}</p>
              <div class="modal-foot" style="justify-content:flex-start;">
                <button class="btn btn-danger btn-sm" id="prof-report" type="button">Report User</button>
                <button class="btn btn-outline btn-sm" id="prof-block" type="button">Block User</button>
              </div>`
       }
       <hr class="soft-hr" />
       <h4>Reviews (${revs.length})</h4>
       <div class="list-stack" style="max-height:180px;overflow-y:auto;">
         ${revs.length
           ? revs
               .map((rev) => {
                 const reviewer = S.getUserById(rev.reviewerId);
                 return `<div class="meta-box"><strong>${esc(reviewer?.name || 'Student')}</strong> <span style="color:#d97706;">${'★'.repeat(rev.rating)}</span><div class="small muted">${esc(rev.comment)}</div></div>`;
               })
               .join('')
           : '<p class="muted small">No reviews yet.</p>'}
       </div>`,
      (body) => {
        if (isSelf) {
          body.querySelector('#prof-photo-input').addEventListener('change', async (e) => {
            const file = e.target.files?.[0];
            if (!file) return;
            try {
              draftPhotoUrl = await resizeImageToDataUrl(file, 160);
              body.querySelector('#prof-avatar-preview').innerHTML = renderAvatarHtml({ ...u, photoUrl: draftPhotoUrl }, 'avatar-lg');
            } catch {
              toast('Could not load that image file.', 'error');
            }
          });
          body.querySelector('#prof-photo-clear').addEventListener('click', () => {
            draftPhotoUrl = '';
            body.querySelector('#prof-avatar-preview').innerHTML = renderAvatarHtml({ ...u, photoUrl: '' }, 'avatar-lg');
          });
          body.querySelector('#prof-save').addEventListener('click', () => {
            const name = body.querySelector('#prof-name').value.trim();
            const err = body.querySelector('#prof-err');
            if (!name) {
              err.textContent = 'Name cannot be empty.';
              err.classList.remove('hidden');
              return;
            }
            const nextHood = body.querySelector('#prof-hood').value;
            S.updateProfile(u.id, {
              name,
              dept: body.querySelector('#prof-dept').value.trim(),
              phone: body.querySelector('#prof-phone').value.trim(),
              gender: body.querySelector('#prof-gender').value,
              neighborhoodId: nextHood,
              photoUrl: draftPhotoUrl,
              emergencyName: body.querySelector('#prof-ec-name').value.trim(),
              emergencyPhone: body.querySelector('#prof-ec-phone').value.trim(),
              notifPrefs: {
                email: body.querySelector('#pref-email').checked,
                push: body.querySelector('#pref-push').checked,
                autoMatch: body.querySelector('#pref-automatch').checked
              },
              bio: body.querySelector('#prof-bio').value.trim()
            });
            ui.mapCenterHood = nextHood;
            closeModal('modal-generic');
            renderHeader();
            switchView(ui.view);
            toast('Profile & safety settings saved!', 'success');
          });
          body.querySelectorAll('[data-unblock-uid]').forEach((btn) => {
            btn.addEventListener('click', () => {
              S.unblockUser(btn.dataset.unblockUid);
              toast('User unblocked.', 'info');
              openProfileModal(u.id);
              switchView(ui.view);
            });
          });
        } else {
          body.querySelector('#prof-report').addEventListener('click', () => openReportModal(u.id, null));
          body.querySelector('#prof-block').addEventListener('click', () => {
            S.blockUser(u.id);
            closeModal('modal-generic');
            toast(`${u.name} has been blocked and hidden from your rides.`, 'info');
            switchView(ui.view);
          });
        }
      }
    );
  }

  function openReportModal(userId, rideId) {
    const u = S.getUserById(userId);
    showGenericModal(
      `Report ${u.name}`,
      `<p class="muted small">Safety reports go directly to the Campus Transport Admin team.</p>
       <div class="field">
         <label>Reason</label>
         <select id="rep-reason">
           <option>No-show / Late arrival</option>
           <option>Unsafe driving</option>
           <option>Harassment / Inappropriate behavior</option>
           <option>Fake profile / Non-student</option>
           <option>Other</option>
         </select>
       </div>
       <div class="field">
         <label>Details</label>
         <textarea id="rep-details" rows="3" placeholder="Describe what happened..." required></textarea>
       </div>
       <div id="rep-err" class="form-error hidden"></div>
       <div class="modal-foot">
         <button class="btn btn-ghost" data-close-modal="modal-generic" type="button">Cancel</button>
         <button class="btn btn-danger" id="rep-submit" type="button">Submit Report</button>
       </div>`,
      (body) => {
        body.querySelector('#rep-submit').addEventListener('click', () => {
          const reason = body.querySelector('#rep-reason').value;
          const details = body.querySelector('#rep-details').value.trim();
          const err = body.querySelector('#rep-err');
          if (!details) {
            err.textContent = 'Please describe what happened before submitting.';
            err.classList.remove('hidden');
            return;
          }
          S.addReport(userId, rideId, reason, details);
          closeModal('modal-generic');
          toast('Report submitted to Campus Admin.', 'success');
        });
      }
    );
  }

  function openShareTripModal(rideId) {
    const me = S.getCurrentUser();
    const ride = S.getRideById(rideId);
    const host = S.getUserById(ride.userId);
    const text = `CampusPool Trip Alert for ${me.name}:\nRoute: ${D.getHoodById(ride.originId).name} (${ride.landmark}) -> ${D.getDestById(ride.destId).name}\nDeparture: ${M.formatTime12h(ride.departTime)} (±${ride.timeWindow} min)\nPartner: ${host.name} (${host.dept}, Verified: ${host.verified ? 'Yes' : 'No'})\nVehicle: ${ride.vehicle.toUpperCase()}\nEmergency Contact: ${me.emergencyName || 'Not set'} ${me.emergencyPhone || ''}`;

    showGenericModal(
      'Share Trip with Emergency Contact',
      `<p class="muted small">Send your trip summary to <strong>${esc(me.emergencyName || 'your emergency contact')}</strong> (${esc(me.emergencyPhone || 'set phone in Profile')}).</p>
       <textarea id="share-text" rows="6" readonly style="background:var(--surface-alt);font-family:monospace;font-size:12px;">${esc(text)}</textarea>
       <div class="modal-foot">
         <button class="btn btn-primary" id="btn-copy-trip" type="button">Copy Trip Details</button>
         <button class="btn btn-ghost" data-close-modal="modal-generic" type="button">Close</button>
       </div>`,
      (body) => {
        body.querySelector('#btn-copy-trip').addEventListener('click', () => {
          navigator.clipboard?.writeText(text).catch(() => {});
          toast('Trip details copied to clipboard!', 'success');
        });
      }
    );
  }

  function openReviewModal(rideId, peerId) {
    const peer = S.getUserById(peerId);
    let rating = 5;
    showGenericModal(
      `Rate ${peer.name}`,
      `<p class="muted small">Your review helps keep CampusPool safe and reliable.</p>
       <div class="star-picker" id="star-picker">
         ${[1, 2, 3, 4, 5].map((n) => `<button type="button" class="star-btn active" data-star="${n}">★</button>`).join('')}
       </div>
       <div class="field">
         <label>Comment</label>
         <textarea id="rev-comment" rows="3" placeholder="Punctual, friendly, safe driver..."></textarea>
       </div>
       <div class="modal-foot">
         <button class="btn btn-primary" id="rev-submit" type="button">Submit Review</button>
       </div>`,
      (body) => {
        const stars = body.querySelectorAll('.star-btn');
        stars.forEach((btn) => {
          btn.addEventListener('click', () => {
            rating = Number(btn.dataset.star);
            stars.forEach((s) => s.classList.toggle('active', Number(s.dataset.star) <= rating));
          });
        });
        body.querySelector('#rev-submit').addEventListener('click', () => {
          const comment = body.querySelector('#rev-comment').value.trim() || 'Great carpool experience!';
          S.addReview(rideId, peerId, rating, comment);
          closeModal('modal-generic');
          toast('Thanks for reviewing your ride partner!', 'success');
          renderMyRides();
        });
      }
    );
  }

  // --- EVENT BINDINGS ---
  function bindEvents() {
    // Auth tabs
    document.querySelectorAll('.auth-tab').forEach((tab) => {
      tab.addEventListener('click', () => {
        document.querySelectorAll('.auth-tab').forEach((t) => t.classList.remove('active'));
        tab.classList.add('active');
        const mode = tab.dataset.authMode;
        document.getElementById('login-form').classList.toggle('hidden', mode !== 'login');
        document.getElementById('signup-form').classList.toggle('hidden', mode !== 'signup');
      });
    });

    document.getElementById('login-form').addEventListener('submit', (e) => {
      e.preventDefault();
      const res = S.login(
        document.getElementById('login-email').value,
        document.getElementById('login-password').value
      );
      const err = document.getElementById('login-error');
      if (!res.ok) {
        err.textContent = res.error;
        err.classList.remove('hidden');
        return;
      }
      err.classList.add('hidden');
      bootApp();
      toast(`Welcome back, ${res.user.name}!`, 'success');
    });

    document.getElementById('signup-form').addEventListener('submit', (e) => {
      e.preventDefault();
      const res = S.signup({
        name: document.getElementById('signup-name').value,
        dept: document.getElementById('signup-dept').value,
        email: document.getElementById('signup-email').value,
        phone: document.getElementById('signup-phone').value,
        gender: document.getElementById('signup-gender').value,
        neighborhoodId: document.getElementById('signup-hood').value,
        password: document.getElementById('signup-password').value,
        emergencyName: document.getElementById('signup-ec-name').value,
        emergencyPhone: document.getElementById('signup-ec-phone').value
      });
      const err = document.getElementById('signup-error');
      if (!res.ok) {
        err.textContent = res.error;
        err.classList.remove('hidden');
        return;
      }
      err.classList.add('hidden');
      bootApp();
      openOtpModal();
    });

    // Navigation
    document.getElementById('brand-home').addEventListener('click', (e) => {
      e.preventDefault();
      switchView('browse');
    });
    document.querySelectorAll('.nav-tab, .mnav-btn').forEach((btn) => {
      btn.addEventListener('click', () => switchView(btn.dataset.view));
    });

    // Dropdowns
    const notifDd = document.getElementById('notif-dropdown');
    const userDd = document.getElementById('user-dropdown');
    document.getElementById('btn-notifications').addEventListener('click', (e) => {
      e.stopPropagation();
      userDd.classList.add('hidden');
      notifDd.classList.toggle('hidden');
    });
    document.getElementById('btn-user-menu').addEventListener('click', (e) => {
      e.stopPropagation();
      notifDd.classList.add('hidden');
      userDd.classList.toggle('hidden');
    });
    document.addEventListener('click', () => {
      notifDd.classList.add('hidden');
      userDd.classList.add('hidden');
    });
    notifDd.addEventListener('click', (e) => e.stopPropagation());
    userDd.addEventListener('click', (e) => e.stopPropagation());

    document.getElementById('btn-mark-all-read').addEventListener('click', () => {
      S.markAllNotificationsRead(S.getCurrentUser().id);
      renderHeader();
    });
    document.getElementById('btn-open-profile').addEventListener('click', () => {
      userDd.classList.add('hidden');
      openProfileModal(S.getCurrentUser().id);
    });
    document.getElementById('btn-verify-email').addEventListener('click', () => {
      userDd.classList.add('hidden');
      openOtpModal();
    });
    document.getElementById('btn-banner-verify').addEventListener('click', openOtpModal);
    document.getElementById('btn-switch-demo').addEventListener('click', () => {
      userDd.classList.add('hidden');
      S.logout();
      bootApp();
    });
    document.getElementById('btn-logout').addEventListener('click', () => {
      S.logout();
      bootApp();
    });

    // Post Ride & Calculators
    document.getElementById('btn-post-ride').addEventListener('click', () => openRideModal());
    document.getElementById('btn-post-ride-2').addEventListener('click', () => openRideModal());
    document.getElementById('btn-cost-calc').addEventListener('click', () => openCostCalculatorModal(false));
    document.getElementById('btn-inline-calc').addEventListener('click', () => openCostCalculatorModal(true));
    document.getElementById('ride-schedule-type').addEventListener('change', syncScheduleInputs);

    document.getElementById('ride-form').addEventListener('submit', (e) => {
      e.preventDefault();
      const editId = document.getElementById('ride-edit-id').value || null;
      const scheduleType = document.getElementById('ride-schedule-type').value;
      const date = document.getElementById('ride-date').value;
      const days = [...document.querySelectorAll('#ride-days-picker input:checked')].map((c) => c.value);
      if (scheduleType === 'recurring' && !days.length) {
        toast('Please select at least one day for a recurring ride.', 'error');
        return;
      }
      if (scheduleType === 'onetime' && !date) {
        toast('Please select a date for a one-time ride.', 'error');
        return;
      }
      const payload = {
        type: document.querySelector('input[name="ride-type"]:checked').value,
        originId: document.getElementById('ride-origin').value,
        landmark: document.getElementById('ride-landmark').value.trim(),
        destId: document.getElementById('ride-dest').value,
        scheduleType,
        date,
        departTime: document.getElementById('ride-time').value,
        timeWindow: Number(document.getElementById('ride-window').value),
        days,
        vehicle: document.getElementById('ride-vehicle').value,
        seats: Math.max(1, Number(document.getElementById('ride-seats').value)),
        cost: Math.max(0, Number(document.getElementById('ride-cost').value)),
        safety: document.getElementById('ride-safety').value,
        notes: document.getElementById('ride-notes').value.trim()
      };
      const result = S.saveRide(payload, editId);
      closeModal('modal-ride');
      renderHeader();
      if (editId) {
        toast('Ride updated successfully.', 'success');
      } else if (result?.autoMatches?.length) {
        ui.selectedMatchRideId = result.ride.id;
        toast(`Ride published! Found ${result.autoMatches.length} smart match(es).`, 'success');
        switchView('matches');
        return;
      } else {
        toast('Ride published! Classmates can now request to join.', 'success');
      }
      switchView(ui.view);
    });

    // Filters
    ['f-role', 'f-origin', 'f-dest', 'f-vehicle', 'f-search', 'f-verified', 'f-women-only', 'f-free', 'f-recurring', 'f-sort'].forEach((id) => {
      document.getElementById(id).addEventListener('input', renderBrowse);
      document.getElementById(id).addEventListener('change', renderBrowse);
    });
    document.getElementById('btn-reset-filters').addEventListener('click', () => {
      document.getElementById('f-role').value = 'all';
      document.getElementById('f-origin').value = 'all';
      document.getElementById('f-dest').value = 'all';
      document.getElementById('f-vehicle').value = 'all';
      document.getElementById('f-search').value = '';
      ['f-verified', 'f-women-only', 'f-free', 'f-recurring'].forEach((id) => (document.getElementById(id).checked = false));
      document.getElementById('f-sort').value = 'soonest';
      renderBrowse();
    });

    // Matching Controls
    document.getElementById('m-ride-select').addEventListener('change', (e) => {
      ui.selectedMatchRideId = e.target.value;
      renderMatches();
    });
    ['m-max-km', 'm-time-flex', 'm-same-dest', 'm-same-gender'].forEach((id) => {
      document.getElementById(id).addEventListener('input', renderMatches);
      document.getElementById(id).addEventListener('change', renderMatches);
    });
    document.getElementById('btn-match-explain').addEventListener('click', () => {
      showGenericModal(
        'How the CampusPool Matching Engine Works',
        `<p>Every match score (0–100) combines 4 weighted signals:</p>
         <div class="breakdown-row"><div class="breakdown-head"><span>1. Pickup Proximity (Haversine Distance)</span><span>40 pts</span></div><div class="bar-track"><div class="bar-fill" style="width:40%"></div></div></div>
         <div class="breakdown-row"><div class="breakdown-head"><span>2. Departure Time-Window Overlap</span><span>35 pts</span></div><div class="bar-track"><div class="bar-fill" style="width:35%"></div></div></div>
         <div class="breakdown-row"><div class="breakdown-head"><span>3. Day Schedule Overlap (Jaccard Index)</span><span>15 pts</span></div><div class="bar-track"><div class="bar-fill" style="width:15%"></div></div></div>
         <div class="breakdown-row"><div class="breakdown-head"><span>4. Verification, Rating &amp; Safety Preferences</span><span>10 pts</span></div><div class="bar-track"><div class="bar-fill" style="width:10%"></div></div></div>
         <p class="small muted">Hard filters exclude same-role posts, blocked users, incompatible women-only settings, rides beyond the pickup radius, or non-overlapping departure windows.</p>`
      );
    });

    // Map Controls
    document.querySelectorAll('[data-map-filter]').forEach((btn) => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('[data-map-filter]').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        ui.mapFilter = btn.dataset.mapFilter;
        renderMapView();
      });
    });
    document.getElementById('map-center-hood').addEventListener('change', (e) => {
      ui.mapCenterHood = e.target.value;
      renderMapView();
    });

    // My Rides sub-tabs & Admin sub-tabs
    document.querySelectorAll('[data-my-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        ui.myTab = btn.dataset.myTab;
        renderMyRides();
      });
    });
    document.querySelectorAll('[data-admin-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        ui.adminTab = btn.dataset.adminTab;
        renderAdmin();
      });
    });

    // Chat form
    document.getElementById('chat-form').addEventListener('submit', (e) => {
      e.preventDefault();
      const input = document.getElementById('chat-input');
      const me = S.getCurrentUser();
      const threads = S.getThreadsForUser(me.id);
      const active = threads.find((t) => t.threadKey === ui.activeThreadKey);
      if (!active || !input.value.trim()) return;
      S.sendMessage(active.threadKey, active.ride.id, active.peer.id, input.value);
      input.value = '';
      renderMessages();
      renderHeader();
    });

    // Delegated click actions across cards/lists/modals
    document.body.addEventListener('click', (e) => {
      const closeBtn = e.target.closest('[data-close-modal]');
      if (closeBtn) {
        closeModal(closeBtn.dataset.closeModal);
        return;
      }
      if (e.target.classList.contains('modal-backdrop')) {
        e.target.closest('.modal').classList.add('hidden');
        return;
      }

      const act = e.target.closest('[data-action]');
      if (!act) return;
      const { action, rideId, userId, reqId, peerId } = act.dataset;

      if (action === 'request-ride') openRequestModal(rideId);
      if (action === 'edit-ride') openRideModal(rideId);
      if (action === 'view-profile') openProfileModal(userId);
      if (action === 'breakdown') openBreakdownModal(rideId);
      if (action === 'share-trip') openShareTripModal(rideId);
      if (action === 'report-user') openReportModal(userId, rideId);
      if (action === 'rate-ride') openReviewModal(rideId, peerId);
      if (action === 'match-this') {
        ui.selectedMatchRideId = rideId;
        switchView('matches');
      }
      if (action === 'open-chat') {
        ui.activeThreadKey = S.getThreadKey(rideId, S.getCurrentUser().id, peerId);
        switchView('messages');
      }
      if (action === 'accept-req') {
        S.respondToRequest(reqId, 'accepted');
        toast('Request accepted! Contact details & chat unlocked.', 'success');
        renderHeader();
        renderMyRides();
      }
      if (action === 'reject-req') {
        S.respondToRequest(reqId, 'rejected');
        toast('Request declined.', 'info');
        renderHeader();
        renderMyRides();
      }
      if (action === 'cancel-req') {
        S.cancelRequest(reqId);
        toast('Request cancelled.', 'info');
        renderMyRides();
      }
      if (action === 'complete-ride') {
        S.setRideStatus(rideId, 'completed');
        toast('Ride marked completed! Leave a review in History.', 'success');
        renderMyRides();
        renderHeader();
      }
      if (action === 'cancel-ride') {
        S.setRideStatus(rideId, 'cancelled');
        toast('Ride cancelled.', 'info');
        renderMyRides();
        renderHeader();
      }
    });
  }

  // Init
  populateSelects();
  bindEvents();
  bootApp();
})();

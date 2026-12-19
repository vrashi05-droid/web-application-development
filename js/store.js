/* CampusPool — localStorage Persistence & State Actions */
(function () {
  const STORAGE_KEY = 'campuspool_state_v1';
  const { makeSeedState, AVATAR_COLORS } = window.CampusData;
  const { findMatches } = window.CampusMatch;

  function uid(prefix) {
    return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
  }

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && parsed.users && parsed.rides) return parsed;
      }
    } catch (err) {
      console.warn('Resetting corrupted state:', err);
    }
    const seed = makeSeedState();
    saveState(seed);
    return seed;
  }

  function saveState(state) {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  }

  let state = loadState();

  function getState() {
    return state;
  }

  function getCurrentUser() {
    if (!state.currentUserId) return null;
    return state.users.find((u) => u.id === state.currentUserId) || null;
  }

  function getUserById(id) {
    return state.users.find((u) => u.id === id) || null;
  }

  function getRideById(id) {
    return state.rides.find((r) => r.id === id) || null;
  }

  function isBlocked(userAId, userBId) {
    return state.blocks.some(
      (b) =>
        (b.blockerId === userAId && b.blockedId === userBId) ||
        (b.blockerId === userBId && b.blockedId === userAId)
    );
  }

  function hasAcceptedBooking(rideId, userAId, userBId) {
    return state.requests.some(
      (req) =>
        req.rideId === rideId &&
        req.status === 'accepted' &&
        ((req.requesterId === userAId && req.hostId === userBId) ||
          (req.requesterId === userBId && req.hostId === userAId))
    );
  }

  function maskPhone(phone) {
    if (!phone) return 'Hidden';
    const digits = phone.replace(/\s+/g, '');
    if (digits.length < 4) return '••••';
    return `${digits.slice(0, 3)} ••••• ••${digits.slice(-2)}`;
  }

  function pushNotification(userId, text, type = 'info') {
    state.notifications.unshift({
      id: uid('n'),
      userId,
      text,
      type,
      read: false,
      timestamp: Date.now()
    });
    saveState(state);
  }

  // Auth
  function login(email, password) {
    const clean = (email || '').trim().toLowerCase();
    const user = state.users.find(
      (u) => u.email.toLowerCase() === clean && u.password === password
    );
    if (!user) return { ok: false, error: 'Invalid email or password.' };
    state.currentUserId = user.id;
    saveState(state);
    return { ok: true, user };
  }

  function switchDemoUser(userId) {
    const user = getUserById(userId);
    if (!user) return false;
    state.currentUserId = user.id;
    saveState(state);
    return true;
  }

  function logout() {
    state.currentUserId = null;
    saveState(state);
  }

  function signup(payload) {
    const email = (payload.email || '').trim().toLowerCase();
    if (!payload.name || !payload.name.trim()) {
      return { ok: false, error: 'Please enter your full name.' };
    }
    if (!email.endsWith('@college.edu')) {
      return { ok: false, error: 'Please use your official @college.edu email address.' };
    }
    if (!payload.password || payload.password.length < 6) {
      return { ok: false, error: 'Password must be at least 6 characters.' };
    }
    if (state.users.some((u) => u.email.toLowerCase() === email)) {
      return { ok: false, error: 'An account with this college email already exists.' };
    }
    const newUser = {
      id: uid('u'),
      name: payload.name.trim(),
      email,
      password: payload.password,
      phone: payload.phone.trim(),
      dept: payload.dept.trim(),
      gender: payload.gender || 'prefer_not',
      neighborhoodId: payload.neighborhoodId || 'indiranagar',
      photoUrl: '',
      collegeIdNumber: '',
      collegeIdStatus: 'none',
      collegeIdCardData: '',
      notifPrefs: { email: true, push: true, autoMatch: true },
      verified: false,
      role: 'student',
      avatarColor: AVATAR_COLORS[state.users.length % AVATAR_COLORS.length],
      emergencyName: payload.emergencyName || '',
      emergencyPhone: payload.emergencyPhone || '',
      rating: 0,
      reviewCount: 0,
      bio: 'New CampusPool member!'
    };
    state.users.push(newUser);
    state.currentUserId = newUser.id;
    pushNotification(
      newUser.id,
      'Welcome to CampusPool! Verify your @college.edu email with OTP to earn your verified badge.',
      'info'
    );
    saveState(state);
    return { ok: true, user: newUser };
  }

  function updateProfile(userId, updates) {
    const user = getUserById(userId);
    if (!user) return false;
    Object.assign(user, updates);
    saveState(state);
    return true;
  }

  function verifyUser(userId) {
    const user = getUserById(userId);
    if (!user) return false;
    user.verified = true;
    pushNotification(user.id, 'Your college account has been verified! You now have the trusted badge.', 'accepted');
    saveState(state);
    return true;
  }

  function submitCollegeIdVerification(userId, idNumber, cardDataUrl = '') {
    const user = getUserById(userId);
    if (!user) return false;
    user.collegeIdNumber = (idNumber || '').trim().toUpperCase();
    user.collegeIdCardData = cardDataUrl || '';
    user.collegeIdStatus = 'pending';
    pushNotification(
      user.id,
      `College ID (${user.collegeIdNumber}) submitted for verification. Campus Admin will review it shortly.`,
      'info'
    );
    state.users
      .filter((u) => u.role === 'admin')
      .forEach((admin) => {
        pushNotification(
          admin.id,
          `${user.name} submitted College ID (${user.collegeIdNumber}) for verification.`,
          'request'
        );
      });
    saveState(state);
    return true;
  }

  function approveCollegeId(userId, approved = true) {
    const user = getUserById(userId);
    if (!user) return false;
    user.collegeIdStatus = approved ? 'verified' : 'rejected';
    user.verified = approved;
    pushNotification(
      user.id,
      approved
        ? `Your College ID (${user.collegeIdNumber || 'verified'}) was approved! Trusted badge unlocked.`
        : `Your College ID submission needs re-upload. Please verify via OTP or resubmit your ID card.`,
      approved ? 'accepted' : 'rejected'
    );
    saveState(state);
    return true;
  }

  // Rides CRUD
  function saveRide(payload, editId = null) {
    const user = getCurrentUser();
    if (!user) return null;

    if (editId) {
      const existing = getRideById(editId);
      if (!existing || existing.userId !== user.id) return null;
      Object.assign(existing, payload, {
        seats: Number(payload.seats),
        totalSeats: Math.max(Number(existing.totalSeats || 0), Number(payload.seats)),
        cost: Number(payload.cost),
        timeWindow: Number(payload.timeWindow)
      });
      saveState(state);
      return { ride: existing, autoMatches: [] };
    }

    const ride = {
      id: uid('r'),
      userId: user.id,
      status: 'active',
      createdAt: Date.now(),
      totalSeats: Number(payload.seats),
      ...payload,
      seats: Number(payload.seats),
      cost: Number(payload.cost),
      timeWindow: Number(payload.timeWindow)
    };
    state.rides.unshift(ride);

    // Recurring Auto-Match Alerts: notify opposite-role owners with score >= 70
    const autoMatches = findMatches(ride, state, { maxKm: 6, extraTimeFlex: 20, sameDestOnly: true })
      .filter((m) => m.score >= 68);

    autoMatches.slice(0, 3).forEach((m) => {
      pushNotification(
        m.user.id,
        `Auto-Match Alert: ${user.name} posted a ${m.score}% match ride from ${window.CampusData.getHoodById(ride.originId).name} (${m.distKm} km away).`,
        'match'
      );
    });
    if (autoMatches.length > 0) {
      pushNotification(
        user.id,
        `We found ${autoMatches.length} high-score match${autoMatches.length > 1 ? 'es' : ''} for your new ride! Check Best Matches.`,
        'match'
      );
    }

    saveState(state);
    return { ride, autoMatches };
  }

  function setRideStatus(rideId, status) {
    const ride = getRideById(rideId);
    if (!ride) return false;
    ride.status = status;
    if (status === 'cancelled') {
      state.requests
        .filter((r) => r.rideId === rideId && r.status === 'pending')
        .forEach((req) => {
          req.status = 'cancelled';
          pushNotification(req.requesterId, `A ride you requested was cancelled by the host.`, 'rejected');
        });
    }
    saveState(state);
    return true;
  }

  function deleteRide(rideId) {
    state.rides = state.rides.filter((r) => r.id !== rideId);
    state.requests = state.requests.filter((r) => r.rideId !== rideId);
    saveState(state);
  }

  // Requests & Booking
  function createRequest(rideId, note = '') {
    const user = getCurrentUser();
    const ride = getRideById(rideId);
    if (!user || !ride || ride.userId === user.id) return { ok: false, error: 'Invalid ride.' };
    if (isBlocked(user.id, ride.userId)) return { ok: false, error: 'Unable to request this ride.' };
    const dup = state.requests.find(
      (r) => r.rideId === rideId && r.requesterId === user.id && (r.status === 'pending' || r.status === 'accepted')
    );
    if (dup) return { ok: false, error: 'You already have an active request for this ride.' };

    const req = {
      id: uid('req'),
      rideId,
      requesterId: user.id,
      hostId: ride.userId,
      status: 'pending',
      note: note.trim(),
      createdAt: Date.now()
    };
    state.requests.unshift(req);
    const origin = window.CampusData.getHoodById(ride.originId).name;
    const dest = window.CampusData.getDestById(ride.destId).name;
    pushNotification(
      ride.userId,
      `${user.name} requested to join your ${origin} → ${dest} ride.`,
      'request'
    );
    saveState(state);
    return { ok: true, request: req };
  }

  function respondToRequest(requestId, decision) {
    const req = state.requests.find((r) => r.id === requestId);
    if (!req) return false;
    const ride = getRideById(req.rideId);
    const host = getUserById(req.hostId);
    if (!ride || !host) return false;

    req.status = decision;
    if (decision === 'accepted') {
      if (ride.type === 'offer' && ride.seats > 0) {
        ride.seats = Math.max(0, ride.seats - 1);
      }
      pushNotification(
        req.requesterId,
        `${host.name} accepted your request! Contact details & in-app chat are now unlocked.`,
        'accepted'
      );
      // Seed welcome system note if no chat exists yet
      const threadKey = getThreadKey(ride.id, req.requesterId, req.hostId);
      if (!state.messages.some((m) => m.threadKey === threadKey)) {
        state.messages.push({
          id: uid('m'),
          threadKey,
          rideId: ride.id,
          senderId: host.id,
          receiverId: req.requesterId,
          text: `Hi! Your request is accepted. Let's coordinate the pickup point (${ride.landmark}) here!`,
          timestamp: Date.now()
        });
      }
    } else if (decision === 'rejected') {
      pushNotification(
        req.requesterId,
        `${host.name} declined your request for the ${window.CampusData.getHoodById(ride.originId).name} ride.`,
        'rejected'
      );
    }
    saveState(state);
    return true;
  }

  function cancelRequest(requestId) {
    const req = state.requests.find((r) => r.id === requestId);
    if (!req) return false;
    const wasAccepted = req.status === 'accepted';
    req.status = 'cancelled';
    if (wasAccepted) {
      const ride = getRideById(req.rideId);
      if (ride && ride.type === 'offer') ride.seats += 1;
    }
    saveState(state);
    return true;
  }

  // Chat
  function getThreadKey(rideId, userA, userB) {
    const sorted = [userA, userB].sort();
    return `${rideId}__${sorted[0]}__${sorted[1]}`;
  }

  function getThreadsForUser(userId) {
    return state.requests
      .filter((r) => r.status === 'accepted' && (r.requesterId === userId || r.hostId === userId))
      .map((req) => {
        const peerId = req.requesterId === userId ? req.hostId : req.requesterId;
        const peer = getUserById(peerId);
        const ride = getRideById(req.rideId);
        if (!peer || !ride) return null;
        const threadKey = getThreadKey(ride.id, userId, peerId);
        const msgs = state.messages
          .filter((m) => m.threadKey === threadKey)
          .sort((a, b) => a.timestamp - b.timestamp);
        return {
          threadKey,
          ride,
          peer,
          request: req,
          lastMessage: msgs[msgs.length - 1] || null,
          messages: msgs
        };
      })
      .filter(Boolean)
      .sort((a, b) => (b.lastMessage?.timestamp || b.request.createdAt) - (a.lastMessage?.timestamp || a.request.createdAt));
  }

  function sendMessage(threadKey, rideId, receiverId, text) {
    const user = getCurrentUser();
    if (!user || !text.trim()) return null;
    const msg = {
      id: uid('m'),
      threadKey,
      rideId,
      senderId: user.id,
      receiverId,
      text: text.trim(),
      timestamp: Date.now()
    };
    state.messages.push(msg);
    pushNotification(receiverId, `New message from ${user.name}: "${text.trim().slice(0, 50)}"`, 'message');
    saveState(state);
    return msg;
  }

  // Reviews
  function addReview(rideId, revieweeId, rating, comment) {
    const user = getCurrentUser();
    if (!user) return false;
    const existing = state.reviews.find(
      (r) => r.rideId === rideId && r.reviewerId === user.id && r.revieweeId === revieweeId
    );
    if (existing) {
      existing.rating = Number(rating);
      existing.comment = comment.trim();
    } else {
      state.reviews.unshift({
        id: uid('rev'),
        rideId,
        reviewerId: user.id,
        revieweeId,
        rating: Number(rating),
        comment: comment.trim(),
        createdAt: Date.now()
      });
    }
    recalcUserRating(revieweeId);
    pushNotification(revieweeId, `${user.name} left you a ${rating}★ ride review!`, 'info');
    saveState(state);
    return true;
  }

  function recalcUserRating(userId) {
    const revs = state.reviews.filter((r) => r.revieweeId === userId);
    const user = getUserById(userId);
    if (!user) return;
    user.reviewCount = revs.length;
    user.rating = revs.length
      ? Number((revs.reduce((acc, r) => acc + r.rating, 0) / revs.length).toFixed(1))
      : 0;
  }

  // Safety: Report & Block
  function addReport(reportedUserId, rideId, reason, details) {
    const user = getCurrentUser();
    if (!user) return false;
    state.reports.unshift({
      id: uid('rep'),
      reporterId: user.id,
      reportedUserId,
      rideId: rideId || null,
      reason,
      details: details.trim(),
      status: 'open',
      createdAt: Date.now()
    });
    saveState(state);
    return true;
  }

  function resolveReport(reportId, status = 'resolved') {
    const rep = state.reports.find((r) => r.id === reportId);
    if (!rep) return false;
    rep.status = status;
    saveState(state);
    return true;
  }

  function blockUser(blockedId) {
    const user = getCurrentUser();
    if (!user || blockedId === user.id) return false;
    if (!state.blocks.some((b) => b.blockerId === user.id && b.blockedId === blockedId)) {
      state.blocks.push({ blockerId: user.id, blockedId });
      saveState(state);
    }
    return true;
  }

  function unblockUser(blockedId) {
    const user = getCurrentUser();
    if (!user) return false;
    state.blocks = state.blocks.filter(
      (b) => !(b.blockerId === user.id && b.blockedId === blockedId)
    );
    saveState(state);
    return true;
  }

  function markMessageNotificationsRead(userId) {
    let changed = false;
    state.notifications
      .filter((n) => n.userId === userId && n.type === 'message' && !n.read)
      .forEach((n) => {
        n.read = true;
        changed = true;
      });
    if (changed) saveState(state);
  }

  // Notifications
  function markAllNotificationsRead(userId) {
    state.notifications
      .filter((n) => n.userId === userId)
      .forEach((n) => {
        n.read = true;
      });
    saveState(state);
  }

  function resetDemoData() {
    state = makeSeedState();
    saveState(state);
  }

  window.CampusStore = {
    getState,
    getCurrentUser,
    getUserById,
    getRideById,
    isBlocked,
    hasAcceptedBooking,
    maskPhone,
    login,
    switchDemoUser,
    logout,
    signup,
    updateProfile,
    verifyUser,
    submitCollegeIdVerification,
    approveCollegeId,
    saveRide,
    setRideStatus,
    deleteRide,
    createRequest,
    respondToRequest,
    cancelRequest,
    getThreadKey,
    getThreadsForUser,
    sendMessage,
    addReview,
    addReport,
    resolveReport,
    blockUser,
    unblockUser,
    markAllNotificationsRead,
    markMessageNotificationsRead,
    resetDemoData
  };
})();

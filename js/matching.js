/* CampusPool — Haversine Distance, Matching Engine & Eco/Cost Calculators */
(function () {
  const { getHoodById, getDestById } = window.CampusData;

  const DEG_TO_RAD = Math.PI / 180;
  const EARTH_RADIUS_KM = 6371;

  /**
   * Haversine great-circle distance in kilometers between two lat/lng points
   */
  function haversineKm(lat1, lng1, lat2, lng2) {
    const dLat = (lat2 - lat1) * DEG_TO_RAD;
    const dLng = (lng2 - lng1) * DEG_TO_RAD;
    const a =
      Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos(lat1 * DEG_TO_RAD) *
        Math.cos(lat2 * DEG_TO_RAD) *
        Math.sin(dLng / 2) *
        Math.sin(dLng / 2);
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    return EARTH_RADIUS_KM * c;
  }

  function timeToMinutes(hhmm) {
    if (!hhmm || !hhmm.includes(':')) return 0;
    const [h, m] = hhmm.split(':').map(Number);
    return h * 60 + m;
  }

  function formatTime12h(hhmm) {
    if (!hhmm) return '';
    const [h, m] = hhmm.split(':').map(Number);
    const period = h >= 12 ? 'PM' : 'AM';
    const hour12 = h % 12 || 12;
    return `${hour12}:${String(m).padStart(2, '0')} ${period}`;
  }

  function getDayOverlap(rideA, rideB) {
    if (rideA.scheduleType === 'recurring' && rideB.scheduleType === 'recurring') {
      const a = new Set(rideA.days || []);
      const b = new Set(rideB.days || []);
      const shared = [...a].filter((d) => b.has(d));
      const union = new Set([...a, ...b]);
      return {
        sharedDays: shared,
        ratio: union.size ? shared.length / union.size : 0,
        compatible: shared.length > 0
      };
    }
    if (rideA.scheduleType === 'onetime' && rideB.scheduleType === 'onetime') {
      const sameDate = rideA.date === rideB.date;
      return {
        sharedDays: sameDate ? [rideA.date] : [],
        ratio: sameDate ? 1 : 0,
        compatible: sameDate
      };
    }
    // One recurring, one one-time: check if one-time weekday falls inside recurring days
    const oneTime = rideA.scheduleType === 'onetime' ? rideA : rideB;
    const recurring = rideA.scheduleType === 'recurring' ? rideA : rideB;
    const dayNames = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
    const dt = new Date(`${oneTime.date}T12:00:00`);
    const wkday = dayNames[dt.getDay()];
    const hasDay = (recurring.days || []).includes(wkday);
    return {
      sharedDays: hasDay ? [wkday] : [],
      ratio: hasDay ? 0.65 : 0,
      compatible: hasDay
    };
  }

  function isGenderCompatible(userA, rideA, userB, rideB, strictSameGender) {
    if (rideA.safety === 'women_only' && userB.gender !== 'female') return false;
    if (rideB.safety === 'women_only' && userA.gender !== 'female') return false;
    if (strictSameGender && userA.gender && userB.gender && userA.gender !== userB.gender) {
      return false;
    }
    return true;
  }

  /**
   * Core Weighted Matching Engine (0 - 100 pts):
   * - Location proximity (Haversine km): 40 pts
   * - Departure time gap:               35 pts
   * - Schedule / day overlap:           15 pts
   * - Trust & preference compatibility: 10 pts
   */
  function scoreMatch(sourceRide, sourceUser, candidateRide, candidateUser, opts = {}) {
    const {
      maxKm = 5,
      extraTimeFlex = 15,
      sameDestOnly = true,
      strictSameGender = false
    } = opts;

    // 1. Must be opposite role (offer <-> request) and active & different user
    if (candidateRide.id === sourceRide.id) return null;
    if (candidateRide.userId === sourceRide.userId) return null;
    if (candidateRide.status !== 'active') return null;
    if (candidateRide.type === sourceRide.type) return null;
    if (candidateRide.type === 'offer' && candidateRide.seats <= 0) return null;

    // 2. Destination filter
    if (sameDestOnly && candidateRide.destId !== sourceRide.destId) return null;

    // 3. Safety & gender filter
    if (!isGenderCompatible(sourceUser, sourceRide, candidateUser, candidateRide, strictSameGender)) {
      return null;
    }

    // 4. Haversine pickup distance
    const originA = getHoodById(sourceRide.originId);
    const originB = getHoodById(candidateRide.originId);
    const distKm = haversineKm(originA.lat, originA.lng, originB.lat, originB.lng);
    if (distKm > maxKm) return null;

    // 5. Departure time overlap
    const timeDiffMin = Math.abs(
      timeToMinutes(sourceRide.departTime) - timeToMinutes(candidateRide.departTime)
    );
    const allowedGap =
      Math.max(Number(sourceRide.timeWindow) || 15, Number(candidateRide.timeWindow) || 15) +
      Number(extraTimeFlex);
    if (timeDiffMin > allowedGap) return null;

    // 6. Overlapping days / date
    const dayMatch = getDayOverlap(sourceRide, candidateRide);
    if (!dayMatch.compatible) return null;

    // --- Weighted Scoring ---
    // Location (40 pts): 0 km -> 40 pts, maxKm -> 10 pts
    const locationScore = Math.max(0, Math.round(40 * (1 - distKm / (maxKm * 1.33))));
    const exactHoodBonus = sourceRide.originId === candidateRide.originId ? 40 : locationScore;

    // Time (35 pts): 0 min -> 35 pts
    const timeScore = Math.max(0, Math.round(35 * (1 - timeDiffMin / Math.max(allowedGap + 15, 30))));

    // Schedule (15 pts)
    const scheduleScore = Math.round(15 * dayMatch.ratio);

    // Trust & Preferences (10 pts)
    let prefScore = 0;
    if (candidateUser.verified) prefScore += 4;
    if ((candidateUser.rating || 0) >= 4.5) prefScore += 3;
    else if ((candidateUser.rating || 0) >= 4.0) prefScore += 2;
    if (
      sourceRide.safety === 'same_gender' &&
      sourceUser.gender &&
      candidateUser.gender === sourceUser.gender
    ) {
      prefScore += 3;
    } else if (sourceRide.destId === candidateRide.destId) {
      prefScore += 3;
    }

    const total = Math.min(100, exactHoodBonus + timeScore + scheduleScore + prefScore);

    return {
      ride: candidateRide,
      user: candidateUser,
      score: total,
      distKm: Number(distKm.toFixed(1)),
      timeDiffMin,
      sharedDays: dayMatch.sharedDays,
      sameDest: sourceRide.destId === candidateRide.destId,
      breakdown: {
        location: { pts: exactHoodBonus, max: 40, label: 'Pickup Proximity' },
        time: { pts: timeScore, max: 35, label: 'Time Overlap' },
        schedule: { pts: scheduleScore, max: 15, label: 'Day Schedule Match' },
        trust: { pts: prefScore, max: 10, label: 'Trust & Preferences' }
      }
    };
  }

  function findMatches(sourceRide, state, opts = {}) {
    const sourceUser = state.users.find((u) => u.id === sourceRide.userId);
    if (!sourceUser) return [];

    const blockedSet = new Set(
      state.blocks
        .filter((b) => b.blockerId === sourceUser.id || b.blockedId === sourceUser.id)
        .map((b) => (b.blockerId === sourceUser.id ? b.blockedId : b.blockerId))
    );

    return state.rides
      .filter((r) => !blockedSet.has(r.userId))
      .map((r) => {
        const u = state.users.find((user) => user.id === r.userId);
        if (!u) return null;
        return scoreMatch(sourceRide, sourceUser, r, u, opts);
      })
      .filter(Boolean)
      .sort((a, b) => b.score - a.score || a.distKm - b.distKm);
  }

  /**
   * Fuel Cost-Splitting Calculator
   */
  function calculateFuelSplit({ distanceKm = 10, mileage = 15, fuelPrice = 102, occupants = 3 }) {
    const d = Math.max(1, Number(distanceKm));
    const m = Math.max(1, Number(mileage));
    const p = Math.max(1, Number(fuelPrice));
    const occ = Math.max(1, Number(occupants));
    const totalFuelCost = (d / m) * p;
    const perPerson = totalFuelCost / occ;
    const roundTripPerPerson = perPerson * 2;
    return {
      totalFuelCost: Math.round(totalFuelCost),
      perPerson: Math.round(perPerson),
      roundTripPerPerson: Math.round(roundTripPerPerson),
      co2SavedPerTripKg: Number(((d * 0.192) * Math.max(0, occ - 1)).toFixed(2))
    };
  }

  /**
   * Campus-wide CO2 & Money savings estimate from accepted/completed carpools
   */
  function calculateCarbonStats(state) {
    let sharedTrips = 0;
    let totalKmShared = 0;

    state.requests
      .filter((req) => req.status === 'accepted')
      .forEach((req) => {
        const ride = state.rides.find((r) => r.id === req.rideId);
        if (!ride) return;
        const origin = getHoodById(ride.originId);
        const dest = getDestById(ride.destId);
        const km = haversineKm(origin.lat, origin.lng, dest.lat, dest.lng) * 1.25; // road factor
        const multiplier = ride.scheduleType === 'recurring' ? Math.max(1, (ride.days || []).length) * 2 : 1;
        sharedTrips += multiplier;
        totalKmShared += km * multiplier;
      });

    // ~0.192 kg CO2 per solo km avoided for cars
    const co2Kg = Math.round(totalKmShared * 0.192);
    const fuelSavedInr = Math.round(totalKmShared * 6.5);
    const treesEq = Number((co2Kg / 21).toFixed(1));
    return { sharedTrips, totalKmShared: Math.round(totalKmShared), co2Kg, fuelSavedInr, treesEq };
  }

  window.CampusMatch = {
    haversineKm,
    timeToMinutes,
    formatTime12h,
    getDayOverlap,
    scoreMatch,
    findMatches,
    calculateFuelSplit,
    calculateCarbonStats
  };
})();

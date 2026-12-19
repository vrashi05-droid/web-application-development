/* CampusPool — Interactive Neighborhood & Campus Gate Coordinate Map (SVG, offline-ready) */
(function () {
  const { NEIGHBORHOODS, DESTINATIONS, getHoodById, getDestById } = window.CampusData;
  const { haversineKm, formatTime12h } = window.CampusMatch;

  // Bounding box around all neighborhoods + campus gates
  const MIN_LAT = 12.895;
  const MAX_LAT = 13.050;
  const MIN_LNG = 77.535;
  const MAX_LNG = 77.768;

  const WIDTH = 820;
  const HEIGHT = 500;
  const PAD = 38;

  function project(lat, lng) {
    const x = PAD + ((lng - MIN_LNG) / (MAX_LNG - MIN_LNG)) * (WIDTH - PAD * 2);
    const y = HEIGHT - PAD - ((lat - MIN_LAT) / (MAX_LAT - MIN_LAT)) * (HEIGHT - PAD * 2);
    return { x, y };
  }

  function renderMap({ container, rides, users, filterType, centerHoodId, selectedRideId, onSelectRide }) {
    const centerHood = getHoodById(centerHoodId);
    const centerPt = project(centerHood.lat, centerHood.lng);

    // Compute approximate SVG px per km horizontally
    const p1 = project(centerHood.lat, centerHood.lng);
    const p2 = project(centerHood.lat, centerHood.lng + 0.05);
    const kmBetween = haversineKm(centerHood.lat, centerHood.lng, centerHood.lat, centerHood.lng + 0.05);
    const pxPerKm = Math.abs(p2.x - p1.x) / kmBetween;
    const radiusPx = Math.max(40, pxPerKm * 5);

    const campusCenter = project(12.9602, 77.6010);

    const filteredRides = rides.filter(
      (r) => r.status === 'active' && (filterType === 'all' || r.type === filterType)
    );

    // Group pins by neighborhood so overlapping dots fan out neatly
    const hoodCounts = {};
    const pins = filteredRides.map((ride) => {
      const hood = getHoodById(ride.originId);
      const base = project(hood.lat, hood.lng);
      const idx = hoodCounts[ride.originId] || 0;
      hoodCounts[ride.originId] = idx + 1;
      const angle = (idx * 68) * (Math.PI / 180);
      const offsetR = idx === 0 ? 0 : 18 + Math.floor(idx / 5) * 12;
      return {
        ride,
        user: users.find((u) => u.id === ride.userId),
        x: base.x + Math.cos(angle) * offsetR,
        y: base.y + Math.sin(angle) * offsetR,
        hood,
        dest: getDestById(ride.destId)
      };
    });

    const selectedPin = pins.find((p) => p.ride.id === selectedRideId);

    // Subtle city road grid lines
    let gridSvg = '';
    for (let i = 1; i < 8; i++) {
      const gx = (WIDTH / 8) * i;
      gridSvg += `<line x1="${gx}" y1="0" x2="${gx}" y2="${HEIGHT}" stroke="#dce8e5" stroke-width="1" />`;
    }
    for (let j = 1; j < 6; j++) {
      const gy = (HEIGHT / 6) * j;
      gridSvg += `<line x1="0" y1="${gy}" x2="${WIDTH}" y2="${gy}" stroke="#dce8e5" stroke-width="1" />`;
    }

    // Arterial ring lines radiating gently to campus
    const roadSvg = NEIGHBORHOODS.map((n) => {
      const pt = project(n.lat, n.lng);
      return `<line x1="${pt.x}" y1="${pt.y}" x2="${campusCenter.x}" y2="${campusCenter.y}" stroke="#cfe0dc" stroke-width="1.5" stroke-dasharray="4 5" opacity="0.65" />`;
    }).join('');

    const neighborhoodLabels = NEIGHBORHOODS.map((n) => {
      const pt = project(n.lat, n.lng);
      const isFocus = n.id === centerHoodId;
      return `
        <g>
          <circle cx="${pt.x}" cy="${pt.y}" r="${isFocus ? 6 : 3.5}" fill="${isFocus ? '#0f766e' : '#94a3b8'}" opacity="0.6" />
          <text x="${pt.x}" y="${pt.y + 18}" text-anchor="middle" font-size="10.5" font-weight="${isFocus ? '800' : '600'}" fill="${isFocus ? '#0f766e' : '#526277'}">${n.name}</text>
        </g>
      `;
    }).join('');

    const destPins = DESTINATIONS.map((d) => {
      const pt = project(d.lat, d.lng);
      return `
        <g>
          <circle cx="${pt.x}" cy="${pt.y}" r="9" fill="#fee2e2" stroke="#dc2626" stroke-width="2" />
          <circle cx="${pt.x}" cy="${pt.y}" r="3" fill="#dc2626" />
        </g>
      `;
    }).join('');

    let activeRouteSvg = '';
    if (selectedPin) {
      const destPt = project(selectedPin.dest.lat, selectedPin.dest.lng);
      activeRouteSvg = `
        <line x1="${selectedPin.x}" y1="${selectedPin.y}" x2="${destPt.x}" y2="${destPt.y}"
          stroke="${selectedPin.ride.type === 'offer' ? '#0f766e' : '#0284c7'}"
          stroke-width="3.2" stroke-dasharray="7 5" stroke-linecap="round" />
      `;
    }

    const ridePinsSvg = pins.map((p) => {
      const isOffer = p.ride.type === 'offer';
      const isSelected = p.ride.id === selectedRideId;
      const fill = isOffer ? '#0f766e' : '#0284c7';
      return `
        <g class="map-pin" data-ride-pin="${p.ride.id}">
          ${isSelected ? `<circle cx="${p.x}" cy="${p.y}" r="18" fill="${fill}" opacity="0.22" />` : ''}
          <circle cx="${p.x}" cy="${p.y}" r="${isSelected ? 12 : 10}" fill="${fill}" stroke="#ffffff" stroke-width="2.5" />
          <text x="${p.x}" y="${p.y + 4}" text-anchor="middle" font-size="10" font-weight="800" fill="#ffffff">${isOffer ? 'D' : 'R'}</text>
          <title>${p.user?.name || 'Student'} • ${p.hood.name} → ${p.dest.name} (${formatTime12h(p.ride.departTime)})</title>
        </g>
      `;
    }).join('');

    container.innerHTML = `
      <svg viewBox="0 0 ${WIDTH} ${HEIGHT}" class="map-svg" role="img" aria-label="Interactive Campus Carpool Neighborhood Map">
        <defs>
          <radialGradient id="campusGlow" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stop-color="#dc2626" stop-opacity="0.16" />
            <stop offset="100%" stop-color="#dc2626" stop-opacity="0" />
          </radialGradient>
        </defs>
        <rect x="0" y="0" width="${WIDTH}" height="${HEIGHT}" fill="#eef5f3" />
        ${gridSvg}
        ${roadSvg}
        <!-- 5km Focus Pickup Radius -->
        <circle cx="${centerPt.x}" cy="${centerPt.y}" r="${radiusPx}" fill="#14b8a6" fill-opacity="0.09" stroke="#0f766e" stroke-width="1.6" stroke-dasharray="6 4" />
        <text x="${centerPt.x}" y="${Math.max(18, centerPt.y - radiusPx + 14)}" text-anchor="middle" font-size="10" font-weight="700" fill="#0f766e">5 km radius around ${centerHood.name}</text>
        <!-- Campus Hub Zone -->
        <circle cx="${campusCenter.x}" cy="${campusCenter.y}" r="42" fill="url(#campusGlow)" />
        <text x="${campusCenter.x}" y="${campusCenter.y - 20}" text-anchor="middle" font-size="11.5" font-weight="800" fill="#991b1b">CAMPUS</text>
        ${neighborhoodLabels}
        ${destPins}
        ${activeRouteSvg}
        ${ridePinsSvg}
      </svg>
    `;

    container.querySelectorAll('[data-ride-pin]').forEach((el) => {
      el.addEventListener('click', () => {
        onSelectRide(el.getAttribute('data-ride-pin'));
      });
    });
  }

  window.CampusMap = { renderMap };
})();

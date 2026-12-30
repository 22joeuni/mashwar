'use strict';
(function () {
  const $ = (id) => document.getElementById(id);
  const F1 = new Intl.NumberFormat('ar-EG', { maximumFractionDigits: 1 });
  const F0 = new Intl.NumberFormat('ar-EG', { maximumFractionDigits: 0 });

  /* ================= settings ================= */
  const KEY = 'mashwar.v1';
  const DEF = { price: 22.75, city: 10.2, highway: 13.5, mode: 'city', tank: 50, fuel: 50, speedAlerts: true };
  function loadJSON(k, d) { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch (e) { return d; } }
  function saveJSON(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
  let S = Object.assign({}, DEF, loadJSON(KEY, {}));
  function save() { saveJSON(KEY, S); }

  let dest = null, route = null, trip = null, startPos = null, wakeLock = null, watchId = null;

  /* ================= gauge (classic cluster) ================= */
  const CX = 150, CY = 150, R = 118, START = 205, SWEEP = 230;
  const NS = 'http://www.w3.org/2000/svg';
  function pt(f, r) {
    const a = (START - SWEEP * f) * Math.PI / 180;
    return [CX + r * Math.cos(a), CY - r * Math.sin(a)];
  }
  function arcPath(f0, f1, r) {
    const [x0, y0] = pt(f0, r), [x1, y1] = pt(f1, r);
    const large = (SWEEP * Math.abs(f1 - f0)) > 180 ? 1 : 0;
    return `M ${x0.toFixed(2)} ${y0.toFixed(2)} A ${r} ${r} 0 ${large} 1 ${x1.toFixed(2)} ${y1.toFixed(2)}`;
  }
  function el(name, attrs, parent) {
    const n = document.createElementNS(NS, name);
    for (const k in attrs) n.setAttribute(k, attrs[k]);
    if (parent) parent.appendChild(n);
    return n;
  }
  function buildGauge(svg, interactive, onChange) {
    svg.innerHTML = '';
    const defs = el('defs', {}, svg);
    const faceG = el('radialGradient', { id: 'faceG' + svg.id, cx: '50%', cy: '78%', r: '85%' }, defs);
    el('stop', { offset: '0%', 'stop-color': '#3a2a14' }, faceG);
    el('stop', { offset: '55%', 'stop-color': '#1b1408' }, faceG);
    el('stop', { offset: '100%', 'stop-color': '#0c0904' }, faceG);
    const chrome = el('linearGradient', { id: 'chrome' + svg.id, x1: '0%', y1: '0%', x2: '0%', y2: '100%' }, defs);
    el('stop', { offset: '0%', 'stop-color': '#f3f4f6' }, chrome);
    el('stop', { offset: '35%', 'stop-color': '#9ca3af' }, chrome);
    el('stop', { offset: '55%', 'stop-color': '#4b5563' }, chrome);
    el('stop', { offset: '80%', 'stop-color': '#d1d5db' }, chrome);
    el('stop', { offset: '100%', 'stop-color': '#6b7280' }, chrome);
    const glow = el('filter', { id: 'glow' + svg.id, x: '-30%', y: '-30%', width: '160%', height: '160%' }, defs);
    el('feGaussianBlur', { stdDeviation: '3.2', result: 'b' }, glow);
    const mg = el('feMerge', {}, glow);
    el('feMergeNode', { in: 'b' }, mg);
    el('feMergeNode', { in: 'SourceGraphic' }, mg);
    const glass = el('radialGradient', { id: 'glass' + svg.id, cx: '35%', cy: '20%', r: '70%' }, defs);
    el('stop', { offset: '0%', 'stop-color': '#ffffff', 'stop-opacity': '0.10' }, glass);
    el('stop', { offset: '60%', 'stop-color': '#ffffff', 'stop-opacity': '0' }, glass);

    const facePath = arcPath(0, 1, R + 26) + ' Z';
    el('path', { d: facePath, fill: `url(#faceG${svg.id})`, stroke: `url(#chrome${svg.id})`, 'stroke-width': 7, 'stroke-linejoin': 'round' }, svg);
    el('path', { d: arcPath(0, 1, R + 18), fill: 'none', stroke: '#000', 'stroke-opacity': '.55', 'stroke-width': 2 }, svg);
    el('path', { d: arcPath(0, 0.12, R), fill: 'none', stroke: '#b91c1c', 'stroke-width': 9 }, svg);
    for (let i = 0; i <= 16; i++) {
      const f = i / 16, major = i % 4 === 0;
      const [x1, y1] = pt(f, R - (major ? 16 : 9));
      const [x2, y2] = pt(f, R - 2);
      el('line', { x1, y1, x2, y2, stroke: major ? '#f5e7c8' : '#a89a7d', 'stroke-width': major ? 3 : 1.6, 'stroke-linecap': 'round', filter: `url(#glow${svg.id})` }, svg);
    }
    const eP = pt(0, R - 40), fP = pt(1, R - 40), hP = pt(0.5, R - 34);
    el('text', { x: eP[0], y: eP[1] + 6, 'text-anchor': 'middle', fill: '#f87171', 'font-size': 22, 'font-weight': 700, 'font-family': 'Georgia,serif', filter: `url(#glow${svg.id})` }, svg).textContent = 'E';
    el('text', { x: fP[0], y: fP[1] + 6, 'text-anchor': 'middle', fill: '#fbbf24', 'font-size': 22, 'font-weight': 700, 'font-family': 'Georgia,serif', filter: `url(#glow${svg.id})` }, svg).textContent = 'F';
    el('text', { x: hP[0], y: hP[1] + 5, 'text-anchor': 'middle', fill: '#d6c9ab', 'font-size': 15, 'font-family': 'Georgia,serif', opacity: '.8' }, svg).textContent = '½';

    const needle = el('g', {}, svg);
    const shape = el('polygon', { points: '0,0 0,0 0,0', fill: '#f97316', stroke: '#7c2d12', 'stroke-width': 1 }, needle);
    el('circle', { cx: CX, cy: CY, r: 15, fill: `url(#chrome${svg.id})`, stroke: '#374151', 'stroke-width': 1.5 }, svg);
    el('circle', { cx: CX, cy: CY, r: 6, fill: '#1f2937' }, svg);
    el('ellipse', { cx: CX - 34, cy: CY - 62, rx: 96, ry: 54, fill: `url(#glass${svg.id})` }, svg);

    function set(f) {
      const frac = Math.min(1, Math.max(0, f || 0));
      const a = (START - SWEEP * frac) * Math.PI / 180;
      const tx = CX + (R - 20) * Math.cos(a), ty = CY - (R - 20) * Math.sin(a);
      const p1x = CX + 7 * Math.cos(a + Math.PI / 2), p1y = CY - 7 * Math.sin(a + Math.PI / 2);
      const p2x = CX + 7 * Math.cos(a - Math.PI / 2), p2y = CY - 7 * Math.sin(a - Math.PI / 2);
      shape.setAttribute('points', `${p1x.toFixed(1)},${p1y.toFixed(1)} ${p2x.toFixed(1)},${p2y.toFixed(1)} ${tx.toFixed(1)},${ty.toFixed(1)}`);
      shape.setAttribute('fill', frac < 0.12 ? '#ef4444' : frac < 0.3 ? '#f59e0b' : '#fb923c');
      svg.setAttribute('aria-valuenow', String(Math.round(frac * 100)));
    }
    set(0);

    if (interactive) {
      let dragging = false;
      const toFrac = (ev) => {
        const r = svg.getBoundingClientRect();
        const x = (ev.clientX - r.left) / r.width * 300;
        const y = (ev.clientY - r.top) / r.height * 176;
        let deg = Math.atan2(CY - y, x - CX) * 180 / Math.PI;
        if (deg < -155) deg += 360;
        let f = (START - deg) / SWEEP;
        if (y > CY && f > 0.5) f = (x > CX) ? 1 : 0;
        return Math.min(1, Math.max(0, f));
      };
      svg.addEventListener('pointerdown', (ev) => {
        dragging = true;
        try { svg.setPointerCapture(ev.pointerId); } catch (e) {}
        onChange(toFrac(ev));
      });
      svg.addEventListener('pointermove', (ev) => { if (dragging) { ev.preventDefault(); onChange(toFrac(ev)); } });
      const end = (ev) => { dragging = false; try { svg.releasePointerCapture(ev.pointerId); } catch (e) {} };
      svg.addEventListener('pointerup', end);
      svg.addEventListener('pointercancel', end);
    }
    return { set };
  }

  const setupGauge = buildGauge($('setupGauge'), true, (f) => setFuel(Math.round(f * S.tank * 2) / 2));
  const tripGauge = buildGauge($('tripGauge'), false, () => {});

  /* ================= fuel level ================= */
  function setFuel(l) {
    S.fuel = Math.min(S.tank, Math.max(0, l));
    save();
    renderFuel();
  }
  function renderFuel() {
    const frac = S.tank ? S.fuel / S.tank : 0;
    setupGauge.set(frac);
    $('setupFuelNum').textContent = F1.format(S.fuel);
    $('setupFuelPct').textContent = `${F0.format(frac * 100)}٪ من تانك ${F0.format(S.tank)} لتر · ${F0.format(S.fuel * S.price)} ج.م`;
  }

  /* ================= inputs ================= */
  function bindNumber(id, key, min) {
    const inp = $(id);
    inp.value = S[key];
    const apply = () => {
      const v = parseFloat(inp.value);
      if (isFinite(v) && v >= min) {
        S[key] = v;
        if (key === 'tank' && S.fuel > S.tank) S.fuel = S.tank;
        save(); renderFuel();
        if (route) renderRoute();
      } else inp.value = S[key];
    };
    inp.addEventListener('change', apply);
    inp.addEventListener('blur', apply);
  }
  bindNumber('price', 'price', 0.01);
  bindNumber('city', 'city', 0.5);
  bindNumber('highway', 'highway', 0.5);
  bindNumber('tank', 'tank', 5);

  document.querySelectorAll('.mode-switch .chip').forEach((b) => {
    b.addEventListener('click', () => {
      S.mode = b.dataset.mode; save();
      document.querySelectorAll('.mode-switch .chip').forEach((x) => x.classList.toggle('active', x === b));
      if (route) renderRoute();
    });
  });
  document.querySelectorAll('.qbtn').forEach((b) => {
    b.addEventListener('click', () => setFuel(parseFloat(b.dataset.frac) * S.tank));
  });
  $('addMoneyBtn').addEventListener('click', () => {
    const amount = parseFloat($('addMoney').value);
    const note = $('moneyNote');
    note.hidden = false;
    if (!isFinite(amount) || amount <= 0) { note.textContent = 'اكتب المبلغ بالجنيه الأول.'; return; }
    if (S.fuel >= S.tank - 0.01) { note.textContent = 'التانك مليان خلاص.'; return; }
    const litres = amount / S.price, before = S.fuel;
    setFuel(S.fuel + litres);
    note.textContent = `زوّدت ${F1.format(S.fuel - before)} لتر (${F0.format(amount)} ج ÷ ${F1.format(S.price)} ج للتر)`;
    $('addMoney').value = '';
  });

  /* ================= quick picks ================= */
  function renderQuick() {
    const build = (host, list) => {
      host.innerHTML = '';
      list.forEach((p) => {
        const b = document.createElement('button');
        b.type = 'button'; b.className = 'qp'; b.textContent = p.n;
        b.addEventListener('click', () => choose({ name: p.n, label: p.n, lat: p.lat, lon: p.lon }));
        host.appendChild(b);
      });
    };
    build($('qpFayoum'), (window.PLACES || {}).fayoum || []);
    build($('qpOctober'), (window.PLACES || {}).october || []);
  }

  /* ================= search ================= */
  const cache = loadJSON('mashwar.cache', {});
  let lastReq = 0, seq = 0, timer = null;
  async function throttle() {
    const wait = 1100 - (Date.now() - lastReq);
    if (wait > 0) await new Promise((r) => setTimeout(r, wait));
    lastReq = Date.now();
  }
  async function nominatim(q) {
    await throttle();
    const u = 'https://nominatim.openstreetmap.org/search?format=jsonv2&limit=6&countrycodes=eg&accept-language=ar,en&q=' + encodeURIComponent(q);
    const r = await fetch(u, { headers: { Accept: 'application/json' } });
    if (!r.ok) throw new Error('nominatim ' + r.status);
    return (await r.json()).map((it) => ({
      name: it.name || (it.display_name || '').split(',')[0],
      label: it.display_name || it.name,
      lat: parseFloat(it.lat), lon: parseFloat(it.lon)
    }));
  }
  async function photon(q) {
    const r = await fetch('https://photon.komoot.io/api/?q=' + encodeURIComponent(q) + '&limit=8&lat=26.8&lon=30.8');
    if (!r.ok) throw new Error('photon ' + r.status);
    const j = await r.json();
    return (j.features || []).filter((f) => (f.properties.countrycode || '').toUpperCase() === 'EG').slice(0, 6).map((f) => {
      const p = f.properties, c = f.geometry.coordinates;
      return { name: p.name || p.street || p.city, label: [p.name, p.city, p.state, p.country].filter(Boolean).join(', '), lat: c[1], lon: c[0] };
    });
  }
  async function search(q) {
    if (cache[q]) return cache[q];
    let out = [];
    try { out = await nominatim(q); } catch (e) {}
    if (!out.length) { try { out = await photon(q); } catch (e) {} }
    cache[q] = out;
    const keys = Object.keys(cache).slice(-60); const o = {}; keys.forEach((k) => o[k] = cache[k]);
    saveJSON('mashwar.cache', o);
    return out;
  }
  const qEl = $('q'), sugEl = $('suggest'), noteEl = $('searchNote');
  function note(t) { noteEl.hidden = !t; noteEl.textContent = t || ''; }

  qEl.addEventListener('input', () => {
    const v = qEl.value.trim();
    $('clearQ').hidden = !v;
    clearTimeout(timer);
    if (v.length < 3) { sugEl.hidden = true; return; }
    timer = setTimeout(async () => {
      const my = ++seq;
      sugEl.hidden = false;
      sugEl.innerHTML = '<li><span class="s-ico">⏳</span><div>ببحث…</div></li>';
      let list = [];
      try { list = await search(v); } catch (e) {}
      if (my !== seq) return;
      if (!list.length) { sugEl.innerHTML = '<li><span class="s-ico">🤷</span><div>مفيش نتايج. جرّب اسم تاني.</div></li>'; return; }
      sugEl.innerHTML = '';
      list.forEach((it) => {
        const li = document.createElement('li');
        li.setAttribute('role', 'option');
        li.innerHTML = '<span class="s-ico">📍</span><div><div class="s-name"></div><div class="s-rest"></div></div>';
        li.querySelector('.s-name').textContent = it.name;
        li.querySelector('.s-rest').textContent = (it.label || '').replace(it.name, '').replace(/^,\s*/, '');
        li.addEventListener('click', () => choose(it));
        sugEl.appendChild(li);
      });
    }, 500);
  });
  $('clearQ').addEventListener('click', () => { qEl.value = ''; $('clearQ').hidden = true; sugEl.hidden = true; });

  function choose(it) {
    dest = it;
    sugEl.hidden = true;
    qEl.value = it.name;
    $('destName').textContent = it.label || it.name;
    $('routeCard').hidden = false;
    computeRoute();
  }

  /* ================= geo ================= */
  function geoOnce() {
    if (window.__FAKE_GEO__ && window.__FAKE_GEO__.once) return window.__FAKE_GEO__.once();
    return new Promise((res, rej) => {
      if (!navigator.geolocation) return rej(new Error('no geolocation'));
      navigator.geolocation.getCurrentPosition((p) => res({ lat: p.coords.latitude, lon: p.coords.longitude, speed: p.coords.speed }),
        rej, { enableHighAccuracy: true, timeout: 25000, maximumAge: 5000 });
    });
  }
  function geoWatch(cb, err) {
    if (window.__FAKE_GEO__ && window.__FAKE_GEO__.watch) return window.__FAKE_GEO__.watch(cb, err);
    return navigator.geolocation.watchPosition((p) => cb({ lat: p.coords.latitude, lon: p.coords.longitude, speed: p.coords.speed, acc: p.coords.accuracy }),
      err, { enableHighAccuracy: true, maximumAge: 2000, timeout: 30000 });
  }

  /* ================= route ================= */
  function hav(a, b) {
    const R2 = 6371000, t = Math.PI / 180;
    const dLat = (b.lat - a.lat) * t, dLon = (b.lon - a.lon) * t;
    const s = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * t) * Math.cos(b.lat * t) * Math.sin(dLon / 2) ** 2;
    return 2 * R2 * Math.asin(Math.sqrt(s));
  }
  function buildRoute(coords, distance, duration) {
    const pts = coords.map((c) => ({ lat: c[1], lon: c[0] }));
    const cum = [0];
    for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + hav(pts[i - 1], pts[i]));
    return { pts, cum, total: distance, duration };
  }

  async function computeRoute() {
    note('بحدد موقعك…');
    $('startWrap').hidden = true;
    $('distKm').textContent = '…';
    try { startPos = await geoOnce(); }
    catch (e) { note('مش قادر أحدد موقعك. اتأكد إن الـ GPS شغال وإن سماح الموقع مفتوح.'); $('distKm').textContent = '—'; return; }
    note('بحسب الطريق…');
    const u = `https://router.project-osrm.org/route/v1/driving/${startPos.lon},${startPos.lat};${dest.lon},${dest.lat}?overview=full&geometries=geojson&alternatives=false&steps=false`;
    try {
      const r = await fetch(u);
      if (!r.ok) throw new Error('osrm ' + r.status);
      const j = await r.json();
      if (j.code !== 'Ok' || !j.routes || !j.routes.length) throw new Error('no route');
      route = buildRoute(j.routes[0].geometry.coordinates, j.routes[0].distance, j.routes[0].duration);
      note(''); renderRoute(); $('startWrap').hidden = false;
      drawRouteOnSetupMap();
    } catch (e) {
      note('مش عارف أحسب الطريق دلوقتي. جرّب تاني بعد شوية.');
      $('distKm').textContent = '—';
    }
  }
  function consumption() { return S.mode === 'highway' ? S.highway : S.city; }
  function renderRoute() {
    if (!route) return;
    const km = route.total / 1000;
    $('distKm').textContent = F0.format(km);
    const mins = Math.round(route.duration / 60);
    $('driveTime').textContent = mins >= 60 ? `${F0.format(Math.floor(mins / 60))} س ${F0.format(mins % 60)} د` : `${F0.format(mins)} دقيقة`;
    document.querySelectorAll('.mode-switch .chip').forEach((x) => x.classList.toggle('active', x.dataset.mode === S.mode));
    const kmpl = consumption(), litres = km / kmpl;
    $('fuelModeName').textContent = S.mode === 'highway' ? 'طريق سريع' : 'داخل المدينة';
    $('litres').textContent = F1.format(litres);
    $('cost').textContent = F0.format(litres * S.price);
    const other = S.mode === 'highway' ? S.city : S.highway;
    $('fuelAlt').textContent = `لو ${S.mode === 'highway' ? 'داخل المدينة' : 'طريق سريع'}: ${F1.format(km / other)} لتر ≈ ${F0.format(km / other * S.price)} ج.م`;
    const w = $('fuelWarn');
    w.hidden = false;
    if (litres > S.fuel + 0.05) w.textContent = `⚠️ اللي في التانك (${F1.format(S.fuel)} لتر) مش كفاية للمشوار ده.`;
    else w.textContent = `هيتبقى في التانك ${F1.format(S.fuel - litres)} لتر بعد المشوار.`;
  }

  /* ================= maps ================= */
  let setupMap = null, tripMap = null, setupRouteLine = null, tripRouteLine = null, meMarker = null;
  let setupRadarLayer = null, tripRadarLayer = null, addMode = false;
  function tileLayer() {
    return L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '© OpenStreetMap' });
  }
  function initSetupMap() {
    if (setupMap || typeof L === 'undefined') return;
    setupMap = L.map('setupMap', { zoomControl: false, scrollWheelZoom: false }).setView([29.6, 30.8], 8);
    tileLayer().addTo(setupMap);
    setupRadarLayer = L.layerGroup().addTo(setupMap);
    renderRadarMarkers();
    setupMap.on('click', (e) => {
      if (!addMode) return;
      addRadar(e.latlng.lat, e.latlng.lon, 'رادار (ضفته أنا)');
      addMode = false;
      $('addRadarBtn').textContent = '+ ضيف رادار';
    });
    setTimeout(() => setupMap.invalidateSize(), 300);
  }
  function drawRouteOnSetupMap() {
    initSetupMap();
    if (!setupMap || !route) return;
    if (setupRouteLine) setupMap.removeLayer(setupRouteLine);
    const latlngs = route.pts.map((p) => [p.lat, p.lon]);
    setupRouteLine = L.polyline(latlngs, { color: '#38bdf8', weight: 4 }).addTo(setupMap);
    setupMap.fitBounds(setupRouteLine.getBounds(), { padding: [24, 24] });
  }
  function radarList() {
    const del = loadJSON('mashwar.radarDel', []);
    const pre = (window.RADARS || []).filter((r) => !del.includes(r.id)).map((r) => Object.assign({ pre: true }, r));
    const mine = loadJSON('mashwar.radars', []);
    return pre.concat(mine);
  }
  function radarPopup(r) {
    const d = document.createElement('div');
    d.className = 'rpop';
    const t = document.createElement('b'); t.textContent = r.label || 'رادار'; d.appendChild(t);
    const s = document.createElement('div'); s.className = 'rsub';
    s.textContent = r.pre ? `متبلّغ عنه — ${r.date || ''}${r.dir ? ' · اتجاه: ' + r.dir : ''}` : 'ضفته أنت';
    d.appendChild(s);
    if (r.note) {
      const nt = document.createElement('div'); nt.className = 'rsub'; nt.textContent = r.note; d.appendChild(nt);
    }
    if (r.source) {
      const src = document.createElement('div'); src.className = 'rsub'; src.textContent = 'المصدر: ' + r.source; d.appendChild(src);
    }
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'rdel'; b.textContent = 'امسح الرادار';
    b.onclick = () => { delRadar(r); };
    d.appendChild(b);
    return d;
  }
  function renderRadarMarkers() {
    const draw = (layer) => {
      if (!layer) return;
      layer.clearLayers();
      radarList().forEach((r) => {
        L.circleMarker([r.lat, r.lon], { radius: 7, color: '#fff', weight: 2, fillColor: '#ef4444', fillOpacity: 1 })
          .bindPopup(radarPopup(r)).addTo(layer);
      });
    };
    draw(setupRadarLayer); draw(tripRadarLayer);
  }
  function addRadar(lat, lon, label) {
    const list = loadJSON('mashwar.radars', []);
    list.push({ id: 'u' + Date.now(), label, lat: +lat.toFixed(6), lon: +lon.toFixed(6), date: new Date().toISOString().slice(0, 10) });
    saveJSON('mashwar.radars', list);
    renderRadarMarkers();
  }
  function delRadar(r) {
    if (r.pre) {
      const del = loadJSON('mashwar.radarDel', []);
      del.push(r.id); saveJSON('mashwar.radarDel', del);
    } else {
      saveJSON('mashwar.radars', loadJSON('mashwar.radars', []).filter((x) => x.id !== r.id));
    }
    renderRadarMarkers();
  }
  $('addRadarBtn').addEventListener('click', () => {
    addMode = !addMode;
    $('addRadarBtn').textContent = addMode ? 'دوس على الخريطة…' : '+ ضيف رادار';
  });

  /* ================= voice ================= */
  function pickVoice() {
    const vs = (window.speechSynthesis && speechSynthesis.getVoices()) || [];
    return vs.find((v) => /^ar[-_]EG/i.test(v.lang)) || vs.find((v) => /^ar/i.test(v.lang)) || null;
  }
  function speak(text) {
    if (!text) return;
    (window.__announcements = window.__announcements || []).push(text);
    try {
      if (!('speechSynthesis' in window)) return;
      const u = new SpeechSynthesisUtterance(text);
      u.lang = 'ar-EG'; u.rate = 0.95; u.pitch = 1;
      const v = pickVoice(); if (v) u.voice = v;
      window.speechSynthesis.cancel();
      window.speechSynthesis.speak(u);
    } catch (e) {}
  }
  if ('speechSynthesis' in window) speechSynthesis.onvoiceschanged = () => pickVoice();

  /* ================= trip ================= */
  function projectToRoute(lat, lon, rt, hint) {
    const span = 700, n = rt.pts.length - 1;
    const i0 = Math.max(0, hint - span), i1 = Math.min(n, hint + span);
    const lat0 = lat * Math.PI / 180, kx = 111320 * Math.cos(lat0), ky = 110540;
    let best = null;
    for (let i = i0; i < i1; i++) {
      const a = rt.pts[i], b = rt.pts[i + 1];
      const ax = (a.lon - lon) * kx, ay = (a.lat - lat) * ky;
      const bx = (b.lon - lon) * kx, by = (b.lat - lat) * ky;
      const dx = bx - ax, dy = by - ay, len2 = dx * dx + dy * dy;
      let t = len2 ? -(ax * dx + ay * dy) / len2 : 0;
      t = Math.max(0, Math.min(1, t));
      const off = Math.hypot(ax + t * dx, ay + t * dy);
      if (!best || off < best.off) best = { off, along: rt.cum[i] + t * (rt.cum[i + 1] - rt.cum[i]), idx: i };
    }
    return best || { off: 1e9, along: 0, idx: hint };
  }

  function startTrip() {
    if (!route) return;
    trip = { startFuel: S.fuel, covered: 0, nextMark: 10, hint: 0, kmpl: consumption(), total: route.total, startedAt: Date.now(), lastPos: null, speed: 0, warned: new Set(), over100: false, over120: false, radarWarned: new Set() };
    $('setup').hidden = true; $('summary').hidden = true; $('trip').hidden = false;
    $('tripDest').textContent = dest ? dest.name : '';
    $('gpsDot').className = 'gps-dot'; $('gpsDot').textContent = 'GPS';
    $('speedAlertBtn').className = 'toggle' + (S.speedAlerts ? '' : ' off');
    $('speedAlertBtn').textContent = 'تنبيه السرعة: ' + (S.speedAlerts ? 'شغال' : 'مقفول');
    updateTripUI();
    initTripMap();
    requestWakeLock();
    const need = route.total / 1000 / trip.kmpl;
    if (need > trip.startFuel + 0.05) {
      const shortL = need - trip.startFuel;
      const shortKm = shortL * trip.kmpl;
      const el = $('fuelAlert');
      el.hidden = false;
      el.textContent = `البنزين مش هيكفي، هتحتاج تفول — ناقص ${F1.format(shortL)} لتر (حوالي ${F0.format(shortKm)} كم)`;
      speak('البنزين مش هيكفي، هتحتاج تفول');
    } else {
      $('fuelAlert').hidden = true;
    }
    speak(`يلا بينا، المشوار ${F0.format(route.total / 1000)} كيلو`);
    watchId = geoWatch(handlePos, handleGeoErr);
    window.__trip = trip;
  }

  function initTripMap() {
    if (typeof L === 'undefined') return;
    if (!tripMap) {
      tripMap = L.map('tripMap', { zoomControl: false, attributionControl: true }).setView([29.6, 30.8], 12);
      tileLayer().addTo(tripMap);
      tripRadarLayer = L.layerGroup().addTo(tripMap);
      tripRouteLine = L.polyline(route.pts.map((p) => [p.lat, p.lon]), { color: '#38bdf8', weight: 4 }).addTo(tripMap);
      meMarker = L.circleMarker([route.pts[0].lat, route.pts[0].lon], { radius: 9, color: '#fff', weight: 3, fillColor: '#38bdf8', fillOpacity: 1 }).addTo(tripMap);
      renderRadarMarkers();
    } else {
      if (tripRouteLine) tripMap.removeLayer(tripRouteLine);
      tripRouteLine = L.polyline(route.pts.map((p) => [p.lat, p.lon]), { color: '#38bdf8', weight: 4 }).addTo(tripMap);
    }
    setTimeout(() => tripMap.invalidateSize(), 300);
    if (startPos) { tripMap.setView([startPos.lat, startPos.lon], 14); if (meMarker) meMarker.setLatLng([startPos.lat, startPos.lon]); }
  }

  function handleGeoErr() { $('gpsDot').className = 'gps-dot'; $('gpsDot').textContent = 'GPS واقف'; }

  function handlePos(p) {
    if (!trip || !route) return;
    const now = Date.now();
    let sp = (typeof p.speed === 'number' && isFinite(p.speed) && p.speed >= 0) ? p.speed * 3.6 : null;
    if (sp === null && trip.lastPos) {
      const dt = (now - trip.lastPos.t) / 1000;
      if (dt > 0.5) sp = (hav(trip.lastPos, p) / dt) * 3.6;
    }
    if (sp !== null && sp < 300) trip.speed = trip.speed ? trip.speed * 0.6 + sp * 0.4 : sp;
    trip.lastPos = { lat: p.lat, lon: p.lon, t: now };

    const pr = projectToRoute(p.lat, p.lon, route, trip.hint);
    if (pr.off > 3000) {
      $('gpsDot').className = 'gps-dot'; $('gpsDot').textContent = 'بعيد عن المسار';
    } else {
      $('gpsDot').className = 'gps-dot ok'; $('gpsDot').textContent = 'GPS شغال';
      trip.hint = pr.idx;
      if (pr.along > trip.covered) trip.covered = pr.along;
    }
    // shortage while driving: remaining fuel vs remaining distance
    const needNow = Math.max(0, trip.total / 1000 - trip.covered / 1000) / trip.kmpl;
    if (needNow > fuelLeft() + 0.05) {
      const el = $('fuelAlert');
      el.hidden = false;
      el.textContent = `البنزين مش هيكفي، هتحتاج تفول — ناقص ${F1.format(needNow - fuelLeft())} لتر`;
      if (!trip.shortWarnAt || trip.covered / 1000 - trip.shortWarnAt >= 15) {
        trip.shortWarnAt = trip.covered / 1000;
        speak('البنزين مش هيكفي، هتحتاج تفول');
      }
    }
    if (meMarker) meMarker.setLatLng([p.lat, p.lon]);
    if (tripMap && pr.off < 3000) tripMap.panTo([p.lat, p.lon], { animate: false });
    updateTripUI();
    maybeAnnounce();
    checkRadars(p.lat, p.lon);
    checkSpeed();
  }

  function fuelLeft() {
    if (!trip) return S.fuel;
    return Math.max(0, trip.startFuel - (trip.covered / 1000) / trip.kmpl);
  }
  function updateTripUI() {
    const kmC = trip.covered / 1000, kmR = Math.max(0, trip.total / 1000 - kmC);
    $('speedNow').textContent = F0.format(trip.speed || 0);
    $('remainKm').textContent = F0.format(kmR);
    $('coveredKm').textContent = F0.format(kmC);
    const secs = (Date.now() - trip.startedAt) / 1000;
    $('avgSpeed').textContent = secs < 120 ? '—' : F0.format(kmC / (secs / 3600));
    $('barFill').style.width = Math.min(100, (trip.covered / trip.total) * 100) + '%';
    const left = fuelLeft();
    $('tankLeft').textContent = F1.format(left);
    $('tankPct').textContent = `${F0.format(S.tank ? left / S.tank * 100 : 0)}٪ من تانك ${F0.format(S.tank)} لتر · ${F0.format(left * S.price)} ج.م`;
    tripGauge.set(S.tank ? left / S.tank : 0);
    $('nextCall').textContent = kmR <= 0 ? 'وصلت! 🎉' : `هقولك عند ${F0.format(trip.nextMark)} كم`;
  }
  function maybeAnnounce() {
    const km = trip.covered / 1000, mark = Math.floor(km / 10) * 10;
    if (mark >= 10 && mark >= trip.nextMark) {
      speak(`عدّيت ${F0.format(mark)} كيلو، فاضل ${F0.format(Math.max(0, Math.round(trip.total / 1000 - km)))}`);
      trip.nextMark = mark + 10;
      updateTripUI();
    }
  }
  function checkRadars(lat, lon) {
    radarList().forEach((r) => {
      const d = hav({ lat, lon }, r);
      if (d < 500 && !trip.radarWarned.has(r.id)) {
        trip.radarWarned.add(r.id);
        speak('رادار متبلّغ عنه قدامك');
      } else if (d > 800 && trip.radarWarned.has(r.id)) {
        trip.radarWarned.delete(r.id);
      }
    });
  }
  function checkSpeed() {
    if (!S.speedAlerts) return;
    const v = trip.speed;
    if (v >= 120 && !trip.over120) { trip.over120 = true; speak('هدّي يا نشار'); }
    if (v < 115) trip.over120 = false;
    if (v >= 100 && !trip.over100) { trip.over100 = true; speak('وصلت ١٠٠، خلي بالك'); }
    if (v < 95) trip.over100 = false;
  }

  function stopTrip() {
    if (!trip) return;
    if (watchId != null) {
      try {
        if (window.__FAKE_GEO__ && window.__FAKE_GEO__.clear) window.__FAKE_GEO__.clear(watchId);
        else navigator.geolocation.clearWatch(watchId);
      } catch (e) {}
      watchId = null;
    }
    const km = trip.covered / 1000, used = km / trip.kmpl, left = fuelLeft();
    S.fuel = Math.round(left * 10) / 10; save();
    if (km > 0.3) {
      const log = loadJSON('mashwar.log', []);
      log.unshift({ ts: Date.now(), to: dest ? dest.name : '—', km: +km.toFixed(1), litres: +used.toFixed(1), cost: Math.round(used * S.price) });
      saveJSON('mashwar.log', log.slice(0, 50));
      renderLog();
    }
    $('sumKm').textContent = F0.format(km);
    $('sumL').textContent = F1.format(used);
    $('sumCost').textContent = F0.format(used * S.price);
    $('sumLeft').textContent = `فاضل في التانك ${F1.format(S.fuel)} لتر`;
    $('trip').hidden = true; $('summary').hidden = false;
    releaseWakeLock(); trip = null; renderFuel();
  }

  function renderLog() {
    const log = loadJSON('mashwar.log', []);
    $('logCount').textContent = F0.format(log.length);
    const ul = $('logList');
    ul.innerHTML = '';
    if (!log.length) { ul.innerHTML = '<li class="empty">لسه مفيش مشاوير مسجلة.</li>'; return; }
    const df = new Intl.DateTimeFormat('ar-EG', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
    log.forEach((t) => {
      const li = document.createElement('li');
      const l1 = document.createElement('div'); l1.className = 'l1';
      const a = document.createElement('span'); a.textContent = t.to;
      const b = document.createElement('span'); b.textContent = `${F0.format(t.km)} كم`;
      l1.append(a, b);
      const l2 = document.createElement('div'); l2.className = 'l2';
      l2.textContent = `${df.format(new Date(t.ts))} · ${F1.format(t.litres)} لتر · ${F0.format(t.cost)} ج.م`;
      li.append(l1, l2);
      ul.appendChild(li);
    });
  }

  async function requestWakeLock() {
    try {
      if ('wakeLock' in navigator) {
        wakeLock = await navigator.wakeLock.request('screen');
        wakeLock.addEventListener('release', () => { wakeLock = null; });
        document.querySelector('#trip .foot').textContent = 'الشاشة مش هتقفل طول الرحلة ✅ · الصوت محتاج الصفحة مفتوحة.';
      }
    } catch (e) {}
  }
  function releaseWakeLock() { try { if (wakeLock) { wakeLock.release(); wakeLock = null; } } catch (e) {} }
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && trip) requestWakeLock(); });

  /* ================= wiring ================= */
  $('startBtn').addEventListener('click', startTrip);
  $('stopBtn').addEventListener('click', stopTrip);
  $('backBtn').addEventListener('click', () => {
    $('summary').hidden = true; $('setup').hidden = false; $('trip').hidden = true;
    dest = null; route = null; qEl.value = ''; $('clearQ').hidden = true;
    $('routeCard').hidden = true; $('startWrap').hidden = true;
    if (setupMap && setupRouteLine) { setupMap.removeLayer(setupRouteLine); setupRouteLine = null; }
  });
  $('addRadarHere').addEventListener('click', () => {
    const p = trip && trip.lastPos ? trip.lastPos : null;
    if (!p) { speak('لسه مفيش قراية جي بي إس'); return; }
    addRadar(p.lat, p.lon, 'رادار (ضفته أنا)');
    $('addRadarHere').textContent = 'اتسجل ✓';
    setTimeout(() => { $('addRadarHere').textContent = '+ سجّل رادار في مكاني ده'; }, 2500);
  });
  $('testVoice').addEventListener('click', () => speak('الصوت شغال تمام. عدّيت ٢٠ كيلو، فاضل ١٦٤'));
  $('speedAlertBtn').addEventListener('click', () => {
    S.speedAlerts = !S.speedAlerts; save();
    $('speedAlertBtn').className = 'toggle' + (S.speedAlerts ? '' : ' off');
    $('speedAlertBtn').textContent = 'تنبيه السرعة: ' + (S.speedAlerts ? 'شغال' : 'مقفول');
  });

  renderFuel(); renderQuick(); renderLog();
  document.querySelectorAll('.mode-switch .chip').forEach((x) => x.classList.toggle('active', x.dataset.mode === S.mode));
  initSetupMap();


  if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
  }

  window.__app = {
    get state() { return { S, dest, route: route && { total: route.total, duration: route.duration, pts: route.pts.length }, trip, radars: radarList(), log: loadJSON('mashwar.log', []) }; },
    startTrip, stopTrip, setFuel, speak, choose, addRadar, renderRadarMarkers
  };
})();

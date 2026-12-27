/* 3D-Ansicht: Feld, Kisten, Roboter, Kamerabilder, Massband. Zeichnet nur, rechnet nichts. */
class Ansicht {
  constructor(canvas) {
    this.canvas = canvas; this.neu = true;
    const r = this.r = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    r.setPixelRatio(Math.min(devicePixelRatio || 1, 2)); r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFSoftShadowMap; r.shadowMap.autoUpdate = false;
    r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 0.95; r.autoClear = false;
    const s = this.s = new THREE.Scene(); s.background = new THREE.Color(0xdfe4ea);
    this.cam = new THREE.PerspectiveCamera(42, 1, 0.1, 200); this.cam.position.set(7, 16.5, -21);
    this.ctl = new OrbitControls(this.cam, canvas); Object.assign(this.ctl, { enableDamping: true, dampingFactor: 0.12, maxPolarAngle: 1.55, minDistance: 1.2, maxDistance: 60, zoomToCursor: true });
    this.ctl.target.set(0, 0, 0); this.ctl.addEventListener('change', () => { this.neu = true; });
    s.add(new THREE.HemisphereLight(0xffffff, 0x8b8f96, 1.25));
    const l = this.licht = new THREE.DirectionalLight(0xfff6e8, 2.0); l.position.set(-9, 22, -8); l.castShadow = true; l.shadow.mapSize.set(2048, 2048);
    Object.assign(l.shadow.camera, { left: -14, right: 14, top: 14, bottom: -14, near: 1, far: 50 }); l.shadow.bias = -0.0004; l.shadow.normalBias = 0.02; s.add(l);
    const l2 = new THREE.DirectionalLight(0xdfe9ff, 0.7); l2.position.set(10, 10, 14); s.add(l2);
    this.stoff = {}; this.feld = new THREE.Group(); s.add(this.feld); this._feld();
    this.kisten = []; this.karten = new THREE.Group(); s.add(this.karten);
    this.kamera = [0, 1].map(() => new THREE.PerspectiveCamera(102, 648 / 1152, 0.05, 80));
    this.fenster = [null, null]; // Rechtecke der Kamerabilder in CSS-Pixeln
    this.band = new THREE.Group(); s.add(this.band); this.bandPunkte = [];
    this.strahl = new THREE.Raycaster();
  }
  m(farbe, opt = {}) { const k = farbe + JSON.stringify(opt); return this.stoff[k] ??= new THREE.MeshStandardMaterial({ color: farbe, roughness: 0.55, metalness: 0, ...opt }); }
  // ---------- Feld ----------
  _quader(g, farbe, x, y, h, lx, ly, lh, opt) { // Feld-mm, Mitte x,y, Unterkante h
    const b = new THREE.Mesh(new THREE.BoxGeometry(lx * S, lh * S, ly * S), typeof farbe === 'object' ? farbe : this.m(farbe, opt)), p = zuWelt(x, y, h + lh / 2);
    b.position.set(p.x, p.y, p.z); g.add(b); return b;
  }
  _feld() {
    const F = FELD, g = this.feld;
    const boden = new THREE.Mesh(new THREE.CircleGeometry(60, 48), this.m(0x8d9299, { roughness: 1 })); boden.rotation.x = -Math.PI / 2; boden.position.y = -0.03; boden.receiveShadow = true; g.add(boden);
    this.matte = new THREE.Mesh(new THREE.PlaneGeometry(F.breite * S, F.laenge * S), new THREE.MeshStandardMaterial({ map: matteTextur(this.r), roughness: 0.85 }));
    this.matte.rotation.x = -Math.PI / 2; this.matte.receiveShadow = true; g.add(this.matte);
    const fest = new THREE.Group(), d = F.bande.dicke, H = F.bande.hoehe, weiss = [0xf4f4f1, { roughness: 0.7 }];
    this._quader(fest, weiss[0], -d / 2, F.laenge / 2, 0, d, F.laenge + 2 * d, H, weiss[1]); this._quader(fest, weiss[0], F.breite + d / 2, F.laenge / 2, 0, d, F.laenge + 2 * d, H, weiss[1]);
    this._quader(fest, weiss[0], F.breite / 2, -d / 2, 0, F.breite, d, H, weiss[1]); this._quader(fest, weiss[0], F.breite / 2, F.laenge + d / 2, 0, F.breite, d, H, weiss[1]);
    const w = F.werkbank, ym = (w.y0 + w.y1) / 2; this._quader(fest, 0x2e3033, w.x, ym, w.hoehe - 15, w.laenge, 120, 15);
    for (const x of [-352.5, 0, 352.5]) for (const y of [w.y0 + 7.5, w.y1 - 7.5]) this._quader(fest, 0x2e3033, w.x + x, y, 0, 15, 15, 30);
    for (const k of verschmelzen(fest)) { k.castShadow = k.receiveShadow = true; g.add(k); }
    this.regale = new THREE.Group(); g.add(this.regale); this.regalFarbe('grau');
  }
  regalFarbe(art) {
    this.regale.clear(); const F = FELD, r = F.regal, tmp = new THREE.Group(), off = art === 'offiziell', k = off ? 0x202225 : 0x5c6064, f = 0xce4a4a;
    F.reihen.forEach(x => {
      for (let n = 0; n < 4; n++) {
        const y = r.y0 + r.pfosten / 2 + n * r.teilung;
        for (const s of [-1, 1]) this._quader(tmp, k, x + s * 52.5, y, 0, 15, 15, 315);
        for (const h of [0, 120, 210, 300]) this._quader(tmp, k, x, y, h, 90, 15, 15);
      }
      for (let n = 0; n < 3; n++) for (let q = 0; q < 2; q++) for (const e of r.ebenen) {
        const y = r.y0 + r.pfosten + n * r.teilung + 75 + q * 150;
        this._quader(tmp, k, x, y, e - 15, off ? 118 : 120, 149.4, 15);
        if (off) for (const s of [-1, 1]) this._quader(tmp, f, x + s * 59.5, y, e - 15, 1, 149.4, 15);
      }
    });
    for (const m of verschmelzen(tmp)) { m.castShadow = m.receiveShadow = true; this.regale.add(m); } this.neu = this.schattenNeu = true;
  }
  aufbauen(sim) { // Kisten, Karten, Roboter fuer eine neue Simulation
    for (const k of this.kisten) this.s.remove(k); this.karten.clear();
    this.kisteGeo ??= kistenGeometrie();
    this.kisten = sim.kisten.map(k => { const g = new THREE.Mesh(this.kisteGeo, this.m(FELD.kiste.farbe, { roughness: 0.45 })); g.castShadow = g.receiveShadow = true; g.userData.name = 'Kiste ' + k.nummer; this.s.add(g); return g; });
    if (sim.opt.aufgabe === 2) sim.opt.faecher.forEach((n, i) => { const [x, y] = FELD.karten[i + 1], p = zuWelt(x, y, 0.6), m = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.004, 1.2), [0, 1, 2, 3, 4, 5].map(f => f === 2 ? new THREE.MeshStandardMaterial({ map: kartenTextur(n), roughness: 0.8 }) : this.m(0xffffff))); m.position.set(p.x, p.y, p.z); m.receiveShadow = true; this.karten.add(m); });
    if (this.rob) this.s.remove(this.rob.gruppe); this.rob = baueRoboter(this, sim.w); this.s.add(this.rob.gruppe);
    this.sim = sim; this.zeige(sim.bilder[sim.bilder.length - 1]);
  }
  // ---------- ein aufgezeichnetes Bild zeigen ----------
  zeige(a, b, f = 0) {
    const w = i => b ? a.a[i] + (b.a[i] - a.a[i]) * f : a.a[i], p = zuWelt(w(0), w(1), 0), R = this.rob;
    let dw = b ? b.a[2] - a.a[2] : 0; if (dw > 180) dw -= 360; if (dw < -180) dw += 360;
    this.pose = { x: w(0), y: w(1), winkel: a.a[2] + dw * f };
    R.gruppe.position.set(p.x, 0, p.z); R.gruppe.rotation.y = this.pose.winkel * RAD;
    R.gabel.position.y = (this.sim.w.GABEL_UNTEN + w(3)) * S; R.radL.rotation.z = -w(4) * RAD; R.radR.rotation.z = -w(5) * RAD;
    this.kisten.forEach((k, i) => { const o = 6 + i * 7, q = zuWelt(w(o), w(o + 1), w(o + 2)); k.position.set(q.x, q.y, q.z); k.quaternion.set(a.a[o + 3], a.a[o + 4], a.a[o + 5], a.a[o + 6]); if (b) k.quaternion.slerp(new THREE.Quaternion(b.a[o + 3], b.a[o + 4], b.a[o + 5], b.a[o + 6]), f); });
    this.neu = this.schattenNeu = true;
  }
  blick(art) {
    const p = this.pose, c = this.cam, t = this.ctl.target; this.folgt = art === 'folgen';
    const weit = Math.max(1, 1.22 / this.cam.aspect); // Hochformat: weiter weg, damit alles ins Bild passt
    if (art === 'oben') { t.set(0, 0, 0); c.position.set(0, 33 * weit * (this.cam.aspect < 1 ? 0.78 : 0.95), 0.01); } else if (art === 'schraeg') { const f = weit * (this.cam.aspect < 1 ? 0.8 : 1); t.set(0, 0, 0); c.position.set(6 * f, 16.5 * f, -21 * f); }
    else if (art === 'folgen') { const q = zuWelt(p.x, p.y, 130), a = (p.winkel + 205) * RAD; t.set(q.x, q.y, q.z); c.position.set(q.x + 7 * Math.cos(a), 5.5, q.z - 7 * Math.sin(a)); this.letzt = q; }
    this.ctl.update(); this.neu = true;
  }
  groesse() { const b = this.canvas.parentElement.getBoundingClientRect(); this.r.setSize(b.width, b.height, false); this.canvas.style.width = b.width + 'px'; this.canvas.style.height = b.height + 'px'; this.cam.aspect = b.width / Math.max(1, b.height); this.cam.fov = this.cam.aspect < 1 ? 58 : 42; this.cam.updateProjectionMatrix(); this.B = b.width; this.H = b.height; this.neu = true; }
  zeichne() {
    if (this.folgt && this.pose) { const q = zuWelt(this.pose.x, this.pose.y, 130), d = new THREE.Vector3(q.x - this.letzt.x, 0, q.z - this.letzt.z); if (d.lengthSq() > 1e-9) { this.cam.position.add(d); this.ctl.target.add(d); this.letzt = q; this.neu = true; } }
    this.ctl.update(); if (!this.neu) return false; this.neu = false;
    if (this.schattenNeu) { this.r.shadowMap.needsUpdate = true; this.schattenNeu = false; }
    const r = this.r; r.setScissorTest(false); r.setViewport(0, 0, this.B, this.H); r.clear(); r.render(this.s, this.cam);
    this.fenster.forEach((f, nr) => { if (!f || !this.rob) return;
      const k = this.kamera[nr], w = this.sim.w, s = nr ? -1 : 1, n = w.KAMERA_NEIGUNG * RAD, g = this.rob.gruppe;
      const auf = v => g.localToWorld(new THREE.Vector3(...v)); g.updateMatrixWorld();
      const o = auf([w.KAMERA_VOR_ACHSE * S, w.KAMERA_HOEHE * S, s * w.KAMERA_SEITLICH * S]), z = auf([w.KAMERA_VOR_ACHSE * S, w.KAMERA_HOEHE * S - Math.sin(n), s * (w.KAMERA_SEITLICH * S + Math.cos(n))]);
      k.position.copy(o); k.up.set(0, 1, 0); k.fov = w.KAMERA_BLICKWINKEL; k.updateProjectionMatrix(); k.lookAt(z);
      const y = this.H - f.y - f.h; r.setScissorTest(true); r.setScissor(f.x, y, f.b, f.h); r.setViewport(f.x, y, f.b, f.h); this.band.visible = false; r.clear(); r.render(this.s, k); this.band.visible = true; });
    r.setScissorTest(false); return true;
  }
  // ---------- Massband ----------
  tippe(px, py) { // liefert Punkt in Feld-mm
    this.strahl.setFromCamera(new THREE.Vector2(px / this.B * 2 - 1, 1 - py / this.H * 2), this.cam);
    const t = this.strahl.intersectObjects([this.feld, ...this.kisten, this.karten, this.rob.gruppe], true)[0]; if (!t) return null;
    const p = t.point; return { x: p.x / S + FELD.breite / 2, y: -p.z / S + FELD.laenge / 2, h: Math.max(0, p.y / S), p: p.clone() };
  }
  bandZeigen(punkte) {
    this.band.clear(); this.bandPunkte = punkte; const m = this._bandStoff ??= new THREE.MeshBasicMaterial({ color: 0xe11d48, depthTest: false, transparent: true });
    for (const q of punkte) { const k = new THREE.Mesh(new THREE.SphereGeometry(0.07, 16, 12), m); k.position.copy(q.p); k.renderOrder = 9; this.band.add(k); }
    if (punkte.length === 2) { const d = punkte[1].p.clone().sub(punkte[0].p), z = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, d.length(), 8), m); z.position.copy(punkte[0].p).addScaledVector(d, 0.5); z.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.clone().normalize()); z.renderOrder = 9; this.band.add(z); }
    this.neu = true;
  }
  aufSchirm(p) { const v = p.clone().project(this.cam); return { x: (v.x + 1) / 2 * this.B, y: (1 - v.y) / 2 * this.H, vorne: v.z < 1 }; }
}

// ---------- Hilfen ----------
function verschmelzen(gruppe) { // alle Meshes mit gleichem Stoff zu einem verbinden
  gruppe.updateMatrixWorld(true); const inv = gruppe.matrixWorld.clone().invert(), nach = new Map();
  gruppe.traverse(o => { if (!o.isMesh) return; let g = o.geometry.clone().applyMatrix4(inv.clone().multiply(o.matrixWorld)); if (g.index) g = g.toNonIndexed(); if (o.matrixWorld.determinant() < 0) { const p = g.attributes.position.array, n = g.attributes.normal.array, u = g.attributes.uv?.array; for (let i = 0; i < p.length; i += 9) for (const [f, w] of [[p, 3], [n, 3]]) for (let k = 0; k < w; k++) { const a = i + w + k, b = i + 2 * w + k; [f[a], f[b]] = [f[b], f[a]]; } if (u) for (let i = 0; i < u.length; i += 6) for (let k = 0; k < 2; k++) [u[i + 2 + k], u[i + 4 + k]] = [u[i + 4 + k], u[i + 2 + k]]; }
    for (const n of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(n)) g.deleteAttribute(n); (nach.get(o.material) || nach.set(o.material, []).get(o.material)).push(g); });
  return [...nach].map(([m, g]) => { const k = new THREE.Mesh(mergeGeometries(g), m); k.castShadow = true; k.receiveShadow = true; return k; });
}
function kistenGeometrie() { // Masse aus den Original-Dateien: 100 x 80 x 50, Beine 12.5, Tunnel 10.2
  const t = [], q = (x, y, z, a, b, c) => { const g = new THREE.BoxGeometry(a * S, b * S, c * S); g.translate(x * S, y * S, z * S); t.push(g.toNonIndexed()); };
  for (const s of [-1, 1]) { q(0, 1, s * 33.75, 100, 2, 12.5); for (const x of [-43.75, 0, 43.75]) q(x, 6.1, s * 33.75, 12.5, 8.2, 12.5); }
  q(0, 12.6, 0, 100, 4.8, 80);
  for (const s of [-1, 1]) { q(0, 32.5, s * 37, 98, 35, 3); q(s * 47, 32.5, 0, 3, 35, 77); for (const [h, d] of [[48.5, 3], [32, 4], [17, 4]]) { q(0, h, s * 38, 100, d, 4); q(s * 48, h, 0, 4, d, 80); } for (const e of [-1, 1]) q(e * 48, 32.5, s * 38, 4, 35, 4); }
  return mergeGeometries(t);
}
function kartenTextur(n) {
  const c = document.createElement('canvas'); c.width = 256; c.height = 384; const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, 256, 384); x.fillStyle = '#231f20';
  for (const [a, b] of KARTEN_MUSTER[n]) { x.beginPath(); x.arc(a * 256, b * 384, 26.4, 0, 7); x.fill(); } x.strokeStyle = '#bbb'; x.strokeRect(1, 1, 254, 382);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}
function matteTextur(r) { // Alle Markierungen, die fuer den Roboter wichtig sind, an der richtigen Stelle
  const k = 1.3, B = FELD.breite, L = FELD.laenge, c = document.createElement('canvas'); c.width = Math.round(B * k); c.height = Math.round(L * k); const x = c.getContext('2d'); x.scale(k, k);
  // ab hier: Feld-mm, y nach oben -> Leinwand y = L - y
  const Y = y => L - y, R = (f, a, b, w, h) => { x.fillStyle = f; x.fillRect(a, Y(b + h), w, h); }, z = zufall(5);
  x.fillStyle = '#b9bfcd'; x.fillRect(0, 0, B, L);
  for (let i = 0; i < 260; i++) { x.fillStyle = z() > 0.5 ? 'rgba(255,255,255,.07)' : 'rgba(130,140,165,.06)'; x.beginPath(); const a = z() * B, b = z() * L, s = 40 + z() * 130; x.moveTo(a, b); for (let j = 1; j < 6; j++) x.lineTo(a + Math.cos(j * 1.05) * s * (0.5 + z()), b + Math.sin(j * 1.05) * s * (0.5 + z())); x.fill(); }
  for (let i = 0; i < 1500; i++) { x.fillStyle = 'rgba(105,112,130,.32)'; x.beginPath(); x.ellipse(z() * B, z() * L, 2 + z() * 4, 1.6 + z() * 3, 0, 0, 7); x.fill(); }
  // Regalschatten und gestrichelte Felder
  const felder = [[1213, 1491], [900, 1178], [584, 860], [267, 545]];
  for (const m of FELD.reihen) { R('rgba(120,128,150,.12)', m - 175, 230, 350, 1300);
    for (const [a, b] of felder) { x.lineWidth = 5; x.strokeStyle = '#e9f3f7'; x.setLineDash([]); x.globalAlpha = 0.55; x.strokeRect(m - 128, Y(b), 256, b - a); x.globalAlpha = 1; x.strokeStyle = '#9fdbe8'; x.setLineDash([52, 44]); x.strokeRect(m - 128, Y(b), 256, b - a); }
    x.setLineDash([]); for (const y of [1352, 1037, 722, 407]) R('#17181b', m - 60, y - 7.5, 120, 15); }
  // rote Ecken fuer die Kegel (Advanced)
  x.strokeStyle = '#c96f68'; x.lineWidth = 3; for (const a of [363, 883, 1403, 1923]) for (const b of [1318, 443]) for (const s of [-1, 1]) for (const t of [-1, 1]) { x.beginPath(); x.moveTo(a + s * 43, Y(b + t * 18)); x.lineTo(a + s * 43, Y(b + t * 43)); x.lineTo(a + s * 18, Y(b + t * 43)); x.stroke(); }
  // Karten-Felder 1 bis 6 und Bodenplatten
  const platte = (a, b, w, h) => { R('#8f96a8', a - w / 2 + 8, b - h / 2 - 8, w, h); R('#aab3c8', a - w / 2, b - h / 2, w, h); x.fillStyle = '#6f7789'; for (const s of [-1, 1]) for (const t of [-1, 1]) { x.beginPath(); x.arc(a + s * (w / 2 - 10), Y(b + t * (h / 2 - 10)), 3, 0, 7); x.fill(); } };
  for (const [n, [a, b]] of Object.entries(FELD.karten)) { platte(a, b, 86, 126); x.save(); x.translate(a, Y(b)); x.fillStyle = '#f1f2f0'; x.font = 'bold 38px system-ui, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(n, 0, 0); x.restore(); }
  platte(1143, 2014, 126, 126); for (const a of [150, 325, 1960, 2140]) platte(a, 134, 122, 122); platte(1143, 134, 122, 122);
  // Workbench-Zone und Lagerzonen-Grenze (blau gestrichelt)
  const q = FELD.werkbankZone; x.strokeStyle = '#7d9ed0'; x.lineWidth = 3.5; x.setLineDash([36, 26]); x.beginPath(); x.moveTo(q.x0, Y(q.y1)); x.lineTo(q.x0, Y(q.y0)); x.lineTo(q.x1, Y(q.y0)); x.lineTo(q.x1, Y(q.y1)); x.stroke(); x.beginPath(); x.moveTo(0, Y(1360)); x.lineTo(B, Y(1360)); x.stroke(); x.setLineDash([]);
  // Ladestationen mit Parkbucht
  for (const [n, s] of [['A', 1], ['C', -1]]) { const X = a => s > 0 ? a : B - a; x.fillStyle = 'rgba(140,152,180,.42)'; x.beginPath(); x.moveTo(X(44), Y(2095)); x.lineTo(X(420), Y(2095)); x.arc(X(420), Y(1911), 184, -Math.PI / 2, Math.PI / 2, s < 0); x.lineTo(X(44), Y(1727)); x.fill();
    x.strokeStyle = 'rgba(240,243,246,.85)'; for (const b of [2135, 2045, 1955, 1865, 1775, 1685]) { x.lineWidth = 5; x.beginPath(); x.moveTo(X(60), Y(b)); x.lineTo(X(420), Y(b)); x.stroke(); } x.lineWidth = 12; x.beginPath(); x.moveTo(X(228), Y(2135)); x.lineTo(X(228), Y(1685)); x.stroke();
    x.fillStyle = '#dfe3ea'; x.font = 'bold 92px system-ui, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(n, X(480), Y(1911));
    const e = FELD.stationen[n], w = e.x1 - e.x0, h = e.y1 - e.y0; x.fillStyle = '#2a2d33'; x.fillRect(s > 0 ? 0 : e.x1 - 6, Y((e.y0 + e.y1) / 2 + 30), 98, 60); x.beginPath(); x.roundRect(e.x0 - 8, Y(e.y1 + 8), w + 16, h + 16, 16); x.fill(); x.fillStyle = '#f6c61c'; x.beginPath(); x.roundRect(e.x0, Y(e.y1), w, h, 12); x.fill(); x.fillStyle = '#2a2d33'; x.beginPath(); x.roundRect(e.x0 + 22, Y(e.y1 - 20), w - 44, h / 2 - 28, 10); x.roundRect(e.x0 + 22, Y(e.y0 + h / 2 - 8), w - 44, h / 2 - 28, 10); x.fill(); x.fillStyle = '#f6c61c'; x.beginPath(); x.roundRect(e.x0 + 28, Y(e.y1 - 26), w - 56, h / 2 - 40, 7); x.roundRect(e.x0 + 28, Y(e.y0 + h / 2 - 14), w - 56, h / 2 - 40, 7); x.fill(); }
  for (const [a, b] of [[1520, 1545], [540, 1545]]) for (const s of [0, 62, 160, 222]) for (let j = 0; j < 4; j++) R('#a3b0c4', a + s, b + j * 58, 42, 42);
  // Schrift
  const text = (t, a, b, w, g, f = '#e6e8ea') => { x.save(); x.translate(a, Y(b)); x.rotate(w * RAD); x.fillStyle = f; x.font = `900 ${g}px "Arial Narrow", system-ui, sans-serif`; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(t, 0, 0); x.restore(); };
  text('WORKBENCH ZONE', 1143, 2125, 0, 60); text('STORAGE ZONE', 160, 1040, 90, 62); text('STORAGE ZONE', B - 160, 1040, -90, 62); text('B02', 1403, 870, 90, 88, 'rgba(230,234,240,.7)'); text('B03', 883, 870, 90, 88, 'rgba(230,234,240,.7)');
  // Rand mit Platten und Warnstreifen
  const rand = 42; for (const [a, b, w, h] of [[0, 0, B, rand], [0, L - rand, B, rand], [0, 0, rand, L], [B - rand, 0, rand, L]]) R('#62676c', a, b, w, h);
  x.strokeStyle = '#9aa2ad'; x.lineWidth = 6; for (let i = 60; i < B; i += 94) for (const b of [0, L - rand]) { x.beginPath(); x.moveTo(i, Y(b)); x.lineTo(i, Y(b + rand)); x.stroke(); } for (let i = 60; i < L; i += 94) for (const a of [0, B - rand]) { x.beginPath(); x.moveTo(a, Y(i)); x.lineTo(a + rand, Y(i)); x.stroke(); }
  const streifen = (a, b, w, h) => { x.save(); x.beginPath(); x.rect(a, Y(b + h), w, h); x.clip(); x.fillStyle = '#1d1e20'; x.fillRect(a, Y(b + h), w, h); x.fillStyle = '#f5b92a'; const l = Math.max(w, h); for (let i = -40; i < l; i += 46) { x.beginPath(); if (w > h) { x.moveTo(a + i, Y(b)); x.lineTo(a + i + 23, Y(b)); x.lineTo(a + i + 43, Y(b + h)); x.lineTo(a + i + 20, Y(b + h)); } else { x.moveTo(a, Y(b + i)); x.lineTo(a, Y(b + i + 23)); x.lineTo(a + w, Y(b + i + 43)); x.lineTo(a + w, Y(b + i + 20)); } x.fill(); } x.restore(); };
  streifen(0, 0, 20, 1360); streifen(B - 20, 0, 20, 1360); streifen(0, 0, B, 20);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = r.capabilities.getMaxAnisotropy(); return t;
}

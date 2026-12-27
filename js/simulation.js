/* Rechenkern: Physik (Rapier), Antriebsregelung wie in antrieb.py, Kameras, Punkte.
   Kennt weder Bildschirm noch Editor. 1 Physik-Einheit = 100 mm. */
const S = 0.01, DT = 1 / 120, RAD = Math.PI / 180;
const zuWelt = (x, y, h) => ({ x: (x - FELD.breite / 2) * S, y: h * S, z: -(y - FELD.laenge / 2) * S });
const grenze = (w, g) => Math.max(-g, Math.min(g, w));
const drehe = (q, v) => { // Quaternion auf Vektor [x,y,z]
  const { x, y, z, w } = q, [a, b, c] = v;
  const tx = 2 * (y * c - z * b), ty = 2 * (z * a - x * c), tz = 2 * (x * b - y * a);
  return [a + w * tx + y * tz - z * ty, b + w * ty + z * tx - x * tz, c + w * tz + x * ty - y * tx];
};
function zufall(saat) { let a = saat >>> 0; return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
function neueAuslosung(saat) {
  const r = zufall(saat), f = [1, 2, 3, 4, 5, 6, 7, 8, 9];
  for (let i = 8; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [f[i], f[j]] = [f[j], f[i]]; }
  return f.slice(0, 5);
}

/* Sollwert-Planer, gleiche Rechnung wie Planer in regelung.py */
class Planer {
  constructor() { this.soll = 0; this.v = 0; this.ziel = 0; this.vmax = this.an = this.ab = 1; }
  zumZiel(z, v, an, ab) { this.ziel = z; this.vmax = v; this.an = an; this.ab = ab; }
  dauer(v, an) { this.ziel = null; this.vmax = v; this.an = this.ab = an; }
  ausrollen(ab) { this.zumZiel(this.soll + Math.sign(this.v) * this.v * this.v / (2 * ab), Math.max(Math.abs(this.v), 1), ab, ab); }
  get fertig() { return this.ziel !== null && this.soll === this.ziel && this.v === 0; }
  schritt(dt) {
    if (dt <= 0 || this.fertig) return;
    let n;
    if (this.ziel === null) n = this.vmax;
    else {
      const rest = this.ziel - this.soll;
      n = Math.sign(rest) * Math.min(this.vmax, this.ab * (Math.sqrt(dt * dt / 4 + 2 * Math.abs(rest) / this.ab) - dt / 2));
    }
    const schneller = Math.abs(n) > Math.abs(this.v) && n * this.v >= 0;
    this.v += grenze(n - this.v, (schneller ? this.an : this.ab * 1.05) * dt);
    this.soll += this.v * dt;
    if (this.ziel !== null && Math.abs(this.ziel - this.soll) < 0.3 && Math.abs(this.v) <= 3 * this.ab * dt) { this.soll = this.ziel; this.v = 0; }
  }
}

class Simulation {
  /* opt: aufgabe 1|2, faecher [5 Zahlen], station 'A'|'C', richtung Grad, werte, realistisch, saat */
  constructor(R, opt) {
    this.R = R; this.opt = opt; this.w = { ...ROBOTER_STANDARD, ...opt.werte }; this.f = ROBOTER_FORM;
    this.t = 0; this.schritte = 0; this.zeilen = []; this.ereignisse = []; this.bilder = []; this.letzteMeldung = {};
    const z = this.zufall = zufall((opt.saat || 1) * 7919 + 13);
    this.rausch = () => (z() + z() + z() - 1.5) * 1.15; // etwa Standardabweichung 0.57
    const r = opt.realistisch ? 1 : 0;
    this.echt = { spur: this.w.SPURWEITE * (1 + r * 0.004 * this.rausch()),
      radL: this.w.RAD_DURCHMESSER * (1 + r * 0.0007 * this.rausch()), radR: this.w.RAD_DURCHMESSER * (1 + r * 0.0007 * this.rausch()) };
    this.welt = new R.World({ x: 0, y: -98.1, z: 0 });
    this.welt.timestep = DT; this.welt.lengthUnit = 10; this.welt.numSolverIterations = 8;
    this.welt.integrationParameters.normalizedAllowedLinearError = 0.00005; // 0.05 mm statt 1 mm
    this.namen = new Map();
    this._feld(); this._kisten(); this._roboter();
    this.p = { weg: new Planer(), dreh: new Planer(), aktiv: false, geregelt: false, dann: 'halten', seitEnde: null, seitRuhe: null };
    this.g = { planer: new Planer(), aktiv: false, null: false, haengt: 0 };
    this.g.planer.soll = this.g.planer.ziel = 0;
    this.radL = { v: 0, pos: 0 }; this.radR = { v: 0, pos: 0 }; this.nullL = this.nullR = 0;
    this.merk = { station: false, entfernt: new Set(), zone: false };
    for (let i = 0; i < 24; i++) this.welt.step(); // Kisten setzen sich
    for (const k of this.kisten) k.start = this._lage(k.koerper);
    this._aufnehmen();
  }
  // ---------- Aufbau ----------
  _fest(name, x, y, h, lx, ly, lh, reib = 0.5) { // Mitte x,y, Unterkante h
    const c = this.R.ColliderDesc.cuboid(lx / 2 * S, lh / 2 * S, ly / 2 * S).setFriction(reib).setRestitution(0.05);
    const p = zuWelt(x, y, h + lh / 2); c.setTranslation(p.x, p.y, p.z);
    const col = this.welt.createCollider(c); this.namen.set(col.handle, name); return col;
  }
  _feld() {
    const F = FELD, g = F.regal, d = F.bande.dicke;
    this._fest('Boden', F.breite / 2, F.laenge / 2, -50, 4000, 4000, 50, 0.6);
    this._fest('Bande', -d / 2, F.laenge / 2, 0, d, F.laenge + 2 * d, F.bande.hoehe, 0.3);
    this._fest('Bande', F.breite + d / 2, F.laenge / 2, 0, d, F.laenge + 2 * d, F.bande.hoehe, 0.3);
    this._fest('Bande', F.breite / 2, -d / 2, 0, F.breite, d, F.bande.hoehe, 0.3);
    this._fest('Bande', F.breite / 2, F.laenge + d / 2, 0, F.breite, d, F.bande.hoehe, 0.3);
    F.reihen.forEach((x, i) => {
      for (const e of g.ebenen) this._fest('Regal ' + (i + 1), x, g.y0 + g.laenge / 2, e - g.brett, g.tiefe, g.laenge, g.brett, 0.45);
      for (let k = 0; k < 4; k++) {
        const y = g.y0 + g.pfosten / 2 + k * g.teilung;
        for (const s of [-1, 1]) this._fest('Regal ' + (i + 1), x + s * (g.tiefe - g.pfosten) / 2, y, 0, g.pfosten, g.pfosten, 315, 0.3);
        this._fest('Regal ' + (i + 1), x, y, 0, g.tiefe, g.pfosten, 15, 0.3);
      }
    });
    const w = F.werkbank; this._fest('Workbench', w.x, (w.y0 + w.y1) / 2, 0, w.laenge, w.y1 - w.y0, w.hoehe, 0.45);
  }
  _kisten() {
    const R = this.R, K = FELD.kiste, faecher = this.opt.aufgabe === 1 ? this.opt.faecher : [1, 2, 3, 4, 5, 6, 7, 8, 9];
    this.kisten = [...faecher].sort((a, b) => a - b).map(n => {
      const [x, y] = fachMitte(n), p = zuWelt(x, y, FELD.regal.ebenen[1] + 0.05);
      const kp = this.welt.createRigidBody(R.RigidBodyDesc.dynamic().setTranslation(p.x, p.y, p.z).setCanSleep(true).setLinearDamping(0.05).setAngularDamping(0.3).setCcdEnabled(true));
      const teil = (cx, ch, cz, lx, lh, lz) => { // Ursprung = Mitte der Unterkante, Laenge in x (Regaltiefe)
        const col = this.welt.createCollider(R.ColliderDesc.cuboid(lx / 2 * S, lh / 2 * S, lz / 2 * S).setTranslation(cx * S, ch * S, cz * S)
          .setFriction(0.45).setRestitution(0.08).setDensity(0.1), kp);
        this.namen.set(col.handle, 'Kiste ' + n);
      };
      for (const s of [-1, 1]) teil(0, K.tunnel / 2, s * (40 - K.bein / 2), 100, K.tunnel, K.bein);
      teil(0, K.tunnel + 2.4, 0, 100, 4.8, 80);
      const wh = K.hoehe - K.tunnel - 4.8, wm = K.tunnel + 4.8 + wh / 2;
      for (const s of [-1, 1]) { teil(0, wm, s * (40 - K.wand / 2), 100, wh, K.wand); teil(s * (50 - K.wand / 2), wm, 0, K.wand, wh, 80 - 2 * K.wand); }
      // Masse genau setzen (63 g)
      const m = kp.mass(); for (let i = 0; i < kp.numColliders(); i++) kp.collider(i).setDensity(kp.collider(i).density() * K.masse / m);
      return { nummer: n, koerper: kp, gesucht: this.opt.faecher.includes(n) };
    });
  }
  startLage() {
    const s = FELD.stationen[this.opt.station || 'A'], r = this.opt.richtung ?? (this.opt.station === 'C' ? 180 : 0), a = r * RAD;
    // so nah an die Bande wie die Gabel es zulaesst, Mitte auf der gelben Flaeche
    let x = (s.x0 + s.x1) / 2 + 21 * Math.cos(a), y = (s.y0 + s.y1) / 2 + 21 * Math.sin(a);
    const v = 160, h = 199, platz = 3;
    const minx = Math.max(...[[v, 0], [-h, 0], [0, 102], [0, -102]].map(([f, q]) => -(f * Math.cos(a) - q * Math.sin(a)))) + platz;
    const maxx = Math.max(...[[v, 0], [-h, 0], [0, 102], [0, -102]].map(([f, q]) => f * Math.cos(a) - q * Math.sin(a))) + platz;
    x = Math.max(minx, Math.min(FELD.breite - maxx, x));
    if (this.opt.realistisch) { x += this.rausch(); y += this.rausch(); return [x, y, r + 0.25 * this.rausch()]; }
    return [x, y, r];
  }
  _roboter() {
    const R = this.R, f = this.f, w = this.w, [x, y, r] = this.startLage(), p = zuWelt(x, y, 0);
    const q = { x: 0, y: Math.sin(r * RAD / 2), z: 0, w: Math.cos(r * RAD / 2) };
    this.rob = this.welt.createRigidBody(R.RigidBodyDesc.dynamic().setTranslation(p.x, 0, p.z).setRotation(q).setGravityScale(0)
      .enabledTranslations(true, false, true).enabledRotations(false, true, false).setCanSleep(false).setCcdEnabled(true));
    this.gabelK = this.welt.createRigidBody(R.RigidBodyDesc.dynamic().setTranslation(p.x, w.GABEL_UNTEN * S, p.z).setRotation(q).setGravityScale(0).setCanSleep(false)
      .enabledRotations(false, true, false).setCcdEnabled(true));
    const teil = (k, x0, x1, y0, y1, z0, z1, reib) => {
      const c = this.welt.createCollider(R.ColliderDesc.cuboid((x1 - x0) / 2 * S, (y1 - y0) / 2 * S, (z1 - z0) / 2 * S)
        .setTranslation((x0 + x1) / 2 * S, (y0 + y1) / 2 * S, (z0 + z1) / 2 * S).setFriction(reib).setRestitution(0.02).setDensity(0)
        .setCollisionGroups(0x0002_0001), k);
      this.namen.set(c.handle, 'Roboter'); return c;
    };
    const M = w.MASSE_KG, z = w.SPURWEITE / 2, b = f.rad.breite / 2, rr = w.RAD_DURCHMESSER / 2;
    const fz = Math.min(f.fahrwerk.z, z - b);
    teil(this.rob, f.turm.x0, f.turm.x1, f.turm.y0, f.turm.y1, -f.turm.z, f.turm.z, 0.25);
    teil(this.rob, f.aufbau.x0, f.aufbau.x1, f.aufbau.y0, f.aufbau.y1, -f.aufbau.z, f.aufbau.z, 0.25);
    teil(this.rob, f.fahrwerk.x0, f.fahrwerk.x1, f.fahrwerk.y0, f.fahrwerk.y1, -fz, fz, 0.25);
    for (const s of [-1, 1]) {
      const c = this.welt.createCollider(R.ColliderDesc.cylinder(b * S, rr * S).setRotation({ x: Math.SQRT1_2, y: 0, z: 0, w: Math.SQRT1_2 })
        .setTranslation(0, (rr + 0.8) * S, s * z * S).setFriction(0.5).setDensity(0).setCollisionGroups(0x0002_0001), this.rob);
      this.namen.set(c.handle, 'Roboter');
    }
    // Schwerpunkt auf der Radachse, damit er sich wie in echt um die Achse dreht
    const einheits = { x: 0, y: 0, z: 0, w: 1 };
    this.rob.setAdditionalMassProperties(M * 0.93, { x: 0, y: 1, z: 0 }, { x: M, y: M * 0.55, z: M }, einheits, true);
    this.gabelK.setAdditionalMassProperties(M * 0.07, { x: 0, y: 0, z: 0 }, { x: M * 0.1, y: M * 0.08, z: M * 0.1 }, einheits, true);
    // Gabel: Ursprung = Oberkante der Zinken
    const g = f.gabel;
    for (const [p0, p1, sp] of [[...g.platte, g.spitze], [...g.hinten.platte, g.hinten.spitze]]) {
      const v = sp > 0, innen = v ? p1 : p0, a = Math.min(innen, sp), e = Math.max(innen, sp);
      teil(this.gabelK, p0, p1, -g.dicke - 1, 10, -27, 27, 0.3);
      for (const s of [-1, 1]) {
        teil(this.gabelK, a, e, -g.dicke, 0, s * g.zinkenZ - g.zinkenBreite / 2, s * g.zinkenZ + g.zinkenBreite / 2, 0.4);
        teil(this.gabelK, v ? sp - g.hakenLaenge : sp, v ? sp : sp + g.hakenLaenge, 0, g.haken - g.dicke, s * g.zinkenZ - g.zinkenBreite / 2, s * g.zinkenZ + g.zinkenBreite / 2, 0.4);
      }
    }
    const j = R.JointData.prismatic({ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 0 }, { x: 0, y: 1, z: 0 });
    this.gelenk = this.welt.createImpulseJoint(j, this.rob, this.gabelK, true);
    this.gelenk.setContactsEnabled(false);
    this.gelenk.configureMotorModel(R.MotorModel.AccelerationBased);
    this.gelenk.configureMotorPosition(w.GABEL_UNTEN * S, 30000, 330);
    // Sicht: Strahlen treffen Regale, Workbench, Kisten, aber nicht den Roboter
    this.sicht = 0xffff_0001;
  }
  // ---------- Lage ----------
  _lage(k) { const p = k.translation(), q = k.rotation(); return { x: p.x / S + FELD.breite / 2, y: -p.z / S + FELD.laenge / 2, h: p.y / S, q }; }
  pose() { const l = this._lage(this.rob); return { x: l.x, y: l.y, winkel: 2 * Math.atan2(l.q.y, l.q.w) / RAD }; }
  gabelHoehe() { return this.gabelK.translation().y / S - this.w.GABEL_UNTEN; } // mm ueber Nullstellung
  // ---------- ein Rechenschritt ----------
  schritt() {
    this._antrieb(); this._gabel();
    this.welt.step();
    this.t += DT; this.schritte++;
    if (this.schritte % 4 === 0) this._beobachten();
    if (this.schritte % 2 === 0) this._aufnehmen();
  }
  _antrieb() {
    const p = this.p, w = this.w;
    let zl = 0, zr = 0, frei = false;
    if (p.aktiv || p.geregelt) {
      const rueck = Math.max(Math.abs(p.weg.soll + p.dreh.soll - this.radL.pos), Math.abs(p.weg.soll - p.dreh.soll - this.radR.pos));
      const takt = Math.max(0, Math.min(1, 2 - 2 * rueck / 60));
      if (p.aktiv) { p.weg.schritt(DT * takt); p.dreh.schritt(DT * takt); }
      const sl = p.weg.soll + p.dreh.soll, sr = p.weg.soll - p.dreh.soll;
      zl = p.weg.v + p.dreh.v + 14 * (sl - this.radL.pos); zr = p.weg.v - p.dreh.v + 14 * (sr - this.radR.pos);
      if (p.aktiv && p.weg.ziel !== null && p.weg.fertig && p.dreh.fertig) {
        p.seitEnde ??= this.t;
        const ok = Math.abs(sl - this.radL.pos) <= 2 && Math.abs(sr - this.radR.pos) <= 2 && Math.abs(this.radL.v) < 12 && Math.abs(this.radR.v) < 12;
        p.seitRuhe = ok ? (p.seitRuhe ?? this.t) : null;
        if ((ok && this.t - p.seitRuhe > 0.04) || this.t - p.seitEnde > 0.8) { p.aktiv = false; if (p.dann === 'rollen') p.geregelt = false; }
      }
    } else { frei = true; zl = this.radL.v * 0.97; zr = this.radR.v * 0.97; }
    const m = w.MOTOR_LEERLAUF, max = m / 0.12 * DT; // staerkster Motorschub: 0..Leerlauf in 0.12 s
    for (const [rad, z] of [[this.radL, zl], [this.radR, zr]]) { rad.v += grenze(grenze(z, m) - rad.v, max); rad.pos += rad.v * DT; }
    // Raeder schieben den Koerper: so viel Kraft, wie die Reifen halten
    const q = this.rob.rotation(), v = this.rob.linvel(), om = this.rob.angvel().y;
    const vor = drehe(q, [1, 0, 0]), seit = drehe(q, [0, 0, 1]), M = this.rob.mass() + this.gabelK.mass();
    const uL = Math.PI * this.echt.radL / 360 * S, uR = Math.PI * this.echt.radR / 360 * S;
    const vl = this.radL.v * uL, vr = this.radR.v * uR, spur = this.echt.spur * S;
    const vv = v.x * vor[0] + v.z * vor[2], vs = v.x * seit[0] + v.z * seit[2];
    const I = this._traegheit ??= this._drehTraegheit();
    // gewuenschte Drehung: linkes Rad schneller = rechts herum = negative Drehung um y
    // Haftreibung: solange der Reifen haelt, wird auch kleiner Schlupf zurueckgeholt
    const h = this.haft ??= { v: 0, d: 0, s: 0 }, k = 25, sollV = (vl + vr) / 2, sollD = -(vl - vr) / spur;
    { // Schlupf aus der echten Lageaenderung seit dem letzten Schritt
      const o = this.rob.translation(), w = 2 * Math.atan2(q.y, q.w);
      if (h.alt) {
        let dw = w - h.alt.w; if (dw > Math.PI) dw -= 2 * Math.PI; if (dw < -Math.PI) dw += 2 * Math.PI;
        const dx = o.x - h.alt.x, dz = o.z - h.alt.z;
        h.v += h.vSoll * DT - (dx * vor[0] + dz * vor[2]); h.s -= dx * seit[0] + dz * seit[2]; h.d += h.dSoll * DT - dw;
      }
      h.alt = { x: o.x, z: o.z, w }; h.vSoll = sollV; h.dSoll = sollD;
    }
    let jv = M * (sollV - vv + k * h.v), jd = I * (sollD - om + k * h.d), js = M * (-vs + k * h.s);
    const halt = 0.8 * M * 98.1 * 0.8 * DT; // Reibwert * Gewicht auf den Raedern
    let fl = jv / 2 - jd / spur, fr = jv / 2 + jd / spur;
    const g1 = halt / 2; let rutscht = false;
    if (Math.abs(fl) > g1) { fl = grenze(fl, g1); rutscht = true; } if (Math.abs(fr) > g1) { fr = grenze(fr, g1); rutscht = true; }
    if (rutscht) h.v = h.d = 0; if (Math.abs(js) > halt) { js = grenze(js, halt); h.s = 0; }
    this.rutscht = rutscht && !frei && (Math.abs(vl - vv) + Math.abs(vr - vv) > 0.3);
    jv = fl + fr; jd = (fr - fl) * spur / 2;
    this.rob.applyImpulse({ x: vor[0] * jv + seit[0] * js, y: 0, z: vor[2] * jv + seit[2] * js }, true);
    this.rob.applyTorqueImpulse({ x: 0, y: jd, z: 0 }, true);
  }
  _drehTraegheit() { return this.w.MASSE_KG * 0.63; }
  _gabel() {
    const g = this.g, ist = this.gabelHoehe();
    if (g.aktiv) {
      if (Math.abs(g.planer.soll - ist) < 6) { g.planer.schritt(DT); g.haengt = 0; } else g.haengt += DT;
      if (g.planer.fertig && Math.abs(g.planer.ziel - ist) < 0.8) g.aktiv = false;
      else if (g.haengt > 2) { this.meldung(`Gabel haengt, es fehlen ${Math.abs(g.planer.ziel - ist).toFixed(0)} mm`, 'warnung'); g.planer.zumZiel(ist, 1, 1, 1); g.planer.soll = ist; g.planer.v = 0; g.aktiv = false; }
    }
    this.gelenk.configureMotorPosition((this.w.GABEL_UNTEN + g.planer.soll) * S, 30000, 330);
  }
  // ---------- Ereignisse und Punkte waehrend der Fahrt ----------
  meldung(text, art = 'info') { this.ereignisse.push({ t: this.t, text, art }); }
  _beobachten() {
    // Zusammenstoss: Beruehrung mit festen Teilen
    const treffer = new Set();
    for (const k of [this.rob, this.gabelK]) for (let i = 0; i < k.numColliders(); i++) {
      const c = k.collider(i);
      this.welt.contactPairsWith(c, o => {
        const n = this.namen.get(o.handle);
        if (!n || n === 'Boden' || n.startsWith('Kiste') || n === 'Roboter') return;
        this.welt.contactPair(c, o, m => { for (let a = 0; a < m.numContacts(); a++) if (m.contactDist(a) < 0.002) { treffer.add(n); break; } });
      });
    }
    for (const n of treffer) { if (!this.beruehrt?.has(n) && this.t - (this.letzteMeldung[n] ?? -9) > 1.5) { this.meldung(`Zusammenstoss mit ${n}`, 'stoss'); this.letzteMeldung[n] = this.t; } }
    this.beruehrt = treffer;
    if (this.rutscht) { this.rutschZeit = (this.rutschZeit || 0) + 4 * DT; if (this.rutschZeit > 0.15 && this.t - (this.letzteMeldung.rutsch ?? -9) > 2) { this.meldung('Raeder drehen durch, der Roboter haengt fest', 'stoss'); this.letzteMeldung.rutsch = this.t; } }
    else this.rutschZeit = 0;
    if (!this.merk.station && !this._aufStation(this.opt.station || 'A')) { this.merk.station = true; this.meldung('Ladestation verlassen', 'punkt'); }
    for (const k of this.kisten) if (!this.merk.entfernt.has(k.nummer)) {
      const l = this._lage(k.koerper), [fx] = fachMitte(k.nummer);
      if (Math.abs(l.x - fx) > 60 + 52 || l.h < 200) { this.merk.entfernt.add(k.nummer); this.meldung(`Kiste ${k.nummer} aus dem Regal geholt`, 'punkt'); }
      else if (l.h < 100) this.meldung(`Kiste ${k.nummer} ist heruntergefallen`, 'warnung');
    }
  }
  umrisse() { // Roboter von oben als Rechtecke (Ecken in Feld-mm)
    const p = this.pose(), a = p.winkel * RAD, f = this.f, z = this.w.SPURWEITE / 2 + f.rad.breite / 2;
    const recht = (x0, x1, b) => [[x0, b], [x1, b], [x1, -b], [x0, -b]].map(([u, s]) => [p.x + u * Math.cos(a) - s * Math.sin(a), p.y + u * Math.sin(a) + s * Math.cos(a)]);
    return [recht(f.fahrwerk.x0 - 8, 30, z), recht(-20, 20, this.w.KAMERA_SEITLICH + 12), recht(f.gabel.hinten.spitze, f.gabel.spitze, 24)];
  }
  _aufStation(s) { const r = FELD.stationen[s], e = [[r.x0, r.y0], [r.x1, r.y0], [r.x1, r.y1], [r.x0, r.y1]]; return this.umrisse().some(u => ueberlappt(u, e)); }
  kisteEcken(k) { const l = this._lage(k.koerper); return { l, unten: [[-50, -40], [50, -40], [50, 40], [-50, 40]].map(([a, b]) => { const v = drehe(l.q, [a, 0, b]); return [l.x + v[0], l.y - v[2], l.h + v[1]]; }), oben: [[-50, -40], [50, -40], [50, 40], [-50, 40]].map(([a, b]) => { const v = drehe(l.q, [a, 50, b]); return [l.x + v[0], l.y - v[2], l.h + v[1]]; }) }; }
  punkte() {
    const zwei = this.opt.aufgabe === 2, zeilen = [], F = FELD, wb = F.werkbank, zo = F.werkbankZone;
    const plus = (text, p, max) => zeilen.push({ text, punkte: p, max });
    plus('Ladestation komplett verlassen', this.merk.station ? (zwei ? 1 : 5) : 0, zwei ? 1 : 5);
    const ges = this.kisten.filter(k => k.gesucht), weg = ges.filter(k => this.merk.entfernt.has(k.nummer)).length;
    plus(zwei ? 'Bestellte Kisten aus dem Regal geholt' : 'Kisten aus dem Regal geholt', weg * 3, 15);
    if (zwei) {
      const steht = this.kisten.filter(k => !k.gesucht && (() => { const l = this._lage(k.koerper); return Math.hypot(l.x - k.start.x, l.y - k.start.y) < 5 && Math.abs(l.h - k.start.h) < 4; })()).length;
      plus('Andere Kisten stehen unveraendert', weg ? steht : 0, 4);
    }
    let zone = false, raus = false, voll = 0, halb = 0, boden = 0;
    for (const k of ges) {
      const { l, unten, oben } = this.kisteEcken(k), alle = [...unten, ...oben];
      if (alle.every(e => e[0] >= zo.x0 && e[0] <= zo.x1 && e[1] >= zo.y0)) zone = true;
      if (alle.every(e => e[1] > F.lagerGrenze)) raus = true;
      const auf = drehe(l.q, [0, 1, 0])[1] > 0.995, v = k.koerper.linvel(), ruhig = Math.hypot(v.x, v.y, v.z) < 0.15;
      k.status = '';
      if (!auf || !ruhig || this._vomRoboterGehalten(k)) continue;
      const hh = unten.reduce((s, e) => s + e[2], 0) / 4;
      const drin = unten.filter(e => Math.abs(e[0] - wb.x) <= wb.laenge / 2 && e[1] >= wb.y0).length;
      if (Math.abs(hh - wb.hoehe) < 2) { if (drin === 4) { voll++; k.status = 'voll'; } else { halb++; k.status = 'halb'; } }
      else if (Math.abs(hh) < 2) { boden++; k.status = 'boden'; }
    }
    plus('Eine Kiste komplett in der Workbench-Zone', zone ? 10 : 0, 10);
    plus('Eine Kiste komplett ausserhalb der Lagerzone', raus ? 10 : 0, 10);
    plus('Kisten komplett auf der Workbench', voll * 10, 50);
    plus('Kisten teilweise auf der Workbench', halb * 5, 25);
    plus('Kisten aufrecht auf der Matte', boden * 2, 10);
    const vorher = zeilen.reduce((s, z) => s + z.punkte, 0), v = this.rob.linvel();
    const parkt = vorher > 0 && this.merk.station && Math.hypot(v.x, v.z) < 0.05 && (this._aufStation('A') || this._aufStation('C'));
    plus('Auf einer Ladestation geparkt', parkt ? 10 : 0, 10);
    return { zeilen, summe: zeilen.reduce((s, z) => s + z.punkte, 0), max: 100 };
  }
  _vomRoboterGehalten(k) {
    let haelt = false;
    for (let i = 0; i < k.koerper.numColliders() && !haelt; i++) { const c = k.koerper.collider(i);
      this.welt.contactPairsWith(c, o => { if (this.namen.get(o.handle) === 'Roboter') this.welt.contactPair(c, o, m => { for (let a = 0; a < m.numContacts(); a++) if (m.contactDist(a) < 0.003) haelt = true; }); }); }
    return haelt;
  }
  // ---------- Aufzeichnung fuer Zeitstrahl ----------
  _aufnehmen() {
    const p = this.pose(), n = this.kisten.length, a = new Float32Array(6 + n * 7);
    a[0] = p.x; a[1] = p.y; a[2] = p.winkel; a[3] = this.gabelHoehe(); a[4] = this.radL.pos; a[5] = this.radR.pos;
    this.kisten.forEach((k, i) => { const l = this._lage(k.koerper); a.set([l.x, l.y, l.h, l.q.x, l.q.y, l.q.z, l.q.w], 6 + i * 7); });
    this.bilder.push({ t: this.t, a, zeile: this.zeile || 0 });
  }
  // ---------- Befehle (wie antrieb.py) ----------
  get gradProMm() { return 360 / (Math.PI * this.w.RAD_DURCHMESSER); }
  get gradProTempo() { return 0.85 * this.w.MOTOR_LEERLAUF / 100; }
  radFuer(grad) { return Math.PI * this.w.SPURWEITE * grad / 360 * this.gradProMm; }
  _ein() { const p = this.p; if (p.geregelt) return; p.weg.soll = (this.radL.pos + this.radR.pos) / 2; p.dreh.soll = (this.radL.pos - this.radR.pos) / 2; p.weg.v = (this.radL.v + this.radR.v) / 2; p.dreh.v = (this.radL.v - this.radR.v) / 2; p.geregelt = true; }
  block(weg, dreh, tempo, dann) {
    const p = this.p, w = this.w, st = Math.abs(weg) + Math.abs(dreh), v = Math.max(1, Math.min(100, Math.abs(tempo))) * this.gradProTempo;
    const an = (weg === 0 ? w.DREH_BESCHLEUNIGUNG : w.BESCHLEUNIGUNG) * this.gradProMm, ab = (weg === 0 ? w.DREH_BESCHLEUNIGUNG : w.BREMSUNG) * this.gradProMm;
    this._ein();
    for (const [pl, teil] of [[p.weg, weg], [p.dreh, dreh]]) {
      let q = st ? Math.abs(teil) / st : 1; if (pl.v) q = Math.max(q, 0.5); q = Math.max(q, 0.001);
      pl.zumZiel(pl.soll + teil, v * q, an * q, ab * q);
    }
    this._los(dann);
  }
  _los(dann = 'halten') { const p = this.p; p.dann = dann; p.seitEnde = p.seitRuhe = null; p.aktiv = true; }
  gerade(mm, tempo, dann) { this.block(mm * this.gradProMm, 0, tempo, dann); }
  drehen(grad, tempo, dann) { this.block(0, this.radFuer(grad), tempo, dann); }
  kurve(r, grad, tempo, dann) { this.block(r * Math.abs(grad) * RAD * this.gradProMm, this.radFuer(grad), tempo, dann); }
  bremsen() { this._ein(); const ab = this.w.BREMSUNG * this.gradProMm; this.p.weg.ausrollen(ab); this.p.dreh.ausrollen(ab); this._los(); }
  fahren(tempo, lenkung = 0) {
    lenkung = grenze(lenkung, 100); tempo = grenze(tempo, 100 - Math.abs(lenkung)); this._ein();
    this.p.weg.dauer(tempo * this.gradProTempo, this.w.BESCHLEUNIGUNG * this.gradProMm); this.p.dreh.dauer(lenkung * this.gradProTempo, this.w.DREH_BESCHLEUNIGUNG * this.gradProMm); this.p.aktiv = true;
  }
  stopAntrieb() { this.p.aktiv = false; this.p.geregelt = false; this.p.weg.zumZiel(this.p.weg.soll, 1, 1, 1); this.p.dreh.zumZiel(this.p.dreh.soll, 1, 1, 1); }
  antriebFertig() { return !this.p.aktiv || this.p.weg.ziel === null; }
  reset() { this.nullL = this.radL.pos; this.nullR = this.radR.pos; }
  strecke() { return (Math.round(this.radL.pos - this.nullL) + Math.round(this.radR.pos - this.nullR)) / 2 / this.gradProMm; }
  winkel() { return (Math.round(this.radL.pos - this.nullL) - Math.round(this.radR.pos - this.nullR)) / 2 / this.radFuer(1); }
  gabelReferenz() { this.g.null = true; this.gabelZiel(0, 40); }
  gabelZiel(mm, tempo = this.w.GABEL_TEMPO) { const a = this.w.GABEL_BESCHLEUNIGUNG; this.g.planer.zumZiel(mm, Math.max(1, Math.abs(tempo)), a, a); this.g.haengt = 0; this.g.aktiv = true; }
  // ---------- Kameras ----------
  kameraLage(nr) { // nr 0 = rechts, 1 = links; liefert Ort (Physik-Einheiten) und Achsen
    const w = this.w, s = nr === 0 ? 1 : -1, q = this.rob.rotation(), o = this.rob.translation(), n = w.KAMERA_NEIGUNG * RAD;
    const ort = drehe(q, [w.KAMERA_VOR_ACHSE * S, 0, s * w.KAMERA_SEITLICH * S]);
    const vor = drehe(q, [0, -Math.sin(n), s * Math.cos(n)]), unten = drehe(q, [0, -Math.cos(n), -s * Math.sin(n)]);
    const rechts = drehe(q, [-s, 0, 0]);
    return { o: [o.x + ort[0], w.KAMERA_HOEHE * S, o.z + ort[2]], vor, unten, rechts, f: 576 / Math.tan(w.KAMERA_BLICKWINKEL / 2 * RAD) };
  }
  _pixel(k, p) { const d = [p[0] - k.o[0], p[1] - k.o[1], p[2] - k.o[2]], z = d[0] * k.vor[0] + d[1] * k.vor[1] + d[2] * k.vor[2]; if (z < 0.2) return null;
    return [324 + k.f * (d[0] * k.rechts[0] + d[1] * k.rechts[1] + d[2] * k.rechts[2]) / z, 576 + k.f * (d[0] * k.unten[0] + d[1] * k.unten[1] + d[2] * k.unten[2]) / z]; }
  _sichtbar(k, p, eigen) {
    const d = [p[0] - k.o[0], p[1] - k.o[1], p[2] - k.o[2]], l = Math.hypot(...d);
    const st = new this.R.Ray({ x: k.o[0], y: k.o[1], z: k.o[2] }, { x: d[0] / l, y: d[1] / l, z: d[2] / l });
    const t = this.welt.castRay(st, l - 0.004, true, undefined, this.sicht, undefined, undefined, c => { const n = this.namen.get(c.handle); return n !== 'Boden' && n !== 'Roboter' && n !== eigen; });
    return !t;
  }
  kisten_sehen(nr, hoehe, toleranz = 30) {
    const k = this.kameraLage(nr), B = 648, H = 1152, gefunden = [], r = this.opt.realistisch ? 1 : 0;
    for (const ki of this.kisten) {
      const l = ki.koerper.translation(), q = ki.koerper.rotation(), punkte = [];
      if (Math.hypot(l.x - k.o[0], l.z - k.o[2]) > 14) continue;
      const seiten = [[0, 0, 1], [0, 0, -1], [1, 0, 0], [-1, 0, 0], [0, 1, 0]];
      for (const n of seiten) {
        const nw = drehe(q, n), m = [n[0] * 50, 25 + n[1] * 25, n[2] * 40], mw = drehe(q, m.map(v => v * S));
        const zu = [k.o[0] - l.x - mw[0], k.o[1] - l.y - mw[1], k.o[2] - l.z - mw[2]];
        if (nw[0] * zu[0] + nw[1] * zu[1] + nw[2] * zu[2] <= 0) continue;
        for (let a = 0; a <= 6; a++) for (let b = 0; b <= 4; b++) {
          const u = a / 3 - 1, v = b / 2 - 1;
          const e = n[1] ? [u * 50, 50, v * 40] : n[0] ? [n[0] * 50, 25 + v * 25, u * 40] : [u * 50, 25 + v * 25, n[2] * 40];
          const o = drehe(q, e.map(w => w * S)), p = [l.x + o[0], l.y + o[1], l.z + o[2]], px = this._pixel(k, p);
          if (px && px[0] >= 0 && px[0] < B && px[1] >= 0 && px[1] < H && this._sichtbar(k, p, 'Kiste ' + ki.nummer)) punkte.push(px);
          else if (px) punkte.abgeschnitten = punkte.abgeschnitten || px[0] < 0 || px[0] >= B || px[1] < 0 || px[1] >= H;
        }
      }
      if (punkte.length < 12) continue;
      const hu = huelle(punkte), xs = hu.map(p => p[0]), ys = hu.map(p => p[1]);
      let x = Math.min(...xs), y = Math.min(...ys), b = Math.max(...xs) - x, h = Math.max(...ys) - y;
      if (punkte.abgeschnitten) { if (x < 12) { b += x; x = 0; } if (x + b > B - 12) b = B - x; if (y < 12) { h += y; y = 0; } if (y + h > H - 12) h = H - y; }
      if (polyFlaeche(hu) < 600) continue;
      const rand = x <= 2 || y <= 2 || x + b >= B - 2 || y + h >= H - 2;
      let [xa, xb] = schnitt(hu, y + h * 0.9); if (xb - xa < 0.7 * b) { xa = x; xb = x + b; }
      xa += r * 0.8 * this.rausch(); xb += r * 0.8 * this.rausch();
      const kk = this._vermessen(x, y, b, h, (xa + xb) / 2, xb - xa, rand, hoehe, toleranz); if (kk) { kk.nummer = ki.nummer; gefunden.push(kk); }
    }
    return gefunden.sort((a, b) => a.abstand - b.abstand);
  }
  _vermessen(x, y, b, h, mitte, breite, rand, hoehe, toleranz) { // gleiche Rechnung wie kamera.py
    const w = this.w, n = w.KAMERA_NEIGUNG * RAD, f = 576 / Math.tan(w.KAMERA_BLICKWINKEL / 2 * RAD), ys = (y + h - 576) / f, sinkt = Math.sin(n) + ys * Math.cos(n);
    let tiefe = f * FELD.kiste.breite / breite;
    if (hoehe !== null && hoehe !== undefined) {
      const unter = w.KAMERA_HOEHE - hoehe;
      if (Math.abs(sinkt) > 0.15 && unter / sinkt > 40) { const v = unter / sinkt / tiefe; if (!(Math.abs(unter) / (Math.abs(unter) + toleranz) < v && v < 1.5)) return null; tiefe = unter / sinkt; }
      else if (Math.abs(w.KAMERA_HOEHE - tiefe * sinkt - hoehe) > toleranz) return null;
    }
    const re = tiefe * (mitte - 324) / f, vo = tiefe * (Math.cos(n) - ys * Math.sin(n)); // vor_achse zaehlt bei Seitenkameras nicht
    return { abstand: Math.hypot(vo, re), winkel: Math.atan2(re, vo) / RAD, hoehe: w.KAMERA_HOEHE - tiefe * sinkt, pixel: [x, y, b, h].map(Math.round), am_rand: rand };
  }
  karten_sehen(nr) {
    if (this.opt.aufgabe !== 2) return [];
    const k = this.kameraLage(nr), fund = [];
    this.opt.faecher.forEach((n, i) => {
      const [cx, cy] = FELD.karten[i + 1], ecken = [[-40, -60], [40, -60], [40, 60], [-40, 60]].map(([a, b]) => { const p = zuWelt(cx + a, cy + b, 0.5); return this._pixel(k, [p.x, p.y, p.z]); });
      if (ecken.some(e => !e || e[0] < 4 || e[0] > 643 || e[1] < 4 || e[1] > 1147)) return;
      if (polyFlaeche(huelle(ecken)) < 1200) return;
      const m = zuWelt(cx, cy, 1); if (!this._sichtbar(k, [m.x, m.y, m.z])) return;
      const p = this._pixel(k, [m.x, m.y, m.z]); fund.push({ nummer: n, mitte: p, ecken, fehler: 0.01 });
    });
    return fund.sort((a, b) => a.mitte[0] - b.mitte[0]);
  }
}
// ---------- kleine Geometrie ----------
function huelle(p) { p = [...p].sort((a, b) => a[0] - b[0] || a[1] - b[1]); const k = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]); const h = q => { const r = []; for (const e of q) { while (r.length > 1 && k(r[r.length - 2], r[r.length - 1], e) <= 0) r.pop(); r.push(e); } r.pop(); return r; }; return [...h(p), ...h([...p].reverse())]; }
function polyFlaeche(p) { let s = 0; for (let i = 0; i < p.length; i++) { const a = p[i], b = p[(i + 1) % p.length]; s += a[0] * b[1] - b[0] * a[1]; } return Math.abs(s) / 2; }
function schnitt(h, y) { const x = []; for (let i = 0; i < h.length; i++) { const a = h[i], b = h[(i + 1) % h.length]; if ((a[1] - y) * (b[1] - y) <= 0 && a[1] !== b[1]) x.push(a[0] + (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1])); } return x.length ? [Math.min(...x), Math.max(...x)] : [0, 0]; }
function ueberlappt(p, q) { for (const poly of [p, q]) for (let i = 0; i < poly.length; i++) { const a = poly[i], b = poly[(i + 1) % poly.length], n = [b[1] - a[1], a[0] - b[0]]; const w = r => r.map(e => e[0] * n[0] + e[1] * n[1]); const u = w(p), v = w(q); if (Math.max(...u) < Math.min(...v) || Math.max(...v) < Math.min(...u)) return false; } return true; }

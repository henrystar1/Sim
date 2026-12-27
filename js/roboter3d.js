/* Euer Roboter als 3D-Modell. Masse aus den Fotos, LEGO-Raster 8 mm.
   Achsen: x nach vorne ab der Radachse, y nach oben ab dem Boden, z nach rechts. Einheit mm. */
function baueRoboter(A, w) {
  const F = { tuerkis: 0x12b3bd, blau: 0x0a5fd0, pink: 0xc4127c, schwarz: 0x1b1c1e, grau: 0x6d7276, weiss: 0xf1f1ee, rot: 0xc3151c, akku: 0x7d1226, gelb: 0xf4c413, platine: 0x2c8a4b, orange: 0xc7681d, silber: 0xaeb4b8 };
  const m = f => A.m(F[f], { roughness: f === 'schwarz' ? 0.5 : 0.38 });
  const fest = new THREE.Group(), gabel = new THREE.Group();
  const q = (g, f, x0, x1, y0, y1, z0, z1, rund = 0) => { const a = (x1 - x0) * S, b = (y1 - y0) * S, c = (z1 - z0) * S; const k = new THREE.Mesh(rund ? new RoundedBoxGeometry(a, b, c, 2, Math.min(rund * S, a / 2.05, b / 2.05, c / 2.05)) : new THREE.BoxGeometry(a, b, c), typeof f === 'string' ? m(f) : f); k.position.set((x0 + x1) / 2 * S, (y0 + y1) / 2 * S, (z0 + z1) / 2 * S); g.add(k); return k; };
  const extr = (form, d) => { const g = new THREE.ExtrudeGeometry(form, { depth: d * S, bevelEnabled: true, bevelThickness: 0.4 * S, bevelSize: 0.4 * S, bevelOffset: -0.4 * S, bevelSegments: 1, curveSegments: 7 }); g.translate(0, 0, -d / 2 * S); return g; };
  const loch = (x, y, r = 2.5) => { const p = new THREE.Path(); p.absarc(x * S, y * S, r * S, 0, Math.PI * 2, true); return p; };
  // Lochbalken mit n Loechern, mittig, Loecher zeigen nach z
  const cache = {}; const balkenGeo = n => cache[n] ??= (() => { const f = new THREE.Shape(), l = (n - 1) * 4 * S, r = 3.9 * S; f.absarc(l, 0, r, -Math.PI / 2, Math.PI / 2); f.absarc(-l, 0, r, Math.PI / 2, Math.PI * 1.5); for (let i = 0; i < n; i++) f.holes.push(loch(-(n - 1) * 4 + i * 8, 0)); return extr(f, 7); })();
  const balken = (g, f, n, x, y, z, rx = 0, ry = 0, rz = 0) => { const k = new THREE.Mesh(balkenGeo(n), m(f)); k.position.set(x * S, y * S, z * S); k.rotation.set(rx, ry, rz); g.add(k); return k; };
  const rahmenGeo = (() => { const f = new THREE.Shape(), a = 44 * S, b = 60 * S, r = 3 * S; f.moveTo(-a + r, -b); f.lineTo(a - r, -b); f.quadraticCurveTo(a, -b, a, -b + r); f.lineTo(a, b - r); f.quadraticCurveTo(a, b, a - r, b); f.lineTo(-a + r, b); f.quadraticCurveTo(-a, b, -a, b - r); f.lineTo(-a, -b + r); f.quadraticCurveTo(-a, -b, -a + r, -b);
    const i = new THREE.Path(); i.moveTo(-36 * S, -52 * S); i.lineTo(-36 * S, 52 * S); i.lineTo(36 * S, 52 * S); i.lineTo(36 * S, -52 * S); i.closePath(); f.holes.push(i);
    for (let k = 0; k < 6; k++) for (const s of [-1, 1]) f.holes.push(loch(-40 + k * 16, s * 56)); for (let k = 1; k < 7; k++) for (const s of [-1, 1]) f.holes.push(loch(s * 40, -56 + k * 16)); return extr(f, 7); })();
  const H = Math.PI / 2, tx = -21; // Mitte des Turms
  // ---- Turm: zwei Rahmen uebereinander, links und rechts ----
  for (const s of [-1, 1]) for (const y of [91, 211]) { const k = new THREE.Mesh(rahmenGeo, m('tuerkis')); k.position.set(tx * S, y * S, s * 24 * S); fest.add(k);
    for (const e of [-1, 1]) for (let i = 0; i < 7; i++) { const l = new THREE.Mesh(new THREE.CylinderGeometry(2.4 * S, 2.4 * S, 0.3 * S, 12), m('schwarz')); l.rotation.z = H; l.position.set((tx + e * 44.1) * S, (y - 48 + i * 16) * S, s * 24 * S); fest.add(l); } }
  for (const s of [-1, 1]) for (const x of [-52, 10]) for (const y of [242, 180, 128, 62]) balken(fest, 'schwarz', 5, x, y, s * 16, 0, 0, H);
  for (const [e, x] of [[1, 20], [-1, -62]]) { // Vorder- und Rueckseite: Fuehrungen fuer die Zahnstangen
    for (const s of [-1, 1]) { balken(fest, 'pink', 11, x - e * 1, 205, s * 7, 0, H, H); balken(fest, 'blau', 15, x - e * 1, 92, s * 7, 0, H, H); }
    balken(fest, e > 0 ? 'tuerkis' : 'blau', 7, x + e * 7.5, 258, 0, 0, H, 0);
    for (const s of [-1, 1]) { const z = new THREE.Mesh(zahnradGeo(), m('silber')); z.rotation.y = H; z.position.set((x - e * 5) * S, 262 * S, s * 7.5 * S); fest.add(z); }
  }
  balken(fest, 'blau', 5, 27, 138, 24, 0, 0, H);
  // ---- Akku, Gabelmotor ----
  q(fest, 'akku', tx - 22, tx + 24, 40, 180, -14, 17, 3);
  const eti = beschriftung(256, 640, x => { x.fillStyle = '#26282b'; x.fillRect(0, 0, 256, 640); x.fillStyle = '#d8d8d8'; x.save(); x.translate(128, 390); x.rotate(H); x.font = '900 150px system-ui'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText('6000', 0, 6); x.restore(); x.save(); x.translate(60, 150); x.rotate(H); x.font = 'bold 40px system-ui'; x.fillText('LiPo 7,4 V', -110, 0); x.restore(); x.fillStyle = '#9c1b33'; x.fillRect(0, 0, 16, 640); x.fillRect(240, 0, 16, 640); });
  for (const s of [-1, 1]) { const k = new THREE.Mesh(new THREE.PlaneGeometry(38 * S, 100 * S), eti); k.position.set((tx + 1) * S, 98 * S, (s > 0 ? 17.4 : -14.4) * S); if (s < 0) k.rotation.y = Math.PI; fest.add(k); }
  q(fest, 'tuerkis', tx - 12, tx + 14, 196, 240, -8, 20, 2); q(fest, 'weiss', tx - 12, tx + 14, 240, 264, -8, 20, 2);
  q(fest, 'gelb', 2, 10, 236, 262, 6, 14, 1); for (const x of [-50, 6]) q(fest, 'tuerkis', x - 6, x + 8, 189, 203, -12, 20, 2);
  rohr(fest, m('rot'), [[tx - 10, 182, 8], [tx - 6, 202, 22], [tx + 16, 204, 30], [tx + 26, 176, 31], [tx + 24, 146, 31]], 2.6); q(fest, A.m(0x9b1f35), tx + 20, tx + 29, 126, 146, 27, 35, 1); rohr(fest, m('schwarz'), [[tx + 24, 127, 31], [tx + 20, 108, 31], [tx + 6, 86, 28], [tx - 18, 82, 25]], 1.6); rohr(fest, m('rot'), [[tx + 25, 127, 32], [tx + 23, 104, 32], [tx + 4, 80, 28], [tx - 18, 78, 25]], 1.6);
  // ---- Aufbau oben ----
  for (const x of [-44, 2]) for (const s of [-1, 1]) balken(fest, 'schwarz', 5, x, 291, s * 22, 0, 0, H);
  for (const s of [-1, 1]) { balken(fest, 'schwarz', 7, tx, 277, s * 22); balken(fest, 'schwarz', 7, tx, 299, s * 22); balken(fest, 'schwarz', 5, tx, 321, s * 14); balken(fest, 'tuerkis', 5, -8, 309, s * 31); }
  for (const x of [-37, -5]) balken(fest, 'schwarz', 5, x, 321, 0, 0, H, 0);
  balken(fest, 'rot', 5, 15, 275, 0, 0, H, 0); balken(fest, 'tuerkis', 7, -57, 275, 0, 0, H, 0);
  for (const s of [-1, 1]) { // Kameras, schauen schraeg nach unten zur Seite
    const k = new THREE.Group(); k.position.set(w.KAMERA_VOR_ACHSE * S, w.KAMERA_HOEHE * S, s * w.KAMERA_SEITLICH * S); if (s < 0) k.rotation.y = Math.PI; const n = new THREE.Group(); n.rotation.x = w.KAMERA_NEIGUNG * RAD; k.add(n); fest.add(k);
    q(n, 'schwarz', -14, 14, -13, 15, -11, -8.5, 1); q(n, 'platine', -12, 12, -11.5, 12.5, -8.4, -7); q(n, 'schwarz', -5, 5, -5, 5, -7, -2.5, 1);
    const l = new THREE.Mesh(new THREE.CylinderGeometry(3.4 * S, 3.8 * S, 3 * S, 20), m('schwarz')); l.rotation.x = H; l.position.z = -1.6 * S; n.add(l); const gl = new THREE.Mesh(new THREE.CylinderGeometry(2 * S, 2 * S, 0.4 * S, 16), A.m(0x30406a, { roughness: 0.1 })); gl.rotation.x = H; gl.position.z = -0.1 * S; n.add(gl);
    q(n, 'schwarz', -9, 9, 13, 19, -8.4, -5.5); q(fest, 'schwarz', -8, 9, 303, 315, s > 0 ? 34 : -50, s > 0 ? 50 : -34, 2);
  }
  // Kamerakabel bleiben dran, Bildschirm- und Stromkabel nicht
  flachband(fest, m('orange'), [[2, 336, -56], [-14, 346, -62], [-42, 318, -72], [-52, 262, -72], [-38, 214, -66], [-24, 200, -56]], 15);
  flachband(fest, m('orange'), [[2, 336, 56], [-14, 344, 44], [-22, 336, 8], [-22, 332, -26], [-20, 300, -58], [-14, 240, -68], [-12, 206, -56]], 15);
  // ---- Raspberry Pi mit Build HAT links ----
  q(fest, 'schwarz', -52, 8, 228, 268, -62, -29, 2); q(fest, 'schwarz', -52, 8, 172, 228, -40, -29, 2); q(fest, 'platine', -51, 7, 164, 229, -54, -52); q(fest, 'platine', -51, 7, 166, 252, -42, -40.5);
  for (const x of [-42, -24, -6]) q(fest, 'silber', x - 7, x + 7, 262, 270, -58, -42); for (const [x, y] of [[-42, 160], [-26, 160]]) q(fest, 'weiss', x - 6, x + 6, y, y + 13, -62, -53, 1); for (const y of [176, 192]) q(fest, 'weiss', -58, -46, y, y + 12, -62, -53, 1);
  q(fest, 'schwarz', -48, -44, 168, 226, -56, -54);
  flachband(fest, m('weiss'), [[-42, 160, -58], [-42, 138, -62], [-30, 132, -44], [-24, 146, -30]], 8); flachband(fest, m('weiss'), [[-54, 182, -58], [-66, 168, -56], [-62, 120, -40], [-60, 60, -42], [-58, 34, -48]], 8); flachband(fest, m('weiss'), [[-34, 150, 30], [-36, 110, 33], [-52, 60, 38], [-60, 34, 48]], 8);
  // ---- Fahrwerk ----
  const zr = w.SPURWEITE / 2, br = ROBOTER_FORM.rad.breite / 2, innen = zr - br - 2;
  q(fest, 'pink', -60, 26, 23, 30, -28, 28, 2); q(fest, 'pink', 14, 28, 10, 30, -20, 20, 2); for (const s of [-1, 1]) balken(fest, 'pink', 11, tx, 18, s * 26);
  for (const s of [-1, 1]) { const z0 = s > 0 ? 30 : -innen, z1 = s > 0 ? innen : -30;
    q(fest, 'tuerkis', -58, -16, 8, 36, z0, z1, 3); q(fest, 'weiss', -16, 16, 8, 38, z0, z1, 3); q(fest, 'weiss', 17, 30, 14, 46, s > 0 ? 31 : -55, s > 0 ? 55 : -31, 1.5); q(fest, 'pink', 30, 30.5, 22, 34, s > 0 ? 37 : -47, s > 0 ? 47 : -37);
    balken(fest, 'tuerkis', 5, -44, 41, s * 40); balken(fest, 'tuerkis', 5, -62, 41, s * 48, 0, H, 0); q(fest, 'gelb', -66, -60, 30, 38, s * 53 - 8, s * 53 + 8, 1);
    q(fest, 'tuerkis', -80, -62, 14, 40, s * 53 - 11, s * 53 + 11, 4); const b = new THREE.Mesh(new THREE.SphereGeometry(8.5 * S, 20, 14), m('tuerkis')); b.position.set(-71 * S, 8.6 * S, s * 53 * S); fest.add(b);
    const achse = new THREE.Mesh(new THREE.CylinderGeometry(2.4 * S, 2.4 * S, 12 * S, 10), m('schwarz')); achse.rotation.x = H; achse.position.set(0, w.RAD_DURCHMESSER / 2 * S, s * (innen + 4) * S); fest.add(achse); }
  // ---- Raeder ----
  const rad = s => { const g = new THREE.Group(), R = w.RAD_DURCHMESSER / 2, pr = [[R - 11, -br + 1], [R - 4, -br], [R - 1, -br + 3], [R, -br + 6], [R, -2], [R - 1.2, -1.6], [R - 1.2, 1.6], [R, 2], [R, br - 6], [R - 1, br - 3], [R - 4, br], [R - 11, br - 1]].map(([a, b]) => new THREE.Vector2(a * S, b * S));
    const t = new THREE.Mesh(new THREE.LatheGeometry(pr, 48), A.m(0x202124, { roughness: 0.9 })); t.rotation.x = H; g.add(t);
    for (let i = 0; i < 36; i++) for (const e of [-1, 1]) { const k = new THREE.Mesh(new THREE.BoxGeometry(1 * S, 0.5 * S, 7 * S), A.m(0x0e0f10, { roughness: 1 })), a = (i + (e > 0 ? 0.5 : 0)) * Math.PI / 18; k.position.set(Math.cos(a) * (R - 0.1) * S, Math.sin(a) * (R - 0.1) * S, e * 7 * S); k.rotation.z = a - H; g.add(k); }
    const f = new THREE.Mesh(new THREE.CylinderGeometry((R - 10.8) * S, (R - 10.8) * S, 14 * S, 32), A.m(0x2b2d30, { roughness: 0.5 })); f.rotation.x = H; g.add(f);
    for (let i = 0; i < 6; i++) { const k = new THREE.Mesh(new THREE.CylinderGeometry(2.4 * S, 2.4 * S, 0.6 * S, 12), A.m(0x0c0d0e)); k.rotation.x = H; k.position.set(Math.cos(i * 1.047) * 10 * S, Math.sin(i * 1.047) * 10 * S, s * 7.2 * S); g.add(k); }
    const n = new THREE.Mesh(new THREE.CylinderGeometry(3.6 * S, 3.6 * S, 3 * S, 16), m('gelb')); n.rotation.x = H; n.position.z = s * 8 * S; g.add(n); for (const r of [0, H]) { const k = new THREE.Mesh(new THREE.BoxGeometry(4.6 * S, 1.6 * S, 6 * S), A.m(0xc99a08)); k.rotation.z = r; k.position.z = s * 9 * S; g.add(k); }
    const aus = new THREE.Group(); for (const k of verschmelzen(g)) aus.add(k); aus.position.set(0, R * S, s * zr * S); return aus; };
  const radR = rad(1), radL = rad(-1);
  // ---- Gabel vorne und hinten mit Zahnstangen ----
  const G = ROBOTER_FORM.gabel;
  for (const [p0, p1, sp, e] of [[...G.platte, G.spitze, 1], [...G.hinten.platte, G.hinten.spitze, -1]]) {
    q(gabel, 'schwarz', p0, p1, -5, 10, -27, 27, 2);
    for (const s of [-1, 1]) { const z = s * G.zinkenZ, b = G.zinkenBreite / 2, a0 = e > 0 ? p1 - 2 : sp, a1 = e > 0 ? sp : p0 + 2; q(gabel, 'schwarz', a0, a1, -G.dicke, 0, z - b, z + b); q(gabel, 'schwarz', e > 0 ? sp - G.hakenLaenge : sp, e > 0 ? sp : sp + G.hakenLaenge, -0.5, G.haken - G.dicke, z - b, z + b);
      const x = e > 0 ? 20 : -62, zs = new THREE.Mesh(zahnstangeGeo(275), m('grau')); zs.position.set(x * S, 2 * S, s * 16 * S); zs.rotation.y = s > 0 ? H : -H; gabel.add(zs); }
    balken(gabel, e > 0 ? 'tuerkis' : 'blau', 7, (e > 0 ? 27.5 : -69.5), 272, 0, 0, H, 0);
  }
  const gruppe = new THREE.Group(), gg = new THREE.Group(); for (const k of verschmelzen(fest)) gruppe.add(k); for (const k of verschmelzen(gabel)) gg.add(k); gruppe.add(gg, radL, radR);
  gruppe.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  return { gruppe, gabel: gg, radL, radR };
}
function zahnstangeGeo(l) { const f = new THREE.Shape(); f.moveTo(-4 * S, 0); f.lineTo(2 * S, 0); for (let y = 0; y + 3.1 < l; y += 3.1416) { f.lineTo(2 * S, (y + 0.7) * S); f.lineTo(4.2 * S, (y + 1.3) * S); f.lineTo(4.2 * S, (y + 1.9) * S); f.lineTo(2 * S, (y + 2.5) * S); } f.lineTo(2 * S, l * S); f.lineTo(-4 * S, l * S); const g = new THREE.ExtrudeGeometry(f, { depth: 7 * S, bevelEnabled: false }); g.translate(0, 0, -3.5 * S); return g; }
function zahnradGeo() { const f = new THREE.Shape(), n = 12; for (let i = 0; i < n * 4; i++) { const a = i / (n * 4) * Math.PI * 2, r = (i % 4 < 2 ? 7 : 5) * S; f[i ? 'lineTo' : 'moveTo'](Math.cos(a) * r, Math.sin(a) * r); } const g = new THREE.ExtrudeGeometry(f, { depth: 6 * S, bevelEnabled: false }); g.translate(0, 0, -3 * S); return g; }
function rohr(g, m, p, r) { g.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(p.map(e => new THREE.Vector3(...e.map(v => v * S)))), 28, r * S, 8), m)); }
function flachband(g, m, p, breite) { // Flachkabel: Breite in x-Richtung
  const k = new THREE.CatmullRomCurve3(p.map(e => new THREE.Vector3(...e.map(v => v * S)))), n = 30, pos = [], idx = [], uv = [], b = breite / 2 * S, d = 0.5 * S;
  for (let i = 0; i <= n; i++) { const o = k.getPoint(i / n), t = k.getTangent(i / n), s = new THREE.Vector3(1, 0, 0).addScaledVector(t, -t.x).normalize(), h = new THREE.Vector3().crossVectors(t, s).multiplyScalar(d); s.multiplyScalar(b);
    for (const [u, v] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { pos.push(o.x + s.x * u + h.x * v, o.y + s.y * u + h.y * v, o.z + s.z * u + h.z * v); uv.push(0, 0); } if (i) for (let q = 0; q < 4; q++) { const a = (i - 1) * 4 + q, c = (i - 1) * 4 + (q + 1) % 4; idx.push(a, c, a + 4, c, c + 4, a + 4); } }
  let geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); geo.setIndex(idx); geo = geo.toNonIndexed(); geo.computeVertexNormals(); const me = new THREE.Mesh(geo, m); g.add(me); const r = new THREE.Mesh(geo.clone(), m); const q = r.geometry.attributes.position.array; for (let i = 0; i < q.length; i += 9) for (let j = 0; j < 3; j++) [q[i + 3 + j], q[i + 6 + j]] = [q[i + 6 + j], q[i + 3 + j]]; r.geometry.computeVertexNormals(); g.add(r);
}
function beschriftung(b, h, malen) { const c = document.createElement('canvas'); c.width = b; c.height = h; malen(c.getContext('2d')); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return new THREE.MeshStandardMaterial({ map: t, roughness: 0.4 }); }

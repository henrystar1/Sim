/* Verbindet Editor, Simulation, 3D-Ansicht, Zeitstrahl und Downloads. */
const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
const speicher = { hol(k, sonst) { try { return JSON.parse(localStorage.getItem('sw_' + k)) ?? sonst; } catch { return sonst; } }, leg(k, v) { try { localStorage.setItem('sw_' + k, JSON.stringify(v)); return true; } catch { return false; } } };
const Z = { aufgabe: speicher.hol('aufgabe', 1), saat: speicher.hol('saat', 4), station: speicher.hol('station', 'A'), richtung: speicher.hol('richtung', 'innen'), faecher: speicher.hol('faecher', null), realistisch: speicher.hol('realistisch', false), werte: speicher.hol('werte', {}), regal: speicher.hol('regal', 'grau'), reiter: 'code' };
let sim, prog, ansicht, editor, laeuft = false, folgt = true, spielt = false, zeigeT = 0, versatz = 0, einzug = 0, kameraAn = [false, false], modus = [null, null], massAn = false, massP = [], blockCode = '';

// ---------- Werte des Roboters ----------
const WERTE = [['SPURWEITE', 'Spurweite (Mitte Rad bis Mitte Rad)', 'mm'], ['RAD_DURCHMESSER', 'Rad-Durchmesser', 'mm'], ['GABEL_UNTEN', 'Zinken über dem Boden, Gabel ganz unten', 'mm'], ['GABEL_MAX_MM', 'Gabel: höchster Wert', 'mm'], ['KAMERA_HOEHE', 'Kamera: Höhe der Linse', 'mm'], ['KAMERA_NEIGUNG', 'Kamera: Neigung nach unten', '°'], ['MOTOR_LEERLAUF', 'Motor: Leerlauf aus test.py', '°/s'], ['BESCHLEUNIGUNG', 'Beschleunigung', 'mm/s²'], ['BREMSUNG', 'Bremsung', 'mm/s²'], ['TEMPO', 'Standard-Tempo', '%'], ['TEMPO_DREHEN', 'Standard-Tempo beim Drehen', '%']];
const werte = () => ({ ...ROBOTER_STANDARD, ...Z.werte });
async function modul(n) { try { if (location.protocol !== 'file:') { const r = await fetch('roboter/' + n); if (r.ok) return await r.text(); } } catch { /* ohne Netz: eingebaute Fassung */ } return DATEIEN[n]; }
function configMitWerten(t) {
  const w = werte(), setz = (n, v) => { t = t.replace(new RegExp(`^(${n} = )[-\\d.]+`, 'm'), (m, a) => a + v); };
  for (const [n] of WERTE) if (!n.startsWith('KAMERA')) setz(n, Number.isInteger(w[n]) && ['SPURWEITE', 'RAD_DURCHMESSER'].includes(n) ? w[n].toFixed(1) : w[n]);
  return t.replace(/"hoehe": [\d.]+, "neigung": [\d.]+/g, `"hoehe": ${w.KAMERA_HOEHE}, "neigung": ${w.KAMERA_NEIGUNG}`);
}

// ---------- Editor ----------
const { StateEffect: SE, StateField: SF } = CM, setzMarke = SE.define();
const marke = SF.define({ create: () => CM.Decoration.none, update(d, tr) { d = d.map(tr.changes); for (const e of tr.effects) if (e.is(setzMarke)) { const { zeile, art } = e.value, doc = tr.state.doc; d = zeile >= 1 && zeile <= doc.lines ? CM.Decoration.set([CM.Decoration.line({ class: art }).range(doc.line(zeile).from)]) : CM.Decoration.none; } return d; }, provide: f => CM.EditorView.decorations.from(f) });
const BEFEHLE = [
  ['Fahren', [['antrieb.gerade(100)', 'mm vorwärts, negativ = rückwärts'], ['antrieb.drehen(90)', 'Grad auf der Stelle, positiv = rechts'], ['antrieb.kurve(150, 90)', 'Radius in mm, Grad'], ['antrieb.gerade(300, tempo=50)', 'langsamer fahren, Tempo 1 bis 100'], ['antrieb.gerade(300, wait=False)', 'losfahren und sofort weiter im Programm'], ['antrieb.fahren(40, 0)', 'Tempo und Lenkung, fährt bis bremsen()'], ['antrieb.bremsen()', 'sanft anhalten'], ['antrieb.reset()', 'strecke() und winkel() auf 0'], ['antrieb.strecke()', 'gefahrene mm'], ['antrieb.winkel()', 'gedrehte Grad'], ['antrieb.fertig()', 'True, wenn er steht']]],
  ['Gabel', [['gabel.auf_hoehe(60)', 'mm über der untersten Stellung'], ['gabel.auf_hoehe(60, wait=False)', 'Gabel fährt nebenher'], ['gabel.auf_hoehe(c.REGAL_MITTE + 8 - c.GABEL_UNTEN)', 'knapp über das mittlere Regalbrett'], ['kiste_aufnehmen(antrieb, gabel, 158)', 'Kiste vor der Gabel holen, 158 mm hinein'], ['kiste_abstellen(antrieb, gabel, 158)', 'Kiste auf die Workbench stellen'], ['gabel.hoehe()', 'aktuelle Höhe']]],
  ['Kamera', [['kiste_suchen(antrieb, kamera_rechts)', 'fährt geradeaus, bis die Kiste daneben ist'], ['kiste_suchen(antrieb, kamera_links, tempo=-40)', 'dasselbe rückwärts, links'], ['nummern = [k.nummer for k in kamera_links.karten()]', 'Punktekarten lesen'], ['kisten = kamera_rechts.kisten()', 'Liste mit abstand, winkel, hoehe'], ['kamera_rechts.vorschau("gruen", wait=False)', 'Kamerabild mit erkannten Kisten'], ['kamera_links.vorschau("punkte", wait=False)', 'Kamerabild mit erkannten Karten']]],
  ['Ablauf', [['for i in range(4):\n    ', '4-mal wiederholen'], ['for n in nummern:\n    ', 'für jede Nummer in der Liste'], ['while antrieb.strecke() < 200:\n    sleep(0.01)', 'solange die Bedingung stimmt'], ['while True:\n    ', 'für immer, Ende mit break'], ['if antrieb.strecke() > 100:\n    ', 'wenn'], ['else:\n    ', 'sonst'], ['def mein_block():\n    ', 'eigener Befehl'], ['sleep(0.5)', 'Sekunden warten'], ['warte_auf(antrieb, gabel)', 'bis beide fertig sind'], ['print("Hallo")', 'Text ausgeben']]]];
function baueEditor() {
  const vor = BEFEHLE.flatMap(([, l]) => l).map(([c, d]) => ({ label: c.split('\n')[0], apply: c, detail: d, type: 'function' })), extra = ['HALTEN', 'ROLLEN', 'c.REGAL_MITTE', 'c.WORKBENCH_HOEHE', 'c.GABEL_UNTEN', 'warte_auf', 'kamera_rechts', 'kamera_links'].map(l => ({ label: l, type: 'constant' }));
  editor = new CM.EditorView({ parent: $('#code'), state: CM.EditorState.create({ doc: speicher.hol('code', BEISPIELE.kiste), extensions: [CM.basicSetup, CM.python(), CM.indentUnit.of('    '), CM.keymap.of([CM.indentWithTab]), marke, CM.EditorView.contentAttributes.of({ autocapitalize: 'off', autocorrect: 'off', spellcheck: 'false', 'aria-label': 'Python-Programm' }),
    CM.autocompletion({ override: [k => { const w = k.matchBefore(/[\w.]+/); return w && (w.to - w.from > 1 || k.explicit) ? { from: w.from, options: [...vor, ...extra] } : null; }] }),
    CM.EditorView.updateListener.of(u => { if (u.docChanged) { clearTimeout(baueEditor.t); $('#gespeichert').textContent = ''; baueEditor.t = setTimeout(() => { $('#gespeichert').textContent = speicher.leg('code', code()) ? 'gespeichert' : 'nicht gespeichert, bitte herunterladen'; }, 500); if (u.transactions.some(t => t.isUserEvent('input') || t.isUserEvent('delete'))) markiere(0); } })] }) });
}
const code = () => editor.state.doc.toString();
const setzeCode = t => editor.dispatch({ changes: { from: 0, to: editor.state.doc.length, insert: t } });
function markiere(zeile, art = 'cm-jetzt', hin = false) { if (markiere.alt === zeile + art) return; markiere.alt = zeile + art; const e = [setzMarke.of({ zeile, art })]; if (hin && zeile >= 1 && zeile <= editor.state.doc.lines) e.push(CM.EditorView.scrollIntoView(editor.state.doc.line(zeile).from, { y: 'nearest', yMargin: 40 })); editor.dispatch({ effects: e }); }
function einfuegen(t) { // Befehl als neue Zeile mit passender Einrueckung
  const s = editor.state, z = s.doc.lineAt(s.selection.main.head), leer = !z.text.trim();
  let ein = z.text.match(/^ */)[0]; if (!leer && /:\s*(#.*)?$/.test(z.text)) ein += '    '; if (leer && s.selection.main.head > z.from) ein = ' '.repeat(s.selection.main.head - z.from); if (/^else:/.test(t)) ein = ein.slice(4);
  const x = t.split('\n').map(l => ein + l).join('\n'), von = leer ? z.from : z.to, neu = leer ? x : '\n' + x;
  editor.dispatch({ changes: { from: von, to: leer ? z.to : von, insert: neu }, selection: { anchor: von + neu.length }, scrollIntoView: true, userEvent: 'input' }); editor.focus();
}
const aktuellerCode = () => Z.reiter === 'bloecke' ? Bloecke.code() : code();

// ---------- Konsole ----------
function sag(t, art = '') { const k = $('#konsole'), unten = k.scrollTop + k.clientHeight > k.scrollHeight - 30, s = document.createElement('span'); s.className = art; s.textContent = t; k.append(s); while (k.childNodes.length > 600) k.firstChild.remove(); if (unten) k.scrollTop = k.scrollHeight; }

// ---------- Simulation ----------
const faecher = () => Z.faecher ?? neueAuslosung(Z.saat);
function winkelStart() { const i = Z.station === 'A' ? 0 : 180; return Z.richtung === 'innen' ? i : Z.richtung === 'aussen' ? i + 180 : +Z.richtung; }
function neueSim() {
  if (prog) prog.abbrechen(); prog = null; if (sim) sim.welt.free();
  sim = new Simulation(RAPIER, { aufgabe: Z.aufgabe, faecher: faecher(), station: Z.station, richtung: winkelStart(), werte: Z.werte, realistisch: Z.realistisch, saat: Z.saat });
  laeuft = false; folgt = true; spielt = false; zeigeT = 0; ereignisNr = 0; ansicht.aufbauen(sim); knoepfe(); punkte(); strahl(); massLoeschen();
}
let ereignisNr = 0;
async function start() {
  if (laeuft) { laeuft = false; prog.abbrechen(); sag('\nAngehalten.\n', 'leise'); ende(); return; }
  const quelle = aktuellerCode(); neueSim(); $('#konsole').textContent = ''; markiere(0);
  const m = exportiere(quelle); versatz = m.versatz; kameraWeg();
  const dat = { config: configMitWerten(await modul('config.py')), bloecke: await modul('bloecke.py') };
  prog = new Programm(sim, m.text, dat, { ausgabe: t => sag(t), vorschau: (nr, art) => { if (art === false) return; modus[nr] = art; kamera(nr, true); } });
  laeuft = true; knoepfe(); prog.start(); requestAnimationFrame(takt);
}
let letzterTakt = 0, rechnet = false;
async function takt(jetzt) {
  if (!laeuft || rechnet) return; const dt = Math.min(0.05, (jetzt - (letzterTakt || jetzt)) / 1000); letzterTakt = jetzt; rechnet = true;
  const p = prog, f = +$('#tempo').value; takt.rest = (takt.rest || 0) + dt * f; const bis = performance.now() + (f >= 100 ? 26 : 22); if (f >= 100) takt.rest = 99;
  while (takt.rest >= DT && performance.now() < bis && laeuft && p === prog) { await p.schritte(1); takt.rest -= DT; if (p.ende && (p.fehler || sim.t - p.nachlauf > 1) || sim.t >= FELD.laufzeit) break; }
  if (takt.rest > 0.1) takt.rest = 0; rechnet = false; if (!laeuft || p !== prog) return;
  while (ereignisNr < sim.ereignisse.length) { const e = sim.ereignisse[ereignisNr++]; sag(`${uhr(e.t)}  ${deutsch(e.text)}\n`, e.art); }
  if (folgt) { zeigeT = sim.t; zeigeZeit(); }
  if (p.fehler || (p.ende && p.nachlauf && sim.t - p.nachlauf > 1) || sim.t >= FELD.laufzeit) { if (sim.t >= FELD.laufzeit && !p.ende) sag('3 Minuten sind vorbei, der Lauf ist zu Ende.\n', 'warnung'); if (p.fehler) fehler(p.fehler); laeuft = false; if (!p.ende) p.abbrechen(); ende(); return; }
  requestAnimationFrame(takt);
}
function ende() { letzterTakt = 0; const p = punkte(); if (folgt) { zeigeT = sim.t; zeigeZeit(); } knoepfe(); strahl(); if (!prog?.fehler) sag(`Ergebnis: ${p.summe} von 100 Punkten nach ${uhr(sim.t)} Minuten.\n`, 'leise'); }
const deutsch = t => t.replace('Zusammenstoss', 'Zusammenstoß').replace(/Raeder/g, 'Räder').replace('haengt', 'hängt').replace('unveraendert', 'unverändert').replace('ausserhalb', 'außerhalb');
function fehler(f) {
  let z = f.zeile - versatz; const n = editor.state.doc.lines; if (z < 1 || z > n) z = 0;
  if (f.art === 'ImportError' && !z) { const m = f.text.match(/named (\w+)/), i = code().split('\n').findIndex(l => m && new RegExp('^\\s*(import|from)\\s+' + m[1]).test(l)); if (i >= 0) z = i + 1; }
  const name = f.text.match(/name '(\w+)'/), t = { NameError: name ? `Den Namen „${name[1]}“ gibt es nicht. Richtig geschrieben?` : f.text, SyntaxError: 'Hier stimmt etwas mit der Schreibweise nicht. Fehlt ein Doppelpunkt, eine Klammer oder ein Anführungszeichen? Manchmal liegt der Fehler auch eine Zeile weiter oben.', IndentationError: 'Die Einrückung passt nicht. Nach einem Doppelpunkt 4 Leerzeichen einrücken.', ZeroDivisionError: 'Durch 0 kann man nicht teilen.', ImportError: `${f.text}. Dieses Modul gibt es in der Simulation nicht.`, AttributeError: `Diesen Befehl gibt es nicht: ${f.text}` }[f.art] || f.text;
  sag(`\n${z && Z.reiter === 'code' ? 'Fehler in Zeile ' + z : 'Fehler'}: ${t}\n`, 'stoss'); if (z && Z.reiter === 'code') markiere(z, 'cm-falsch', true);
}

// ---------- Zeitstrahl ----------
const uhr = t => `${Math.floor(t / 60)}:${(t % 60).toFixed(1).padStart(4, '0').replace('.', ',')}`;
function zeigeZeit() {
  const b = sim.bilder; let lo = 0, hi = b.length - 1; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (b[m].t <= zeigeT + 1e-6) lo = m; else hi = m - 1; }
  const a = b[lo], n = b[lo + 1]; ansicht.zeige(a, n, n ? Math.min(1, Math.max(0, (zeigeT - a.t) / (n.t - a.t))) : 0);
  $('#zeit').textContent = uhr(zeigeT); if (Z.reiter === 'code' && !(prog?.fehler && folgt)) markiere(a.zeile ? a.zeile - versatz : 0, 'cm-jetzt', !editor.hasFocus); strahl();
}
function strahl() {
  const d = $('#strahl'), c = d.firstElementChild, r = Math.min(devicePixelRatio || 1, 2), B = d.clientWidth, H = d.clientHeight; if (!B) return; if (c.width !== Math.round(B * r) || c.height !== Math.round(H * r)) { c.width = Math.round(B * r); c.height = Math.round(H * r); }
  const x = c.getContext('2d'), max = dauer(), X = t => 8 + t / max * (B - 16); x.setTransform(r, 0, 0, r, 0, 0); x.clearRect(0, 0, B, H);
  x.fillStyle = '#48505b'; x.beginPath(); x.roundRect(8, H / 2 - 4, B - 16, 8, 4); x.fill(); x.fillStyle = '#8b95a1'; x.beginPath(); x.roundRect(8, H / 2 - 4, Math.max(0, X(sim.t) - 8), 8, 4); x.fill();
  x.font = '11px system-ui'; x.fillStyle = '#aab3bd'; x.textAlign = 'center'; const schritt = max > 90 ? 30 : max > 40 ? 10 : max > 15 ? 5 : 2; for (let t = schritt; t < max - schritt / 3; t += schritt) { x.fillRect(X(t), H / 2 + 6, 1, 4); x.fillText(`${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`, X(t), H - 3); }
  for (const e of sim.ereignisse) { if (e.art === 'info') continue; x.fillStyle = { stoss: '#ff6b61', warnung: '#ffc04d', punkt: '#5fd488' }[e.art]; x.fillRect(X(e.t) - 1.5, H / 2 - 13, 3, 17); }
  x.fillStyle = '#fff'; x.beginPath(); x.arc(X(zeigeT), H / 2, 8, 0, 7); x.fill(); d.setAttribute('aria-valuemax', max.toFixed(1)); d.setAttribute('aria-valuenow', zeigeT.toFixed(1)); d.setAttribute('aria-valuetext', uhr(zeigeT));
}
const dauer = () => laeuft ? Math.max(20, sim.t * 1.15) : Math.max(1, sim.t);
function spring(t) { zeigeT = Math.max(0, Math.min(sim.t, t)); folgt = laeuft && zeigeT > sim.t - 0.05; zeigeZeit(); knoepfe(); }
function knoepfe() { const s = $('#start'); s.textContent = laeuft ? 'Stopp' : 'Start'; s.classList.toggle('laeuft', laeuft); $('#spielen').disabled = sim.t < 0.1 || (laeuft && folgt); $('#spielen').textContent = spielt ? '❚❚' : '▶'; $('#spielen').setAttribute('aria-label', spielt ? 'Pause' : 'Aufnahme abspielen'); $('#live').hidden = !laeuft || folgt; }

// ---------- Punkte ----------
function punkte() { const p = sim.punkte(); $('#summe').textContent = p.summe; $('#punkte table').innerHTML = p.zeilen.map(z => `<tr class="${z.punkte ? 'ja' : ''}"><td>${deutsch(z.text)}</td><td>${z.punkte} / ${z.max}</td></tr>`).join(''); return p; }

// ---------- Kamerabilder ----------
function kamera(nr, an) { kameraAn[nr] = an; $('#k' + nr).setAttribute('aria-pressed', an); fensterSetzen(); }
function kameraWeg() { modus = [null, null]; }
function fensterSetzen() { const B = ansicht.B, H = ansicht.H, h = Math.round(Math.min(H * 0.55, B * 0.5, 400)), b = Math.round(h * 9 / 16); const w = $('#werkzeug').getBoundingClientRect(), hoch = w.height > 60; let x = hoch ? B - w.width - 20 : B - 10; for (const nr of [0, 1]) { if (!kameraAn[nr]) { ansicht.fenster[nr] = null; continue; } x -= b; ansicht.fenster[nr] = { x, y: hoch ? 62 : 64, b, h }; x -= 10; } ansicht.neu = true; }
function ueberlagerung() {
  const c = $('#ueber'), r = Math.min(devicePixelRatio || 1, 2), B = ansicht.B, H = ansicht.H; if (c.width !== Math.round(B * r) || c.height !== Math.round(H * r)) { c.width = Math.round(B * r); c.height = Math.round(H * r); }
  const x = c.getContext('2d'); x.setTransform(r, 0, 0, r, 0, 0); x.clearRect(0, 0, B, H); const live = Math.abs(zeigeT - sim.t) < 0.05;
  ansicht.fenster.forEach((f, nr) => { if (!f) return; x.strokeStyle = '#23272e'; x.lineWidth = 3; x.strokeRect(f.x, f.y, f.b, f.h); x.fillStyle = '#23272e'; x.fillRect(f.x, f.y + f.h - 22, f.b, 22); x.fillStyle = '#fff'; x.font = '12px system-ui'; x.textAlign = 'left'; x.fillText(nr ? 'Kamera links' : 'Kamera rechts', f.x + 7, f.y + f.h - 7);
    if (!live) return; const k = f.b / 648; x.save(); x.beginPath(); x.rect(f.x, f.y, f.b, f.h - 22); x.clip(); const schrift = (t, a, b) => { x.font = '600 11px system-ui'; const w = x.measureText(t).width + 6; a = Math.max(f.x + 2, Math.min(f.x + f.b - w - 2, a)); b = Math.max(f.y + 15, b); x.fillStyle = 'rgba(20,24,30,.82)'; x.fillRect(a, b - 12, w, 16); x.fillStyle = '#fff'; x.fillText(t, a + 3, b); };
    if (modus[nr] !== 'punkte') for (const q of messen(nr, 'k')) { const [a, b, w, h] = q.pixel; x.strokeStyle = '#ff2d2d'; x.lineWidth = 2; x.strokeRect(f.x + a * k, f.y + b * k, w * k, h * k); schrift(`${q.abstand.toFixed(0)} mm`, f.x + a * k, f.y + b * k - 5); }
    if (modus[nr] !== 'gruen') for (const q of messen(nr, 'p')) { x.strokeStyle = '#ff2d2d'; x.lineWidth = 2; x.beginPath(); q.ecken.forEach((e, i) => x[i ? 'lineTo' : 'moveTo'](f.x + e[0] * k, f.y + e[1] * k)); x.closePath(); x.stroke(); schrift('Karte ' + q.nummer, f.x + q.mitte[0] * k - 20, f.y + q.mitte[1] * k + 4); } x.restore(); });
  if (massP.length === 2) { const m = ansicht.aufSchirm(massP[0].p.clone().lerp(massP[1].p, 0.5)); if (m.vorne) { const t = massText(); x.font = '700 14px system-ui'; const w = x.measureText(t).width + 14; x.fillStyle = '#e11d48'; x.beginPath(); x.roundRect(m.x - w / 2, m.y - 30, w, 23, 5); x.fill(); x.fillStyle = '#fff'; x.textAlign = 'center'; x.fillText(t, m.x, m.y - 13.5); } }
}
// eigene Messung fuer die Anzeige, ohne den Zufall des Programms zu veraendern
function messen(nr, was) { const r = sim.opt.realistisch; sim.opt.realistisch = false; const e = was === 'k' ? sim.kisten_sehen(nr) : sim.karten_sehen(nr); sim.opt.realistisch = r; return e; }

// ---------- Massband ----------
const massText = () => { const [a, b] = massP; return `${Math.hypot(a.x - b.x, a.y - b.y, a.h - b.h).toFixed(1).replace('.', ',')} mm`; };
function massLoeschen() { massP = []; ansicht.bandZeigen([]); massAnzeige(); }
function massAnzeige() { const d = $('#mass'); d.hidden = !massAn; if (!massAn) return; if (massP.length < 2) { d.innerHTML = massP.length ? 'Zweiten Punkt antippen' : 'Ersten Punkt antippen'; return; } const [a, b] = massP, z = v => Math.abs(v).toFixed(1).replace('.', ','); d.innerHTML = `<b>${massText()}</b><small>quer ${z(a.x - b.x)} · längs ${z(a.y - b.y)} · Höhe ${z(a.h - b.h)}</small>`; }

// ---------- Herunterladen ----------
function herunter(name, daten, typ = 'text/x-python') { const a = document.createElement('a'); a.href = URL.createObjectURL(daten instanceof Blob ? daten : new Blob([daten], { type: typ })); a.download = name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 20000); }
async function zip() { const z = new JSZip(); for (const n of Object.keys(DATEIEN)) { const t = await modul(n); z.file(n, n === 'config.py' ? configMitWerten(t) : t); } herunter('roboter-dateien.zip', await z.generateAsync({ type: 'blob', compression: 'DEFLATE' })); }

// ---------- Bedienung ----------
function reiter(r) {
  if (r === Z.reiter) return; if (r === 'code' && !Bloecke.leer()) { const neu = Bloecke.code(); if (neu !== blockCode && (code().trim() === '' || code() === blockCode || confirm('Den Python-Code durch deine Blöcke ersetzen?'))) { setzeCode(neu); blockCode = neu; } }
  Z.reiter = r; $$('.reiter [data-r]').forEach(b => b.classList.toggle('an', b.dataset.r === r)); $('#code').hidden = $('#tasten').hidden = r !== 'code'; $('#bloecke').hidden = r !== 'bloecke';
  if (r === 'bloecke') { Bloecke.init($('#bloecke'), () => {}); Blockly.svgResize(Bloecke.w); }
}
function aufgabeSetzen(a) { Z.aufgabe = a; speicher.leg('aufgabe', a); $$('#aufgabe button').forEach(b => { b.classList.toggle('an', +b.dataset.w === a); b.setAttribute('aria-checked', +b.dataset.w === a); }); neueSim(); }
function aufbauZeigen() { $('#station').value = Z.station; $('#richtung').value = Z.richtung; $('#faecher').value = faecher().join(', '); $('#faecher-text').textContent = Z.aufgabe === 1 ? 'Kisten in Fach' : 'Karten 1 bis 5 zeigen Fach'; $('#realistisch').checked = Z.realistisch; $('#regalfarbe').value = Z.regal; const w = werte(); $('#werte').innerHTML = WERTE.map(([n, t, e]) => `<label>${t} (${e}) <input type="number" step="any" inputmode="decimal" data-n="${n}" value="${w[n]}"></label>`).join(''); $('#d-aufbau').showModal(); }
function aufbauLesen() {
  Z.station = $('#station').value; Z.richtung = $('#richtung').value; Z.realistisch = $('#realistisch').checked; Z.regal = $('#regalfarbe').value; const f = [...new Set($('#faecher').value.match(/[1-9]/g)?.map(Number) || [])];
  if (f.length === 5) { if (f.join() !== faecher().join()) Z.faecher = f; } else sag('Für den Aufbau braucht es genau 5 verschiedene Fächer von 1 bis 9. Die alte Auslosung bleibt.\n', 'warnung');
  Z.werte = {}; const g = { SPURWEITE: [80, 300], RAD_DURCHMESSER: [20, 120], GABEL_UNTEN: [5, 150], GABEL_MAX_MM: [10, 300], KAMERA_HOEHE: [50, 450], KAMERA_NEIGUNG: [0, 90], MOTOR_LEERLAUF: [200, 2000], BESCHLEUNIGUNG: [50, 5000], BREMSUNG: [50, 5000], TEMPO: [1, 100], TEMPO_DREHEN: [1, 100] };
  $$('#werte input').forEach(i => { const v = parseFloat(i.value), n = i.dataset.n; if (isFinite(v)) { const w = Math.max(g[n][0], Math.min(g[n][1], v)); if (w !== ROBOTER_STANDARD[n]) Z.werte[n] = w; } });
  for (const k of ['station', 'richtung', 'realistisch', 'werte', 'faecher', 'regal']) speicher.leg(k, Z[k]); ansicht.regalFarbe(Z.regal); neueSim();
}
function mattenbild(d) { const u = URL.createObjectURL(d); new THREE.TextureLoader().load(u, t => { t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; ansicht.matte.material.map = t; ansicht.matte.material.needsUpdate = true; ansicht.neu = true; URL.revokeObjectURL(u); }, undefined, () => sag('Dieses Bild konnte nicht geladen werden.\n', 'warnung')); }
function verdrahten() {
  $('#start').onclick = start; $('#auslosen').onclick = () => { Z.saat = Math.floor(Math.random() * 1e6); Z.faecher = null; speicher.leg('saat', Z.saat); speicher.leg('faecher', null); neueSim(); sag((Z.aufgabe === 1 ? 'Kisten stehen in Fach ' : 'Die Karten zeigen Fach ') + faecher().join(', ') + '.\n', 'leise'); };
  $$('#aufgabe button').forEach(b => { b.onclick = () => aufgabeSetzen(+b.dataset.w); }); $$('.reiter [data-r]').forEach(b => { b.onclick = () => reiter(b.dataset.r); });
  $('#aufbau').onclick = aufbauZeigen; $('#d-aufbau form').onsubmit = () => aufbauLesen(); $('#werte-zurueck').onclick = () => $$('#werte input').forEach(i => { i.value = ROBOTER_STANDARD[i.dataset.n]; }); $('#mattenbild').onchange = e => { if (e.target.files[0]) mattenbild(e.target.files[0]); };
  $('#datei').onclick = () => $('#d-datei').showModal(); $('#hilfe').onclick = () => $('#d-hilfe').showModal(); $$('dialog .zu').forEach(b => { b.onclick = () => b.closest('dialog').close(); }); $$('dialog').forEach(d => d.addEventListener('click', e => { if (e.target === d && d.id !== 'd-aufbau') d.close(); }));
  $('#lade-main').onclick = () => herunter('main.py', exportiere(aktuellerCode()).text); $('#zeig-main').onclick = () => { $('#d-main pre').textContent = exportiere(aktuellerCode()).text; $('#d-main').showModal(); }; $('#lade-zip').onclick = zip;
  $('#oeffnen').onchange = async e => { const d = e.target.files[0]; e.target.value = ''; if (!d) return; const r = importiere(await d.text()); if (Z.reiter !== 'code') { Z.reiter = 'x'; reiter('code'); } setzeCode(r.code); $('#d-datei').close(); sag(r.art === 'einfach' ? `${d.name} geöffnet. Die Imports sind ausgeblendet und kommen beim Herunterladen wieder dazu.\n` : `${d.name} geöffnet. Das Programm bringt eigene Imports mit und bleibt genau so.\n`, 'leise'); };
  $$('[data-bsp]').forEach(b => { b.onclick = () => { if (code().trim() && !Object.values(BEISPIELE).includes(code()) && !confirm('Dein jetziges Programm wird ersetzt. Weiter?')) return; if (Z.reiter !== 'code') { Z.reiter = 'x'; reiter('code'); } setzeCode(BEISPIELE[b.dataset.bsp]); $('#d-datei').close(); if (b.dataset.bsp !== 'leer') aufgabeSetzen(b.dataset.bsp === 'kiste' ? 1 : 2); }; });
  $('#befehle').innerHTML = BEFEHLE.map(([n, l], i) => `<h3>${n}</h3><div>${l.map(([c, d], j) => `<button data-i="${i},${j}"><code>${c.split('\n')[0].replace(/</g, '&lt;')}</code><small>${d}</small></button>`).join('')}</div>`).join(''); $('#befehle').onclick = e => { const b = e.target.closest('button'); if (!b) return; const [i, j] = b.dataset.i.split(','); $('#d-befehle').close(); einfuegen(BEFEHLE[i][1][j][0]); };
  $('#tasten').addEventListener('pointerdown', e => { if (e.target.closest('button') && !e.target.closest('.stark')) e.preventDefault(); }); $('#tasten').onclick = e => { const b = e.target.closest('button'); if (!b) return; const t = b.dataset.t; if (t === 'befehle') return $('#d-befehle').showModal(); if (t) ({ zurueck: CM.undo, vor: CM.redo, raus: CM.indentLess, rein: CM.indentMore })[t](editor); else { const z = b.dataset.z, s = editor.state.selection.main; editor.dispatch({ changes: { from: s.from, to: s.to, insert: z }, selection: { anchor: s.from + (/^(\(\)|"")$/.test(z) ? 1 : z.length) }, userEvent: 'input' }); } editor.focus(); };
  $$('#ansicht button').forEach(b => { b.onclick = () => { $$('#ansicht button').forEach(x => x.classList.toggle('an', x === b)); ansicht.blick(b.dataset.b); }; }); for (const nr of [0, 1]) $('#k' + nr).onclick = () => kamera(nr, !kameraAn[nr]); $('#massband').onclick = () => { massAn = !massAn; $('#massband').setAttribute('aria-pressed', massAn); massLoeschen(); };
  const c = $('#bild'); let druck = null; c.addEventListener('pointerdown', e => { druck = { x: e.clientX, y: e.clientY, n: (druck?.n || 0) + 1 }; }); c.addEventListener('pointerup', e => { if (druck && massAn && Math.hypot(e.clientX - druck.x, e.clientY - druck.y) < 8) { const r = c.getBoundingClientRect(), p = ansicht.tippe(e.clientX - r.left, e.clientY - r.top); if (p) { massP = massP.length === 2 ? [p] : [...massP, p]; ansicht.bandZeigen(massP); massAnzeige(); } } druck = null; });
  const st = $('#strahl'), zieh = e => { const r = st.getBoundingClientRect(); spielt = false; spring((e.clientX - r.left - 8) / (r.width - 16) * dauer()); }; st.addEventListener('pointerdown', e => { st.setPointerCapture(e.pointerId); zieh(e); st.onpointermove = zieh; }); for (const n of ['pointerup', 'pointercancel']) st.addEventListener(n, () => { st.onpointermove = null; }); st.addEventListener('keydown', e => { const d = { ArrowLeft: -0.1, ArrowRight: 0.1, PageDown: -5, PageUp: 5, Home: -999, End: 999 }[e.key]; if (d) { e.preventDefault(); spielt = false; spring(zeigeT + d); } });
  $('#spielen').onclick = () => { spielt = !spielt; if (spielt && zeigeT >= sim.t - 0.05) zeigeT = 0; folgt = false; knoepfe(); }; $('#live').onclick = () => { folgt = true; spielt = false; knoepfe(); };
  const g = $('#griff'); g.addEventListener('pointerdown', e => { g.setPointerCapture(e.pointerId); g.onpointermove = m => { $('#haupt').style.setProperty('--links', Math.max(20, Math.min(75, m.clientX / innerWidth * 100)) + '%'); }; }); g.addEventListener('pointerup', () => { g.onpointermove = null; });
  new ResizeObserver(() => { ansicht.groesse(); fensterSetzen(); if (Bloecke.w) Blockly.svgResize(Bloecke.w); }).observe($('#rechts')); new ResizeObserver(strahl).observe(st); document.addEventListener('visibilitychange', () => { letzterTakt = 0; });
}
let letztesBild = 0, letztePunkte = 0;
function schleife(jetzt) {
  const dt = Math.min(0.1, (jetzt - letztesBild) / 1000); letztesBild = jetzt;
  if (spielt) { zeigeT += dt * Math.min(20, +$('#tempo').value); if (zeigeT >= sim.t) { zeigeT = sim.t; spielt = false; folgt = true; knoepfe(); } zeigeZeit(); }
  if (laeuft && jetzt - letztePunkte > 400) { letztePunkte = jetzt; punkte(); if (!folgt) strahl(); }
  if (ansicht.zeichne()) ueberlagerung(); requestAnimationFrame(schleife);
}
(async () => {
  try {
    await RAPIER.init(); ansicht = new Ansicht($('#bild')); baueEditor(); ansicht.regalFarbe(Z.regal); ansicht.groesse(); verdrahten(); aufgabeSetzen(Z.aufgabe); $('#laden').remove(); ansicht.blick('schraeg'); requestAnimationFrame(schleife);
    sag('Bereit. Tippe auf Start, dann fährt das Beispiel.\n', 'leise');
  } catch (e) { console.error(e); $('#laden').textContent = 'Die 3D-Welt konnte nicht starten. Bitte die Seite neu laden oder einen aktuellen Browser mit WebGL verwenden. (' + e.message + ')'; }
})();

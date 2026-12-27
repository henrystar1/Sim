/* Python im Browser: macht aus dem einfachen Code eine echte main.py und fuehrt genau die aus. */

// ---------- main.py erzeugen ----------
const MARKE_AN = '# ----- Dein Programm -----', MARKE_AUS = '# ----- Ende -----';
function nurCode(q) { // Kommentare und Texte ausblenden, Laenge bleibt gleich
  return q.replace(/("""|''')[\s\S]*?\1|[rbf]*"(?:\\.|[^"\\\n])*"|[rbf]*'(?:\\.|[^'\\\n])*'|#[^\n]*/g, m => {
    if (/^f/i.test(m)) return m.replace(/[^\n{}\w.()[\], ]/g, ' '); // f-Texte koennen Namen enthalten
    return m.replace(/[^\n]/g, ' ');
  });
}
const benutzt = (code, name) => new RegExp('(?<![\\w.])' + name + '\\b').test(code);
const istKomplett = q => { const c = nurCode(q); return /\bAntrieb\s*\(\s*\)|\bGabel\s*\(\s*\)|\bKamera\s*\(\s*\d?\s*\)/.test(c); };

function exportiere(quelle) {
  quelle = quelle.replace(/\r\n?/g, '\n').replace(/\t/g, '    ').replace(/\s+$/, '');
  if (istKomplett(quelle)) return { text: quelle + '\n', versatz: 0, einzug: 0 };
  const c = nurCode(quelle), da = n => benutzt(c, n) && !new RegExp('(^|\\n)\\s*(def|class)\\s+' + n + '\\b').test(c);
  // eigene import-Zeilen des Programms nach oben ziehen (doppelte weglassen)
  const eigene = [], zeilen = quelle.split('\n').map(z => { if (/^(import|from)\s+[\w.]+/.test(z)) { eigene.push(z.trim()); return '#' + z; } return z; });
  const bloecke = ['kiste_suchen', 'kiste_aufnehmen', 'kiste_abstellen'].filter(da);
  const kam = { kamera: da('kamera'), kamera_rechts: da('kamera_rechts'), kamera_links: da('kamera_links') };
  const rechts = kam.kamera || kam.kamera_rechts, antrieb = da('antrieb') || bloecke.length > 0, gabel = da('gabel');
  const imp = [];
  const zeit = ['sleep', 'monotonic'].filter(da); if (zeit.length) imp.push(`from time import ${zeit.join(', ')}`);
  const mathe = ['pi', 'sin', 'cos', 'tan', 'atan2', 'radians', 'degrees', 'sqrt', 'hypot', 'floor', 'ceil'].filter(n => da(n) && !new RegExp('(^|\\n)\\s*' + n + '\\s*=').test(c));
  if (mathe.length) imp.push(`from math import ${mathe.join(', ')}`);
  for (const m of ['math', 'random']) if (new RegExp('(?<![\\w.])' + m + '\\.\\w').test(c)) imp.push('import ' + m);
  const block2 = [];
  if (/(?<![\w.])c\.[A-Z]/.test(c)) block2.push('import config as c');
  if (antrieb) block2.push('from antrieb import ' + ['Antrieb', ...['HALTEN', 'ROLLEN'].filter(da)].join(', '));
  if (bloecke.length) block2.push('from bloecke import ' + bloecke.join(', '));
  if (gabel) block2.push('from gabel import Gabel');
  if (rechts || kam.kamera_links) block2.push('from kamera import Kamera');
  if (da('warte_auf')) block2.push('from regelung import warte_auf');
  for (const e of eigene) if (![...imp, ...block2].includes(e) && !/^from (antrieb|gabel|kamera|bloecke|regelung) import|^import config as c$/.test(e) && !(/^from (time|math) import/.test(e) && e.split('import')[1].split(',').every(n => [...zeit, ...mathe].includes(n.trim())))) imp.push(e);
  const kopf = ['"""main.py fuer den Roboter, erstellt im Smart-Warehouse-Simulator."""', ...imp];
  if (imp.length && block2.length) kopf.push('');
  kopf.push(...block2, '');
  if (antrieb) kopf.push('antrieb = Antrieb()');
  if (gabel) kopf.push('gabel = Gabel()');
  if (kam.kamera_rechts) kopf.push('kamera_rechts = Kamera(0)');
  if (kam.kamera) kopf.push(kam.kamera_rechts ? 'kamera = kamera_rechts' : 'kamera = Kamera(0)');
  if (kam.kamera_links) kopf.push('kamera_links = Kamera(1)');
  if (antrieb || gabel || rechts || kam.kamera_links) kopf.push('');
  kopf.push('try:');
  if (gabel && !/\bgabel\s*\.\s*referenzieren\b/.test(c)) kopf.push('    gabel.referenzieren()');
  const kameras = [rechts && (kam.kamera_rechts ? 'kamera_rechts' : 'kamera'), kam.kamera_links && 'kamera_links'].filter(Boolean);
  for (const k of kameras) if (!new RegExp('\\b' + k + '\\s*\\.\\s*starten\\b').test(c)) kopf.push(`    ${k}.starten()`);
  kopf.push('    ' + MARKE_AN);
  // Einruecken, aber nicht innerhalb von mehrzeiligen Texten
  let drin = false, q = null;
  const rumpf = zeilen.map(z => {
    const war = drin; for (const m of z.replace(/#(?![^"']*["']).*$/, '').matchAll(/"""|'''/g)) { if (!drin) { drin = true; q = m[0]; } else if (m[0] === q) drin = false; }
    return war || !z.trim() ? z : '    ' + z;
  });
  const leer = !zeilen.some(z => z.trim() && !z.trim().startsWith('#'));
  const fuss = [...(leer ? ['    pass'] : []), '    ' + MARKE_AUS, 'finally:'];
  if (antrieb) fuss.push('    antrieb.stop()'); if (gabel) fuss.push('    gabel.aus()'); for (const k of kameras) fuss.push(`    ${k}.aus()`);
  if (fuss[fuss.length - 1] === 'finally:') fuss.push('    pass');
  return { text: [...kopf, ...rumpf, ...fuss].join('\n') + '\n', versatz: kopf.length, einzug: 4 };
}

// ---------- vorhandene main.py einlesen ----------
const ausruecken = z => { const v = z.filter(x => x.trim()), n = v.length ? Math.min(...v.map(x => x.match(/^ */)[0].length)) : 0; return z.map(x => x.slice(Math.min(n, x.match(/^ */)[0].length))); };
function importiere(text) {
  text = text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').replace(/\t/g, '    ');
  let z = text.split('\n');
  const a = z.findIndex(x => x.trim() === MARKE_AN), b = z.findIndex(x => x.trim() === MARKE_AUS);
  if (a >= 0 && b > a) {
    let r = ausruecken(z.slice(a + 1, b)).map(x => x.replace(/^#(?=(import|from) )/, ''));
    if (r.join('').trim() === 'pass') r = [];
    return { code: r.join('\n').trim() + '\n', art: 'einfach' };
  }
  // Eigenes Programm: Kopf und Schluss abnehmen, wenn sie nur das Uebliche enthalten
  const kopie = [...z], c = nurCode(text).split('\n');
  const t = c.findIndex(x => /^try:\s*$/.test(x)), f = c.findIndex((x, i) => i > t && /^finally:\s*$/.test(x));
  if (t >= 0 && f > t && !c.slice(t, f).some(x => /^except\b/.test(x))) {
    const ende = z.slice(f + 1).filter(x => x.trim() && !x.trim().startsWith('#'));
    if (ende.every(x => /^\s+(antrieb\.(stop|bremsen)|gabel\.(aus|stop)|\w+\.aus)\(\)\s*$|^\s+pass\s*$/.test(x))) z = [...z.slice(0, t), ...ausruecken(z.slice(t + 1, f))];
    else return { code: text.trim() + '\n', art: 'komplett' };
  }
  let r = z.join('\n').replace(/^\s*("""|''')[\s\S]*?\1\n?/, '');
  r = r.split('\n').filter(x => !/^(from (antrieb|gabel|kamera|bloecke|regelung|time) import .*|import (config as c|config|time))\s*(#.*)?$/.test(x)
    && !/^(antrieb = Antrieb\(\)|gabel = Gabel\(\)|kamera(_rechts)? = Kamera\(0?\)|kamera_links = Kamera\(1\)|kamera = kamera_rechts)\s*(#.*)?$/.test(x)).join('\n').replace(/\n{3,}/g, '\n\n').trim() + '\n';
  return istKomplett(r) ? { code: kopie.join('\n').trim() + '\n', art: 'komplett' } : { code: r, art: 'einfach' };
}

// ---------- Module fuer die Simulation ----------
const SIM_MODULE = {
  regelung: `
def warte_auf(*teile):
    for teil in teile:
        teil.warten()
`,
  antrieb: `
import _sim
import config as c
HALTEN = "halten"
ROLLEN = "rollen"
class Antrieb:
    def gerade(self, mm, tempo=c.TEMPO, dann=HALTEN, wait=True):
        _sim.ruf("gerade", mm, tempo, dann)
        if wait: self.warten()
    def drehen(self, grad, tempo=c.TEMPO_DREHEN, dann=HALTEN, wait=True):
        _sim.ruf("drehen", grad, tempo, dann)
        if wait: self.warten()
    def kurve(self, radius_mm, grad, tempo=c.TEMPO, dann=HALTEN, wait=True):
        _sim.ruf("kurve", radius_mm, grad, tempo, dann)
        if wait: self.warten()
    def bremsen(self, wait=True):
        _sim.ruf("bremsen")
        if wait: self.warten()
    def fahren(self, tempo, lenkung=0):
        _sim.ruf("fahren", tempo, lenkung)
    def stop(self):
        _sim.ruf("stop")
    def warten(self):
        _sim.warte("antrieb")
    def fertig(self):
        return _sim.ruf("fertig", "antrieb")
    def reset(self):
        _sim.ruf("reset")
    def strecke(self):
        return _sim.ruf("strecke")
    def winkel(self):
        return _sim.ruf("winkel")
`,
  gabel: `
import _sim
import config as c
class Gabel:
    def __init__(self):
        self._null = False
    def referenzieren(self):
        _sim.ruf("referenz")
        _sim.warte("gabel")
        self._null = True
    def auf_hoehe(self, mm, tempo=c.GABEL_TEMPO, wait=True):
        if not self._null:
            raise RuntimeError("Erst referenzieren() aufrufen")
        if not 0 <= mm <= c.GABEL_MAX_MM:
            print(f"Gabel: {mm} mm geht nicht, erlaubt ist 0 bis {c.GABEL_MAX_MM}")
            mm = max(0, min(c.GABEL_MAX_MM, mm))
        _sim.ruf("gabel", mm, tempo)
        if wait: self.warten()
    def hoehe(self):
        if not self._null:
            raise RuntimeError("Erst referenzieren() aufrufen")
        return _sim.ruf("hoehe")
    def warten(self):
        _sim.warte("gabel")
    def fertig(self):
        return _sim.ruf("fertig", "gabel")
    def stop(self):
        _sim.ruf("gabelstop")
    def aus(self):
        _sim.ruf("gabelstop")
`,
  kamera: `
import _sim
class Kiste:
    def __init__(self, d):
        self.abstand, self.winkel, self.hoehe, self.pixel, self.am_rand = d
    def __repr__(self):
        return "Kiste(abstand=" + str(round(self.abstand)) + ", winkel=" + str(round(self.winkel, 1)) + ", hoehe=" + str(round(self.hoehe)) + ")"
class Karte:
    def __init__(self, d):
        self.nummer, self.mitte, self.fehler = d
    def __repr__(self):
        return "Karte(" + str(self.nummer) + ")"
class Bild:
    shape = (1152, 648, 3)
class Kamera:
    def __init__(self, nummer=0):
        self.nummer = nummer
        self._an = False
    def starten(self):
        if not self._an:
            self._an = True
            _sim.schlafen(0.7)
    def aus(self):
        self.vorschau_aus()
        self._an = False
    def licht_sperren(self):
        self.starten()
        _sim.schlafen(0.2)
    def bild(self):
        self.starten()
        _sim.schlafen(0.033)
        return Bild()
    def foto(self, name="foto.jpg"):
        self.starten()
        print("Foto", name, "speichert nur der echte Roboter")
    def kisten(self, hoehe=None, toleranz=30, bild=None):
        if bild is None: self.bild()
        _sim.schlafen(0.02)
        return [Kiste(d) for d in _sim.ruf("kisten", self.nummer, hoehe, toleranz)]
    def karten(self, bilder=3):
        self.starten()
        _sim.schlafen(0.15 * bilder)
        return [Karte(d) for d in _sim.ruf("karten", self.nummer)]
    def karte(self, bilder=3):
        k = self.karten(bilder)
        if not k: return None
        return min(k, key=lambda e: (e.mitte[0] - 324) ** 2 + (e.mitte[1] - 576) ** 2)
    def linien_abweichung(self, bild=None):
        self.bild()
        return None
    def vorschau(self, modus=None, wait=True):
        self.starten()
        _sim.ruf("vorschau", self.nummer, modus)
    def vorschau_aus(self):
        _sim.ruf("vorschau", self.nummer, False)
`,
};

class Programm {
  /* sim: Simulation, main: fertige main.py, dateien: {config, bloecke}, aus: Textausgabe, vorschau(nr, modus) */
  constructor(sim, main, dateien, ruf) {
    this.sim = sim; this.main = main; this.dateien = dateien; this.ruf = ruf; this.warter = null; this.ende = false; this.fehler = null; this.rechnet = true; this.weckRufe = []; this.schuld = 0;
  }
  _ruhe() { this.rechnet = false; const w = this.weckRufe; this.weckRufe = []; w.forEach(f => f()); }
  _warteBis(bedingung) { return new Promise(res => { this.warter = { bedingung, res }; this._ruhe(); }); }
  start() {
    const S_ = this.sim, P = this, js = Sk.ffi.remapToJs, py = Sk.ffi.remapToPy, dat = this.dateien;
    const zahl = (v, was) => { const n = js(v); if (typeof n !== 'number' || !isFinite(n)) throw new Sk.builtin.TypeError(`${was} muss eine Zahl sein, nicht ${n === null ? 'None' : JSON.stringify(n)}`); return n; };
    const bis = f => Sk.misceval.promiseToSuspension(P._warteBis(f).then(() => Sk.builtin.none.none$));
    const spaeter = sek => { const z = S_.t + sek; return bis(() => S_.t >= z - 1e-9); };
    const befehle = {
      gerade: (a, b, d) => S_.gerade(zahl(a, 'mm'), zahl(b, 'tempo'), js(d)), drehen: (a, b, d) => S_.drehen(zahl(a, 'grad'), zahl(b, 'tempo'), js(d)),
      kurve: (a, b, t, d) => S_.kurve(zahl(a, 'radius_mm'), zahl(b, 'grad'), zahl(t, 'tempo'), js(d)), bremsen: () => S_.bremsen(), fahren: (a, b) => S_.fahren(zahl(a, 'tempo'), zahl(b, 'lenkung')),
      stop: () => S_.stopAntrieb(), reset: () => S_.reset(), strecke: () => S_.strecke(), winkel: () => S_.winkel(),
      fertig: a => js(a) === 'gabel' ? !S_.g.aktiv : S_.antriebFertig(), referenz: () => S_.gabelReferenz(), gabel: (a, t) => S_.gabelZiel(zahl(a, 'mm'), zahl(t, 'tempo')),
      hoehe: () => S_.gabelHoehe(), gabelstop: () => { S_.g.aktiv = false; },
      vorschau: (n, m) => { P.ruf.vorschau?.(js(n), js(m)); },
    };
    const mess = new Set(['strecke', 'winkel', 'fertig', 'hoehe', 'fahren']);
    const modSim = () => {
      const m = {};
      m.ruf = new Sk.builtin.func((name, ...a) => {
        const n = js(name);
        if (n === 'kisten') return new Sk.builtin.list(S_.kisten_sehen(js(a[0]), js(a[1]), js(a[2])).map(k => new Sk.builtin.tuple([new Sk.builtin.float_(k.abstand), new Sk.builtin.float_(k.winkel), new Sk.builtin.float_(k.hoehe), new Sk.builtin.tuple(k.pixel.map(v => new Sk.builtin.int_(v))), py(k.am_rand)])));
        if (n === 'karten') return new Sk.builtin.list(S_.karten_sehen(js(a[0])).map(k => new Sk.builtin.tuple([new Sk.builtin.int_(k.nummer), new Sk.builtin.tuple(k.mitte.map(v => new Sk.builtin.float_(v))), new Sk.builtin.float_(k.fehler)])));
        const r = befehle[n](...a), erg = () => r === undefined ? Sk.builtin.none.none$ : typeof r === 'number' ? new Sk.builtin.float_(r) : py(r);
        if (mess.has(n) && (P.schuld += 0.003) >= DT) { P.schuld = 0; const e = erg(); return Sk.misceval.chain(spaeter(DT), () => e); } // Messen kostet etwas Zeit
        return erg();
      });
      m.warte = new Sk.builtin.func(w => { const a = js(w) === 'antrieb' ? () => S_.antriebFertig() : () => !S_.g.aktiv; return a() ? Sk.builtin.none.none$ : bis(a); });
      m.schlafen = new Sk.builtin.func(s => { const n = zahl(s, 'Sekunden'); return n > 0 ? spaeter(n) : Sk.builtin.none.none$; });
      return m;
    };
    const modTime = () => { const m = modSim(); const t = () => new Sk.builtin.float_(S_.t); return { sleep: m.schlafen, time: new Sk.builtin.func(() => { P.schuld += 0.003; if (P.schuld >= DT) { P.schuld = 0; return Sk.misceval.chain(spaeter(DT), t); } return t(); }), monotonic: new Sk.builtin.func(() => { P.schuld += 0.003; if (P.schuld >= DT) { P.schuld = 0; return Sk.misceval.chain(spaeter(DT), t); } return t(); }) }; };
    globalThis.__simModul = modSim; globalThis.__zeitModul = modTime;
    const extra = { 'src/lib/_sim.js': 'var $builtinmodule = function(){ return globalThis.__simModul(); };', 'src/lib/time.js': 'var $builtinmodule = function(){ return globalThis.__zeitModul(); };' };
    for (const [n, q] of Object.entries(SIM_MODULE)) extra[`src/lib/${n}.py`] = q;
    for (const [n, q] of Object.entries(dat)) extra[`src/lib/${n}.py`] = q;
    Sk.configure({
      output: t => P.ruf.ausgabe?.(t), __future__: Sk.python3, yieldLimit: 25, execLimit: null, killableWhile: true, killableFor: true,
      read: f => { if (f in extra) return extra[f]; if (f === 'src/builtin/time.js' || !Sk.builtinFiles?.files[f]) throw new Error('Datei fehlt: ' + f); return Sk.builtinFiles.files[f]; },
      inputfun: () => '', inputfunTakesPrompt: true,
    });
    const zeile = r => { let z = 0; for (let e = r; e; e = e.child) if (e.$filename === '<stdin>.py' || e.$filename === 'main.py') z = e.$lineno; if (z) S_.zeile = z; };
    Sk.misceval.asyncToPromise(() => Sk.importMainWithBody('<stdin>', false, this.main, true), {
      '*': r => { zeile(r); if (P.tot) return new Promise(() => {}); if (r.data.type === 'Sk.yield' || r.data.type === 'Sk.delay') return P._warteBis((z => () => S_.t >= z)(S_.t + 0.01)).then(() => r.resume()); return null; },
    }).then(() => { P.ende = true; P._ruhe(); }, e => { P.ende = true; P.fehler = P._fehlerText(e); P._ruhe(); });
  }
  _fehlerText(e) {
    if (e instanceof Sk.builtin.BaseException) {
      const art = e.tp$name, text = e.args?.v?.[0] ? String(Sk.ffi.remapToJs(e.args.v[0])) : '';
      const tb = [...(e.traceback || [])].filter(t => /<stdin>/.test(t.filename)); let zeile = tb.length ? tb[0].lineno : (e.$lineno ?? e.lineno ?? 0);
      if (!zeile && art === 'SyntaxError') zeile = Sk.ffi.remapToJs(e.lineno || e.$lineno) || 0;
      return { art, text, zeile };
    }
    return { art: 'Fehler', text: String(e && e.message || e), zeile: 0 };
  }
  /* rechnet n Physikschritte und laesst Python dazwischen reagieren */
  async schritte(n) {
    for (let i = 0; i < n && !this.tot; i++) {
      if (this.rechnet) await new Promise(r => this.weckRufe.push(r));
      if (this.tot) return;
      const w = this.warter;
      if (w && w.bedingung()) { this.warter = null; this.rechnet = true; w.res(); i--; continue; }
      if (this.ende && !this.nachlauf) this.nachlauf = this.sim.t;
      this.sim.schritt();
    }
  }
  abbrechen() { this.tot = true; this._ruhe(); }
}
if (typeof module !== 'undefined') module.exports = { exportiere, importiere, Programm };

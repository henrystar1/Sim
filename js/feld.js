/* Spielfeld WRO 2027 Future Engineers "Smart Warehouse". Alle Masse in mm.
   Quelle: Game Rules (2.11.2026) und die Original-3D-Dateien von HP Robots.
   Koordinaten: x von Seite A (Karten 1-3) nach C, y vom hinteren Rand zur Workbench.
   Winkel: 0 Grad = +x, 90 Grad = +y (zur Workbench). */
const FELD = {
  breite: 2286, laenge: 2362, bande: { hoehe: 100, dicke: 20 },
  regal: { tiefe: 120, ebenen: [135, 225, 315], brett: 15, pfosten: 15, teilung: 315, laenge: 960, y0: 400 },
  reihen: [623, 1143, 1663],                 // Mitte der Regalreihen
  facherY: [1195, 880, 565],                 // Mitte der Faecher, Workbench-Seite zuerst
  werkbank: { x: 1143, y0: 2242, y1: 2362, laenge: 720, hoehe: 45 },
  kiste: { laenge: 100, breite: 80, hoehe: 50, tunnel: 10.2, bein: 12.5, wand: 5, masse: 0.063, farbe: 0x00d072 },
  stationen: {
    A: { x0: 92, y0: 1834, x1: 219, y1: 1989 },
    C: { x0: 2067, y0: 1834, x1: 2194, y1: 1989 } },
  karten: { 1: [226, 2227], 2: [375, 2227], 3: [536, 2227], 4: [1764, 2227], 5: [1919, 2227], 6: [2080, 2227] },
  werkbankZone: { x0: 650, y0: 1916, x1: 1636, y1: 2362 },
  lagerGrenze: 1360,                         // y kleiner = Lagerzone
  laufzeit: 180,
};
/* Fach 1..9 -> Mitte (x, y). 1, 4, 7 sind die Faecher an der Workbench-Seite. */
function fachMitte(n) { const i = n - 1; return [FELD.reihen[Math.floor(i / 3)], FELD.facherY[i % 3]]; }

/* Punkte der offiziellen Karten, Karte hochkant (0..1) */
const KARTEN_MUSTER = (() => {
  const L = 0.13, M = 0.5, R = 0.87, O = 0.25, U = 0.75;
  return { 1: [[M, M]], 2: [[R, O], [L, U]], 3: [[R, O], [M, M], [L, U]], 4: [[L, O], [R, O], [L, U], [R, U]],
    5: [[L, O], [R, O], [M, M], [L, U], [R, U]], 6: [[L, O], [R, O], [L, M], [R, M], [L, U], [R, U]],
    7: [[L, O], [R, O], [L, M], [M, M], [R, M], [L, U], [R, U]],
    8: [[L, O], [M, O], [R, O], [L, M], [R, M], [L, U], [M, U], [R, U]],
    9: [[L, O], [M, O], [R, O], [L, M], [M, M], [R, M], [L, U], [M, U], [R, U]] };
})();

/* Euer Roboter, aus den Fotos vermessen (LEGO-Raster = 8 mm). Alle x ab der Radachse, vorne = +x,
   seitlich: z nach rechts. Diese Werte lassen sich auf der Seite unter "Roboter" aendern. */
const ROBOTER_STANDARD = {
  SPURWEITE: 170, RAD_DURCHMESSER: 56, MASSE_KG: 1.5,
  TEMPO: 100, TEMPO_DREHEN: 60, BESCHLEUNIGUNG: 900, BREMSUNG: 700, DREH_BESCHLEUNIGUNG: 700, MOTOR_LEERLAUF: 1050,
  GABEL_UNTEN: 40, GABEL_MAX_MM: 215, GABEL_TEMPO: 100, GABEL_BESCHLEUNIGUNG: 600,
  KAMERA_HOEHE: 314, KAMERA_NEIGUNG: 48, KAMERA_VOR_ACHSE: 2, KAMERA_BLICKWINKEL: 102, KAMERA_SEITLICH: 58,
};
const ROBOTER_FORM = {
  turm: { x0: -65, x1: 23, z: 28, y0: 31, y1: 271 },
  aufbau: { x0: -45, x1: 12, z: 28, y0: 271, y1: 325 },
  fahrwerk: { x0: -66, x1: 30, z: 72, y0: 4, y1: 44 },
  rad: { breite: 26 },
  gabel: { platte: [23, 37], spitze: 156, hinten: { platte: [-79, -65], spitze: -195 }, zinkenZ: 18.2, zinkenBreite: 10.5, dicke: 4, haken: 6, hakenLaenge: 4 },
  kugelX: -70, kugelZ: 53,
};
if (typeof module !== 'undefined') module.exports = { FELD, fachMitte, KARTEN_MUSTER, ROBOTER_STANDARD, ROBOTER_FORM };

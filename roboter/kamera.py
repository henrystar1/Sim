"""Kameras und Bilderkennung, keine Motoren.

    kamera = Kamera(0)
    kamera.starten()
    kamera.vorschau("gruen", wait=False)   Fenster auf, Programm laeuft weiter
    kamera.vorschau_aus()                  Fenster wieder zu
    kamera.kisten()                        alle gruenen Kisten, naechste zuerst
    kamera.kisten(hoehe=c.REGAL_MITTE)     nur Kisten auf der mittleren Ebene
    kamera.karten()                        alle Punktekarten, von links nach rechts
    kamera.karte()                         nur eine Karte (die in der Bildmitte)
"""
import os
import subprocess
import sys
from collections import Counter
from dataclasses import dataclass
from math import atan2, cos, degrees, hypot, radians, sin, tan
from threading import Event, Thread
from time import sleep

import cv2
import numpy as np
from picamera2 import Picamera2

import config as c

MIN_FLAECHE = 600      # Pixel, kleinere Flecken sind Rauschen
KARTE_PIXEL = 360      # lange Seite der entzerrten Karte (120 mm)
VORSCHAU_FPS = 12      # Bilder pro Sekunde, wenn die Vorschau nebenher laeuft

# Punkte der offiziellen WRO-Karten, Karte hochkant: (x, y) von 0 bis 1
_L, _M, _R = 0.13, 0.5, 0.87      # Spalten
_O, _U = 0.25, 0.75               # Zeilen oben und unten
MUSTER = {
    1: [(_M, _M)],
    2: [(_R, _O), (_L, _U)],
    3: [(_R, _O), (_M, _M), (_L, _U)],
    4: [(_L, _O), (_R, _O), (_L, _U), (_R, _U)],
    5: [(_L, _O), (_R, _O), (_M, _M), (_L, _U), (_R, _U)],
    6: [(_L, _O), (_R, _O), (_L, _M), (_R, _M), (_L, _U), (_R, _U)],
    7: [(_L, _O), (_R, _O), (_L, _M), (_M, _M), (_R, _M), (_L, _U), (_R, _U)],
    8: [(_L, _O), (_M, _O), (_R, _O), (_L, _M), (_R, _M), (_L, _U), (_M, _U), (_R, _U)],
    9: [(x, y) for y in (_O, _M, _U) for x in (_L, _M, _R)],
}


@dataclass
class Kiste:
    abstand: float     # mm ab Mitte der Radachse, am Boden gemessen
    winkel: float      # Grad, rechts positiv -> direkt fuer antrieb.drehen()
    hoehe: float       # mm, Unterkante ueber dem Boden
    pixel: tuple       # (x, y, breite, hoehe) im Bild
    am_rand: bool      # vom Bildrand abgeschnitten: Werte ungenau


@dataclass
class Karte:
    nummer: int        # Anzahl der Punkte = Nummer des Regalfachs (1..9)
    mitte: tuple       # (x, y) im Bild
    ecken: np.ndarray  # im Bild
    fehler: float      # Abweichung vom offiziellen Muster, klein = sicher


class Kamera:
    def __init__(self, nummer=0):
        self.nummer = nummer
        self._werte = c.KAMERAS[nummer]
        self._laeuft = False
        self.cam = None
        self._fenster = None
        self._fenster_ende = Event()

    # ---------- An und aus ----------
    def starten(self):
        """Kamera einschalten. Dauert etwa eine Sekunde, also vor dem Start machen."""
        if self._laeuft:
            return
        gefunden = Picamera2.global_camera_info()
        if self.nummer >= len(gefunden):
            raise RuntimeError(f"Kamera {self.nummer} nicht gefunden, "
                               f"angeschlossen: {len(gefunden)}")
        self.cam = Picamera2(self.nummer)
        b, h = self.cam.camera_properties["PixelArraySize"]
        # raw = halbe Sensorgroesse: nur so bleibt der volle Weitwinkel erhalten.
        # Bei kleinen Bildern schneidet die Kamera sonst den Rand ab.
        self.cam.configure(self.cam.create_video_configuration(
            main={"format": "RGB888", "size": (b // 8 * 2, h // 8 * 2)},
            raw={"size": (b // 2, h // 2)}))
        if "AfMode" in self.cam.camera_controls:
            self.cam.set_controls({"AfMode": 2})  # dauernd scharf stellen
        self.cam.start()
        self._laeuft = True
        sleep(0.7)  # Helligkeit und Farbe einpendeln lassen

    def aus(self):
        self.vorschau_aus()
        if self._laeuft:
            self._laeuft = False
            self.cam.stop()
            self.cam.close()

    def licht_sperren(self):
        """Helligkeit und Weissabgleich festhalten, damit Farben gleich bleiben.
        Nach starten() aufrufen, waehrend die Kamera das Spielfeld sieht."""
        self.starten()
        m = self.cam.capture_metadata()
        self.cam.set_controls({"AeEnable": False, "AwbEnable": False,
                               "ExposureTime": m["ExposureTime"],
                               "AnalogueGain": m["AnalogueGain"],
                               "ColourGains": m["ColourGains"]})
        sleep(0.2)

    def bild(self):
        """Aktuelles Bild, aufrecht gedreht. Startet die Kamera, falls noetig."""
        self.starten()
        bild = self.cam.capture_array()
        drehung = {90: cv2.ROTATE_90_CLOCKWISE, 180: cv2.ROTATE_180,
                   270: cv2.ROTATE_90_COUNTERCLOCKWISE}.get(self._werte["drehen"])
        return bild.copy() if drehung is None else cv2.rotate(bild, drehung)

    def foto(self, name="foto.jpg"):
        cv2.imwrite(name, self.bild())
        print("Gespeichert:", name)

    # ---------- Gruene Kisten ----------
    def kisten(self, hoehe=None, toleranz=30, bild=None):
        """Liste aller gruenen Kisten, naechste zuerst (leer, wenn keine da ist).
        hoehe: nur Kisten, deren Unterkante so viele mm ueber dem Boden ist."""
        bild = self.bild() if bild is None else bild
        bh, bb = bild.shape[:2]
        maske = self._gruen_maske(bild)
        konturen, _ = cv2.findContours(maske, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
        gefunden = []
        for kontur in konturen:
            x, y, b, h = cv2.boundingRect(kontur)
            flaeche = cv2.contourArea(kontur)
            if flaeche < MIN_FLAECHE or flaeche < 0.5 * b * h:
                continue
            am_rand = x <= 2 or y <= 2 or x + b >= bb - 2 or y + h >= bh - 2
            unten = self._unterkante(maske, kontur, (x, y, b, h))
            kiste = self._vermessen((x, y, b, h), unten, bb, bh, am_rand, hoehe, toleranz)
            if kiste is not None:
                gefunden.append(kiste)
        return sorted(gefunden, key=lambda k: k.abstand)

    @staticmethod
    def _gruen_maske(bild):
        hsv = cv2.cvtColor(cv2.GaussianBlur(bild, (5, 5), 0), cv2.COLOR_BGR2HSV)
        maske = cv2.inRange(hsv, np.array(c.GRUEN_VON), np.array(c.GRUEN_BIS))
        maske = cv2.morphologyEx(maske, cv2.MORPH_OPEN, np.ones((5, 5), np.uint8))
        return cv2.morphologyEx(maske, cv2.MORPH_CLOSE, np.ones((9, 9), np.uint8))

    @staticmethod
    def _unterkante(maske, kontur, pixel):
        """(Mitte, Breite) der Kiste kurz ueber der Unterkante. Weiter oben
        waere sie zu breit, weil die Kamera auch auf den Deckel schaut."""
        x, y, b, h = pixel
        eigene = np.zeros((h, b), np.uint8)
        cv2.drawContours(eigene, [kontur], -1, 255, -1, offset=(-x, -y))
        mitten, breiten = [], []
        for zeile in eigene[int(h * 0.85):max(int(h * 0.95), int(h * 0.85) + 1)]:
            spalten = np.flatnonzero(zeile)
            if spalten.size:
                breiten.append(spalten[-1] - spalten[0] + 1)
                mitten.append((spalten[-1] + spalten[0]) / 2)
        if not breiten or np.median(breiten) < 0.7 * b:
            return x + b / 2, b  # Kiste steht schraeg, Ecke zeigt nach vorne
        return x + float(np.median(mitten)), float(np.median(breiten))

    def _vermessen(self, pixel, unten, bb, bh, am_rand, hoehe=None, toleranz=30):
        """Ohne hoehe: aus der bekannten Breite folgt die Entfernung.
        Mit hoehe: aus Kamerahoehe und Blickwinkel folgt die Entfernung, die
        Breite prueft nur, ob das stimmt. None = Kiste ist auf anderer Hoehe."""
        _, y, _, h = pixel
        mitte, breite = unten
        w = self._werte
        neigung = radians(w["neigung"])
        brennweite = max(bb, bh) / 2 / tan(radians(w["blickwinkel"] / 2))
        y_strahl = (y + h - bh / 2) / brennweite            # Unterkante
        sinkt = sin(neigung) + y_strahl * cos(neigung)      # nach unten je mm Tiefe
        tiefe = brennweite * c.KISTE_BREITE / breite
        if hoehe is not None:
            unter = w["hoehe"] - hoehe      # so viel ist die Kiste unter der Linse
            if abs(sinkt) > 0.15 and unter / sinkt > 40:
                verhaeltnis = unter / sinkt / tiefe
                # Schraeg stehende Kisten sehen bis zu 1.42-mal breiter aus
                if not abs(unter) / (abs(unter) + toleranz) < verhaeltnis < 1.5:
                    return None
                tiefe = unter / sinkt
            elif abs(w["hoehe"] - tiefe * sinkt - hoehe) > toleranz:
                return None
        rechts = tiefe * (mitte - bb / 2) / brennweite
        vorne = tiefe * (cos(neigung) - y_strahl * sin(neigung)) + w["vor_achse"]
        return Kiste(hypot(vorne, rechts), degrees(atan2(rechts, vorne)),
                     w["hoehe"] - tiefe * sinkt, pixel, am_rand)

    # ---------- Punktekarten ----------
    def karten(self, bilder=3):
        """Liste aller sichtbaren Karten, von links nach rechts.
        Nimmt aus mehreren Bildern das haeufigste Ergebnis."""
        funde = [self._karten_im_bild(self.bild()) for _ in range(bilder)]
        nummern = [tuple(k.nummer for k in fund) for fund in funde]
        haeufig = Counter(nummern).most_common(1)[0][0]
        return funde[nummern.index(haeufig)]

    def karte(self, bilder=3):
        """Die Karte, die am naechsten an der Bildmitte liegt, oder None."""
        h, b = self.bild().shape[:2]
        return min(self.karten(bilder), default=None,
                   key=lambda k: hypot(k.mitte[0] - b / 2, k.mitte[1] - h / 2))

    def _karten_im_bild(self, bild):
        grau = cv2.GaussianBlur(cv2.cvtColor(bild, cv2.COLOR_BGR2GRAY), (3, 3), 0)
        saettigung = cv2.cvtColor(bild, cv2.COLOR_BGR2HSV)[:, :, 1]
        blass = saettigung < 150    # Papier darf einen Farbstich haben
        gefunden = []
        # Viele Helligkeiten probieren: Boden und Karte sind beide hell
        for grenze in range(80, 250, 10):
            maske = ((grau > grenze) & blass).astype(np.uint8) * 255
            konturen, _ = cv2.findContours(maske, cv2.RETR_LIST, cv2.CHAIN_APPROX_SIMPLE)
            for kontur in konturen:
                ecken = self._viereck(kontur, bild.shape)
                if ecken is None:
                    continue
                karte = self._karte_lesen(grau, ecken)
                if karte is not None:
                    gefunden.append(karte)
        # Dieselbe Karte wurde mehrmals gefunden: beste behalten
        einzeln = []
        for karte in sorted(gefunden, key=lambda k: k.fehler):
            groesse = cv2.arcLength(karte.ecken, True) / 8
            if all(hypot(karte.mitte[0] - k.mitte[0], karte.mitte[1] - k.mitte[1]) > groesse
                   for k in einzeln):
                einzeln.append(karte)
        # Karten ohne erkennbaren Rand, z.B. noch nicht ausgeschnitten
        for karte in self._karten_ohne_rand(grau):
            groesse = cv2.arcLength(karte.ecken, True) / 8
            if all(hypot(karte.mitte[0] - k.mitte[0], karte.mitte[1] - k.mitte[1]) > groesse
                   for k in einzeln):
                einzeln.append(karte)
        return sorted(einzeln, key=lambda k: k.mitte[0])

    @staticmethod
    def _karten_ohne_rand(grau):
        """Findet Muster ab 4 Punkten nur an den Punkten selbst.
        Bei 1 bis 3 Punkten waere das zu unsicher, die brauchen den Rand."""
        dunkel = cv2.adaptiveThreshold(grau, 1, cv2.ADAPTIVE_THRESH_MEAN_C,
                                       cv2.THRESH_BINARY_INV, 81, 25)
        _, _, werte, mitten = cv2.connectedComponentsWithStats(dunkel)
        punkte = []
        for (_, _, b, h, flaeche), (x, y) in zip(werte[1:], mitten[1:]):
            if 40 < flaeche < 6000 and 0.4 < b / h < 2.5 and 0.65 < flaeche / (b * h) < 0.9:
                punkte.append((x, y, max(b, h), flaeche))
        # Punkte zu Gruppen verbinden: nah beieinander und aehnlich gross
        gruppen, offen = [], punkte
        while offen:
            gruppe, offen = [offen[0]], offen[1:]
            for p in gruppe:  # waechst waehrend der Schleife
                nah = [q for q in offen if hypot(p[0] - q[0], p[1] - q[1]) < 4.3 * max(p[2], q[2])
                       and 0.4 < p[3] / q[3] < 2.5]
                gruppe += nah
                offen = [q for q in offen if q not in nah]
            gruppen.append(gruppe)
        karten = []
        for gruppe in gruppen:
            if not 4 <= len(gruppe) <= 9:
                continue
            orte = np.float32([p[:2] for p in gruppe])
            huelle = cv2.convexHull(orte)
            for genau in (0.04, 0.08, 0.12):
                aussen = cv2.approxPolyDP(huelle, genau * cv2.arcLength(huelle, True), True)
                if len(aussen) == 4:
                    break
            else:
                continue
            # Abstand der Punkte muss zu ihrer Groesse passen (offiziell 16.6),
            # sonst ist es eine halb verdeckte Karte
            if not 11 < cv2.contourArea(aussen) / np.median([p[3] for p in gruppe]) < 24:
                continue
            aussen = aussen.reshape(4, 2)
            beste = None
            for lage in (aussen, np.roll(aussen, 1, axis=0)):
                soll4 = np.float32([(_L, _O), (_R, _O), (_R, _U), (_L, _U)])
                if cv2.contourArea(lage, True) < 0:
                    soll4 = soll4[::-1].copy()
                matrix = cv2.getPerspectiveTransform(lage, soll4)
                flach = cv2.perspectiveTransform(orte[None], matrix)[0]
                muster = np.float32(MUSTER[len(gruppe)])
                weit = np.linalg.norm(flach[:, None] - muster[None], axis=2)
                fehler = float(max(weit.min(axis=0).max(), weit.min(axis=1).max()))
                if fehler < 0.1 and (beste is None or fehler < beste.fehler):
                    rand = cv2.perspectiveTransform(
                        np.float32([[[0, 0], [1, 0], [1, 1], [0, 1], [0.5, 0.5]]]),
                        np.linalg.inv(matrix))[0]
                    beste = Karte(len(gruppe), (float(rand[4][0]), float(rand[4][1])),
                                  rand[:4], fehler)
            if beste is not None:
                karten.append(beste)
        return karten

    @staticmethod
    def _viereck(kontur, form):
        """Die 4 Ecken (oben links zuerst, im Uhrzeigersinn) oder None."""
        if cv2.contourArea(kontur) < 0.0015 * form[0] * form[1]:
            return None
        huelle = cv2.convexHull(kontur)
        for genau in (0.015, 0.025, 0.04):
            ecken = cv2.approxPolyDP(huelle, genau * cv2.arcLength(huelle, True), True)
            if len(ecken) == 4:
                break
        if len(ecken) != 4 or cv2.contourArea(kontur) < 0.6 * cv2.contourArea(huelle):
            return None
        ecken = ecken.reshape(4, 2).astype(np.float32)
        if ((ecken < 3) | (ecken > np.array([form[1], form[0]]) - 4)).any():
            return None  # abgeschnitten
        mitte = ecken.mean(axis=0)
        ecken = ecken[np.argsort(np.arctan2(*(ecken - mitte).T[::-1]))]
        return np.roll(ecken, -int(np.argmin(ecken.sum(axis=1))), axis=0)

    @staticmethod
    def _karte_lesen(grau, ecken):
        """Karte gerade ziehen, runde Punkte suchen, mit den Mustern vergleichen."""
        lang, kurz = KARTE_PIXEL, KARTE_PIXEL * 2 // 3
        # Beide Lagen probieren: durch die Schraege sieht man die lange Seite nicht
        beste = None
        for lage in (ecken, np.roll(ecken, 1, axis=0)):
            ziel = np.float32([[0, 0], [kurz, 0], [kurz, lang], [0, lang]])
            matrix = cv2.getPerspectiveTransform(lage, ziel)
            flach = cv2.warpPerspective(grau, matrix, (kurz, lang),
                                        borderMode=cv2.BORDER_REPLICATE)
            dunkel = (flach < 0.6 * np.percentile(flach, 75)).astype(np.uint8)
            _, _, werte, mitten = cv2.connectedComponentsWithStats(dunkel)
            punkte = []
            for (_, _, b, h, flaeche), (x, y) in zip(werte[1:], mitten[1:]):
                anteil = flaeche / (lang * kurz)     # offiziell 0.022
                if (0.011 < anteil < 0.036 and 0.55 < b / h < 1.8
                        and flaeche > 0.65 * b * h):
                    punkte.append((x / kurz, y / lang))
            if len(punkte) not in MUSTER:
                continue
            muster = MUSTER[len(punkte)]
            for gedreht in (False, True):            # Karte darf Kopf stehen
                soll = [(1 - x, 1 - y) for x, y in muster] if gedreht else muster
                fehler = max(min(hypot(x - a, y - b) for a, b in soll) for x, y in punkte)
                zurueck = max(min(hypot(x - a, y - b) for x, y in punkte) for a, b in soll)
                fehler = float(max(fehler, zurueck))
                if fehler < 0.12 and (beste is None or fehler < beste.fehler):
                    mitte = cv2.perspectiveTransform(np.float32([[[kurz / 2, lang / 2]]]),
                                                     np.linalg.inv(matrix))[0, 0]
                    beste = Karte(len(punkte), (float(mitte[0]), float(mitte[1])),
                                  ecken, fehler)
        return beste

    # ---------- Linie ----------
    def linien_abweichung(self, bild=None):
        """Dunkle Linie auf hellem Boden.
        -1 = ganz links, 0 = Mitte, +1 = ganz rechts, None = keine Linie."""
        bild = self.bild() if bild is None else bild
        streifen = bild[int(bild.shape[0] * 0.7):, :]  # nur der Boden direkt davor
        grau = cv2.cvtColor(streifen, cv2.COLOR_BGR2GRAY)
        _, maske = cv2.threshold(grau, 70, 255, cv2.THRESH_BINARY_INV)
        konturen, _ = cv2.findContours(maske, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
        if not konturen:
            return None
        groesste = max(konturen, key=cv2.contourArea)
        if cv2.contourArea(groesste) < 500:
            return None
        m = cv2.moments(groesste)
        mitte = grau.shape[1] / 2
        return (m["m10"] / m["m00"] - mitte) / mitte

    # ---------- Vorschau ----------
    def vorschau(self, modus=None, wait=True):
        """Fenster mit Livebild. modus: None, "gruen", "punkte" oder "linie".

        wait=True:  Programm wartet, bis im Fenster q gedrueckt wird.
                    f = Foto, Klick ins Bild = Farbwerte ausgeben.
        wait=False: Fenster laeuft nebenher, das Programm geht sofort weiter."""
        if not (os.environ.get("DISPLAY") or os.environ.get("WAYLAND_DISPLAY")):
            raise RuntimeError("Kein Bildschirm. Ueber SSH mit DISPLAY=:0 davor "
                               "starten, z.B. DISPLAY=:0 python3 main.py")
        self.vorschau_aus()
        if not wait:
            self._vorschau_nebenher(modus)
            return
        fenster = f"Kamera {self.nummer} (q = Ende, f = Foto)"
        self._letztes = self.bild()
        cv2.namedWindow(fenster, cv2.WINDOW_NORMAL)
        h, b = self._letztes.shape[:2]
        cv2.resizeWindow(fenster, int(b * 800 / h), 800)
        cv2.setMouseCallback(fenster, self._klick)
        nummer = 0
        while True:
            self._letztes = self.bild()
            cv2.imshow(fenster, self.zeichnen(self._letztes, modus))
            taste = cv2.waitKey(1) & 0xFF
            if taste == ord("q"):
                break
            if taste == ord("f"):
                nummer += 1
                cv2.imwrite(f"foto{nummer}.jpg", self._letztes)
                print(f"Gespeichert: foto{nummer}.jpg")
        cv2.destroyWindow(fenster)

    def _vorschau_nebenher(self, modus):
        klein = self._verkleinern(self.zeichnen(self.bild(), modus))
        h, b = klein.shape[:2]
        datei = os.path.join(os.path.dirname(os.path.abspath(__file__)), "fenster.py")
        self._fenster = subprocess.Popen(
            [sys.executable, datei, f"Kamera {self.nummer} (q = zu)", str(b), str(h)],
            stdin=subprocess.PIPE)
        self._fenster_ende = ende = Event()
        self._fenster_faden = Thread(target=self._bilder_senden,
                                     args=(self._fenster, ende, modus), daemon=True)
        self._fenster_faden.start()

    def _bilder_senden(self, fenster, ende, modus):
        try:
            while not ende.wait(1 / VORSCHAU_FPS):
                klein = self._verkleinern(self.zeichnen(self.bild(), modus))
                fenster.stdin.write(klein.tobytes())
                fenster.stdin.flush()
        except (BrokenPipeError, ValueError):
            pass  # Fenster wurde mit q geschlossen
        except Exception as fehler:
            print("Vorschau beendet:", fehler)

    def vorschau_aus(self):
        """Schliesst das Fenster, das mit wait=False geoeffnet wurde."""
        if self._fenster is None:
            return
        self._fenster_ende.set()
        self._fenster_faden.join(2)
        try:
            self._fenster.stdin.close()
        except OSError:
            pass
        try:
            self._fenster.wait(2)
        except subprocess.TimeoutExpired:
            self._fenster.kill()
        self._fenster = None

    @staticmethod
    def _verkleinern(bild):
        return cv2.resize(bild, None, fx=0.5, fy=0.5, interpolation=cv2.INTER_AREA)

    def zeichnen(self, bild, modus):
        """Kopie des Bildes, in der das Erkannte eingezeichnet ist."""
        aus = bild.copy()
        if modus == "gruen":
            for k in self.kisten(bild=bild):
                x, y, b, h = k.pixel
                cv2.rectangle(aus, (x, y), (x + b, y + h), (0, 0, 255), 3)
                self._text(aus, f"{k.abstand:.0f} mm  {k.winkel:+.0f} Grad", x, y - 32)
                self._text(aus, f"Hoehe {k.hoehe:.0f}" + (" RAND" if k.am_rand else ""),
                           x, y - 8)
        elif modus == "punkte":
            karten = self._karten_im_bild(bild)
            for karte in karten:
                x, y = karte.mitte
                cv2.polylines(aus, [karte.ecken.astype(np.int32)], True, (0, 0, 255), 3)
                self._text(aus, str(karte.nummer), x - 8, y - 45)
            self._text(aus, f"{len(karten)} Karten", 10, 35)
        elif modus == "linie":
            wert = self.linien_abweichung(bild)
            h, b = bild.shape[:2]
            cv2.line(aus, (0, int(h * 0.7)), (b, int(h * 0.7)), (255, 0, 0), 2)
            if wert is not None:
                cv2.circle(aus, (int((wert + 1) * b / 2), int(h * 0.85)), 12, (0, 0, 255), -1)
            self._text(aus, "keine Linie" if wert is None else f"{wert:+.2f}", 10, 35)
        elif modus is not None:
            raise ValueError('modus muss None, "gruen", "punkte" oder "linie" sein')
        return aus

    @staticmethod
    def _text(bild, text, x, y):
        ort = (max(5, int(x)), max(25, int(y)))
        cv2.putText(bild, text, ort, cv2.FONT_HERSHEY_SIMPLEX, 0.8, (0, 0, 0), 5)
        cv2.putText(bild, text, ort, cv2.FONT_HERSHEY_SIMPLEX, 0.8, (255, 255, 255), 2)

    def _klick(self, ereignis, x, y, *_):
        if ereignis != cv2.EVENT_LBUTTONDOWN:
            return
        feld = self._letztes[max(0, y - 6):y + 7, max(0, x - 6):x + 7]
        if feld.size == 0:
            return
        hsv = cv2.cvtColor(feld, cv2.COLOR_BGR2HSV).reshape(-1, 3)
        h, s, v = (int(w) for w in np.median(hsv, axis=0))
        print(f"Farbe H={h} S={s} V={v}. Fuer config.py:")
        print(f"GRUEN_VON = ({max(0, h - 12)}, {max(0, s - 70)}, {max(0, v - 80)})")
        print(f"GRUEN_BIS = ({min(179, h + 12)}, 255, 255)")

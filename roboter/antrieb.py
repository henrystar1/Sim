"""Fahrbloecke (aehnlich der DriveBase von Pybricks).

Jeder Block kennt:
    wait=True     warten, bis er fertig ist (normal)
    wait=False    sofort weiter im Programm, der Roboter faehrt im Hintergrund
    dann=HALTEN   danach Position festhalten (normal)
    dann=ROLLEN   danach Motoren stromlos
"""
from math import copysign, pi

from buildhat import Motor

import config as c
from regelung import Geber, Planer, Regelkreis

HALTEN = "halten"
ROLLEN = "rollen"

MOTORGRAD_PRO_MM = 360 / (pi * c.RAD_DURCHMESSER)
# Tempo 100 laesst 15 % Reserve, damit die Regelung noch nachlegen kann
GRAD_S_PRO_TEMPO = 0.85 * c.MOTOR_LEERLAUF / 100
MAX_RUECKSTAND = 60     # Motorgrad, ab hier wartet der Sollwert ganz
ZEIT_BLOCKIERT = 2.0    # Sekunden bis zur Fehlermeldung
ZEIT_AUSRICHTEN = 0.8   # so lange darf am Ende nachgeregelt werden
TRIMM = 10              # wie schnell am Ende staerker gedrueckt wird


def _begrenzen(wert, grenze):
    return max(-grenze, min(grenze, wert))


class Antrieb(Regelkreis):
    def __init__(self):
        self.links = Motor(c.PORT_LINKS)
        self.rechts = Motor(c.PORT_RECHTS)
        for motor in (self.links, self.rechts):
            motor.plimit(c.FAHR_KRAFT)
            motor.interval = 10
        self._geber_l = Geber(self.links, c.RICHTUNG_LINKS)
        self._geber_r = Geber(self.rechts, c.RICHTUNG_RECHTS)
        # Wie bei Pybricks getrennt geregelt (alles in Motorgrad):
        self._weg = Planer()    # Mittelwert beider Raeder
        self._dreh = Planer()   # halber Unterschied beider Raeder
        self._geregelt = False
        self._dann = HALTEN
        self._null_l = self._null_r = 0
        self._zaehler_neu()
        self.reset()
        super().__init__()

    # ---------- Bloecke mit festem Ziel ----------
    def gerade(self, mm, tempo=c.TEMPO, dann=HALTEN, wait=True):
        """mm > 0 vorwaerts, mm < 0 rueckwaerts."""
        self._block(mm * MOTORGRAD_PRO_MM, 0, tempo, dann, wait)

    def drehen(self, grad, tempo=c.TEMPO_DREHEN, dann=HALTEN, wait=True):
        """Auf der Stelle drehen. grad > 0 rechts, grad < 0 links."""
        self._block(0, self._rad_fuer(grad), tempo, dann, wait)

    def kurve(self, radius_mm, grad, tempo=c.TEMPO, dann=HALTEN, wait=True):
        """Vorwaerts im Bogen. grad > 0 rechts, grad < 0 links."""
        bogen = radius_mm * abs(grad) * pi / 180
        self._block(bogen * MOTORGRAD_PRO_MM, self._rad_fuer(grad), tempo, dann, wait)

    def bremsen(self, wait=True):
        """Sanft bis zum Stillstand bremsen und dann festhalten.
        Gut nach fahren() oder um einen Block abzubrechen."""
        self._fehler_melden()
        with self._sperre:
            self._einschalten()
            ab = c.BREMSUNG * MOTORGRAD_PRO_MM
            self._weg.ausrollen(ab)
            self._dreh.ausrollen(ab)
            self._dann = HALTEN
            self._los()
        if wait:
            self.warten()

    # ---------- Dauerfahrt (fuer Kamera / Sensoren) ----------
    def fahren(self, tempo, lenkung=0):
        """Faehrt los und kehrt sofort zurueck. Beliebig oft aufrufen, um Tempo
        oder Lenkung zu aendern. lenkung > 0 lenkt nach rechts.
        Faehrt weiter, bis bremsen(), stop() oder ein anderer Block kommt!"""
        self._fehler_melden()
        lenkung = _begrenzen(lenkung, 100)
        tempo = _begrenzen(tempo, 100 - abs(lenkung))  # Lenken hat Vorrang
        with self._sperre:
            self._einschalten()
            self._weg.dauerfahrt(tempo * GRAD_S_PRO_TEMPO,
                                 c.BESCHLEUNIGUNG * MOTORGRAD_PRO_MM)
            self._dreh.dauerfahrt(lenkung * GRAD_S_PRO_TEMPO,
                                  c.DREH_BESCHLEUNIGUNG * MOTORGRAD_PRO_MM)
            if not self._aktiv.is_set():
                self._zaehler_neu()
            self._fertig.set()  # hat kein Ende, warten() soll nicht haengen
            self._aktiv.set()

    # ---------- Messwerte ----------
    def reset(self):
        """strecke() und winkel() auf 0 setzen."""
        self._null_l = self._geber_l.lesen()[0]
        self._null_r = self._geber_r.lesen()[0]

    def strecke(self):
        """Gefahrene mm seit reset(), rueckwaerts negativ."""
        l, r = self._raeder()
        return (l + r) / 2 / MOTORGRAD_PRO_MM

    def winkel(self):
        """Gedrehte Grad seit reset(), rechts positiv."""
        l, r = self._raeder()
        return (l - r) / 2 / self._rad_fuer(1)

    # ---------- intern ----------
    def _raeder(self):
        return (self._geber_l.lesen()[0] - self._null_l,
                self._geber_r.lesen()[0] - self._null_r)

    @staticmethod
    def _rad_fuer(grad):
        """Motorgrad je Rad, um den Roboter um grad zu drehen."""
        return pi * c.SPURWEITE * grad / 360 * MOTORGRAD_PRO_MM

    def _block(self, weg, dreh, tempo, dann, wait):
        self._fehler_melden()
        strecke = abs(weg) + abs(dreh)  # Weg des schnelleren Rads
        v = max(1, min(100, abs(tempo))) * GRAD_S_PRO_TEMPO
        an, ab = c.BESCHLEUNIGUNG, c.BREMSUNG
        if weg == 0:
            an = ab = c.DREH_BESCHLEUNIGUNG
        with self._sperre:
            self._einschalten()
            for planer, teil in ((self._weg, weg), (self._dreh, dreh)):
                # Tempo aufteilen, damit beide gleichzeitig ankommen
                anteil = abs(teil) / strecke if strecke else 1
                if planer.v:                    # faehrt noch vom letzten Block
                    anteil = max(anteil, 0.5)
                anteil = max(anteil, 0.001)
                # Neues Ziel zaehlt ab dem letzten SOLLWERT, nicht ab der
                # gemessenen Position: so addieren sich kleine Fehler nicht auf
                planer.zum_ziel(planer.soll + teil, v * anteil,
                                an * MOTORGRAD_PRO_MM * anteil,
                                ab * MOTORGRAD_PRO_MM * anteil)
            self._dann = dann
            self._los()
        if wait:
            self.warten()

    def _los(self):
        self._zaehler_neu()
        self._fertig.clear()
        self._aktiv.set()

    def _zaehler_neu(self):
        self._trimm_l = self._trimm_r = 0.0
        self._seit_ende = self._seit_ruhe = self._seit_blockiert = None

    def _einschalten(self):
        """Regelung auf dem Build HAT einschalten, falls sie aus ist."""
        if not self._aktiv.is_set():
            self._geber_l.neu_starten()
            self._geber_r.neu_starten()
        if self._geregelt:
            return
        l, vl = self._geber_l.lesen()
        r, vr = self._geber_r.lesen()
        # Rollt der Roboter noch, macht der Planer genau dort weiter
        self._weg.soll, self._dreh.soll = (l + r) / 2, (l - r) / 2
        self._weg.v = (vl + vr) / 2 * c.MOTOR_LEERLAUF / 100
        self._dreh.v = (vl - vr) / 2 * c.MOTOR_LEERLAUF / 100
        teile = []
        for motor, pos in ((self.links, l * c.RICHTUNG_LINKS),
                           (self.rechts, r * c.RICHTUNG_RECHTS)):
            p = motor.port
            teile.append(f"port {p} ; select 0 ; selrate 10 ; "
                         f"pid {p} 0 1 s4 0.0027777778 0 "
                         f"{c.KP_FAHREN} 0 {c.KD_FAHREN} 3 0.003 ; "
                         f"set {pos / 360:.5f}")
        self.links._write(" ; ".join(teile) + "\r")
        self._geregelt = True

    def _motoren_aus(self):
        self._geregelt = False
        self._weg.v = self._dreh.v = 0.0
        self.links.coast()
        self.rechts.coast()

    def _vorsteuerung(self, v, a):
        """So weit muss der Sollwert vorauslaufen, damit das Rad v erreicht."""
        kraft = (v + a * c.TRAEGHEIT) / c.MOTOR_LEERLAUF + copysign(min(1, abs(v) / 50) * c.REIBUNG, v)
        return kraft / c.KP_FAHREN * 360

    def _regeln(self, jetzt, dt):
        weg, dreh = self._weg, self._dreh
        ist_l, tempo_l = self._geber_l.lesen()
        ist_r, tempo_r = self._geber_r.lesen()

        # Kommt ein Rad nicht mit, warten BEIDE Sollwerte: Richtung bleibt
        rueckstand = max(abs(weg.soll + dreh.soll - ist_l),
                         abs(weg.soll - dreh.soll - ist_r))
        takt = _begrenzen(2 - 2 * rueckstand / MAX_RUECKSTAND, 1)
        takt = max(0, takt)
        weg.schritt(dt * takt)
        dreh.schritt(dt * takt)

        soll_l, soll_r = weg.soll + dreh.soll, weg.soll - dreh.soll
        fehler_l, fehler_r = soll_l - ist_l, soll_r - ist_r
        am_ende = weg.fertig and dreh.fertig

        if am_ende:
            self._trimm_l = self._trimmen(self._trimm_l, fehler_l, dt)
            self._trimm_r = self._trimmen(self._trimm_r, fehler_r, dt)

        sync = c.KP_SYNC * (fehler_l - fehler_r) / 2
        voraus_l = self._vorsteuerung(weg.v + dreh.v, weg.a + dreh.a)
        voraus_r = self._vorsteuerung(weg.v - dreh.v, weg.a - dreh.a)
        self._senden(soll_l + voraus_l + sync + self._trimm_l,
                     soll_r + voraus_r - sync + self._trimm_r)

        if weg.ziel is None:
            return  # Dauerfahrt
        if am_ende:
            self._ende_pruefen(jetzt, max(abs(fehler_l), abs(fehler_r)),
                               tempo_l == 0 and tempo_r == 0)
        elif takt > 0.05:
            self._seit_blockiert = None
        elif self._seit_blockiert is None:
            self._seit_blockiert = jetzt
        elif jetzt - self._seit_blockiert > ZEIT_BLOCKIERT:
            raise RuntimeError("Roboter blockiert oder Motorrichtung falsch")

    @staticmethod
    def _trimmen(trimm, fehler, dt):
        """Reibung am Schluss ueberwinden: langsam staerker druecken."""
        if trimm * fehler < 0:
            return 0.0  # am Ziel vorbei: Druck sofort wegnehmen
        if abs(fehler) <= c.TOLERANZ_GRAD - 1:
            return trimm
        return _begrenzen(trimm + TRIMM * fehler * dt, 40)

    def _ende_pruefen(self, jetzt, fehler, steht):
        """Fertig erst, wenn beide Raeder am Ziel sind UND stillstehen."""
        if self._seit_ende is None:
            self._seit_ende = jetzt
        if fehler > c.TOLERANZ_GRAD or not steht:
            self._seit_ruhe = None
        elif self._seit_ruhe is None:
            self._seit_ruhe = jetzt
        ruhig = self._seit_ruhe is not None and jetzt - self._seit_ruhe >= 0.04
        if not ruhig and jetzt - self._seit_ende < ZEIT_AUSRICHTEN:
            return
        if fehler > 2 * c.TOLERANZ_GRAD:
            print(f"Antrieb: Ziel um {fehler:.0f} Motorgrad verfehlt")
        if self._dann == ROLLEN:
            self._motoren_aus()
        self._beendet()

    def _senden(self, links, rechts):
        self.links._write(
            f"port {self.links.port} ; set {links * c.RICHTUNG_LINKS / 360:.5f} ; "
            f"port {self.rechts.port} ; set {rechts * c.RICHTUNG_RECHTS / 360:.5f}\r")

"""Gabelstapler: ein Motor mit Ritzel und Zahnstange."""
from time import sleep

from buildhat import Motor

import config as c
from regelung import Geber, Planer, Regelkreis

GRAD_PRO_MM = 360 / c.GABEL_MM_PRO_UMDREHUNG
TOLERANZ = 8          # Motorgrad (etwa 0.8 mm)
ZEIT_HAENGT = 2.0     # Sekunden


class Gabel(Regelkreis):
    def __init__(self):
        self.motor = Motor(c.PORT_GABEL)
        self.motor.plimit(c.GABEL_KRAFT)
        self.motor.interval = 20
        self.motor.release = False  # Position halten, Gabel rutscht nicht ab
        self._geber = Geber(self.motor)
        self._planer = Planer()
        self._null = None
        self._geregelt = False
        self._rest = self._naeher_um = None
        super().__init__()

    def referenzieren(self):
        """Dreht auf kuerzestem Weg zur naechsten Nullmarke (Strich am Motor).
        Die Gabel muss vorher von Hand in die Naehe von unten geschoben sein."""
        self.stop()
        abweichung = self.motor.get_aposition()
        if abs(abweichung) > 3:
            self.motor.run_to_position(0, speed=15, direction="shortest")
            sleep(0.2)
        _, pos, apos = self.motor.get()
        self._null = pos - apos
        print(f"Gabel auf Null (vorher {abweichung} Grad daneben, jetzt {apos})")

    def auf_hoehe(self, mm, tempo=c.GABEL_TEMPO, wait=True):
        """tempo in mm/s. Mit wait=False faehrt die Gabel im Hintergrund."""
        self._fehler_melden()
        if self._null is None:
            raise RuntimeError("Erst referenzieren() aufrufen")
        if not 0 <= mm <= c.GABEL_MAX_MM:
            print(f"Gabel: {mm} mm geht nicht, erlaubt ist 0 bis {c.GABEL_MAX_MM}")
            mm = max(0, min(c.GABEL_MAX_MM, mm))
        ziel = self._null + mm * GRAD_PRO_MM * c.GABEL_RICHTUNG
        with self._sperre:
            self._einschalten()
            a = c.GABEL_BESCHLEUNIGUNG * GRAD_PRO_MM
            self._planer.zum_ziel(ziel, max(1, abs(tempo)) * GRAD_PRO_MM, a, a)
            self._naeher_um = None
            self._fertig.clear()
            self._aktiv.set()
        if wait:
            self.warten()

    def hoehe(self):
        """Aktuelle Hoehe in mm."""
        if self._null is None:
            raise RuntimeError("Erst referenzieren() aufrufen")
        return (self._geber.lesen()[0] - self._null) / GRAD_PRO_MM * c.GABEL_RICHTUNG

    def aus(self):
        """Motor stromlos. Achtung: eine schwere Last kann absinken."""
        self.stop()

    # ---------- intern ----------
    def _einschalten(self):
        if not self._aktiv.is_set():
            self._geber.neu_starten()
        if self._geregelt:
            return
        pos = self._geber.lesen()[0]
        self._planer.soll, self._planer.v = pos, 0.0
        p = self.motor.port
        # nutzt den internen Schreibbefehl der buildhat-Bibliothek
        self.motor._write(f"port {p} ; select 0 ; selrate 20 ; "
                          f"pid {p} 0 1 s4 0.0027777778 0 "
                          f"{c.GABEL_KP} {c.GABEL_KI} .1 3 0.01 ; "
                          f"set {pos / 360:.5f}\r")
        self._geregelt = True

    def _motoren_aus(self):
        self._geregelt = False
        self.motor.coast()

    def _sollwert(self, grad):
        self.motor._write(f"port {self.motor.port} ; set {grad / 360:.5f}\r")

    def _regeln(self, jetzt, dt):
        planer = self._planer
        ist = self._geber.lesen()[0]
        # Haengt die Gabel hinterher, wartet der Sollwert auf sie
        if abs(planer.soll - ist) < 60:
            planer.schritt(dt)
        self._sollwert(planer.soll)

        rest = abs(planer.ziel - ist)
        if planer.fertig and rest <= TOLERANZ:
            self._beendet()
        elif self._naeher_um is None or rest <= self._rest - 3:
            self._rest, self._naeher_um = rest, jetzt
        elif jetzt - self._naeher_um > ZEIT_HAENGT:
            print(f"Gabel haengt, es fehlen {rest:.0f} Grad")
            # Regelung an der jetzigen Stelle neu starten: nicht weiter druecken
            self._geregelt = False
            self._einschalten()
            planer.zum_ziel(planer.soll, 1, 1, 1)
            self._beendet()

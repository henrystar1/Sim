"""Gemeinsame Technik fuer Antrieb und Gabel. Hier musst du nichts aendern.

Ideen aus Pybricks:
- Ein geplanter Sollwert faehrt voraus, der Motor folgt ihm.
- Die Regelung laeuft im Hintergrund, deshalb geht wait=False.
- Kommt der Motor nicht hinterher, wartet der Sollwert auf ihn.
- Ein Block ist erst fertig, wenn das Ziel erreicht ist UND alles steht.
"""
import atexit
from math import copysign, sqrt
from threading import Event, RLock, Thread
from time import monotonic, sleep

TAKT = 0.01  # Sekunden zwischen zwei Regelschritten


def warte_auf(*teile):
    """Wartet, bis alle fertig sind, z.B. warte_auf(antrieb, gabel)."""
    for teil in teile:
        teil.warten()


class Planer:
    """Berechnet Schritt fuer Schritt den Sollwert: anfahren, fahren, bremsen."""

    def __init__(self):
        self.soll = 0.0
        self.v = 0.0
        self.a = 0.0      # aktuelle Beschleunigung
        self.ziel = 0.0   # None = Dauerfahrt ohne Ziel
        self._vmax = self._an = self._ab = 1.0

    def zum_ziel(self, ziel, vmax, an, ab):
        self.ziel, self._vmax, self._an, self._ab = ziel, vmax, an, ab

    def dauerfahrt(self, v, an):
        self.ziel, self._vmax, self._an, self._ab = None, v, an, an

    def ausrollen(self, ab):
        """Mit der Verzoegerung ab bis zum Stillstand bremsen."""
        weg = copysign(self.v ** 2 / (2 * ab), self.v)
        self.zum_ziel(self.soll + weg, max(abs(self.v), 1.0), ab, ab)

    @property
    def fertig(self):
        return self.ziel is not None and self.soll == self.ziel and self.v == 0

    def schritt(self, dt):
        self.a = 0.0
        if dt <= 0 or self.fertig:
            return
        if self.ziel is None:
            v_neu = self._vmax
        else:
            rest = self.ziel - self.soll
            # schnellstes Tempo, aus dem man vor dem Ziel noch bremsen kann
            brems = self._ab * (sqrt(dt * dt / 4 + 2 * abs(rest) / self._ab) - dt / 2)
            v_neu = copysign(min(self._vmax, brems), rest)
        schneller = abs(v_neu) > abs(self.v) and v_neu * self.v >= 0
        grenze = (self._an if schneller else self._ab * 1.05) * dt
        aenderung = max(-grenze, min(grenze, v_neu - self.v))
        self.v += aenderung
        self.a = aenderung / dt
        self.soll += self.v * dt
        if (self.ziel is not None and abs(self.ziel - self.soll) < 0.3
                and abs(self.v) <= 3 * self._ab * dt):
            self.soll, self.v, self.a = self.ziel, 0.0, 0.0


class Geber:
    """Liest Position und Tempo eines Motors, ohne auf ihn zu warten."""

    def __init__(self, motor, richtung=1):
        self._motor = motor
        self._richtung = richtung
        self._daten = motor.get()  # wartet auf den ersten Messwert
        self._zeit = monotonic()

    def neu_starten(self):
        self._zeit = monotonic()

    def lesen(self):
        """(Position in Grad, Tempo in Prozent)"""
        self._motor.isconnected()  # Fehler, falls das Kabel ab ist
        daten = self._motor._conn.data
        jetzt = monotonic()
        if daten is not self._daten:
            self._daten, self._zeit = daten, jetzt
        elif jetzt - self._zeit > 0.5:
            raise RuntimeError(f"Motor an Port {'ABCD'[self._motor.port]} "
                               "sendet keine Messwerte")
        return daten[1] * self._richtung, daten[0] * self._richtung


class Regelkreis:
    """Grundlage fuer Antrieb und Gabel: Regelung in einem Hintergrund-Thread."""

    def __init__(self):
        self._sperre = RLock()
        self._aktiv = Event()    # Regelung rechnet gerade
        self._fertig = Event()   # kein Block mehr unterwegs
        self._fertig.set()
        self._fehler = None
        Thread(target=self._schleife, daemon=True).start()
        atexit.register(self.stop)  # Motoren am Programmende sicher aus

    # ---------- fuer dein Programm ----------
    def fertig(self):
        """True, sobald der letzte Block beendet ist."""
        self._fehler_melden()
        return self._fertig.is_set()

    def warten(self):
        """Wartet, bis der letzte Block beendet ist."""
        self._fertig.wait()
        self._fehler_melden()

    def stop(self):
        """Motoren sofort stromlos. Der Roboter kann noch etwas rollen."""
        with self._sperre:
            self._aktiv.clear()
            self._motoren_aus()
            self._fertig.set()

    # ---------- intern ----------
    def _fehler_melden(self):
        fehler, self._fehler = self._fehler, None
        if fehler is not None:
            raise fehler

    def _beendet(self):
        """Block fertig. Das Build HAT haelt die letzte Position selbst weiter."""
        self._aktiv.clear()
        self._fertig.set()

    def _schleife(self):
        alt = monotonic()
        while True:
            if not self._aktiv.is_set():
                self._aktiv.wait()
                alt = monotonic() - TAKT
            jetzt = monotonic()
            with self._sperre:
                if self._aktiv.is_set():
                    try:
                        self._regeln(jetzt, min(jetzt - alt, 0.03))
                    except Exception as fehler:  # im Hauptprogramm melden
                        self._fehler = fehler
                        try:
                            self.stop()
                        except Exception:
                            self._beendet()
            alt = jetzt
            sleep(max(0.001, TAKT - (monotonic() - jetzt)))

    def _motoren_aus(self):
        raise NotImplementedError

    def _regeln(self, jetzt, dt):
        raise NotImplementedError

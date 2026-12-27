"""Rad und Spurweite genau bestimmen: python3 kalibrieren.py
Auf dem echten Spielfeld machen. Erst 1, Wert eintragen, dann 2."""
import config as c
from antrieb import Antrieb

STRECKE = 1000
DREHUNGEN = 5


def zahl(frage):
    return float(input(frage).replace(",", "."))


antrieb = Antrieb()
try:
    if input("1 = Strecke, 2 = Drehung: ").strip() == "1":
        input(f"Startlinie markieren, {STRECKE} mm Platz. Enter: ")
        antrieb.gerade(STRECKE, tempo=60)
        ist = zahl("Wie viele mm ist er wirklich gefahren? ")
        print(f"In config.py eintragen: RAD_DURCHMESSER = "
              f"{c.RAD_DURCHMESSER * ist / STRECKE:.2f}")
    else:
        input(f"Roboter an einer Linie ausrichten, dreht {DREHUNGEN}x rechts. Enter: ")
        antrieb.drehen(360 * DREHUNGEN)
        print("Wie viele Grad steht er neben der Linie?")
        mehr = zahl("(zu weit gedreht: 12, zu wenig gedreht: -12) ")
        soll = 360 * DREHUNGEN
        print(f"In config.py eintragen: SPURWEITE = "
              f"{c.SPURWEITE * soll / (soll + mehr):.2f}")
finally:
    antrieb.stop()

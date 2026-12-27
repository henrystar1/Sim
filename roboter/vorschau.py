"""Kamerabild ansehen, ohne dass der Roboter faehrt.

    python3 vorschau.py              Kamera 0, nur Bild
    python3 vorschau.py gruen        gruene Kisten
    python3 vorschau.py punkte       Punkte auf der Karte
    python3 vorschau.py linie        Linie
    python3 vorschau.py gruen 1      dasselbe mit Kamera 1
"""
import sys

from kamera import Kamera

modus, nummer = None, 0
for wort in sys.argv[1:]:
    if wort.isdigit():
        nummer = int(wort)
    else:
        modus = wort

kamera = Kamera(nummer)
try:
    kamera.starten()
    kamera.vorschau(modus)
finally:
    kamera.aus()

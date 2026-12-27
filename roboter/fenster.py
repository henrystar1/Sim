"""Eigenes Programm fuer das Vorschaufenster. Wird von kamera.py gestartet.

Laeuft getrennt vom Roboterprogramm, damit das Fenster nichts blockiert."""
import sys

import cv2
import numpy as np

titel, breite, hoehe = sys.argv[1], int(sys.argv[2]), int(sys.argv[3])
groesse = breite * hoehe * 3
cv2.namedWindow(titel, cv2.WINDOW_NORMAL)
cv2.resizeWindow(titel, int(breite * 800 / hoehe), 800)
while True:
    daten = sys.stdin.buffer.read(groesse)
    if len(daten) < groesse:
        break  # Roboterprogramm oder Vorschau ist zu Ende
    cv2.imshow(titel, np.frombuffer(daten, np.uint8).reshape(hoehe, breite, 3))
    if cv2.waitKey(1) & 0xFF == ord("q"):
        break

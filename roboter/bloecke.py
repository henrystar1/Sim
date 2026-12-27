"""Bloecke, die Kamera und Antrieb zusammen benutzen.

    kiste_suchen(antrieb, kamera)            faehrt geradeaus, bis die Kiste genau
                                             neben der Kamera ist (ohne zu drehen)
    kiste_aufnehmen(antrieb, gabel, 158)     Kiste vor der Gabel aus dem Regal holen
    kiste_abstellen(antrieb, gabel, 158)     Kiste auf die Workbench stellen

kiste_suchen gibt True zurueck, wenn er richtig steht, False ohne Kiste."""
from math import radians, sin
from time import sleep

import config as c

# Zu welcher Seite schaut welche Kamera? Faehrt er von der Kiste weg: tauschen
SEITE = {0: "rechts", 1: "links"}
# So viele mm sitzt die Gabelmitte weiter vorne als die Kamera (hinten: negativ)
GABEL_VOR_KAMERA = {0: 0, 1: 0}


def _fehlt_noch(kamera, hoehe, max_abstand):
    """Fuer jede ganz sichtbare Kiste: so viele mm muss er noch vorwaerts."""
    bild = kamera.bild()
    breite = bild.shape[1]
    # Rechte Kamera: was vor dem Roboter liegt, ist im Bild links. Linke: rechts
    vorne = -1 if SEITE[kamera.nummer] == "rechts" else 1
    wege = []
    for kiste in kamera.kisten(hoehe, bild=bild):
        if kiste.abstand > max_abstand:
            continue  # steht im Regal dahinter, man sieht durch leere Faecher durch
        x, _, b, _ = kiste.pixel
        if x > 2 and x + b < breite - 2:  # links und rechts nicht abgeschnitten
            seitlich = kiste.abstand * sin(radians(kiste.winkel))
            wege.append(vorne * seitlich - GABEL_VOR_KAMERA[kamera.nummer])
    return wege


def kiste_suchen(antrieb, kamera, tempo=40, max_mm=1000, hoehe=None, genau=2,
                 max_abstand=400):
    """Faehrt geradeaus, bis eine Kiste in der Bildmitte ist.
    tempo:  negativ = rueckwaerts suchen
    max_mm: so weit sucht er hoechstens
    hoehe:  nur Kisten auf dieser Hoehe, z.B. c.REGAL_MITTE (None = egal)
    genau:  erlaubte Abweichung in mm
    max_abstand: weiter entfernte Kisten zaehlen nicht (Regal dahinter)"""
    kamera.starten()
    richtung = 1 if tempo > 0 else -1
    start = antrieb.strecke()
    wege = []
    try:
        while not wege:
            if abs(antrieb.strecke() - start) >= max_mm:
                print(f"Keine Kiste auf {max_mm} mm gefunden")
                return False
            antrieb.fahren(tempo)
            # nur Kisten, die in Fahrtrichtung noch kommen (oder gerade da sind)
            wege = [w for w in _fehlt_noch(kamera, hoehe, max_abstand) if w * richtung > -40]
        # Kiste gesehen: die ausgerechnete Strecke ohne Pause zu Ende fahren
        antrieb.gerade(min(wege, key=abs), tempo=tempo)
    finally:
        antrieb.bremsen()

    # Im Stand genau messen und die letzten Millimeter korrigieren
    vorher = None
    for _ in range(5):
        sleep(0.1)
        kamera.bild()  # altes Bild verwerfen
        wege = _fehlt_noch(kamera, hoehe, max_abstand)
        if not wege:
            print("Kiste beim Ausrichten verloren")
            return False
        weg = min(wege, key=abs)
        if abs(weg) <= genau:
            return True
        if vorher is not None and abs(weg) > abs(vorher) + 5:
            print("Es wird schlechter statt besser: SEITE in bloecke.py tauschen?")
            return False
        vorher = weg
        antrieb.gerade(weg, tempo=30)
    return abs(weg) <= 2 * genau


def kiste_aufnehmen(antrieb, gabel, weg, boden=c.REGAL_MITTE, tempo=40):
    """Holt die Kiste, die gerade vor der Gabel steht, und faehrt wieder zurueck.
    weg:   so viele mm faehrt er hinein. Negativ = mit der hinteren Gabel
    boden: Hoehe, auf der die Kiste steht"""
    gabel.auf_hoehe(boden + 8 - c.GABEL_UNTEN)    # knapp ueber dem Brett
    antrieb.gerade(weg, tempo=tempo)
    gabel.auf_hoehe(boden + 20 - c.GABEL_UNTEN)   # anheben
    antrieb.gerade(-weg, tempo=tempo)


def kiste_abstellen(antrieb, gabel, weg, boden=c.WORKBENCH_HOEHE, tempo=40):
    """Stellt die Kiste auf der Gabel ab und faehrt wieder zurueck."""
    gabel.auf_hoehe(boden + 20 - c.GABEL_UNTEN)
    antrieb.gerade(weg, tempo=tempo)
    gabel.auf_hoehe(boden + 7 - c.GABEL_UNTEN)    # absetzen, Gabel bleibt frei
    antrieb.gerade(-weg, tempo=tempo)

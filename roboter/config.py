"""Alle Werte, die von deinem Aufbau abhaengen. Nur hier anpassen."""
from math import pi

# Anschluesse am Build HAT
PORT_LINKS = "B"
PORT_RECHTS = "D"
PORT_GABEL = "A"

# Motoren sitzen spiegelverkehrt -> eine Seite wird umgedreht
RICHTUNG_LINKS = -1
RICHTUNG_RECHTS = 1

# Fahrwerk (in mm). WICHTIG fuer genaue Winkel: python3 kalibrieren.py
RAD_DURCHMESSER = 56.0
SPURWEITE = 170.0          # Mitte linkes Rad bis Mitte rechtes Rad (aus Fotos gemessen)

# Fahrverhalten (Tempo: 0..100)
TEMPO = 100
TEMPO_DREHEN = 60
BESCHLEUNIGUNG = 900       # mm/s^2, kleiner = sanfter (Raeder drehen durch? kleiner)
BREMSUNG = 700             # mm/s^2, kleiner = sanfter (Roboter kippelt? kleiner)
DREH_BESCHLEUNIGUNG = 700  # mm/s^2 am Rad, beim Drehen auf der Stelle

# Fahrmotoren
MOTOR_LEERLAUF = 1050      # Grad/s bei voller Leistung, misst test.py
FAHR_KRAFT = 1.0           # 0..1 (die Bibliothek erlaubt ohne Angabe nur 0.7)
KP_FAHREN = 8              # Haerte der Regelung. Raeder zittern? kleiner
KD_FAHREN = 0.1            # Daempfung
KP_SYNC = 0.4              # haelt die Richtung, wenn ein Rad schwerer laeuft
REIBUNG = 0.08             # Leistung, ab der sich die Raeder gerade so drehen
TRAEGHEIT = 0.06           # Sekunden, hilft beim Anfahren und Bremsen
TOLERANZ_GRAD = 3          # so genau muss jedes Rad stehen (Motorgrad)

# Gabel
GABEL_RICHTUNG = 1                 # -1, falls "hoch" nach unten faehrt
GABEL_MM_PRO_UMDREHUNG = 12 * pi   # 12er LEGO-Ritzel (Modul 1)
GABEL_UNTEN = 40                   # mm ueber dem Boden: Oberkante der Zinken bei Hoehe 0
GABEL_MAX_MM = 215                 # hoeher darf die Gabel nicht. Erst von Hand pruefen!
GABEL_TEMPO = 100                  # mm/s
GABEL_BESCHLEUNIGUNG = 600         # mm/s^2, kleiner = sanfter
GABEL_KRAFT = 1.0                  # 0..1
GABEL_KP = 6                       # Haerte der Positionsregelung
GABEL_KI = 1                       # gleicht Gewicht und Reibung aus

# Kameras (Raspberry Pi Camera Module 3 Wide, hochkant eingebaut)
#   drehen:      90 oder 270, damit das Bild aufrecht ist (270, falls es Kopf steht)
#   hoehe:       Linse ueber dem Boden in mm
#   neigung:     so viele Grad schaut sie nach unten (0 = geradeaus)
#   vor_achse:   Linse so viele mm vor der Radachse (negativ = dahinter)
#   blickwinkel: Grad entlang der langen Bildseite
KAMERAS = {
    0: {"drehen": 90, "hoehe": 314, "neigung": 48, "vor_achse": 0, "blickwinkel": 102},
    1: {"drehen": 90, "hoehe": 314, "neigung": 48, "vor_achse": 0, "blickwinkel": 102},
}

# Farben als (H 0..179, S 0..255, V 0..255). In der Vorschau anklicken!
# Offizielles Gruen der Kisten: #00D072 = H 76
GRUEN_VON = (62, 90, 50)
GRUEN_BIS = (87, 255, 255)

# WRO Smart Warehouse (internationale Regeln vom 2. November 2026)
KISTE_BREITE = 80.0        # mm, vom Gang aus gesehen (100 tief, 50 hoch)
REGAL_MITTE = 225          # mm, darauf stehen die Kisten (Ebenen: 135, 225, 315)
WORKBENCH_HOEHE = 45       # mm

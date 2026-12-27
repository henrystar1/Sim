# Smart Warehouse Simulator

3D-Simulator für WRO 2027 Future Engineers (Senior), Aufgabe 1 und 2, mit unserem Gabelstapler-Roboter.
Programme schreibt man ohne Imports, die fertige `main.py` erzeugt die Seite.

## Auf GitHub veröffentlichen

1. Neues Repository anlegen und **den Inhalt dieses Ordners** hochladen (`index.html` muss ganz oben liegen).
2. Im Repository: *Settings* → *Pages* → Branch `main`, Ordner `/ (root)` → *Save*.
3. Nach ein bis zwei Minuten steht dort die Adresse der Seite. Auf dem iPad in Safari öffnen.

Ohne Internet: Ordner auf dem Computer behalten und `index.html` doppelt anklicken.

## Auf den Roboter bringen

Unter **Datei** die `main.py` und einmal das ZIP herunterladen, beides in denselben Ordner auf dem Raspberry Pi legen
und `python3 main.py` starten.

## Was liegt wo?

| Datei | Inhalt |
| --- | --- |
| `js/feld.js` | alle Maße von Feld und Roboter |
| `js/simulation.js` | Physik, Fahrregelung, Kameras, Punkte |
| `js/python.js` | main.py erzeugen, einlesen und ausführen |
| `js/roboter3d.js` | 3D-Modell des Roboters |
| `js/ansicht.js` | 3D-Feld, Kamerabilder, Maßband |
| `js/app.js`, `js/bloecke.js` | Bedienung und Block-Programmierung |
| `js/dateien.js` | eingebaute Kopie von `roboter/` für den Betrieb ohne Internet |
| `roboter/` | die Dateien für den Raspberry Pi, aus ihnen entsteht das ZIP |

Änderst du etwas in `roboter/`, benutzt die veröffentlichte Seite automatisch die neue Fassung von `config.py` und `bloecke.py`
sowie aller Dateien im ZIP. `antrieb`, `gabel` und `kamera` sind in der Simulation nachgebaut (`SIM_MODULE` in `js/python.js`).

## Quellen

- WRO Future Engineers Game Rules und General Rules, Stand 2. November 2026
- Maße von Kiste, Regal und Workbench: "WRO Future Engineers – Smart Warehouse by HP Robots / MORAVIA Consulting",
  https://github.com/ppatlux/wro-fe-smart-warehouse (nur Maße, keine 3D-Dateien übernommen)
- Bibliotheken: siehe `LIZENZEN.txt`

Dies ist kein offizielles Angebot der WRO. Der Simulator wurde mit Hilfe von KI (Claude) erstellt.

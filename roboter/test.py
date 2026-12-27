"""Fehlersuche. Roboter aufbocken, dann: python3 test.py"""
from time import sleep

from buildhat import Hat, Motor

import config as c

hat = Hat()
print("Angeschlossen:", hat.get())
print(f"Spannung ohne Last: {hat.get_vin():.2f} V")


def messen(name, motor, starten):
    vorher = motor.get_position()
    starten()
    sleep(0.5)
    spannung = hat.get_vin()
    mitte = motor.get_position()
    sleep(0.5)
    tempo = abs(motor.get_position() - mitte) / 0.5
    motor.stop()
    sleep(0.3)
    print(f"  {name}: {motor.get_position() - vorher} Grad bewegt, "
          f"{tempo:.0f} Grad/s, {spannung:.2f} V")
    return tempo


input("\nEnter: Gabelmotor testen (bewegt sich kurz hin und her) ")
gabel = Motor(c.PORT_GABEL)
gabel.plimit(c.GABEL_KRAFT)
print("  Abstand zur Nullmarke:", gabel.get_aposition())
messen("Gabel hin", gabel, lambda: gabel.pwm(0.4))
messen("Gabel zurueck", gabel, lambda: gabel.pwm(-0.4))

input("\nEnter: linkes und rechtes Rad vergleichen (Raeder muessen frei drehen) ")
schnellstes = []
for name, port, richtung in (("links", c.PORT_LINKS, c.RICHTUNG_LINKS),
                             ("rechts", c.PORT_RECHTS, c.RICHTUNG_RECHTS)):
    motor = Motor(port)
    motor.plimit(c.FAHR_KRAFT)
    print(name)
    input("  Enter: wenig Leistung, auf Ruckeln achten ")
    messen("30 %", motor, lambda: motor.pwm(0.3 * richtung))
    input("  Enter: volle Leistung, Rad muss VORWAERTS drehen ")
    schnellstes.append(messen("100 %", motor, lambda: motor.pwm(1.0 * richtung)))
print(f"\nIn config.py eintragen: MOTOR_LEERLAUF = {min(schnellstes):.0f}")

#!/usr/bin/env python3
"""Bruitages de LeapMultix fabriqués par le code : sinus et bruit filtré, sans aucun fichier son.

  python3 -I .claude/skills/generating-sound-effects/synthese.py ecrire <dossier> [son…]
  python3 -I .claude/skills/generating-sound-effects/synthese.py verifier

Chaque son est réglé par les nombres de sa fonction ; même graine, même son. « verifier » refait
les sons et les compare à assets/sounds. Demande numpy et scipy.

Une courbe est une liste de points (instant en ms, valeur) : des Hz pour une hauteur, des dB pour
un volume. Un partiel est (Hz, dB, durée en ms pour perdre 20 dB).
"""
import pathlib
import sys
import wave

import numpy as np
from scipy.interpolate import PchipInterpolator
from scipy.signal import butter, sosfiltfilt

RACINE = pathlib.Path(__file__).resolve().parents[3]
SONS_DU_JEU = RACINE / "assets" / "sounds"
CADENCE = 44100
CRETE_MAX = -3
QUINTE = 1.4983


def echantillons(duree):
    return int(round(duree * CADENCE / 1000))


def gain(decibels):
    return 10 ** (np.asarray(decibels, float) / 20)


def temps(nombre):
    """Instant de chaque échantillon, en ms."""
    return np.arange(nombre) / CADENCE * 1000


def courbe(points, nombre):
    """Courbe douce qui passe par les points."""
    instants, valeurs = zip(*points)
    if len(points) == 1:
        return np.full(nombre, float(valeurs[0]))
    x = np.arange(nombre) / CADENCE * 1000
    return PchipInterpolator(instants, valeurs)(np.clip(x, instants[0], instants[-1]))


def note(duree, hauteur, volume, harmoniques=((1, 0),), tremblement=None):
    """Note qui glisse. Tremblement : (fois par seconde, demi-tons, décalage)."""
    nombre = echantillons(duree)
    frequence = np.exp(courbe([(t, np.log(f)) for t, f in hauteur], nombre))
    if tremblement:
        vitesse, ampleur, decalage = tremblement
        t = np.arange(nombre) / CADENCE
        frequence = frequence * 2 ** (
            ampleur * np.sin(2 * np.pi * vitesse * t + decalage) * 1 / 12
        )
    phase = 2 * np.pi * np.cumsum(frequence) / CADENCE
    son = sum(
        gain(niveau) * np.sin(rang * phase) * (rang * frequence < 19000)
        for rang, niveau in harmoniques
    )
    return son * gain(courbe(volume, nombre))


def souffle(duree, bandes, graine):
    """Bruit filtré : une bande est (grave en Hz, aigu en Hz, volume)."""
    hasard = np.random.default_rng(graine)
    nombre = echantillons(duree)
    son = np.zeros(nombre)
    for grave, aigu, volume in bandes:
        filtre = butter(3, (grave, aigu), "bandpass", fs=CADENCE, output="sos")
        bruit = sosfiltfilt(filtre, hasard.standard_normal(nombre + 4000))[2000 : 2000 + nombre]
        son += bruit / np.sqrt((bruit**2).mean()) * gain(courbe(volume, nombre))
    return son


def lame(duree, partiels, attaque):
    """Lame, bois ou clochette frappés : des partiels qui s'éteignent chacun à leur vitesse."""
    t = temps(echantillons(duree))
    son = sum(
        gain(niveau) * np.sin(2 * np.pi * frequence * t / 1000) * gain(-20 * t / extinction)
        for frequence, niveau, extinction in partiels
    )
    return son * np.minimum(1, t / attaque)


def melange(duree, *sons):
    """Sons posés chacun à son départ : (ms, son)."""
    total = np.zeros(echantillons(duree))
    for depart, son in sons:
        debut = echantillons(depart)
        garde = min(len(son), len(total) - debut)
        total[debut : debut + garde] += son[:garde]
    return total


def finir(son, force):
    """Bords doux, puis la force voulue (dB de la tranche de 50 ms la plus forte)."""
    son = son.copy()
    entree = echantillons(1.5)
    sortie = min(echantillons(12), len(son) // 3)
    son[:entree] *= np.linspace(0, 1, entree)
    son[-sortie:] *= np.linspace(1, 0, sortie)
    tranche = CADENCE // 20
    plus_fort = max(
        np.sqrt((son[i : i + tranche] ** 2).mean())
        * np.sqrt(min(len(son), tranche) / tranche)
        for i in range(0, max(1, len(son) - tranche // 2), tranche // 4)
    )
    return son * min(gain(force) / plus_fort, gain(CRETE_MAX) / np.abs(son).max())


def bonne_reponse():
    """Deux notes pincées, la seconde une quinte plus haut (réglage du propriétaire)."""

    def pincee(frequence, duree):
        t = temps(echantillons(duree))
        corps = lame(duree, [(frequence, 0, 400), (frequence * 5.55, -19, 260)], 1.5)
        ongle = souffle(duree, [(300, 5000, [(0, -24), (8, -36), (16, -70), (duree, -90)])], 3)
        fondu = np.where(t > 0.54 * duree, (duree - t) / (0.46 * duree), 1)
        return (corps + ongle) * fondu

    return melange(230, (0, pincee(499, 130)), (100, pincee(499 * QUINTE, 130 / QUINTE)))


def erreur():
    """Deux bulles rondes : « presque ! »."""
    timbre = ((1, 0), (2, -44), (3, -58))
    premiere = note(
        125,
        [(0, 326), (35, 350), (60, 470), (85, 580), (100, 690), (122, 765)],
        [(0, -16), (6, -12), (40, -11), (70, -4), (90, -7), (102, -19), (125, -45)],
        timbre,
    )
    seconde = note(
        240,
        [(0, 520), (12, 420), (28, 316), (45, 325), (90, 366), (140, 415), (190, 500), (235, 580)],
        [(0, -26), (8, -9), (30, -7), (70, -4), (100, -5), (150, -13), (200, -23), (240, -38)],
        timbre,
    )
    return melange(384, (0, premiere), (142, seconde))


def ami_touche():
    """« Boing » rond qui monte puis redescend."""
    return note(
        412,
        [
            (0, 992), (20, 1022), (50, 1085), (80, 1152), (105, 1200),
            (125, 1213), (150, 1195), (200, 1132), (300, 1025), (410, 905),
        ],
        [
            (0, -7), (6, -5), (35, -5), (60, -9), (120, -11), (140, -9),
            (180, -12), (240, -17), (300, -22), (350, -29), (412, -38),
        ],
        ((1, 0), (0.5, -44), (2, -37), (3, -42), (4, -48)),
    )


def tir_bulle():
    """Bulle douce qui descend."""
    return note(
        262,
        [
            (0, 768), (20, 726), (40, 668), (60, 600), (90, 538),
            (130, 482), (170, 445), (210, 412), (260, 373),
        ],
        [(0, -5), (8, -3), (60, -4), (90, -5), (120, -10), (160, -19), (200, -25), (260, -36)],
        ((1, 0), (2, -41), (3, -29), (4, -45)),
    )


def vie_perdue():
    """Sifflet qui tremble et se dégonfle."""
    duree, haut, bas, fin = 692, 1700, 1430, 1470
    sifflet = note(
        duree,
        [(0, haut * 1.04), (duree * 0.35, (haut * bas) ** 0.5), (duree * 0.8, bas), (duree, fin)],
        [(0, -9), (10, -7), (200, -8), (400, -6), (600, -6), (630, -13), (660, -23), (692, -38)],
        ((1, 0), (2, -34), (3, -27), (4, -41)),
        (8, 1.35, -0.35),
    )
    air = souffle(
        duree,
        [
            (200, 1000, [(0, -44), (duree * 0.87, -44), (duree, -62)]),
            (4000, 14000, [(0, -36), (duree * 0.87, -40), (duree, -60)]),
        ],
        5,
    )
    return sifflet + air


def choc_mou(duree, haut, bas, tenue, volume, clac, graine, second):
    """Choc de ballon : une note grave qui tombe et un clac étouffé."""
    milieu = (haut * bas) ** 0.5
    corps = note(
        duree,
        [(0, haut), (12, milieu * 1.15), (26, bas * 1.25), (tenue, bas)],
        volume,
        ((1, 0), (2, second), (3, second - 7)),
    )
    son = corps + souffle(
        duree,
        [
            (200, 500, [(0, clac - 14), (12, clac - 16), (30, clac - 33), (60, clac - 60)]),
            (500, 2000, [(0, clac - 21), (14, clac - 20), (30, clac - 36), (60, clac - 65)]),
            (2000, 11000, [(0, clac - 34), (14, clac - 30), (30, clac - 45), (60, clac - 70)]),
        ],
        graine,
    )
    entree, sortie = echantillons(3), echantillons(6)
    son[:entree] *= np.sin(np.linspace(0, np.pi / 2, entree)) ** 2
    son[-sortie:] *= np.linspace(1, 0, sortie)
    return son


def ballon():
    """Ballon en mousse frappé."""
    volume = [(0, -14), (9, -2), (20, -3), (32, -13), (45, -23), (60, -31), (72, -36)]
    return choc_mou(72, 205, 62, 45, volume, 0, 11, -14)


def gardien():
    """Ballon bloqué dans les gants, après un léger souffle."""
    volume = [(0, -16), (8, -3), (20, -5), (32, -12), (45, -21), (62, -31)]
    return melange(
        86,
        (0, souffle(44, [(500, 2500, [(0, -44), (24, -34), (42, -44)])], 8)),
        (0, note(34, [(0, 51)], [(0, -32), (24, -18), (34, -30)])),
        (24, choc_mou(62, 170, 56, 34, volume, -4, 12, -16)),
    )


def maillet():
    """« Bonk » rebondi suivi d'un petit « pop »."""
    corps = lame(
        110,
        [
            (352, -9, 45), (530, -8, 95), (690, -5, 95), (745, -5, 60),
            (900, -9, 30), (1366, -4, 34), (1717, -14, 40),
        ],
        0.8,
    )
    clac = souffle(
        110,
        [
            (200, 1500, [(0, -14), (30, -19), (70, -30), (110, -60)]),
            (1500, 4000, [(0, -24), (40, -26), (85, -38), (110, -65)]),
            (4000, 14000, [(0, -27), (30, -29), (70, -37), (110, -62)]),
        ],
        21,
    )
    pop = note(
        130,
        [(0, 2350), (25, 2020), (50, 1600), (75, 1420), (130, 1365)],
        [(0, -34), (12, -21), (32, -18), (50, -22), (70, -27), (130, -33)],
        ((1, 0), (3, -13)),
    )
    fin = note(130, [(0, 1020)], [(0, -60), (45, -34), (80, -29), (130, -32)])
    return melange(190, (0, corps), (0, clac), (58, pop), (58, fin))


def tic_tac():
    """Tic de bois : frôlement, claquement sec, petit rebond."""
    k = 1.08
    frolement = note(
        27,
        [(0, 1480 * k), (27, 1455 * k)],
        [(0, -44), (5, -28), (9, -20), (13, -20), (17, -30), (21, -28), (27, -30)],
        ((1, 0), (2, -18), (3, -18)),
    ) + souffle(27, [(700, 9000, [(0, -44), (10, -34), (18, -40), (24, -30), (27, -30)])], 35)
    bois = lame(
        60,
        [
            (1440 * k, 0, 17), (1545 * k, -9, 9), (1290 * k, -13, 8),
            (860 * k, -17, 9), (490 * k, -18, 7), (1780 * k, -13, 8),
        ],
        0.6,
    )
    claquement = souffle(
        60,
        [
            (250, 1200, [(0, -19), (4, -24), (9, -34), (20, -46), (60, -60)]),
            (1800, 5500, [(0, -13), (3, -19), (7, -33), (20, -44), (60, -60)]),
            (5500, 15000, [(0, -18), (3, -23), (8, -42), (20, -54), (60, -70)]),
        ],
        33,
    )
    rebond = note(
        16, [(0, 1450 * k)], [(0, -34), (4, -16), (9, -17), (16, -34)], ((1, 0), (2, -20))
    )
    piece = souffle(
        105,
        [
            (300, 1200, [(0, -52), (30, -50), (105, -66)]),
            (1200, 3600, [(0, -46), (30, -44), (105, -60)]),
            (3600, 9000, [(0, -52), (30, -52), (105, -68)]),
        ],
        34,
    )
    return melange(
        135,
        (0, frolement * gain(-8)),
        (26, bois),
        (26, claquement),
        (43, rebond * gain(-8)),
        (27, piece * gain(-11)),
    )


def turbo():
    """Montée rapide et souffle."""
    duree, bas, haut = 600, 252, 690
    montee = note(
        duree,
        [(0, bas), (duree * 0.5, bas**0.5 * haut**0.5), (duree * 0.95, haut), (duree, haut)],
        [
            (0, -12), (duree * 0.05, -12), (duree * 0.14, -8), (duree * 0.5, -7),
            (duree * 0.66, -8), (duree * 0.78, -12), (duree * 0.92, -17),
            (duree * 0.97, -25), (duree, -38),
        ],
        ((1, 0), (2, -23), (3, -17), (4, -21), (5, -30), (6, -30)),
    )
    vent = souffle(
        duree,
        [
            (500, 2000, [(0, -21), (duree * 0.5, -21), (duree, -31)]),
            (2000, 7000, [(0, -24), (duree * 0.5, -23), (duree, -31)]),
            (7000, 15000, [(0, -32), (duree * 0.7, -30), (duree, -40)]),
        ],
        41,
    )
    return montee + vent


def carte():
    """Papier qui se retourne, avec une lueur qui enfle."""
    return souffle(
        222,
        [
            (500, 1000, [
                (0, -52), (18, -46), (30, -33), (42, -50), (100, -56),
                (165, -44), (186, -26), (200, -34), (212, -56), (222, -70),
            ]),
            (1000, 2000, [
                (0, -48), (18, -38), (32, -33), (45, -50), (100, -47),
                (150, -34), (186, -20), (200, -28), (212, -44), (222, -60),
            ]),
            (2000, 7000, [
                (0, -32), (14, -23), (30, -21), (46, -32), (68, -32),
                (110, -25), (150, -21), (188, -14), (200, -20), (210, -34), (222, -46),
            ]),
            (7000, 15000, [
                (0, -29), (14, -24), (32, -21), (48, -33), (68, -29),
                (110, -22), (170, -19), (190, -20), (202, -28), (212, -44), (222, -56),
            ]),
        ],
        51,
    )


def paire():
    """Deux cartes qui glissent l'une vers l'autre, puis deux notes douces."""
    glisse = souffle(
        420,
        [
            (1000, 2000, [
                (0, -46), (150, -43), (300, -39), (335, -33),
                (362, -22), (385, -28), (400, -46), (420, -62),
            ]),
            (2000, 4000, [
                (0, -30), (220, -32), (290, -36), (330, -31), (345, -36),
                (366, -22), (388, -17), (402, -36), (420, -55),
            ]),
            (4000, 7000, [
                (0, -26), (60, -30), (180, -29), (300, -32), (345, -33),
                (366, -17), (385, -24), (402, -42), (420, -58),
            ]),
            (7000, 15000, [
                (0, -32), (100, -38), (240, -33), (330, -27), (345, -29),
                (366, -19), (385, -32), (402, -48), (420, -66),
            ]),
        ],
        61,
    )
    contact = note(
        80,
        [(0, 112), (80, 92)],
        [(0, -34), (8, -24), (24, -30), (44, -18), (58, -26), (80, -44)],
        ((1, 0), (3, -9)),
    )

    def douce(frequence):
        partiels = [(frequence, -14, 190), (frequence * 2, -26, 120), (frequence * 4, -30, 70)]
        return lame(320, partiels, 4)

    return melange(
        560,
        (0, glisse * gain(-4)),
        (340, contact * gain(2)),
        (345, douce(784)),
        (420, douce(1046.5)),
    )


def record():
    """Clochettes qui montent (do, mi, fa, sol, do) dans une poussière d'étoiles."""
    duree = 1000
    # Départ (ms), hauteur (Hz), niveau (dB), longueur
    clochettes = (
        (0, 523.3, -6, 1.35),
        (0, 659.3, -6, 0.95),
        (2, 698.5, -9, 0.4),
        (58, 784, -1, 0.95),
        (106, 2093, -15, 0.4),
        (150, 1046.5, -1, 1),
    )
    poussiere = souffle(
        duree,
        [
            (300, 3500, [
                (0, -10), (6, -17), (25, -31), (120, -35), (300, -58), (duree, -90),
            ]),
            (3500, 9000, [
                (0, -7), (6, -16), (30, -22), (140, -19), (260, -29), (500, -62), (duree, -90),
            ]),
            (9000, 13000, [
                (0, -7), (6, -15), (40, -17), (150, -16), (260, -26), (450, -56), (duree, -90),
            ]),
        ],
        72,
    )

    def cloche(frequence, niveau, longueur, reste):
        # Rang du partiel, écart de niveau (dB), extinction (ms)
        partiels = (
            (1, 0, 440), (1.0035, -13, 320), (2.679, -8, 290), (4.003, -1.5, 420),
            (6.6, -13, 380), (8.02, -17, 150), (9.33, -13, 280), (10.06, -20, 130),
        )
        reglages = [
            (frequence * rang, niveau + ecart, extinction * longueur)
            for rang, ecart, extinction in partiels
        ]
        return lame(reste, reglages, 1.2)

    return melange(
        duree,
        (0, poussiere),
        *[(t, cloche(f, niveau, long, duree - t)) for t, f, niveau, long in clochettes],
    )


# Son du jeu (assets/sounds/<nom>.wav) : sa force en dB et sa recette
SONS = {
    "ami-touche": (-14, ami_touche),
    "ballon": (-14.9, ballon),
    "bonne-reponse": (-10.6, bonne_reponse),
    "carte": (-18.7, carte),
    "erreur": (-12.9, erreur),
    "gardien": (-13.5, gardien),
    "maillet": (-14, maillet),
    "paire": (-20.2, paire),
    "record": (-14, record),
    "tic-tac": (-20.2, tic_tac),
    "tir-bulle": (-16, tir_bulle),
    "turbo": (-18.5, turbo),
    "vie-perdue": (-18.8, vie_perdue),
}


def fabriquer(nom):
    force, recette = SONS[nom]
    return np.round(finir(recette(), force) * 32767).astype("<i2")


def ecrire(dossier, noms):
    dossier.mkdir(parents=True, exist_ok=True)
    for nom in noms:
        with wave.open(str(dossier / f"{nom}.wav"), "wb") as fichier:
            fichier.setnchannels(1)
            fichier.setsampwidth(2)
            fichier.setframerate(CADENCE)
            fichier.writeframes(fabriquer(nom).tobytes())
        print(f"{nom}.wav")


def verifier():
    """Vrai si chaque son du jeu est bien celui que donne sa recette (à 1 pas de 16 bits près)."""
    conformes = True
    for nom in SONS:
        with wave.open(str(SONS_DU_JEU / f"{nom}.wav"), "rb") as fichier:
            jeu = np.frombuffer(fichier.readframes(fichier.getnframes()), dtype="<i2")
        refait = fabriquer(nom)
        pareil = len(jeu) == len(refait) and np.abs(jeu.astype(int) - refait).max() <= 1
        conformes = conformes and pareil
        print(f"{nom} : {'conforme' if pareil else 'DIFFÉRENT'}")
    return conformes


def commande_ecrire(arguments):
    dossier, *noms = arguments
    inconnus = [nom for nom in noms if nom not in SONS]
    if inconnus:
        sys.exit(f"Son inconnu : {', '.join(inconnus)}")
    ecrire(pathlib.Path(dossier), noms or list(SONS))


def main(arguments):
    commande, *reste = arguments or [""]
    if commande == "ecrire" and reste:
        commande_ecrire(reste)
    elif commande == "verifier" and not reste:
        sys.exit(0 if verifier() else 1)
    else:
        sys.exit(__doc__)


if __name__ == "__main__":
    main(sys.argv[1:])

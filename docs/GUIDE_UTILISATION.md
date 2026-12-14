# 📖 Guide d'Utilisation Complet — WLED Studio

Bienvenue dans le manuel complet de **WLED Studio**. Ce guide couvre pas à pas l'installation, la configuration de vos panneaux LED WLED, la création d'animations Pixel Art, le Storyboard Multi-Matrices, l'Arcade LED et l'intégration Home Assistant.

---

## Sommaire

1. [Installation & Démarrage](#1-installation--démarrage)
2. [Connecter & Calibrer vos matrices WLED](#2-connecter--calibrer-vos-matrices-wled)
3. [Comprendre les 2 modes : Serveur 24/7 vs Direct](#3-comprendre-les-2-modes--serveur-247-vs-direct)
4. [Studio Live (Écran, Vidéo, GIF, Caméra)](#4-studio-live-écran-vidéo-gif-caméra)
5. [Mode Serveur 24/7 (Effets, Micro WLED, Horloge/Météo, Playlist)](#5-mode-serveur-247-effets-micro-wled-horlogemétéo-playlist)
6. [Studio d'Animation Pixel Art & Storyboard Multi-Matrices](#6-studio-danimation-pixel-art--storyboard-multi-matrices)
7. [Arcade LED (Snake, Tetris, Space Invaders)](#7-arcade-led-snake-tetris-space-invaders)
8. [Home Assistant (Add-on Ingress & HACS)](#8-home-assistant-add-on-ingress--hacs)
9. [Dépannage & FAQ](#9-dépannage--faq)

---

## 1. Navigation à 8 espaces de travail

WLED Studio est organisé en **8 espaces dédiés** (barre latérale desktop rétractable `☰`, et barre inférieure mobile 4 onglets + tiroir **Plus**) :

1. **Vue d'ensemble** : aperçu LED fidèle à l'état matériel réel (éteint si le panneau est éteint), favoris rapides, **Statuts rapides** (*En réunion, On Air, En game, Pause, Dispo*), **🌿 Mode Éco (-40 %)** et bouton **⚡ Mode WLED natif**.
2. **Effets & scènes** : galerie d'effets 24/7 avec barre de recherche en direct, Auto-VJ, Zen (*Aquarium, Aurores, Feu d'artifice*) et Spatiaux 360°.
3. **Studio créatif** : éditeur Pixel Art à grille haute lisibilité (damier + repères + pastille *Non enregistré* + raccourcis clavier), **🌈 Créateur de Dégradés & Scintillements 1D** (pour rubans & guirlandes), Storyboard Multi-Matrices et Bibliothèque.
4. **Audio & vidéo** : Visualiseur Audio (Micro WLED AudioSync UDP `11988` ou local), Partage d'écran, Vidéo/Image/GIF, Caméra et Ambilight.
5. **Outils & divertissement** : *Infos & Utilitaires* (Horloges, Météo, Texte 24/7 net, Pomodoro, AQI/UV, Tickers) et *Jeux & Détente* (**7 mini-jeux + Manettes Smartphone `/pad`**, **🚨 Buzzer Quiz `/buzzer`** avec *Manche suivante / Scores à 0 / Vider participants*, **🎤 Formes Parlantes & Chantantes + Éditeur Prop Coro**, **🎡 Roulette LED**, **🥚 Tamagotchi 1996 24/7** sans compagnon au démarrage, Dé, Pile ou Face, Respiration).
6. **Automatisations** : Scènes multi-contrôleurs, Playlist 24/7, Planificateur, Jour/Nuit Auto, Sleep Timer, Alertes, Uptime et Journal d'événements.
7. **Contrôleurs WLED & réseau** : Contrôleurs **WLED & Twinkly** (**Matrice 2D / Ruban 1D / Guirlande / Prop Coro**), Mosaïque 2D, **🔊 Section dédiée Enceintes Audio (Home Assistant + Wi-Fi DLNA + Ajout manuel)**, Calibration Couleurs & **Mappage Caméra 3D façon Twinkly (🟢/🟠/🔴) + Push `/json/cfg`**, MQTT, Home Assistant YAML, Sauvegarde/Restauration et Mode Kiosque PIN.
8. **Paramètres** : Thème (**Clair par défaut** / Sombre Pro), Densité (**Confortable / Compact expert**), Accent, Style LED, Langue (`FR/EN/DE/ES`), **🔔 Notifications navigateur**, **🎛️ Interrupteur Studio Avancé (Séquenceur Pro type xLights) + Connexion Home Assistant** et QR Codes (`/remote`, `/draw`, `/pad`, `/buzzer`, `/guest`).
9. **🎛️ Séquenceur Pro *(optionnel, activable dans Paramètres)*** : Timeline multi-pistes façon xLights avec waveform audio, **auto-paroles LRC (`LRCLIB.net`)**, 14 effets (dont **Prop Coro Chantant**), aperçu scène multi-LEDs et diffusion synchro sur **enceintes HA / Wi-Fi DLNA**.

---

## 1 bis. Installation & Démarrage

### Option A — Micro-Docker (Recommandé, ~8,5 Mo)

```bash
docker compose up -d --build
```

Accédez ensuite à **`http://<IP-DU-SERVEUR>:8090`**.

> `network_mode: host` est activé par défaut sur Linux pour permettre le scan automatique du réseau de votre box, le QR Code avec la vraie IP locale et le multicast AudioSync UDP `11988`.

### Option B — Linux Natif / Raspberry Pi

```bash
chmod +x scripts/install-linux.sh
./scripts/install-linux.sh
```

Le service `systemd` (`wled-studio.service`) démarre automatiquement au boot.

### Option C — Add-on Home Assistant (HAOS / Supervised)

1. Dans Home Assistant : **Paramètres → Modules complémentaires → Boutique → Menu `⋮` → Dépôts**.
2. Ajoutez `https://github.com/lycosasupositwar/wled-studio`.
3. Installez **WLED Studio** et activez **Afficher dans la barre latérale** (Ingress).

---

## 2. Connecter & Calibrer vos matrices WLED

### Ajouter un contrôleur WLED ou Twinkly
1. Ouvrez l'onglet **Contrôleurs WLED & réseau**.
2. Cliquez sur **🔍 Scanner le réseau** : WLED Studio détecte automatiquement tous les contrôleurs **WLED** et **Twinkly** présents sur votre réseau local (avec import automatique de la carte 2D/3D pour les sapins/rideaux Twinkly).
3. Choisissez le protocole :
   - **DDP (`4048`)** : **recommandé** pour WLED.
   - **Art-Net (`6454`)** ou **E1.31 / sACN (`5568`)** : pour contrôleurs DMX ou multicast.
   - **Twinkly (`7777`)** : streaming temps réel natif Twinkly RT v3 (Strings, Curtain, Squares, Flex, Dots).
4. Pour calibrer une matrice (mono ou multi-dalles `4×4`/`8×8`/`16×16`…) ou un sapin en 3D : ouvrez **🎯 Calibrer**, **activez d'abord la caméra**, puis utilisez **Auto-Orientation & Serpentin** (+ **Corriger config 2D WLED** pour écrire `mpc: N` dans `/json/cfg`) ou **🎄 Scan 3D (Passe 1 → Passe suivante)** avec retour couleur **🟢 Vert / 🟠 Orange / 🔴 Rouge** directement sur vos LEDs.

### Vérifier l'orientation & le câblage en 5 secondes
Allez dans **Mode Serveur 24/7** et lancez **📐 Mire Calibration** :
- Le coin **Rouge** doit être en **haut à gauche**,
- Le coin **Vert** en **haut à droite**,
- Le coin **Bleu** en **bas à gauche**,
- Le coin **Jaune** en **bas à droite**.

Si l'image est à l'envers ou décalée, éditez votre contrôleur et ajustez **Rotation (`0/90/180/270°`)**, **Miroir H/V**, **Serpentin (Zigzag)** ou **Ordre Couleurs (`RGB/GRB`)**.

### Configurer un Mur Multi-Matrices
Pour assembler plusieurs panneaux en un seul écran continu (ex. deux `16×16` côte à côte) :
1. Dans **Studio Live → Matrice Virtuelle**, réglez la taille globale à **`32×16`**.
2. Dans **Contrôleurs & Mur** :
   - Panneau 1 : `16×16`, `OffsetX = 0`, `OffsetY = 0`
   - Panneau 2 : `16×16`, `OffsetX = 16`, `OffsetY = 0`

---

## 3. Comprendre les 2 modes : Serveur 24/7 vs Direct

La barre supérieure affiche toujours clairement ce qui tourne sur vos LEDs :

| Badge | Signification | Peut-on fermer le navigateur / téléphone ? |
| :--- | :--- | :---: |
| 🟢 **`SERVEUR 24/7`** | Effets, Horloge/Météo, Micro WLED, Playlist 24/7, Animations sauvegardées, Storyboard | **✅ OUI** — le serveur Go continue de diffuser 24h/24 |
| 🟣 **`LIVE`** | Capture d'écran, Vidéo/GIF local, Caméra PC/Mobile, Arcade LED, Aperçu dessin | **❌ NON** — l'image vient en direct de votre appareil |

### Contrôle de la cible (Mur complet ou Matrice indépendante)
Utilisez le menu déroulant en haut à droite (**`🧩 Toutes (Mur)`** ou **`📍 Nom du panneau`**) :
- **`🧩 Toutes (Mur)`** : vos actions s'appliquent à l'ensemble de vos matrices actives.
- **`📍 Panneau précis`** : vos actions s'appliquent **uniquement à ce panneau**, sans couper ce qui tourne déjà sur les autres ! *(Votre dernier choix est mémorisé automatiquement.)*

> Lorsque vous revenez sur l'application (ou l'ouvrez depuis un autre appareil), l'aperçu LED de la 1ʳᵉ page affiche automatiquement en temps réel ce qui est actuellement diffusé par le serveur.

---

## 4. Studio Live (Écran, Vidéo, GIF, Caméra)

- **Lancement rapide Serveur (`24/7 AUTONOME`)** : 4 boutons 1-clic (*🔥 Feu*, *🌈 Plasma*, *🕒 Horloge*, *🔁 Playlist*).
- **Diffuser depuis cet appareil (`EN DIRECT`)** :
  - **🖥️ Écran / Fenêtre** : choisissez un écran, une fenêtre ou un onglet (ex. YouTube, Spotify visualizer).
  - **🎬 Vidéo / Image / GIF** : glissez-déposez un MP4, WebM, PNG, JPG ou GIF animé (décodage multi-frames natif) avec barre de lecture et boucle.
  - **📷 Caméra** : webcam ou caméra avant/arrière sur smartphone (bouton *Changer de caméra*).
- **Traitement d'image & 📺 Mode Ambilight** : cadrage (*Remplir / Adapter / Étirer*), luminosité, contraste, saturation, zoom, Gamma, **Mode Ambilight** (*Ambiance* globale ou *Bords TV* projetés) + curseur **Lissage Ambilight** anti-scintillement.
- **🎨 Apparence & Langue** : cliquez sur **`🎨`** en haut pour choisir parmi **6 dispositions UI** (*Studio*, *Dock VisionOS*, *Onglets Material/HA*, *Compact Pro Launchpad*, *Cinéma*, *Télécommande Stream Deck*), **5 thèmes** (*Néon, Clair, OLED, HA, Cyberpunk*), **6 couleurs d'accent** et **3 styles d'aperçu LED** (*Diodes, Halo, Pixels*). Changez de langue (`FR / EN / DE / ES`) dans la barre latérale ou l'onglet QR.
- **HTTPS LAN intégré (`:8443`)** : WLED Studio génère automatiquement un certificat TLS local couvrant toutes vos IPs de box (auto-régénéré si l'IP change) pour débloquer la caméra et le micro sur smartphone sans reverse-proxy externe.
- **Export GIF** : cliquez sur **🔴 GIF** au-dessus de l'aperçu LED pour enregistrer l'affichage en cours en fichier `.gif` aux dimensions exactes de votre matrice.

---

## 5. Mode Serveur 24/7 (Effets, Micro WLED, Horloge/Météo, Playlist)

Tout ce qui se trouve dans l'onglet **Mode Serveur 24/7** tourne sur le serveur même après fermeture de la page :

1. **12 Effets Autonomes** : *Plasma Néon*, *Feu Réaliste (DOOM Fire 2D)*, *Arc-en-Ciel*, *Pluie Matrix*, *Dégradé Fluide*, *Couleur Fixe*, *Stroboscope*, *Starfield 3D*, *Lampe à Lave*, *Océan*, *Confettis*, *Mire Calibration*.
2. **📊 Widgets Capteurs & ⏳ Compte à Rebours** : affichez une étiquette + valeur dynamique (`POST /api/widget`) ou un minuteur / compte à rebours vers une date (`POST /api/countdown`).
3. **Visualiseur Audio avec le Micro de votre WLED (AudioSync UDP `11988`)** :
   - Sur votre WLED équipé d'un micro : **Config → Usermods → AudioReactive → UDP Sound Sync → Mode : `Send`**.
   - Dans WLED Studio : le voyant passe au vert (**`● Signal Micro WLED reçu`**). Choisissez un des 4 styles (*Barres*, *Miroir*, *Onde Radiale*, *VU-Mètre*) et cliquez sur **Activer le Visualiseur**.
3. **Horloge & Météo Autonome** : renseignez votre ville / latitude / longitude (API gratuite Open-Meteo, sans clé API), choisissez la couleur et cliquez sur **▶ Lancer**.
4. **Notifications Flash (`POST /api/notify`)** : affiche une alerte défilante temporaire (ex. *SONNETTE !*) pendant `N` secondes puis reprend automatiquement l'effet ou l'horloge précédente.
5. **Playlist Serveur 24/7 & Planificateur Quotidien** : enchaînez effets, horloge/météo, textes et animations sauvegardées, et programmez des horaires automatiques (ex. `18:00 → Playlist`, `23:00 → Blackout`).

---

## 6. Studio d'Animation Pixel Art & Storyboard Multi-Matrices

### Outils & Raccourcis Clavier
- **Outils** : Pinceau (1/2/3 px), Gomme, Pot de peinture, Pipette, Ligne, Rectangle & Cercle (**contour ou forme pleine**), **Pelure d'oignon**, **Miroir H / V**, décalage `← ↑ ↓ →`, **Rotation 90° (`↻`)**, **Miroir de frame (`⇄`)**, **Inverser couleurs (`◐`)**, **🖼️ Import GIF/Image** directement dans la timeline, **🎨 Décor → Toutes les frames**, **✨ Fondu (Morphing)**, **Import/Export JSON** (`.wledanim.json`), et **Webhooks NFC / Siri (`🔗`)**.
- **📤 Flasher WLED Multi-Slots (Mode 100 % Hors-Ligne)** : choisissez un slot (`#100`, `#125`, `#150`, `#175`, `#200`) pour stocker **plusieurs animations autonomes** dans la mémoire flash du contrôleur WLED en **Playlist native** (et nettoyez un slot en 1 clic avec `🧹`). Fonctionne sur tout WLED officiel, même Wi-Fi / serveur éteint !
- **🧱 Mur Vidéo / Mosaïque 2D & 💾 Backup Complet** : dans l'onglet **Panneaux**, alignez vos matrices en 1 clic (`N×1`, `1×N`, `2×2`) pour diffuser sur 1 seul grand écran synchronisé. Dans **Mobile / À propos**, exportez et restaurez toute votre configuration + vos animations en un seul fichier `.json`.
- **🍅 Pomodoro, 🍃 Air/UV, 🌅 Aube & 🌙 Jour/Nuit Auto** : disponibles dans l'onglet **Serveur**, tous 100 % autonomes et gratuits (Open-Meteo sans clé API).
- **🧙‍♂️ Démo Aventurier & Sauvegarde de Storyboards** : cliquez sur **`🧙‍♂️ Démo Aventurier`** pour générer et lancer automatiquement 3 scènes Pixel Art adaptées aux tailles réelles de vos panneaux, puis sauvegardez vos propres Storyboards pour les déclencher depuis la page ou Home Assistant !
- **Raccourcis clavier** : `Ctrl+Z` (Annuler), `Ctrl+Y` (Rétablir), `Espace` (Lecture/Pause), `← / →` (Frame précédente/suivante), `B` (Pinceau), `E` (Gomme), `G` (Remplir).

### Création ultra-rapide
- **16 modèles prêts à l'emploi** adaptés automatiquement aux panneaux **`8×8`**, **`16×16`** et **`32×32+`** (*Traîneau du Père Noël*, *Sapin*, *Bonhomme de Neige*, *Halloween*, *Feu d'Artifice*, *Synthwave*, *Orage*, *Feu de Camp*, *Fusée*, *OVNI*, *Pac-Man*, *Dino Runner*, *Nyan Cat*, *Aquarium*, *Cœur*, *Invader*).
- **✨ Auto-Animation depuis 1 seule frame (8 styles)** : dessinez une seule image, choisissez un style (*Défilement H/V*, *Pulsation*, *Cycle Arc-en-Ciel*, *Rebond*, *Scintillement*, *Rotation 90°*, *Glitch Néon*) et générez instantanément de vraies frames éditables dans la timeline.
- **📥 Import Img/GIF** : importez un PNG/JPG ou un GIF animé pour le convertir en frames éditables.
- **💬 Texte → Frames** : transforme un texte en frames défilantes Pixel Art.
- **🚀 Lancer sur le Serveur** : en **1 seul clic**, sauvegarde l'animation et la lance en mode autonome 24/7 !

### Tutoriel : Créer un Storyboard Multi-Matrices (ex. un aventurier sur 3 panneaux)
Même si vos panneaux sont de **tailles différentes** (ex. `8×8`, `16×16`, `32×32`) :
1. **Option 1 (une seule animation découpée)** : dessinez 40 frames puis dans **🌉 Storyboard & Parcours Multi-Matrices**, ajoutez :
   - Étape 1 : `Panneau 1` → `🎬 Scène / Frames` → Début `1` / Fin `12` → ✅ *Garder le décor allumé*
   - Étape 2 : `Panneau 2` → `🎬 Scène / Frames` → Début `13` / Fin `28` → ✅ *Garder le décor allumé*
   - Étape 3 : `Panneau 3` → `🎬 Scène / Frames` → Début `29` / Fin `40`
2. **Option 2 (un niveau de détail différent par panneau)** : sélectionnez le petit panneau en haut pour dessiner et sauvegarder `Scene_1_8x8`, puis sélectionnez le grand panneau pour dessiner `Scene_2_32x32`, et attribuez chaque animation à son étape dans le Storyboard !
3. Cliquez sur **🚀 Lancer l'Histoire** : chaque étape s'enchaîne de panneau en panneau en boucle sur le serveur.

---

## 7. Arcade LED (Snake, Tetris, Space Invaders, Pong, Casse-Briques)

Ouvrez l'onglet **Arcade LED** (`Jeux` sur mobile) :
- Choisissez **🐍 Snake**, **🧱 Tetris**, **👾 Space Invaders**, **🏓 Pong** ou **💥 Casse-Briques**.
- Le jeu démarre immédiatement sur la matrice sélectionnée (en haut).
- **Contrôles** : flèches / `WASD` + `Espace` au clavier, ou **pavé tactile D-Pad + bouton Action** sur smartphone.

---

## 8. Home Assistant (Add-on Ingress & HACS)

### Installer l'intégration HACS (Entités & Automatisations)
1. Dans **HACS → Intégrations → Menu `⋮` → Dépôts personnalisés**, ajoutez `https://github.com/lycosasupositwar/wled-studio` (catégorie *Intégration*) et installez **WLED Studio**.
2. Redémarrez Home Assistant, puis **Paramètres → Appareils et services → + Ajouter une intégration → WLED Studio**.
3. Saisissez l'URL de WLED Studio (ex. `http://127.0.0.1:8090` si installé en Add-on sur la même machine, ou `http://192.168.1.50:8090`).

### Exemples d'automatisations Home Assistant

**1. Notification flash quand quelqu'un sonne à la porte :**
```yaml
alias: "WLED - Alerte Sonnette"
trigger:
  - platform: state
    entity_id: binary_sensor.sonnette
    to: "on"
action:
  - service: wled_studio.notify
    data:
      text: "SONNETTE !"
      color: "#ef4444"
      duration: 10
```

**2. Lancer une animation sauvegardée à 18h00 :**
```yaml
alias: "WLED - Traîneau de Noël le soir"
trigger:
  - platform: time
    at: "18:00:00"
action:
  - service: select.select_option
    target:
      entity_id: select.wled_studio_animation
    data:
      option: "Traîneau du Père Noël"
```

---

## 9. Dépannage & FAQ

- **La caméra ou le micro du téléphone ne s'active pas en HTTP :** les navigateurs mobiles imposent **HTTPS** pour `getUserMedia`. Placez un reverse-proxy HTTPS (Caddy, Nginx Proxy Manager, Traefik) ou utilisez le **Micro WLED AudioSync (UDP 11988)** qui fonctionne sans HTTPS.
- **L'image est déformée ou inversée sur ma matrice physique :** utilisez **📐 Mire Calibration** et réglez *Serpentin / Rotation / Miroir V* dans **Contrôleurs & Mur**.
- **Le scan LAN ne trouve rien sur Docker Desktop (Windows/macOS) :** utilisez le mapping de port `8090:8090` et ajoutez vos contrôleurs par leur IP (ou appelez `/api/wled/discover?subnet=192.168.1`).
- **Comment mettre à jour ?**
  - **Docker** : `git pull && docker compose up -d --build`
  - **Home Assistant Add-on** : incrémenter `version` dans `wled-studio/config.yaml` puis cliquer sur *Mettre à jour* dans HA.
  - **HACS** : publier une Release GitHub (`v1.x.x`) puis mettre à jour depuis HACS.

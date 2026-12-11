<div align="center">

<img src="docs/banner.svg" alt="WLED Studio Banner" width="100%" />

<br />

[![Docker Size](https://img.shields.io/badge/Docker-~8.5%20Mo%20(scratch)-2496ED?style=for-the-badge&logo=docker&logoColor=white)](#-démarrage-rapide)
[![Home Assistant](https://img.shields.io/badge/Home%20Assistant-Add--on%20%2B%20Ingress-18BCF2?style=for-the-badge&logo=homeassistant&logoColor=white)](#-add-on-home-assistant-haos--supervised--ingress)
[![Go](https://img.shields.io/badge/Go-1.23%20Zero--Dep-00ADD8?style=for-the-badge&logo=go&logoColor=white)](#-architecture)
[![Protocols](https://img.shields.io/badge/DDP%20%7C%20Art--Net%20%7C%20E1.31-7C6CFF?style=for-the-badge)](#-protocoles-supportés)
[![PWA Ready](https://img.shields.io/badge/Mobile%20PWA-iOS%20%26%20Android-10B981?style=for-the-badge&logo=pwa&logoColor=white)](#-application-mobile-pwa--qr-code)
[![Linux & RPi](https://img.shields.io/badge/Linux%20%26%20Raspberry%20Pi-amd64%20%7C%20arm64-F59E0B?style=for-the-badge&logo=linux&logoColor=white)](#-linux-natif--raspberry-pi)

<p>
  <strong>Pilotez vos matrices LED 2D, rubans LED 1D et guirlandes WLED depuis une interface Web &amp; PWA moderne à 8 espaces de travail : effets 24/7, Studio Pixel Art, Dégradés 1D, Calibration Caméra &amp; xLights, Mini-jeux multijoueurs (/pad), Buzzer Quiz (/buzzer), Portail Invités (/guest) et intégration Home Assistant.</strong>
</p>

[📖 Guide d'utilisation](docs/GUIDE_UTILISATION.md) • [🏠 Guide Home Assistant & HACS](docs/HOME_ASSISTANT.md) • [Fonctionnalités](#-fonctionnalités) • [Démarrage rapide](#-démarrage-rapide) • [Studio Pixel Art](#-studio-danimation-pixel-art) • [API](#-api-rest--websocket)

</div>

---

## ✨ Aperçu Web & Mobile PWA

<div align="center">
  <img src="docs/preview.svg" alt="Aperçu Desktop Studio et Mobile PWA" width="100%" />
</div>

---

## 🚀 Fonctionnalités

| Catégorie | Ce que WLED Studio sait faire |
| :--- | :--- |
| 🧭 **8 Espaces de Travail, Thème Clair/Sombre & Densité** | Interface entièrement repensée : barre latérale desktop **rétractable**, barre mobile **4 onglets + tiroir « Plus »**, barre supérieure persistante (statut `Connecté/Hors-ligne`, luminosité, sélecteur panneau), **Thème Clair par défaut + Sombre Pro**, **6 couleurs d'accent**, **Mode Compact expert**, **4 langues** (`FR / EN / DE / ES`) et confirmations sur actions destructrices. |
| 🟦 **Adaptation Auto au Type de LED & Résolution** | Déclarez chaque contrôleur en **🟦 Matrice 2D**, **➖ Ruban LED 1D** ou **🎄 Guirlande / Sapin / Façade** : l'aperçu (grille, barre 1D, guirlande ou forme réelle) et les onglets s'adaptent automatiquement, avec conversion en panneau 2D en 1 clic. Police auto-scalée `3×5` / `4×5` + défilement auto pour un rendu net sur `8×8`, `16×16`, `32×8`, `32×32`, `64×64`. |
| 🔴 **Statuts Rapides, Mode Éco & Handover WLED Natif** | Boutons 1-clic **🔴 En réunion / 🎙️ On Air / 🎮 En game / ☕ Pause / 🟢 Dispo** (aussi via API/HA/Stream Deck), **🌿 Mode Éco (-40 % luminosité)**, compteur **Watts & coût mensuel `€/mois`**, et bouton **⚡ Mode WLED natif** pour rendre instantanément la main aux effets internes de l'ESP32. |
| 🎨 **Studio Créatif (Pixel Art + Dégradés 1D + Flash WLED)** | Éditeur Pixel Art avec **grille haute lisibilité** (damier + repères 4/8 px + pastille *Non enregistré* + raccourcis clavier), multi-frames, **Import GIF/Image/SpriteSheet/JSON**, **Export GIF/JSON/C++ FastLED**, **📤 Flasher WLED hors-ligne** (`#100..#200`), **🌉 Storyboard Multi-Matrices**, et **🌈 Créateur de Dégradés & Scintillements 1D** (2 à 4 couleurs, *Glissement / Scintillement Sapin / Respiration / Fixe*). |
| 🖥️ **Audio & Vidéo (Ambilight, Filtres & HTTPS LAN Auto)** | Capture d'**écran / fenêtre**, **vidéos**, **GIFs/WebP**, **images**, **caméra PC/Mobile** (grâce au **HTTPS LAN auto-signé `:8443`**), **📺 Ambilight** (*Ambiance / Bords TV* + lissage), **🎨 Filtres Artistiques Live** (*GameBoy, Thermique FLIR, Cyberpunk, Tramage*), et **Visualiseur Audio FFT 6 modes** (Micro WLED AudioSync UDP `11988` ou micro local). |
| 🔁 **Mode Serveur 24/7, Widgets, Automatisations & MQTT** | **18 effets autonomes** + recherche live + **Auto-VJ** + **Tap Tempo**, **4 Horloges + Météo**, **Fenêtre Météo**, **🍅 Pomodoro**, **🍃 AQI & UV**, **🌅 Aube**, **📈 Sparkline**, **🎵 Now Playing**, **Flux RSS & Crypto**, **Scènes Multi-Panneaux**, **Playlist 24/7**, **Planificateur**, **Jour/Nuit Auto**, **Sleep Timer**, **🩺 Uptime**, **🔔 Notifications navigateur**, **📡 MQTT Natif** (secrets masqués) et **🔒 Kiosque PIN**. |
| 🎮 **Arcade 2J (`/pad`), Buzzer Quiz (`/buzzer`), Roulette & Invités (`/guest`)** | **7 mini-jeux LED** (*Snake, Tetris, Space Invaders, Pong, Pong 2J, Morpion 2J, Casse-Briques*) avec **🎮 Manettes Smartphone dédiées (`/pad?p=1` & `/pad?p=2` + QR Codes)**, **🚨 Buzzer Quiz 2–4 joueurs (`/buzzer`)**, **🎡 Roulette de Décision LED**, **🎲 Dé 1–6**, **🪙 Pile ou Face**, **🎉 Portail Invités sécurisé (`/guest`, anti-spam 10 s)**, **🖌️ Tableau Blanc Collaboratif (`/draw`)** et **📱 Télécommande Murale (`/remote`)**. |
| 🥚 **Authentique Tamagotchi 1996 (24/7) & Tamadex** | **1 seul compagnon actif** vivant **24/7 en arrière-plan** (persisté dans `config.json`), **tirage 100 % aléatoire** (**6 espèces** × **5 raretés** jusqu'au **✨ Shiny 1 %**), **4 cœurs Faim/Bonheur**, **mini-jeu « Gauche / Droite »**, **💡 Lumière nuit**, **cacas cumulables → maladie → mort réelle (👼 Ange)**, **📖 Tamadex** & **🪦 Mémorial des générations**. |
| 🎯 **Calibration Couleurs Pro, Caméra Gray-Code & xLights `.xmodel`** | **Gains R/G/B**, **Température**, **Gamma**, **Mires**, **📷 Caméra Smartphone** (**Auto-RGB/GRB**, **Auto-Orientation 4 flashes**, **Code de Gray 3 s**), **📸 Photo Fond AR**, **🧭 Angle/Zoom**, **6 Formes 1-clic** (*Sapin, Cercle, Spirale, Contour TV, Cœur, Losange*), **4 Effets Spatiaux 360° + ⭐ Étoile Sapin**, **📤 Export `/ledmap.json` WLED** et **📤/📥 Export & Import xLights (`.xmodel`)**. |
| 🏠 **Home Assistant (Add-on Ingress & HACS)** | **Add-on HAOS (Ingress)** + **Intégration HACS** + **Générateur YAML 1 clic**, **Backup/Restore JSON**, **Découverte LAN WLED** et **QR Code** d'accès mobile immédiat. |

---

## ⚡ Démarrage rapide

### 🐳 Micro-Docker (Recommandé — Image ~8 Mo, < 15 Mo RAM)

```bash
docker compose up -d --build
```

Ou en une commande `docker run` :

```bash
docker build -t wled-studio:latest .
docker run -d --name wled-studio \
  --network host \
  --restart unless-stopped \
  -v wled_data:/data \
  wled-studio:latest
```

> Ouvrez ensuite **`http://localhost:8090`** (ou `http://<IP-DU-SERVEUR>:8090` depuis un smartphone).

### 🏠 Add-on Home Assistant (HAOS / Supervised + Ingress)

[![Open your Home Assistant instance and show the add add-on repository dialog with a specific repository URL pre-filled.](https://my.home-assistant.io/badges/supervisor_add_addon_repository.svg)](https://my.home-assistant.io/redirect/supervisor_add_addon_repository/?repository_url=https%3A%2F%2Fgithub.com%2Flycosasupositwar%2Fwled-studio)

Ou manuellement :
1. Dans **Home Assistant** : **Paramètres → Modules complémentaires → Boutique de modules complémentaires → Menu `⋮` → Dépôts**.
2. Ajoutez l'URL : `https://github.com/lycosasupositwar/wled-studio` puis installez **WLED Studio**.
3. Activez **Afficher dans la barre latérale** : l'interface complète s'ouvre directement dans Home Assistant (Web & App Companion) via **Ingress**, avec scan LAN et AudioSync UDP `11988` fonctionnels !

> **Astuce :** Le workflow [.github/workflows/docker-publish.yml](.github/workflows/docker-publish.yml) compile automatiquement les images multi-architectures (`amd64`, `aarch64`, `armv7`) sur GHCR pour une installation en quelques secondes sur Raspberry Pi.

### 🐧 Linux Natif & Raspberry Pi

```bash
# Lancement direct avec Go
go run ./cmd/wledsync -addr :8090 -data ./data

# Installation en service systemd
chmod +x scripts/install-linux.sh
./scripts/install-linux.sh
```

<details>
<summary>🍓 Cross-compilation pour Raspberry Pi (ARM64) ou serveur Linux (AMD64)</summary>

```bash
make linux-arm64   # génère dist/wledsync-linux-arm64
make linux-amd64   # génère dist/wledsync-linux-amd64
```

Le binaire généré est **100 % statique** et contient déjà toute l'interface Web/PWA : copiez-le simplement sur votre machine cible et exécutez `./wledsync-linux-arm64 -addr :8090`.

</details>

---

## 🎨 Studio d'Animation Pixel Art

L'onglet **Studio Animation** permet de créer des animations complètes pour matrices LED sans logiciel lourd :

- **Outils** : Pinceau (1/2/3 px), Gomme, Pot de peinture, Pipette, Ligne, Rectangle, Cercle, Annuler / Rétablir (30 étapes).
- **Aides créatives** : **Pelure d'oignon** (*Onion Skin*) pour voir la frame précédente, **Symétrie Miroir H/V** en temps réel, boutons de décalage `← ↑ ↓ →` avec bouclage.
- **Auto-Animation depuis 1 seule frame (8 styles)** : dessinez une image et générez instantanément de vraies frames éditables dans la timeline (*Défilement H/V*, *Pulsation*, *Cycle Arc-en-Ciel*, *Flottement / Rebond*, *Scintillement Étoilé*, *Rotation 90°*, *Glitch Néon*).
- **16 modèles prêts à l'emploi (adaptés `8×8`, `16×16` et `32×32+`)** : 🎅 *Traîneau du Père Noël*, 🎄 *Sapin de Noël*, ⛄ *Bonhomme de Neige*, 🎃 *Citrouille Halloween*, 🎆 *Feu d'Artifice*, 🌅 *Synthwave Rétro*, ⛈️ *Orage & Éclairs*, 🔥 *Feu de Camp*, 🚀 *Fusée Spatiale*, 🛸 *OVNI*, 🟡 *Pac-Man*, 🦕 *Dino Runner*, 🌈 *Nyan Cat*, 🐠 *Aquarium*, ❤️ *Cœur Battant*, 👾 *Space Invader*.
- **🌉 Storyboard & Parcours Multi-Matrices** : attribuez une **plage de frames** (`#1–12`, `#13–28`, `#29–40`...) ou une **animation dédiée** à chaque panneau pour raconter une histoire continue entre plusieurs matrices (avec option *Garder le décor allumé* après le passage du personnage), ou faites glisser librement un sprite dans n'importe quelle direction (`→`, `←`, `↓`, `↑`) !
- **📥 Import Image / GIF & 💬 Texte → Frames** : importez un PNG/JPG/GIF ou générez un texte défilant directement en frames éditables, avec raccourcis clavier (`Ctrl+Z`, `Espace`, `←/→`, `B/E/G`).
- **Sauvegarde & Mode Autonome** : cliquez sur **Sauvegarder** puis sur **▶ Autonome** dans la bibliothèque — votre animation Pixel Art tourne alors directement depuis le conteneur Docker/Linux même si vous éteignez votre PC ou téléphone !

---

## 📱 Application Mobile PWA & QR Code

1. Ouvrez l'onglet **Mobile PWA & QR** sur votre ordinateur et scannez le QR Code avec votre téléphone sur le même Wi-Fi.
2. **Android (Chrome)** : Menu `⋮` → **Installer l'application** (ou via le bouton intégré).
3. **iOS (Safari)** : Partager → **Sur l'écran d'accueil**.

> **Note sur la Caméra / Micro depuis un téléphone sur le LAN :**
> Les navigateurs mobiles exigent **HTTPS** (ou `localhost`) pour autoriser `getUserMedia`. Placez un simple reverse-proxy HTTPS (Caddy, Nginx Proxy Manager ou Traefik) devant le port `8090` si vous souhaitez diffuser la caméra de votre téléphone. Toutes les autres fonctions (effets, animations, vidéos/images locales, texte, contrôleurs WLED) fonctionnent directement en HTTP.

---

## 📡 Protocoles supportés

| Protocole | Port UDP | Capacité / Paquet | Notes |
| :--- | :---: | :---: | :--- |
| **DDP** *(Recommandé)* | `4048` | 480 pixels RGB (1440 octets) | Natif WLED, faible latence, découpage multi-paquets avec flag `PUSH`. |
| **Art-Net (ArtDMX)** | `6454` | 170 pixels RGB / univers | Support multi-univers automatique (510 canaux/univers). |
| **E1.31 (sACN)** | `5568` | 170 pixels RGB / univers | Unicast & Multicast (`239.255.x.x`), priorité configurable. |

---

## 🏗️ Architecture

```mermaid
flowchart LR
    subgraph Client ["🌐 Navigateur Desktop / 📱 Mobile PWA"]
        S1["🖥️ Écran / Fenêtre"]
        S2["🎬 Vidéo / GIF / Image"]
        S3["📷 Caméra & 🎵 Audio FFT"]
        S4["🎨 Studio Pixel Art & 💬 Texte"]
        P["Canvas Pipeline + Gamma"]
        S1 & S2 & S3 & S4 --> P
    end

    subgraph Server ["🐳 Micro-Docker / Linux (Binaire Go ~8 Mo)"]
        WS["WebSocket Binaire /ws/stream"]
        ENG["Moteur Autonome Serveur<br/>(Effets & Animations)"]
        MAP["Mapper Multi-Matrices<br/>(Crop, Serpentin, Rotation, LUT)"]
        UDP["Dispatcher UDP"]
        WS --> MAP
        ENG --> MAP
        MAP --> UDP
    end

    subgraph Hardware ["💡 Contrôleurs LED"]
        W1["WLED #1 (DDP :4048)"]
        W2["WLED #2 (Art-Net :6454)"]
        W3["WLED #3 (E1.31 :5568)"]
    end

    P -- "Trames RGB brutes (WS)" --> WS
    UDP --> W1 & W2 & W3
```

<details>
<summary>📂 Structure des fichiers du projet</summary>

```text
├── cmd/wledsync/main.go        # Point d'entrée CLI & serveur HTTP
├── internal/
│   ├── config/
│   │   ├── config.go           # Persistance JSON (matrice, contrôleurs, presets)
│   │   └── animations.go       # Persistance JSON des animations Pixel Art
│   ├── protocol/
│   │   ├── ddp.go              # Protocole DDP (UDP 4048)
│   │   ├── artnet.go           # Protocole Art-Net ArtDMX (UDP 6454)
│   │   ├── e131.go             # Protocole ANSI E1.31 / sACN (UDP 5568)
│   │   ├── mapper.go           # Mapping multi-matrices, serpentin, rotation, LUT gamma
│   │   └── sender.go           # Dispatcher UDP haute performance & télémétrie
│   ├── wled/
│   │   ├── client.go           # API WLED (/json/info, /json/state) & découverte LAN
│   │   └── audiosync.go        # Récepteur UDP WLED AudioSync V1/V2 (port 11988)
│   ├── engine/
│   │   ├── effects.go          # 8 effets temps réel + 4 visualiseurs Micro WLED AudioSync
│   │   ├── font5x7.go          # Police bitmap 4x5 & icônes météo pixel art
│   │   ├── autonomous.go       # Horloge/Météo Open-Meteo, Notifications Flash, Playlist 24/7 & Planificateur
│   │   └── manager.go          # Contrôle indépendant par matrice & Chorégraphie Multi-Matrices (Relay)
│   └── server/
│       ├── ws.go               # WebSocket RFC 6455 pur Go (zéro dépendance)
│       ├── icons.go            # Génération dynamique des icônes PNG PWA
│       └── server.go           # API REST, WebSocket /ws/stream & SPA embarquée
├── web/                        # Interface Desktop + Mobile PWA (go:embed, Ingress-safe)
│   ├── index.html, manifest.json, sw.js
│   ├── css/style.css
│   └── js/                     # app, pipeline, sources, animator, templates, templates-small, games, playlist, devices, gif-decoder, gif-encoder, qrcode
├── custom_components/wled_studio/ # Intégration HACS Home Assistant (select, number, button, sensor, notify)
├── hacs.json                   # Manifest HACS
├── wled-studio/                # Add-on Home Assistant (config.yaml, Dockerfile, DOCS.md)
├── repository.yaml             # Dépôt Add-on Home Assistant
├── .github/workflows/          # Build & publication multi-arch GHCR (amd64, aarch64, armv7)
├── Dockerfile                  # Build multi-stage -> FROM scratch (~8 Mo)
├── docker-compose.yml
├── Makefile
└── scripts/install-linux.sh
```

</details>

---

## 🔌 API REST & WebSocket

<details>
<summary>Voir les endpoints disponibles</summary>

| Méthode | Endpoint | Description |
| :---: | :--- | :--- |
| `WS` | `/ws/stream?source=...` | Flux binaire temps réel : `[wHi, wLo, hHi, hLo, R, G, B, ...]` |
| `GET / PUT` | `/api/config` | Lecture / mise à jour de la configuration complète |
| `PUT` | `/api/matrix` | Dimensions virtuelles, FPS cible, luminosité globale, gamma |
| `GET / POST / PUT / DELETE` | `/api/devices` | Gestion des contrôleurs WLED et de leur zone sur le mur |
| `GET / POST / PUT / DELETE` | `/api/animations` | Bibliothèque d'animations Pixel Art sauvegardées |
| `POST` | `/api/animation/play/{id}?target=...` | Lance une animation Pixel Art en mode autonome (toutes ou matrice précise) |
| `POST` | `/api/animation/relay/{id}` | Mode **🌉 Traversée** : fait glisser l'animation de panneau en panneau |
| `POST` | `/api/effect/start` / `stop` | Démarre / arrête un effet serveur autonome |
| `POST` | `/api/blackout` | Extinction instantanée de toutes les LEDs |
| `POST` | `/api/calibrate/raw` & `/api/calibrate/pattern` | Mires couleur live & flashes bruts (RGB/4-coins/Code de Gray) pour auto-calibration caméra |
| `GET` | `/api/wled/discover` | Scan LAN des contrôleurs WLED |
| `GET / POST` | `/api/wled/info` / `state` | Proxy `/json/info` et `/json/state` vers un contrôleur WLED |
| `POST` | `/api/notify` | Notification flash défilante temporaire (reprend l'animation ensuite) |
| `POST` | `/api/widget`, `/sparkline`, `/nowplaying`, `/countdown`, `/pomodoro/start`, `/aqi/start`, `/sunrise/start` | Widgets capteurs, Sparkline Live, Now Playing (pochette+titre), Compte à rebours, Pomodoro, Air/UV & Aube |
| `GET / POST / DELETE` | `/api/scenes` & `/api/scene/play/{id}` | Scènes Multi-Panneaux 1 clic (mode différent par panneau) |
| `GET / PUT` | `/api/mqtt` & `POST /api/effect/capture` | Pont MQTT 3.1.1 natif (Mosquitto/Zigbee2MQTT) & Capture Effet → Frames |
| `POST` | `/api/mosaic` & `GET / PUT /api/autodim` | Disposition Mur Vidéo 2D & Luminosité adaptative Jour/Nuit |
| `GET / POST` | `/api/backup` & `/api/restore` | Sauvegarde & restauration complète (config + animations) |
| `GET / POST / DELETE` | `/api/storyboards` & `/api/storyboard/play/{id}` | Sauvegarde et lecture des Storyboards multi-matrices |
| `GET / POST` | `/api/wled/presets`, `/preset/save`, `/preset/save-anim`, `/preset/delete` | Lecture des presets natifs WLED, flash hors-ligne multi-slots & nettoyage |
| `POST` | `/api/clock/start` & `/api/clock/style` | Horloge autonome 4 styles (*Numérique+Météo, Analogique, Binaire, Gros chiffres*) |
| `POST` | `/api/weather-window/start`, `/api/autovj/start`, `/api/rss/start`, `/api/crypto/start` | Fenêtre Météo Vivante, Auto-VJ (Soirée), Bandeau RSS & Ticker Crypto |
| `GET / POST` | `/api/pet/start`, `/api/pet/interact`, `/api/pet/state` | Tamagotchi LED 24/7 (rareté Commun → Shiny, 🍖/❤️/🎾/🧹/💊/🥚) |
| `GET / POST / DELETE` | `/api/rooms`, `/api/uptime`, `/api/macros`, `/api/events` | Groupes/Pièces, Moniteur Uptime/Ping, Boutons Stream Deck & Journal Live |
| `GET / POST` | `/draw`, `/api/collab/state`, `/api/collab/pixel`, `/api/collab/clear` | Tableau Blanc Collaboratif multi-smartphones en direct sur WLED |
| `GET / PUT` | `/api/playlist` & `/api/playlist/start` | Playlist 24/7 autonome côté serveur |
| `GET / PUT` | `/api/schedules` | Règles du planificateur quotidien (`HH:MM`) |
| `GET` | `/api/preview/frame?target=...` | Flux binaire temps réel de la dernière image diffusée par le serveur |
| `GET` | `/api/audiosync` | État live & 16 bandes FFT reçues du micro WLED (UDP 11988) |
| `GET` | `/api/stats` | Télémétrie temps réel (FPS, paquets/s, kbps, statut serveur & AudioSync) |

</details>

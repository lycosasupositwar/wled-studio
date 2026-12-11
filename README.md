<div align="center">

<img src="docs/banner.svg" alt="WLED Studio Banner" width="100%" />

<br />

[![Docker Size](https://img.shields.io/badge/Docker-~8%20Mo%20(scratch)-2496ED?style=for-the-badge&logo=docker&logoColor=white)](#-démarrage-rapide)
[![Home Assistant](https://img.shields.io/badge/Home%20Assistant-Add--on%20%2B%20Ingress-18BCF2?style=for-the-badge&logo=homeassistant&logoColor=white)](#-add-on-home-assistant-haos--supervised--ingress)
[![Go](https://img.shields.io/badge/Go-1.23%20Zero--Dep-00ADD8?style=for-the-badge&logo=go&logoColor=white)](#-architecture)
[![Protocols](https://img.shields.io/badge/DDP%20%7C%20Art--Net%20%7C%20E1.31-8B5CF6?style=for-the-badge)](#-protocoles-supportés)
[![PWA Ready](https://img.shields.io/badge/Mobile%20PWA-iOS%20%26%20Android-10B981?style=for-the-badge&logo=pwa&logoColor=white)](#-application-mobile-pwa--qr-code)
[![Linux & RPi](https://img.shields.io/badge/Linux%20%26%20Raspberry%20Pi-amd64%20%7C%20arm64-F59E0B?style=for-the-badge&logo=linux&logoColor=white)](#-linux-natif--raspberry-pi)

<p>
  <strong>Diffusez votre écran, vidéos, GIFs animés, images, caméra, audio, texte et animations Pixel Art vers vos matrices LED WLED depuis une interface Web moderne et une Mobile PWA installable.</strong>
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
| 🖥️ **Capture, Médias, Ambilight & Filtres Live** | Capture d'**écran / fenêtre / onglet**, **vidéos**, **GIFs/WebP**, **images**, **📺 Ambilight** (*Ambiance / Bords TV* + lissage), et **🎨 Filtres Artistiques Live** (*GameBoy, Caméra Thermique FLIR, Cyberpunk, Tramage Rétro*). |
| 📷 **Caméra PC & Mobile (HTTPS LAN auto)** | Serveur **HTTPS auto-signé intégré (`:8443`)** (auto-régénéré si l'IP de la box change) pour utiliser la **caméra et le micro smartphone** directement sur votre réseau local ! |
| 🎨 **Studio Pixel Art & Export Hors-Ligne WLED** | Éditeur multi-frames complet : pinceau, formes (contours & **pleines**), miroir H/V, pelure d'oignon, **Import GIF/Image**, **Décor → Toutes frames**, **Fondu (Morphing)**, **Auto-Animation 8 styles**, **16 modèles (`8×8` / `16×16` / `32×32+`)**, **Import/Export JSON & GIF**, et **`📤 Flasher WLED`** multi-slots (`#100`..`#200` + nettoyage `🧹` pour tourner **100 % hors réseau** !). |
| 🎭 **Navigation par Sous-Onglets, 6 UI, 5 Thèmes & 4 Langues** | Interface claire organisée par **sous-onglets thématiques** (*Effets & Audio, Widgets, Fun, Scènes, Domotique* + *Éditeur, Storyboard, Bibliothèque*), **6 dispositions UI**, **5 thèmes**, **6 accents** et **4 langues** (`FR / EN / DE / ES`). |
| 🎵 **Visualiseur Audio FFT, Auto-VJ & Palette Photo** | Compatible **Micro WLED AudioSync (UDP 11988)** et **Micro PC / Mobile**, avec **6 modes** (*Barres, Miroir, Onde Radiale, VU-Mètre, **3 Bandes B/M/A**, **Kick Basses***) + **🎲 Auto-VJ (Soirée)** + **🎨 Extracteur de Palette depuis Photo**. |
| 🏠 **Home Assistant, Journal Live & Mode Kiosque PIN** | **Add-on HAOS (Ingress)** + **HACS** + **Générateur YAML HA 1 clic**, **📜 Journal d'événements Live**, **⚡ Compteur Watts WLED + Sync Auto**, et **🔒 Verrouillage PIN Kiosque** (tablette murale/enfants). |
| 🔁 **Mode Serveur 24/7, Widgets & Jour/Nuit Auto** | **12 effets autonomes** + **🥁 Tap Tempo BPM**, **Horloge + Météo**, **🍅 Pomodoro**, **🍃 Air (AQI) & UV**, **🌅 Aube**, **📈 Graphique Sparkline Live**, **🎵 Now Playing (Pochette + Titre)**, **🌙 Jour/Nuit Auto**, **🎭 Scènes Multi-Panneaux**, **📡 Pont MQTT Natif**, **Backup 1 clic** et **Webhooks**. |
| 🎮 **Arcade LED (Solo & 2J), Soirée Jeux, `/draw` & `/remote`** | **7 mini-jeux LED** (*Snake, Tetris, Space Invaders, Pong, Pong 2J, Morpion 2J, Casse-Briques*), **🎲 Dé 1–6 & 🪙 Pile ou Face**, **🖌️ Tableau Blanc Collaboratif (`/draw`)**, **📱 Télécommande Murale (`/remote`)**, **🗣️ Assistant Vocal**, **🧘 Cohérence Cardiaque**, **😴 Sleep Timer** & **💻 Export C++ FastLED** ! |
| 🐾 **Tamagotchi LED + Tamadex (30 à collectionner), Zen & Launchpad** | **🐾 Vrai Tamagotchi 24/7** (**6 espèces** : *Chat, Robot, Alien, 🐉 Dragon, 🦖 Dino, 👻 Fantôme* × **5 raretés** jusqu'au **✨ SHINY 1 %**, évolution *Bébé→Ado→Adulte*, **📖 Tamadex** persistant, rendu adaptatif `8×8`/`16×16`/`32×32+`), **🐠 Aquarium**, **🌌 Aurores**, **🎆 Feu d'Artifice** (auto à la fin du compte à rebours), **🏆 Tableau de Score Sport**, **🎹 Mini Launchpad DJ**, **🪟 Fenêtre Météo**, **🕰️ 4 Horloges** & **🎛️ Mini Stream Deck** ! |
| 🏠 **Groupes / Pièces, RSS/Crypto & Uptime** | Regroupez vos panneaux par **Pièce** (*Salon, Bureau...*), diffusez vos **Flux RSS** & **Ticker Crypto**, et surveillez vos services avec le **🩺 Moniteur Uptime / Ping** (alerte flash rouge si Down). |
| 🧩 **Mur Multi-Matrices, Indépendant & 🌉 Storyboard** | Combinez plusieurs contrôleurs, pilotez chaque matrice indépendamment, créez/sauvegardez des **🌉 Storyboards Multi-Matrices** adaptatifs (`8×8`, `16×16`, `32×32`...) avec **Démo Aventurier 3 scènes**, et lisez les **📋 Presets natifs WLED**. |
| 🎯 **Calibration Couleurs Pro, CustomMap & xLights `.xmodel`** | Réglage live (**Gains R/G/B**, **Température**, **Gamma**, **Mires**), **📷 Caméra Smartphone** (**Auto-Ordre `RGB/GRB`**, **Auto-Orientation 4 flashes**, **Code de Gray 3 s**), **📸 Photo Fond AR**, **🧭 Angle/Zoom**, **6 Formes 1-clic** (*Sapin, Cercle, Spirale, Contour TV, Cœur, Losange*), **4 Effets Spatiaux 360° + ⭐ Étoile Sapin**, **📤 Export `/ledmap.json` WLED** et **📤/📥 Export & Import xLights (`.xmodel`)** ! |
| 🔍 **Découverte LAN & Contrôle** | Scan automatique des contrôleurs WLED sur le réseau local, détection des dimensions 2D (`/json/info`), contrôle Power ON/OFF et **QR Code** d'accès mobile immédiat. |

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

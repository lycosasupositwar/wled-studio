# WLED Studio — Alternative Web & Mobile PWA à WLEDVideoSync

**WLED Studio** est une application web moderne, intuitive et ultra-légère permettant de diffuser en temps réel votre **écran**, vos **vidéos / images / GIFs**, votre **caméra PC ou smartphone**, un **visualiseur audio FFT**, du **Pixel Art tactile**, du **texte défilant / horloge** ou des **effets autonomes serveur** vers un ou plusieurs contrôleurs **WLED** (ou tout récepteur **DDP**, **Art-Net**, **E1.31 / sACN**).

---

## Points forts

- **Micro-Docker (~8 Mo total, ~10 Mo RAM)** : binaire Go statique compilé sans **aucune dépendance externe** dans une image `FROM scratch`.
- **Natif Linux & Raspberry Pi** : un seul binaire autonome (`amd64` / `arm64`) avec interface web entièrement embarquée (`go:embed`).
- **Interface Desktop + Mobile PWA** :
  - **Vue Web Bureau** : Studio complet avec aperçu réaliste de la matrice LED, réglages image/gamma/cadrage, éditeur de mur multi-matrices et télémétrie temps réel (FPS, kbps).
  - **Vue Mobile PWA** : Installable sur iOS et Android (barre de navigation inférieure, manifest, Service Worker, icônes PNG/SVG), QR Code de connexion directe, caméra mobile → WLED et dessin tactile au doigt.
- **Protocoles professionnels** :
  - **DDP** (UDP `4048`, recommandé pour WLED — découpage automatique en paquets de 480 pixels)
  - **Art-Net** (UDP `6454`, multi-univers 510 canaux)
  - **E1.31 / sACN** (UDP `5568`, Unicast & Multicast `239.255.x.x`)
- **Mur Multi-Matrices (Virtual Wall)** : combinez plusieurs contrôleurs WLED avec `offsetX/Y`, rotation (`0/90/180/270°`), miroir H/V, câblage serpentin (horizontal/vertical) et ordre de couleurs (`RGB/GRB/BRG/...`).
- **Mode Serveur Autonome** : lancez un effet (Plasma, Feu, Arc-en-Ciel, Pluie Matrix, Mire de calibration...) directement sur le serveur Linux/Docker et fermez votre navigateur.
- **Export GIF intégré** : enregistrez directement l'aperçu LED au format `.gif` aux dimensions exactes de votre matrice.
- **Découverte LAN WLED** : scan automatique du sous-réseau local + lecture de `/json/info` (détection automatique du nom et des dimensions 2D) et contrôle Power ON/OFF.

---

## Démarrage rapide

### Option 1 : Micro-Docker (Recommandé — ~8 Mo)

```bash
docker compose up -d --build
```

Ou manuellement :

```bash
docker build -t wled-studio:latest .
docker run -d --name wled-studio \
  --network host \
  --restart unless-stopped \
  -v $(pwd)/data:/data \
  wled-studio:latest
```

Ouvrez ensuite **http://localhost:8090** (ou l'IP de votre serveur Linux depuis votre téléphone).

### Option 2 : Linux Natif (sans Docker)

```bash
# Compilation & lancement direct
go run ./cmd/wledsync -addr :8090 -data ./data

# Ou installation en service systemd :
chmod +x scripts/install-linux.sh
./scripts/install-linux.sh
```

### Option 3 : Cross-compilation Raspberry Pi (ARM64)

```bash
make linux-arm64
# Copiez dist/wledsync-linux-arm64 sur votre Raspberry Pi et lancez :
./wledsync-linux-arm64 -addr :8090 -data ./data
```

---

## Installation Mobile PWA & Caméra sur LAN

1. Ouvrez l'onglet **Mobile PWA & QR** sur votre PC et scannez le QR Code avec votre smartphone (sur le même Wi-Fi).
2. **Android (Chrome)** : Menu `⋮` → *Installer l'application* (ou bouton *Installer l'app* dans le menu).
3. **iOS (Safari)** : Bouton *Partager* → *Sur l'écran d'accueil*.

> **Note sur la Caméra / Micro sur mobile en réseau local :**
> Les navigateurs mobiles n'autorisent `getUserMedia` (caméra/micro) que sur `localhost` ou en **HTTPS**. Pour diffuser la caméra de votre téléphone vers votre serveur Linux/Docker, placez un léger reverse-proxy HTTPS devant le port `8090` (ex. Caddy, Nginx Proxy Manager ou Traefik). Tous les autres modes (Effets serveur, Vidéos/Images locales, Dessin tactile, Contrôleurs WLED) fonctionnent immédiatement en HTTP simple.

---

## Architecture du projet

```text
├── cmd/wledsync/main.go        # Point d'entrée CLI & serveur HTTP
├── internal/
│   ├── config/config.go        # Persistance JSON (matrice, contrôleurs, presets)
│   ├── protocol/
│   │   ├── ddp.go              # Protocole DDP (UDP 4048)
│   │   ├── artnet.go           # Protocole Art-Net ArtDMX (UDP 6454)
│   │   ├── e131.go             # Protocole ANSI E1.31 / sACN (UDP 5568)
│   │   ├── mapper.go           # Découpage multi-matrices, serpentin, gamma LUT
│   │   └── sender.go           # Dispatcher UDP temps réel & télémétrie
│   ├── wled/client.go          # API WLED (/json/info, /json/state) & scan LAN
│   ├── engine/effects.go       # Moteur d'effets autonomes côté serveur
│   └── server/
│       ├── ws.go               # WebSocket RFC 6455 pur Go (zéro dépendance)
│       ├── icons.go            # Génération dynamique des icônes PNG PWA
│       └── server.go           # API REST, WebSocket /ws/stream & assets SPA
├── web/                        # Frontend Desktop + Mobile PWA embarqué
│   ├── index.html
│   ├── manifest.json
│   ├── sw.js
│   ├── css/style.css
│   ├── icons/icon.svg
│   └── js/                     # app.js, pipeline.js, sources.js, devices.js, gif-encoder.js, qrcode.js
├── Dockerfile                  # Build multi-stage -> FROM scratch (~8 Mo)
├── docker-compose.yml
├── Makefile
└── scripts/install-linux.sh
```

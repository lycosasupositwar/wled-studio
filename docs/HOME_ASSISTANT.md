# 🏠 Guide Home Assistant & HACS — WLED Studio

Ce guide explique comment intégrer **WLED Studio** dans **Home Assistant** (Add-on HAOS avec barre latérale **Ingress**, intégration **HACS**, notifications flash avec ou sans HACS, automatisations YAML et carte Lovelace).

---

## 1. Installer l'Add-on Home Assistant (HAOS / Supervised)

L'Add-on exécute **WLED Studio** directement sur votre box Home Assistant (~8,5 Mo RAM/disque) avec :
- **Barre latérale Ingress** (accessible dans le navigateur et dans l'app mobile Home Assistant Companion),
- **`host_network: true`** (scan automatique de vos contrôleurs **WLED & Twinkly**, découverte **Wi-Fi DLNA**, et réception du micro WLED AudioSync UDP `11988`),
- **Détection automatique des enceintes Home Assistant (`media_player.*`)** via `SUPERVISOR_TOKEN` pour diffuser la musique des shows du **Séquenceur Pro (type xLights)** directement sur vos Sonos, Google Home, Chromecast, AirPlay ou Music Assistant !
- **Sauvegarde automatique** de vos configurations, séquences, fichiers audio et animations dans les backups Home Assistant (`/data`).

### Installation en 1 clic
[![Open your Home Assistant instance and show the add add-on repository dialog with a specific repository URL pre-filled.](https://my.home-assistant.io/badges/supervisor_add_addon_repository.svg)](https://my.home-assistant.io/redirect/supervisor_add_addon_repository/?repository_url=https%3A%2F%2Fgithub.com%2Flycosasupositwar%2Fwled-studio)

### Installation manuelle
1. **Paramètres → Modules complémentaires → Boutique de modules complémentaires → Menu `⋮` → Dépôts**.
2. Ajoutez : `https://github.com/lycosasupositwar/wled-studio`.
3. Cliquez sur **WLED Studio → Installer → Démarrer**.
4. Cochez **Afficher dans la barre latérale** et **Démarrer au boot**.

---

## 2. Installer l'intégration HACS (`wled_studio`)

L'intégration HACS ajoute des **entités natives** et le service **`wled_studio.notify`** dans Home Assistant (compatible que WLED Studio tourne en Add-on HA, en Docker ou sur Linux).

1. Ouvrez **HACS → Intégrations → Menu `⋮` → Dépôts personnalisés**.
2. URL : `https://github.com/lycosasupositwar/wled-studio` — Catégorie : **Intégration** → **Ajouter**.
3. Téléchargez **WLED Studio** puis **redémarrez Home Assistant**.
4. Allez dans **Paramètres → Appareils et services → + Ajouter une intégration → WLED Studio**.
5. Entrez l'URL du serveur :
   - Si vous utilisez l'**Add-on HA** sur la même machine : **`http://127.0.0.1:8090`**
   - Si WLED Studio tourne en **Docker / Linux** sur un autre serveur : **`http://192.168.1.XX:8090`**

### Entités & Services créés

| Entité / Service | Type | Rôle |
| :--- | :---: | :--- |
| `select.wled_studio_effet` | Select | Choisir un effet serveur (`plasma`, `fire`, `rainbow`, `matrix`, `gradient`, `solid`, `strobe`, `starfield`, `lavalamp`, `ocean`, `confetti`, `testgrid`, `audio:*`, `clock`) |
| `select.wled_studio_animation` | Select | Lancer n'importe quelle animation Pixel Art sauvegardée (*Traîneau du Père Noël*, *Halloween*, etc.) |
| `select.wled_studio_storyboard` | Select | Lancer n'importe quel **Storyboard Multi-Matrices** sauvegardé (*L'Aventurier*, etc.) |
| `number.wled_studio_luminosite` | Number | Régler la luminosité globale (`0` à `100 %`) |
| `button.wled_studio_blackout` | Button | Éteindre progressivement toutes les LEDs |
| `button.wled_studio_arreter` | Button | Arrêter l'effet/animation serveur en cours |
| `button.wled_studio_horloge_meteo` | Button | Lancer le mode Horloge & Météo autonome |
| `button.wled_studio_playlist_24_7` | Button | Lancer la Playlist Serveur 24/7 |
| `sensor.wled_studio_statut` | Sensor | État en direct + attributs (`fps`, `kbps`, `active_devices`, `canvas`, `audiosync_active`, `audiosync_sender`) |
| `wled_studio.notify` | Service | Envoyer une **notification flash défilante** (`text`, `color`, `duration`) puis reprendre l'animation précédente |
| `wled_studio.widget` | Service | Afficher un **widget capteur / compteur** en direct (`label`, `value`, `color`, `target`) |

---

## 3. Notifications Flash en mode Add-on **SANS** HACS (`rest_command`)

Si vous utilisez uniquement l'Add-on HA sans installer HACS, ajoutez simplement ceci dans votre `configuration.yaml` puis rechargez :

```yaml
rest_command:
  wled_notify:
    url: "http://127.0.0.1:8090/api/notify"
    method: POST
    content_type: "application/json"
    payload: '{"text": "{{ text }}", "color": "{{ color | default(\"#facc15\") }}", "duration": {{ duration | default(8) }}, "target": "{{ target | default(\"all\") }}"}'
```

*(Pour cibler un seul panneau, passez son ID dans `target`, par exemple `"wled-bureau"`, sinon `"all"`.)*

---

## 4. Exemples d'Automatisations YAML prêtes à l'emploi

### 🔔 1. Alerte Sonnette (Notification Flash rouge 10s + reprise auto)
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

### 🧺 2. Machine à laver terminée (avec message dynamique)
```yaml
alias: "WLED - Fin Lave-Linge"
trigger:
  - platform: state
    entity_id: sensor.lave_linge_etat
    to: "termine"
action:
  - service: wled_studio.notify
    data:
      text: "LINGE PRET !"
      color: "#22c55e"
      duration: 12
```

### 🎅 3. Animation Traîneau du Père Noël au coucher du soleil
```yaml
alias: "WLED - Animation Soirée Noël"
trigger:
  - platform: sun
    event: sunset
condition:
  - condition: template
    value_template: "{{ now().month == 12 }}"
action:
  - service: number.set_value
    target:
      entity_id: number.wled_studio_luminosite
    data:
      value: 75
  - service: select.select_option
    target:
      entity_id: select.wled_studio_animation
    data:
      option: "Traîneau du Père Noël"
```

### 🎵 4. Visualiseur Micro WLED automatique quand la musique joue
```yaml
alias: "WLED - Mode Musique AudioSync"
trigger:
  - platform: state
    entity_id: media_player.salon
    to: "playing"
action:
  - service: select.select_option
    target:
      entity_id: select.wled_studio_effet
    data:
      option: "audio:bars"
```

### 🕒 5. Horloge & Météo le matin à 07h00
```yaml
alias: "WLED - Horloge Matin"
trigger:
  - platform: time
    at: "07:00:00"
action:
  - service: number.set_value
    target:
      entity_id: number.wled_studio_luminosite
    data:
      value: 60
  - service: button.press
    target:
      entity_id: button.wled_studio_horloge_meteo
```

### 🌙 6. Extinction automatique (Blackout) la nuit à 23h30
```yaml
alias: "WLED - Extinction Nuit"
trigger:
  - platform: time
    at: "23:30:00"
action:
  - service: button.press
    target:
      entity_id: button.wled_studio_blackout
```

### ☀️ 7. Afficher la production solaire en direct sur la matrice (Widget)
```yaml
alias: "WLED - Widget Production Solaire"
trigger:
  - platform: state
    entity_id: sensor.production_solaire_w
action:
  - service: wled_studio.widget
    data:
      label: "SOLAIRE"
      value: "{{ states('sensor.production_solaire_w') | round(0) }}W"
      color: "#facc15"
```

### 🔴 8. Voyant de porte automatique « En Réunion » (Webcam / Calendrier)
```yaml
alias: "WLED - Statut En Réunion"
trigger:
  - platform: state
    entity_id: binary_sensor.pc_webcam_active
    to: "on"
action:
  - service: rest_command.wled_status_sign
    data:
      status: "meeting" # meeting | onair | gaming | break | free
```
> Déclarez dans `configuration.yaml` :
> ```yaml
> rest_command:
>   wled_status_sign:
>     url: "http://<IP_WLED_STUDIO>:8090/api/status-sign"
>     method: POST
>     content_type: "application/json"
>     payload: '{"status": "{{ status }}", "target": "all"}'
>   wled_handover_native:
>     url: "http://<IP_WLED_STUDIO>:8090/api/wled/handover?target=all"
>     method: POST
> ```

---

## 5. Exemple de Carte Lovelace (Tableau de bord)

```yaml
type: entities
title: 💡 WLED Studio
entities:
  - entity: sensor.wled_studio_statut
    name: Statut en direct
  - entity: number.wled_studio_luminosite
    name: Luminosité
  - entity: select.wled_studio_effet
    name: Effet Serveur 24/7
  - entity: select.wled_studio_animation
    name: Animation Pixel Art
  - entity: button.wled_studio_horloge_meteo
    name: Horloge & Météo
  - entity: button.wled_studio_playlist_24_7
    name: Playlist 24/7
  - entity: button.wled_studio_blackout
    name: Blackout (Éteindre)
```

### 🐾 Carte Tamagotchi dans Home Assistant (2 options)

#### Option A — Carte Visuelle Animée (`webpage` / iframe)
Affiche le **vrai sprite LED pixel-art animé en direct**, les barres Faim / Bonheur et les boutons d'action en 1 clic :
```yaml
type: iframe
url: http://<IP_WLED_STUDIO>:8090/pet-card.html
aspect_ratio: 62%
```
> Ajoutez `?theme=dark` ou `?theme=light` à la fin de l'URL pour forcer le thème de la carte.

#### Option B — Carte Native Lovelace (entités HACS)
```yaml
type: entities
title: 🐾 Mon Tamagotchi LED
entities:
  - entity: sensor.wled_studio_tamagotchi
    name: État
  - entity: sensor.wled_studio_tamagotchi_faim
    name: Faim
  - entity: sensor.wled_studio_tamagotchi_bonheur
    name: Bonheur
  - entity: button.wled_studio_tamagotchi_nourrir
    name: 🍖 Nourrir
  - entity: button.wled_studio_tamagotchi_jouer
    name: 🎮 Jouer
  - entity: button.wled_studio_tamagotchi_nettoyer
    name: 🧹 Nettoyer
  - entity: button.wled_studio_tamagotchi_soigner
    name: 💊 Soigner
  - entity: button.wled_studio_tamagotchi_lumiere
    name: 💡 Lumière / Dormir
  - entity: button.wled_studio_tamagotchi_afficher_led
    name: 📺 Afficher sur le panneau LED
  - entity: button.wled_studio_tamagotchi_eclore_oeuf
    name: 🥚 Faire éclore un œuf
```

#### 🔔 Notification téléphone quand le Tamagotchi a faim ou est malade
```yaml
alias: "Tamagotchi LED - Alerte Soins"
trigger:
  - platform: numeric_state
    entity_id: sensor.wled_studio_tamagotchi_faim
    below: 25
  - platform: state
    entity_id: sensor.wled_studio_tamagotchi
    to: "malade"
action:
  - service: notify.mobile_app_mon_telephone
    data:
      title: "🐾 Tamagotchi LED"
      message: "Votre compagnon a besoin de soins ({{ states('sensor.wled_studio_tamagotchi') }}, faim {{ states('sensor.wled_studio_tamagotchi_faim') }} %) !"
```

---

## 6. Mises à jour

- **Add-on HAOS** : lorsque `version:` change dans `wled-studio/config.yaml`, Home Assistant propose automatiquement **Mettre à jour** (vos réglages et animations dans `/data` sont conservés).
- **Intégration HACS** : lors d'une nouvelle **Release GitHub** (`v1.x.x`), HACS propose la mise à jour directement dans Home Assistant.

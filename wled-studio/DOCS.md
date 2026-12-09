# Home Assistant Add-on : WLED Studio

**WLED Studio** vous permet de piloter vos matrices LED **WLED** (DDP, Art-Net, E1.31) directement depuis la barre latérale de Home Assistant grâce à **Ingress**.

## Fonctionnalités incluses

- **Barre latérale Home Assistant (Ingress)** : accessible directement depuis votre navigateur et l'application mobile Home Assistant Companion.
- **Scan LAN automatique & AudioSync (UDP 11988)** : activés automatiquement grâce à `host_network: true`.
- **Persistance native** : vos contrôleurs WLED, presets et animations Pixel Art sont sauvegardés dans `/data` (sauvegardés automatiquement dans les backups Home Assistant !).
- **16 modèles d'animations Pixel Art** (*Traîneau du Père Noël, Sapin, Halloween, Feu d'Artifice, Synthwave, Pac-Man, OVNI...*) jouables en mode autonome serveur.
- **Vidéos, GIFs animés, Images, Texte/Horloge, Visualiseur Audio (Micro WLED ou Navigateur)**.

## Configuration

| Option | Défaut | Description |
| :--- | :---: | :--- |
| `port` | `8090` | Port d'écoute HTTP (utilisé par Ingress et pour l'accès direct LAN / QR Code). |

## Utilisation du Micro WLED (AudioSync)

1. Sur votre contrôleur WLED équipé d'un micro : allez dans **Config → Usermods → AudioReactive → UDP Sound Sync**.
2. Passez le mode sur **Send** (port `11988` par défaut) et sauvegardez.
3. Dans WLED Studio → onglet **Effets & Audio** → sélectionnez **📡 Micro WLED (Autonome)** puis cliquez sur **Activer le Visualiseur**.

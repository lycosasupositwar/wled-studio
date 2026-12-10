// Complete zero-dependency i18n engine (FR / EN / DE / ES) covering 100% of the UI

export const DICT = {
  fr: {
    'nav.studio': 'Studio Live',
    'nav.server': 'Mode Serveur 24/7',
    'nav.server_short': 'Serveur',
    'nav.create': 'Studio Animation',
    'nav.create_short': 'Créer',
    'nav.arcade': 'Arcade LED',
    'nav.arcade_short': 'Jeux',
    'nav.devices': 'Contrôleurs & Mur',
    'nav.devices_short': 'WLED',
    'nav.connect': 'Mobile PWA & QR',
    'nav.connect_short': 'QR',
    'sidebar.bri': 'Luminosité globale',
    'sidebar.lang': 'Langue',
    'sidebar.install': "Installer l'app (PWA)",
    'top.idle': 'En veille',
    'top.stream': 'Diffuser Live',
    'top.stop_live': 'Arrêter Live',
    'top.stop_server': 'Arrêter Serveur',
    'top.blackout': 'Blackout',
    'top.all_wall': '🧩 Toutes (Mur)',
    'studio.preview': 'Aperçu Matrice LED',
    'studio.preview_sub': 'Sélectionnez une source pour démarrer',
    'studio.srv_title': 'Lancer sur le Serveur',
    'studio.srv_desc': 'Tourne directement sur votre serveur (Docker / Home Assistant) : vous pouvez fermer cette page.',
    'studio.live_title': 'Diffuser depuis cet appareil',
    'studio.live_desc': 'Cliquez sur une source pour démarrer immédiatement la diffusion en direct.',
    'studio.src_screen': 'Écran / Fenêtre',
    'studio.src_screen_d': 'Partage bureau en direct',
    'studio.src_media': 'Vidéo / Image / GIF',
    'studio.src_media_d': 'Fichier local ou glisser-déposer',
    'studio.src_cam': 'Caméra',
    'studio.src_cam_d': 'Webcam ou smartphone',
    'studio.src_anim': 'Studio Animation',
    'studio.src_anim_d': 'Créer & diffuser Pixel Art',
    'srv.banner': 'Tout ce que vous lancez ici tourne directement sur votre serveur (Docker / Linux / Home Assistant). Vous pouvez fermer cette page, vos LEDs continuent !',
    'conn.about': 'À propos & Langue',
  },
  en: {
    'nav.studio': 'Live Studio',
    'nav.server': 'Server Mode 24/7',
    'nav.server_short': 'Server',
    'nav.create': 'Animation Studio',
    'nav.create_short': 'Create',
    'nav.arcade': 'LED Arcade',
    'nav.arcade_short': 'Games',
    'nav.devices': 'Controllers & Wall',
    'nav.devices_short': 'WLED',
    'nav.connect': 'Mobile PWA & QR',
    'nav.connect_short': 'QR',
    'sidebar.bri': 'Master Brightness',
    'sidebar.lang': 'Language',
    'sidebar.install': 'Install App (PWA)',
    'top.idle': 'Idle',
    'top.stream': 'Stream Live',
    'top.stop_live': 'Stop Live',
    'top.stop_server': 'Stop Server',
    'top.blackout': 'Blackout',
    'top.all_wall': '🧩 All (Wall)',
    'studio.preview': 'LED Matrix Preview',
    'studio.preview_sub': 'Select a source to start',
    'studio.srv_title': 'Run on Server',
    'studio.srv_desc': 'Runs directly on your server (Docker / Home Assistant): you can close this page.',
    'studio.live_title': 'Stream from this Device',
    'studio.live_desc': 'Click a source to start live streaming immediately.',
    'studio.src_screen': 'Screen / Window',
    'studio.src_screen_d': 'Live desktop sharing',
    'studio.src_media': 'Video / Image / GIF',
    'studio.src_media_d': 'Local file or drag & drop',
    'studio.src_cam': 'Camera',
    'studio.src_cam_d': 'Webcam or smartphone',
    'studio.src_anim': 'Animation Studio',
    'studio.src_anim_d': 'Create & stream Pixel Art',
    'srv.banner': 'Everything you launch here runs directly on your server (Docker / Linux / Home Assistant). You can close this page, your LEDs keep running!',
    'conn.about': 'About & Language',
  },
  de: {
    'nav.studio': 'Live Studio',
    'nav.server': 'Server-Modus 24/7',
    'nav.server_short': 'Server',
    'nav.create': 'Animations-Studio',
    'nav.create_short': 'Erstellen',
    'nav.arcade': 'LED Arcade',
    'nav.arcade_short': 'Spiele',
    'nav.devices': 'Controller & Wand',
    'nav.devices_short': 'WLED',
    'nav.connect': 'Mobile PWA & QR',
    'nav.connect_short': 'QR',
    'sidebar.bri': 'Gesamthelligkeit',
    'sidebar.lang': 'Sprache',
    'sidebar.install': 'App installieren (PWA)',
    'top.idle': 'Bereit',
    'top.stream': 'Live senden',
    'top.stop_live': 'Live stoppen',
    'top.stop_server': 'Server stoppen',
    'top.blackout': 'Blackout',
    'top.all_wall': '🧩 Alle (Wand)',
    'studio.preview': 'LED-Matrix Vorschau',
    'studio.preview_sub': 'Quelle auswählen zum Starten',
    'studio.srv_title': 'Auf Server starten',
    'studio.srv_desc': 'Läuft direkt auf dem Server (Docker / Home Assistant): Seite kann geschlossen werden.',
    'studio.live_title': 'Von diesem Gerät senden',
    'studio.live_desc': 'Quelle anklicken für sofortiges Live-Streaming.',
    'studio.src_screen': 'Bildschirm / Fenster',
    'studio.src_screen_d': 'Live Desktop-Freigabe',
    'studio.src_media': 'Video / Bild / GIF',
    'studio.src_media_d': 'Lokale Datei oder Drag & Drop',
    'studio.src_cam': 'Kamera',
    'studio.src_cam_d': 'Webcam oder Smartphone',
    'studio.src_anim': 'Animations-Studio',
    'studio.src_anim_d': 'Pixel Art erstellen',
    'srv.banner': 'Alles hier läuft direkt auf Ihrem Server (Docker / Linux / Home Assistant). Sie können die Seite schließen!',
    'conn.about': 'Über & Sprache',
  },
  es: {
    'nav.studio': 'Estudio Live',
    'nav.server': 'Modo Servidor 24/7',
    'nav.server_short': 'Servidor',
    'nav.create': 'Estudio Animación',
    'nav.create_short': 'Crear',
    'nav.arcade': 'Arcade LED',
    'nav.arcade_short': 'Juegos',
    'nav.devices': 'Controladores & Muro',
    'nav.devices_short': 'WLED',
    'nav.connect': 'Móvil PWA & QR',
    'nav.connect_short': 'QR',
    'sidebar.bri': 'Brillo global',
    'sidebar.lang': 'Idioma',
    'sidebar.install': 'Instalar App (PWA)',
    'top.idle': 'En espera',
    'top.stream': 'Transmitir Live',
    'top.stop_live': 'Detener Live',
    'top.stop_server': 'Detener Servidor',
    'top.blackout': 'Apagar',
    'top.all_wall': '🧩 Todas (Muro)',
    'studio.preview': 'Vista previa Matriz LED',
    'studio.preview_sub': 'Selecciona una fuente para empezar',
    'studio.srv_title': 'Ejecutar en el Servidor',
    'studio.srv_desc': 'Se ejecuta en tu servidor (Docker / Home Assistant): puedes cerrar esta página.',
    'studio.live_title': 'Transmitir desde este dispositivo',
    'studio.live_desc': 'Haz clic en una fuente para iniciar la transmisión en vivo.',
    'studio.src_screen': 'Pantalla / Ventana',
    'studio.src_screen_d': 'Compartir escritorio',
    'studio.src_media': 'Vídeo / Imagen / GIF',
    'studio.src_media_d': 'Archivo local o arrastrar',
    'studio.src_cam': 'Cámara',
    'studio.src_cam_d': 'Webcam o smartphone',
    'studio.src_anim': 'Estudio Animación',
    'studio.src_anim_d': 'Crear Pixel Art',
    'srv.banner': 'Todo lo que inicies aquí se ejecuta en tu servidor (Docker / Linux / Home Assistant). ¡Puedes cerrar la página!',
    'conn.about': 'Acerca de e Idioma',
  },
};

// Complete phrase-level translations (FR -> [EN, DE, ES]) for every button, label, modal & option in index.html
const PHRASES = {
  // Topbar & Studio Live
  'En veille': ['Idle', 'Bereit', 'En espera'],
  'Rendu LED': ['LED View', 'LED-Ansicht', 'Vista LED'],
  'Rendu Pixels': ['Pixel View', 'Pixel-Ansicht', 'Vista Píxeles'],
  'Boucle': ['Loop', 'Schleife', 'Bucle'],
  'Matrice Virtuelle': ['Virtual Matrix', 'Virtuelle Matrix', 'Matriz Virtual'],
  'Largeur (px)': ['Width (px)', 'Breite (px)', 'Ancho (px)'],
  'Hauteur (px)': ['Height (px)', 'Höhe (px)', 'Alto (px)'],
  'FPS Cible': ['Target FPS', 'Ziel-FPS', 'FPS Objetivo'],
  '24/7 AUTONOME': ['24/7 AUTONOMOUS', '24/7 AUTONOM', '24/7 AUTÓNOMO'],
  'Feu': ['Fire', 'Feuer', 'Fuego'],
  'Horloge': ['Clock', 'Uhr', 'Reloj'],
  '🔄 Changer de caméra (Avant / Arrière)': ['🔄 Switch Camera (Front / Rear)', '🔄 Kamera wechseln (Vorne / Hinten)', '🔄 Cambiar cámara (Frontal / Trasera)'],
  'Traitement Image & Cadrage': ['Image Tuning & Framing', 'Bildanpassung & Zuschnitt', 'Ajustes de Imagen y Encuadre'],
  'Réinitialiser': ['Reset', 'Zurücksetzen', 'Restablecer'],
  'Cadrage': ['Framing', 'Zuschnitt', 'Encuadre'],
  'Remplir': ['Fill', 'Füllen', 'Rellenar'],
  'Adapter': ['Fit', 'Anpassen', 'Ajustar'],
  'Étirer': ['Stretch', 'Strecken', 'Estirar'],
  'Luminosité Source': ['Source Brightness', 'Quellhelligkeit', 'Brillo de fuente'],
  'Contraste': ['Contrast', 'Kontrast', 'Contraste'],
  'Saturation': ['Saturation', 'Sättigung', 'Saturación'],

  // Mode Serveur 24/7
  'SERVEUR 24/7': ['SERVER 24/7', 'SERVER 24/7', 'SERVIDOR 24/7'],
  'Effets Autonomes (Serveur Linux / Docker)': ['Autonomous Effects (Linux / Docker Server)', 'Autonome Effekte (Linux / Docker Server)', 'Efectos Autónomos (Servidor Linux / Docker)'],
  'Tournent directement sur le serveur Go : vous pouvez fermer votre navigateur ou téléphone !': ['Run directly on the Go server: you can close your browser or phone!', 'Laufen direkt auf dem Go-Server: Sie können Browser oder Handy schließen!', 'Se ejecutan en el servidor Go: ¡puedes cerrar el navegador o el teléfono!'],
  'Arrêter': ['Stop', 'Stopp', 'Detener'],
  'Plasma Néon': ['Neon Plasma', 'Neon-Plasma', 'Plasma Neón'],
  'Feu Réaliste': ['Realistic Fire', 'Realistisches Feuer', 'Fuego Realista'],
  'Arc-en-Ciel': ['Rainbow', 'Regenbogen', 'Arcoíris'],
  'Pluie Matrix': ['Matrix Rain', 'Matrix-Regen', 'Lluvia Matrix'],
  'Dégradé Fluide': ['Smooth Gradient', 'Sanfter Verlauf', 'Degradado Fluido'],
  'Couleur Fixe': ['Solid Color', 'Feste Farbe', 'Color Fijo'],
  'Stroboscope': ['Strobe', 'Stroboskop', 'Estroboscopio'],
  'Mire Calibration': ['Calibration Grid', 'Kalibrierungsmuster', 'Patrón Calibración'],
  'Vitesse': ['Speed', 'Geschwindigkeit', 'Velocidad'],
  'Échelle': ['Scale', 'Skalierung', 'Escala'],
  'Couleur 1': ['Color 1', 'Farbe 1', 'Color 1'],
  'Couleur 2': ['Color 2', 'Farbe 2', 'Color 2'],
  'Visualiseur Audio Temps Réel': ['Real-Time Audio Visualizer', 'Echtzeit Audio-Visualizer', 'Visualizador de Audio en Vivo'],
  'Utilisez le micro de votre matrice WLED (AudioSync UDP 11988, autonome) ou le micro du navigateur.': ['Use your WLED matrix mic (AudioSync UDP 11988, autonomous) or browser microphone.', 'Nutzen Sie das WLED-Mikrofon (AudioSync UDP 11988) oder das Browser-Mikrofon.', 'Usa el micrófono de tu matriz WLED (AudioSync UDP 11988) o el del navegador.'],
  '📡 Micro WLED (Autonome)': ['📡 WLED Mic (Autonomous)', '📡 WLED-Mikro (Autonom)', '📡 Micro WLED (Autónomo)'],
  '🎤 Micro PC / Mobile': ['🎤 PC / Mobile Mic', '🎤 PC / Handy Mikro', '🎤 Micro PC / Móvil'],
  'Barres Spectre': ['Spectrum Bars', 'Spektrum-Balken', 'Barras Espectro'],
  'Spectre Miroir': ['Mirror Spectrum', 'Spiegel-Spektrum', 'Espectro Espejo'],
  'Onde Radiale': ['Radial Wave', 'Radiale Welle', 'Onda Radial'],
  'VU-Mètre Plasma': ['Plasma VU Meter', 'Plasma VU-Meter', 'Vúmetro Plasma'],
  'Sensibilité Audio': ['Audio Sensitivity', 'Audio-Empfindlichkeit', 'Sensibilidad de Audio'],
  '📡 Activer le Visualiseur Audio': ['📡 Enable Audio Visualizer', '📡 Audio-Visualizer aktivieren', '📡 Activar Visualizador Audio'],
  '🕒 Horloge & Météo Autonome': ['🕒 Autonomous Clock & Weather', '🕒 Autonome Uhr & Wetter', '🕒 Reloj y Clima Autónomo'],
  "Affiche l'heure + météo Open-Meteo (gratuit, sans clé API) même navigateur fermé.": ['Displays time + Open-Meteo weather (free, no API key) even with browser closed.', 'Zeigt Uhrzeit + Open-Meteo Wetter (kostenlos, ohne API-Key) auch ohne Browser.', 'Muestra hora + clima Open-Meteo (gratis, sin API key) incluso con el navegador cerrado.'],
  '▶ Lancer': ['▶ Start', '▶ Starten', '▶ Iniciar'],
  'Ville': ['City', 'Stadt', 'Ciudad'],
  'Couleur Horloge': ['Clock Color', 'Uhrfarbe', 'Color del Reloj'],
  'Enregistrer position': ['Save Location', 'Standort speichern', 'Guardar ubicación'],
  '🔔 Notification Flash (API / HA)': ['🔔 Flash Notification (API / HA)', '🔔 Flash-Benachrichtigung (API / HA)', '🔔 Notificación Flash (API / HA)'],
  'Interrompt brièvement la matrice pour afficher une alerte puis reprend automatiquement.': ['Briefly interrupts the matrix to display an alert then automatically resumes.', 'Unterbricht die Matrix kurz für eine Meldung und setzt dann automatisch fort.', 'Interrumpe brevemente la matriz para mostrar una alerta y reanuda automáticamente.'],
  'Durée (s)': ['Duration (s)', 'Dauer (s)', 'Duración (s)'],
  '⚡ Envoyer Flash': ['⚡ Send Flash', '⚡ Flash senden', '⚡ Enviar Flash'],
  '🔁 Playlist Serveur 24/7': ['🔁 24/7 Server Playlist', '🔁 24/7 Server-Playlist', '🔁 Playlist Servidor 24/7'],
  'Tourne directement sur le serveur Go (navigateur fermé).': ['Runs directly on the Go server (browser closed).', 'Läuft direkt auf dem Go-Server (Browser geschlossen).', 'Se ejecuta directamente en el servidor Go (navegador cerrado).'],
  '▶ Serveur 24/7': ['▶ Server 24/7', '▶ Server 24/7', '▶ Servidor 24/7'],
  '📅 Planificateur Quotidien': ['📅 Daily Scheduler', '📅 Täglicher Zeitplan', '📅 Programador Diario'],
  "Déclenche automatiquement une action chaque jour à l'heure choisie.": ['Automatically triggers an action every day at the chosen time.', 'Löst täglich zur gewählten Uhrzeit automatisch eine Aktion aus.', 'Activa automáticamente una acción cada día a la hora elegida.'],

  // Studio Animation
  "Studio d'Animation Pixel Art": ['Pixel Art Animation Studio', 'Pixel-Art Animations-Studio', 'Estudio de Animación Pixel Art'],
  'Créez des animations image par image intuitives, diffusez-les en direct ou lancez-les en mode autonome sur le serveur.': ['Create intuitive frame-by-frame animations, stream live or run autonomously on the server.', 'Erstelle Bild-für-Bild-Animationen, streame live oder starte sie autonom auf dem Server.', 'Crea animaciones cuadro a cuadro, transmítelas en vivo o ejecútalas en el servidor.'],
  '🚀 Lancer sur le Serveur': ['🚀 Run on Server', '🚀 Auf Server starten', '🚀 Ejecutar en Servidor'],
  '📡 Aperçu Live': ['📡 Live Preview', '📡 Live-Vorschau', '📡 Vista Live'],
  '💾 Sauvegarder': ['💾 Save', '💾 Speichern', '💾 Guardar'],
  '📥 Import': ['📥 Import', '📥 Import', '📥 Importar'],
  '▶ Lire': ['▶ Play', '▶ Abspielen', '▶ Reproducir'],
  '⧉ Dupliquer': ['⧉ Duplicate', '⧉ Duplizieren', '⧉ Duplicar'],
  'Outils de dessin': ['Drawing Tools', 'Zeichenwerkzeuge', 'Herramientas de dibujo'],
  '✏️ Pinceau': ['✏️ Brush', '✏️ Pinsel', '✏️ Pincel'],
  '🧹 Gomme': ['🧹 Eraser', '🧹 Radierer', '🧹 Borrador'],
  '🪣 Remplir': ['🪣 Fill', '🪣 Füllen', '🪣 Rellenar'],
  '💉 Pipette': ['💉 Picker', '💉 Pipette', '💉 Cuentagotas'],
  '📏 Ligne': ['📏 Line', '📏 Linie', '📏 Línea'],
  '⬜ Rect': ['⬜ Rect', '⬜ Rechteck', '⬜ Rect'],
  '⭕ Cercle': ['⭕ Circle', '⭕ Kreis', '⭕ Círculo'],
  '✨ Vider': ['✨ Clear', '✨ Leeren', '✨ Limpiar'],
  'Couleur & Taille': ['Color & Size', 'Farbe & Größe', 'Color y Tamaño'],
  'Aides & Décalage': ['Helpers & Shift', 'Hilfen & Verschieben', 'Ayudas y Desplazamiento'],
  "Pelure d'oignon": ['Onion Skin', 'Zwiebelschale', 'Papel cebolla'],
  'Miroir H': ['Mirror H', 'Spiegel H', 'Espejo H'],
  'Miroir V': ['Mirror V', 'Spiegel V', 'Espejo V'],
  '↩ Annuler': ['↩ Undo', '↩ Rückgängig', '↩ Deshacer'],
  '↪ Rétablir': ['↪ Redo', '↪ Wiederholen', '↪ Rehacer'],
  'Auto-Animation depuis la frame actuelle': ['Auto-Animate from Current Frame', 'Auto-Animation ab aktuellem Frame', 'Auto-Animar desde el cuadro actual'],
  '✨ Auto-Animer': ['✨ Auto-Animate', '✨ Auto-Animieren', '✨ Auto-Animar'],
  '💬 Générer': ['💬 Generate', '💬 Erzeugen', '💬 Generar'],
  "Modèles animés prêts à l'emploi (16 scènes)": ['Ready-to-Use Animated Templates (16 scenes)', 'Fertige Animationsvorlagen (16 Szenen)', 'Plantillas Animadas Listas (16 escenas)'],
  '🎅 Traîneau Noël': ['🎅 Santa Sleigh', '🎅 Weihnachtsschlitten', '🎅 Trineo Navidad'],
  '🎄 Sapin Noël': ['🎄 Xmas Tree', '🎄 Weihnachtsbaum', '🎄 Árbol Navidad'],
  '⛄ Bonhomme Neige': ['⛄ Snowman', '⛄ Schneemann', '⛄ Muñeco Nieve'],
  "🎆 Feu d'Artifice": ['🎆 Fireworks', '🎆 Feuerwerk', '🎆 Fuegos Artif.'],
  '⛈️ Orage': ['⛈️ Storm', '⛈️ Gewitter', '⛈️ Tormenta'],
  '🔥 Feu de Camp': ['🔥 Campfire', '🔥 Lagerfeuer', '🔥 Fogata'],
  '🚀 Fusée': ['🚀 Rocket', '🚀 Rakete', '🚀 Cohete'],
  '🛸 OVNI': ['🛸 UFO', '🛸 UFO', '🛸 OVNI'],
  '❤️ Cœur': ['❤️ Heart', '❤️ Herz', '❤️ Corazón'],
  '🌉 Storyboard & Parcours Multi-Matrices': ['🌉 Multi-Matrix Storyboard & Path', '🌉 Multi-Matrix Storyboard & Pfad', '🌉 Storyboard y Recorrido Multi-Matriz'],
  '🧙‍♂️ Démo Aventurier': ['🧙‍♂️ Adventurer Demo', '🧙‍♂️ Abenteurer-Demo', '🧙‍♂️ Demo Aventurero'],
  "🚀 Lancer l'Histoire": ['🚀 Run Story', '🚀 Story starten', '🚀 Iniciar Historia'],
  'Animation principale': ['Main Animation', 'Hauptanimation', 'Animación principal'],
  'Panneau cible': ['Target Panel', 'Ziel-Panel', 'Panel destino'],
  'Mode / Direction': ['Mode / Direction', 'Modus / Richtung', 'Modo / Dirección'],
  "Animation de l'étape": ['Step Animation', 'Schritt-Animation', 'Animación del paso'],
  'Frames (ex: 1 à 12, vide = tout)': ['Frames (e.g. 1 to 12, empty = all)', 'Frames (z.B. 1 bis 12, leer = alle)', 'Cuadros (ej: 1 a 12, vacío = todo)'],
  'Garder le décor (dernière frame) allumé après sortie': ['Keep background (last frame) lit after exit', 'Hintergrund (letztes Frame) nach Ausgang anlassen', 'Mantener fondo (último cuadro) encendido al salir'],
  "+ Ajouter l'étape": ['+ Add Step', '+ Schritt hinzufügen', '+ Añadir paso'],
  "Bibliothèque d'Animations (Serveur)": ['Saved Animations Library (Server)', 'Animations-Bibliothek (Server)', 'Biblioteca de Animaciones (Servidor)'],
  'Texte Défilant & Horloge': ['Scrolling Text & Clock', 'Lauftext & Uhr', 'Texto Desplazable y Reloj'],
  'En surimpression sur une vidéo/effet, ou seul en 1 clic.': ['Overlaid on a video/effect, or standalone in 1 click.', 'Als Overlay über Video/Effekt oder allein mit 1 Klick.', 'Superpuesto a un vídeo/efecto, o solo en 1 clic.'],
  '▶ Diffuser le texte': ['▶ Stream Text', '▶ Text senden', '▶ Transmitir texto'],
  "Activer l'overlay texte / horloge": ['Enable text / clock overlay', 'Text- / Uhr-Overlay aktivieren', 'Activar superposición de texto / reloj'],
  'Couleur texte': ['Text Color', 'Textfarbe', 'Color de texto'],
  'Fond': ['Background', 'Hintergrund', 'Fondo'],
  'Police': ['Font', 'Schriftart', 'Fuente'],
  'Vitesse défilement (0 = centré)': ['Scroll Speed (0 = centered)', 'Scrollgeschwindigkeit (0 = zentriert)', 'Velocidad desplazamiento (0 = centrado)'],
  'Taille police': ['Font Size', 'Schriftgröße', 'Tamaño fuente'],

  // Arcade
  '🎮 Arcade LED — Mini-Jeux sur Matrice WLED': ['🎮 LED Arcade — Mini-Games on WLED Matrix', '🎮 LED Arcade — Mini-Spiele auf WLED-Matrix', '🎮 Arcade LED — Minijuegos en Matriz WLED'],
  'Jouez au clavier (flèches + Espace) ou au pavé tactile sur votre smartphone directement sur votre panneau LED !': ['Play with keyboard (arrows + Space) or mobile touch D-Pad directly on your LED panel!', 'Spiele per Tastatur (Pfeile + Leertaste) oder Handy-Steuerkreuz direkt auf der LED-Matrix!', '¡Juega con teclado (flechas + Espacio) o mando táctil móvil directamente en tu panel LED!'],
  '▶ Rejouer': ['▶ Restart', '▶ Neu starten', '▶ Reiniciar'],
  '🔥 Tirer / Tourner / Action': ['🔥 Fire / Rotate / Action', '🔥 Feuer / Drehen / Aktion', '🔥 Disparar / Girar / Acción'],

  // Devices & Wall
  'Contrôleurs WLED & Mur Multi-Matrices': ['WLED Controllers & Multi-Matrix Wall', 'WLED-Controller & Multi-Matrix-Wand', 'Controladores WLED y Muro Multi-Matriz'],
  'DDP (4048), Art-Net (6454) et E1.31 / sACN (5568) — combinez plusieurs matrices en un seul écran virtuel.': ['DDP (4048), Art-Net (6454) and E1.31 / sACN (5568) — combine multiple matrices into one virtual screen.', 'DDP (4048), Art-Net (6454) und E1.31 / sACN (5568) — mehrere Matrizen zu einer Wand kombinieren.', 'DDP (4048), Art-Net (6454) y E1.31 / sACN (5568) — combina varias matrices en una pantalla virtual.'],
  '🔍 Scanner le réseau': ['🔍 Scan Network', '🔍 Netzwerk scannen', '🔍 Escanear red'],
  '+ Ajouter': ['+ Add', '+ Hinzufügen', '+ Añadir'],
  'Chaque bloc représente la zone capturée par un contrôleur WLED': ['Each block represents the region mapped to a WLED controller', 'Jeder Block zeigt den Bereich eines WLED-Controllers', 'Cada bloque representa la zona asignada a un controlador WLED'],

  // Connect & QR
  'Connexion Mobile & PWA': ['Mobile & PWA Connect', 'Mobile & PWA Verbindung', 'Conexión Móvil & PWA'],
  "Scannez ce QR Code avec votre smartphone sur le même Wi-Fi pour ouvrir l'application mobile et diffuser votre caméra ou piloter vos LEDs.": ['Scan this QR Code with your smartphone on the same Wi-Fi to open the mobile app and stream your camera or control your LEDs.', 'Scanne diesen QR-Code mit deinem Smartphone im selben WLAN für Kamera-Streaming und Steuerung.', 'Escanea este código QR con tu móvil en el mismo Wi-Fi para abrir la app y controlar tus LEDs.'],
  'Exporter Config JSON': ['Export Config JSON', 'Konfig JSON exportieren', 'Exportar Config JSON'],
  'Importer Config': ['Import Config', 'Konfig importieren', 'Importar Config'],

  // Appearance Modal
  '🎨 Apparence & Expérience UI': ['🎨 Appearance & UI Experience', '🎨 Aussehen & UI-Erlebnis', '🎨 Apariencia y Experiencia UI'],
  'Personnalisez la disposition, le thème et les couleurs en direct.': ['Customize layout, theme, and colors live.', 'Layout, Design und Farben live anpassen.', 'Personaliza el diseño, tema y colores en vivo.'],
  "📐 Disposition de l'interface (6 expériences)": ['📐 Interface Layout (6 experiences)', '📐 Oberflächen-Layout (6 Modi)', '📐 Diseño de interfaz (6 experiencias)'],
  '🖥️ Studio Classique': ['🖥️ Classic Studio', '🖥️ Klassisches Studio', '🖥️ Estudio Clásico'],
  'Barre latérale gauche + aperçu & outils': ['Left sidebar + preview & tools', 'Linke Seitenleiste + Vorschau & Tools', 'Barra lateral izquierda + vista y herramientas'],
  '🍎 Dock Flottant': ['🍎 Floating Dock', '🍎 Schwebendes Dock', '🍎 Dock Flotante'],
  'Plein écran + dock translucide en bas': ['Fullscreen + translucent bottom dock', 'Vollbild + schwebendes Dock unten', 'Pantalla completa + dock flotante abajo'],
  '📑 Onglets Haut (HA)': ['📑 Top Tabs (HA)', '📑 Obere Tabs (HA)', '📑 Pestañas Arriba (HA)'],
  "Barre d'onglets horizontale (idéal Ingress)": ['Horizontal tab bar (ideal for Ingress)', 'Horizontale Tabs (ideal für Ingress)', 'Barra de pestañas horizontal (ideal Ingress)'],
  '⚡ Compact Pro': ['⚡ Compact Pro', '⚡ Kompakt Pro', '⚡ Compacto Pro'],
  "Rail d'icônes fin + densité maximale": ['Slim icon rail + maximum density', 'Schmale Symbolleiste + hohe Dichte', 'Barra de iconos fina + máxima densidad'],
  '🎬 Cinéma / Scène': ['🎬 Cinema / Stage', '🎬 Kino / Bühne', '🎬 Cine / Escenario'],
  'Aperçu LED géant en haut + grille dessous': ['Giant LED preview on top + grid below', 'Riesige LED-Vorschau oben + Raster unten', 'Vista LED gigante arriba + rejilla abajo'],
  '🎛️ Télécommande': ['🎛️ Remote / Kiosk', '🎛️ Fernbedienung', '🎛️ Control Remoto'],
  'Gros boutons tactiles pour tablette/mur': ['Big touch pads for tablet / wall kiosk', 'Große Touch-Buttons für Tablet/Wand', 'Botones táctiles grandes para tablet/pared'],
  '🎨 Thème visuel (5 ambiances)': ['🎨 Visual Theme (5 styles)', '🎨 Farbthema (5 Stile)', '🎨 Tema visual (5 estilos)'],
  '🌌 Nuit Néon': ['🌌 Neon Night', '🌌 Neon-Nacht', '🌌 Noche Neón'],
  'Verre sombre': ['Dark glass', 'Dunkles Glas', 'Vidrio oscuro'],
  '☀️ Clair': ['☀️ Light', '☀️ Hell', '☀️ Claro'],
  'Mode jour': ['Day mode', 'Tagmodus', 'Modo día'],
  '🖤 OLED Pur': ['🖤 Pure OLED', '🖤 Reines OLED', '🖤 OLED Puro'],
  'Noir absolu': ['True black', 'Tiefschwarz', 'Negro puro'],
  'Natif HA': ['HA Native', 'HA Nativ', 'Nativo HA'],
  'Néon arcade': ['Arcade neon', 'Arcade-Neon', 'Neón arcade'],
  "Couleur d'accent": ['Accent Color', 'Akzentfarbe', 'Color de acento'],
  'Style aperçu LED': ['LED Preview Style', 'LED-Vorschaustil', 'Estilo vista LED'],
  'Diodes': ['Dots', 'LEDs', 'Diodos'],
  'Halo': ['Glow', 'Leuchten', 'Halo'],
  'Pixels': ['Pixels', 'Pixel', 'Píxeles'],

  // Device Modal
  'Configurer un contrôleur WLED': ['Configure WLED Controller', 'WLED-Controller konfigurieren', 'Configurar Controlador WLED'],
  'Nom': ['Name', 'Name', 'Nombre'],
  'Adresse IP / Hôte': ['IP Address / Host', 'IP-Adresse / Host', 'Dirección IP / Host'],
  'Protocole': ['Protocol', 'Protokoll', 'Protocolo'],
  'Port UDP': ['UDP Port', 'UDP-Port', 'Puerto UDP'],
  'Ordre Couleurs': ['Color Order', 'Farbreihenfolge', 'Orden de Color'],
  'Largeur': ['Width', 'Breite', 'Ancho'],
  'Hauteur': ['Height', 'Höhe', 'Alto'],
  'Câblage Serpentin': ['Serpentine Wiring', 'Serpentinen-Verkabelung', 'Cableado Serpentín'],
  'Univers Départ': ['Start Universe', 'Start-Universum', 'Universo Inicial'],
  'Actif': ['Enabled', 'Aktiv', 'Activo'],
  'Serpentin (Zigzag)': ['Serpentine (Zigzag)', 'Serpentine (Zickzack)', 'Serpentín (Zigzag)'],
  'Annuler': ['Cancel', 'Abbrechen', 'Cancelar'],
  'Enregistrer': ['Save', 'Speichern', 'Guardar'],
};

const LANG_INDEX = { en: 0, de: 1, es: 2 };

export function detectLang() {
  const saved = localStorage.getItem('wledStudio.lang');
  if (saved && DICT[saved]) return saved;
  const nav = (navigator.language || 'fr').slice(0, 2).toLowerCase();
  return DICT[nav] ? nav : 'en';
}

export class I18n {
  constructor() {
    this.lang = detectLang();
  }

  t(key, fallback = '') {
    return DICT[this.lang]?.[key] || DICT.en[key] || fallback || key;
  }

  translatePhrase(frText) {
    if (this.lang === 'fr') return frText;
    const idx = LANG_INDEX[this.lang];
    if (idx === undefined) return frText;
    const trimmed = frText.trim();
    const hit = PHRASES[trimmed];
    if (hit && hit[idx]) return hit[idx];
    return frText;
  }

  setLang(lang) {
    if (!DICT[lang]) return;
    this.lang = lang;
    localStorage.setItem('wledStudio.lang', lang);
    document.documentElement.lang = lang;
    this.applyDOM();
  }

  applyDOM() {
    // 1. Explicit data-i18n attributes
    document.querySelectorAll('[data-i18n]').forEach((el) => {
      const key = el.dataset.i18n;
      const val = this.t(key);
      if (val && val !== key) el.textContent = val;
    });

    // 2. Automatic phrase translation on all leaf text elements across the entire UI
    const selector = 'h1,h2,h3,p,span,strong,small,button,option,label > span';
    document.querySelectorAll(selector).forEach((el) => {
      if (el.hasAttribute('data-i18n')) return;
      // Only translate elements that don't contain child element tags (pure text leaves)
      if (el.children.length > 0) return;
      const orig = el.dataset.origFr !== undefined ? el.dataset.origFr : el.textContent.trim();
      if (!orig) return;
      if (el.dataset.origFr === undefined && PHRASES[orig]) {
        el.dataset.origFr = orig;
      }
      if (el.dataset.origFr) {
        el.textContent = this.translatePhrase(el.dataset.origFr);
      }
    });

    document.querySelectorAll('.lang-select').forEach((sel) => {
      sel.value = this.lang;
    });
  }
}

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
  '▶ Autonome': ['▶ Autonomous', '▶ Autonom', '▶ Autónomo'],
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
  'DDP (Recommandé)': ['DDP (Recommended)', 'DDP (Empfohlen)', 'DDP (Recomendado)'],
  'Horizontal': ['Horizontal', 'Horizontal', 'Horizontal'],
  'Vertical': ['Vertical', 'Vertikal', 'Vertical'],

  // Ambilight & Studio Live extras
  '📺 Mode Ambilight': ['📺 Ambilight Mode', '📺 Ambilight-Modus', '📺 Modo Ambilight'],
  'Normal': ['Normal', 'Normal', 'Normal'],
  'Ambiance': ['Ambient', 'Ambiente', 'Ambiente'],
  'Bords TV': ['TV Edges', 'TV-Ränder', 'Bordes TV'],
  'Lissage Ambilight': ['Ambilight Smoothing', 'Ambilight-Glättung', 'Suavizado Ambilight'],
  'cliquez pour choisir': ['click to choose', 'zum Auswählen klicken', 'haz clic para elegir'],
  'pour diffuser même navigateur fermé.': ['to stream even with the browser closed.', 'zum Streamen auch ohne Browser.', 'para transmitir incluso con el navegador cerrado.'],
  'Glissez-déposez une vidéo, image ou GIF ici': ['Drag & drop a video, image or GIF here', 'Video, Bild oder GIF hierher ziehen', 'Arrastra un vídeo, imagen o GIF aquí'],

  // New Effects, Widgets, Countdown, Pomodoro, AQI, Sunrise, Auto-Dim
  'Étoiles 3D': ['3D Starfield', '3D-Sternenfeld', 'Estrellas 3D'],
  'Starfield 3D': ['3D Starfield', '3D-Sternenfeld', 'Estrellas 3D'],
  'Lampe à Lave': ['Lava Lamp', 'Lavalampe', 'Lámpara de Lava'],
  'Océan': ['Ocean', 'Ozean', 'Océano'],
  'Confettis': ['Confetti', 'Konfetti', 'Confeti'],
  '📊 Widget Capteur / Compteur': ['📊 Sensor / Counter Widget', '📊 Sensor- / Zähler-Widget', '📊 Widget Sensor / Contador'],
  'Affiche une valeur en direct (solaire, température, compteur HA) sur le serveur.': ['Displays a live value (solar, temperature, HA counter) on the server.', 'Zeigt einen Live-Wert (Solar, Temperatur, HA-Zähler) auf dem Server.', 'Muestra un valor en vivo (solar, temperatura, contador HA) en el servidor.'],
  '▶ Afficher': ['▶ Display', '▶ Anzeigen', '▶ Mostrar'],
  'Étiquette': ['Label', 'Beschriftung', 'Etiqueta'],
  'Valeur': ['Value', 'Wert', 'Valor'],
  'Couleur': ['Color', 'Farbe', 'Color'],
  '⏳ Compte à Rebours / Minuteur': ['⏳ Countdown / Timer', '⏳ Countdown / Timer', '⏳ Cuenta Regresiva / Temporizador'],
  'Minuteur (secondes) ou compte à rebours jusqu\'à une date (Noël, anniversaire...).': ['Timer (seconds) or countdown to a target date (Christmas, birthday...).', 'Timer (Sekunden) oder Countdown bis zu einem Datum (Weihnachten...).', 'Temporizador (segundos) o cuenta regresiva hasta una fecha (Navidad...).'],
  'Titre': ['Title', 'Titel', 'Título'],
  'Date cible': ['Target Date', 'Zieldatum', 'Fecha objetivo'],
  'Ou Secondes': ['Or Seconds', 'Oder Sekunden', 'O Segundos'],
  '🍅 Pomodoro, 🍃 Qualité Air/UV & 🌅 Aube': ['🍅 Pomodoro, 🍃 Air Quality/UV & 🌅 Sunrise', '🍅 Pomodoro, 🍃 Luftqualität/UV & 🌅 Sonnenaufgang', '🍅 Pomodoro, 🍃 Calidad Aire/UV y 🌅 Amanecer'],
  'Modes bien-être & environnement 100 % autonomes sur le serveur (Open-Meteo gratuit).': ['100% autonomous wellness & environment modes on the server (free Open-Meteo).', '100 % autonome Wellness- & Umwelt-Modi auf dem Server (kostenloses Open-Meteo).', 'Modos de bienestar y entorno 100 % autónomos en el servidor (Open-Meteo gratis).'],
  'Focus (min)': ['Focus (min)', 'Fokus (Min)', 'Enfoque (min)'],
  'Pause (min)': ['Break (min)', 'Pause (Min)', 'Descanso (min)'],
  'Aube (min)': ['Sunrise (min)', 'Aufgang (Min)', 'Alba (min)'],
  '🍃 Air (AQI) & UV': ['🍃 Air (AQI) & UV', '🍃 Luft (AQI) & UV', '🍃 Aire (AQI) y UV'],
  '🌅 Simulation Aube': ['🌅 Sunrise Lamp', '🌅 Sonnenaufgang', '🌅 Simulación Alba'],
  '🌙 Luminosité Adaptative Jour / Nuit': ['🌙 Adaptive Day / Night Brightness', '🌙 Adaptive Tag-/Nacht-Helligkeit', '🌙 Brillo Adaptativo Día / Noche'],
  'Adapte la luminosité au lever/coucher du soleil (Open-Meteo).': ['Adjusts brightness to sunrise/sunset automatically (Open-Meteo).', 'Passt die Helligkeit an Sonnenauf-/untergang an (Open-Meteo).', 'Ajusta el brillo al amanecer y atardecer (Open-Meteo).'],
  'Luminosité Jour (%)': ['Day Brightness (%)', 'Tag-Helligkeit (%)', 'Brillo Día (%)'],
  'Luminosité Nuit (%)': ['Night Brightness (%)', 'Nacht-Helligkeit (%)', 'Brillo Noche (%)'],
  'Basé sur votre ville météo ci-dessus': ['Based on your weather city above', 'Basierend auf Ihrer Wetter-Stadt oben', 'Basado en tu ciudad del clima arriba'],
  'Enregistrer Jour/Nuit': ['Save Day/Night', 'Tag/Nacht speichern', 'Guardar Día/Noche'],

  // Playlist & Scheduler options
  'Effet (plasma, fire, matrix...)': ['Effect (plasma, fire, matrix...)', 'Effekt (plasma, fire, matrix...)', 'Efecto (plasma, fire, matrix...)'],
  'Effet (ex: fire)': ['Effect (e.g. fire)', 'Effekt (z.B. fire)', 'Efecto (ej: fire)'],
  'Texte défilant': ['Scrolling Text', 'Lauftext', 'Texto desplazable'],
  'Lancer Playlist 24/7': ['Start 24/7 Playlist', '24/7 Playlist starten', 'Iniciar Playlist 24/7'],
  'Blackout (éteindre)': ['Blackout (turn off)', 'Blackout (ausschalten)', 'Apagar (Blackout)'],

  // Studio Pro tools, Flash WLED, Auto-Anim & Storyboard options
  '📤 Flasher WLED': ['📤 Flash WLED', '📤 Auf WLED flashen', '📤 Flashear WLED'],
  'Forme pleine': ['Filled Shape', 'Gefüllte Form', 'Forma rellena'],
  '🖼️ Import GIF/Img': ['🖼️ Import GIF/Img', '🖼️ GIF/Bild Import', '🖼️ Importar GIF/Img'],
  '🎨 Décor → Toutes': ['🎨 BG → All Frames', '🎨 Dekor → Alle', '🎨 Fondo → Todos'],
  '✨ Fondu (Morph)': ['✨ Smooth Morph', '✨ Überblenden', '✨ Fundido (Morph)'],
  '➡ Défilement Horizontal': ['➡ Horizontal Scroll', '➡ Horizontal scrollen', '➡ Desplazamiento Horizontal'],
  '⬆ Défilement Vertical': ['⬆ Vertical Scroll', '⬆ Vertikal scrollen', '⬆ Desplazamiento Vertical'],
  '💓 Pulsation / Respiration': ['💓 Pulse / Breathing', '💓 Pulsieren / Atmen', '💓 Pulsación / Respiración'],
  '🌈 Cycle Arc-en-Ciel (Couleurs)': ['🌈 Rainbow Color Cycle', '🌈 Regenbogen-Farbzyklus', '🌈 Ciclo Arcoíris (Colores)'],
  '🏀 Flottement / Rebond': ['🏀 Floating / Bounce', '🏀 Schweben / Hüpfen', '🏀 Flotación / Rebote'],
  '✨ Scintillement Étoilé': ['✨ Starry Sparkle', '✨ Sternenfunkeln', '✨ Destello Estelar'],
  '🔄 Rotation 90°': ['🔄 Rotate 90°', '🔄 90° Drehen', '🔄 Rotar 90°'],
  '⚡ Glitch Néon': ['⚡ Neon Glitch', '⚡ Neon-Glitch', '⚡ Glitch Neón'],
  'Attribuez une animation ou une plage de frames précise à chaque panneau (ex: Panneau 1 frames #1-12 grimpe la liane → Panneau 2 frames #13-28 court sur le pont → Panneau 3 frames #29-40 !), ou faites glisser librement dans n\'importe quelle direction.': [
    'Assign an animation or exact frame range to each panel (e.g. Panel 1 frames #1-12 climbs vine → Panel 2 frames #13-28 runs on bridge → Panel 3 frames #29-40!), or glide freely in any direction.',
    'Weise jedem Panel eine Animation oder Frame-Spanne zu (z.B. Panel 1 #1-12 → Panel 2 #13-28 → Panel 3 #29-40!), oder gleite frei in jede Richtung.',
    'Asigna una animación o rango de cuadros a cada panel (ej: Panel 1 #1-12 → Panel 2 #13-28 → Panel 3 #29-40), o desliza libremente en cualquier dirección.',
  ],
  '🎬 Scène / Frames (sur place)': ['🎬 Scene / Frames (in place)', '🎬 Szene / Frames (vor Ort)', '🎬 Escena / Cuadros (en sitio)'],
  '→ Glisser Gauche → Droite': ['→ Glide Left → Right', '→ Gleiten Links → Rechts', '→ Deslizar Izq → Der'],
  '← Glisser Droite → Gauche': ['← Glide Right → Left', '← Gleiten Rechts → Links', '← Deslizar Der → Izq'],
  '↓ Glisser Haut → Bas': ['↓ Glide Top → Bottom', '↓ Gleiten Oben → Unten', '↓ Deslizar Arriba → Abajo'],
  '↑ Glisser Bas → Haut': ['↑ Glide Bottom → Top', '↑ Gleiten Unten → Oben', '↑ Deslizar Abajo → Arriba'],
  '💾 Sauvegarder Storyboard (HA)': ['💾 Save Storyboard (HA)', '💾 Storyboard speichern (HA)', '💾 Guardar Storyboard (HA)'],
  'Pause / Gap': ['Pause / Gap', 'Pause / Abstand', 'Pausa / Espacio'],
  'Transparent': ['Transparent', 'Transparent', 'Transparente'],
  'Bandeau sombre': ['Dark Banner', 'Dunkles Band', 'Banda oscura'],
  'Fond plein': ['Solid Background', 'Vollfläche', 'Fondo sólido'],
  'Pixel / Mono': ['Pixel / Mono', 'Pixel / Mono', 'Píxel / Mono'],
  'Moderne': ['Modern', 'Modern', 'Moderna'],
  'Classique': ['Classic', 'Klassisch', 'Clásica'],
  'Message (jetons : {TIME}, {DATE} • retour à la ligne pour multi-lignes)': [
    'Message (tokens: {TIME}, {DATE} • new line for multi-line)',
    'Nachricht (Tokens: {TIME}, {DATE} • Zeilenumbruch für mehrzeilig)',
    'Mensaje (tokens: {TIME}, {DATE} • salto de línea para varias líneas)',
  ],

  // Arcade, Mosaic 2D & Connect/Backup
  'Casse-Briques': ['Breakout', 'Breakout', 'Rompeladrillos'],
  '🧱 Mur Vidéo / Mosaïque 2D (': ['🧱 Video Wall / 2D Mosaic (', '🧱 Videowand / 2D-Mosaik (', '🧱 Muro de Vídeo / Mosaico 2D ('],
  '▬ Ligne (N×1)': ['▬ Row (N×1)', '▬ Reihe (N×1)', '▬ Fila (N×1)'],
  '▮ Colonne (1×N)': ['▮ Column (1×N)', '▮ Spalte (1×N)', '▮ Columna (1×N)'],
  '⊞ Grille 2×2': ['⊞ 2×2 Grid', '⊞ 2×2 Raster', '⊞ Rejilla 2×2'],
  '↺ Superposer': ['↺ Stack (0,0)', '↺ Stapeln (0,0)', '↺ Superponer'],
  '💾 Backup Complet (Config + Animations)': ['💾 Full Backup (Config + Animations)', '💾 Voll-Backup (Konfig + Animationen)', '💾 Copia Completa (Config + Animaciones)'],
  '📥 Restaurer Backup': ['📥 Restore Backup', '📥 Backup wiederherstellen', '📥 Restaurar Copia'],
  'Serveur :': ['Server:', 'Server:', 'Servidor:'],
  'Protocoles :': ['Protocols:', 'Protokolle:', 'Protocolos:'],
  'Sources :': ['Sources:', 'Quellen:', 'Fuentes:'],
  'Export GIF :': ['GIF Export:', 'GIF-Export:', 'Exportar GIF:'],
  'Go statique zéro-dépendance (< 10 Mo en micro-Docker': ['Zero-dependency static Go (< 10 MB micro-Docker', 'Abhängigkeitsfreies Go (< 10 MB Micro-Docker', 'Go estático sin dependencias (< 10 MB micro-Docker'],
  'Capture d\'écran/fenêtre, Vidéos/Images/GIFs, Caméra PC/Mobile, Audio FFT, Effets Serveur Autonomes, Dessin Tactile & Texte': [
    'Screen/window capture, Videos/Images/GIFs, PC/Mobile Camera, Audio FFT, Autonomous Server Effects, Pixel Art & Text',
    'Bildschirm/Fenster, Videos/Bilder/GIFs, PC/Handy-Kamera, Audio FFT, Autonome Server-Effekte, Pixel Art & Text',
    'Captura pantalla/ventana, Vídeos/Imágenes/GIFs, Cámara PC/Móvil, Audio FFT, Efectos Autónomos, Pixel Art y Texto',
  ],
  'Enregistrement direct depuis l\'aperçu LED au format de votre matrice': [
    'Direct recording from LED preview at your matrix resolution',
    'Direkte Aufnahme aus der LED-Vorschau im Matrix-Format',
    'Grabación directa desde la vista LED en el formato de tu matriz',
  ],
  'Sur iOS : Safari → Partager →': ['On iOS: Safari → Share →', 'Auf iOS: Safari → Teilen →', 'En iOS: Safari → Compartir →'],
  "Sur l'écran d'accueil": ['Add to Home Screen', 'Zum Home-Bildschirm', 'Añadir a pantalla de inicio'],
  'Sur Android : Chrome → Menu →': ['On Android: Chrome → Menu →', 'Auf Android: Chrome → Menü →', 'En Android: Chrome → Menú →'],
  "Installer l'application": ['Install App', 'App installieren', 'Instalar aplicación'],
  'Nom de l\'animation': ['Animation name', 'Animationsname', 'Nombre de animación'],
  'Texte → Frames Pixel Art...': ['Text → Pixel Art Frames...', 'Text → Pixel-Art Frames...', 'Texto → Cuadros Pixel Art...'],
  'Ex: SONNETTE ! ou LIVRAISON': ['e.g. DOORBELL! or DELIVERY', 'z.B. KLINGEL! oder PAKET', 'ej: ¡TIMBRE! o ENTREGA'],
  'Nom du storyboard (ex: L\'Aventurier)': ['Storyboard name (e.g. Adventurer)', 'Storyboard-Name (z.B. Abenteurer)', 'Nombre del storyboard (ej: Aventurero)'],

  // Sparkline, Now Playing, Scenes, MQTT, Tap Tempo, Capture FX
  '📈 Graphique Sparkline Live': ['📈 Live Sparkline Chart', '📈 Live Sparkline-Diagramm', '📈 Gráfico Sparkline en Vivo'],
  "Trace une courbe LED animée (solaire, conso, température, ping) via l'API ou MQTT.": ['Draws an animated LED chart (solar, power, temperature, ping) via API or MQTT.', 'Zeichnet eine animierte LED-Kurve (Solar, Strom, Temperatur, Ping) via API/MQTT.', 'Dibuja una gráfica LED animada (solar, consumo, temperatura, ping) vía API/MQTT.'],
  'Valeurs (virgules)': ['Values (commas)', 'Werte (Komma)', 'Valores (comas)'],
  '🎵 Now Playing (Pochette + Titre)': ['🎵 Now Playing (Cover + Title)', '🎵 Now Playing (Cover + Titel)', '🎵 Reproduciendo (Portada + Título)'],
  "Affiche la pochette d'album pixelisée + titre défilant (Spotify / HA Media Player).": ['Displays pixelated album art + scrolling title (Spotify / HA Media Player).', 'Zeigt pixeliges Album-Cover + Lauftext (Spotify / HA Media Player).', 'Muestra la portada pixelada + título desplazable (Spotify / HA Media Player).'],
  'Artiste': ['Artist', 'Künstler', 'Artista'],
  'URL Pochette (optionnel)': ['Cover URL (optional)', 'Cover-URL (optional)', 'URL Portada (opcional)'],
  '🎭 Scènes Multi-Panneaux (1 clic)': ['🎭 Multi-Panel Scenes (1 click)', '🎭 Multi-Panel Szenen (1 Klick)', '🎭 Escenas Multi-Panel (1 clic)'],
  'Lance un effet ou une animation différente sur chaque panneau simultanément.': ['Launches a different effect or animation on each panel simultaneously.', 'Startet gleichzeitig verschiedene Effekte/Animationen auf jedem Panel.', 'Lanza un efecto o animación diferente en cada panel simultáneamente.'],
  '💾 Enregistrer Scène': ['💾 Save Scene', '💾 Szene speichern', '💾 Guardar Escena'],
  'Nom de la scène': ['Scene Name', 'Szenenname', 'Nombre de escena'],
  'Panneau': ['Panel', 'Panel', 'Panel'],
  'Mode / Effet': ['Mode / Effect', 'Modus / Effekt', 'Modo / Efecto'],
  '+ Associer Panneau': ['+ Assign Panel', '+ Panel zuweisen', '+ Asignar Panel'],
  '📡 Pont MQTT Natif (Domotique)': ['📡 Native MQTT Bridge (Smart Home)', '📡 Nativer MQTT-Client (Smart Home)', '📡 Puente MQTT Nativo (Domótica)'],
  'Broker (IP:Port)': ['Broker (IP:Port)', 'Broker (IP:Port)', 'Broker (IP:Puerto)'],
  'Préfixe Topic': ['Topic Prefix', 'Topic-Präfix', 'Prefijo Topic'],
  'Utilisateur (optionnel)': ['Username (optional)', 'Benutzer (optional)', 'Usuario (opcional)'],
  'Mot de passe': ['Password', 'Passwort', 'Contraseña'],
  'Enregistrer MQTT': ['Save MQTT', 'MQTT speichern', 'Guardar MQTT'],
  '🧪 Capturer → Frames': ['🧪 Capture → Frames', '🧪 Effekt → Frames', '🧪 Capturar → Cuadros'],

  // Artistic Filters, RSS/Crypto, Uptime, Rooms, Scene Composer, 2P Games, Collaborative Board
  '🎨 Filtre Artistique Live': ['🎨 Live Artistic Filter', '🎨 Live Kunstfilter', '🎨 Filtro Artístico Live'],
  'Normal (Couleurs réelles)': ['Normal (True Colors)', 'Normal (Echtfarben)', 'Normal (Colores reales)'],
  '🟢 GameBoy (4 nuances)': ['🟢 GameBoy (4 shades)', '🟢 GameBoy (4 Stufen)', '🟢 GameBoy (4 tonos)'],
  '🌡️ Caméra Thermique (FLIR)': ['🌡️ Thermal Camera (FLIR)', '🌡️ Wärmebildkamera (FLIR)', '🌡️ Cámara Térmica (FLIR)'],
  '⚡ Néon Cyberpunk': ['⚡ Cyberpunk Neon', '⚡ Cyberpunk-Neon', '⚡ Neón Cyberpunk'],
  '🏁 Tramage Rétro (N&B)': ['🏁 Retro Dither (B&W)', '🏁 Retro-Dither (S/W)', '🏁 Tramado Retro (B/N)'],
  '📰 Bandeau Infos (RSS) & Ticker Crypto': ['📰 Live News (RSS) & Crypto Ticker', '📰 News-Ticker (RSS) & Krypto', '📰 Noticias (RSS) y Ticker Cripto'],
  'Fait défiler en autonomie vos actualités RSS ou les cours Crypto gratuits (sans clé API).': ['Autonomously scrolls your RSS news or free Crypto prices (no API key).', 'Scrollt autonom Ihre RSS-News oder kostenlose Krypto-Kurse (ohne API-Key).', 'Desplaza noticias RSS o precios Cripto gratis (sin API key).'],
  '🩺 Moniteur Uptime / Ping (Alerte Down)': ['🩺 Uptime / Ping Monitor (Down Alert)', '🩺 Uptime- / Ping-Monitor (Alarm)', '🩺 Monitor Uptime / Ping (Alerta)'],
  'Vérifie vos services toutes les 60s et flashe une alerte rouge si un service tombe.': ['Checks your services every 60s and flashes a red alert if one goes down.', 'Prüft Dienste alle 60s und sendet einen roten Alarm bei Ausfall.', 'Comprueba tus servicios cada 60s y muestra una alerta roja si cae alguno.'],
  '+ Surveiller': ['+ Monitor', '+ Überwachen', '+ Vigilar'],
  '🧩 Compositeur de Scènes Pixel Art': ['🧩 Pixel Art Scene Composer', '🧩 Pixel-Art Szenen-Komponist', '🧩 Compositor de Escenas Pixel Art'],
  '🌌 Ciel étoilé': ['🌌 Starry Night', '🌌 Sternenhimmel', '🌌 Cielo estrellado'],
  '🏙️ Ville nuit': ['🏙️ Night City', '🏙️ Nachtstadt', '🏙️ Ciudad nocturna'],
  '🌊 Mer': ['🌊 Sea', '🌊 Meer', '🌊 Mar'],
  '🌲 Forêt': ['🌲 Forest', '🌲 Wald', '🌲 Bosque'],
  '☀️ Sans météo': ['☀️ Clear Sky', '☀️ Kein Wetter', '☀️ Sin clima'],
  '🌧️ Pluie': ['🌧️ Rain', '🌧️ Regen', '🌧️ Lluvia'],
  '❄️ Neige': ['❄️ Snow', '❄️ Schnee', '❄️ Nieve'],
  '⚡ Éclairs': ['⚡ Lightning', '⚡ Blitze', '⚡ Rayos'],
  '👻 Fantôme': ['👻 Ghost', '👻 Geist', '👻 Fantasma'],
  '🐱 Chat': ['🐱 Cat', '🐱 Katze', '🐱 Gato'],
  '☀️ Soleil': ['☀️ Sun', '☀️ Sonne', '☀️ Sol'],
  '— Aucun': ['— None', '— Keine', '— Ninguno'],
  '🧩 Composer 12 Frames': ['🧩 Compose 12 Frames', '🧩 12 Frames erzeugen', '🧩 Componer 12 Cuadros'],
  'Pong 2J': ['Pong 2P', 'Pong 2S', 'Pong 2J'],
  'Morpion 2J': ['Tic-Tac-Toe 2P', 'Tic-Tac-Toe 2S', 'Tres en Raya 2J'],
  '🏠 Groupes / Pièces (Salon, Bureau, Chambre…)': ['🏠 Room Groups (Living Room, Office…)', '🏠 Raumgruppen (Wohnzimmer, Büro…)', '🏠 Grupos / Habitaciones (Salón, Oficina…)'],
  'Regroupez plusieurs panneaux par pièce pour les cibler ensemble depuis la barre du haut.': ['Group multiple panels by room to target them together from the top bar.', 'Gruppiere mehrere Panels nach Raum für gemeinsame Steuerung.', 'Agrupa varios paneles por habitación para controlarlos juntos.'],
  '+ Créer Pièce': ['+ Create Room', '+ Raum erstellen', '+ Crear Habitación'],
  '🖌️ Ouvrir Tableau Blanc Collaboratif (/draw)': ['🖌️ Open Collaborative Whiteboard (/draw)', '🖌️ Kollaboratives Whiteboard (/draw)', '🖌️ Abrir Pizarra Colaborativa (/draw)'],
  '🔗 Copier lien /draw': ['🔗 Copy /draw Link', '🔗 /draw-Link kopieren', '🔗 Copiar enlace /draw'],

  // Auto-VJ, Photo Palette, 3-Band/Kick Audio, Event Log, HA YAML, Kiosk PIN
  '🎲 Auto-VJ (Soirée)': ['🎲 Auto-VJ (Party)', '🎲 Auto-VJ (Party)', '🎲 Auto-VJ (Fiesta)'],
  '🎨 Palette depuis Photo': ['🎨 Palette from Photo', '🎨 Palette aus Foto', '🎨 Paleta desde Foto'],
  '3 Bandes B/M/A': ['3-Band B/M/H', '3-Band B/M/H', '3 Bandas B/M/A'],
  'Kick Basses': ['Bass Kick', 'Bass-Kick', 'Golpe Bajos'],
  "📜 Journal d'Événements Live": ['📜 Live Event Log', '📜 Live-Ereignisprotokoll', '📜 Registro de Eventos Live'],
  'Historique temps réel (MQTT, alertes Uptime, Auto-VJ, notifications).': ['Real-time history (MQTT, Uptime alerts, Auto-VJ, notifications).', 'Echtzeit-Verlauf (MQTT, Uptime-Alarme, Auto-VJ, Meldungen).', 'Historial en tiempo real (MQTT, alertas Uptime, Auto-VJ, notificaciones).'],
  '🔄 Actualiser': ['🔄 Refresh', '🔄 Aktualisieren', '🔄 Actualizar'],
  '🏠 Générateur YAML Home Assistant': ['🏠 Home Assistant YAML Generator', '🏠 Home Assistant YAML-Generator', '🏠 Generador YAML Home Assistant'],
  'Copiez en 1 clic une automatisation prête à coller dans Home Assistant.': ['Copy a ready-to-paste Home Assistant automation in 1 click.', 'Kopiere mit 1 Klick eine fertige Home Assistant Automation.', 'Copia en 1 clic una automatización lista para Home Assistant.'],
  '📋 Copier YAML': ['📋 Copy YAML', '📋 YAML kopieren', '📋 Copiar YAML'],
  '🔒 Mode Kiosque / PIN Enfant': ['🔒 Kiosk Mode / Child PIN', '🔒 Kiosk-Modus / Kinder-PIN', '🔒 Modo Kiosco / PIN Infantil'],
  'Verrouille les réglages Panneaux & Backup (tablette murale).': ['Locks Panels & Backup settings (wall tablet).', 'Sperrt Panels & Backup-Einstellungen (Wand-Tablet).', 'Bloquea ajustes de Paneles y Backup (tablet de pared).'],
  '🔒 Verrouiller': ['🔒 Lock', '🔒 Sperren', '🔒 Bloquear'],
  '🔓 Déverrouiller': ['🔓 Unlock', '🔓 Entsperren', '🔓 Desbloquear'],
  'PIN (4 chiffres)': ['PIN (4 digits)', 'PIN (4 Ziffern)', 'PIN (4 dígitos)'],

  // Mini Stream Deck, 4 Clocks, Weather Window, LED Pet, Voice Dictation, Sprite Sheets
  '🎛️ Boutons Rapides (Mini Stream Deck)': ['🎛️ Quick Buttons (Mini Stream Deck)', '🎛️ Schnell-Buttons (Mini Stream Deck)', '🎛️ Botones Rápidos (Mini Stream Deck)'],
  '🕒 Numérique + Météo': ['🕒 Digital + Weather', '🕒 Digital + Wetter', '🕒 Digital + Clima'],
  '🕰️ Horloge Analogique': ['🕰️ Analog Clock', '🕰️ Analoguhr', '🕰️ Reloj Analógico'],
  '💻 Horloge Binaire (Geek)': ['💻 Binary Clock (Geek)', '💻 Binäruhr (Geek)', '💻 Reloj Binario (Geek)'],
  '🔢 Gros Chiffres Plein Écran': ['🔢 Big Fullscreen Digits', '🔢 Große Vollbild-Ziffern', '🔢 Dígitos Grandes'],
  '🪟 Fenêtre Météo': ['🪟 Weather Window', '🪟 Wetter-Fenster', '🪟 Ventana Clima'],
  '🐾 Compagnon LED / Tamagotchi (Autonome 24/7)': ['🐾 LED Pet / Tamagotchi (24/7 Autonomous)', '🐾 LED-Haustier / Tamagotchi (24/7 Autonom)', '🐾 Mascota LED / Tamagotchi (Autónoma 24/7)'],
  'Un compagnon pixel art qui vit sur votre matrice, dort la nuit et réagit à vos soins !': ['A pixel art pet living on your matrix, sleeping at night and reacting to your care!', 'Ein Pixel-Art-Haustier, das auf Ihrer Matrix lebt, nachts schläft und reagiert!', '¡Una mascota pixel art que vive en tu matriz, duerme de noche y reacciona!'],
  '🐱 Chat Pixel': ['🐱 Pixel Cat', '🐱 Pixel-Katze', '🐱 Gato Pixel'],
  '🤖 Robot': ['🤖 Robot', '🤖 Roboter', '🤖 Robot'],
  '👽 Alien': ['👽 Alien', '👽 Alien', '👽 Alien'],
  '▶ Adopter / Lancer': ['▶ Adopt / Start', '▶ Adoptieren / Starten', '▶ Adoptar / Iniciar'],
  '🍖 Nourrir': ['🍖 Feed', '🍖 Füttern', '🍖 Alimentar'],
  '❤️ Caresser': ['❤️ Pet', '❤️ Streicheln', '❤️ Acariciar'],
  '🎾 Jouer': ['🎾 Play', '🎾 Spielen', '🎾 Jugar'],
  '🧹 Nettoyer': ['🧹 Clean', '🧹 Putzen', '🧹 Limpiar'],
  '💊 Soigner': ['💊 Heal', '💊 Heilen', '💊 Curar'],
  '🥚 Nouvel Œuf': ['🥚 New Egg', '🥚 Neues Ei', '🥚 Nuevo Huevo'],
  '🎙️ Dicter': ['🎙️ Dictate', '🎙️ Diktieren', '🎙️ Dictar'],
  '🎞️ Export Sheet': ['🎞️ Export Sheet', '🎞️ Sheet Export', '🎞️ Exportar Sheet'],
  '📥 Import Sheet': ['📥 Import Sheet', '📥 Sheet Import', '📥 Importar Sheet'],

  // Clean Category Sub-Tabs
  '✨ Effets & Audio': ['✨ Effects & Audio', '✨ Effekte & Audio', '✨ Efectos y Audio'],
  '🕒 Widgets & Infos': ['🕒 Widgets & Info', '🕒 Widgets & Infos', '🕒 Widgets e Info'],
  '🐾 Fun & Alertes': ['🐾 Fun & Alerts', '🐾 Spaß & Alarme', '🐾 Diversión y Alertas'],
  '🔁 Scènes & Auto': ['🔁 Scenes & Auto', '🔁 Szenen & Auto', '🔁 Escenas y Auto'],
  '📡 Domotique & Système': ['📡 Smart Home & System', '📡 Smart Home & System', '📡 Domótica y Sistema'],
  '🎨 Éditeur Pixel Art': ['🎨 Pixel Art Editor', '🎨 Pixel-Art Editor', '🎨 Editor Pixel Art'],
  '🌉 Storyboard Multi-Matrices': ['🌉 Multi-Matrix Storyboard', '🌉 Multi-Matrix Storyboard', '🌉 Storyboard Multi-Matriz'],
  '💬 Bibliothèque & Texte': ['💬 Library & Text', '💬 Bibliothek & Text', '💬 Biblioteca y Texto'],

  // Tamadex, 3 Species, Zen Modes, Scoreboard, Launchpad
  'Aurores': ['Aurora', 'Polarlicht', 'Auroras'],
  "Feu d'Artifice": ['Fireworks', 'Feuerwerk', 'Fuegos Artif.'],
  '🐉 Dragon': ['🐉 Dragon', '🐉 Drache', '🐉 Dragón'],
  '🦖 Dino': ['🦖 Dino', '🦖 Dino', '🦖 Dino'],
  '👻 Fantôme': ['👻 Ghost', '👻 Geist', '👻 Fantasma'],
  'Cliquez pour rappeler un compagnon débloqué': ['Click to recall an unlocked pet', 'Klicken um ein freigeschaltetes Tier zu rufen', 'Haz clic para llamar una mascota desbloqueada'],
  '🏆 Tableau de Score Sport / Jeux': ['🏆 Live Sport / Game Scoreboard', '🏆 Live-Anzeigetafel', '🏆 Marcador Deportivo / Juegos'],
  'Affiche le score en direct sur votre matrice LED (baby-foot, ping-pong, fléchettes…).': ['Displays live score on your LED matrix (foosball, ping-pong, darts…).', 'Zeigt Live-Punkte auf der LED-Matrix (Kicker, Tischtennis, Darts…).', 'Muestra el marcador en vivo en tu matriz LED (futbolín, ping-pong…).'],
  'Équipe A': ['Team A', 'Team A', 'Equipo A'],
  'Équipe B': ['Team B', 'Team B', 'Equipo B'],
  '🎹 Mini Launchpad Visuel (Pads DJ)': ['🎹 Visual DJ Launchpad', '🎹 Visuelles DJ-Launchpad', '🎹 Launchpad DJ Visual'],
  'Tapez sur les pads pour envoyer des ondes, lasers et flashs en direct sur vos LEDs !': ['Tap the pads to fire ripples, lasers and flashes live onto your LEDs!', 'Tippe auf die Pads für Wellen, Laser und Blitze live auf den LEDs!', 'Pulsa los pads para lanzar ondas, láseres y destellos en tus LEDs!'],

  // Pro Color Calibration & Camera Auto-Mapping
  '🎯 Calibrer': ['🎯 Calibrate', '🎯 Kalibrieren', '🎯 Calibrar'],
  '🎨 Balance des Couleurs en Direct': ['🎨 Live Color Balance', '🎨 Live-Farbbalance', '🎨 Balance de Color en Vivo'],
  '🎨 Mire': ['🎨 Bars', '🎨 Muster', '🎨 Barras'],
  '⬜ Blanc': ['⬜ White', '⬜ Weiß', '⬜ Blanco'],
  '🔘 Gris 50%': ['🔘 Gray 50%', '🔘 Grau 50%', '🔘 Gris 50%'],
  '↺ Défaut': ['↺ Reset', '↺ Standard', '↺ Reiniciar'],
  'Rouge (R)': ['Red (R)', 'Rot (R)', 'Rojo (R)'],
  'Vert (G)': ['Green (G)', 'Grün (G)', 'Verde (G)'],
  'Bleu (B)': ['Blue (B)', 'Blau (B)', 'Azul (B)'],
  'Température (Chaud ↔ Froid)': ['Color Temp (Warm ↔ Cool)', 'Farbtemperatur (Warm ↔ Kalt)', 'Temperatura (Cálido ↔ Frío)'],
  'Gamma (1.0 recommandé si Gamma WLED actif)': ['Gamma (1.0 recommended if WLED Gamma is on)', 'Gamma (1.0 empfohlen wenn WLED-Gamma aktiv)', 'Gamma (1.0 recomendado si Gamma WLED activo)'],
  '📷 Auto-Calibration par Caméra Smartphone': ['📷 Smartphone Camera Auto-Calibration', '📷 Smartphone-Kamera Auto-Kalibrierung', '📷 Auto-Calibración por Cámara Móvil'],
  '📷 Activer Caméra': ['📷 Enable Camera', '📷 Kamera starten', '📷 Activar Cámara'],
  '🎨 1. Auto-Ordre RGB/GRB (3 flashes)': ['🎨 1. Auto RGB/GRB Order (3 flashes)', '🎨 1. Auto RGB/GRB (3 Blitze)', '🎨 1. Auto Orden RGB/GRB (3 flashes)'],
  '🧭 2. Auto-Orientation & Serpentin (4 flashes)': ['🧭 2. Auto Orientation & Serpentine (4 flashes)', '🧭 2. Auto Ausrichtung & Serpentine (4 Blitze)', '🧭 2. Auto Orientación y Serpentín (4 flashes)'],
  '✨ 3. Auto-Mapping Complet Code Binaire (3s)': ['✨ 3. Full Binary Gray-Code Mapping (3s)', '✨ 3. Voll-Mapping Gray-Code (3s)', '✨ 3. Mapeo Completo Código Binario (3s)'],
  '✨ Formes CustomMap 1-clic (Sans caméra • glissez un point sur le canvas pour ajuster)': [
    '✨ 1-Click CustomMap Shapes (No camera • drag any dot on canvas to fine-tune)',
    '✨ 1-Klick CustomMap-Formen (Ohne Kamera • Punkt zum Anpassen ziehen)',
    '✨ Formas CustomMap 1-clic (Sin cámara • arrastra un punto para ajustar)',
  ],
  '🎄 Sapin': ['🎄 Tree', '🎄 Baum', '🎄 Árbol'],
  '⭕ Cercle': ['⭕ Circle', '⭕ Kreis', '⭕ Círculo'],
  '🌀 Spirale': ['🌀 Spiral', '🌀 Spirale', '🌀 Espiral'],
  '📺 Contour TV': ['📺 TV Outline', '📺 TV-Rahmen', '📺 Borde TV'],
  '💎 Losange 45°': ['💎 45° Diamond', '💎 45° Raute', '💎 Rombo 45°'],

  // Breathing, Sleep Timer, Board Game Night, Wall Remote, C++ Export
  '🧘 Cohérence Cardiaque (Respiration Guidée)': ['🧘 Guided Breathing (Cardiac Coherence)', '🧘 Geführte Atmung (Entspannung)', '🧘 Respiración Guiada (Coherencia)'],
  'Un halo apaisant qui gonfle (inspirer 5 s) et se rétracte (expirer 5 s) pour se détendre.': ['A soothing halo expanding (5s inhale) and contracting (5s exhale) to relax.', 'Ein beruhigender Lichtkreis zum Ein- und Ausatmen (5s / 5s).', 'Un halo relajante que se expande (5s) y contrae (5s) para relajarse.'],
  '🧘 Lancer': ['🧘 Start', '🧘 Starten', '🧘 Iniciar'],
  '😴 Sleep Timer (Extinction Progressive)': ['😴 Sleep Timer (Gentle Fade-Out)', '😴 Sleep-Timer (Sanftes Ausblenden)', '😴 Temporizador Sueño (Apagado Suave)'],
  "Baisse doucement la luminosité jusqu'à 0 % puis éteint automatiquement les LEDs.": ['Gently dims brightness to 0% then automatically turns LEDs off.', 'Dimmt die Helligkeit sanft auf 0 % und schaltet die LEDs aus.', 'Reduce suavemente el brillo al 0 % y apaga los LEDs automáticamente.'],
  '🎲 Soirée Jeux de Société (Dé 1–6 & Pile ou Face)': ['🎲 Board Game Night (Dice 1–6 & Coin Flip)', '🎲 Spieleabend (Würfel 1–6 & Münzwurf)', '🎲 Noche de Juegos (Dado 1–6 y Moneda)'],
  '🎲 Lancer le Dé': ['🎲 Roll Dice', '🎲 Würfeln', '🎲 Tirar Dado'],
  '🪙 Pile ou Face': ['🪙 Flip Coin', '🪙 Münzwurf', '🪙 Cara o Cruz'],
  '📱 Télécommande Murale (/remote)': ['📱 Wall Remote (/remote)', '📱 Wand-Fernbedienung (/remote)', '📱 Control de Pared (/remote)'],

  // Spatial 360° Effects, Tree Star, AR Photo, Angle/Zoom, xLights .xmodel
  'Vortex 360°': ['360° Vortex', '360° Strudel', 'Vórtice 360°'],
  'Radar 360°': ['360° Radar', '360° Radar', 'Radar 360°'],
  'Neige Spatiale': ['Spatial Snow', 'Raum-Schnee', 'Nieve Espacial'],
  '⭐ Étoile dorée au sommet (Multi-Zones Sapin)': ['⭐ Golden Tree-Top Star (Multi-Zone Tree)', '⭐ Goldener Baumspitzen-Stern (Multi-Zone)', '⭐ Estrella dorada en la punta (Árbol Multi-Zona)'],
  '📸 Photo AR': ['📸 AR Photo', '📸 AR-Foto', '📸 Foto AR'],
  '🖼️ Fond': ['🖼️ BG', '🖼️ Bild', '🖼️ Fondo'],
  '🧭 Angle CustomMap': ['🧭 CustomMap Angle', '🧭 CustomMap Winkel', '🧭 Ángulo CustomMap'],
  '🔍 Zoom CustomMap': ['🔍 CustomMap Zoom', '🔍 CustomMap Zoom', '🔍 Zoom CustomMap'],
  '📤 Export xLights (.xmodel)': ['📤 Export xLights (.xmodel)', '📤 xLights Export (.xmodel)', '📤 Exportar xLights (.xmodel)'],
  '📥 Import .xmodel / JSON': ['📥 Import .xmodel / JSON', '📥 .xmodel / JSON Import', '📥 Importar .xmodel / JSON'],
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
      if (el.children.length > 0) return;
      const orig = el.dataset.origFr !== undefined ? el.dataset.origFr : el.textContent.trim().replace(/\s+/g, ' ');
      if (!orig) return;
      if (el.dataset.origFr === undefined && PHRASES[orig]) {
        el.dataset.origFr = orig;
      }
      if (el.dataset.origFr) {
        el.textContent = this.translatePhrase(el.dataset.origFr);
      }
    });

    // 3. Direct text nodes inside mixed elements (e.g., <label>📥 Restaurer Backup <input/></label>, <li>, <p>)
    document.querySelectorAll('label, li, p, span, div').forEach((el) => {
      if (el.hasAttribute('data-i18n') || el.children.length === 0) return;
      el.childNodes.forEach((node) => {
        if (node.nodeType !== Node.TEXT_NODE) return;
        const orig = node._origFr !== undefined ? node._origFr : node.nodeValue.trim().replace(/\s+/g, ' ');
        if (!orig) return;
        if (node._origFr === undefined && PHRASES[orig]) {
          node._origFr = orig;
        }
        if (node._origFr) {
          const lead = /^\s/.test(node.nodeValue) ? ' ' : '';
          const trail = /\s$/.test(node.nodeValue) ? ' ' : '';
          node.nodeValue = lead + this.translatePhrase(node._origFr) + trail;
        }
      });
    });

    // 4. Input & textarea placeholders
    document.querySelectorAll('input[placeholder], textarea[placeholder]').forEach((el) => {
      const orig = el.dataset.origPhFr !== undefined ? el.dataset.origPhFr : el.placeholder.trim();
      if (!orig) return;
      if (el.dataset.origPhFr === undefined && PHRASES[orig]) {
        el.dataset.origPhFr = orig;
      }
      if (el.dataset.origPhFr) {
        el.placeholder = this.translatePhrase(el.dataset.origPhFr);
      }
    });

    document.querySelectorAll('.lang-select').forEach((sel) => {
      sel.value = this.lang;
    });
  }
}

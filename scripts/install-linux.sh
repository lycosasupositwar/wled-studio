#!/usr/bin/env bash
set -euo pipefail

# Installe WLED Studio nativement sur Linux avec un service systemd.
INSTALL_BIN="/usr/local/bin/wledsync"
DATA_DIR="/var/lib/wled-studio"
SERVICE_FILE="/etc/systemd/system/wled-studio.service"
PORT="${PORT:-8090}"

echo "=== Installation de WLED Studio (Linux natif) ==="

if ! command -v go >/dev/null 2>&1; then
  echo "Erreur: Go (>= 1.23) est requis pour compiler le binaire."
  echo "Installez Go ou utilisez Docker: docker compose up -d"
  exit 1
fi

echo "[1/3] Compilation du binaire statique..."
CGO_ENABLED=0 go build -trimpath -ldflags="-s -w" -o /tmp/wledsync ./cmd/wledsync

echo "[2/3] Installation dans ${INSTALL_BIN}..."
sudo install -m 0755 /tmp/wledsync "${INSTALL_BIN}"
rm -f /tmp/wledsync
sudo mkdir -p "${DATA_DIR}"

echo "[3/3] Création du service systemd (${SERVICE_FILE})..."
sudo tee "${SERVICE_FILE}" >/dev/null <<EOF
[Unit]
Description=WLED Studio - LED Matrix Live & Animation Controller
After=network-online.target
Wants=network-online.target

[Service]
Type=simple
ExecStart=${INSTALL_BIN} -addr :${PORT} -data ${DATA_DIR}
Restart=always
RestartSec=3
NoNewPrivileges=true

[Install]
WantedBy=multi-user.target
EOF

sudo systemctl daemon-reload
sudo systemctl enable --now wled-studio.service

echo ""
echo "WLED Studio est actif !"
echo "Accès web : http://$(hostname -I | awk '{print $1}'):${PORT}"
echo "Logs      : sudo journalctl -u wled-studio -f"

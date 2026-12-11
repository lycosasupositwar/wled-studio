# Home Assistant Add-on Dockerfile (multi-stage -> scratch ~8 MB)
# Remplacez REPO_URL par l'URL de votre dépôt GitHub si vous construisez localement sur HAOS.
ARG BUILD_FROM=golang:1.27-alpine

FROM golang:1.27-alpine AS builder
ARG BUILD_ARCH
ARG TARGETARCH
ARG REPO_URL=https://github.com/lycosasupositwar/wled-studio.git
ARG REPO_BRANCH=main

RUN apk add --no-cache git ca-certificates
WORKDIR /src
RUN git clone --depth 1 --branch "${REPO_BRANCH}" "${REPO_URL}" .

RUN ARCH="${BUILD_ARCH:-$TARGETARCH}"; \
    GOARM_VAL=""; \
    case "$ARCH" in \
      amd64)   GOARCH_VAL="amd64" ;; \
      aarch64|arm64) GOARCH_VAL="arm64" ;; \
      armv7)   GOARCH_VAL="arm"; GOARM_VAL="7" ;; \
      armhf|arm) GOARCH_VAL="arm"; GOARM_VAL="6" ;; \
      *)       GOARCH_VAL="$(go env GOARCH)" ;; \
    esac; \
    CGO_ENABLED=0 GOOS=linux GOARCH="${GOARCH_VAL}" GOARM="${GOARM_VAL}" \
    go build -trimpath -ldflags="-s -w" -o /out/wledsync ./cmd/wledsync \
    && mkdir -p /out/data

FROM scratch
LABEL io.hass.name="WLED Studio" \
      io.hass.description="Ultra-lightweight WLED Matrix Live & Pixel Art Studio" \
      io.hass.type="addon"

COPY --from=builder /etc/ssl/certs/ca-certificates.crt /etc/ssl/certs/
COPY --from=builder /out/wledsync /wledsync
COPY --from=builder /out/data /data

ENV PORT=8090 \
    HTTPS_PORT=8443 \
    DATA_DIR=/data

EXPOSE 8090 8443
ENTRYPOINT ["/wledsync"]

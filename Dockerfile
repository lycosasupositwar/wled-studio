# Stage 1: Build static Go binary (zero external dependencies)
FROM golang:1.27-alpine AS builder

WORKDIR /src
COPY go.mod ./
COPY cmd ./cmd
COPY internal ./internal
COPY web ./web

ARG TARGETOS=linux
ARG TARGETARCH=amd64

RUN apk add --no-cache ca-certificates \
    && CGO_ENABLED=0 GOOS=${TARGETOS} GOARCH=${TARGETARCH} GOMAXPROCS=2 GOGC=50 \
    go build -p 2 -trimpath -ldflags="-s -w" -o /out/wledsync ./cmd/wledsync \
    && mkdir -p /out/data

# Stage 2: Ultra-lightweight scratch image (~8.5 MB total)
FROM scratch

LABEL org.opencontainers.image.title="WLED Studio" \
      org.opencontainers.image.description="Ultra-lightweight WLED Matrix Video, Pixel Art & Live Controller (DDP, Art-Net, E1.31)"

COPY --from=builder /etc/ssl/certs/ca-certificates.crt /etc/ssl/certs/
COPY --from=builder /out/wledsync /wledsync
COPY --from=builder --chown=65532:65532 /out/data /data

ENV PORT=8090 \
    HTTPS_PORT=8443 \
    DATA_DIR=/data \
    GOMEMLIMIT=192MiB

EXPOSE 8090 8443

USER 65532:65532
ENTRYPOINT ["/wledsync"]

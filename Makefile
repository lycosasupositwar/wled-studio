APP := wledsync
LDFLAGS := -s -w

.PHONY: run build linux-amd64 linux-arm64 docker docker-size clean

run:
	go run ./cmd/wledsync -addr :8090 -data ./data

build:
	CGO_ENABLED=0 go build -trimpath -ldflags="$(LDFLAGS)" -o dist/$(APP) ./cmd/wledsync

linux-amd64:
	CGO_ENABLED=0 GOOS=linux GOARCH=amd64 go build -trimpath -ldflags="$(LDFLAGS)" -o dist/$(APP)-linux-amd64 ./cmd/wledsync

linux-arm64:
	CGO_ENABLED=0 GOOS=linux GOARCH=arm64 go build -trimpath -ldflags="$(LDFLAGS)" -o dist/$(APP)-linux-arm64 ./cmd/wledsync

docker:
	docker build -t wled-studio:latest .
	docker images wled-studio:latest --format "Image: {{.Repository}}:{{.Tag}} | Taille: {{.Size}}"

clean:
	rm -rf dist

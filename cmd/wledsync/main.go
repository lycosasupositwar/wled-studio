package main

import (
	"context"
	"encoding/json"
	"flag"
	"fmt"
	"log"
	"net"
	"net/http"
	"os"
	"os/signal"
	"path/filepath"
	"strconv"
	"strings"
	"syscall"
	"time"

	"wledsync/internal/config"
	"wledsync/internal/engine"
	"wledsync/internal/protocol"
	"wledsync/internal/server"
	"wledsync/internal/wled"
	"wledsync/web"
)

const appVersion = "1.0.0"

func main() {
	defaultData := "./data"
	if d := os.Getenv("DATA_DIR"); d != "" {
		defaultData = d
	}

	defaultAddr := ":8090"
	if p := os.Getenv("PORT"); p != "" {
		if !strings.HasPrefix(p, ":") {
			p = ":" + p
		}
		defaultAddr = p
	}
	// Support Home Assistant Add-on /data/options.json port override
	if raw, err := os.ReadFile(filepath.Join(defaultData, "options.json")); err == nil {
		var haOpts struct {
			Port int `json:"port"`
		}
		if json.Unmarshal(raw, &haOpts) == nil && haOpts.Port > 0 && haOpts.Port <= 65535 {
			defaultAddr = ":" + strconv.Itoa(haOpts.Port)
		}
	}

	addr := flag.String("addr", defaultAddr, "HTTP listen address (e.g. :8090)")
	dataDir := flag.String("data", defaultData, "Directory for persistent config.json")
	showVer := flag.Bool("version", false, "Print version and exit")
	flag.Parse()

	if *showVer {
		fmt.Printf("WLED Studio v%s\n", appVersion)
		return
	}

	store, err := config.NewStore(*dataDir)
	if err != nil {
		log.Fatalf("failed to initialize config store: %v", err)
	}

	animStore, err := config.NewAnimationStore(*dataDir)
	if err != nil {
		log.Fatalf("failed to initialize animation store: %v", err)
	}

	dispatcher, err := protocol.NewDispatcher()
	if err != nil {
		log.Fatalf("failed to open UDP socket: %v", err)
	}
	defer dispatcher.Close()

	audioSync := wled.NewAudioSyncReceiver()
	defer audioSync.Close()

	mgr := engine.NewManager(store, dispatcher, audioSync)
	defer mgr.StopAll()
	mgr.StartScheduler(animStore)

	wledClient := wled.NewClient()

	_, port, err := net.SplitHostPort(*addr)
	if err != nil || port == "" {
		port = "8090"
	}

	srv := server.New(store, animStore, dispatcher, mgr, wledClient, audioSync, web.Assets, port, appVersion)
	httpServer := &http.Server{
		Addr:              *addr,
		Handler:           srv.Handler(),
		ReadHeaderTimeout: 10 * time.Second,
	}

	go func() {
		log.Printf("WLED Studio v%s démarré sur http://0.0.0.0:%s", appVersion, port)
		for _, ip := range wled.LocalIPs() {
			log.Printf("  → Accès réseau / Mobile PWA : http://%s:%s", ip, port)
		}
		if err := httpServer.ListenAndServe(); err != nil && err != http.ErrServerClosed {
			log.Fatalf("HTTP server error: %v", err)
		}
	}()

	quit := make(chan os.Signal, 1)
	signal.Notify(quit, syscall.SIGINT, syscall.SIGTERM)
	<-quit

	log.Println("Arrêt de WLED Studio...")
	mgr.StopAll()
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	_ = httpServer.Shutdown(ctx)
}

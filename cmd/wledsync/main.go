package main

import (
	"context"
	"encoding/json"
	"flag"
	"fmt"
	"io"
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
	"wledsync/internal/mqtt"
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

	defaultTLSAddr := ":8443"
	if tp := os.Getenv("HTTPS_PORT"); tp != "" {
		if tp == "0" || strings.EqualFold(tp, "off") {
			defaultTLSAddr = ""
		} else {
			if !strings.HasPrefix(tp, ":") {
				tp = ":" + tp
			}
			defaultTLSAddr = tp
		}
	}

	addr := flag.String("addr", defaultAddr, "HTTP listen address (e.g. :8090)")
	tlsAddr := flag.String("tls-addr", defaultTLSAddr, "Optional HTTPS listen address for LAN camera/mic (e.g. :8443, empty to disable)")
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
	mgr.StartUptimeMonitor()

	mqttClient := mqtt.NewClient(store, animStore, mgr, dispatcher)
	mqttClient.Start()
	defer mqttClient.Stop()

	wledClient := wled.NewClient()

	_, port, err := net.SplitHostPort(*addr)
	if err != nil || port == "" {
		port = "8090"
	}
	httpsPort := ""
	if *tlsAddr != "" {
		if _, hp, err := net.SplitHostPort(*tlsAddr); err == nil && hp != "" {
			httpsPort = hp
		}
	}

	srv := server.New(store, animStore, dispatcher, mgr, wledClient, audioSync, web.Assets, port, httpsPort, appVersion)
	srv.SetMQTTClient(mqttClient)
	httpServer := &http.Server{
		Addr:              *addr,
		Handler:           srv.Handler(),
		ReadHeaderTimeout: 10 * time.Second,
	}

	var httpsServer *http.Server
	if *tlsAddr != "" {
		if certFile, keyFile, err := server.EnsureSelfSignedCert(*dataDir); err == nil {
			httpsServer = &http.Server{
				Addr:              *tlsAddr,
				Handler:           srv.Handler(),
				ReadHeaderTimeout: 10 * time.Second,
				ErrorLog:          log.New(io.Discard, "", 0),
			}
			go func() {
				log.Printf("WLED Studio HTTPS (Caméra/Micro LAN) sur https://0.0.0.0:%s", httpsPort)
				if err := httpsServer.ListenAndServeTLS(certFile, keyFile); err != nil && err != http.ErrServerClosed {
					log.Printf("HTTPS server warning: %v", err)
				}
			}()
		} else {
			log.Printf("HTTPS auto-cert ignoré: %v", err)
		}
	}

	go func() {
		log.Printf("WLED Studio v%s démarré sur http://0.0.0.0:%s", appVersion, port)
		for _, ip := range wled.LocalIPs() {
			log.Printf("  → Accès réseau / Mobile PWA : http://%s:%s", ip, port)
			if httpsPort != "" {
				log.Printf("  → Accès HTTPS (Caméra/Micro): https://%s:%s", ip, httpsPort)
			}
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
	if httpsServer != nil {
		_ = httpsServer.Shutdown(ctx)
	}
}

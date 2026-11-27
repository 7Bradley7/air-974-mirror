// Room relay server — Go (coder/websocket). Same protocol in every language.
package main

import (
	"context"
	"encoding/json"
	"fmt"
	"log"
	"math/rand"
	"net/http"
	"os"
	"strings"
	"sync"

	"github.com/coder/websocket"
)

const maxPlayers = 8

type msg struct {
	Type   string `json:"type"`
	Code   string `json:"code,omitempty"`
	Name   string `json:"name,omitempty"`
	Button string `json:"button,omitempty"`
}

type client struct {
	conn *websocket.Conn
	out  chan []byte
	room string
	name string
}

type room struct {
	console *client
	players map[string]*client
}

var (
	mu    sync.Mutex
	rooms = map[string]*room{}
)

func (c *client) send(v any) {
	if c == nil {
		return
	}
	b, _ := json.Marshal(v)
	select {
	case c.out <- b:
	default: // slow client: drop rather than block the sender
	}
}

func newCode() string {
	const chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789"
	for {
		var sb strings.Builder
		for i := 0; i < 6; i++ {
			sb.WriteByte(chars[rand.Intn(len(chars))])
		}
		if _, taken := rooms[sb.String()]; !taken {
			return sb.String()
		}
	}
}

func handle(c *client, m msg) {
	mu.Lock()
	defer mu.Unlock()
	switch m.Type {
	case "create":
		code := newCode()
		rooms[code] = &room{console: c, players: map[string]*client{}}
		c.room = code
		c.send(map[string]string{"type": "created", "code": code})
	case "join":
		r, ok := rooms[m.Code]
		if !ok {
			c.send(map[string]string{"type": "error", "reason": "unknown-room"})
			return
		}
		if len(r.players) >= maxPlayers {
			c.send(map[string]string{"type": "error", "reason": "room-full"})
			return
		}
		r.players[m.Name] = c
		c.room, c.name = m.Code, m.Name
		c.send(map[string]string{"type": "joined"})
		r.console.send(map[string]any{"type": "player-joined", "name": m.Name, "count": len(r.players)})
	case "input":
		if r, ok := rooms[c.room]; ok {
			r.console.send(map[string]string{"type": "input", "name": c.name, "button": m.Button})
		}
	case "vibrate":
		if r, ok := rooms[c.room]; ok {
			r.players[m.Name].send(map[string]string{"type": "vibrate"})
		}
	}
}

func leave(c *client) {
	mu.Lock()
	defer mu.Unlock()
	r, ok := rooms[c.room]
	if !ok {
		return
	}
	if r.console == c {
		delete(rooms, c.room)
	} else if c.name != "" {
		delete(r.players, c.name)
	}
}

func serveWS(w http.ResponseWriter, req *http.Request) {
	conn, err := websocket.Accept(w, req, nil)
	if err != nil {
		return
	}
	conn.SetReadLimit(4096)
	ctx, cancel := context.WithCancel(req.Context())
	defer cancel()
	c := &client{conn: conn, out: make(chan []byte, 256)}
	go func() { // single writer goroutine per connection
		for {
			select {
			case b := <-c.out:
				if conn.Write(ctx, websocket.MessageText, b) != nil {
					cancel()
					return
				}
			case <-ctx.Done():
				return
			}
		}
	}()
	defer leave(c)
	for {
		_, data, err := conn.Read(ctx)
		if err != nil {
			return
		}
		var m msg
		if json.Unmarshal(data, &m) != nil {
			c.send(map[string]string{"type": "error", "reason": "bad-message"})
			continue
		}
		handle(c, m)
	}
}

func main() {
	port := os.Getenv("PORT")
	if port == "" {
		port = "3000"
	}
	http.HandleFunc("/health", func(w http.ResponseWriter, _ *http.Request) { fmt.Fprint(w, "ok") })
	http.HandleFunc("/", serveWS)
	log.Printf("go listening on :%s", port)
	log.Fatal(http.ListenAndServe(":"+port, nil))
}

# Icecast streaming

Tento priečinok spustí **Icecast2** server a **encoder**, ktorý berie program z produkčného API a vysiela ho na mount `/live`.

## Architektúra

```text
Webové Rádio (Vercel)          VPS / Docker u vás
┌─────────────────────┐        ┌──────────────────────────┐
│ Stream štúdio (UI)  │        │  encoder.mjs + ffmpeg    │
│  → Blob state       │◄─poll──│  GET /api/stream?encoder │
│  → reklamy, hlášky  │        │         │                │
└─────────────────────┘        │         ▼                │
         │                       │  Icecast :8000 /live    │
         │ STREAM_MOUNT_URL      └──────────────────────────┘
         └──────────────────────────────────► /listen (HTML5)
```

## 1. Premenné na Verceli

| Premenná | Popis |
|----------|--------|
| `STREAM_ENCODER_SECRET` | Náhodný reťazec (token pre encoder), napr. `openssl rand -hex 24` |
| `STREAM_MOUNT_URL` | Verejná URL mountu, napr. `http://123.45.67.89:8000/live` |

Po pridaní urobte **Redeploy**.

## 2. Spustenie Icecast + encoder (Docker)

```bash
cd streaming
cp .env.example .env
# Upravte STREAM_ENCODER_URL s rovnakým tokenom ako STREAM_ENCODER_SECRET na Verceli

docker compose up -d
```

Posluch:

- **Icecast:** http://localhost:8000/live (alebo IP servera)
- **Web prehrávač:** https://webove-radio.vercel.app/listen (ak je nastavený `STREAM_MOUNT_URL`)

## 3. Encoder bez Dockeru (VPS)

```bash
# Debian/Ubuntu
sudo apt install ffmpeg

export STREAM_ENCODER_URL="https://webove-radio.vercel.app/api/stream?mode=encoder&token=TAJOMSTVO"
export ICECAST_URL="icecast://source:hackme@127.0.0.1:8000/live"
node streaming/encoder.mjs
```

Odporúčame **systemd** službu alebo `pm2` pre encoder.

## 4. Firewall

Otvorte port **8000** (alebo 443 ak dáte Icecast za nginx reverse proxy s TLS).

## 5. Overenie

1. V aplikácii **Stream** → spustite playlist  
2. Encoder log: `docker compose logs -f encoder`  
3. Prehrávač: VLC → Otvoriť sieť → `http://IP:8000/live`

## API pre encoder

`GET /api/stream?mode=encoder&token=STREAM_ENCODER_SECRET`

```json
{
  "status": "live",
  "elapsedSec": 12.3,
  "track": {
    "id": "...",
    "url": "https://...mp3",
    "title": "...",
    "artist": "...",
    "kind": "music"
  }
}
```

Personál: `GET /api/stream?mode=setup` (s prihlásením) — stav Icecast konfigurácie.

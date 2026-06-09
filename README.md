# Webové Rádio

Webové rozhranie pre tablet — klient si vyberá playlist a prehráva hudbu v prehliadači.

## Spustenie

```bash
npm install
npm run dev
```

Otvorte na tablete adresu z terminálu (napr. `http://192.168.x.x:5173`). Vite beží s `--host`, takže je dostupné v lokálnej sieti.

Produkčná verzia:

```bash
npm run build
npm run preview
```

## Vlastná hudba

1. Skopírujte MP3 súbory do `public/music/` (napr. `public/music/moja-skladba.mp3`).
2. Upravte `public/playlists.json` — pridajte playlist alebo skladbu s URL cestou:

```json
{
  "id": "vlastne-1",
  "title": "Moja skladba",
  "artist": "Interpret",
  "duration": "4:20",
  "url": "/music/moja-skladba.mp3"
}
```

Demo skladby používajú externé ukážkové MP3 (SoundHelix). Pre prevádzku nahraďte vlastnými súbormi.

## Tablet

- Responzívne rozloženie (playlisty vľavo na väčšom displeji, horizontálne karty na mobile/tablete).
- Veľké dotykové ovládacie prvky.
- `viewport-fit=cover` a safe-area pre iPad s notchom.

## Prihlásenie e-mailom

Pri štarte sa zobrazí **prihlasovacia obrazovka** (e-mail + heslo). Heslá nie sú v `users.json` — ukladajú sa bezpečne na Verceli.

### Nastavenie na Vercel (povinné pre produkciu)

V projekte **Settings → Environment Variables** pridajte:

| Premenná | Popis |
|----------|--------|
| `AUTH_SECRET` | Náhodný reťazec (min. 32 znakov), napr. `openssl rand -base64 32` |
| `RADIO_AUTH_USERS` | JSON pole účtov (jeden riadok), pozri `radio-auth.users.example.json` |

Príklad `RADIO_AUTH_USERS`:

```json
[{"userId":"recepcia","email":"recepcia@firma.sk","password":"vase-heslo"},{"userId":"admin","email":"admin@firma.sk","password":"vase-heslo"}]
```

`userId` musí zodpovedať `id` v `public/users.json`.

Lokálne s API: `npm run dev:full` (vyžaduje Vercel CLI a `.env.local` s rovnakými premennými).

## Spotify Premium (voliteľné)

Na úvodnej obrazovke je primárne tlačidlo **Prihlásiť sa cez Spotify** (Premium). Po OAuth sa vrátite na webrádio s automatickou reláciou a záložkou **Spotify**. Personál (recepcia / admin) môže stále použiť e-mail a heslo z `RADIO_AUTH_USERS`.

Ak sa Spotify e-mail zhoduje s účtom v `RADIO_AUTH_USERS`, prihlásenie sa prepojí s existujúcim profilom v `users.json`. Inak sa vytvorí dynamický profil `spotify-…` (uložený v Blob).

Záložka **Spotify** umožní prehrávanie playlistov priamo na stránke webrádia. Počas počúvania sa **hlášky a reklamy** vložia automaticky — Spotify sa na chvíľu pozastaví, prehrá sa break a pokračuje.

### Nastavenie (Spotify Developer + Vercel)

1. Vytvorte app na [Spotify Developer Dashboard](https://developer.spotify.com/dashboard).
2. **Redirect URI** (presne): `https://webove-radio.vercel.app/api/spotify-callback`  
   (lokálne cez `vercel dev`: `http://localhost:3000/api/spotify-callback`)
3. Na Vercel pridajte:

| Premenná | Popis |
|----------|--------|
| `SPOTIFY_CLIENT_ID` | Client ID z dashboardu |
| `SPOTIFY_CLIENT_SECRET` | Client Secret |
| `SPOTIFY_APP_URL` | `https://webove-radio.vercel.app` (kam sa vráti po OAuth) |
| `SPOTIFY_REDIRECT_URI` | voliteľné, ak sa líši od predvolenej URL |

**Poznámka:** Spotify obsah nie je určený na verejné vysielanie (Icecast) ani na nahradenie SOZA licencií — ide o osobné počúvanie v appke s vloženými breakmi.

## Profily používateľov (`public/users.json`)

- vlastnú farbu a avatar
- rolu (`client`, `staff`, `admin`)
- povolené playlisty a kampane
- uložené preferencie v prehliadači

Tlačidlo **Odhlásiť** ukončí reláciu.

## Kampane (vlastné spoty)

Záložka **Kampane** prehráva vaše reklamné a promo audio.

1. Nahrajte MP3 do `public/campaigns/` (napr. `uvodna-kampan.mp3`)
2. Upravte `public/campaigns.json`:

```json
{
  "id": "moja-kampan",
  "title": "Názov kampane",
  "client": "Značka / klient",
  "description": "Krátky popis",
  "duration": "0:30",
  "url": "/campaigns/moja-kampan.mp3",
  "active": true
}
```

3. V `users.json` nastavte `campaignIds`:
   - `null` — všetky kampane (personál, admin)
   - `["moja-kampan"]` — len vybrané
   - `[]` — žiadne (hosť bez kampaní)

**Prehrať všetky** pustí kampane za sebou. Po skončení jednej sa automaticky spustí ďalšia.

Ukážková kampaň `demo-spot` funguje hneď; ostatné nahraďte vlastnými súbormi.

## Časovanie kampaní

V `public/campaigns.json` nastavte `schedule` pre každú kampaň:

```json
"schedule": {
  "days": [1, 2, 3, 4, 5],
  "startTime": "09:00",
  "endTime": "18:00"
}
```

- `days`: 1 = pondelok … 7 = nedeľa (vynechané = každý deň)
- `startTime` / `endTime`: formát `HH:mm` (aj cez polnoc, napr. `22:00`–`06:00`)
- `timezone`: napr. `Europe/Bratislava`
- `autoPlay.playsPerHour`: koľkokrát za hodinu pustiť kampaň (napr. `2` = každých 30 min)
- `autoPlay`: zapínate v aplikácii; frekvenciu môžete zmeniť priamo na tablete

Bez `schedule` je kampaň aktívna celý deň. Personál a admin môžu prehrať kampaň aj mimo času.

## Sieť prevádzok a playerov

Pre viac prevádzok: import CSV, mapa stavu, párovanie tabletov a proof-of-play pre kampane.

Podrobnosti: [`docs/NETWORK.md`](docs/NETWORK.md), ukážkový CSV: [`docs/examples/venues.example.csv`](docs/examples/venues.example.csv).

```bash
npm run import:venues -- docs/examples/venues.example.csv
# vyžaduje AUTH_TOKEN a API_BASE (pozri docs/NETWORK.md)
```

Licencie hudby a odporúčaný hardware pri 100+ prevádzkach: [`docs/LICENSING_HARDWARE.md`](docs/LICENSING_HARDWARE.md).

## Licencie a zmluvy (Compliance hub)

Záložka **Licencie** vedie prevádzku krok za krokom:

1. **Prevádzka** — typ (obchod, hotel, podujatie, webové rádio), mesto, reprodukovaná hudba, online stream
2. **Existujúce licencie** — SOZA, SLOVGRAM, spoločná zmluva alebo žiadna
3. **Prehľad požiadaviek** — automaticky navrhnuté zmluvy (SOZA online, SLOVGRAM, spoločná správa…)
4. **Zmluvy** — referencia, **upload PDF**, potvrdenie podpisu, odoslanie profilu
5. **Playlist report** — automatický záznam prehraných skladieb, export CSV pre SOZA

**Vysielanie hudby** je povolené až po dokončení povinných zmlúv (admin má vždy prístup).

### Produkcia na Verceli (perzistentné úložisko)

Lokálne sa používa priečinok `data/`. Na Verceli pridaj **Blob store** a premennú:

| Premenná | Popis |
|----------|--------|
| `BLOB_READ_WRITE_TOKEN` | Automaticky po vytvorení Blob store vo Vercel projekte |

V dashboarde: **Storage → Create → Blob** → prepoj s projektom. API potom ukladá profily, PDF a playlist logy do Blob namiesto do `data/`.

Ostatné premenné (`AUTH_SECRET`, `RADIO_AUTH_USERS`, `RADIO_ADMIN_IDS`) ostávajú rovnaké.

### Ukladanie dát

| Čo | Kde |
|----|-----|
| Licenčný profil (fallback) | `localStorage` v prehliadači |
| Licenčný profil (server) | Vercel Blob (produkcia) alebo `data/compliance/` (lokálne) |
| PDF zmluvy (lokálne) | IndexedDB v prehliadači |
| PDF zmluvy (server, produkcia) | Vercel Blob (`contracts/{userId}/{kind}.pdf`) |
| PDF zmluvy (server, lokálne) | `data/contracts/{userId}/{kind}.pdf` |
| Prehraté skladby (server) | Vercel Blob alebo `data/playback/{userId}.json` |

Pre **serverové API** (sync profilov, PDF, playlist log) spustite:

```bash
npm run dev:full
```

Vyžaduje Vercel CLI, `.env.local` s `AUTH_SECRET`, `RADIO_AUTH_USERS` a voliteľne `RADIO_ADMIN_IDS=admin`.

Admin môže **schváliť** alebo **zablokovať** profily cez API aj lokálne kópie.

> Platforma vedie proces a archív — oficiálna licencia sa uzatvára u [SOZA](https://www.soza.sk) a [SLOVGRAM](https://www.slovgram.sk). Texty zmlúv konzultujte s právnikom.

### API endpointy

| Endpoint | Popis |
|----------|--------|
| `GET/PUT /api/compliance` | Licenčný profil (`?all=1` pre admina) |
| `POST/GET /api/compliance-contract` | Upload / stiahnutie PDF zmluvy |
| `GET/POST /api/playback-log` | Záznam a export prehraných skladieb |
| `GET/POST/PATCH /api/announcements` | Diaľkové hlášky (`?mode=due` pre tablety) |

## Diaľkové hlášky

Záložka **Hlášky** (personál a admin):

- nahratie MP3 a **Pustiť teraz** — preruší hudbu na všetkých prihlásených tabletoch
- **Naplánovať** — hláška sa spustí v zadanom čase
- fronta a história v Blob úložisku

Tablety každých 12 s kontrolujú frontu a po prehratí sa vrátia k hudbe.

## Spoločný stream (Fáza B)

**Štúdio** (záložka Stream, personál/admin):

- vyber playlist → **Spustiť stream**
- pauza, pokračovanie, ďalšia skladba, stop
- stav streamu v **Vercel Blob** (`stream/state.json`)

**Poslucháči** — jedna URL pre všetkých:

**https://webove-radio.vercel.app/listen**

Stránka `/listen` synchronizuje prehrávanie každé 3 s (rovnaká skladba, rovnaká pozícia). Po skončení skladby server automaticky posunie frontu.

### Icecast (profesionálny audio výstup)

Vercel nehostuje Icecast — potrebujete **VPS** (Hetzner, DigitalOcean, …) alebo vlastný server.

Kompletný návod: **[streaming/README.md](streaming/README.md)**

**Rýchly postup:**

1. Na Verceli pridajte:
   - `STREAM_ENCODER_SECRET` — náhodný token (`openssl rand -hex 24`)
   - `STREAM_MOUNT_URL` — napr. `http://VASE-IP:8000/live`
2. Redeploy projektu
3. Na serveri:
   ```bash
   cd streaming && cp .env.example .env
   # STREAM_ENCODER_URL s rovnakým tokenom
   docker compose up -d
   ```
4. V aplikácii **Stream** spustite playlist — encoder pošle audio do Icecast

| URL | Pre koho |
|-----|----------|
| `http://IP:8000/live` | VLC, autá, tunery (Icecast) |
| `/listen` | Web prehrávač (sync z API alebo Icecast mount) |

Encoder API: `GET /api/stream?mode=encoder&token=…` · personál: `GET /api/stream?mode=setup`

### Externý Icecast (legacy — len mount URL)

Ak už máte vlastný Icecast bez nášho encoderu, stačí `STREAM_MOUNT_URL` — pozri vyššie.

**Reklamy a hlášky vo streamu:** server vkladá kampane a naplánované hlášky do spoločného programu. V **Stream** zapnite „Automatické reklamy vo streamu“. Urgentné hlášky (**Pustiť teraz**) prerušia hudbu aj na `/listen`.

## Správa spotov (admin kampaní)

Záložka **Spoty** (personál/admin):

1. **Upload MP3** reklamného spotu (max 20 MB)
2. Voliteľný **rozvrh** (dni, hodiny)
3. Spot ide do **Kampaní** na tabletoch aj do **spoločného streamu**

API: `GET/POST/DELETE /api/campaigns` · lokálne audio: `/api/campaign-audio?id=…`

Kampane z marketplace a `campaigns.json` sa zlučujú automaticky.

## Reklamný marketplace (Fáza D)

Záložka **Reklama**:

1. **Inventár slotov** — cena, dni, hodiny, frekvencia prehratí
2. **Rezervácia** — inzerent vyplní údaje, nahraje MP3, vytvorí objednávku
3. **Platba** — **karta cez Stripe** alebo **manuálne** (prevod / faktúra → „Označiť ako zaplatené“)
4. **Schválenie adminom** → spot sa zaradí do **Kampaní** a vysielania

API: `GET/POST/PATCH /api/marketplace` · kampane z bookingov: `?mode=campaigns` · Stripe Checkout: `POST /api/marketplace-checkout` · webhook: `POST /api/stripe-webhook`

### Stripe (platba kartou)

Vo Vercel projekte pridajte:

| Premenná | Popis |
|----------|--------|
| `STRIPE_SECRET_KEY` | Secret key z [Stripe Dashboard](https://dashboard.stripe.com/apikeys) (`sk_test_…` alebo `sk_live_…`) |
| `STRIPE_WEBHOOK_SECRET` | Signing secret z webhook endpointu (`whsec_…`) |

**Webhook v Stripe:**

1. [Developers → Webhooks](https://dashboard.stripe.com/webhooks) → **Add endpoint**
2. URL: `https://webove-radio.vercel.app/api/stripe-webhook`
3. Udalosť: `checkout.session.completed`
4. Skopírujte **Signing secret** do `STRIPE_WEBHOOK_SECRET` na Verceli

Ak `STRIPE_SECRET_KEY` chýba, zobrazí sa len manuálna platba. Po nastavení kľúčov sa v rezerváciách objaví tlačidlo **Zaplatiť kartou**.

Lokálne testovanie webhooku: `stripe listen --forward-to localhost:3000/api/stripe-webhook` (Stripe CLI).

## Knižnica skladieb (Fáza A)

Záložka **Knižnica** (personál/admin):

1. **Upload MP3** — skladby do Vercel Blob (max 20 MB)
2. **Vlastné playlisty** — zostavte mix z nahraných aj demo skladieb
3. Playlisty sa zobrazia v **Hudbe** aj v **Stream** štúdiu (bez úpravy JSON)

API: `GET/POST/DELETE /api/library` · lokálne audio: `/api/library-track?id=…`

Demo playlisty v `public/playlists.json` ostávajú; serverové playlisty ich pri rovnakom `id` prepíšu.

## Prehľad (Dashboard)

Záložka **Prehľad** (personál/admin) — po prihlásení sa otvorí automaticky:

- stav **spoločného streamu** a odkaz na `/listen`
- počty rezervácií v **Reklama** (platba / schválenie)
- **log prehraní** reklám a hlások vo vysielaní

API: `GET /api/dashboard` · log: `broadcast/log.json` v Blob

## Štruktúra

- `public/users.json` — profily používateľov
- `public/campaigns.json` — vaše audio kampane
- `public/campaigns/` — MP3 spoty
- `public/playlists.json` — zoznam playlistov a skladieb (bez rebuildu stačí refresh)
- `src/components/ComplianceHub.tsx` — licenčný sprievodca a zmluvy
- `src/lib/complianceWizard.ts` — logika SOZA / SLOVGRAM požiadaviek
- `api/compliance.ts` — serverové licenčné profily
- `api/compliance-contract.ts` — PDF zmluvy
- `api/playback-log.ts` — log prehraných skladieb
- `data/` — serverové úložisko (gitignored okrem `.gitkeep`)
- `src/components/PlaylistReportPanel.tsx` — export CSV pre SOZA
- `src/lib/playbackLog.ts` — záznam a sync prehrávania
- `src/lib/complianceApi.ts` — klient pre compliance API
- `src/App.tsx` — prehrávač a UI
- `public/music/` — vaše MP3 súbory

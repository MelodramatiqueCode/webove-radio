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

## Používatelia

Pri štarte tablet zobrazí obrazovku **„Kto počúva?“**. Každý profil má:

- vlastnú farbu a avatar
- rolu (`client`, `staff`, `admin`)
- povolené playlisty (`playlistIds`, alebo `null` = všetko)
- uložené preferencie (hlasitosť, posledný playlist) v prehliadači

Upravte `public/users.json`:

```json
{
  "id": "moj-profil",
  "name": "Meno",
  "role": "client",
  "avatar": "🎵",
  "color": "#7c3aed",
  "defaultPlaylistId": "relax",
  "playlistIds": ["relax", "lounge"]
}
```

Tlačidlo **Zmeniť** v hlavičke prepne na iného používateľa.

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

## Štruktúra

- `public/users.json` — profily používateľov
- `public/campaigns.json` — vaše audio kampane
- `public/campaigns/` — MP3 spoty
- `public/playlists.json` — zoznam playlistov a skladieb (bez rebuildu stačí refresh)
- `src/App.tsx` — prehrávač a UI
- `public/music/` — vaše MP3 súbory

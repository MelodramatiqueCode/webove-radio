# Licencie hudby a hardware pre sieť 100+

## Obsah a licencie (jadro prevádzky)

Pri sieťových playeroch musí byť jasné, **čo smiete legálne prehrávať** v každej prevádzke.

| Typ obsahu | Právny základ | V aplikácii |
|------------|---------------|-------------|
| **Hudba na pozadí** | Zmluva SOZA a/alebo SLOVGRAM (podľa typu prevádzky) | Záložka **Licencie** + priradenie účtu k prevádzke v **Sieť** |
| **Demo MP3 (SoundHelix)** | Len vývoj | **Zakázané** na spárovanom sieťovom playeri |
| **Vlastné MP3 / knižnica** | Vaše práva alebo licencia | Povolené po schválení licencií prevádzky |
| **Spotify** | Osobný stream, nie prevádzková licencia | **Skryté / blokované** na sieťovom playeri |
| **Reklamné kampane (spoty)** | Zmluva s inzerentom + práva k nahrávke | Proof-of-play log; obsah zodpovedá klient |

### Postup pre prevádzku

1. Import prevádzky (CSV) v **Sieť**.
2. Admin priradí **licenčný účet** (`licenseUserId`) — používateľ, ktorý v **Licencie** dokončí wizard a zmluvy.
3. Na tablete: párovanie zariadenia → server vráti `contentPolicy`:
   - `musicAllowed` — podľa stavu licencií priradeného účtu
   - `blockDemoMusic` — demo URL sa nezobrazia ani neprehrajú
   - `blockSpotify` — záložka Spotify sa skryje
4. **Playlist report** (existujúci modul) — CSV pre SOZA pri online licencii.

### Kampane vs. hudba

Kampane môžu bežať aj keď hudobná licencia ešte čaká na schválenie (`ready_pending`), pokiaľ nie je prevádzka `blocked`. Inzerent musí mať práva k dodanému MP3.

---

## Licencie (Slovensko / prevádzka)

| Obsah | Požiadavka |
|-------|------------|
| **Hudba na pozadí v prevádzke** | Zmluva so SOZA a/alebo SLOVGRAM (podľa typu prevádzky a spôsobu použitia). V aplikácii použite modul **Licencie** (compliance wizard). |
| **Demo skladby (SoundHelix)** | Len na vývoj — **nie** na prevádzky. |
| **Vlastné MP3** | Potrebujete práva na verejné komerčné prehrávanie. |
| **Spotify** | Osobný účet / Spotify Premium — nie náhrada za prevádzkovú licenciu pre verejný priestor. |

Odporúčanie pre sieť 100+:

1. Centralizovaný zoznam skladieb s overenými právami (vlastný katalóg alebo licencovaný feed).
2. Proof-of-play pre **kampane** (implementované) + playlist report pre SOZA (existujúci playback log).
3. Zmluvy s inzerentmi na reklamné spoty (obsah spotov).

## Hardware (prevádzkový player)

| Fáza | Odporúčanie |
|------|-------------|
| **Pilot 5–10** | iPad / Android tablet, kiosk režim (Guided Access / Fully Kiosk), napájanie, Wi‑Fi + záložné AP. |
| **10–100** | Dedikovaný Android box (napr. Beelink / custom kiosk), vzdialená správa MDM. |
| **100+** | Štandardizovaný model, záruka 3 roky, výmenný sklad, monitoring online (heartbeat v sieti). |

**Nie je nutné MQTT/IoT** len na prehrávanie audio. Senzory (hluk, obsadenosť) pridajte až pri merateľnej hodnote.

## SLA a prevádzka

- NTP / správny čas na zariadení (kampane podľa `Europe/Bratislava`).
- Min. 5 min heartbeat → stav online na mape.
- Offline: fronta play eventov + cache MP3 (budúce rozšírenie Service Worker).
- Device token — **nie** zdieľané heslo recepcie.

## Ďalšie kroky pri škálovaní

- Postgres namiesto jedného JSON súboru pri >10k eventov/deň.
- CDN pre všetky spoty a skladby.
- MDM pre vzdialený reštart a screenshot diagnostiky.

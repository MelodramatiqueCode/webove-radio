# Sieť prevádzok a playerov

Centrálna správa prevádzok, zariadení (playerov), priradenia kampaní a proof-of-play reportov.

## Dáta prevádzok (import)

1. Pripravte CSV podľa [`docs/examples/venues.example.csv`](examples/venues.example.csv).
2. V aplikácii: **Sieť** → Import CSV (admin).
3. Alebo CLI:

```bash
# Po prihlásení skopírujte Bearer token z DevTools (localStorage auth token)
AUTH_TOKEN="..." API_BASE="https://vasa-app.vercel.app" node scripts/import-venues.mjs docs/examples/venues.example.csv
```

Stĺpce (flexibilné hlavičky): `externalId`, `name`, `address`, `city`, `lat`, `lng`, `region`, `clientId`, `tags`.

## Obsah a licencie (sieťový player)

Každé spárované zariadenie dostane z API pole `contentPolicy`:

- **blockDemoMusic** — skryje a zablokuje SoundHelix / demo URL
- **blockSpotify** — skryje záložku Spotify
- **musicAllowed** — podľa licenčného profilu prevádzky (`venue.licenseUserId` → záložka Licencie)
- **campaignsAllowed** — kampane (s vlastnými spotmi) podľa stavu prevádzky

Admin v **Sieť** → **Obsah a licencie** priradí prevádzke `userId` zodpovednej osoby.

Podrobnosti: [`docs/LICENSING_HARDWARE.md`](LICENSING_HARDWARE.md).

## Zariadenie (player) na prevádzke

1. Admin: **Sieť** → vyberte prevádzku → **Vytvoriť** → uložte zobrazený **token** (jednorazovo).
2. Na tablete v tej istej sekcii: **Sieťový player** → vložte ID a token → **Uložiť a pripojiť**.
3. Player načíta konfiguráciu z `/api/network-device-config` a filtruje kampane podľa priradení.

## Priradenie kampaní

V **Sieť** → **Priradenie kampaní** vyberte kampane a buď:

- región (napr. `BA`), alebo
- **Všetky prevádzky**.

Bez priradení platí globálny zoznam kampaní (ako doteraz).

## Proof-of-play

Každé dokončené prehratie kampane na spárovanom zariadení sa loguje (online + fronta v `localStorage` pri výpadku).

Admin: **Sieť** → stiahnuť CSV report (`/api/network-play-events?format=csv`).

## API (prehľad)

| Endpoint | Auth | Účel |
|----------|------|------|
| `GET/POST /api/network-venues` | Bearer staff/admin | Zoznam / import prevádzok |
| `GET/POST/DELETE /api/network-devices` | Bearer alebo Device token | Zariadenia, heartbeat |
| `GET /api/network-device-config` | Device token | Konfigurácia pre player |
| `GET/POST /api/network-assignments` | Bearer admin | Priradenie kampaní |
| `GET/POST /api/network-play-events` | Bearer staff / Device token | Logy a sync |

Hlavičky zariadenia: `X-Device-Id`, `X-Device-Token` alebo `Authorization: Device <token>`.

## Úložisko

- Produkcia: Vercel Blob (`BLOB_READ_WRITE_TOKEN`)
- Lokálne: `data/network/` (resp. `NETWORK_DATA_DIR`)

## Premenné

Rovnaké ako pre auth: `AUTH_SECRET`, `RADIO_ADMIN_IDS`, `RADIO_STAFF_IDS`.

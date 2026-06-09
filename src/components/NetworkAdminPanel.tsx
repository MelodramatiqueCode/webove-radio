import { useCallback, useEffect, useRef, useState } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import type {
  Campaign,
  CampaignAssignment,
  NetworkOverview,
  User,
  Venue,
} from "../types";
import {
  createNetworkDevice,
  deleteAssignment,
  deleteNetworkDevice,
  fetchAssignments,
  fetchNetworkOverview,
  importVenuesCsv,
  proofOfPlayReportUrl,
  saveAssignment,
  setVenueLicenseUser,
} from "../lib/networkApi";
import { getAuthToken } from "../lib/auth";

type NetworkAdminPanelProps = {
  user: User;
  users: User[];
  campaigns: Campaign[];
  isAdmin: boolean;
};

export function NetworkAdminPanel({
  user,
  users,
  campaigns,
  isAdmin,
}: NetworkAdminPanelProps) {
  const mapRef = useRef<HTMLDivElement>(null);
  const mapInstance = useRef<L.Map | null>(null);
  const markersLayer = useRef<L.LayerGroup | null>(null);

  const [overview, setOverview] = useState<NetworkOverview | null>(null);
  const [assignments, setAssignments] = useState<CampaignAssignment[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [importMsg, setImportMsg] = useState<string | null>(null);
  const [newDeviceVenue, setNewDeviceVenue] = useState("");
  const [newDeviceLabel, setNewDeviceLabel] = useState("");
  const [createdToken, setCreatedToken] = useState<string | null>(null);
  const [reportFrom, setReportFrom] = useState("");
  const [reportTo, setReportTo] = useState("");

  const [assignCampaignIds, setAssignCampaignIds] = useState<string[]>([]);
  const [assignRegion, setAssignRegion] = useState("");
  const [assignAllVenues, setAssignAllVenues] = useState(false);
  const [licenseVenueId, setLicenseVenueId] = useState("");
  const [licenseUserId, setLicenseUserId] = useState("");
  const [licenseMsg, setLicenseMsg] = useState<string | null>(null);

  const reload = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [ov, asn] = await Promise.all([
        fetchNetworkOverview(),
        fetchAssignments(),
      ]);
      setOverview(ov);
      setAssignments(asn);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Chyba");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void reload();
  }, [reload]);

  useEffect(() => {
    if (!mapRef.current || !overview) return;

    if (!mapInstance.current) {
      mapInstance.current = L.map(mapRef.current, { zoomControl: true });
      L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
        attribution: "&copy; OpenStreetMap",
        maxZoom: 19,
      }).addTo(mapInstance.current);
      markersLayer.current = L.layerGroup().addTo(mapInstance.current);
    }

    markersLayer.current?.clearLayers();
    const bounds: L.LatLngTuple[] = [];

    for (const venue of overview.venues) {
      if (venue.lat == null || venue.lng == null) continue;
      const devices = overview.devices.filter((d) => d.venueId === venue.id);
      const online = devices.some((d) => d.status === "online");
      const hasError = devices.some((d) => d.status === "error");

      const color = hasError ? "#ef4444" : online ? "#22c55e" : "#94a3b8";
      const marker = L.circleMarker([venue.lat, venue.lng], {
        radius: 10,
        color,
        fillColor: color,
        fillOpacity: 0.85,
        weight: 2,
      });
      marker.bindPopup(
        `<strong>${venue.name}</strong><br/>${venue.city ?? ""}<br/>Zariadení: ${devices.length}<br/>Online: ${devices.filter((d) => d.status === "online").length}`,
      );
      marker.addTo(markersLayer.current!);
      bounds.push([venue.lat, venue.lng] as L.LatLngTuple);
    }

    if (bounds.length > 0) {
      mapInstance.current.fitBounds(bounds, { padding: [40, 40], maxZoom: 12 });
    } else {
      mapInstance.current.setView([48.74, 19.5], 7);
    }

    return () => {
      mapInstance.current?.invalidateSize();
    };
  }, [overview]);

  const handleImportFile = async (file: File) => {
    if (!isAdmin) return;
    setImportMsg(null);
    const csv = await file.text();
    try {
      const result = await importVenuesCsv(csv);
      setImportMsg(
        `Import: ${result.created} nových, ${result.updated} aktualizovaných.`,
      );
      await reload();
    } catch (err) {
      setImportMsg(err instanceof Error ? err.message : "Import zlyhal");
    }
  };

  const handleCreateDevice = async () => {
    if (!isAdmin || !newDeviceVenue) return;
    setCreatedToken(null);
    try {
      const { token } = await createNetworkDevice({
        venueId: newDeviceVenue,
        label: newDeviceLabel,
      });
      setCreatedToken(token);
      setNewDeviceLabel("");
      await reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Chyba");
    }
  };

  const handleSaveAssignment = async () => {
    if (!isAdmin || assignCampaignIds.length === 0) return;
    try {
      await saveAssignment({
        campaignIds: assignCampaignIds,
        regions: assignRegion ? [assignRegion] : undefined,
        allVenues: assignAllVenues,
        active: true,
        priority: 1,
      });
      setAssignCampaignIds([]);
      setAssignRegion("");
      setAssignAllVenues(false);
      await reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Chyba");
    }
  };

  const downloadReport = () => {
    const token = getAuthToken();
    if (!token) return;
    const url = proofOfPlayReportUrl({
      from: reportFrom ? `${reportFrom}T00:00:00.000Z` : undefined,
      to: reportTo ? `${reportTo}T23:59:59.999Z` : undefined,
    });
    void fetch(url, { headers: { Authorization: `Bearer ${token}` } })
      .then((r) => r.blob())
      .then((blob) => {
        const a = document.createElement("a");
        a.href = URL.createObjectURL(blob);
        a.download = "proof-of-play.csv";
        a.click();
        URL.revokeObjectURL(a.href);
      });
  };

  if (loading && !overview) {
    return (
      <section className="network-panel">
        <p>Načítavam sieť prevádzok…</p>
      </section>
    );
  }

  const venues = overview?.venues ?? [];
  const stats = overview?.stats;

  return (
    <section className="network-panel network-panel--admin">
      <header className="network-panel__header">
        <h2 className="network-panel__title">Sieť prevádzok</h2>
        <p className="network-panel__hint">
          Prihlásený: {user.name}. Mapa zobrazuje prevádzky s GPS; zelená = aspoň
          jedno zariadenie online (posledných 5 min).
        </p>
      </header>

      {stats && (
        <div className="network-stats">
          <span>{stats.venueCount} prevádzok</span>
          <span>{stats.deviceCount} playerov</span>
          <span className="network-stats--ok">{stats.onlineCount} online</span>
          <span>{stats.playsLast24h} prehratí/24h</span>
        </div>
      )}

      {error && <p className="network-panel__error">{error}</p>}

      <div ref={mapRef} className="network-map" aria-label="Mapa prevádzok" />

      <div className="network-section network-section--licensing">
        <h3>Obsah a licencie</h3>
        <p className="network-panel__hint">
          Pre legálne vysielanie na prevádzke priraďte používateľa, ktorý má v záložke{" "}
          <strong>Licencie</strong> dokončené zmluvy SOZA/SLOVGRAM. Sieťový player blokuje
          demo skladby (SoundHelix) a Spotify. Kampane vyžadujú práva k audio spotom od
          inzerenta. Podrobnosti:{" "}
          súbor <code>docs/LICENSING_HARDWARE.md</code> v repozitári.
        </p>
        {isAdmin && (
          <div className="network-form-row">
            <select
              value={licenseVenueId}
              onChange={(e) => setLicenseVenueId(e.target.value)}
            >
              <option value="">— prevádzka —</option>
              {venues.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.name}
                </option>
              ))}
            </select>
            <select
              value={licenseUserId}
              onChange={(e) => setLicenseUserId(e.target.value)}
            >
              <option value="">— zodpovedný účet —</option>
              {users.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.name} ({u.id})
                </option>
              ))}
            </select>
            <button
              type="button"
              className="btn btn--primary"
              onClick={() => {
                if (!licenseVenueId || !licenseUserId) return;
                void setVenueLicenseUser(licenseVenueId, licenseUserId)
                  .then(() => {
                    setLicenseMsg("Licenčný profil prevádzky uložený.");
                    return reload();
                  })
                  .catch((err) =>
                    setLicenseMsg(err instanceof Error ? err.message : "Chyba"),
                  );
              }}
            >
              Priradiť licencie
            </button>
          </div>
        )}
        {licenseMsg && <p className="network-panel__msg">{licenseMsg}</p>}
        <ul className="network-venue-license-list">
          {venues.map((v) => (
            <li key={v.id}>
              <strong>{v.name}</strong>
              <span>
                {v.licenseUserId
                  ? `Licencie: ${users.find((u) => u.id === v.licenseUserId)?.name ?? v.licenseUserId}`
                  : "Bez priradeného licenčného účtu"}
              </span>
            </li>
          ))}
        </ul>
      </div>

      {isAdmin && (
        <div className="network-section">
          <h3>Import prevádzok (CSV)</h3>
          <p className="network-panel__hint">
            Stĺpce: externalId, name, address, city, lat, lng, region, clientId, tags
            (oddeľovač , alebo ;). Ukážka: docs/examples/venues.example.csv
          </p>
          <input
            type="file"
            accept=".csv,text/csv"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void handleImportFile(f);
            }}
          />
          {importMsg && <p className="network-panel__msg">{importMsg}</p>}
        </div>
      )}

      {isAdmin && (
        <div className="network-section">
          <h3>Nové zariadenie (player)</h3>
          <div className="network-form-row">
            <select
              value={newDeviceVenue}
              onChange={(e) => setNewDeviceVenue(e.target.value)}
            >
              <option value="">— prevádzka —</option>
              {venues.map((v: Venue) => (
                <option key={v.id} value={v.id}>
                  {v.name} {v.city ? `(${v.city})` : ""}
                </option>
              ))}
            </select>
            <input
              type="text"
              placeholder="Označenie (napr. Tablet bar)"
              value={newDeviceLabel}
              onChange={(e) => setNewDeviceLabel(e.target.value)}
            />
            <button type="button" className="btn btn--primary" onClick={() => void handleCreateDevice()}>
              Vytvoriť
            </button>
          </div>
          {createdToken && (
            <div className="network-token-box">
              <p>
                <strong>Token (uložte teraz, znova sa nezobrazí):</strong>
              </p>
              <textarea readOnly value={createdToken} rows={3} />
            </div>
          )}
        </div>
      )}

      <div className="network-section">
        <h3>Zariadenia</h3>
        <ul className="network-device-list">
          {(overview?.devices ?? []).map((d) => (
            <li key={d.id} className={`network-device network-device--${d.status}`}>
              <span className="network-device__label">{d.label}</span>
              <span>{d.venue?.name ?? d.venueId}</span>
              <span className="network-device__status">{d.status}</span>
              {d.lastSeenAt && (
                <span className="network-device__seen">
                  {new Date(d.lastSeenAt).toLocaleString("sk-SK")}
                </span>
              )}
              {isAdmin && (
                <button
                  type="button"
                  className="btn btn--ghost btn--sm"
                  onClick={() => void deleteNetworkDevice(d.id).then(reload)}
                >
                  Zmazať
                </button>
              )}
            </li>
          ))}
        </ul>
      </div>

      {isAdmin && (
        <div className="network-section">
          <h3>Priradenie kampaní</h3>
          <label className="network-field">
            <span>Kampane</span>
            <select
              multiple
              value={assignCampaignIds}
              onChange={(e) =>
                setAssignCampaignIds(
                  Array.from(e.target.selectedOptions, (o) => o.value),
                )
              }
            >
              {campaigns.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.title} ({c.client})
                </option>
              ))}
            </select>
          </label>
          <label className="network-field">
            <span>Región (voliteľné, napr. BA)</span>
            <input
              value={assignRegion}
              onChange={(e) => setAssignRegion(e.target.value)}
            />
          </label>
          <label className="network-check">
            <input
              type="checkbox"
              checked={assignAllVenues}
              onChange={(e) => setAssignAllVenues(e.target.checked)}
            />
            Všetky prevádzky
          </label>
          <button type="button" className="btn btn--primary" onClick={() => void handleSaveAssignment()}>
            Uložiť priradenie
          </button>

          <ul className="network-assign-list">
            {assignments.map((a) => (
              <li key={a.id}>
                {a.campaignIds.length} kampaní
                {a.allVenues ? " · všetky prevádzky" : ""}
                {a.regions?.length ? ` · regióny: ${a.regions.join(", ")}` : ""}
                <button
                  type="button"
                  className="btn btn--ghost btn--sm"
                  onClick={() => void deleteAssignment(a.id).then(reload)}
                >
                  Zmazať
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}

      {isAdmin && (
        <div className="network-section">
          <h3>Proof-of-play report</h3>
          <div className="network-form-row">
            <input type="date" value={reportFrom} onChange={(e) => setReportFrom(e.target.value)} />
            <input type="date" value={reportTo} onChange={(e) => setReportTo(e.target.value)} />
            <button type="button" className="btn btn--primary" onClick={downloadReport}>
              Stiahnuť CSV
            </button>
          </div>
        </div>
      )}
    </section>
  );
}

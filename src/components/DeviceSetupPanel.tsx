import { useEffect, useState } from "react";
import { contentPolicyBanner } from "../lib/contentLicensing";
import { fetchDeviceConfig } from "../lib/networkApi";
import type { ContentPolicy, DeviceConfigResponse } from "../types";
import {
  clearStoredDevice,
  getStoredDevice,
  saveStoredDevice,
} from "../lib/deviceStorage";

type DeviceSetupPanelProps = {
  onPaired: () => void;
};

export function DeviceSetupPanel({ onPaired }: DeviceSetupPanelProps) {
  const existing = getStoredDevice();
  const [deviceId, setDeviceId] = useState(existing?.deviceId ?? "");
  const [token, setToken] = useState(existing?.token ?? "");
  const [venueName, setVenueName] = useState(existing?.venueName ?? "");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [policy, setPolicy] = useState<ContentPolicy | null>(null);

  useEffect(() => {
    if (!existing) {
      setPolicy(null);
      return;
    }
    void fetchDeviceConfig().then((cfg) => setPolicy(cfg?.contentPolicy ?? null));
  }, [existing?.deviceId]);

  const handleSave = async () => {
    setError(null);
    const id = deviceId.trim();
    const t = token.trim();
    if (!id || !t) {
      setError("Vyplňte ID zariadenia a token z admin panelu.");
      return;
    }

    setSaving(true);
    saveStoredDevice({ deviceId: id, token: t, venueName: venueName.trim() || undefined });

    try {
      const res = await fetch("/api/network-device-config", {
        headers: {
          "X-Device-Id": id,
          "X-Device-Token": t,
        },
      });
      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        clearStoredDevice();
        throw new Error(data.error ?? "Neplatný token");
      }
      const config = (await res.json()) as DeviceConfigResponse;
      saveStoredDevice({
        deviceId: id,
        token: t,
        venueName: config.venue?.name ?? venueName,
      });
      setPolicy(config.contentPolicy ?? null);
      onPaired();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Párovanie zlyhalo");
    } finally {
      setSaving(false);
    }
  };

  const handleClear = () => {
    clearStoredDevice();
    setDeviceId("");
    setToken("");
    setVenueName("");
    onPaired();
  };

  return (
    <section className="network-panel network-panel--device">
      <h2 className="network-panel__title">Sieťový player</h2>
      <p className="network-panel__hint">
        Token získate v sekcii Sieť (admin) po vytvorení zariadenia pre prevádzku.
        Po uložení sa kampane a autoplay načítajú centrálne pre túto prevádzku.
      </p>

      <label className="network-field">
        <span>ID zariadenia</span>
        <input
          type="text"
          value={deviceId}
          onChange={(e) => setDeviceId(e.target.value)}
          placeholder="uuid z admin panelu"
          autoComplete="off"
        />
      </label>

      <label className="network-field">
        <span>Device token</span>
        <textarea
          value={token}
          onChange={(e) => setToken(e.target.value)}
          placeholder="Jednorazový token po vytvorení zariadenia"
          rows={3}
          autoComplete="off"
        />
      </label>

      <label className="network-field">
        <span>Názov prevádzky (voliteľné)</span>
        <input
          type="text"
          value={venueName}
          onChange={(e) => setVenueName(e.target.value)}
          placeholder="Pre zobrazenie v hlavičke"
        />
      </label>

      {error && <p className="network-panel__error">{error}</p>}

      {policy && contentPolicyBanner(policy) && (
        <p className="network-panel__hint network-panel__hint--warn">
          {contentPolicyBanner(policy)}
        </p>
      )}

      <div className="network-panel__actions">
        <button
          type="button"
          className="btn btn--primary"
          onClick={() => void handleSave()}
          disabled={saving}
        >
          {saving ? "Overujem…" : "Uložiť a pripojiť"}
        </button>
        {existing && (
          <button type="button" className="btn btn--ghost" onClick={handleClear}>
            Odpojiť zariadenie
          </button>
        )}
      </div>
    </section>
  );
}

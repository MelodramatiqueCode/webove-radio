import { useCallback, useEffect, useState } from "react";
import type { Campaign, CampaignTimeWindow, User } from "../types";
import {
  deleteCustomCampaign,
  fetchCampaignsBundle,
  updateCampaign,
  uploadCampaignSpot,
} from "../lib/campaignApi";
import { effectiveWindows, formatScheduleLabel } from "../lib/campaignSchedule";

type CampaignAdminPanelProps = {
  user: User;
  onCampaignsChange: () => void;
};

export function CampaignAdminPanel({ user, onCampaignsChange }: CampaignAdminPanelProps) {
  const [campaigns, setCampaigns] = useState<Campaign[]>([]);
  const [title, setTitle] = useState("");
  const [client, setClient] = useState("");
  const [description, setDescription] = useState("");
  const [duration, setDuration] = useState("0:30");
  const [windows, setWindows] = useState<CampaignTimeWindow[]>([
    { startTime: "09:00", endTime: "18:00" },
  ]);
  const [days, setDays] = useState<number[]>([1, 2, 3, 4, 5]);
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [playsPerHour, setPlaysPerHour] = useState("");
  const [useSchedule, setUseSchedule] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);

  const resetForm = () => {
    setTitle("");
    setClient("");
    setDescription("");
    setDuration("0:30");
    setWindows([{ startTime: "09:00", endTime: "18:00" }]);
    setDays([1, 2, 3, 4, 5]);
    setStartDate("");
    setEndDate("");
    setPlaysPerHour("");
    setUseSchedule(false);
    setFile(null);
    setEditingId(null);
  };

  const startEdit = (c: Campaign) => {
    setEditingId(c.id);
    setTitle(c.title);
    setClient(c.client);
    setDescription(c.description ?? "");
    setDuration(c.duration || "0:30");
    setFile(null);
    if (c.schedule) {
      setUseSchedule(true);
      setDays(c.schedule.days ?? [1, 2, 3, 4, 5]);
      setStartDate(c.schedule.startDate ?? "");
      setEndDate(c.schedule.endDate ?? "");
      const w = effectiveWindows(c.schedule);
      setWindows(w.length ? w : [{ startTime: "09:00", endTime: "18:00" }]);
      setPlaysPerHour(c.schedule.playsPerHour ? String(c.schedule.playsPerHour) : "");
    } else {
      setUseSchedule(false);
    }
    setMessage(`Upravujete: ${c.title}`);
    if (typeof window !== "undefined") window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const reload = useCallback(async () => {
    const bundle = await fetchCampaignsBundle();
    setCampaigns(bundle.campaigns ?? []);
  }, []);

  useEffect(() => {
    void reload();
  }, [reload]);

  const toggleDay = (day: number) => {
    setDays((prev) =>
      prev.includes(day) ? prev.filter((d) => d !== day) : [...prev, day].sort(),
    );
  };

  const updateWindow = (i: number, key: keyof CampaignTimeWindow, value: string) => {
    setWindows((prev) => prev.map((w, idx) => (idx === i ? { ...w, [key]: value } : w)));
  };
  const addWindow = () => {
    setWindows((prev) => [...prev, { startTime: "09:00", endTime: "12:00" }]);
  };
  const removeWindow = (i: number) => {
    setWindows((prev) => (prev.length <= 1 ? prev : prev.filter((_, idx) => idx !== i)));
  };

  const submit = async () => {
    if (!title.trim() || !client.trim()) {
      setMessage("Vyplňte názov a klienta.");
      return;
    }
    if (!file && !editingId) {
      setMessage("Nahrajte MP3 spot.");
      return;
    }

    const schedule = useSchedule
      ? {
          days,
          startDate: startDate || undefined,
          endDate: endDate || undefined,
          windows: windows.filter((w) => w.startTime && w.endTime),
          playsPerHour: playsPerHour ? Number(playsPerHour) : undefined,
        }
      : undefined;

    setLoading(true);
    setMessage(null);
    try {
      if (editingId) {
        await updateCampaign(editingId, {
          title: title.trim(),
          client: client.trim(),
          description: description.trim(),
          duration: duration.trim() || "0:30",
          schedule,
          file, // voliteľné — ak null, audio sa zachová
        });
        setMessage("Zmeny uložené.");
      } else {
        await uploadCampaignSpot({
          title: title.trim(),
          client: client.trim(),
          description: description.trim() || undefined,
          duration: duration.trim() || "0:30",
          active: true,
          schedule,
          file: file ?? undefined,
        });
        setMessage("Spot nahraný — pôjde do streamu aj tabletov po splnení rozvrhu.");
      }
      resetForm();
      await reload();
      onCampaignsChange();
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "Chyba");
    } finally {
      setLoading(false);
    }
  };

  const remove = async (id: string) => {
    setLoading(true);
    try {
      await deleteCustomCampaign(id);
      await reload();
      onCampaignsChange();
      setMessage("Vlastný spot odstránený.");
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "Chyba");
    } finally {
      setLoading(false);
    }
  };

  const customCampaigns = campaigns.filter((c) => c.source === "custom");
  const dayLabels = ["Po", "Ut", "St", "Št", "Pi", "So", "Ne"];

  return (
    <section className="compliance-panel">
      <header className="compliance-panel__header">
        <div>
          <h2 className="compliance-panel__title">Správa spotov</h2>
          <p className="compliance-panel__subtitle">
            Nahrajte reklamné MP3 — vo vysielaní na tabletoch aj na /listen · {user.name}
          </p>
        </div>
      </header>

      {message && <p className="compliance-panel__message">{message}</p>}

      <div className="compliance-card">
        <h3 className="compliance-card__title">{editingId ? "Upraviť spot" : "Nový spot"}</h3>
        <div className="compliance-form">
          <label className="compliance-field">
            <span>Názov kampane</span>
            <input value={title} onChange={(e) => setTitle(e.target.value)} />
          </label>
          <label className="compliance-field">
            <span>Klient / značka</span>
            <input value={client} onChange={(e) => setClient(e.target.value)} />
          </label>
          <label className="compliance-field">
            <span>Popis</span>
            <input value={description} onChange={(e) => setDescription(e.target.value)} />
          </label>
          <label className="compliance-field">
            <span>Trvanie (mm:ss)</span>
            <input value={duration} onChange={(e) => setDuration(e.target.value)} />
          </label>
          <label className="compliance-field">
            <span>
              MP3 spot (max 20 MB, normalizácia Spotify −14 LUFS)
              {editingId ? " — voliteľné, prázdne = ponechá pôvodné audio" : ""}
            </span>
            <input
              type="file"
              accept="audio/mpeg,audio/mp3,.mp3"
              onChange={(e) => setFile(e.target.files?.[0] ?? null)}
            />
          </label>
          <label className="compliance-field compliance-field--inline">
            <input
              type="checkbox"
              checked={useSchedule}
              onChange={(e) => setUseSchedule(e.target.checked)}
            />
            <span>Obmedziť čas vysielania</span>
          </label>
          {useSchedule && (
            <>
              <div className="compliance-field">
                <span>Dni</span>
                <div className="compliance-card__actions">
                  {[1, 2, 3, 4, 5, 6, 7].map((day) => (
                    <button
                      key={day}
                      type="button"
                      className={`ghost-btn ${days.includes(day) ? "ghost-btn--active" : ""}`}
                      onClick={() => toggleDay(day)}
                    >
                      {dayLabels[day - 1]}
                    </button>
                  ))}
                </div>
              </div>
              <div className="compliance-field">
                <span>Platnosť (dátum od – do, voliteľné)</span>
                <div className="compliance-card__actions">
                  <input
                    type="date"
                    value={startDate}
                    onChange={(e) => setStartDate(e.target.value)}
                  />
                  <input
                    type="date"
                    value={endDate}
                    onChange={(e) => setEndDate(e.target.value)}
                  />
                </div>
              </div>
              <div className="compliance-field">
                <span>Časové okná počas dňa</span>
                {windows.map((w, i) => (
                  <div key={i} className="compliance-card__actions">
                    <input
                      type="time"
                      value={w.startTime}
                      onChange={(e) => updateWindow(i, "startTime", e.target.value)}
                    />
                    <input
                      type="time"
                      value={w.endTime}
                      onChange={(e) => updateWindow(i, "endTime", e.target.value)}
                    />
                    {windows.length > 1 && (
                      <button
                        type="button"
                        className="ghost-btn ghost-btn--danger"
                        onClick={() => removeWindow(i)}
                      >
                        Odobrať
                      </button>
                    )}
                  </div>
                ))}
                <button type="button" className="ghost-btn" onClick={addWindow}>
                  + Pridať okno
                </button>
              </div>
              <label className="compliance-field">
                <span>Prehraní za hodinu (voliteľné — inak globálne)</span>
                <input
                  type="number"
                  min={1}
                  max={60}
                  value={playsPerHour}
                  placeholder="napr. 3"
                  onChange={(e) => setPlaysPerHour(e.target.value)}
                />
              </label>
            </>
          )}
        </div>
        <div className="compliance-card__actions">
          <button
            type="button"
            className="play-all-btn"
            disabled={loading}
            onClick={() => void submit()}
          >
            {editingId ? "Uložiť zmeny" : "Nahrať spot"}
          </button>
          {editingId && (
            <button
              type="button"
              className="ghost-btn"
              disabled={loading}
              onClick={resetForm}
            >
              Zrušiť úpravu
            </button>
          )}
        </div>
      </div>

      <div className="compliance-card">
        <h3 className="compliance-card__title">Vlastné nahrané spoty ({customCampaigns.length})</h3>
        {customCampaigns.length === 0 ? (
          <p className="compliance-panel__hint">
            Zatiaľ žiadne nahrané spoty. Demo kampane sú v campaigns.json.
          </p>
        ) : (
          <ul className="compliance-rec-list">
            {customCampaigns.map((c) => (
              <li key={c.id} className="compliance-rec-item">
                <div className="compliance-rec-item__head">
                  <strong>{c.title}</strong>
                  <span className="compliance-rec-item__provider">{c.duration}</span>
                </div>
                <p>
                  {c.client}
                  {` · ${formatScheduleLabel(c)}`}
                  {c.schedule?.playsPerHour ? ` · ${c.schedule.playsPerHour}×/h` : ""}
                </p>
                <div className="compliance-contract__actions">
                  <button
                    type="button"
                    className="ghost-btn"
                    disabled={loading}
                    onClick={() => startEdit(c)}
                  >
                    Upraviť
                  </button>
                  <button
                    type="button"
                    className="ghost-btn ghost-btn--danger"
                    disabled={loading}
                    onClick={() => void remove(c.id)}
                  >
                    Odstrániť
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}

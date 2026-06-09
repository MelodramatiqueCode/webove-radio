import { useCallback, useEffect, useState } from "react";
import type { AdBooking, AdSlot, User } from "../types";
import {
  bookingAction,
  bookingStatusLabel,
  createBooking,
  fetchAdSlots,
  fetchMarketplaceConfig,
  fetchMyBookings,
  formatSlotDays,
  paymentMethodLabel,
  startStripeCheckout,
} from "../lib/marketplaceApi";

type MarketplacePanelProps = {
  user: User;
};

export function MarketplacePanel({ user }: MarketplacePanelProps) {
  const [slots, setSlots] = useState<AdSlot[]>([]);
  const [bookings, setBookings] = useState<AdBooking[]>([]);
  const [slotId, setSlotId] = useState("");
  const [title, setTitle] = useState("");
  const [clientName, setClientName] = useState("");
  const [advertiserName, setAdvertiserName] = useState(user.name);
  const [advertiserEmail, setAdvertiserEmail] = useState("");
  const [notes, setNotes] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [stripeEnabled, setStripeEnabled] = useState(false);

  const isAdmin = user.role === "admin";

  const reload = useCallback(async () => {
    const [s, b, config] = await Promise.all([
      fetchAdSlots(),
      fetchMyBookings(),
      fetchMarketplaceConfig(),
    ]);
    setSlots(s);
    setBookings(b);
    setStripeEnabled(config.stripeEnabled);
    if (!slotId && s[0]) setSlotId(s[0].id);
  }, [slotId]);

  useEffect(() => {
    void reload();
    const id = window.setInterval(() => void reload(), 20_000);
    return () => clearInterval(id);
  }, [reload]);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const payment = params.get("payment");
    if (!payment) return;

    if (payment === "success") {
      setMessage("Platba kartou prebehla. Rezervácia čaká na schválenie adminom.");
    } else if (payment === "cancel") {
      setMessage("Platba kartou bola zrušená. Môžete skúsiť znova alebo zaplatiť prevodom.");
    }

    params.delete("payment");
    params.delete("booking");
    const next = params.toString();
    const nextUrl = next
      ? `${window.location.pathname}?${next}`
      : window.location.pathname;
    window.history.replaceState({}, "", nextUrl);
  }, []);

  const selected = slots.find((s) => s.id === slotId);

  const submit = async () => {
    if (!slotId || !title.trim() || !clientName.trim() || !advertiserName.trim()) {
      setMessage("Vyplňte povinné polia.");
      return;
    }
    if (!advertiserEmail.trim()) {
      setMessage("Zadajte e-mail inzerenta.");
      return;
    }

    setLoading(true);
    setMessage(null);
    try {
      await createBooking({
        slotId,
        title: title.trim(),
        clientName: clientName.trim(),
        advertiserName: advertiserName.trim(),
        advertiserEmail: advertiserEmail.trim(),
        notes: notes.trim() || undefined,
        file: file ?? undefined,
      });
      setTitle("");
      setClientName("");
      setNotes("");
      setFile(null);
      setMessage("Rezervácia vytvorená. Zaplatiť kartou alebo označiť platbu po prevode/faktúre.");
      await reload();
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "Chyba");
    } finally {
      setLoading(false);
    }
  };

  const payWithCard = async (id: string) => {
    setLoading(true);
    setMessage(null);
    try {
      const url = await startStripeCheckout(id);
      window.location.href = url;
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "Chyba");
      setLoading(false);
    }
  };

  const act = async (id: string, action: Parameters<typeof bookingAction>[1]) => {
    setLoading(true);
    try {
      await bookingAction(id, action);
      await reload();
      setMessage("Stav aktualizovaný.");
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "Chyba");
    } finally {
      setLoading(false);
    }
  };

  return (
    <section className="compliance-panel">
      <header className="compliance-panel__header">
        <div>
          <h2 className="compliance-panel__title">Reklamný priestor</h2>
          <p className="compliance-panel__subtitle">
            Kúpte si slot, nahrajte spot — po schválení ide do vysielania
          </p>
        </div>
      </header>

      {message && <p className="compliance-panel__message">{message}</p>}

      <div className="compliance-card">
        <h3 className="compliance-card__title">Dostupné sloty</h3>
        <ul className="compliance-rec-list">
          {slots.map((slot) => (
            <li key={slot.id} className="compliance-rec-item">
              <div className="compliance-rec-item__head">
                <strong>{slot.title}</strong>
                <span className="compliance-rec-item__provider">{slot.priceEur} €</span>
              </div>
              <p>{slot.description}</p>
              <p className="compliance-panel__hint">
                {formatSlotDays(slot.days)} · {slot.startTime}–{slot.endTime} ·{" "}
                {slot.playsPerDay}×/deň
              </p>
            </li>
          ))}
        </ul>
      </div>

      <div className="compliance-card">
        <h3 className="compliance-card__title">Rezervovať slot</h3>
        <div className="compliance-form">
          <label className="compliance-field">
            <span>Slot</span>
            <select value={slotId} onChange={(e) => setSlotId(e.target.value)}>
              {slots.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.title} — {s.priceEur} €
                </option>
              ))}
            </select>
          </label>
          {selected && (
            <p className="compliance-progress">Cena: {selected.priceEur} € / obdobie slotu</p>
          )}
          <label className="compliance-field">
            <span>Názov kampane / spotu</span>
            <input value={title} onChange={(e) => setTitle(e.target.value)} />
          </label>
          <label className="compliance-field">
            <span>Klient / značka</span>
            <input value={clientName} onChange={(e) => setClientName(e.target.value)} />
          </label>
          <label className="compliance-field">
            <span>Kontaktné meno</span>
            <input value={advertiserName} onChange={(e) => setAdvertiserName(e.target.value)} />
          </label>
          <label className="compliance-field">
            <span>E-mail inzerenta</span>
            <input
              type="email"
              value={advertiserEmail}
              onChange={(e) => setAdvertiserEmail(e.target.value)}
            />
          </label>
          <label className="compliance-field">
            <span>MP3 spot (max 10 MB, normalizácia Spotify −14 LUFS)</span>
            <input
              type="file"
              accept="audio/mpeg,audio/mp3,.mp3"
              onChange={(e) => setFile(e.target.files?.[0] ?? null)}
            />
          </label>
          <label className="compliance-field">
            <span>Poznámka</span>
            <input value={notes} onChange={(e) => setNotes(e.target.value)} />
          </label>
        </div>
        <div className="compliance-card__actions">
          <button
            type="button"
            className="play-all-btn"
            disabled={loading}
            onClick={() => void submit()}
          >
            Rezervovať slot
          </button>
        </div>
      </div>

      <div className="compliance-card">
        <h3 className="compliance-card__title">
          {isAdmin ? "Všetky rezervácie" : "Moje rezervácie"}
        </h3>
        {bookings.length === 0 ? (
          <p className="compliance-panel__hint">Zatiaľ žiadne rezervácie.</p>
        ) : (
          <ul className="compliance-contract-list">
            {bookings.map((b) => (
              <li key={b.id} className="compliance-contract">
                <div className="compliance-contract__head">
                  <div>
                    <strong>{b.title}</strong>
                    <span className="compliance-contract__status">
                      {bookingStatusLabel(b.status)} · {b.priceEur} €
                    </span>
                  </div>
                </div>
                <p className="compliance-panel__hint">
                  {b.slotTitle} · {b.clientName} · {b.advertiserEmail}
                  {paymentMethodLabel(b.paymentMethod)
                    ? ` · ${paymentMethodLabel(b.paymentMethod)}`
                    : ""}
                </p>
                <div className="compliance-contract__actions">
                  {b.status === "pending_payment" && stripeEnabled && (
                    <button
                      type="button"
                      className="play-all-btn play-all-btn--sm"
                      disabled={loading}
                      onClick={() => void payWithCard(b.id)}
                    >
                      Zaplatiť kartou ({b.priceEur} €)
                    </button>
                  )}
                  {b.status === "pending_payment" && (
                    <button
                      type="button"
                      className="ghost-btn"
                      disabled={loading}
                      onClick={() => void act(b.id, "mark_paid")}
                    >
                      Označiť ako zaplatené (prevod/faktúra)
                    </button>
                  )}
                  {isAdmin && b.status === "paid" && (
                    <>
                      <button
                        type="button"
                        className="play-all-btn play-all-btn--sm"
                        disabled={loading}
                        onClick={() => void act(b.id, "approve")}
                      >
                        Schváliť do vysielania
                      </button>
                      <button
                        type="button"
                        className="ghost-btn ghost-btn--danger"
                        disabled={loading}
                        onClick={() => void act(b.id, "reject")}
                      >
                        Zamietnuť
                      </button>
                    </>
                  )}
                  {(b.status === "pending_payment" || b.status === "paid") && (
                    <button
                      type="button"
                      className="ghost-btn"
                      disabled={loading}
                      onClick={() => void act(b.id, "cancel")}
                    >
                      Zrušiť
                    </button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}

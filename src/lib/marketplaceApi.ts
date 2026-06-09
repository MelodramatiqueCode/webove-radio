import { getAuthToken } from "./auth";
import type { AdBooking, AdSlot, Campaign } from "../types";

function authHeaders(): HeadersInit {
  const token = getAuthToken();
  return token
    ? { Authorization: `Bearer ${token}`, "Content-Type": "application/json" }
    : { "Content-Type": "application/json" };
}

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

export async function fetchAdSlots(): Promise<AdSlot[]> {
  const res = await fetch("/api/marketplace?mode=slots");
  if (!res.ok) return [];
  const data = (await res.json()) as { slots?: AdSlot[] };
  return data.slots ?? [];
}

export async function fetchMyBookings(): Promise<AdBooking[]> {
  const res = await fetch("/api/marketplace?mode=bookings", { headers: authHeaders() });
  if (!res.ok) return [];
  const data = (await res.json()) as { bookings?: AdBooking[] };
  return data.bookings ?? [];
}

export async function fetchMarketplaceCampaigns(): Promise<Campaign[]> {
  const res = await fetch("/api/marketplace?mode=campaigns");
  if (!res.ok) return [];
  const data = (await res.json()) as { campaigns?: Campaign[] };
  return data.campaigns ?? [];
}

export async function fetchMarketplaceConfig(): Promise<{ stripeEnabled: boolean }> {
  const res = await fetch("/api/marketplace?mode=config");
  if (!res.ok) return { stripeEnabled: false };
  const data = (await res.json()) as { stripeEnabled?: boolean };
  return { stripeEnabled: Boolean(data.stripeEnabled) };
}

export async function startStripeCheckout(bookingId: string): Promise<string> {
  const res = await fetch("/api/marketplace-checkout", {
    method: "POST",
    headers: authHeaders(),
    body: JSON.stringify({ bookingId }),
  });
  const data = (await res.json().catch(() => ({}))) as { url?: string; error?: string };
  if (!res.ok) throw new Error(data.error ?? "Platba kartou zlyhala");
  if (!data.url) throw new Error("Neplatná odpoveď servera");
  return data.url;
}

export async function createBooking(input: {
  slotId: string;
  advertiserName: string;
  advertiserEmail: string;
  clientName: string;
  title: string;
  notes?: string;
  file?: File;
}): Promise<AdBooking> {
  const body: Record<string, unknown> = { ...input };
  delete body.file;

  if (input.file) {
    const buffer = await input.file.arrayBuffer();
    body.dataBase64 = arrayBufferToBase64(buffer);
    body.fileName = input.file.name;
  }

  const res = await fetch("/api/marketplace", {
    method: "POST",
    headers: authHeaders(),
    body: JSON.stringify(body),
  });

  const data = (await res.json().catch(() => ({}))) as {
    booking?: AdBooking;
    error?: string;
  };

  if (!res.ok) {
    throw new Error(data.error ?? "Rezervácia zlyhala");
  }

  if (!data.booking) throw new Error("Neplatná odpoveď servera");
  return data.booking;
}

export async function bookingAction(
  id: string,
  action: "mark_paid" | "approve" | "reject" | "cancel",
): Promise<AdBooking> {
  const res = await fetch(`/api/marketplace?id=${encodeURIComponent(id)}`, {
    method: "PATCH",
    headers: authHeaders(),
    body: JSON.stringify({ action }),
  });
  const data = (await res.json().catch(() => ({}))) as {
    booking?: AdBooking;
    error?: string;
  };
  if (!res.ok) throw new Error(data.error ?? "Akcia zlyhala");
  if (!data.booking) throw new Error("Neplatná odpoveď");
  return data.booking;
}

export function bookingStatusLabel(status: AdBooking["status"]): string {
  switch (status) {
    case "pending_payment":
      return "Čaká na platbu";
    case "paid":
      return "Zaplatené — čaká na schválenie";
    case "approved":
      return "Schválené";
    case "active":
      return "Aktívne vo vysielaní";
    case "rejected":
      return "Zamietnuté";
    case "cancelled":
      return "Zrušené";
  }
}

export function paymentMethodLabel(method?: AdBooking["paymentMethod"]): string | null {
  switch (method) {
    case "stripe":
      return "Platba kartou (Stripe)";
    case "manual":
      return "Platba mimo systému";
    default:
      return null;
  }
}

export function formatSlotDays(days: number[]): string {
  const labels = ["Po", "Ut", "St", "Št", "Pi", "So", "Ne"];
  return days.map((d) => labels[d - 1] ?? "?").join(", ");
}

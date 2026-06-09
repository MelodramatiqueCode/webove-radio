import {
  blobReadText,
  blobStorageEnabled,
  blobWriteText,
} from "./blobStore.js";

export type StoredAdSlot = {
  id: string;
  title: string;
  description: string;
  priceEur: number;
  durationSec: number;
  playsPerDay: number;
  days: number[];
  startTime: string;
  endTime: string;
  active: boolean;
};

export type BookingStatus =
  | "pending_payment"
  | "paid"
  | "approved"
  | "active"
  | "rejected"
  | "cancelled";

export type PaymentMethod = "manual" | "stripe";

export type StoredAdBooking = {
  id: string;
  slotId: string;
  slotTitle: string;
  advertiserName: string;
  advertiserEmail: string;
  clientName: string;
  title: string;
  status: BookingStatus;
  priceEur: number;
  spotUrl?: string;
  spotFileName?: string;
  campaignId?: string;
  createdAt: string;
  createdBy: string;
  paidAt?: string;
  paymentMethod?: PaymentMethod;
  stripeCheckoutSessionId?: string;
  stripePaymentIntentId?: string;
  approvedAt?: string;
  approvedBy?: string;
  notes?: string;
  days: number[];
  startTime: string;
  endTime: string;
  playsPerDay: number;
};

const SLOTS_PATH = "marketplace/slots.json";
const BOOKINGS_PATH = "marketplace/bookings.json";

function defaultSlots(): StoredAdSlot[] {
  return [
    {
      id: "peak-rano",
      title: "Peak ráno Po–Pi",
      description: "8:00–12:00, 4 prehratia denne",
      priceEur: 49,
      durationSec: 30,
      playsPerDay: 4,
      days: [1, 2, 3, 4, 5],
      startTime: "08:00",
      endTime: "12:00",
      active: true,
    },
    {
      id: "popoludnie",
      title: "Popoludnie Po–Pi",
      description: "12:00–18:00, 3 prehratia denne",
      priceEur: 39,
      durationSec: 30,
      playsPerDay: 3,
      days: [1, 2, 3, 4, 5],
      startTime: "12:00",
      endTime: "18:00",
      active: true,
    },
    {
      id: "vikend",
      title: "Víkend celý deň",
      description: "So–Ne 10:00–18:00, 5 prehratí denne",
      priceEur: 59,
      durationSec: 30,
      playsPerDay: 5,
      days: [6, 7],
      startTime: "10:00",
      endTime: "18:00",
      active: true,
    },
  ];
}

async function readJson<T>(blobPath: string, fsPath: string, fallback: T): Promise<T> {
  if (blobStorageEnabled()) {
    const raw = await blobReadText(blobPath);
    if (!raw) return fallback;
    try {
      return JSON.parse(raw) as T;
    } catch {
      return fallback;
    }
  }
  const { readMarketplaceFs } = await import("./marketplaceStoreFs.js");
  const data = await readMarketplaceFs(fsPath);
  if (data === null) return fallback;
  try {
    return JSON.parse(data) as T;
  } catch {
    return fallback;
  }
}

async function writeJson<T>(blobPath: string, fsPath: string, data: T): Promise<void> {
  const json = JSON.stringify(data, null, 2);
  if (blobStorageEnabled()) {
    await blobWriteText(blobPath, json);
    return;
  }
  const { writeMarketplaceFs } = await import("./marketplaceStoreFs.js");
  await writeMarketplaceFs(fsPath, json);
}

export async function getAdSlots(): Promise<StoredAdSlot[]> {
  const slots = await readJson<StoredAdSlot[]>(SLOTS_PATH, "slots.json", []);
  if (slots.length === 0) {
    const seeded = defaultSlots();
    await writeJson(SLOTS_PATH, "slots.json", seeded);
    return seeded;
  }
  return slots.filter((s) => s.active);
}

export async function getBookings(): Promise<StoredAdBooking[]> {
  return readJson<StoredAdBooking[]>(BOOKINGS_PATH, "bookings.json", []);
}

export async function saveBookings(bookings: StoredAdBooking[]): Promise<void> {
  await writeJson(BOOKINGS_PATH, "bookings.json", bookings);
}

export async function addBooking(booking: StoredAdBooking): Promise<void> {
  const bookings = await getBookings();
  bookings.unshift(booking);
  await saveBookings(bookings.slice(0, 500));
}

export async function updateBooking(
  id: string,
  patch: Partial<StoredAdBooking>,
): Promise<StoredAdBooking | null> {
  const bookings = await getBookings();
  let updated: StoredAdBooking | null = null;
  const next = bookings.map((b) => {
    if (b.id !== id) return b;
    updated = { ...b, ...patch };
    return updated;
  });
  if (!updated) return null;
  await saveBookings(next);
  return updated;
}

export async function writeSpotAudio(id: string, buffer: Buffer): Promise<string> {
  if (blobStorageEnabled()) {
    const { put } = await import("@vercel/blob");
    const result = await put(`marketplace/spots/${id}.mp3`, buffer, {
      access: "public",
      addRandomSuffix: false,
      allowOverwrite: true,
      contentType: "audio/mpeg",
    });
    return result.url;
  }
  const { writeSpotFs } = await import("./marketplaceStoreFs.js");
  await writeSpotFs(id, buffer);
  return `/api/marketplace-spot?id=${encodeURIComponent(id)}`;
}

export async function readSpotAudio(id: string): Promise<Buffer | null> {
  const { readSpotFs } = await import("./marketplaceStoreFs.js");
  return readSpotFs(id);
}

export function bookingToCampaignId(bookingId: string): string {
  return `booking-${bookingId}`;
}

export function activeBookingsAsCampaigns(
  bookings: StoredAdBooking[],
): Array<{
  id: string;
  title: string;
  client: string;
  description?: string;
  duration: string;
  url: string;
  active: boolean;
  schedule: { days: number[]; startTime: string; endTime: string };
}> {
  return bookings
    .filter((b) => (b.status === "active" || b.status === "approved") && b.spotUrl)
    .map((b) => ({
      id: b.campaignId ?? bookingToCampaignId(b.id),
      title: b.title,
      client: b.clientName,
      description: `Reklamný slot: ${b.slotTitle} · ${b.playsPerDay}×/deň`,
      duration: "0:30",
      url: b.spotUrl!,
      active: true,
      schedule: {
        days: b.days,
        startTime: b.startTime,
        endTime: b.endTime,
      },
    }));
}

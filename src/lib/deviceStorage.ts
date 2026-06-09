const DEVICE_ID_KEY = "webove-radio:deviceId";
const DEVICE_TOKEN_KEY = "webove-radio:deviceToken";
const DEVICE_VENUE_KEY = "webove-radio:deviceVenueName";

export type StoredDeviceCredentials = {
  deviceId: string;
  token: string;
  venueName?: string;
};

export function getStoredDevice(): StoredDeviceCredentials | null {
  try {
    const deviceId = localStorage.getItem(DEVICE_ID_KEY);
    const token = localStorage.getItem(DEVICE_TOKEN_KEY);
    if (!deviceId || !token) return null;
    return {
      deviceId,
      token,
      venueName: localStorage.getItem(DEVICE_VENUE_KEY) ?? undefined,
    };
  } catch {
    return null;
  }
}

export function saveStoredDevice(creds: StoredDeviceCredentials): void {
  localStorage.setItem(DEVICE_ID_KEY, creds.deviceId);
  localStorage.setItem(DEVICE_TOKEN_KEY, creds.token);
  if (creds.venueName) {
    localStorage.setItem(DEVICE_VENUE_KEY, creds.venueName);
  }
}

export function clearStoredDevice(): void {
  localStorage.removeItem(DEVICE_ID_KEY);
  localStorage.removeItem(DEVICE_TOKEN_KEY);
  localStorage.removeItem(DEVICE_VENUE_KEY);
}

export function deviceHeaders(): Record<string, string> {
  const creds = getStoredDevice();
  if (!creds) return {};
  return {
    "X-Device-Id": creds.deviceId,
    "X-Device-Token": creds.token,
  };
}

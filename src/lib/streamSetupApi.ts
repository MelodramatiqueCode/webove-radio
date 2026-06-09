import { getAuthToken } from "./auth";

export type StreamSetupInfo = {
  origin: string;
  mountUrl: string | null;
  encoderConfigured: boolean;
  listenPaths: {
    webSync: string;
    icecast: string | null;
  };
  encoderPath: string;
  icecastExample: string;
};

function authHeaders(): HeadersInit {
  const token = getAuthToken();
  return token ? { Authorization: `Bearer ${token}` } : {};
}

export async function fetchStreamSetup(): Promise<StreamSetupInfo | null> {
  const res = await fetch("/api/stream?mode=setup", { headers: authHeaders() });
  if (!res.ok) return null;
  return res.json() as Promise<StreamSetupInfo>;
}

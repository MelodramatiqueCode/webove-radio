import { getAuthToken } from "./auth";
import {
  contractPdfDownloadUrl,
} from "./complianceApi";
import {
  downloadContractPdfLocal,
  getContractPdfLocal,
  hasContractPdfLocal,
  saveContractPdfLocal,
} from "./contractFiles";

export async function storeContractPdf(
  userId: string,
  kind: string,
  file: File,
): Promise<void> {
  await saveContractPdfLocal(userId, kind, file);
}

export async function contractHasPdf(
  userId: string,
  kind: string,
): Promise<boolean> {
  if (await hasContractPdfLocal(userId, kind)) return true;
  const token = getAuthToken();
  if (!token) return false;
  try {
    const res = await fetch(contractPdfDownloadUrl(userId, kind), {
      method: "HEAD",
      headers: { Authorization: `Bearer ${token}` },
    });
    return res.ok;
  } catch {
    return false;
  }
}

export async function downloadContractPdf(
  userId: string,
  kind: string,
  fallbackName?: string,
): Promise<void> {
  const local = await getContractPdfLocal(userId, kind);
  if (local) {
    const url = URL.createObjectURL(local.blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = local.fileName;
    a.click();
    URL.revokeObjectURL(url);
    return;
  }

  const token = getAuthToken();
  if (!token) return;

  const res = await fetch(contractPdfDownloadUrl(userId, kind), {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) return;

  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = fallbackName ?? `${kind}.pdf`;
  a.click();
  URL.revokeObjectURL(url);
}

export { downloadContractPdfLocal };

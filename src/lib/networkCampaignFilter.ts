import type { Campaign, DeviceConfigResponse } from "../types";

export function filterCampaignsForDevice(
  campaigns: Campaign[],
  config: DeviceConfigResponse | null,
): Campaign[] {
  if (!config?.campaignIds?.length) return campaigns;
  const allowed = new Set(config.campaignIds);
  return campaigns.filter((c) => allowed.has(c.id));
}

import { apiClient } from "./client";
import type { Promotion } from "@/types/api";

export interface RuleVersionSummary {
  version: number;
  count: number;
  created_at: string;
}

export interface PublishedPromotionsSnapshot {
  version: number;
  rules: Promotion[];
  created_at: string | null;
}

export const promotionsApi = {
  async listVersions(): Promise<RuleVersionSummary[]> {
    const { data } = await apiClient.get<RuleVersionSummary[]>("/promotions/versions");
    return data;
  },

  async getPublishedSnapshot(): Promise<PublishedPromotionsSnapshot> {
    const versions = await promotionsApi.listVersions();
    if (!versions.length) {
      return { version: 0, rules: [], created_at: null };
    }
    const latest = versions[0];
    const { data } = await apiClient.get<{
      version: number;
      rules: Promotion[];
      created_at: string;
    }>(`/promotions/versions/${latest.version}`);
    return data;
  },
};

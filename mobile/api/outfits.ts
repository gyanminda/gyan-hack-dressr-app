import { apiClient } from './client';
import type {
  FeedFilter,
  OutfitFull,
  OutfitListResponse,
} from '@/types';

export async function getHomeFeed(limit = 20): Promise<OutfitListResponse> {
  const { data } = await apiClient.get<OutfitListResponse>('/home-feed', {
    params: { limit },
  });
  return data;
}

export async function getExplore(
  filter: FeedFilter = 'trending',
  limit = 20,
): Promise<OutfitListResponse> {
  const { data } = await apiClient.get<OutfitListResponse>('/explore', {
    params: { filter, limit },
  });
  return data;
}

export async function getMyOutfits(options?: {
  filter?: FeedFilter | 'all';
  cursor?: string;
  limit?: number;
}): Promise<OutfitListResponse> {
  const { data } = await apiClient.get<OutfitListResponse>('/my-outfits', {
    params: {
      filter: options?.filter ?? 'all',
      cursor: options?.cursor,
      limit: options?.limit ?? 20,
    },
  });
  return data;
}

export type MyOutfitCounts = {
  all: number;
  /** Distinct style values generated — 0 to 3 (Traditional / Modern / Fusion). */
  styles_count?: number;
  /** Count per event key (wedding, office, …). */
  [event: string]: number | undefined;
};

export async function getMyOutfitCounts(): Promise<MyOutfitCounts> {
  const { data } = await apiClient.get<MyOutfitCounts>('/my-outfits/counts');
  return data;
}

export async function getSavedOutfits(limit = 20): Promise<OutfitListResponse> {
  const { data } = await apiClient.get<OutfitListResponse>('/saved-outfits', {
    params: { limit },
  });
  return data;
}

export async function getOutfit(id: string): Promise<OutfitFull> {
  const { data } = await apiClient.get<OutfitFull>(`/outfits/${id}`);
  return data;
}

export async function saveOutfit(outfitId: string): Promise<void> {
  await apiClient.post('/save-outfit', { outfit_id: outfitId });
}

export async function unsaveOutfit(outfitId: string): Promise<void> {
  await apiClient.delete(`/saved-outfits/${outfitId}`);
}

export async function deleteOutfit(outfitId: string): Promise<void> {
  await apiClient.delete(`/outfits/${outfitId}`);
}

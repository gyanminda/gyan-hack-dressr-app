import { apiClient } from './client';
import type {
  GenerateOutfitsResponse,
  Style,
  UserAttributes,
  Event,
} from '@/types';

export type UploadUrlResponse = {
  upload_url: string;
  public_url: string;
  expires_in: number;
};

export async function getUploadUrl(
  filename: string,
  contentType: string,
): Promise<UploadUrlResponse> {
  const { data } = await apiClient.post<UploadUrlResponse>('/upload-url', {
    filename,
    content_type: contentType,
  });
  return data;
}

export async function analyzeUser(photoUrl: string): Promise<UserAttributes> {
  const { data } = await apiClient.post<UserAttributes>('/analyze-user', {
    photo_url: photoUrl,
  });
  return data;
}

export async function generateOutfits(params: {
  photoUrl: string;
  userAttributes: UserAttributes;
  event: Event;
  style: Style;
  count?: number;
}): Promise<GenerateOutfitsResponse> {
  const { data } = await apiClient.post<GenerateOutfitsResponse>(
    '/generate-outfits',
    {
      photo_url: params.photoUrl,
      user_attributes: params.userAttributes,
      event: params.event,
      style: params.style,
      count: params.count ?? 3,
    },
    { timeout: 60_000 },
  );
  return data;
}

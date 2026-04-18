import { apiClient } from './client';

export type ConsentStatus = {
  given: boolean;
  consented_at?: string | null;
  consent_version?: string | null;
  revoked_at?: string | null;
  date_of_birth?: string | null;
  parental_consent_required: boolean;
  parental_consent_verified: boolean;
};

export type MeResponse = {
  uid: string;
  email?: string | null;
  name?: string | null;
  avatar_url?: string | null;
  consent: ConsentStatus;
  account_state: 'active' | 'pending_deletion';
  scheduled_deletion_at?: string | null;
};

export async function getMe(): Promise<MeResponse> {
  const { data } = await apiClient.get<MeResponse>('/me');
  return data;
}

export async function giveConsent(
  consentVersion: string,
  dateOfBirth?: string,
): Promise<MeResponse> {
  const { data } = await apiClient.post<MeResponse>('/me/consent', {
    consent_version: consentVersion,
    date_of_birth: dateOfBirth,
  });
  return data;
}

export async function revokeConsent(): Promise<MeResponse> {
  const { data } = await apiClient.delete<MeResponse>('/me/consent');
  return data;
}

export type ParentalVerificationStartResponse = {
  success: boolean;
  parent_email: string;
  expires_at: string;
};

export async function startParentalVerification(
  parentEmail: string,
): Promise<ParentalVerificationStartResponse> {
  const { data } = await apiClient.post<ParentalVerificationStartResponse>(
    '/me/parental-verification/start',
    { parent_email: parentEmail },
  );
  return data;
}

export async function setAvatar(photoUrl: string): Promise<MeResponse> {
  const { data } = await apiClient.put<MeResponse>('/me/avatar', {
    photo_url: photoUrl,
  });
  return data;
}

export async function exportMe(): Promise<unknown> {
  const { data } = await apiClient.get('/me/export');
  return data;
}

export type DeleteAccountResponse = {
  success: boolean;
  scheduled_for: string;
  grace_days: number;
};

export async function deleteMe(reason?: string): Promise<DeleteAccountResponse> {
  const { data } = await apiClient.request<DeleteAccountResponse>({
    method: 'DELETE',
    url: '/me',
    data: { reason: reason ?? null },
  });
  return data;
}

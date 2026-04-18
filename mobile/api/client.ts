import axios, { AxiosError, AxiosInstance } from 'axios';
import { auth } from '@/lib/firebase';
import type { ApiErrorBody } from '@/types';

const rawBase =
  process.env.EXPO_PUBLIC_API_BASE_URL?.replace(/\/+$/, '') ??
  'http://localhost:8088';

// Every route lives under /v1. Mobile should never target an unversioned
// endpoint — if the backend rolls /v2, we bump this suffix in one place.
const baseURL = `${rawBase}/v1`;

export const apiClient: AxiosInstance = axios.create({
  baseURL,
  timeout: 40_000,
});

apiClient.interceptors.request.use(async (config) => {
  const user = auth?.currentUser ?? null;
  if (user) {
    try {
      const token = await user.getIdToken();
      config.headers = config.headers ?? {};
      (config.headers as Record<string, string>).Authorization = `Bearer ${token}`;
    } catch (e) {
      console.warn('Failed to attach Firebase ID token', e);
    }
  }
  return config;
});

export type ApiError = {
  code: string;
  message: string;
  requestId?: string;
  status?: number;
};

export function toApiError(err: unknown): ApiError {
  if (axios.isAxiosError(err)) {
    const ax = err as AxiosError<ApiErrorBody>;
    const body = ax.response?.data;
    if (body?.error) {
      return {
        code: body.error.code,
        message: body.error.message,
        requestId: body.error.request_id,
        status: ax.response?.status,
      };
    }
    return {
      code: 'NETWORK_ERROR',
      message: ax.message || 'Request failed',
      status: ax.response?.status,
    };
  }
  return {
    code: 'UNKNOWN',
    message: err instanceof Error ? err.message : String(err),
  };
}

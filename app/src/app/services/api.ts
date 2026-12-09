import { Injectable } from '@angular/core';

export const SESSION_TOKEN_KEY = 'dc_access_token';
const API_BASE_URL = '/api';

/**
 * Pure Fetch-based REST client (zero RxJS / HttpClient).
 * Uses relative /api requests proxied via src/proxy.conf.json in development.
 */
@Injectable({ providedIn: 'root' })
export class Api {
  private unauthorizedHandler: (() => void) | null = null;

  registerUnauthorizedHandler(handler: () => void): void {
    this.unauthorizedHandler = handler;
  }

  getToken(): string | null {
    return window.sessionStorage.getItem(SESSION_TOKEN_KEY);
  }

  async request<T>(
    method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE',
    path: string,
    body?: unknown
  ): Promise<T> {
    const headers: Record<string, string> = {};
    const token = this.getToken();

    if (token) {
      headers['Authorization'] = `Bearer ${token}`;
    }
    if (body !== undefined) {
      headers['Content-Type'] = 'application/json';
    }

    const response = await fetch(`${API_BASE_URL}${path}`, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined
    });

    const data = response.status === 204 ? null : await response.json().catch(() => null);

    if (!response.ok) {
      if (response.status === 401 && path !== '/auth/login' && this.unauthorizedHandler) {
        this.unauthorizedHandler();
      }
      const message =
        data && typeof data === 'object' && 'error' in data && typeof data.error === 'string'
          ? data.error
          : `HTTP fout (${response.status})`;
      throw new Error(message);
    }

    return data as T;
  }

  get<T>(path: string): Promise<T> {
    return this.request<T>('GET', path);
  }

  post<T>(path: string, body?: unknown): Promise<T> {
    return this.request<T>('POST', path, body);
  }

  put<T>(path: string, body?: unknown): Promise<T> {
    return this.request<T>('PUT', path, body);
  }

  patch<T>(path: string, body?: unknown): Promise<T> {
    return this.request<T>('PATCH', path, body);
  }

  delete<T>(path: string): Promise<T> {
    return this.request<T>('DELETE', path);
  }
}

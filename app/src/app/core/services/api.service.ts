import { Injectable } from '@angular/core';
import { API_BASE_URL, SESSION_TOKEN_KEY } from '../config';

/**
 * Pure Fetch-based REST client (zero RxJS / HttpClient).
 * Reads the JWT strictly from sessionStorage so sessions remain tab-scoped.
 */
@Injectable({ providedIn: 'root' })
export class ApiService {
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

    const data = await response.json().catch(() => null);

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

import { Injectable, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { Badge } from '../models/badge';
import { ServerRoom } from '../models/server-room';
import { User, UserRole } from '../models/user';
import { Api, SESSION_TOKEN_KEY } from './api';

export { SESSION_TOKEN_KEY };

interface AuthResponse {
  token?: string;
  user: User;
  badge?: Badge | null;
  rooms?: ServerRoom[];
}

/**
 * Signal-driven authentication service storing JWT solely in sessionStorage.
 * No RxJS observables or subjects are used anywhere.
 */
@Injectable({ providedIn: 'root' })
export class Auth {
  private readonly api = inject(Api);
  private readonly router = inject(Router);

  private readonly _currentUser = signal<User | null>(null);
  private readonly _currentBadge = signal<Badge | null>(null);
  private readonly _currentRooms = signal<ServerRoom[]>([]);
  private readonly _isInitialized = signal<boolean>(false);

  private initPromise: Promise<void> | null = null;

  readonly currentUser = this._currentUser.asReadonly();
  readonly currentBadge = this._currentBadge.asReadonly();
  readonly currentRooms = this._currentRooms.asReadonly();
  readonly isInitialized = this._isInitialized.asReadonly();

  readonly isAuthenticated = computed(() => this._currentUser() !== null);
  readonly role = computed<UserRole | null>(() => this._currentUser()?.role ?? null);

  constructor() {
    this.api.registerUnauthorizedHandler(() => {
      this.clearSessionState();
      void this.router.navigateByUrl('/login');
    });
  }

  getToken(): string | null {
    return window.sessionStorage.getItem(SESSION_TOKEN_KEY);
  }

  async initSession(): Promise<void> {
    if (this._isInitialized()) return;
    if (this.initPromise) return this.initPromise;

    this.initPromise = (async () => {
      const token = this.getToken();
      if (!token) {
        this.clearSessionState();
        this._isInitialized.set(true);
        return;
      }

      try {
        const me = await this.api.get<AuthResponse>('/auth/me');
        this.applyAuthPayload(me);
      } catch {
        this.clearSessionState();
      } finally {
        this._isInitialized.set(true);
        this.initPromise = null;
      }
    })();

    return this.initPromise;
  }

  async login(email: string, password: string): Promise<User> {
    const res = await this.api.post<AuthResponse>('/auth/login', { email, password });
    if (res.token) {
      window.sessionStorage.setItem(SESSION_TOKEN_KEY, res.token);
    }
    this.applyAuthPayload(res);
    this._isInitialized.set(true);
    return res.user;
  }

  async refreshMe(): Promise<void> {
    if (!this.getToken()) return;
    try {
      const me = await this.api.get<AuthResponse>('/auth/me');
      this.applyAuthPayload(me);
    } catch {
      // 401 handler already logs out if token expired
    }
  }

  applyAuthPayload(payload: AuthResponse): void {
    this._currentUser.set(payload.user);
    this._currentBadge.set(payload.badge ?? null);
    this._currentRooms.set(payload.rooms ?? []);
  }

  logout(): void {
    this.clearSessionState();
    void this.router.navigateByUrl('/login');
  }

  getDefaultRouteForRole(role: UserRole | null): string {
    if (role === 'badgeowner') return '/profile';
    return '/dashboard';
  }

  private clearSessionState(): void {
    window.sessionStorage.removeItem(SESSION_TOKEN_KEY);
    this._currentUser.set(null);
    this._currentBadge.set(null);
    this._currentRooms.set([]);
  }
}

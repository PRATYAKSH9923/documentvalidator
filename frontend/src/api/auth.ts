import type { LoginRequest, LoginResponse } from '@dv/shared';
import { request } from './client';

export const login = (body: LoginRequest): Promise<LoginResponse> => request<LoginResponse>('/api/auth/login', { method: 'POST', json: body });
export const logout = (): Promise<void> => request<void>('/api/auth/logout', { method: 'POST' });

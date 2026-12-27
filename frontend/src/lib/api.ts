const API_BASE = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000/api/v1';

export function getAccessToken(): string | null {
  if (typeof window === 'undefined') return null;
  return localStorage.getItem('augnexis_access_token');
}

export function setAuthTokens(accessToken: string, refreshToken: string) {
  localStorage.setItem('augnexis_access_token', accessToken);
  localStorage.setItem('augnexis_refresh_token', refreshToken);
}

export function clearAuthTokens() {
  localStorage.removeItem('augnexis_access_token');
  localStorage.removeItem('augnexis_refresh_token');
  localStorage.removeItem('augnexis_user');
}

export async function apiFetch<T = any>(path: string, options: RequestInit = {}): Promise<T> {
  const token = getAccessToken();
  const headers: Record<string, string> = {
    ...(options.body instanceof FormData ? {} : { 'Content-Type': 'application/json' }),
    ...(options.headers as Record<string, string>),
  };
  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }

  let res = await fetch(`${API_BASE}${path}`, { ...options, headers });

  // Automatic rotating refresh token retry on 401
  if (res.status === 401 && typeof window !== 'undefined') {
    const refreshToken = localStorage.getItem('augnexis_refresh_token');
    if (refreshToken) {
      const refRes = await fetch(`${API_BASE}/auth/refresh`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refreshToken }),
      });
      if (refRes.ok) {
        const data = await refRes.json();
        setAuthTokens(data.accessToken, data.refreshToken);
        headers['Authorization'] = `Bearer ${data.accessToken}`;
        res = await fetch(`${API_BASE}${path}`, { ...options, headers });
      } else {
        clearAuthTokens();
      }
    }
  }

  if (!res.ok) {
    const errBody = await res.json().catch(() => ({ message: res.statusText }));
    throw new Error(errBody.message || `API Error ${res.status}`);
  }

  const contentType = res.headers.get('content-type') || '';
  if (contentType.includes('application/json')) {
    return res.json();
  }
  return res as unknown as T;
}

export function getApiBase(): string {
  return API_BASE;
}

export class ApiError extends Error {
  constructor(message: string, public readonly status: number) { super(message); }
}
export type TokenGetter = () => Promise<string | null>;

export function createApiClient(baseUrl: string, getToken: TokenGetter, localDevelopment = false) {
  const base = baseUrl.trim().replace(/\/$/, '');
  if (base) {
    const parsed = new URL(base);
    if (!['https:', 'http:'].includes(parsed.protocol) || parsed.username || parsed.password || parsed.search || parsed.hash || parsed.pathname !== '/') {
      throw new Error('VITE_API_BASE_URL must be an HTTP(S) origin without a path.');
    }
  }
  async function request(path: string, options: RequestInit = {}) {
    if (!path.startsWith('/api/') || path.includes('..')) throw new Error('Invalid API path.');
    const token = await getToken();
    if (!token && !localDevelopment) throw new ApiError('Your session has expired. Sign in again to continue.', 401);
    const headers = new Headers(options.headers);
    if (token) headers.set('Authorization', `Bearer ${token}`);
    const response = await fetch(`${base}${path}`, {...options, headers, credentials: 'omit', cache: 'no-store'});
    if (!response.ok) {
      const body = await response.json().catch(() => null);
      const fallback = response.status === 401 ? 'Your session has expired. Sign in again to continue.'
        : response.status === 403 ? 'You do not have access to this review.' : `Request failed (${response.status}).`;
      throw new ApiError(typeof body?.error === 'string' ? body.error : fallback, response.status);
    }
    return response;
  }
  return {
    async json<T>(path: string, options?: RequestInit): Promise<T> {
      const response = await request(path, options);
      if (!response.headers.get('content-type')?.includes('application/json')) throw new Error('The API returned an unexpected response. Check the API address.');
      return response.json();
    },
    async blob(path: string, options?: RequestInit) { return (await request(path, options)).blob(); },
  };
}

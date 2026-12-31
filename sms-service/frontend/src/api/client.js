const TOKEN_KEY = 'sms_platform_jwt';
const BASE_PATH = (import.meta.env.BASE_URL || '/').replace(/\/$/, '');

export const getAuthToken = () => localStorage.getItem(TOKEN_KEY);
export const setAuthToken = (t) => (t ? localStorage.setItem(TOKEN_KEY, t) : localStorage.removeItem(TOKEN_KEY));

export async function apiRequest(path, { method = 'GET', body, headers = {} } = {}) {
  const token = getAuthToken();
  const fullPath = path.startsWith('/') ? `${BASE_PATH}${path}` : path;
  const res = await fetch(fullPath, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...headers,
    },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (res.status === 401 && path !== '/api/auth/login' && path !== '/api/auth/2fa/verify') {
      setAuthToken(null);
      if (!window.location.pathname.endsWith('/login')) window.location.href = `${BASE_PATH}/login`;
    }
    const err = new Error(data?.error?.message || `Request failed (${res.status})`);
    err.status = res.status;
    throw err;
  }
  return data;
}

export const api = {
  login: (p) => apiRequest('/api/auth/login', { method: 'POST', body: p }),
  verify2fa: (p) => apiRequest('/api/auth/2fa/verify', { method: 'POST', body: p }),
  me: () => apiRequest('/api/auth/me'),
  setup2fa: () => apiRequest('/api/auth/2fa/setup', { method: 'POST' }),
  enable2fa: (code) => apiRequest('/api/auth/2fa/enable', { method: 'POST', body: { code } }),
  disable2fa: (password) => apiRequest('/api/auth/2fa/disable', { method: 'POST', body: { password } }),
  changePassword: (p) => apiRequest('/api/auth/change-password', { method: 'POST', body: p }),

  listGateways: () => apiRequest('/api/gateways'),
  createGateway: (p) => apiRequest('/api/gateways', { method: 'POST', body: p }),
  updateGateway: (id, p) => apiRequest(`/api/gateways/${id}`, { method: 'PATCH', body: p }),
  deleteGateway: (id) => apiRequest(`/api/gateways/${id}`, { method: 'DELETE' }),
  pairGateway: (id) => apiRequest(`/api/gateways/${id}/pair`, { method: 'POST' }),
  testSend: (id, p) => apiRequest(`/api/gateways/${id}/test-send`, { method: 'POST', body: p }),
  createToken: (gwId, name) => apiRequest(`/api/gateways/${gwId}/tokens`, { method: 'POST', body: { name } }),
  revokeToken: (tokenId) => apiRequest(`/api/gateways/tokens/${tokenId}`, { method: 'DELETE' }),

  listMessages: (params = {}) => {
    const qs = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => {
      if (v !== undefined && v !== null && v !== '') qs.set(k, String(v));
    });
    return apiRequest(`/api/messages?${qs.toString()}`);
  },
  retryMessage: (id) => apiRequest(`/api/messages/${id}/retry`, { method: 'POST' }),
  getAnalytics: (days = 7) => apiRequest(`/api/analytics/overview?days=${days}`),
};

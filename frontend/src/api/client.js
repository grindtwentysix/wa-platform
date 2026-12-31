const TOKEN_KEY = 'wa_platform_jwt';

export function getAuthToken() {
  return localStorage.getItem(TOKEN_KEY);
}

export function setAuthToken(token) {
  if (token) {
    localStorage.setItem(TOKEN_KEY, token);
  } else {
    localStorage.removeItem(TOKEN_KEY);
  }
}

export async function apiRequest(path, { method = 'GET', body, headers = {} } = {}) {
  const token = getAuthToken();
  const res = await fetch(path, {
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
      if (window.location.pathname !== '/login') {
        window.location.href = '/login';
      }
    }
    const err = new Error(data?.error?.message || `Request failed (${res.status})`);
    err.status = res.status;
    err.code = data?.error?.code;
    throw err;
  }

  return data;
}

export const api = {
  // Auth
  login: (payload) => apiRequest('/api/auth/login', { method: 'POST', body: payload }),
  verify2fa: (payload) => apiRequest('/api/auth/2fa/verify', { method: 'POST', body: payload }),
  me: () => apiRequest('/api/auth/me'),
  setup2fa: () => apiRequest('/api/auth/2fa/setup', { method: 'POST' }),
  enable2fa: (code) => apiRequest('/api/auth/2fa/enable', { method: 'POST', body: { code } }),
  disable2fa: (password) => apiRequest('/api/auth/2fa/disable', { method: 'POST', body: { password } }),
  changePassword: (payload) => apiRequest('/api/auth/change-password', { method: 'POST', body: payload }),

  // Devices
  listDevices: () => apiRequest('/api/devices'),
  createDevice: (payload) => apiRequest('/api/devices', { method: 'POST', body: payload }),
  updateDevice: (id, payload) => apiRequest(`/api/devices/${id}`, { method: 'PATCH', body: payload }),
  deleteDevice: (id) => apiRequest(`/api/devices/${id}`, { method: 'DELETE' }),
  connectDevice: (id) => apiRequest(`/api/devices/${id}/connect`, { method: 'POST' }),
  disconnectDevice: (id) => apiRequest(`/api/devices/${id}/disconnect`, { method: 'POST' }),
  logoutDevice: (id) => apiRequest(`/api/devices/${id}/logout`, { method: 'POST' }),
  testSend: (id, payload) => apiRequest(`/api/devices/${id}/test-send`, { method: 'POST', body: payload }),

  // Tokens
  createToken: (deviceId, name) =>
    apiRequest(`/api/devices/${deviceId}/tokens`, { method: 'POST', body: { name } }),
  revokeToken: (tokenId) => apiRequest(`/api/tokens/${tokenId}`, { method: 'DELETE' }),

  // Logs & Analytics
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

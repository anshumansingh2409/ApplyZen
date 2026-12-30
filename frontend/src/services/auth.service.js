import api from './api';

const SESSION_DURATION_MS = 6 * 60 * 60 * 1000; // 6 hours
const SESSION_EXPIRY_KEY = 'applyzen_session_expires_at';

function decodeJwtExpiryMs(token) {
  try {
    const parts = token.split('.');
    if (parts.length !== 3) return null;
    const base64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const padded = base64.padEnd(base64.length + ((4 - (base64.length % 4)) % 4), '=');
    const payload = JSON.parse(atob(padded));
    return typeof payload?.exp === 'number' ? payload.exp * 1000 : null;
  } catch {
    return null;
  }
}

function persistSession(accessToken, user) {
  localStorage.setItem('applyzen_token', accessToken);
  if (user) {
    localStorage.setItem('applyzen_user', JSON.stringify(user));
  }
  const jwtExpMs = decodeJwtExpiryMs(accessToken);
  const sixHourExpMs = Date.now() + SESSION_DURATION_MS;
  // Enforce the shorter of 6 hours or server JWT expiry
  const expiresAt = jwtExpMs ? Math.min(jwtExpMs, sixHourExpMs) : sixHourExpMs;
  localStorage.setItem(SESSION_EXPIRY_KEY, String(expiresAt));
}

export const authService = {
  SESSION_DURATION_MS,

  /**
   * Fires a non-blocking /health ping to wake up a sleeping cloud backend
   * before the user clicks Login/Signup.
   */
  warmupServer() {
    try {
      const base = api.defaults.baseURL || '';
      if (!/^https?:\/\//i.test(base)) return;
      const healthUrl = base.replace(/\/api\/v1\/?$/i, '') + '/health';
      fetch(healthUrl, { method: 'GET', cache: 'no-store' }).catch(() => {});
    } catch {}
  },

  async signup(email, password, full_name, username) {
    const res = await api.post('/auth/signup', { email, password, full_name, username });
    if (res.data.access_token) {
      persistSession(res.data.access_token, res.data.user);
    }
    return res.data;
  },

  async login(identifier, password) {
    const res = await api.post('/auth/login', {
      username_or_email: identifier,
      email: identifier,
      username: identifier,
      password
    });
    if (res.data.access_token) {
      persistSession(res.data.access_token, res.data.user);
    }
    return res.data;
  },

  async googleAuth(payload) {
    const res = await api.post('/auth/google', payload);
    if (res.data.access_token) {
      persistSession(res.data.access_token, res.data.user);
    }
    return res.data;
  },

  async microsoftAuth(payload) {
    const res = await api.post('/auth/microsoft', payload);
    if (res.data.access_token) {
      persistSession(res.data.access_token, res.data.user);
    }
    return res.data;
  },

  async verifyEmail({ token, email, otp }) {
    const res = await api.post('/auth/verify-email', { token, email, otp });
    if (res.data.access_token) {
      persistSession(res.data.access_token, res.data.user);
    }
    return res.data;
  },

  async resendVerification(email) {
    const res = await api.post('/auth/resend-verification', { email });
    return res.data;
  },

  async forgotPassword(email) {
    const res = await api.post('/auth/forgot-password', { email });
    return res.data;
  },

  async resetPassword({ email, otp, token, new_password }) {
    const res = await api.post('/auth/reset-password', { email, otp, token, new_password });
    return res.data;
  },

  async getMe() {
    const res = await api.get('/auth/me');
    return res.data;
  },

  getSessionExpiry() {
    const raw = localStorage.getItem(SESSION_EXPIRY_KEY);
    if (raw) {
      const parsed = Number(raw);
      if (!Number.isNaN(parsed) && parsed > 0) return parsed;
    }
    const token = localStorage.getItem('applyzen_token');
    if (!token) return null;
    const jwtExp = decodeJwtExpiryMs(token);
    if (jwtExp) {
      localStorage.setItem(SESSION_EXPIRY_KEY, String(jwtExp));
      return jwtExp;
    }
    return null;
  },

  isSessionExpired() {
    const expiresAt = this.getSessionExpiry();
    if (!expiresAt) return false;
    return Date.now() >= expiresAt;
  },

  logout() {
    localStorage.removeItem('applyzen_token');
    localStorage.removeItem('applyzen_user');
    localStorage.removeItem(SESSION_EXPIRY_KEY);
    localStorage.removeItem('applyzen_cached_opportunities');
  },

  getCurrentUser() {
    const token = localStorage.getItem('applyzen_token');
    if (!token || this.isSessionExpired()) {
      return null;
    }
    try {
      const userStr = localStorage.getItem('applyzen_user');
      return userStr ? JSON.parse(userStr) : null;
    } catch {
      return null;
    }
  },

  isAuthenticated() {
    const token = localStorage.getItem('applyzen_token');
    if (!token) return false;
    if (this.isSessionExpired()) {
      this.logout();
      return false;
    }
    return true;
  }
};

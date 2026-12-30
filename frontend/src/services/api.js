import axios from 'axios';

const api = axios.create({
  baseURL: import.meta.env.VITE_API_BASE_URL || '/api/v1',
  timeout: 60000,
  headers: {
    'Content-Type': 'application/json',
  },
});

// Request interceptor to attach JWT token
api.interceptors.request.use(
  (config) => {
    const token = localStorage.getItem('applyzen_token');
    if (token) {
      config.headers.Authorization = `Bearer ${token}`;
    }
    return config;
  },
  (error) => Promise.reject(error)
);

// Response interceptor for session expiration
api.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error.response && error.response.status === 401) {
      // Clear token ONLY on genuine server 401 (expired/invalid JWT)
      const path = window.location.pathname;
      if (
        !path.startsWith('/login') &&
        !path.startsWith('/signup') &&
        !path.startsWith('/forgot-password') &&
        !path.startsWith('/verify-email') &&
        path !== '/'
      ) {
        localStorage.removeItem('applyzen_token');
        localStorage.removeItem('applyzen_user');
        localStorage.removeItem('applyzen_session_expires_at');
        window.location.href = '/login';
      }
    }
    return Promise.reject(error);
  }
);

export default api;

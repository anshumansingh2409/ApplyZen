import api from './api';
import { authService } from './auth.service';

const OAUTH_STORAGE_KEY = 'applyzen_ms_oauth_result';

/**
 * Microsoft Outlook & Office 365 OAuth 2.0 Client (Microsoft Identity Platform)
 */
export const microsoftAuthClient = {
  getClientId() {
    const id = import.meta.env.VITE_MICROSOFT_CLIENT_ID || localStorage.getItem('applyzen_microsoft_client_id');
    if (!id || id.trim() === 'ea64387d-8153-43bb-a3ee-8ecf62c8e3aa' || id.includes('your_microsoft_client_id')) {
      return '';
    }
    return id.trim();
  },

  setClientId(clientId) {
    if (clientId) {
      localStorage.setItem('applyzen_microsoft_client_id', clientId.trim());
    }
  },

  getRedirectUri() {
    return `${window.location.origin}/auth/callback`;
  },

  /**
   * Opens Microsoft OAuth popup and listens via postMessage, BroadcastChannel,
   * localStorage fallback, and direct URL polling (resilient against COOP / popup isolation).
   */
  _openOAuthPopup({ url, redirectUri, onToken, onError }) {
    const width = 550;
    const height = 680;
    const left = window.screenX + (window.outerWidth - width) / 2;
    const top = window.screenY + (window.outerHeight - height) / 2;

    try {
      localStorage.removeItem(OAUTH_STORAGE_KEY);
    } catch {}

    const popup = window.open(
      url,
      'applyzen_microsoft_auth',
      `width=${width},height=${height},left=${left},top=${top},status=0,toolbar=0,menubar=0,location=1`
    );

    if (!popup || popup.closed || typeof popup.closed === 'undefined') {
      onError?.('Popup blocked! Please allow popups for this site and try again.');
      return;
    }

    let resolved = false;
    let bc = null;

    const cleanup = () => {
      window.removeEventListener('message', messageListener);
      window.removeEventListener('storage', storageListener);
      clearInterval(timer);
      if (bc) {
        try { bc.close(); } catch {}
        bc = null;
      }
      try {
        if (!popup.closed) popup.close();
      } catch {}
    };

    const handleResult = (data) => {
      if (resolved || !data) return;
      if (data.type === 'MICROSOFT_AUTH_SUCCESS' && (data.access_token || data.code)) {
        resolved = true;
        cleanup();
        try { localStorage.removeItem(OAUTH_STORAGE_KEY); } catch {}
        onToken({ access_token: data.access_token, code: data.code });
      } else if (data.type === 'MICROSOFT_AUTH_ERROR') {
        resolved = true;
        cleanup();
        try { localStorage.removeItem(OAUTH_STORAGE_KEY); } catch {}
        onError?.(data.error || 'Microsoft authentication failed.');
      }
    };

    const messageListener = (event) => {
      if (event.origin !== window.location.origin) return;
      handleResult(event.data);
    };

    const storageListener = (event) => {
      if (event.key !== OAUTH_STORAGE_KEY || !event.newValue) return;
      try {
        handleResult(JSON.parse(event.newValue));
      } catch {}
    };

    window.addEventListener('message', messageListener);
    window.addEventListener('storage', storageListener);

    if (typeof BroadcastChannel !== 'undefined') {
      try {
        bc = new BroadcastChannel('applyzen_oauth');
        bc.onmessage = (event) => handleResult(event.data);
      } catch {}
    }

    const timer = setInterval(() => {
      if (resolved) {
        clearInterval(timer);
        return;
      }

      // Check localStorage relay in case opener was severed by COOP
      try {
        const stored = localStorage.getItem(OAUTH_STORAGE_KEY);
        if (stored) {
          handleResult(JSON.parse(stored));
          return;
        }
      } catch {}

      if (popup.closed) {
        clearInterval(timer);
        // Brief grace period for postMessage/storage delivery right as popup closes
        setTimeout(() => {
          if (!resolved) {
            try {
              const storedAfterClose = localStorage.getItem(OAUTH_STORAGE_KEY);
              if (storedAfterClose) {
                handleResult(JSON.parse(storedAfterClose));
                return;
              }
            } catch {}
            cleanup();
            onError?.('Microsoft login window was closed before completion.');
          }
        }, 400);
        return;
      }

      try {
        if (popup.location.href.startsWith(redirectUri)) {
          const hash = popup.location.hash.substring(1);
          const params = new URLSearchParams(hash || popup.location.search);
          const token = params.get('access_token');
          const code = params.get('code');
          const error = params.get('error_description') || params.get('error');

          if (token || code) {
            handleResult({ type: 'MICROSOFT_AUTH_SUCCESS', access_token: token, code });
          } else if (error) {
            handleResult({ type: 'MICROSOFT_AUTH_ERROR', error });
          } else {
            handleResult({ type: 'MICROSOFT_AUTH_ERROR', error: 'No authentication token received from Microsoft.' });
          }
        }
      } catch {
        // Cross-origin restriction until redirected back to our domain
      }
    }, 400);
  },

  /**
   * Starts Microsoft / Outlook Sign-in / Sign-up flow
   */
  startOAuthFlow({ mode = 'login', onSuccess, onError, onNeedsClientId }) {
    const clientId = this.getClientId();

    if (!clientId) {
      if (onNeedsClientId) {
        onNeedsClientId();
      } else {
        onError?.('Microsoft Client ID is missing. Please set VITE_MICROSOFT_CLIENT_ID.');
      }
      return;
    }

    const redirectUri = this.getRedirectUri();
    const scope = 'openid profile email https://graph.microsoft.com/User.Read';
    const state = `applyzen_ms_${mode}_${Date.now()}`;
    const authUrl = `https://login.microsoftonline.com/common/oauth2/v2.0/authorize?client_id=${encodeURIComponent(
      clientId
    )}&response_type=token&redirect_uri=${encodeURIComponent(
      redirectUri
    )}&scope=${encodeURIComponent(scope)}&response_mode=fragment&state=${state}&prompt=select_account`;

    this._openOAuthPopup({
      url: authUrl,
      redirectUri,
      onToken: async ({ access_token, code }) => {
        try {
          const authResult = await authService.microsoftAuth({
            access_token,
            code,
            redirect_uri: redirectUri,
            mode
          });
          onSuccess?.(authResult);
        } catch (backendErr) {
          onError?.(
            backendErr.response?.data?.message ||
            backendErr.response?.data?.detail ||
            'Failed to authenticate Microsoft account with ApplyZen server.'
          );
        }
      },
      onError
    });
  },

  /**
   * Connects Real Microsoft Outlook / Office 365 Inbox for Opportunity Ingestion.
   * NOTE: Do NOT include 'offline_access' with response_type=token — Microsoft rejects it.
   */
  connectOutlookInbox({ onSuccess, onError, onNeedsClientId }) {
    const clientId = this.getClientId();

    if (!clientId) {
      if (onNeedsClientId) {
        onNeedsClientId();
      } else {
        onError?.('Microsoft Client ID is missing. Please set VITE_MICROSOFT_CLIENT_ID.');
      }
      return;
    }

    const redirectUri = this.getRedirectUri();
    const scope = 'openid profile email https://graph.microsoft.com/User.Read https://graph.microsoft.com/Mail.Read';
    const state = `applyzen_ms_inbox_${Date.now()}`;
    const authUrl = `https://login.microsoftonline.com/common/oauth2/v2.0/authorize?client_id=${encodeURIComponent(
      clientId
    )}&response_type=token&redirect_uri=${encodeURIComponent(
      redirectUri
    )}&scope=${encodeURIComponent(scope)}&response_mode=fragment&state=${state}&prompt=select_account`;

    this._openOAuthPopup({
      url: authUrl,
      redirectUri,
      onToken: async ({ access_token, code }) => {
        try {
          const res = await api.post('/integrations/microsoft/connect', {
            access_token,
            code,
            redirect_uri: redirectUri
          });
          onSuccess?.(res.data);
        } catch (backendErr) {
          onError?.(
            backendErr.response?.data?.detail ||
            backendErr.response?.data?.message ||
            'Failed to link Outlook account with ApplyZen server.'
          );
        }
      },
      onError
    });
  }
};

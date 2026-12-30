import api from './api';
import { authService } from './auth.service';

/**
 * Real Google OAuth authentication using official Google Identity Services (GIS)
 */
export const googleAuthClient = {
  getClientId() {
    const localId = localStorage.getItem('applyzen_google_client_id');
    // Clear old deprecated client ID if stored in browser
    if (localId && localId.includes('l99g3sr57q1u6182b3qmbd04ba9j3ggu')) {
      localStorage.removeItem('applyzen_google_client_id');
    }

    return (
      import.meta.env.VITE_GOOGLE_CLIENT_ID ||
      localStorage.getItem('applyzen_google_client_id') ||
      '21011366721-ogj4rr79stpsahrhsrqkc9806u74v6sj.apps.googleusercontent.com'
    );
  },

  setClientId(clientId) {
    if (clientId) {
      localStorage.setItem('applyzen_google_client_id', clientId.trim());
    }
  },

  /**
   * Triggers the real Google OAuth Popup flow for Login / Signup
   */
  startOAuthFlow({ mode = 'login', onSuccess, onError, onNeedsClientId }) {
    const clientId = this.getClientId();

    if (!clientId) {
      if (onNeedsClientId) {
        onNeedsClientId();
      } else {
        onError?.(
          'Google Client ID is missing. Please set VITE_GOOGLE_CLIENT_ID in frontend/.env to enable real Google authentication.'
        );
      }
      return;
    }

    if (!window.google || !window.google.accounts || !window.google.accounts.oauth2) {
      onError?.('Google Identity Services SDK is loading. Please refresh the page and try again.');
      return;
    }

    if (import.meta.env.DEV) {
      console.info(`[Google OAuth] Origin: ${window.location.origin} | Client ID: ${clientId}`);
    }

    try {
      const client = window.google.accounts.oauth2.initTokenClient({
        client_id: clientId,
        scope: 'openid email profile',
        prompt: 'select_account',
        callback: async (tokenResponse) => {
          if (tokenResponse.error) {
            onError?.(tokenResponse.error_description || tokenResponse.error);
            return;
          }

          try {
            // Post real Google Access Token to ApplyZen backend (retry once if server is waking from cold start)
            let authResult;
            try {
              authResult = await authService.googleAuth({
                access_token: tokenResponse.access_token,
                mode
              });
            } catch (firstErr) {
              const firstStatus = firstErr.response?.status;
              if (!firstStatus || [502, 503, 504].includes(firstStatus)) {
                await new Promise((r) => setTimeout(r, 2500));
                authResult = await authService.googleAuth({
                  access_token: tokenResponse.access_token,
                  mode
                });
              } else {
                throw firstErr;
              }
            }
            onSuccess?.(authResult);
          } catch (backendErr) {
            const status = backendErr.response?.status;
            const serverMsg =
              backendErr.response?.data?.message ||
              backendErr.response?.data?.detail;
            let errorMessage = serverMsg;

            if (!errorMessage) {
              if (status === 429) {
                errorMessage = 'ApplyZen server is temporarily rate-limited (HTTP 429). Please wait a moment and try again.';
              } else if (status === 502 || status === 503 || status === 504) {
                errorMessage = 'ApplyZen server is waking up from sleep. Please wait 15–30 seconds and try again.';
              } else if (status) {
                errorMessage = `Failed to authenticate Google account with ApplyZen server (HTTP ${status}).`;
              } else {
                errorMessage = 'Unable to reach ApplyZen server (it may be waking up from sleep). Please wait 15–30 seconds and try again.';
              }
            }

            onError?.(errorMessage);
          }
        },
        error_callback: (err) => {
          onError?.(err?.message || 'Google OAuth prompt was cancelled or closed.');
        }
      });

      client.requestAccessToken({ prompt: 'select_account' });
    } catch (err) {
      onError?.(err.message || 'Error launching Google OAuth prompt.');
    }
  },

  /**
   * Connects Real Gmail Inbox for Opportunity & Email Ingestion
   * Uses Google Identity Services Authorization Code flow (initCodeClient) so the backend
   * receives a persistent refresh_token for continuous 24/7 automatic email syncing.
   */
  connectGmailInbox({ onSuccess, onError }) {
    const clientId = this.getClientId();

    if (!clientId) {
      onError?.('Google Client ID is missing. Please configure VITE_GOOGLE_CLIENT_ID in frontend/.env.');
      return;
    }

    if (!window.google || !window.google.accounts || !window.google.accounts.oauth2) {
      onError?.('Google Identity Services SDK is not loaded yet. Please refresh the page and try again.');
      return;
    }

    try {
      if (typeof window.google.accounts.oauth2.initCodeClient === 'function') {
        const codeClient = window.google.accounts.oauth2.initCodeClient({
          client_id: clientId,
          scope: 'https://www.googleapis.com/auth/gmail.readonly openid email profile',
          ux_mode: 'popup',
          select_account: true,
          callback: async (codeResponse) => {
            if (codeResponse.error || !codeResponse.code) {
              onError?.(codeResponse.error_description || codeResponse.error || 'Google authorization was cancelled.');
              return;
            }

            try {
              const res = await api.post('/integrations/google/connect', {
                code: codeResponse.code
              });
              try {
                localStorage.removeItem('applyzen_cached_opportunities');
              } catch {}
              window.dispatchEvent(new CustomEvent('applyzen-integration-changed'));
              window.dispatchEvent(new CustomEvent('applyzen-opportunities-updated'));
              onSuccess?.(res.data);
            } catch (backendErr) {
              onError?.(
                backendErr.response?.data?.detail ||
                backendErr.response?.data?.message ||
                'Failed to link Gmail account with ApplyZen server.'
              );
            }
          },
          error_callback: (err) => {
            onError?.(err?.message || 'Google OAuth prompt was closed or cancelled.');
          }
        });

        codeClient.requestCode();
        return;
      }

      // Fallback to token client if initCodeClient is unavailable
      const client = window.google.accounts.oauth2.initTokenClient({
        client_id: clientId,
        scope: 'https://www.googleapis.com/auth/gmail.readonly openid email profile',
        prompt: 'select_account',
        callback: async (tokenResponse) => {
          if (tokenResponse.error) {
            onError?.(tokenResponse.error_description || tokenResponse.error);
            return;
          }

          try {
            const res = await api.post('/integrations/google/connect', {
              access_token: tokenResponse.access_token
            });
            try {
              localStorage.removeItem('applyzen_cached_opportunities');
            } catch {}
            window.dispatchEvent(new CustomEvent('applyzen-integration-changed'));
            window.dispatchEvent(new CustomEvent('applyzen-opportunities-updated'));
            onSuccess?.(res.data);
          } catch (backendErr) {
            onError?.(
              backendErr.response?.data?.detail ||
              backendErr.response?.data?.message ||
              'Failed to link Gmail account with ApplyZen server.'
            );
          }
        },
        error_callback: (err) => {
          onError?.(err?.message || 'Google OAuth prompt was closed or cancelled.');
        }
      });

      client.requestAccessToken({ prompt: 'select_account' });
    } catch (err) {
      onError?.(err.message || 'Failed to initialize Google OAuth prompt.');
    }
  }
};

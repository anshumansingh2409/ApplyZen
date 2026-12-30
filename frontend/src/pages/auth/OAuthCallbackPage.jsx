import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Loader2, CheckCircle2, AlertCircle } from 'lucide-react';
import api from '../../services/api';

const OAUTH_STORAGE_KEY = 'applyzen_ms_oauth_result';

function broadcastOAuthResult(payload) {
  // 1. Standard opener postMessage
  if (window.opener && !window.opener.closed) {
    try {
      window.opener.postMessage(payload, window.location.origin);
    } catch {}
  }
  // 2. BroadcastChannel (works across tabs even when COOP clears window.opener)
  if (typeof BroadcastChannel !== 'undefined') {
    try {
      const bc = new BroadcastChannel('applyzen_oauth');
      bc.postMessage(payload);
      bc.close();
    } catch {}
  }
  // 3. localStorage relay fallback (strictly for same-origin Microsoft popup handoff)
  if (payload.type?.startsWith('MICROSOFT_')) {
    try {
      localStorage.setItem(OAUTH_STORAGE_KEY, JSON.stringify(payload));
    } catch {}
  }
}

export default function OAuthCallbackPage() {
  const [status, setStatus] = useState('processing');
  const [errorMessage, setErrorMessage] = useState('');
  const navigate = useNavigate();

  useEffect(() => {
    const finish = async () => {
      try {
        const hash = window.location.hash.substring(1);
        const search = window.location.search.substring(1);
        const params = new URLSearchParams(hash || search);

        const accessToken = params.get('access_token');
        const code = params.get('code');
        const state = params.get('state') || '';
        const error = params.get('error_description') || params.get('error');

        const isGoogle = window.location.pathname.includes('google') || state.includes('google');
        const successType = isGoogle ? 'GOOGLE_AUTH_SUCCESS' : 'MICROSOFT_AUTH_SUCCESS';
        const errorType = isGoogle ? 'GOOGLE_AUTH_ERROR' : 'MICROSOFT_AUTH_ERROR';

        if (error) {
          setStatus('error');
          setErrorMessage(error);
          broadcastOAuthResult({ type: errorType, error });
          setTimeout(() => {
            try { window.close(); } catch {}
          }, 1200);
          return;
        }

        if (accessToken || code) {
          setStatus('success');
          broadcastOAuthResult({
            type: successType,
            access_token: accessToken,
            code,
            state,
          });

          if (window.opener) {
            setTimeout(() => {
              try { window.close(); } catch {}
            }, 400);
            return;
          }

          // Fallback when opened as full-tab redirect (no opener): finish connecting directly
          if (!isGoogle && state.includes('inbox') && localStorage.getItem('applyzen_token')) {
            await api.post('/integrations/microsoft/connect', {
              access_token: accessToken,
              code,
              redirect_uri: `${window.location.origin}/auth/callback`,
            });
            window.dispatchEvent(new CustomEvent('applyzen-integration-changed'));
            window.dispatchEvent(new CustomEvent('applyzen-opportunities-updated'));
          }

          setTimeout(() => {
            try { window.close(); } catch {}
            navigate('/integrations', { replace: true });
          }, 600);
        } else {
          setStatus('error');
          setErrorMessage('No authentication parameters received.');
        }
      } catch (e) {
        setStatus('error');
        setErrorMessage(e?.response?.data?.detail || e.message || 'Authentication failed.');
      }
    };

    finish();
  }, [navigate]);

  return (
    <div className="min-h-screen bg-gray-50 flex flex-col items-center justify-center p-6 text-center font-sans">
      <div className="bg-white p-8 rounded-3xl shadow-sm border border-gray-100 max-w-sm w-full">
        {status === 'processing' && (
          <div className="space-y-4">
            <Loader2 className="w-8 h-8 text-[#05603a] animate-spin mx-auto" />
            <h3 className="text-base font-bold text-gray-900">Completing Sign-In...</h3>
            <p className="text-xs text-gray-500">Connecting your account with applyZen...</p>
          </div>
        )}

        {status === 'success' && (
          <div className="space-y-4">
            <CheckCircle2 className="w-8 h-8 text-emerald-600 mx-auto" />
            <h3 className="text-base font-bold text-gray-900">Sign-In Approved!</h3>
            <p className="text-xs text-gray-500">Closing window and returning to applyZen...</p>
          </div>
        )}

        {status === 'error' && (
          <div className="space-y-4">
            <AlertCircle className="w-8 h-8 text-red-600 mx-auto" />
            <h3 className="text-base font-bold text-gray-900">Authentication Failed</h3>
            <p className="text-xs text-red-600 break-words">{errorMessage}</p>
          </div>
        )}
      </div>
    </div>
  );
}

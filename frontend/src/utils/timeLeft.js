import { useState, useEffect } from 'react';

/**
 * Reactive timestamp updated on a fixed interval so countdown labels tick live.
 */
export const useLiveNow = (intervalMs = 1000) => {
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    const timer = setInterval(() => {
      setNowMs(Date.now());
    }, intervalMs);
    return () => clearInterval(timer);
  }, [intervalMs]);

  return nowMs;
};

const hasExplicitTime = (str) =>
  typeof str === 'string' &&
  (/(\b\d{1,2}(:\d{2})?\s*(am|pm)\b|\b\d{1,2}:\d{2}\b|\bhrs?\b)/i.test(str));

/**
 * Parses a deadline string, treating date-only deadlines as ending at 12:00 midnight (23:59:59.999 local time).
 */
export const parseDeadlineTarget = (deadlineStr, deadlineRaw = null) => {
  const source =
    deadlineStr && deadlineStr !== 'Not given'
      ? String(deadlineStr).trim()
      : deadlineRaw && deadlineRaw !== 'Not given'
      ? String(deadlineRaw).trim()
      : null;
  if (!source) return null;

  // Date-only ISO string (YYYY-MM-DD): treat as end of that local calendar day (raat 12 baje tak)
  const isoDateOnly = source.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (isoDateOnly) {
    const [, y, m, d] = isoDateOnly;
    return new Date(Number(y), Number(m) - 1, Number(d), 23, 59, 59, 999);
  }

  let parsed = null;
  try {
    const dt = new Date(source);
    if (!isNaN(dt.getTime())) {
      parsed = dt;
    }
  } catch {
    parsed = null;
  }

  if (!parsed) return null;

  // If raw deadline text has no time (e.g. "11 Dec 2026") and timestamp is at midnight start (00:00:00) or 23:59:00,
  // normalize it to end of that day (23:59:59.999 -> right up to 12:00 AM midnight).
  const rawHasNoTime = !deadlineRaw || !hasExplicitTime(deadlineRaw);
  const strHasNoTime = !hasExplicitTime(source) && !/T\d{2}:\d{2}/.test(source);
  if (rawHasNoTime || strHasNoTime) {
    const h = parsed.getHours();
    const m = parsed.getMinutes();
    const s = parsed.getSeconds();
    if ((h === 0 && m === 0 && s === 0) || (h === 23 && m === 59 && s === 0)) {
      parsed = new Date(
        parsed.getFullYear(),
        parsed.getMonth(),
        parsed.getDate(),
        23,
        59,
        59,
        999
      );
    }
  }

  return parsed;
};

/**
 * Formats remaining registration time down to seconds for a deadline ISO/raw string.
 */
export const getTimeLeftInfo = (deadlineStr, nowMs = Date.now(), deadlineRaw = null) => {
  const target = parseDeadlineTarget(deadlineStr, deadlineRaw);
  if (!target) {
    return { label: 'Time Left: Not given', isClosed: false, isMissing: true };
  }

  const diffMs = target.getTime() - nowMs;
  if (diffMs <= 0) {
    return { label: 'Closed', isClosed: true, isMissing: false };
  }

  const totalSeconds = Math.floor(diffMs / 1000);
  const days = Math.floor(totalSeconds / 86400);
  const hours = Math.floor((totalSeconds % 86400) / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  const pad = (n) => String(n).padStart(2, '0');

  if (days > 0) {
    return {
      label: `Time Left: ${days}d ${pad(hours)}h ${pad(minutes)}m ${pad(seconds)}s`,
      isClosed: false,
      isMissing: false,
    };
  }
  if (hours > 0) {
    return {
      label: `Time Left: ${hours}h ${pad(minutes)}m ${pad(seconds)}s`,
      isClosed: false,
      isMissing: false,
    };
  }
  if (minutes > 0) {
    return {
      label: `Time Left: ${minutes}m ${pad(seconds)}s`,
      isClosed: false,
      isMissing: false,
    };
  }
  return {
    label: `Time Left: ${seconds}s`,
    isClosed: false,
    isMissing: false,
  };
};

const SHORT_MONTH_MAP = {
  january: 'Jan',
  february: 'Feb',
  march: 'Mar',
  april: 'Apr',
  june: 'Jun',
  july: 'Jul',
  august: 'Aug',
  september: 'Sept',
  sep: 'Sept',
  october: 'Oct',
  november: 'Nov',
  december: 'Dec',
};

/**
 * Replaces full month names (and 'Sep') with crisp short labels like 'Nov', 'Aug', 'Sept'.
 */
export const shortenMonthNames = (value) => {
  if (typeof value !== 'string' || !value) return value;
  return value.replace(
    /\b(January|February|March|April|June|July|August|September|Sep|October|November|December)\b/gi,
    (match) => SHORT_MONTH_MAP[match.toLowerCase()] || match
  );
};

/**
 * Formats an email arrival / ISO timestamp strictly in IST (Asia/Kolkata) with short month names.
 */
export const formatShortEmailDate = (dateStr) => {
  if (!dateStr) return null;
  try {
    const d = new Date(dateStr);
    if (isNaN(d.getTime())) return null;
    return shortenMonthNames(
      d.toLocaleString('en-IN', {
        timeZone: 'Asia/Kolkata',
        day: 'numeric',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        hour12: true,
      })
    );
  } catch {
    return null;
  }
};

/**
 * Formats an opportunity's deadline string using short month names while preserving 'Not given'.
 */
export const formatDeadlineLabel = (deadlineRaw, deadlineIso) => {
  if (deadlineRaw && deadlineRaw !== 'Not given') {
    return shortenMonthNames(deadlineRaw);
  }
  if (deadlineIso) {
    return formatShortEmailDate(deadlineIso) || 'Not given';
  }
  return 'Not given';
};

/**
 * Builds a direct link to the exact single email in Gmail or Outlook
 * (never a broad sender/company search that pulls up multiple emails).
 */
export const getExactMailUrl = (opp) => {
  if (!opp) return null;
  const msgId = String(opp.provider_message_id || '').trim();
  const account = String(opp.connected_account || '').trim();
  const provider = String(opp.provider || 'gmail').toLowerCase();

  if (provider === 'outlook') {
    if (msgId) {
      return `https://outlook.live.com/mail/0/deeplink/read/${encodeURIComponent(msgId)}`;
    }
    return 'https://outlook.live.com/mail/0/';
  }

  const base = account
    ? `https://mail.google.com/mail/?authuser=${encodeURIComponent(account)}`
    : 'https://mail.google.com/mail/u/0/';

  // 1. Direct Gmail API hex message ID (opens that exact single message inside INBOX)
  if (msgId && /^[0-9a-f]{12,24}$/i.test(msgId)) {
    return `${base}#inbox/${encodeURIComponent(msgId)}`;
  }

  // 2. Exact RFC822 Message-ID (IMAP sync) — matches only that unique email inside Inbox
  if (msgId && msgId.includes('@') && !msgId.startsWith('imap_uid_')) {
    const cleanMid = msgId.replace(/^<|>$/g, '');
    return `${base}#search/${encodeURIComponent(`in:inbox rfc822msgid:${cleanMid}`)}`;
  }

  // 3. Tight single-message fallback: exact quoted subject + sender + ±1 day window inside Inbox
  const parts = ['in:inbox'];
  if (opp.email_subject) {
    const safeSubj = String(opp.email_subject).replace(/"/g, '').trim();
    if (safeSubj) parts.push(`subject:"${safeSubj}"`);
  }
  const senderAddr = (opp.source_email || '').match(/<([^>]+)>/)?.[1] || opp.source_email || '';
  if (senderAddr) {
    parts.push(`from:${senderAddr.trim()}`);
  }
  const arrStr = opp.email_received_at || opp.email_timestamp;
  if (arrStr) {
    const dt = new Date(arrStr);
    if (!isNaN(dt.getTime())) {
      const fmt = (d) => `${d.getUTCFullYear()}/${d.getUTCMonth() + 1}/${d.getUTCDate()}`;
      const before = new Date(dt.getTime() + 86400000);
      const after = new Date(dt.getTime() - 86400000);
      parts.push(`after:${fmt(after)} before:${fmt(before)}`);
    }
  }
  if (parts.length > 0) {
    return `${base}#search/${encodeURIComponent(parts.join(' '))}`;
  }

  return `${base}#inbox`;
};

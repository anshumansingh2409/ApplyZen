import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import {
  Sparkles,
  Search,
  Filter,
  CheckCircle2,
  Check,
  Calendar,
  Building2,
  ExternalLink,
  ChevronRight,
  ChevronDown,
  AlertCircle,
  Plus,
  RefreshCw,
  Trash2,
  Mail,
  Clock
} from 'lucide-react';
import { opportunityService } from '../../services/opportunity.service';
import { googleAuthClient } from '../../services/googleAuth';
import api from '../../services/api';
import JdPdfModal from '../../components/opportunities/JdPdfModal';
import FormAutofillModal from '../../components/opportunities/FormAutofillModal';
import {
  getTimeLeftInfo,
  useLiveNow,
  formatShortEmailDate,
  formatDeadlineLabel,
  getExactMailUrl,
} from '../../utils/timeLeft';

const isAdmitCardOpp = (opp) => {
  if (!opp) return false;
  const text = `${opp.company || ''} ${opp.role || ''} ${opp.job_title || ''} ${opp.source_email || ''}`.toLowerCase();
  return (
    text.includes('admit card') ||
    text.includes('hall ticket') ||
    text.includes('hallticket') ||
    text.includes('assessment pass') ||
    text.includes('download your admit card') ||
    text.includes('candidate login credentials')
  );
};


export default function OpportunitiesPage() {
  const [opportunities, setOpportunities] = useState([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [isInboxConnected, setIsInboxConnected] = useState(null); // null = checking, true/false
  const [connectedAccountEmail, setConnectedAccountEmail] = useState(null);
  const [showIngestModal, setShowIngestModal] = useState(false);
  const [emailText, setEmailText] = useState('');
  const [ingesting, setIngesting] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [toastMessage, setToastMessage] = useState('');
  const [roleFilter, setRoleFilter] = useState('All');
  const [stipendFilter, setStipendFilter] = useState('All');
  const [locationFilter, setLocationFilter] = useState('All');
  const [dateFilter, setDateFilter] = useState('All');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [showCustomDate, setShowCustomDate] = useState(false);
  const PAGE_SIZE = 100;
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const nowMs = useLiveNow(1000);
  const [gmailNeedsReconnect, setGmailNeedsReconnect] = useState(false);
  const [selectedJdOpp, setSelectedJdOpp] = useState(null);
  const [autofillOpp, setAutofillOpp] = useState(null);
  const [userProfile, setUserProfile] = useState(null);

  const fetchOpps = async (forceLoading = false) => {
    try {
      if (forceLoading) {
        setLoading(true);
      }

      const st = await api.get('/integrations/status').catch(() => null);
      const gmailOk = Boolean(st?.data?.gmail?.connected && !st?.data?.gmail?.needs_reconnect);
      const outlookOk = Boolean(st?.data?.outlook?.connected && !st?.data?.outlook?.needs_reconnect);
      const anyConnected = gmailOk || outlookOk;
      const activeEmail = gmailOk ? st.data.gmail.account_email : (outlookOk ? st.data.outlook.account_email : null);

      setGmailNeedsReconnect(Boolean(st?.data?.gmail?.needs_reconnect));
      setIsInboxConnected(anyConnected);
      setConnectedAccountEmail(activeEmail);

      if (!anyConnected) {
        setOpportunities([]);
        try {
          localStorage.removeItem('applyzen_cached_opportunities');
        } catch {}
        return;
      }

      const data = await opportunityService.list();

      // Deduplicate opportunities so identical job emails never appear twice
      const seenOpps = new Set();
      const dedupedOpps = [];
      for (const item of (data || [])) {
        const idKey = item.id || item._id;
        const msgKey = item.provider_message_id ? `msg_${item.provider_message_id}` : null;
        const comp = (item.company || '').toLowerCase().replace(/[^a-z0-9]/g, '');
        const role = (item.role || '').toLowerCase().replace(/[^a-z0-9]/g, '');
        const jobKey = comp && role ? `job_${comp}_${role}` : null;

        if (isAdmitCardOpp(item)) {
          continue;
        }

        if (seenOpps.has(idKey) || (msgKey && seenOpps.has(msgKey)) || (jobKey && seenOpps.has(jobKey))) {
          continue;
        }
        seenOpps.add(idKey);
        if (msgKey) seenOpps.add(msgKey);
        if (jobKey) seenOpps.add(jobKey);
        dedupedOpps.push(item);
      }

      const sorted = dedupedOpps.sort((a, b) => {
        const timeA = new Date(a.email_received_at || a.email_timestamp || a.created_at || 0).getTime();
        const timeB = new Date(b.email_received_at || b.email_timestamp || b.created_at || 0).getTime();
        return timeB - timeA;
      });
      setOpportunities(sorted);
      try {
        localStorage.setItem('applyzen_cached_opportunities', JSON.stringify(sorted));
      } catch (e) {
        console.warn('Could not cache opportunities in localStorage:', e);
      }
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const checkStatusAndSync = async () => {
      await fetchOpps(true);
      try {
        const st = await api.get('/integrations/status').catch(() => null);
        const gmailOk = Boolean(st?.data?.gmail?.connected && !st?.data?.gmail?.needs_reconnect);
        const outlookOk = Boolean(st?.data?.outlook?.connected && !st?.data?.outlook?.needs_reconnect);
        if (!gmailOk && !outlookOk) {
          return;
        }
        const target = gmailOk && outlookOk ? 'all' : (gmailOk ? 'gmail' : 'outlook');
        const res = await opportunityService.syncEmails(target, 100);
        if (res?.gmail?.needs_reconnect || res?.needs_reconnect) {
          setGmailNeedsReconnect(true);
        }
        await fetchOpps(false);
      } catch {}
    };

    // Instant status check & sync on mount
    checkStatusAndSync();

    // Refresh opportunities list every 8s and listen for live updates from DashboardLayout / Integrations
    const listInterval = setInterval(() => {
      fetchOpps(false);
    }, 8000);

    const onOppsUpdated = () => {
      fetchOpps(false);
    };
    const onIntegrationChanged = () => {
      setOpportunities([]);
      try {
        localStorage.removeItem('applyzen_cached_opportunities');
      } catch {}
      fetchOpps(true);
    };
    window.addEventListener('applyzen-opportunities-updated', onOppsUpdated);
    window.addEventListener('applyzen-integration-changed', onIntegrationChanged);

    const fetchProfile = async () => {
      try {
        const res = await api.get('/career-profile');
        setUserProfile(res.data);
      } catch (err) {
        console.warn('Could not load user career profile for form autofill:', err);
      }
    };
    fetchProfile();

    return () => {
      clearInterval(listInterval);
      window.removeEventListener('applyzen-opportunities-updated', onOppsUpdated);
      window.removeEventListener('applyzen-integration-changed', onIntegrationChanged);
    };
  }, []);

  // Reset pagination back to first batch whenever filters change
  useEffect(() => {
    setVisibleCount(PAGE_SIZE);
  }, [search, roleFilter, stipendFilter, locationFilter, dateFilter, startDate, endDate]);

  const handleOpenFormWithAutofill = (opp) => {
    const url = opp.prefilled_url || opp.google_form_url || opp.application_url;
    if (url) {
      window.open(url, '_blank', 'noopener,noreferrer');
    }
    setAutofillOpp(opp);
  };

  const handleAcceptOpp = async (opp) => {
    const oppId = opp.id || opp._id;
    try {
      const res = await api.post(`/opportunities/${oppId}/accept`);
      setToastMessage(res.data?.message || 'Application accepted and submitted!');
      await fetchOpps(true);
    } catch (err) {
      console.error(err);
      setToastMessage(err.response?.data?.message || 'Failed to submit application.');
    }
  };

  const handleCleanupMock = async () => {
    if (!window.confirm('Do you want to purge all sample/mock opportunities (Stripe, Razorpay, Google records)?')) {
      return;
    }
    try {
      const res = await opportunityService.cleanupMock();
      setToastMessage(`Purged ${res.deleted_count} sample opportunities.`);
      await fetchOpps(true);
    } catch (err) {
      console.error(err);
    }
  };

  const handleClearAll = async () => {
    if (!window.confirm('Do you want to clear all opportunities and reset mail sync history for a fresh start?')) {
      return;
    }
    try {
      const res = await opportunityService.clearAll();
      setToastMessage(res.message || 'Cleared all opportunities.');
      setOpportunities([]);
      try {
        localStorage.removeItem('applyzen_cached_opportunities');
      } catch {}
      await fetchOpps(true);
    } catch (err) {
      console.error(err);
    }
  };

  const handleSyncInbox = async () => {
    setSyncing(true);
    setToastMessage('');
    try {
      const res = await opportunityService.syncEmails('all', 500);
      if (res?.gmail?.needs_reconnect || res?.needs_reconnect) {
        setGmailNeedsReconnect(true);
        setToastMessage(res?.gmail?.message || res?.message || 'Gmail session expired. Please click Reconnect Gmail Now.');
        return;
      }
      setGmailNeedsReconnect(false);
      const count = res.synced_count ?? (res.gmail?.synced_count || 0) + (res.outlook?.synced_count || 0);
      const scanned = (res.gmail?.scanned_count || 0) + (res.outlook?.scanned_count || 0) || res.scanned_count || 0;
      if (count > 0) {
        setToastMessage(`Scanned ${scanned} emails. Added ${count} new opportunities!`);
      } else {
        const msg = res.message || res.gmail?.message || res.outlook?.message || 'Scanned inboxes. No new career opportunities found.';
        setToastMessage(msg);
      }
      await fetchOpps(true);
    } catch (err) {
      setToastMessage(err.response?.data?.message || err.response?.data?.detail || 'Inbox sync failed. Ensure Gmail or Outlook is connected in Integrations.');
    } finally {
      setSyncing(false);
    }
  };

  const handleReconnectGmail = () => {
    googleAuthClient.connectGmailInbox({
      onSuccess: async () => {
        setGmailNeedsReconnect(false);
        setToastMessage('Gmail reconnected successfully with permanent auto-sync! Fetching latest emails...');
        await handleSyncInbox();
      },
      onError: (err) => {
        setToastMessage(typeof err === 'string' ? err : 'Google OAuth reconnection failed or was closed.');
      }
    });
  };

  const handleDeleteOpp = async (id) => {
    if (!window.confirm('Are you sure you want to delete this opportunity?')) return;
    try {
      await opportunityService.delete(id);
      setOpportunities((prev) => {
        const next = prev.filter((o) => (o.id || o._id) !== id);
        try {
          localStorage.setItem('applyzen_cached_opportunities', JSON.stringify(next));
        } catch {}
        return next;
      });
      setToastMessage('Opportunity deleted successfully.');
    } catch (err) {
      console.error(err);
    }
  };

  const handleManualIngest = async (e) => {
    e.preventDefault();
    if (!emailText.trim()) return;
    setIngesting(true);
    try {
      await opportunityService.processEmail(emailText);
      setEmailText('');
      setShowIngestModal(false);
      setToastMessage('Career email processed and opportunity added!');
      await fetchOpps(true);
    } catch (err) {
      console.error(err);
      setToastMessage(err.response?.data?.detail || err.response?.data?.message || 'Failed to process email. Please verify format.');
    } finally {
      setIngesting(false);
    }
  };

  const filtered = opportunities.filter((o) => {
    const q = search.toLowerCase();
    const matchesSearch =
      !search ||
      o.company?.toLowerCase().includes(q) ||
      o.role?.toLowerCase().includes(q) ||
      o.location?.toLowerCase().includes(q) ||
      (o.skills_required || []).some((s) => s.toLowerCase().includes(q));

    const matchesRole =
      roleFilter === 'All' ||
      o.role?.toLowerCase().includes(roleFilter.toLowerCase()) ||
      (roleFilter === 'Internship' && (o.role?.toLowerCase().includes('intern') || o.work_mode?.toLowerCase().includes('intern')));

    const matchesLocation =
      locationFilter === 'All' ||
      o.location?.toLowerCase().includes(locationFilter.toLowerCase());

    const stipendStr = (o.stipend || o.salary || '').toLowerCase();
    let matchesStipend = true;
    if (stipendFilter === '25k') {
      matchesStipend = stipendStr.includes('25') || stipendStr.includes('45') || stipendStr.includes('50') || stipendStr.includes('lakh') || stipendStr.includes('year') || stipendStr.includes('1,');
    } else if (stipendFilter === '50k') {
      matchesStipend = stipendStr.includes('50') || stipendStr.includes('1,25') || stipendStr.includes('year') || stipendStr.includes('lakh');
    } else if (stipendFilter === '1L') {
      matchesStipend = stipendStr.includes('1,25') || stipendStr.includes('1,00') || stipendStr.includes('year') || stipendStr.includes('18,') || stipendStr.includes('24,');
    }

    // Date Filter Logic: handles exact custom From-To range and presets
    let matchesDate = true;
    const oppDateStr = o.email_received_at || o.email_timestamp || o.created_at;
    if (oppDateStr) {
      const oppDate = new Date(oppDateStr);
      if (startDate) {
        const start = new Date(startDate);
        start.setHours(0, 0, 0, 0);
        if (oppDate < start) matchesDate = false;
      }
      if (endDate) {
        const end = new Date(endDate);
        end.setHours(23, 59, 59, 999);
        if (oppDate > end) matchesDate = false;
      }
      if (!startDate && !endDate && dateFilter !== 'All' && dateFilter !== 'Custom') {
        const now = new Date();
        if (dateFilter === 'Today') {
          matchesDate = oppDate.toDateString() === now.toDateString();
        } else if (dateFilter === '3days') {
          matchesDate = oppDate >= new Date(now.getTime() - 3 * 24 * 60 * 60 * 1000);
        } else if (dateFilter === '7days') {
          matchesDate = oppDate >= new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
        } else if (dateFilter === '30days') {
          matchesDate = oppDate >= new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
        }
      }
    }

    return matchesSearch && matchesRole && matchesLocation && matchesStipend && matchesDate;
  }).sort((a, b) => {
    const timeA = new Date(a.email_received_at || a.email_timestamp || a.created_at || 0).getTime();
    const timeB = new Date(b.email_received_at || b.email_timestamp || b.created_at || 0).getTime();
    return timeB - timeA;
  });

  const visibleOpportunities = filtered.slice(0, visibleCount);
  const remainingCount = Math.max(0, filtered.length - visibleOpportunities.length);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl sm:text-2xl font-bold text-gray-900 tracking-tight">Detected Opportunities</h2>
          <p className="text-xs sm:text-sm text-gray-500 mt-1">
            {connectedAccountEmail
              ? `Real-time opportunities synced from ${connectedAccountEmail}.`
              : 'Career opportunities extracted from your connected Gmail and Outlook inboxes with attached JDs.'}
          </p>
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2 flex-nowrap overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden py-1 w-full sm:w-auto">
          <button
            onClick={handleClearAll}
            className="inline-flex items-center justify-center gap-1 sm:gap-1.5 px-2 sm:px-3 py-1.5 sm:py-2 rounded-xl border border-gray-200 hover:bg-red-50 hover:border-red-200 text-gray-700 hover:text-red-600 text-[11px] sm:text-xs font-semibold shadow-xs transition-colors cursor-pointer shrink-0 whitespace-nowrap"
            title="Clear all opportunities and reset email ingestion"
          >
            <Trash2 className="w-3 sm:w-3.5 h-3 sm:h-3.5 text-red-500 shrink-0" />
            <span>Clear All</span>
          </button>

          <button
            onClick={handleSyncInbox}
            disabled={syncing}
            className="inline-flex items-center justify-center gap-1 sm:gap-1.5 px-2 sm:px-3 py-1.5 sm:py-2 rounded-xl border border-gray-200 hover:bg-gray-50 text-gray-700 text-[11px] sm:text-xs font-semibold shadow-xs transition-colors cursor-pointer disabled:opacity-50 shrink-0 whitespace-nowrap"
            title="Scan connected inboxes for new career emails"
          >
            <RefreshCw className={`w-3 sm:w-3.5 h-3 sm:h-3.5 text-[#05603a] ${syncing ? 'animate-spin' : ''}`} />
            <span>{syncing ? 'Scanning...' : 'Sync Inboxes'}</span>
          </button>

          <button
            onClick={() => setShowIngestModal(true)}
            className="inline-flex items-center justify-center gap-1 sm:gap-1.5 px-2.5 sm:px-3.5 py-1.5 sm:py-2 rounded-xl bg-[#05603a] hover:bg-[#034a27] text-white text-[11px] sm:text-xs font-semibold shadow-xs transition-colors cursor-pointer shrink-0 whitespace-nowrap"
          >
            <Plus className="w-3.5 sm:w-4 h-3.5 sm:h-4 shrink-0" />
            <span>Ingest Email</span>
          </button>
        </div>
      </div>

      {gmailNeedsReconnect && (
        <div className="p-3.5 rounded-xl border border-amber-300 bg-amber-50 dark:bg-amber-950/50 dark:border-amber-800 text-amber-900 dark:text-amber-200 text-xs font-semibold flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
            <span>
              Gmail auto-sync session expired (last synced emails stopped arriving automatically). Reconnect once to fetch all emails since 12 Nov and enable continuous background auto-reload.
            </span>
          </div>
          <button
            type="button"
            onClick={handleReconnectGmail}
            className="px-3.5 py-1.5 bg-amber-600 hover:bg-amber-700 text-white rounded-lg font-bold text-xs shadow-xs cursor-pointer transition-colors shrink-0"
          >
            Reconnect Gmail Now
          </button>
        </div>
      )}

      {toastMessage && (
        <div className={`p-3.5 rounded-xl border text-xs font-semibold flex items-center justify-between gap-3 ${
          toastMessage.toLowerCase().includes('expired') || toastMessage.toLowerCase().includes('reconnect')
            ? 'bg-amber-50 border-amber-300 text-amber-900'
            : 'bg-emerald-50 border-emerald-200 text-emerald-800'
        }`}>
          <div className="flex items-center gap-2 flex-wrap">
            <CheckCircle2 className={`w-4 h-4 shrink-0 ${
              toastMessage.toLowerCase().includes('expired') || toastMessage.toLowerCase().includes('reconnect')
                ? 'text-amber-600'
                : 'text-emerald-600'
            }`} />
            <span>{toastMessage}</span>
            {(toastMessage.toLowerCase().includes('expired') || toastMessage.toLowerCase().includes('reconnect')) && (
              <button
                onClick={handleReconnectGmail}
                className="ml-2 px-3 py-1 bg-amber-600 hover:bg-amber-700 text-white rounded-lg font-bold text-xs shadow-xs cursor-pointer transition-colors"
              >
                Reconnect Gmail Now
              </button>
            )}
          </div>
          <button onClick={() => setToastMessage('')} className="text-gray-500 hover:text-gray-800 text-xs cursor-pointer">✕</button>
        </div>
      )}

      {/* Modern Filter & Search Bar matching website light theme */}
      <div className="bg-white p-3.5 rounded-2xl shadow-xs border border-gray-200 flex flex-col md:flex-row items-stretch md:items-center gap-3">
        {/* Search Input */}
        <div className="relative flex-1">
          <Search className="w-4 h-4 absolute left-3.5 top-3 text-gray-400" />
          <input
            type="text"
            placeholder="Search roles, companies, locations..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full pl-10 pr-4 py-2 bg-gray-50/70 hover:bg-white text-gray-900 placeholder-gray-400 text-xs rounded-xl border border-gray-200 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-[#05603a] transition-all"
          />
        </div>

        {/* Role Filter Dropdown */}
        <div className="w-full md:w-44">
          <select
            value={roleFilter}
            onChange={(e) => setRoleFilter(e.target.value)}
            className="w-full py-2 px-3 bg-gray-50/70 hover:bg-white text-gray-700 text-xs rounded-xl border border-gray-200 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-[#05603a] transition-all cursor-pointer font-medium"
          >
            <option value="All">All Roles</option>
            <option value="Software Engineer">Software Engineer</option>
            <option value="Full Stack">Full Stack Developer</option>
            <option value="Backend">Backend Engineer</option>
            <option value="Frontend">Frontend Developer</option>
            <option value="Internship">Internships</option>
          </select>
        </div>

        {/* Stipend / Salary Filter */}
        <div className="w-full md:w-44">
          <select
            value={stipendFilter}
            onChange={(e) => setStipendFilter(e.target.value)}
            className="w-full py-2 px-3 bg-gray-50/70 hover:bg-white text-gray-700 text-xs rounded-xl border border-gray-200 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-[#05603a] transition-all cursor-pointer font-medium"
          >
            <option value="All">Stipend / CTC</option>
            <option value="25k">&gt; ₹25,000 / mo</option>
            <option value="50k">&gt; ₹50,000 / mo</option>
            <option value="1L">&gt; ₹1,00,000 / mo or 18LPA</option>
          </select>
        </div>

        {/* Location Filter */}
        <div className="w-full md:w-36">
          <select
            value={locationFilter}
            onChange={(e) => setLocationFilter(e.target.value)}
            className="w-full py-2 px-3 bg-gray-50/70 hover:bg-white text-gray-700 text-xs rounded-xl border border-gray-200 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-[#05603a] transition-all cursor-pointer font-medium"
          >
            <option value="All">All Locations</option>
            <option value="Remote">Remote</option>
            <option value="Bengaluru">Bengaluru</option>
            <option value="Hyderabad">Hyderabad</option>
            <option value="Mumbai">Mumbai</option>
            <option value="Pune">Pune</option>
          </select>
        </div>

        {/* Date Filter Dropdown with Custom Range Toggle */}
        <div className="w-full md:w-44 flex items-center gap-1.5">
          <select
            value={dateFilter}
            onChange={(e) => {
              const val = e.target.value;
              setDateFilter(val);
              if (val === 'Custom') {
                setShowCustomDate(true);
              } else if (val === 'All') {
                setStartDate('');
                setEndDate('');
              }
            }}
            className="w-full py-2 px-3 bg-gray-50/70 hover:bg-white text-gray-700 text-xs rounded-xl border border-gray-200 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-[#05603a] transition-all cursor-pointer font-medium"
          >
            <option value="All">All Dates</option>
            <option value="Today">Today</option>
            <option value="3days">Last 3 Days</option>
            <option value="7days">Last 7 Days</option>
            <option value="30days">Last 30 Days</option>
            <option value="Custom">Custom Range 📅</option>
          </select>

          <button
            onClick={() => setShowCustomDate(!showCustomDate)}
            title="Toggle Date Range Picker"
            className={`p-2 rounded-xl border transition-colors cursor-pointer shrink-0 ${
              showCustomDate || startDate || endDate || dateFilter === 'Custom'
                ? 'bg-emerald-50 text-[#05603a] border-emerald-300'
                : 'bg-gray-50/70 text-gray-500 border-gray-200 hover:text-gray-900 hover:bg-white'
            }`}
          >
            <Calendar className="w-4 h-4" />
          </button>
        </div>

        {/* Refresh Action Button */}
        <button
          onClick={() => fetchOpps(true)}
          title="Refresh opportunities"
          className="p-2.5 bg-gray-50 hover:bg-emerald-50 text-gray-600 hover:text-[#05603a] rounded-xl border border-gray-200 transition-colors shrink-0 flex items-center justify-center cursor-pointer shadow-2xs"
        >
          <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin text-[#05603a]' : ''}`} />
        </button>
      </div>

      {/* Interactive Custom Date Range Strip */}
      {(showCustomDate || dateFilter === 'Custom' || startDate || endDate) && (
        <div className="bg-emerald-50/50 p-3.5 rounded-2xl border border-emerald-200 flex flex-wrap items-center justify-between gap-3 text-xs animate-in fade-in duration-150">
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-1.5 font-bold text-emerald-950">
              <Calendar className="w-3.5 h-3.5 text-[#05603a]" />
              <span>Select Date Range:</span>
            </div>

            <div className="flex items-center gap-1.5">
              <span className="text-gray-500 font-medium text-[11px]">From:</span>
              <input
                type="date"
                value={startDate}
                onChange={(e) => {
                  setStartDate(e.target.value);
                  setDateFilter('Custom');
                }}
                className="px-2.5 py-1.5 bg-white border border-gray-300 rounded-xl text-gray-900 text-xs focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-[#05603a] shadow-2xs"
              />
            </div>

            <div className="flex items-center gap-1.5">
              <span className="text-gray-500 font-medium text-[11px]">To:</span>
              <input
                type="date"
                value={endDate}
                onChange={(e) => {
                  setEndDate(e.target.value);
                  setDateFilter('Custom');
                }}
                className="px-2.5 py-1.5 bg-white border border-gray-300 rounded-xl text-gray-900 text-xs focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-[#05603a] shadow-2xs"
              />
            </div>

            {(startDate || endDate) && (
              <span className="text-[11px] font-semibold text-emerald-900 bg-white px-2 py-0.5 rounded-lg border border-emerald-200">
                Active Range: {startDate || 'Earliest'} → {endDate || 'Latest'}
              </span>
            )}
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={() => {
                setStartDate('');
                setEndDate('');
                setDateFilter('All');
                setShowCustomDate(false);
              }}
              className="px-3 py-1.5 rounded-xl bg-white hover:bg-gray-100 border border-gray-200 text-gray-700 hover:text-red-600 text-xs font-semibold cursor-pointer transition-colors shadow-2xs"
            >
              Clear Range
            </button>
          </div>
        </div>
      )}

      {/* Filter Summary & Count */}
      <div className="flex items-center justify-between text-xs text-gray-500 px-1">
        <span>
          Showing <strong className="text-gray-900 font-bold">{visibleOpportunities.length}</strong> of{' '}
          <strong className="text-gray-900">{filtered.length}</strong>
          {filtered.length !== opportunities.length ? ` matching (${opportunities.length} total)` : ''} opportunities
        </span>
        {(search || roleFilter !== 'All' || stipendFilter !== 'All' || locationFilter !== 'All' || dateFilter !== 'All' || startDate || endDate) && (
          <button
            onClick={() => {
              setSearch('');
              setRoleFilter('All');
              setStipendFilter('All');
              setLocationFilter('All');
              setDateFilter('All');
              setStartDate('');
              setEndDate('');
              setShowCustomDate(false);
            }}
            className="text-xs text-[#05603a] font-semibold hover:underline cursor-pointer"
          >
            Reset All Filters
          </button>
        )}
      </div>

      {/* Opportunities List */}
      {loading ? (
        <div className="text-center py-20 text-gray-400">
          <RefreshCw className="w-6 h-6 animate-spin mx-auto mb-2 text-[#05603a]" />
          <p className="text-sm">Loading opportunities...</p>
        </div>
      ) : isInboxConnected === false ? (
        <div className="bg-white p-12 text-center rounded-2xl border border-dashed border-emerald-200 shadow-2xs space-y-4">
          <div className="w-12 h-12 rounded-2xl bg-emerald-50 border border-emerald-100 flex items-center justify-center mx-auto">
            <Mail className="w-6 h-6 text-[#05603a]" />
          </div>
          <div className="space-y-1.5">
            <h3 className="text-base font-bold text-gray-900">
              {gmailNeedsReconnect ? 'Gmail session expired — reconnect to resume' : 'Connect your Gmail to view opportunities'}
            </h3>
            <p className="text-sm text-gray-500 max-w-md mx-auto">
              Opportunities are shown only while an email inbox is connected. Connect your Gmail to automatically scan the last 1 month and track new career emails in real-time. Reconnecting a previous Gmail restores all its saved opportunities and pipeline data.
            </p>
          </div>
          <div className="flex items-center justify-center gap-3 flex-wrap">
            {gmailNeedsReconnect ? (
              <button
                type="button"
                onClick={handleReconnectGmail}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold shadow-xs transition-colors cursor-pointer"
              >
                <Mail className="w-4 h-4" />
                <span>Reconnect Gmail Now</span>
              </button>
            ) : (
              <Link
                to="/integrations?provider=gmail"
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#05603a] hover:bg-[#034a27] text-white text-xs font-bold shadow-xs transition-colors"
              >
                <Mail className="w-4 h-4" />
                <span>Connect Gmail</span>
              </Link>
            )}
          </div>
        </div>
      ) : filtered.length === 0 ? (
        <div className="bg-white p-12 text-center rounded-2xl border border-gray-100 shadow-2xs space-y-3">
          <Sparkles className="w-10 h-10 text-gray-300 mx-auto" />
          <h3 className="text-base font-bold text-gray-800">No opportunities match criteria</h3>
          <p className="text-sm text-gray-500 max-w-md mx-auto">
            Try resetting your search or filters, or click "Sync Career Emails" in the header to import newly detected opportunities.
          </p>
          <button
            onClick={() => {
              setSearch('');
              setRoleFilter('All');
              setStipendFilter('All');
              setLocationFilter('All');
            }}
            className="text-xs font-bold text-[#05603a] hover:underline"
          >
            Clear All Filters
          </button>
        </div>
      ) : (
        <>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 sm:gap-5">
            {visibleOpportunities.map((opp) => (
            <div
              key={opp.id || opp._id}
              className="bg-white p-4 sm:p-6 rounded-2xl border border-gray-100 hover:border-emerald-200 shadow-2xs hover:shadow-sm transition-all space-y-4 flex flex-col justify-between min-w-0"
            >
              <div>
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-start gap-3 min-w-0 flex-1">
                    <div className="w-10 h-10 sm:w-11 sm:h-11 rounded-xl bg-emerald-50 border border-emerald-100 flex items-center justify-center font-bold text-[#05603a] text-base sm:text-lg shrink-0 mt-0.5">
                      {opp.company?.charAt(0) || 'C'}
                    </div>
                    <div className="min-w-0 flex-1">
                      <h4 className="text-sm sm:text-base font-bold text-gray-900 leading-snug truncate">{opp.company}</h4>
                      <p className="text-xs text-gray-600 font-medium truncate mt-0.5">{opp.role}</p>
                    </div>
                  </div>

                  {/* Right side: Time Left Badge right next to Delete Button (Match % removed) */}
                  <div className="flex items-center gap-2 shrink-0">
                    {(() => {
                      const tl = getTimeLeftInfo(opp.deadline, nowMs, opp.deadline_raw);
                      if (tl.isMissing) return null;
                      return (
                        <span
                          className={`px-2 sm:px-2.5 py-0.5 sm:py-1 rounded-full text-[10px] sm:text-[11px] font-bold border flex items-center gap-1 shadow-2xs tabular-nums whitespace-nowrap ${
                            tl.isClosed
                              ? 'bg-red-50 text-red-700 border-red-200'
                              : 'bg-amber-50 text-amber-800 border-amber-200'
                          }`}
                          title={tl.isClosed ? 'Closed' : 'Registration time left'}
                        >
                          <Clock className="w-3 h-3 shrink-0" />
                          <span>{tl.label}</span>
                        </span>
                      );
                    })()}

                    <button
                      onClick={(e) => {
                        e.preventDefault();
                        handleDeleteOpp(opp.id || opp._id);
                      }}
                      title="Delete opportunity"
                      className="p-1 sm:p-1.5 text-gray-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors cursor-pointer shrink-0"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {/* Form Badge, View JD Button & Recruiter Source (with light Google Form bg) */}
                <div className="mt-3.5 mb-2.5 flex flex-wrap items-center gap-2">
                  {(opp.google_form_url || opp.prefilled_url || (opp.application_url && (opp.application_url.includes('forms') || opp.application_url.includes('docs.google.com') || opp.application_url.includes('http')))) && (() => {
                    const oppSubmitted = Boolean(
                      opp.is_submitted ||
                      ['SUBMITTED', 'APPLIED', 'UNDER_REVIEW', 'SHORTLISTED', 'ASSESSMENT', 'ADMIT_CARD', 'INTERVIEW', 'OFFER'].includes(String(opp.status || '').toUpperCase())
                    );
                    const isGf = String(opp.google_form_url || opp.prefilled_url || '').includes('docs.google.com/forms');
                    return (
                      <button
                        type="button"
                        onClick={() => handleOpenFormWithAutofill(opp)}
                        className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border font-semibold text-[10px] sm:text-xs transition-colors cursor-pointer shadow-2xs whitespace-nowrap ${
                          oppSubmitted
                            ? 'bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border-emerald-200'
                            : 'bg-purple-50 hover:bg-purple-100 text-purple-700 border-purple-200'
                        }`}
                        title={oppSubmitted ? 'Submitted in ApplyZen — click to view form details' : opp.prefilled_url ? 'Open form with Career Ground Truth' : 'Open Form'}
                      >
                        <span className="text-[10px] shrink-0">{oppSubmitted ? '✓' : '📝'}</span>
                        <span>{oppSubmitted ? 'Submitted • Form' : isGf ? 'Google Form' : 'Open Form'}</span>
                        <ExternalLink className={`w-2.5 h-2.5 shrink-0 ${oppSubmitted ? 'text-emerald-600' : 'text-purple-500'}`} />
                      </button>
                    );
                  })()}

                  <button
                    onClick={() => setSelectedJdOpp(opp)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-red-50 hover:bg-red-100 text-red-700 font-semibold border border-red-200 text-[10px] sm:text-xs transition-colors cursor-pointer shadow-2xs"
                    title="Click to view full attached JD in PDF format"
                  >
                    <span className="w-3 h-3 rounded bg-red-600 text-white flex items-center justify-center text-[6.5px] font-black shrink-0">
                      PDF
                    </span>
                    <span>View JD</span>
                  </button>

                  {/* Mode & Submission Status Badges / Actions */}
                  {opp.status === 'READY_FOR_REVIEW' && (
                    <button
                      type="button"
                      onClick={() => handleAcceptOpp(opp)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 font-semibold text-[10px] sm:text-xs transition-colors cursor-pointer shadow-2xs whitespace-nowrap"
                      title="AI has filled the form with Ground Truth. Click to Accept & Submit now."
                    >
                      <Check className="w-2.5 h-2.5 text-emerald-600 shrink-0" />
                      <span>Accept & Submit</span>
                    </button>
                  )}

                  {opp.status === 'AUTO_READY' && (
                    <span
                      className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-amber-50 border border-amber-200 text-amber-800 font-bold text-[10px] sm:text-xs"
                      title="Auto-submit active: Form pre-filled with Ground Truth. Submitting before deadline."
                    >
                      <Clock className="w-2.5 h-2.5 text-amber-600 shrink-0" />
                      <span>Auto-Submit (1m buffer)</span>
                    </span>
                  )}

                  {(opp.status === 'APPLIED' || opp.status === 'SUBMITTED') && (
                    <span
                      className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 font-bold text-[10px] sm:text-xs"
                      title="Application has been successfully submitted."
                    >
                      <Check className="w-2.5 h-2.5 text-emerald-600 shrink-0" />
                      <span>Applied ✓</span>
                    </span>
                  )}

                  {(opp.source_email || opp.provider === 'gmail' || opp.provider === 'outlook') && (
                    <a
                      href={getExactMailUrl(opp)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-[10px] text-gray-500 hover:text-blue-600 hover:underline max-w-[240px] truncate transition-colors py-0.5 ml-auto sm:ml-0 whitespace-nowrap"
                      title={opp.source_email ? `Open this exact email in ${opp.provider === 'outlook' ? 'Outlook' : 'Gmail'} (${opp.source_email})` : `Open this exact email in ${opp.provider === 'outlook' ? 'Outlook' : 'Gmail'}`}
                    >
                      <Mail className="w-3 h-3 text-gray-400 shrink-0" />
                      <span className="truncate">
                        via {opp.provider === 'outlook' ? 'Outlook' : 'Gmail'}
                      </span>
                      <ExternalLink className="w-2.5 h-2.5 text-gray-400 shrink-0" />
                    </a>
                  )}
                </div>
              </div>

              {/* Card Footer: Arrival and Form Deadline with clear gap */}
              <div className="pt-4 border-t border-gray-100 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                  <span className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-gray-50 border border-gray-200 text-gray-700 text-[10.5px] sm:text-[11px] font-medium whitespace-nowrap">
                    <Clock className="w-3 h-3 text-[#05603a] shrink-0" />
                    <span>Arrival: <strong className="font-semibold text-gray-900">{formatShortEmailDate(opp.email_received_at || opp.email_timestamp) || 'Not available'}</strong></span>
                  </span>
                  {(() => {
                    const displayDeadline = formatDeadlineLabel(opp.deadline_raw, opp.deadline);
                    const isNotGiven = displayDeadline === 'Not given';
                    return (
                      <span className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg border text-[10.5px] sm:text-[11px] font-medium whitespace-nowrap ${
                        isNotGiven
                          ? 'bg-gray-50 border-gray-200 text-gray-600'
                          : 'bg-amber-50 border-amber-200 text-amber-900'
                      }`}>
                        <Calendar className={`w-3 h-3 shrink-0 ${isNotGiven ? 'text-gray-400' : 'text-amber-600'}`} />
                        <span>
                          Deadline: <strong className={`font-semibold ${isNotGiven ? 'text-gray-700' : 'text-amber-950'}`}>{displayDeadline}</strong>
                        </span>
                      </span>
                    );
                  })()}
                </div>

                <div className="flex items-center gap-2.5 shrink-0 self-end sm:self-auto">
                  <Link
                    to={`/opportunities/${opp.id || opp._id}`}
                    className="inline-flex items-center gap-1 text-xs font-bold text-[#05603a] hover:underline"
                  >
                    <span>View Details</span>
                    <ChevronRight className="w-3.5 h-3.5" />
                  </Link>
                </div>
              </div>
            </div>
          ))}
          </div>

          {remainingCount > 0 && (
            <div className="flex flex-col items-center gap-2 pt-2 pb-4">
              <p className="text-[11px] text-gray-500 font-medium">
                Showing {visibleOpportunities.length} of {filtered.length} opportunities
              </p>
              <button
                type="button"
                onClick={() => setVisibleCount((prev) => prev + PAGE_SIZE)}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-white hover:bg-emerald-50 text-[#05603a] border border-emerald-200 hover:border-emerald-300 text-xs font-bold shadow-xs transition-all cursor-pointer"
              >
                <span>See More</span>
                <ChevronDown className="w-4 h-4" />
              </button>
            </div>
          )}
        </>
      )}

      {/* JD PDF Preview Modal */}
      <JdPdfModal
        opportunity={selectedJdOpp}
        isOpen={!!selectedJdOpp}
        onClose={() => setSelectedJdOpp(null)}
        onOpenAutofill={handleOpenFormWithAutofill}
      />

      {/* Form Auto-fill Copilot Modal */}
      <FormAutofillModal
        isOpen={!!autofillOpp}
        onClose={() => setAutofillOpp(null)}
        opportunity={autofillOpp}
        userProfile={userProfile}
        onOpportunityUpdated={(updatedId, patch) => {
          setOpportunities((prev) =>
            prev.map((item) =>
              (item.id || item._id) === updatedId ? { ...item, ...patch } : item
            )
          );
          setAutofillOpp((prev) =>
            prev && (prev.id || prev._id) === updatedId ? { ...prev, ...patch } : prev
          );
        }}
      />

      {/* Manual Ingest Modal */}
      {showIngestModal && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-lg w-full p-6 space-y-4 shadow-xl border border-gray-200">
            <div className="flex items-center justify-between border-b border-gray-100 pb-3">
              <h3 className="font-bold text-gray-900 text-base">Paste Career Email Content</h3>
              <button
                onClick={() => setShowIngestModal(false)}
                className="text-gray-400 hover:text-gray-600 text-sm font-bold"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleManualIngest} className="space-y-4">
              <p className="text-xs text-gray-500">
                Paste raw recruitment or job alert email body. The AI pipeline will extract the role, check eligibility, match resumes, and initialize workflow.
              </p>
              <textarea
                rows={7}
                required
                value={emailText}
                onChange={(e) => setEmailText(e.target.value)}
                placeholder="Subject: Opportunity at Google...
We are hiring Software Engineers..."
                className="w-full text-xs font-mono bg-gray-50 p-3 rounded-xl border border-gray-200 focus:outline-none focus:border-[#05603a]"
              />

              <div className="flex justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setShowIngestModal(false)}
                  className="px-4 py-2 text-xs font-medium text-gray-600 hover:bg-gray-100 rounded-lg"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={ingesting}
                  className="px-5 py-2 text-xs font-semibold bg-[#05603a] text-white rounded-lg hover:bg-[#034a27] disabled:opacity-50"
                >
                  {ingesting ? 'Processing...' : 'Run Extraction'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

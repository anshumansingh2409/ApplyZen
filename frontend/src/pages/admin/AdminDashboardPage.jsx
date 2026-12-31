import React, { useState, useEffect, useCallback } from 'react';
import {
  ShieldCheck,
  ShieldAlert,
  LayoutDashboard,
  Users,
  Receipt,
  TicketPercent,
  MessageSquare,
  IndianRupee,
  RefreshCw,
  Search,
  Download,
  Plus,
  Trash2,
  Copy,
  Check,
  ToggleLeft,
  ToggleRight,
  X,
  AlertCircle,
  CheckCircle2,
  Wand2,
  Mail,
  Briefcase,
  FileCheck,
  Server,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { adminService } from '../../services/admin.service';
import { subscriptionService, formatINR } from '../../services/subscription.service';

function getApiError(err, fallback = 'Operation failed.') {
  return (
    err?.response?.data?.message ||
    err?.response?.data?.detail?.message ||
    err?.response?.data?.detail ||
    err?.message ||
    fallback
  );
}

function formatDate(iso, withTime = false) {
  if (!iso) return '—';
  try {
    return new Date(iso).toLocaleString('en-IN', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      ...(withTime ? { hour: '2-digit', minute: '2-digit' } : {}),
    });
  } catch {
    return iso;
  }
}

function StatusBadge({ status }) {
  const s = String(status || '').toUpperCase();
  const map = {
    PAID: 'bg-emerald-50 text-emerald-700 border-emerald-200/70 dark:bg-emerald-950/50 dark:text-emerald-400 dark:border-emerald-800/60',
    PAID_BY_COUPON: 'bg-teal-50 text-teal-700 border-teal-200/70 dark:bg-teal-950/50 dark:text-teal-400 dark:border-teal-800/60',
    CREATED: 'bg-amber-50 text-amber-700 border-amber-200/70 dark:bg-amber-950/50 dark:text-amber-400 dark:border-amber-800/60',
    PENDING: 'bg-amber-50 text-amber-700 border-amber-200/70 dark:bg-amber-950/50 dark:text-amber-400 dark:border-amber-800/60',
    FAILED: 'bg-red-50 text-red-700 border-red-200/70 dark:bg-red-950/50 dark:text-red-400 dark:border-red-800/60',
    OPEN: 'bg-amber-50 text-amber-700 border-amber-200/70 dark:bg-amber-950/50 dark:text-amber-400 dark:border-amber-800/60',
    IN_PROGRESS: 'bg-blue-50 text-blue-700 border-blue-200/70 dark:bg-blue-950/50 dark:text-blue-400 dark:border-blue-800/60',
    RESOLVED: 'bg-emerald-50 text-emerald-700 border-emerald-200/70 dark:bg-emerald-950/50 dark:text-emerald-400 dark:border-emerald-800/60',
  };
  const label =
    s === 'PAID_BY_COUPON'
      ? 'Paid (Coupon)'
      : s === 'CREATED'
      ? 'Pending'
      : s === 'IN_PROGRESS'
      ? 'In Progress'
      : s.charAt(0) + s.slice(1).toLowerCase();

  return (
    <span className={`inline-flex items-center px-2 py-0.5 rounded-md border text-[11px] font-medium whitespace-nowrap ${map[s] || 'bg-gray-100 text-gray-700 border-gray-200 dark:bg-gray-800 dark:text-gray-300 dark:border-gray-700'}`}>
      {label}
    </span>
  );
}

const TABS = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'users', label: 'Users', icon: Users },
  { id: 'billings', label: 'All Billings', icon: Receipt },
  { id: 'coupons', label: 'Coupons', icon: TicketPercent },
  { id: 'tickets', label: 'Support Tickets', icon: MessageSquare },
];

export default function AdminDashboardPage({ defaultTab = 'overview' }) {
  const { user } = useAuth();
  const [activeTab, setActiveTab] = useState(defaultTab);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [toast, setToast] = useState('');

  // Overview state
  const [overview, setOverview] = useState(null);

  // Users state
  const [usersData, setUsersData] = useState({ users: [], total: 0 });
  const [userSearch, setUserSearch] = useState('');
  const [userPlanFilter, setUserPlanFilter] = useState('all');

  // Billings state
  const [billingsData, setBillingsData] = useState({ billings: [], summary: {} });
  const [billingSearch, setBillingSearch] = useState('');
  const [billingStatusFilter, setBillingStatusFilter] = useState('ALL');

  // Tickets state
  const [ticketsData, setTicketsData] = useState({ tickets: [], total: 0 });

  // Coupons state
  const [coupons, setCoupons] = useState([]);
  const [copiedId, setCopiedId] = useState(null);
  const [code, setCode] = useState('');
  const [description, setDescription] = useState('');
  const [discountType, setDiscountType] = useState('percent');
  const [discountValue, setDiscountValue] = useState('20');
  const [maxDiscountInr, setMaxDiscountInr] = useState('');
  const [minAmountInr, setMinAmountInr] = useState('0');
  const [applicablePlans, setApplicablePlans] = useState([]);
  const [maxUses, setMaxUses] = useState('');
  const [maxUsesPerUser, setMaxUsesPerUser] = useState('1');
  const [expiresAt, setExpiresAt] = useState('');
  const [creating, setCreating] = useState(false);
  const [redemptionModal, setRedemptionModal] = useState(null);
  const [loadingRedemptions, setLoadingRedemptions] = useState(false);

  useEffect(() => {
    setActiveTab(defaultTab);
  }, [defaultTab]);

  const showToast = (msg) => {
    setToast(msg);
    setTimeout(() => setToast(''), 3500);
  };

  const fetchAll = useCallback(async () => {
    if (!user?.is_admin) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError('');
    try {
      const [ov, usr, bil, cpn, tkt] = await Promise.all([
        adminService.getOverview(),
        adminService.getUsers({ search: userSearch, plan: userPlanFilter }),
        adminService.getBillings({ search: billingSearch, status: billingStatusFilter }),
        subscriptionService.adminListCoupons(),
        adminService.getTickets(),
      ]);
      setOverview(ov);
      setUsersData(usr || { users: [], total: 0 });
      setBillingsData(bil || { billings: [], summary: {} });
      setCoupons(Array.isArray(cpn) ? cpn : []);
      setTicketsData(tkt || { tickets: [], total: 0 });
    } catch (err) {
      setError(getApiError(err, 'Failed to load admin dashboard data.'));
    } finally {
      setLoading(false);
    }
  }, [user?.is_admin, userSearch, userPlanFilter, billingSearch, billingStatusFilter]);

  useEffect(() => {
    fetchAll();
  }, [fetchAll]);

  const handleTogglePlan = (planId) => {
    setApplicablePlans((prev) =>
      prev.includes(planId) ? prev.filter((p) => p !== planId) : [...prev, planId]
    );
  };

  const handleCreateCoupon = async (e) => {
    e.preventDefault();
    setCreating(true);
    setError('');
    try {
      const payload = {
        code: code.trim() || null,
        description: description.trim(),
        discount_type: discountType,
        discount_value: Number(discountValue),
        max_discount_inr: discountType === 'percent' && maxDiscountInr ? Number(maxDiscountInr) : null,
        min_amount_inr: Number(minAmountInr || 0),
        applicable_plans: applicablePlans,
        max_uses: maxUses ? Number(maxUses) : null,
        max_uses_per_user: Number(maxUsesPerUser || 1),
        expires_at: expiresAt ? new Date(expiresAt).toISOString() : null,
        is_active: true,
      };
      const created = await subscriptionService.adminCreateCoupon(payload);
      setCoupons((prev) => [created, ...prev]);
      setCode('');
      setDescription('');
      setMaxDiscountInr('');
      setMaxUses('');
      setExpiresAt('');
      setApplicablePlans([]);
      showToast(`Coupon "${created.code}" generated successfully.`);
    } catch (err) {
      setError(getApiError(err, 'Could not generate coupon.'));
    } finally {
      setCreating(false);
    }
  };

  const handleToggleCouponActive = async (coupon) => {
    try {
      const updated = await subscriptionService.adminUpdateCoupon(coupon.id, {
        is_active: !coupon.is_active,
      });
      setCoupons((prev) => prev.map((c) => (c.id === coupon.id ? updated : c)));
      showToast(`Coupon "${coupon.code}" ${updated.is_active ? 'activated' : 'paused'}.`);
    } catch (err) {
      setError(getApiError(err, 'Failed to update coupon.'));
    }
  };

  const handleDeleteCoupon = async (coupon) => {
    if (!window.confirm(`Delete coupon "${coupon.code}" permanently?`)) return;
    try {
      await subscriptionService.adminDeleteCoupon(coupon.id);
      setCoupons((prev) => prev.filter((c) => c.id !== coupon.id));
      showToast(`Coupon "${coupon.code}" deleted.`);
    } catch (err) {
      setError(getApiError(err, 'Failed to delete coupon.'));
    }
  };

  const handleViewRedemptions = async (coupon) => {
    setLoadingRedemptions(true);
    setRedemptionModal({ coupon, redemptions: [] });
    try {
      const res = await subscriptionService.adminCouponRedemptions(coupon.id);
      setRedemptionModal(res);
    } catch (err) {
      setError(getApiError(err, 'Could not load redemption logs.'));
      setRedemptionModal(null);
    } finally {
      setLoadingRedemptions(false);
    }
  };

  const handleCopyCode = async (coupon) => {
    try {
      await navigator.clipboard.writeText(coupon.code);
      setCopiedId(coupon.id);
      setTimeout(() => setCopiedId(null), 2000);
    } catch {}
  };

  const handleUpdateTicketStatus = async (ticketId, nextStatus) => {
    try {
      await adminService.updateTicketStatus(ticketId, nextStatus);
      setTicketsData((prev) => ({
        ...prev,
        tickets: prev.tickets.map((t) =>
          t.id === ticketId ? { ...t, status: nextStatus } : t
        ),
      }));
      showToast(`Ticket updated to ${nextStatus.replace('_', ' ')}.`);
    } catch (err) {
      setError(getApiError(err, 'Failed to update ticket status.'));
    }
  };

  const handleExportBillingsCsv = () => {
    const rows = billingsData.billings || [];
    if (!rows.length) return;
    const headers = ['Date', 'User Name', 'User Email', 'Plan', 'Reference ID', 'Method', 'Coupon', 'Original INR', 'Discount INR', 'Paid INR', 'Status'];
    const csvRows = [
      headers.join(','),
      ...rows.map((r) =>
        [
          formatDate(r.created_at, true),
          r.user_name || '',
          r.user_email || '',
          r.plan || '',
          r.transaction_id || r.order_id || '',
          r.payment_method || '',
          r.coupon_code || '',
          (Number(r.original_amount_paise || 0) / 100).toFixed(2),
          (Number(r.discount_paise || 0) / 100).toFixed(2),
          (Number(r.amount_paise || 0) / 100).toFixed(2),
          r.status || '',
        ]
          .map((v) => `"${String(v).replace(/"/g, '""')}"`)
          .join(',')
      ),
    ];
    const blob = new Blob([csvRows.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `applyzen-billings-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  if (!user?.is_admin) {
    return (
      <div className="max-w-lg mx-auto my-12 bg-white dark:bg-[#111827] rounded-xl border border-red-200 dark:border-red-900/60 p-8 text-center space-y-3">
        <div className="w-11 h-11 rounded-full bg-red-50 dark:bg-red-950/50 text-red-600 dark:text-red-400 flex items-center justify-center mx-auto">
          <ShieldAlert className="w-5 h-5" />
        </div>
        <h2 className="text-base font-semibold text-gray-900 dark:text-white">Admin Access Required</h2>
        <p className="text-xs text-gray-500 dark:text-gray-400 leading-relaxed">
          Only administrators can view platform monitoring, all billing records, or generate coupons.
          Add your email to <code className="px-1.5 py-0.5 bg-gray-100 dark:bg-gray-800 rounded font-mono">ADMIN_EMAILS</code> in{' '}
          <code className="px-1.5 py-0.5 bg-gray-100 dark:bg-gray-800 rounded font-mono">backend/.env</code> or set{' '}
          <code className="px-1.5 py-0.5 bg-gray-100 dark:bg-gray-800 rounded font-mono">role: "admin"</code> in MongoDB.
        </p>
      </div>
    );
  }

  const kpis = overview?.kpis || {};
  const planDist = overview?.plan_distribution || { Free: 0, Pro: 0, Enterprise: 0 };
  const totalUsersForBar = Math.max(1, (planDist.Free || 0) + (planDist.Pro || 0) + (planDist.Enterprise || 0));
  const billingSummary = billingsData.summary || {};

  return (
    <div className="max-w-7xl mx-auto space-y-6 pb-10">
      {/* Toast */}
      {toast && (
        <div className="fixed top-6 right-6 z-50 px-4 py-2.5 rounded-lg bg-[#05603a] text-white text-xs font-medium shadow-lg flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4" />
          <span>{toast}</span>
        </div>
      )}

      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-widest text-[#05603a] dark:text-emerald-400 flex items-center gap-1.5">
            <ShieldCheck className="w-3.5 h-3.5" />
            Admin Control Panel
          </p>
          <h2 className="text-2xl font-bold text-gray-900 dark:text-white tracking-tight mt-0.5">
            Platform Monitoring &amp; Billing
          </h2>
          <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">
            Monitor users, review all transactions across accounts, manage support tickets, and generate coupons.
          </p>
        </div>

        <button
          onClick={fetchAll}
          disabled={loading}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 hover:bg-gray-50 dark:hover:bg-gray-700 text-xs font-medium text-gray-700 dark:text-gray-200 cursor-pointer shrink-0 self-start sm:self-auto"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          Refresh Data
        </button>
      </div>

      {/* Navigation Tabs */}
      <div className="border-b border-gray-200 dark:border-gray-800 overflow-x-auto">
        <div className="flex items-center gap-1 min-w-max">
          {TABS.map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id)}
                className={`inline-flex items-center gap-2 px-4 py-2.5 text-xs font-medium border-b-2 transition-colors cursor-pointer whitespace-nowrap ${
                  active
                    ? 'border-[#05603a] text-[#05603a] dark:text-emerald-400 dark:border-emerald-400'
                    : 'border-transparent text-gray-500 dark:text-gray-400 hover:text-gray-800 dark:hover:text-gray-200'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{tab.label}</span>
                {tab.id === 'tickets' && (kpis.open_tickets || 0) > 0 && (
                  <span className="px-1.5 py-0.2 rounded-full bg-amber-100 text-amber-800 text-[10px] font-semibold">
                    {kpis.open_tickets}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {error && (
        <div className="p-3 rounded-lg bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300 flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* ========================= TAB: OVERVIEW ========================= */}
      {activeTab === 'overview' && (
        <div className="space-y-6">
          {/* KPI Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white dark:bg-[#111827] p-4 rounded-xl border border-gray-200 dark:border-gray-800">
              <div className="flex items-center justify-between text-xs text-gray-500 dark:text-gray-400">
                <span>Total Users</span>
                <Users className="w-4 h-4 text-[#05603a] dark:text-emerald-400" />
              </div>
              <p className="text-2xl font-bold text-gray-900 dark:text-white mt-2 tabular-nums">
                {kpis.total_users ?? 0}
              </p>
              <p className="text-[11px] text-gray-500 dark:text-gray-400 mt-1">
                +{kpis.new_users_this_month ?? 0} this month · {kpis.paid_subscribers ?? 0} paid
              </p>
            </div>

            <div className="bg-white dark:bg-[#111827] p-4 rounded-xl border border-gray-200 dark:border-gray-800">
              <div className="flex items-center justify-between text-xs text-gray-500 dark:text-gray-400">
                <span>Total Revenue (INR)</span>
                <IndianRupee className="w-4 h-4 text-[#05603a] dark:text-emerald-400" />
              </div>
              <p className="text-2xl font-bold text-[#05603a] dark:text-emerald-400 mt-2 tabular-nums">
                {kpis.total_revenue_formatted || '₹0'}
              </p>
              <p className="text-[11px] text-gray-500 dark:text-gray-400 mt-1">
                {kpis.month_revenue_formatted || '₹0'} this month · {kpis.paid_transactions ?? 0} paid txns
              </p>
            </div>

            <div className="bg-white dark:bg-[#111827] p-4 rounded-xl border border-gray-200 dark:border-gray-800">
              <div className="flex items-center justify-between text-xs text-gray-500 dark:text-gray-400">
                <span>Platform Activity</span>
                <Briefcase className="w-4 h-4 text-[#05603a] dark:text-emerald-400" />
              </div>
              <p className="text-2xl font-bold text-gray-900 dark:text-white mt-2 tabular-nums">
                {kpis.total_opportunities ?? 0}
              </p>
              <p className="text-[11px] text-gray-500 dark:text-gray-400 mt-1">
                Opportunities · {kpis.total_applications ?? 0} apps · {kpis.total_resumes ?? 0} resumes
              </p>
            </div>

            <div className="bg-white dark:bg-[#111827] p-4 rounded-xl border border-gray-200 dark:border-gray-800">
              <div className="flex items-center justify-between text-xs text-gray-500 dark:text-gray-400">
                <span>Coupons &amp; Support</span>
                <TicketPercent className="w-4 h-4 text-[#05603a] dark:text-emerald-400" />
              </div>
              <p className="text-2xl font-bold text-gray-900 dark:text-white mt-2 tabular-nums">
                {kpis.active_coupons ?? 0}{' '}
                <span className="text-xs font-normal text-gray-400">active</span>
              </p>
              <p className="text-[11px] text-gray-500 dark:text-gray-400 mt-1">
                {kpis.total_redemptions ?? 0} redemptions · {kpis.open_tickets ?? 0} open tickets
              </p>
            </div>
          </div>

          {/* Middle row: Plan Distribution + Connected Inboxes & Gateway */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            <div className="lg:col-span-7 bg-white dark:bg-[#111827] p-5 rounded-xl border border-gray-200 dark:border-gray-800 space-y-4">
              <h3 className="text-sm font-semibold text-gray-900 dark:text-white">Plan Distribution</h3>
              <div className="space-y-3">
                {[
                  { label: 'Free Tier', count: planDist.Free || 0, bar: 'bg-gray-400' },
                  { label: 'Pro Copilot', count: planDist.Pro || 0, bar: 'bg-[#05603a]' },
                  { label: 'Career OS Ultra', count: planDist.Enterprise || 0, bar: 'bg-emerald-500' },
                ].map((item) => {
                  const pct = Math.round((item.count / totalUsersForBar) * 100);
                  return (
                    <div key={item.label} className="space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-medium text-gray-700 dark:text-gray-300">{item.label}</span>
                        <span className="text-gray-500 dark:text-gray-400 tabular-nums">
                          {item.count} users ({pct}%)
                        </span>
                      </div>
                      <div className="w-full h-2 bg-gray-100 dark:bg-gray-800 rounded-full overflow-hidden">
                        <div className={`h-full rounded-full ${item.bar}`} style={{ width: `${pct}%` }} />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="lg:col-span-5 bg-white dark:bg-[#111827] p-5 rounded-xl border border-gray-200 dark:border-gray-800 space-y-3">
              <h3 className="text-sm font-semibold text-gray-900 dark:text-white">System &amp; Integrations</h3>
              <div className="divide-y divide-gray-100 dark:divide-gray-800 text-xs">
                <div className="py-2.5 flex items-center justify-between">
                  <span className="flex items-center gap-2 text-gray-600 dark:text-gray-400">
                    <Server className="w-3.5 h-3.5" /> Payment Gateway (Cashfree)
                  </span>
                  <span className={`font-medium px-2 py-0.5 rounded-md text-[11px] ${
                    overview?.gateway?.configured
                      ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-400'
                      : 'bg-amber-50 text-amber-700 dark:bg-amber-950/50 dark:text-amber-400'
                  }`}>
                    {overview?.gateway?.configured ? overview.gateway.mode : 'Not configured'}
                  </span>
                </div>
                <div className="py-2.5 flex items-center justify-between">
                  <span className="flex items-center gap-2 text-gray-600 dark:text-gray-400">
                    <Mail className="w-3.5 h-3.5" /> Connected Gmail Inboxes
                  </span>
                  <span className="font-semibold text-gray-900 dark:text-white tabular-nums">
                    {kpis.connected_gmail ?? 0}
                  </span>
                </div>
                <div className="py-2.5 flex items-center justify-between">
                  <span className="flex items-center gap-2 text-gray-600 dark:text-gray-400">
                    <Mail className="w-3.5 h-3.5" /> Connected Outlook Inboxes
                  </span>
                  <span className="font-semibold text-gray-900 dark:text-white tabular-nums">
                    {kpis.connected_outlook ?? 0}
                  </span>
                </div>
                <div className="py-2.5 flex items-center justify-between">
                  <span className="flex items-center gap-2 text-gray-600 dark:text-gray-400">
                    <FileCheck className="w-3.5 h-3.5" /> Pending / Failed Orders
                  </span>
                  <span className="font-semibold text-gray-900 dark:text-white tabular-nums">
                    {kpis.pending_orders ?? 0} / {kpis.failed_orders ?? 0}
                  </span>
                </div>
                <div className="py-2.5 flex items-center justify-between">
                  <span className="flex items-center gap-2 text-gray-600 dark:text-gray-400">
                    <TicketPercent className="w-3.5 h-3.5" /> Discounts Redeemed
                  </span>
                  <span className="font-semibold text-[#05603a] dark:text-emerald-400 tabular-nums">
                    {kpis.total_discount_formatted || '₹0'}
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* Bottom row: Recent Users & Recent Payments */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <div className="bg-white dark:bg-[#111827] rounded-xl border border-gray-200 dark:border-gray-800 overflow-hidden">
              <div className="px-5 py-3.5 border-b border-gray-100 dark:border-gray-800 flex items-center justify-between">
                <h3 className="text-sm font-semibold text-gray-900 dark:text-white">Recent Users</h3>
                <button
                  onClick={() => setActiveTab('users')}
                  className="text-xs font-medium text-[#05603a] dark:text-emerald-400 hover:underline cursor-pointer"
                >
                  View all
                </button>
              </div>
              <div className="divide-y divide-gray-100 dark:divide-gray-800 text-xs">
                {(overview?.recent_users || []).length === 0 ? (
                  <p className="p-6 text-center text-gray-500">No users yet.</p>
                ) : (
                  overview.recent_users.map((u) => (
                    <div key={u.id} className="px-5 py-3 flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <p className="font-medium text-gray-900 dark:text-white truncate">
                          {u.full_name || 'Unnamed User'}
                          {u.is_admin && (
                            <span className="ml-1.5 text-[10px] px-1.5 py-0.2 rounded bg-emerald-50 text-[#05603a] font-medium">
                              Admin
                            </span>
                          )}
                        </p>
                        <p className="text-[11px] text-gray-500 truncate">{u.email}</p>
                      </div>
                      <div className="text-right shrink-0">
                        <span className="text-[11px] font-medium text-gray-700 dark:text-gray-300">
                          {u.subscription_plan}
                        </span>
                        <p className="text-[10.5px] text-gray-400">{formatDate(u.created_at)}</p>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>

            <div className="bg-white dark:bg-[#111827] rounded-xl border border-gray-200 dark:border-gray-800 overflow-hidden">
              <div className="px-5 py-3.5 border-b border-gray-100 dark:border-gray-800 flex items-center justify-between">
                <h3 className="text-sm font-semibold text-gray-900 dark:text-white">Recent Payments</h3>
                <button
                  onClick={() => setActiveTab('billings')}
                  className="text-xs font-medium text-[#05603a] dark:text-emerald-400 hover:underline cursor-pointer"
                >
                  All billings
                </button>
              </div>
              <div className="divide-y divide-gray-100 dark:divide-gray-800 text-xs">
                {(overview?.recent_payments || []).length === 0 ? (
                  <p className="p-6 text-center text-gray-500">No payments recorded yet.</p>
                ) : (
                  overview.recent_payments.map((p) => (
                    <div key={p.id} className="px-5 py-3 flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <p className="font-medium text-gray-900 dark:text-white truncate">{p.user_email}</p>
                        <p className="text-[11px] text-gray-500 truncate">
                          {p.plan} · {formatDate(p.created_at)}
                        </p>
                      </div>
                      <div className="text-right shrink-0">
                        <p className="font-semibold text-gray-900 dark:text-white tabular-nums">
                          {p.amount_formatted}
                        </p>
                        <StatusBadge status={p.status} />
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ========================= TAB: USERS ========================= */}
      {activeTab === 'users' && (
        <div className="bg-white dark:bg-[#111827] rounded-xl border border-gray-200 dark:border-gray-800 overflow-hidden">
          <div className="p-4 border-b border-gray-100 dark:border-gray-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="relative flex-1 max-w-sm">
              <Search className="w-3.5 h-3.5 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={userSearch}
                onChange={(e) => setUserSearch(e.target.value)}
                placeholder="Search by name, email, or connected inbox..."
                className="w-full pl-9 pr-3 py-2 text-xs rounded-lg border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-900/50 focus:outline-none focus:border-[#05603a]"
              />
            </div>
            <div className="flex items-center gap-2">
              <select
                value={userPlanFilter}
                onChange={(e) => setUserPlanFilter(e.target.value)}
                className="text-xs px-3 py-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 focus:outline-none focus:border-[#05603a]"
              >
                <option value="all">All Plans</option>
                <option value="free">Free</option>
                <option value="pro">Pro</option>
                <option value="enterprise">Enterprise</option>
              </select>
              <span className="text-xs text-gray-500 whitespace-nowrap">
                {usersData.total || 0} users
              </span>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-gray-50/80 dark:bg-gray-900/50 text-gray-500 dark:text-gray-400 text-[11px] font-medium border-b border-gray-100 dark:border-gray-800">
                <tr>
                  <th className="px-5 py-3">User</th>
                  <th className="px-5 py-3">Plan</th>
                  <th className="px-5 py-3">Connected Inboxes</th>
                  <th className="px-5 py-3 text-right">Opps / Apps</th>
                  <th className="px-5 py-3 text-right">Total Paid</th>
                  <th className="px-5 py-3 text-right">Joined</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100 dark:divide-gray-800">
                {(usersData.users || []).length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-5 py-10 text-center text-gray-500">
                      No matching users found.
                    </td>
                  </tr>
                ) : (
                  usersData.users.map((u) => (
                    <tr key={u.id} className="hover:bg-gray-50/50 dark:hover:bg-gray-800/40">
                      <td className="px-5 py-3">
                        <p className="font-medium text-gray-900 dark:text-white">
                          {u.full_name || 'Unnamed User'}
                          {u.is_admin && (
                            <span className="ml-1.5 text-[10px] px-1.5 py-0.2 rounded bg-emerald-50 text-[#05603a] font-medium">
                              Admin
                            </span>
                          )}
                        </p>
                        <p className="text-[11px] text-gray-500">{u.email}</p>
                      </td>
                      <td className="px-5 py-3">
                        <span className="font-medium text-gray-800 dark:text-gray-200">
                          {u.subscription_plan}
                        </span>
                        {u.subscription_expires_at && (
                          <p className="text-[10.5px] text-gray-400">
                            Exp: {formatDate(u.subscription_expires_at)}
                          </p>
                        )}
                      </td>
                      <td className="px-5 py-3">
                        {u.connected_inboxes?.length ? (
                          <div className="space-y-0.5">
                            {u.connected_inboxes.map((i, idx) => (
                              <span key={idx} className="block text-[11px] text-gray-600 dark:text-gray-400 capitalize">
                                {i.provider}: {i.account_email}
                              </span>
                            ))}
                          </div>
                        ) : (
                          <span className="text-gray-400">None</span>
                        )}
                      </td>
                      <td className="px-5 py-3 text-right tabular-nums text-gray-700 dark:text-gray-300">
                        {u.opportunities_count} / {u.applications_count}
                      </td>
                      <td className="px-5 py-3 text-right font-semibold text-gray-900 dark:text-white tabular-nums">
                        {u.total_paid_formatted}
                        {u.payments_count > 0 && (
                          <span className="block text-[10.5px] font-normal text-gray-400">
                            {u.payments_count} txns
                          </span>
                        )}
                      </td>
                      <td className="px-5 py-3 text-right text-gray-500 whitespace-nowrap">
                        {formatDate(u.created_at)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ========================= TAB: ALL BILLINGS ========================= */}
      {activeTab === 'billings' && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="bg-white dark:bg-[#111827] p-4 rounded-xl border border-gray-200 dark:border-gray-800">
              <p className="text-[11px] text-gray-500">Total Collected</p>
              <p className="text-xl font-bold text-[#05603a] dark:text-emerald-400 mt-1 tabular-nums">
                {billingSummary.total_revenue_formatted || '₹0'}
              </p>
            </div>
            <div className="bg-white dark:bg-[#111827] p-4 rounded-xl border border-gray-200 dark:border-gray-800">
              <p className="text-[11px] text-gray-500">Discounts Given</p>
              <p className="text-xl font-bold text-gray-900 dark:text-white mt-1 tabular-nums">
                {billingSummary.total_discount_formatted || '₹0'}
              </p>
            </div>
            <div className="bg-white dark:bg-[#111827] p-4 rounded-xl border border-gray-200 dark:border-gray-800">
              <p className="text-[11px] text-gray-500">Paid Transactions</p>
              <p className="text-xl font-bold text-gray-900 dark:text-white mt-1 tabular-nums">
                {billingSummary.paid_count ?? 0}
              </p>
            </div>
            <div className="bg-white dark:bg-[#111827] p-4 rounded-xl border border-gray-200 dark:border-gray-800">
              <p className="text-[11px] text-gray-500">Pending / Failed</p>
              <p className="text-xl font-bold text-gray-900 dark:text-white mt-1 tabular-nums">
                {billingSummary.pending_count ?? 0} / {billingSummary.failed_count ?? 0}
              </p>
            </div>
          </div>

          <div className="bg-white dark:bg-[#111827] rounded-xl border border-gray-200 dark:border-gray-800 overflow-hidden">
            <div className="p-4 border-b border-gray-100 dark:border-gray-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="relative flex-1 max-w-sm">
                <Search className="w-3.5 h-3.5 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={billingSearch}
                  onChange={(e) => setBillingSearch(e.target.value)}
                  placeholder="Search email, order ID, plan, or coupon..."
                  className="w-full pl-9 pr-3 py-2 text-xs rounded-lg border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-900/50 focus:outline-none focus:border-[#05603a]"
                />
              </div>
              <div className="flex items-center gap-2">
                <select
                  value={billingStatusFilter}
                  onChange={(e) => setBillingStatusFilter(e.target.value)}
                  className="text-xs px-3 py-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 focus:outline-none focus:border-[#05603a]"
                >
                  <option value="ALL">All Statuses</option>
                  <option value="PAID_ALL">All Paid</option>
                  <option value="PAID">Paid (Gateway)</option>
                  <option value="PAID_BY_COUPON">Paid (Coupon)</option>
                  <option value="CREATED">Pending</option>
                  <option value="FAILED">Failed</option>
                </select>
                <button
                  onClick={handleExportBillingsCsv}
                  disabled={!billingsData.billings?.length}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 hover:bg-gray-50 dark:hover:bg-gray-700 text-xs font-medium text-gray-700 dark:text-gray-200 cursor-pointer disabled:opacity-40"
                >
                  <Download className="w-3.5 h-3.5" />
                  Export CSV
                </button>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-gray-50/80 dark:bg-gray-900/50 text-gray-500 dark:text-gray-400 text-[11px] font-medium border-b border-gray-100 dark:border-gray-800">
                  <tr>
                    <th className="px-4 py-3">Date</th>
                    <th className="px-4 py-3">Customer</th>
                    <th className="px-4 py-3">Plan</th>
                    <th className="px-4 py-3">Reference</th>
                    <th className="px-4 py-3">Method</th>
                    <th className="px-4 py-3">Coupon</th>
                    <th className="px-4 py-3 text-right">Amount</th>
                    <th className="px-4 py-3 text-right">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100 dark:divide-gray-800">
                  {(billingsData.billings || []).length === 0 ? (
                    <tr>
                      <td colSpan={8} className="px-5 py-10 text-center text-gray-500">
                        No billing records found.
                      </td>
                    </tr>
                  ) : (
                    billingsData.billings.map((b) => (
                      <tr key={b.id} className="hover:bg-gray-50/50 dark:hover:bg-gray-800/40">
                        <td className="px-4 py-3 text-gray-600 dark:text-gray-400 whitespace-nowrap">
                          {formatDate(b.created_at, true)}
                        </td>
                        <td className="px-4 py-3">
                          <p className="font-medium text-gray-900 dark:text-white">{b.user_name || '—'}</p>
                          <p className="text-[11px] text-gray-500">{b.user_email || b.user_id}</p>
                        </td>
                        <td className="px-4 py-3 font-medium text-gray-900 dark:text-white">{b.plan}</td>
                        <td className="px-4 py-3 font-mono text-[11px] text-gray-500">{b.transaction_id}</td>
                        <td className="px-4 py-3 capitalize text-gray-600 dark:text-gray-400">
                          {b.payment_method === 'upi_qr' ? 'Scan & Pay' : b.payment_method}
                          {b.upi_app ? ` (${b.upi_app})` : ''}
                          {b.card_last4 ? ` •••• ${b.card_last4}` : ''}
                        </td>
                        <td className="px-4 py-3 font-mono text-[11px] text-[#05603a] dark:text-emerald-400">
                          {b.coupon_code || '—'}
                          {b.discount_paise > 0 && (
                            <span className="block text-[10px] font-sans text-gray-400">
                              -{b.discount_formatted}
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3 text-right font-semibold text-gray-900 dark:text-white tabular-nums">
                          {b.amount_formatted}
                        </td>
                        <td className="px-4 py-3 text-right">
                          <StatusBadge status={b.status} />
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ========================= TAB: COUPONS ========================= */}
      {activeTab === 'coupons' && (
        <div className="space-y-5">
          <form
            onSubmit={handleCreateCoupon}
            className="bg-white dark:bg-[#111827] p-5 rounded-xl border border-gray-200 dark:border-gray-800 space-y-4"
          >
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-gray-100 dark:border-gray-800 pb-3">
              <div className="flex items-center gap-2">
                <Plus className="w-4 h-4 text-[#05603a] dark:text-emerald-400" />
                <h3 className="text-sm font-semibold text-gray-900 dark:text-white">Generate New Coupon</h3>
              </div>
              <span className="text-[11px] text-gray-500 flex items-center gap-1">
                <Wand2 className="w-3.5 h-3.5 text-[#05603a] dark:text-emerald-400" />
                Leave code blank to auto-generate
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
              <div>
                <label className="block text-[11px] font-medium text-gray-600 dark:text-gray-400 mb-1">
                  Coupon Code (Optional)
                </label>
                <input
                  type="text"
                  value={code}
                  onChange={(e) => setCode(e.target.value.toUpperCase())}
                  placeholder="e.g. LAUNCH50"
                  className="w-full text-xs font-mono uppercase bg-gray-50 dark:bg-gray-900/50 px-3 py-2 rounded-lg border border-gray-200 dark:border-gray-700 focus:outline-none focus:border-[#05603a]"
                />
              </div>

              <div>
                <label className="block text-[11px] font-medium text-gray-600 dark:text-gray-400 mb-1">
                  Discount Type
                </label>
                <select
                  value={discountType}
                  onChange={(e) => setDiscountType(e.target.value)}
                  className="w-full text-xs bg-gray-50 dark:bg-gray-900/50 px-3 py-2 rounded-lg border border-gray-200 dark:border-gray-700 focus:outline-none focus:border-[#05603a]"
                >
                  <option value="percent">Percentage (% Off)</option>
                  <option value="flat">Flat Amount (₹ Off)</option>
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-medium text-gray-600 dark:text-gray-400 mb-1">
                  Discount Value ({discountType === 'percent' ? '%' : '₹'})
                </label>
                <input
                  type="number"
                  required
                  min="1"
                  max={discountType === 'percent' ? '100' : undefined}
                  step="any"
                  value={discountValue}
                  onChange={(e) => setDiscountValue(e.target.value)}
                  className="w-full text-xs bg-gray-50 dark:bg-gray-900/50 px-3 py-2 rounded-lg border border-gray-200 dark:border-gray-700 focus:outline-none focus:border-[#05603a]"
                />
              </div>

              {discountType === 'percent' ? (
                <div>
                  <label className="block text-[11px] font-medium text-gray-600 dark:text-gray-400 mb-1">
                    Max Discount Cap (₹)
                  </label>
                  <input
                    type="number"
                    min="1"
                    value={maxDiscountInr}
                    onChange={(e) => setMaxDiscountInr(e.target.value)}
                    placeholder="No cap"
                    className="w-full text-xs bg-gray-50 dark:bg-gray-900/50 px-3 py-2 rounded-lg border border-gray-200 dark:border-gray-700 focus:outline-none focus:border-[#05603a]"
                  />
                </div>
              ) : (
                <div>
                  <label className="block text-[11px] font-medium text-gray-600 dark:text-gray-400 mb-1">
                    Min Plan Amount (₹)
                  </label>
                  <input
                    type="number"
                    min="0"
                    value={minAmountInr}
                    onChange={(e) => setMinAmountInr(e.target.value)}
                    className="w-full text-xs bg-gray-50 dark:bg-gray-900/50 px-3 py-2 rounded-lg border border-gray-200 dark:border-gray-700 focus:outline-none focus:border-[#05603a]"
                  />
                </div>
              )}

              <div>
                <label className="block text-[11px] font-medium text-gray-600 dark:text-gray-400 mb-1">
                  Total Max Uses
                </label>
                <input
                  type="number"
                  min="1"
                  value={maxUses}
                  onChange={(e) => setMaxUses(e.target.value)}
                  placeholder="Unlimited"
                  className="w-full text-xs bg-gray-50 dark:bg-gray-900/50 px-3 py-2 rounded-lg border border-gray-200 dark:border-gray-700 focus:outline-none focus:border-[#05603a]"
                />
              </div>

              <div>
                <label className="block text-[11px] font-medium text-gray-600 dark:text-gray-400 mb-1">
                  Max Uses / User
                </label>
                <input
                  type="number"
                  min="1"
                  required
                  value={maxUsesPerUser}
                  onChange={(e) => setMaxUsesPerUser(e.target.value)}
                  className="w-full text-xs bg-gray-50 dark:bg-gray-900/50 px-3 py-2 rounded-lg border border-gray-200 dark:border-gray-700 focus:outline-none focus:border-[#05603a]"
                />
              </div>

              <div>
                <label className="block text-[11px] font-medium text-gray-600 dark:text-gray-400 mb-1">
                  Expiry Date &amp; Time
                </label>
                <input
                  type="datetime-local"
                  value={expiresAt}
                  onChange={(e) => setExpiresAt(e.target.value)}
                  className="w-full text-xs bg-gray-50 dark:bg-gray-900/50 px-3 py-2 rounded-lg border border-gray-200 dark:border-gray-700 focus:outline-none focus:border-[#05603a]"
                />
              </div>

              <div>
                <label className="block text-[11px] font-medium text-gray-600 dark:text-gray-400 mb-1">
                  Note / Campaign
                </label>
                <input
                  type="text"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="e.g. Launch offer"
                  className="w-full text-xs bg-gray-50 dark:bg-gray-900/50 px-3 py-2 rounded-lg border border-gray-200 dark:border-gray-700 focus:outline-none focus:border-[#05603a]"
                />
              </div>
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2 border-t border-gray-100 dark:border-gray-800">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="font-medium text-gray-600 dark:text-gray-400">Plans:</span>
                {[
                  { id: 'pro', label: 'Pro Copilot (₹1,499)' },
                  { id: 'enterprise', label: 'Career OS Ultra (₹3,999)' },
                ].map((p) => {
                  const selected = applicablePlans.includes(p.id);
                  return (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => handleTogglePlan(p.id)}
                      className={`px-2.5 py-1 rounded-md border text-[11px] font-medium cursor-pointer transition-colors ${
                        selected
                          ? 'bg-[#05603a] text-white border-[#05603a]'
                          : 'bg-gray-50 dark:bg-gray-800 text-gray-700 dark:text-gray-300 border-gray-200 dark:border-gray-700'
                      }`}
                    >
                      {p.label}
                    </button>
                  );
                })}
                {applicablePlans.length === 0 && (
                  <span className="text-[11px] text-gray-400">All paid plans</span>
                )}
              </div>

              <button
                type="submit"
                disabled={creating}
                className="px-4 py-2 rounded-lg bg-[#05603a] hover:bg-[#044f2f] text-white text-xs font-medium cursor-pointer disabled:opacity-50 shrink-0"
              >
                {creating ? 'Generating...' : 'Generate Coupon'}
              </button>
            </div>
          </form>

          <div className="bg-white dark:bg-[#111827] rounded-xl border border-gray-200 dark:border-gray-800 overflow-hidden">
            <div className="px-5 py-3.5 border-b border-gray-100 dark:border-gray-800">
              <h3 className="text-sm font-semibold text-gray-900 dark:text-white">
                Generated Coupons ({coupons.length})
              </h3>
            </div>
            {coupons.length === 0 ? (
              <div className="p-10 text-center text-xs text-gray-500">
                No coupons created yet. Use the form above to generate one.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-gray-50/80 dark:bg-gray-900/50 text-gray-500 dark:text-gray-400 text-[11px] font-medium border-b border-gray-100 dark:border-gray-800">
                    <tr>
                      <th className="px-5 py-3">Code</th>
                      <th className="px-5 py-3">Discount</th>
                      <th className="px-5 py-3">Plans</th>
                      <th className="px-5 py-3">Usage</th>
                      <th className="px-5 py-3">Expires</th>
                      <th className="px-5 py-3 text-center">Status</th>
                      <th className="px-5 py-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100 dark:divide-gray-800">
                    {coupons.map((c) => (
                      <tr key={c.id} className="hover:bg-gray-50/50 dark:hover:bg-gray-800/40">
                        <td className="px-5 py-3">
                          <div className="flex items-center gap-2">
                            <span className="font-mono font-semibold text-gray-900 dark:text-white bg-gray-100 dark:bg-gray-800 px-2 py-0.5 rounded">
                              {c.code}
                            </span>
                            <button
                              onClick={() => handleCopyCode(c)}
                              className="text-gray-400 hover:text-[#05603a] cursor-pointer"
                              title="Copy code"
                            >
                              {copiedId === c.id ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                            </button>
                          </div>
                          {c.description && <p className="text-[10.5px] text-gray-500 mt-0.5">{c.description}</p>}
                        </td>
                        <td className="px-5 py-3 font-semibold text-[#05603a] dark:text-emerald-400">
                          {c.discount_type === 'percent' ? `${c.discount_value}% OFF` : `${formatINR(c.discount_value)} OFF`}
                          {c.max_discount_inr && (
                            <span className="block text-[10px] font-normal text-gray-500">
                              Cap {formatINR(c.max_discount_inr)}
                            </span>
                          )}
                        </td>
                        <td className="px-5 py-3 text-gray-600 dark:text-gray-400 capitalize">
                          {c.applicable_plans?.length ? c.applicable_plans.join(', ') : 'All paid'}
                        </td>
                        <td className="px-5 py-3">
                          <button
                            onClick={() => handleViewRedemptions(c)}
                            className="font-medium text-blue-600 dark:text-blue-400 hover:underline cursor-pointer tabular-nums"
                          >
                            {c.used_count || 0} / {c.max_uses ?? '∞'}
                          </button>
                          <span className="block text-[10px] text-gray-400">{c.max_uses_per_user}/user</span>
                        </td>
                        <td className="px-5 py-3 text-gray-500 whitespace-nowrap">
                          {c.expires_at ? formatDate(c.expires_at, true) : 'Never'}
                        </td>
                        <td className="px-5 py-3 text-center">
                          <button onClick={() => handleToggleCouponActive(c)} className="cursor-pointer">
                            {c.is_active ? (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-700 border border-emerald-200/70 dark:bg-emerald-950/50 dark:text-emerald-400 dark:border-emerald-800/60 text-[11px] font-medium">
                                <ToggleRight className="w-3.5 h-3.5" /> Active
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-gray-100 text-gray-600 border border-gray-200 dark:bg-gray-800 dark:text-gray-400 dark:border-gray-700 text-[11px] font-medium">
                                <ToggleLeft className="w-3.5 h-3.5" /> Paused
                              </span>
                            )}
                          </button>
                        </td>
                        <td className="px-5 py-3 text-right">
                          <button
                            onClick={() => handleDeleteCoupon(c)}
                            className="p-1.5 rounded-lg text-gray-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40 cursor-pointer"
                            title="Delete coupon"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ========================= TAB: SUPPORT TICKETS ========================= */}
      {activeTab === 'tickets' && (
        <div className="bg-white dark:bg-[#111827] rounded-xl border border-gray-200 dark:border-gray-800 overflow-hidden">
          <div className="px-5 py-3.5 border-b border-gray-100 dark:border-gray-800">
            <h3 className="text-sm font-semibold text-gray-900 dark:text-white">
              Support Tickets ({ticketsData.total || 0})
            </h3>
          </div>
          {(ticketsData.tickets || []).length === 0 ? (
            <div className="p-10 text-center text-xs text-gray-500">No support tickets submitted yet.</div>
          ) : (
            <div className="divide-y divide-gray-100 dark:divide-gray-800">
              {ticketsData.tickets.map((t) => (
                <div key={t.id} className="p-5 flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                  <div className="space-y-1 min-w-0 flex-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-xs font-semibold text-gray-900 dark:text-white">{t.subject}</span>
                      <span className="text-[10.5px] px-2 py-0.5 rounded bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-300">
                        {t.category}
                      </span>
                      <StatusBadge status={t.status} />
                    </div>
                    <p className="text-xs text-gray-600 dark:text-gray-400 leading-relaxed">{t.message}</p>
                    <p className="text-[11px] text-gray-400">
                      {t.user_name ? `${t.user_name} · ` : ''}
                      {t.user_email} · {formatDate(t.created_at, true)}
                    </p>
                  </div>
                  <select
                    value={t.status}
                    onChange={(e) => handleUpdateTicketStatus(t.id, e.target.value)}
                    className="text-xs px-3 py-1.5 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 shrink-0 focus:outline-none focus:border-[#05603a]"
                  >
                    <option value="OPEN">Open</option>
                    <option value="IN_PROGRESS">In Progress</option>
                    <option value="RESOLVED">Resolved</option>
                  </select>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Redemptions Modal */}
      {redemptionModal && (
        <div className="fixed inset-0 z-[60] bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white dark:bg-[#111827] rounded-xl max-w-lg w-full p-5 space-y-4 shadow-xl border border-gray-200 dark:border-gray-800">
            <div className="flex items-center justify-between border-b border-gray-100 dark:border-gray-800 pb-3">
              <div>
                <p className="text-[10.5px] font-medium uppercase tracking-wider text-[#05603a] dark:text-emerald-400">
                  Redemption History
                </p>
                <h3 className="text-base font-semibold font-mono text-gray-900 dark:text-white">
                  {redemptionModal.coupon?.code}
                </h3>
              </div>
              <button
                onClick={() => setRedemptionModal(null)}
                className="p-1.5 rounded-lg text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {loadingRedemptions ? (
              <p className="py-8 text-center text-xs text-gray-500">Loading redemptions...</p>
            ) : redemptionModal.redemptions?.length === 0 ? (
              <p className="py-8 text-center text-xs text-gray-500">No one has redeemed this coupon yet.</p>
            ) : (
              <div className="max-h-72 overflow-y-auto divide-y divide-gray-100 dark:divide-gray-800 text-xs">
                {redemptionModal.redemptions.map((r) => (
                  <div key={r.id} className="py-2.5 flex items-center justify-between gap-2">
                    <div>
                      <p className="font-medium text-gray-900 dark:text-white">{r.user_email || r.user_id}</p>
                      <p className="text-[11px] text-gray-500">
                        Plan: {r.plan_id} · {formatDate(r.redeemed_at, true)}
                      </p>
                    </div>
                    <span className="font-semibold text-[#05603a] dark:text-emerald-400">
                      -{formatINR(r.discount_inr)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

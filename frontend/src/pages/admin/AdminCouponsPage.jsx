import React, { useState, useEffect, useCallback } from 'react';
import {
  TicketPercent,
  Plus,
  Trash2,
  Copy,
  Check,
  ShieldAlert,
  ToggleLeft,
  ToggleRight,
  Users,
  IndianRupee,
  X,
  RefreshCw,
  AlertCircle,
  CheckCircle2,
  Wand2,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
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

export default function AdminCouponsPage() {
  const { user } = useAuth();
  const [coupons, setCoupons] = useState([]);
  const [paymentsData, setPaymentsData] = useState({ payments: [], total_revenue_formatted: '₹0' });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [toast, setToast] = useState('');
  const [copiedId, setCopiedId] = useState(null);

  // Create Form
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

  // Redemptions Modal
  const [redemptionModal, setRedemptionModal] = useState(null);
  const [loadingRedemptions, setLoadingRedemptions] = useState(false);

  const showToast = (msg) => {
    setToast(msg);
    setTimeout(() => setToast(''), 3500);
  };

  const fetchAll = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [couponList, paymentsRes] = await Promise.all([
        subscriptionService.adminListCoupons(),
        subscriptionService.adminListPayments(),
      ]);
      setCoupons(Array.isArray(couponList) ? couponList : []);
      setPaymentsData(paymentsRes || { payments: [], total_revenue_formatted: '₹0' });
    } catch (err) {
      setError(getApiError(err, 'Failed to load admin coupon dashboard.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (user?.is_admin) {
      fetchAll();
    } else {
      setLoading(false);
    }
  }, [user?.is_admin, fetchAll]);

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
      showToast(`Coupon "${created.code}" generated successfully!`);
    } catch (err) {
      setError(getApiError(err, 'Could not generate coupon.'));
    } finally {
      setCreating(false);
    }
  };

  const handleToggleActive = async (coupon) => {
    try {
      const updated = await subscriptionService.adminUpdateCoupon(coupon.id, {
        is_active: !coupon.is_active,
      });
      setCoupons((prev) => prev.map((c) => (c.id === coupon.id ? updated : c)));
      showToast(`Coupon "${coupon.code}" ${updated.is_active ? 'activated' : 'paused'}.`);
    } catch (err) {
      setError(getApiError(err, 'Failed to update coupon status.'));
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

  const formatDate = (iso) => {
    if (!iso) return 'Never';
    try {
      return new Date(iso).toLocaleString('en-IN', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      });
    } catch {
      return iso;
    }
  };

  if (!user?.is_admin) {
    return (
      <div className="max-w-lg mx-auto my-12 bg-white rounded-2xl border border-red-200 p-8 text-center space-y-3 shadow-xs">
        <div className="w-12 h-12 rounded-full bg-red-50 text-red-600 flex items-center justify-center mx-auto">
          <ShieldAlert className="w-6 h-6" />
        </div>
        <h2 className="text-lg font-bold text-gray-900">Admin Access Only</h2>
        <p className="text-xs text-gray-600 leading-relaxed">
          Only administrators can generate, manage, or audit ApplyZen coupon codes and payment records.
          Add your email to <code className="px-1.5 py-0.5 bg-gray-100 rounded font-mono">ADMIN_EMAILS</code> in{' '}
          <code className="px-1.5 py-0.5 bg-gray-100 rounded font-mono">backend/.env</code> or set{' '}
          <code className="px-1.5 py-0.5 bg-gray-100 rounded font-mono">role: "admin"</code> in MongoDB.
        </p>
      </div>
    );
  }

  const activeCouponsCount = coupons.filter((c) => c.is_active).length;
  const totalRedemptions = coupons.reduce((sum, c) => sum + Number(c.used_count || 0), 0);

  return (
    <div className="max-w-6xl mx-auto space-y-8 pb-12">
      {/* Toast */}
      {toast && (
        <div className="fixed top-6 right-6 z-50 px-4 py-3 rounded-xl bg-[#05603a] text-white text-xs font-bold shadow-xl flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4" />
          <span>{toast}</span>
        </div>
      )}

      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <span className="text-[11px] font-bold uppercase tracking-wider text-[#05603a] flex items-center gap-1.5">
            <TicketPercent className="w-3.5 h-3.5" />
            Admin Only • Strictly Server-Protected
          </span>
          <h2 className="text-2xl font-extrabold text-gray-900 tracking-tight mt-0.5">
            Coupon Codes &amp; Payment Audit
          </h2>
          <p className="text-xs text-gray-500 mt-1">
            Generate percentage, flat INR (₹), or 100%-off promo coupons and track verified Cashfree transactions.
          </p>
        </div>
        <button
          onClick={fetchAll}
          disabled={loading}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-gray-200 bg-white hover:bg-gray-50 text-xs font-bold text-gray-700 cursor-pointer shrink-0"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          Refresh
        </button>
      </div>

      {error && (
        <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700 flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white p-5 rounded-2xl border border-gray-200 shadow-2xs">
          <div className="flex items-center justify-between text-xs text-gray-500 font-semibold">
            <span>Active Coupons</span>
            <TicketPercent className="w-4 h-4 text-[#05603a]" />
          </div>
          <p className="text-2xl font-black text-gray-900 mt-2">
            {activeCouponsCount}{' '}
            <span className="text-xs font-medium text-gray-400">/ {coupons.length} total</span>
          </p>
        </div>
        <div className="bg-white p-5 rounded-2xl border border-gray-200 shadow-2xs">
          <div className="flex items-center justify-between text-xs text-gray-500 font-semibold">
            <span>Total Redemptions</span>
            <Users className="w-4 h-4 text-[#05603a]" />
          </div>
          <p className="text-2xl font-black text-gray-900 mt-2">{totalRedemptions}</p>
        </div>
        <div className="bg-white p-5 rounded-2xl border border-gray-200 shadow-2xs">
          <div className="flex items-center justify-between text-xs text-gray-500 font-semibold">
            <span>Verified INR Revenue</span>
            <IndianRupee className="w-4 h-4 text-[#05603a]" />
          </div>
          <p className="text-2xl font-black text-[#05603a] mt-2">
            {paymentsData.total_revenue_formatted || '₹0'}
          </p>
        </div>
      </div>

      {/* Generate Coupon Form */}
      <form
        onSubmit={handleCreateCoupon}
        className="bg-white p-5 sm:p-7 rounded-2xl border border-gray-200 shadow-2xs space-y-5"
      >
        <div className="flex items-center justify-between border-b border-gray-100 pb-3">
          <div className="flex items-center gap-2">
            <Plus className="w-4 h-4 text-[#05603a]" />
            <h3 className="text-sm font-bold text-gray-900">Generate New Coupon Code</h3>
          </div>
          <span className="text-[11px] text-gray-500 flex items-center gap-1">
            <Wand2 className="w-3.5 h-3.5 text-[#05603a]" />
            Leave code blank to auto-generate securely
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div>
            <label className="block text-[11px] font-bold text-gray-700 mb-1">Coupon Code (Optional)</label>
            <input
              type="text"
              value={code}
              onChange={(e) => setCode(e.target.value.toUpperCase())}
              placeholder="e.g. LAUNCH50 (or blank)"
              className="w-full text-xs font-mono uppercase bg-gray-50 px-3 py-2.5 rounded-xl border border-gray-200 focus:outline-none focus:border-[#05603a]"
            />
          </div>

          <div>
            <label className="block text-[11px] font-bold text-gray-700 mb-1">Discount Type</label>
            <select
              value={discountType}
              onChange={(e) => setDiscountType(e.target.value)}
              className="w-full text-xs bg-gray-50 px-3 py-2.5 rounded-xl border border-gray-200 focus:outline-none focus:border-[#05603a]"
            >
              <option value="percent">Percentage (% Off)</option>
              <option value="flat">Flat Amount (₹ Off)</option>
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-bold text-gray-700 mb-1">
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
              className="w-full text-xs bg-gray-50 px-3 py-2.5 rounded-xl border border-gray-200 focus:outline-none focus:border-[#05603a]"
            />
          </div>

          {discountType === 'percent' ? (
            <div>
              <label className="block text-[11px] font-bold text-gray-700 mb-1">Max Discount Cap (₹)</label>
              <input
                type="number"
                min="1"
                value={maxDiscountInr}
                onChange={(e) => setMaxDiscountInr(e.target.value)}
                placeholder="Optional (no cap)"
                className="w-full text-xs bg-gray-50 px-3 py-2.5 rounded-xl border border-gray-200 focus:outline-none focus:border-[#05603a]"
              />
            </div>
          ) : (
            <div>
              <label className="block text-[11px] font-bold text-gray-700 mb-1">Min Plan Amount (₹)</label>
              <input
                type="number"
                min="0"
                value={minAmountInr}
                onChange={(e) => setMinAmountInr(e.target.value)}
                className="w-full text-xs bg-gray-50 px-3 py-2.5 rounded-xl border border-gray-200 focus:outline-none focus:border-[#05603a]"
              />
            </div>
          )}

          <div>
            <label className="block text-[11px] font-bold text-gray-700 mb-1">Total Max Uses</label>
            <input
              type="number"
              min="1"
              value={maxUses}
              onChange={(e) => setMaxUses(e.target.value)}
              placeholder="Unlimited"
              className="w-full text-xs bg-gray-50 px-3 py-2.5 rounded-xl border border-gray-200 focus:outline-none focus:border-[#05603a]"
            />
          </div>

          <div>
            <label className="block text-[11px] font-bold text-gray-700 mb-1">Max Uses Per User</label>
            <input
              type="number"
              min="1"
              required
              value={maxUsesPerUser}
              onChange={(e) => setMaxUsesPerUser(e.target.value)}
              className="w-full text-xs bg-gray-50 px-3 py-2.5 rounded-xl border border-gray-200 focus:outline-none focus:border-[#05603a]"
            />
          </div>

          <div>
            <label className="block text-[11px] font-bold text-gray-700 mb-1">Expiry Date &amp; Time</label>
            <input
              type="datetime-local"
              value={expiresAt}
              onChange={(e) => setExpiresAt(e.target.value)}
              className="w-full text-xs bg-gray-50 px-3 py-2.5 rounded-xl border border-gray-200 focus:outline-none focus:border-[#05603a]"
            />
          </div>

          <div>
            <label className="block text-[11px] font-bold text-gray-700 mb-1">Description / Note</label>
            <input
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="e.g. Early user launch promo"
              className="w-full text-xs bg-gray-50 px-3 py-2.5 rounded-xl border border-gray-200 focus:outline-none focus:border-[#05603a]"
            />
          </div>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 pt-2 border-t border-gray-100">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="font-bold text-gray-600">Applicable Plans:</span>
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
                  className={`px-3 py-1.5 rounded-lg border text-[11px] font-bold cursor-pointer transition-all ${
                    selected
                      ? 'bg-[#05603a] text-white border-[#05603a]'
                      : 'bg-gray-50 text-gray-700 border-gray-200 hover:bg-gray-100'
                  }`}
                >
                  {p.label}
                </button>
              );
            })}
            <span className="text-[11px] text-gray-400">
              {applicablePlans.length === 0 ? '(All paid plans)' : ''}
            </span>
          </div>

          <button
            type="submit"
            disabled={creating}
            className="px-5 py-2.5 rounded-xl bg-[#05603a] hover:bg-[#034a27] text-white text-xs font-bold shadow-xs cursor-pointer disabled:opacity-50 shrink-0"
          >
            {creating ? 'Generating...' : 'Generate Coupon Code'}
          </button>
        </div>
      </form>

      {/* Coupons Table */}
      <div className="bg-white rounded-2xl border border-gray-200 overflow-hidden shadow-2xs">
        <div className="px-5 py-4 border-b border-gray-100">
          <h3 className="text-sm font-bold text-gray-900">All Generated Coupons</h3>
        </div>
        {loading ? (
          <div className="p-8 text-center text-xs text-gray-500">Loading coupons...</div>
        ) : coupons.length === 0 ? (
          <div className="p-10 text-center text-xs text-gray-500">
            No coupons generated yet. Create your first promo coupon above.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-gray-50 text-gray-500 uppercase text-[10px] tracking-wider">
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
              <tbody className="divide-y divide-gray-100">
                {coupons.map((c) => (
                  <tr key={c.id} className="hover:bg-gray-50/70">
                    <td className="px-5 py-3">
                      <div className="flex items-center gap-2">
                        <span className="font-mono font-bold text-gray-900 bg-gray-100 px-2 py-0.5 rounded">
                          {c.code}
                        </span>
                        <button
                          onClick={() => handleCopyCode(c)}
                          title="Copy code"
                          className="text-gray-400 hover:text-[#05603a] cursor-pointer"
                        >
                          {copiedId === c.id ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                        </button>
                      </div>
                      {c.description && <p className="text-[10.5px] text-gray-500 mt-0.5">{c.description}</p>}
                    </td>
                    <td className="px-5 py-3 font-bold text-[#05603a]">
                      {c.discount_type === 'percent' ? `${c.discount_value}% OFF` : `${formatINR(c.discount_value)} OFF`}
                      {c.max_discount_inr && (
                        <span className="block text-[10px] font-medium text-gray-500">
                          Up to {formatINR(c.max_discount_inr)}
                        </span>
                      )}
                    </td>
                    <td className="px-5 py-3 text-gray-700">
                      {c.applicable_plans?.length ? c.applicable_plans.join(', ') : 'All Paid'}
                    </td>
                    <td className="px-5 py-3">
                      <button
                        onClick={() => handleViewRedemptions(c)}
                        className="text-xs font-semibold text-blue-700 hover:underline cursor-pointer"
                      >
                        {c.used_count || 0} / {c.max_uses ?? '∞'}
                      </button>
                      <span className="block text-[10px] text-gray-400">
                        {c.max_uses_per_user}/user
                      </span>
                    </td>
                    <td className="px-5 py-3 text-gray-600 whitespace-nowrap">{formatDate(c.expires_at)}</td>
                    <td className="px-5 py-3 text-center">
                      <button
                        onClick={() => handleToggleActive(c)}
                        className="inline-flex items-center gap-1 cursor-pointer"
                        title="Toggle active status"
                      >
                        {c.is_active ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[10px] font-bold">
                            <ToggleRight className="w-3.5 h-3.5" /> Active
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-gray-200 text-gray-600 text-[10px] font-bold">
                            <ToggleLeft className="w-3.5 h-3.5" /> Paused
                          </span>
                        )}
                      </button>
                    </td>
                    <td className="px-5 py-3 text-right">
                      <button
                        onClick={() => handleDeleteCoupon(c)}
                        className="p-1.5 rounded-lg text-gray-400 hover:text-red-600 hover:bg-red-50 cursor-pointer"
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

      {/* Recent Verified Payments Table */}
      <div className="bg-white rounded-2xl border border-gray-200 overflow-hidden shadow-2xs">
        <div className="px-5 py-4 border-b border-gray-100">
          <h3 className="text-sm font-bold text-gray-900">Recent Verified Payments</h3>
        </div>
        {(paymentsData.payments || []).length === 0 ? (
          <div className="p-8 text-center text-xs text-gray-500">No payments recorded yet.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-gray-50 text-gray-500 uppercase text-[10px] tracking-wider">
                <tr>
                  <th className="px-5 py-3">Date</th>
                  <th className="px-5 py-3">User</th>
                  <th className="px-5 py-3">Plan</th>
                  <th className="px-5 py-3">Method</th>
                  <th className="px-5 py-3">Coupon</th>
                  <th className="px-5 py-3 text-right">Amount</th>
                  <th className="px-5 py-3 text-center">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {paymentsData.payments.map((p) => (
                  <tr key={p.id} className="hover:bg-gray-50/70">
                    <td className="px-5 py-3 text-gray-600 whitespace-nowrap">{formatDate(p.created_at)}</td>
                    <td className="px-5 py-3 text-gray-800">{p.user_email || p.user_id}</td>
                    <td className="px-5 py-3 font-semibold text-gray-900">{p.plan_display_name || p.plan}</td>
                    <td className="px-5 py-3 capitalize text-gray-700">
                      {p.payment_method}
                      {p.upi_app ? ` (${p.upi_app})` : ''}
                    </td>
                    <td className="px-5 py-3 font-mono text-[10.5px] text-emerald-700">{p.coupon_code || '—'}</td>
                    <td className="px-5 py-3 text-right font-bold text-gray-900">
                      {p.currency === 'INR' ? formatINR(p.amount) : `$${p.amount}`}
                    </td>
                    <td className="px-5 py-3 text-center">
                      <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[10px] font-bold">
                        {p.status}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Redemptions Modal */}
      {redemptionModal && (
        <div className="fixed inset-0 z-[60] bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-lg w-full p-6 space-y-4 shadow-2xl border border-gray-200">
            <div className="flex items-center justify-between border-b border-gray-100 pb-3">
              <div>
                <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-700">Redemption Audit</span>
                <h3 className="text-base font-bold font-mono text-gray-900">{redemptionModal.coupon?.code}</h3>
              </div>
              <button
                onClick={() => setRedemptionModal(null)}
                className="p-1.5 rounded-lg text-gray-400 hover:bg-gray-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {loadingRedemptions ? (
              <div className="py-8 text-center text-xs text-gray-500">Loading redemptions...</div>
            ) : redemptionModal.redemptions?.length === 0 ? (
              <div className="py-8 text-center text-xs text-gray-500">No one has redeemed this coupon yet.</div>
            ) : (
              <div className="max-h-72 overflow-y-auto divide-y divide-gray-100 text-xs">
                {redemptionModal.redemptions.map((r) => (
                  <div key={r.id} className="py-2.5 flex items-center justify-between gap-2">
                    <div>
                      <p className="font-semibold text-gray-900">{r.user_email || r.user_id}</p>
                      <p className="text-[10.5px] text-gray-500">
                        Plan: {r.plan_id} • {formatDate(r.redeemed_at)}
                      </p>
                    </div>
                    <span className="font-bold text-emerald-700">-{formatINR(r.discount_inr)}</span>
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

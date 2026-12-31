import React, { useState, useEffect, useCallback } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  Check,
  ArrowLeft,
  ArrowRight,
  Lock,
  CreditCard,
  Landmark,
  Wallet,
  QrCode,
  Tag,
  X,
  AlertCircle,
  CheckCircle2,
  Receipt,
  Loader2,
  TicketPercent,
  ChevronDown,
  ChevronRight,
  ShieldCheck,
  Crown,
  Zap,
  Rocket,
  Sparkles,
  Headphones,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import {
  subscriptionService,
  loadCashfreeScript,
  formatINR,
} from '../../services/subscription.service';

/* Minimal clean brand marks for Indian UPI apps */
function UpiAppLogo({ id, className = 'w-5 h-5' }) {
  switch (id) {
    case 'gpay':
      return (
        <svg viewBox="0 0 24 24" className={`${className} shrink-0`} aria-hidden="true">
          <path fill="#4285F4" d="M21.8 12.2c0-.7-.1-1.4-.2-2H12v3.9h5.5c-.2 1.2-.9 2.3-2 3v2.5h3.2c1.9-1.7 3.1-4.3 3.1-7.4z" />
          <path fill="#34A853" d="M12 22c2.7 0 5-.9 6.7-2.4l-3.2-2.5c-.9.6-2.1 1-3.5 1-2.7 0-4.9-1.8-5.7-4.2H3v2.6C4.7 19.9 8.1 22 12 22z" />
          <path fill="#FBBC05" d="M6.3 13.9c-.2-.6-.3-1.2-.3-1.9s.1-1.3.3-1.9V7.5H3C2.4 8.9 2 10.4 2 12s.4 3.1 1 4.5l3.3-2.6z" />
          <path fill="#EA4335" d="M12 5.9c1.5 0 2.8.5 3.9 1.5l2.9-2.9C17 2.9 14.7 2 12 2 8.1 2 4.7 4.1 3 7.5l3.3 2.6c.8-2.4 3-4.2 5.7-4.2z" />
        </svg>
      );
    case 'phonepe':
      return (
        <span className={`${className} rounded-full bg-[#5f259f] text-white flex items-center justify-center text-[11px] font-bold shrink-0 leading-none`}>
          ₹
        </span>
      );
    case 'paytm':
      return (
        <svg viewBox="0 0 24 24" className={`${className} shrink-0`} aria-hidden="true">
          <rect width="24" height="24" rx="6" fill="#EBF7FF" />
          <rect x="4" y="9" width="16" height="6" rx="2" fill="#00BAF2" />
          <path d="M6.5 11.2h2.2v1.6H6.5z" fill="#002970" />
          <circle cx="14.5" cy="12" r="1.4" fill="#002970" />
        </svg>
      );
    case 'supermoney':
      return (
        <span className={`${className} rounded-full bg-gradient-to-br from-[#ff3b9a] to-[#5b21b6] text-white flex items-center justify-center text-[10px] font-extrabold shrink-0 leading-none`}>
          S
        </span>
      );
    case 'amazonpay':
      return (
        <svg viewBox="0 0 24 24" className={`${className} shrink-0`} aria-hidden="true">
          <rect width="24" height="24" rx="6" fill="#FFF8EC" />
          <text x="12" y="13.5" textAnchor="middle" fontSize="11" fontWeight="800" fill="#232F3E" fontFamily="sans-serif">a</text>
          <path d="M6.5 16.2c3.2 2.2 7.8 2.2 11 0" fill="none" stroke="#FF9900" strokeWidth="1.8" strokeLinecap="round" />
          <path d="M16 15.2l1.8.8-.6 1.8" fill="none" stroke="#FF9900" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );
    default:
      return (
        <svg viewBox="0 0 24 24" className={`${className} shrink-0`} aria-hidden="true">
          <rect width="24" height="24" rx="6" fill="#F0FDF4" />
          <path d="M9 7l5 5-5 5" fill="none" stroke="#F97316" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
          <path d="M12.5 7l5 5-5 5" fill="none" stroke="#16A34A" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );
  }
}

/* Crisp mini UPI wordmark */
function UpiWordmark() {
  return (
    <span className="inline-flex items-center font-black italic tracking-tight text-lg leading-none select-none">
      <span className="text-gray-800 dark:text-gray-100">UPI</span>
      <svg viewBox="0 0 14 16" className="w-3.5 h-4 -ml-0.5" aria-hidden="true">
        <path d="M2 2l5 6-5 6" fill="none" stroke="#F97316" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
        <path d="M6 2l5 6-5 6" fill="none" stroke="#05603a" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </span>
  );
}

/* Clean Mastercard / Visa mini badges */
function CardBrandMarks() {
  return (
    <div className="flex items-center justify-center gap-2 mt-1">
      <svg viewBox="0 0 32 20" className="w-6 h-4" aria-hidden="true">
        <circle cx="12" cy="10" r="7" fill="#EB001B" />
        <circle cx="20" cy="10" r="7" fill="#F79E1B" fillOpacity="0.9" />
      </svg>
      <span className="text-[11px] font-black italic text-[#1A1F71] tracking-tight">VISA</span>
      <span className="text-[10px] font-extrabold text-[#05603a] tracking-tight">RuPay</span>
    </div>
  );
}

const UPI_APPS = [
  { id: 'gpay', name: 'Google Pay', hint: 'yourname@okaxis' },
  { id: 'phonepe', name: 'PhonePe', hint: 'mobile@ybl' },
  { id: 'paytm', name: 'Paytm', hint: 'mobile@ptyes' },
  { id: 'supermoney', name: 'super.money', hint: 'mobile@superyes' },
  { id: 'amazonpay', name: 'Amazon Pay', hint: 'mobile@apl' },
  { id: 'bhim', name: 'BHIM / Other', hint: 'yourname@upi' },
];

/* Only Indian payment methods — Scan & Pay placed first, International Cards removed */
const PAYMENT_TILES = [
  {
    id: 'upi_qr',
    label: 'Scan & Pay',
    sub: 'UPI QR Code',
    badge: 'Fastest',
    icon: QrCode,
  },
  {
    id: 'upi',
    label: 'UPI',
    sub: 'GPay, PhonePe, Paytm',
    isUpiWordmark: true,
  },
  {
    id: 'card',
    label: 'Cards',
    sub: 'Credit & Debit',
    icon: CreditCard,
    extra: 'cards',
  },
  {
    id: 'netbanking',
    label: 'Net Banking',
    sub: 'All Indian Banks',
    icon: Landmark,
  },
  {
    id: 'wallet',
    label: 'Wallets',
    sub: 'Paytm, Amazon Pay',
    icon: Wallet,
  },
];

const POPULAR_BANKS = ['HDFC Bank', 'ICICI Bank', 'State Bank of India', 'Axis Bank', 'Kotak Mahindra'];

function getApiErrorInfo(err, fallback = 'Something went wrong. Please try again.') {
  const code = err?.response?.data?.error_code || err?.response?.data?.detail?.error_code;
  const message =
    err?.response?.data?.message ||
    err?.response?.data?.detail?.message ||
    err?.response?.data?.detail ||
    err?.message ||
    fallback;
  return { code, message };
}

export default function PricingPage() {
  const { user, updateUser } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const [plans, setPlans] = useState([]);
  const [gatewayStatus, setGatewayStatus] = useState(null);
  const [history, setHistory] = useState([]);
  const [loading, setLoading] = useState(true);
  const [activePlan, setActivePlan] = useState(user?.subscription_plan || 'Free');

  // Full-page Checkout State
  const [selectedPlan, setSelectedPlan] = useState(null);
  const [paymentMethod, setPaymentMethod] = useState('upi_qr');
  const [selectedUpiApp, setSelectedUpiApp] = useState('gpay');
  const [upiId, setUpiId] = useState('');
  const [customerPhone, setCustomerPhone] = useState(user?.phone || '');
  const [showCouponBox, setShowCouponBox] = useState(false);
  const [couponInput, setCouponInput] = useState('');
  const [appliedCoupon, setAppliedCoupon] = useState(null);
  const [couponError, setCouponError] = useState('');
  const [validatingCoupon, setValidatingCoupon] = useState(false);

  const [processing, setProcessing] = useState(false);
  const [checkoutError, setCheckoutError] = useState('');
  const [paymentSuccess, setPaymentSuccess] = useState(null);
  const [returnVerifyError, setReturnVerifyError] = useState('');

  const loadData = useCallback(async () => {
    setHistory([]);
    try {
      const [plansData, configData, historyData] = await Promise.all([
        subscriptionService.getPlans(),
        subscriptionService.getConfig().catch(() => null),
        user ? subscriptionService.getHistory().catch(() => []) : Promise.resolve([]),
      ]);
      setPlans(Array.isArray(plansData) ? plansData : []);
      if (configData?.gateway) setGatewayStatus(configData.gateway);
      const currentEmail = (user?.email || '').trim().toLowerCase();
      const personalHistory = Array.isArray(historyData)
        ? historyData.filter((tx) => {
            const txEmail = (tx.user_email || '').trim().toLowerCase();
            return (!txEmail || !currentEmail) ? false : txEmail === currentEmail;
          })
        : [];
      setHistory(personalHistory);
      if (user?.subscription_plan) {
        setActivePlan(user.subscription_plan);
      }
    } catch (err) {
      console.error('Failed to load subscription data:', err);
    } finally {
      setLoading(false);
    }
  }, [user?.id, user?.email, user?.subscription_plan]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  // Auto-verify Cashfree redirect return (?order_id=az_...)
  useEffect(() => {
    const returnedOrderId = searchParams.get('order_id');
    if (!returnedOrderId || !user) return;

    let cancelled = false;
    setProcessing(true);
    setReturnVerifyError('');

    subscriptionService
      .verifyPayment(returnedOrderId)
      .then((verifyRes) => {
        if (cancelled) return;
        const nextPlan = verifyRes.plan;
        if (nextPlan) {
          setActivePlan(nextPlan);
          if (updateUser) {
            updateUser({
              subscription_plan: nextPlan,
              subscription_status: 'active',
              subscription_expires_at: verifyRes.subscription_expires_at,
            });
          }
        }
        setSelectedPlan(
          plans.find((p) => p.plan_name === nextPlan) || {
            id: nextPlan?.toLowerCase() || 'pro',
            name: verifyRes.receipt?.plan_display_name || `${nextPlan} Plan`,
            plan_name: nextPlan,
          }
        );
        setPaymentSuccess(verifyRes.receipt);
        loadData();
      })
      .catch((err) => {
        if (cancelled) return;
        setReturnVerifyError(
          getApiErrorInfo(err, 'Could not verify this Cashfree payment yet.').message
        );
      })
      .finally(() => {
        if (!cancelled) {
          setProcessing(false);
          searchParams.delete('order_id');
          setSearchParams(searchParams, { replace: true });
        }
      });

    return () => {
      cancelled = true;
    };
  }, [searchParams, user, plans, updateUser, loadData, setSearchParams]);

  const handleOpenCheckout = (plan) => {
    setSelectedPlan(plan);
    setPaymentMethod('upi_qr');
    setSelectedUpiApp('gpay');
    setUpiId('');
    setShowCouponBox(false);
    setCouponInput('');
    setAppliedCoupon(null);
    setCouponError('');
    setCheckoutError('');
    setPaymentSuccess(null);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleBackToPlans = () => {
    if (processing) return;
    setSelectedPlan(null);
    setPaymentSuccess(null);
    setCheckoutError('');
  };

  const handleApplyCoupon = async () => {
    if (!selectedPlan || !couponInput.trim()) return;
    setValidatingCoupon(true);
    setCouponError('');
    try {
      const res = await subscriptionService.validateCoupon(couponInput.trim(), selectedPlan.id);
      setAppliedCoupon(res);
      setCheckoutError('');
    } catch (err) {
      setAppliedCoupon(null);
      setCouponError(getApiErrorInfo(err, 'Invalid or expired coupon code.').message);
    } finally {
      setValidatingCoupon(false);
    }
  };

  const handleRemoveCoupon = () => {
    setAppliedCoupon(null);
    setCouponInput('');
    setCouponError('');
  };

  const payableInr = appliedCoupon
    ? appliedCoupon.final_amount_inr
    : selectedPlan?.price_inr || 0;
  const discountInr = appliedCoupon ? appliedCoupon.discount_inr : 0;
  const isFreeByCoupon = Boolean(appliedCoupon?.is_free_with_coupon && payableInr === 0);
  const selectedUpiAppObj = UPI_APPS.find((a) => a.id === selectedUpiApp) || UPI_APPS[0];
  const gatewayUnconfigured = gatewayStatus?.mode === 'unconfigured';

  const handleStartPayment = async (e) => {
    e.preventDefault();
    if (!selectedPlan || processing) return;

    setCheckoutError('');
    setProcessing(true);

    try {
      const orderRes = await subscriptionService.createOrder({
        planId: selectedPlan.id,
        couponCode: appliedCoupon?.code || null,
        paymentMethod,
        upiApp: paymentMethod === 'upi' ? selectedUpiApp : paymentMethod === 'upi_qr' ? 'qr' : null,
        upiId: paymentMethod === 'upi' && upiId.trim() ? upiId.trim() : null,
        customerPhone: customerPhone.trim() || null,
      });

      if (orderRes.activated_by_coupon) {
        const nextPlan = orderRes.plan || selectedPlan.plan_name;
        setActivePlan(nextPlan);
        if (updateUser) {
          updateUser({
            subscription_plan: nextPlan,
            subscription_status: 'active',
            subscription_expires_at: orderRes.receipt?.subscription_expires_at,
          });
        }
        setPaymentSuccess(orderRes.receipt);
        loadData();
        setProcessing(false);
        return;
      }

      const sdkLoaded = await loadCashfreeScript();
      if (!sdkLoaded || !window.Cashfree) {
        throw new Error('Could not load Cashfree Checkout. Please check your connection and try again.');
      }

      const cashfree = window.Cashfree({
        mode: orderRes.gateway_mode === 'production' ? 'production' : 'sandbox',
      });

      const checkoutResult = await cashfree.checkout({
        paymentSessionId: orderRes.payment_session_id,
        redirectTarget: '_modal',
      });

      if (checkoutResult?.error) {
        setProcessing(false);
        setCheckoutError(
          checkoutResult.error.message || 'Payment was cancelled or failed. Please try again.'
        );
        return;
      }

      // Always verify strictly on the backend against Cashfree PG API
      const verifyRes = await subscriptionService.verifyPayment(orderRes.order_id);
      const nextPlan = verifyRes.plan || orderRes.plan_name;
      setActivePlan(nextPlan);
      if (updateUser) {
        updateUser({
          subscription_plan: nextPlan,
          subscription_status: 'active',
          subscription_expires_at: verifyRes.subscription_expires_at,
        });
      }
      setPaymentSuccess(verifyRes.receipt);
      loadData();
      setProcessing(false);
    } catch (err) {
      setProcessing(false);
      const { code, message } = getApiErrorInfo(err, 'Unable to start payment. Please try again.');
      if (code === 'PAYMENT_GATEWAY_NOT_CONFIGURED' && !user?.is_admin) {
        setCheckoutError('Online payments are currently unavailable. Please try again shortly or apply a coupon code.');
      } else {
        setCheckoutError(message);
      }
    }
  };

  const formatDate = (iso) => {
    if (!iso) return '—';
    try {
      return new Date(iso).toLocaleDateString('en-IN', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
      });
    } catch {
      return iso;
    }
  };

  /* ===================================================================== */
  /* FULL-PAGE CHECKOUT VIEW (Matches reference layout in ApplyZen Emerald) */
  /* ===================================================================== */
  if (selectedPlan) {
    if (paymentSuccess) {
      return (
        <div className="max-w-lg mx-auto py-8 sm:py-12">
          <div className="bg-white dark:bg-[#111827] rounded-3xl border border-emerald-200 dark:border-emerald-900/60 shadow-xl p-8 sm:p-10 text-center space-y-5">
            <div className="w-16 h-16 rounded-full bg-emerald-50 dark:bg-emerald-950/60 text-[#05603a] dark:text-emerald-400 flex items-center justify-center mx-auto ring-8 ring-emerald-50/60 dark:ring-emerald-950/30">
              <CheckCircle2 className="w-9 h-9" />
            </div>
            <div className="space-y-1.5">
              <span className="inline-block px-3 py-0.5 rounded-full bg-[#e6f4ea] text-[#05603a] text-[11px] font-bold uppercase tracking-wider">
                Plan Activated
              </span>
              <h2 className="text-2xl font-bold text-gray-900 dark:text-white">Payment Successful!</h2>
              <p className="text-xs text-gray-500 dark:text-gray-400">
                Your <strong className="text-gray-800 dark:text-gray-200">{paymentSuccess.plan_display_name || paymentSuccess.plan}</strong> plan is active until{' '}
                <strong className="text-gray-800 dark:text-gray-200">{formatDate(paymentSuccess.subscription_expires_at)}</strong>.
              </p>
            </div>

            <div className="rounded-2xl border border-gray-200 dark:border-gray-800 bg-gray-50/70 dark:bg-gray-900/50 divide-y divide-gray-200/70 dark:divide-gray-800 text-left text-xs">
              <div className="px-4 py-3 flex justify-between gap-4">
                <span className="text-gray-500">Amount paid</span>
                <span className="font-bold text-[#05603a] dark:text-emerald-400">
                  {paymentSuccess.amount_formatted || formatINR(paymentSuccess.amount)}
                </span>
              </div>
              <div className="px-4 py-3 flex justify-between gap-4">
                <span className="text-gray-500">Payment ID</span>
                <span className="font-mono text-[11px] text-gray-800 dark:text-gray-200 break-all">
                  {paymentSuccess.transaction_id}
                </span>
              </div>
              <div className="px-4 py-3 flex justify-between gap-4">
                <span className="text-gray-500">Billing Account</span>
                <span className="text-gray-800 dark:text-gray-200 truncate">{user?.email}</span>
              </div>
              {paymentSuccess.coupon_code && (
                <div className="px-4 py-3 flex justify-between gap-4">
                  <span className="text-gray-500">Coupon applied</span>
                  <span className="font-semibold text-[#05603a]">
                    {paymentSuccess.coupon_code} (-{formatINR(paymentSuccess.discount_inr)})
                  </span>
                </div>
              )}
            </div>

            <button
              onClick={handleBackToPlans}
              className="w-full py-3 rounded-xl bg-gradient-to-r from-[#05603a] to-[#0a8f58] hover:from-[#044f2f] hover:to-[#077647] text-white text-sm font-semibold shadow-sm transition-all cursor-pointer"
            >
              Back to Plans
            </button>
          </div>
        </div>
      );
    }

    return (
      <div className="max-w-5xl mx-auto space-y-5 pb-10">
        {/* Back link */}
        <button
          type="button"
          onClick={handleBackToPlans}
          disabled={processing}
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-gray-600 dark:text-gray-400 hover:text-[#05603a] dark:hover:text-emerald-400 transition-colors cursor-pointer disabled:opacity-50"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Back to Plans</span>
        </button>

        <form onSubmit={handleStartPayment} className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* LEFT COLUMN (Banner + Payment Methods + Coupon + CTA) */}
          <div className="lg:col-span-8 space-y-5">
            {/* Hero Banner */}
            <div className="relative overflow-hidden rounded-2xl bg-gradient-to-r from-[#e6f4ea] via-[#f0faf3] to-[#f8fdf9] dark:from-emerald-950/70 dark:via-[#111827] dark:to-[#111827] border border-emerald-200/80 dark:border-emerald-900/60 px-5 sm:px-7 py-5 flex flex-wrap items-center justify-between gap-4 shadow-2xs">
              <div className="flex items-center gap-4 min-w-0">
                <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-[#05603a] to-[#0ea366] text-white flex items-center justify-center shadow-md shadow-emerald-900/20 shrink-0">
                  <CreditCard className="w-6 h-6" />
                </div>
                <div className="min-w-0">
                  <h2 className="text-xl sm:text-2xl font-extrabold text-gray-900 dark:text-white tracking-tight">
                    Secure Payment
                  </h2>
                  <p className="text-xs sm:text-sm text-gray-600 dark:text-gray-400 mt-0.5">
                    Complete your purchase to unlock {selectedPlan.name} features
                  </p>
                </div>
              </div>

              <span className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-white/90 dark:bg-gray-800 border border-emerald-200/80 dark:border-gray-700 text-xs font-semibold text-gray-700 dark:text-gray-200 shadow-2xs shrink-0">
                <Lock className="w-3.5 h-3.5 text-[#05603a] dark:text-emerald-400" />
                <span>256-bit SSL Secured</span>
              </span>
            </div>

            {/* Main White Checkout Card */}
            <div className="bg-white dark:bg-[#111827] rounded-2xl border border-gray-200/90 dark:border-gray-800 shadow-sm p-5 sm:p-6 space-y-6">
              {/* STEP 1: Payment Method */}
              {!isFreeByCoupon && (
                <div className="space-y-4">
                  <div className="flex items-center gap-2.5">
                    <span className="w-6 h-6 rounded-full bg-[#05603a] text-white text-xs font-bold flex items-center justify-center shrink-0">
                      1
                    </span>
                    <h3 className="text-sm sm:text-base font-bold text-gray-900 dark:text-white">
                      Payment Method
                    </h3>
                  </div>

                  {/* Clean Tile Grid — Scan & Pay FIRST, International removed */}
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                    {PAYMENT_TILES.map((tile) => {
                      const Icon = tile.icon;
                      const active = paymentMethod === tile.id;
                      return (
                        <button
                          key={tile.id}
                          type="button"
                          onClick={() => setPaymentMethod(tile.id)}
                          className={`relative rounded-xl border p-4 flex flex-col items-center justify-center text-center transition-all cursor-pointer min-h-[108px] ${
                            active
                              ? 'border-[#05603a] bg-[#f2fbf5] dark:bg-emerald-950/35 ring-2 ring-[#05603a]/20 shadow-xs'
                              : 'border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900/40 hover:border-emerald-300 dark:hover:border-emerald-700 hover:bg-gray-50/70'
                          }`}
                        >
                          {/* Popular/Fastest pill */}
                          {tile.badge && (
                            <span className="absolute -top-2.5 left-1/2 -translate-x-1/2 px-2.5 py-0.5 rounded-full bg-[#05603a] text-white text-[10px] font-bold tracking-wide whitespace-nowrap shadow-xs">
                              {tile.badge}
                            </span>
                          )}

                          {/* Selected checkmark */}
                          {active && (
                            <span className="absolute top-2 right-2 w-5 h-5 rounded-full bg-[#05603a] text-white flex items-center justify-center shadow-2xs">
                              <Check className="w-3 h-3 stroke-[3]" />
                            </span>
                          )}

                          <div className="mb-2 flex items-center justify-center h-7">
                            {tile.isUpiWordmark ? (
                              <UpiWordmark />
                            ) : (
                              <Icon
                                className={`w-6 h-6 ${
                                  active
                                    ? 'text-[#05603a] dark:text-emerald-400'
                                    : 'text-[#0a7a4b] dark:text-emerald-500'
                                }`}
                              />
                            )}
                          </div>

                          <span className="text-xs sm:text-[13px] font-bold text-gray-900 dark:text-white leading-tight">
                            {tile.label}
                          </span>
                          <span className="text-[11px] text-gray-500 dark:text-gray-400 mt-0.5 leading-snug">
                            {tile.sub}
                          </span>

                          {tile.extra === 'cards' && <CardBrandMarks />}
                        </button>
                      );
                    })}
                  </div>

                  {/* Subtle Contextual Details Panel */}
                  <div className="rounded-xl bg-[#f7faf8] dark:bg-gray-900/60 border border-emerald-100 dark:border-gray-800 p-4">
                    {paymentMethod === 'upi_qr' && (
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <div className="flex items-start gap-3">
                          <div className="w-10 h-10 rounded-xl bg-white dark:bg-gray-800 border border-emerald-200 dark:border-gray-700 flex items-center justify-center shrink-0">
                            <QrCode className="w-5 h-5 text-[#05603a] dark:text-emerald-400" />
                          </div>
                          <div>
                            <p className="text-xs font-bold text-gray-900 dark:text-white">
                              Instant QR Code Checkout
                            </p>
                            <p className="text-[11.5px] text-gray-500 dark:text-gray-400 mt-0.5 leading-relaxed">
                              Click Proceed to Pay to open your live UPI QR code and scan with any app below.
                            </p>
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          {UPI_APPS.slice(0, 5).map((app) => (
                            <span
                              key={app.id}
                              title={app.name}
                              className="w-7 h-7 rounded-full bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 flex items-center justify-center shadow-2xs"
                            >
                              <UpiAppLogo id={app.id} className="w-4 h-4" />
                            </span>
                          ))}
                        </div>
                      </div>
                    )}

                    {paymentMethod === 'upi' && (
                      <div className="space-y-3">
                        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                          {UPI_APPS.map((app) => {
                            const appActive = selectedUpiApp === app.id;
                            return (
                              <button
                                key={app.id}
                                type="button"
                                onClick={() => setSelectedUpiApp(app.id)}
                                className={`px-3 py-2.5 rounded-lg border bg-white dark:bg-gray-800 flex items-center gap-2 transition-all cursor-pointer ${
                                  appActive
                                    ? 'border-[#05603a] ring-1 ring-[#05603a] text-gray-900 dark:text-white shadow-2xs'
                                    : 'border-gray-200 dark:border-gray-700 hover:border-emerald-300 text-gray-700 dark:text-gray-200'
                                }`}
                              >
                                <UpiAppLogo id={app.id} />
                                <span className="text-xs font-medium truncate">{app.name}</span>
                              </button>
                            );
                          })}
                        </div>
                        <div>
                          <label className="block text-[11px] font-semibold text-gray-600 dark:text-gray-400 mb-1">
                            UPI ID <span className="font-normal text-gray-400">(optional)</span>
                          </label>
                          <input
                            type="text"
                            value={upiId}
                            onChange={(e) => setUpiId(e.target.value)}
                            placeholder={selectedUpiAppObj.hint}
                            className="w-full text-xs bg-white dark:bg-gray-800 px-3 py-2.5 rounded-lg border border-gray-200 dark:border-gray-700 focus:outline-none focus:border-[#05603a] focus:ring-1 focus:ring-[#05603a]"
                          />
                        </div>
                      </div>
                    )}

                    {paymentMethod === 'card' && (
                      <div className="flex items-center gap-3 text-xs text-gray-600 dark:text-gray-400">
                        <CreditCard className="w-5 h-5 text-[#05603a] dark:text-emerald-400 shrink-0" />
                        <span>
                          Supports all Indian Debit &amp; Credit cards (Visa, Mastercard, RuPay). Card details are entered securely inside the Cashfree window.
                        </span>
                      </div>
                    )}

                    {paymentMethod === 'netbanking' && (
                      <div className="space-y-2">
                        <p className="text-xs font-semibold text-gray-800 dark:text-gray-200">
                          Choose from 50+ Indian banks in the next step:
                        </p>
                        <div className="flex flex-wrap gap-1.5">
                          {POPULAR_BANKS.map((bank) => (
                            <span
                              key={bank}
                              className="px-2.5 py-1 rounded-md bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 text-[11px] font-medium text-gray-700 dark:text-gray-300"
                            >
                              {bank}
                            </span>
                          ))}
                        </div>
                      </div>
                    )}

                    {paymentMethod === 'wallet' && (
                      <div className="flex items-center gap-3 text-xs text-gray-600 dark:text-gray-400">
                        <Wallet className="w-5 h-5 text-[#05603a] dark:text-emerald-400 shrink-0" />
                        <span>
                          Pay directly with Paytm, Amazon Pay, Mobikwik, Freecharge, and other supported Indian wallets.
                        </span>
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* Free by Coupon Confirmation */}
              {isFreeByCoupon && (
                <div className="p-4 rounded-xl bg-[#e6f4ea] border border-emerald-300 flex items-start gap-3">
                  <CheckCircle2 className="w-5 h-5 text-[#05603a] shrink-0 mt-0.5" />
                  <div className="text-xs text-emerald-950 space-y-0.5">
                    <p className="font-bold">100% discount applied with {appliedCoupon.code}</p>
                    <p className="text-emerald-800">
                      No payment is required. Click below to activate {selectedPlan.name} immediately for 30 days.
                    </p>
                  </div>
                </div>
              )}

              {/* STEP 2: Additional Details / Phone & Coupon Code */}
              <div className="space-y-3 pt-1">
                <div className="flex items-center gap-2.5">
                  <span className="w-6 h-6 rounded-full bg-[#05603a] text-white text-xs font-bold flex items-center justify-center shrink-0">
                    {isFreeByCoupon ? '1' : '2'}
                  </span>
                  <h3 className="text-sm sm:text-base font-bold text-gray-900 dark:text-white">
                    Additional Details
                  </h3>
                </div>

                {!isFreeByCoupon && (
                  <div className="space-y-1">
                    <label className="block text-[11px] font-semibold text-gray-600 dark:text-gray-400">
                      Mobile Number <span className="font-normal text-gray-400">(10 digits, for payment confirmation)</span>
                    </label>
                    <input
                      type="tel"
                      inputMode="numeric"
                      maxLength={15}
                      value={customerPhone}
                      onChange={(e) => setCustomerPhone(e.target.value)}
                      placeholder="e.g. 9876543210"
                      className="w-full text-xs bg-gray-50/70 dark:bg-gray-900/40 px-3.5 py-2.5 rounded-xl border border-gray-200 dark:border-gray-700 focus:outline-none focus:border-[#05603a] focus:ring-1 focus:ring-[#05603a]"
                    />
                  </div>
                )}

                {appliedCoupon ? (
                  <div className="flex items-center justify-between px-4 py-3 rounded-xl bg-[#e6f4ea] dark:bg-emerald-950/40 border border-emerald-300 dark:border-emerald-800 text-xs">
                    <div className="flex items-center gap-2.5 text-emerald-950 dark:text-emerald-200">
                      <Tag className="w-4 h-4 text-[#05603a] dark:text-emerald-400 shrink-0" />
                      <span>
                        Coupon <strong className="font-mono">{appliedCoupon.code}</strong> applied — saving{' '}
                        <strong>{formatINR(discountInr)}</strong>
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={handleRemoveCoupon}
                      className="inline-flex items-center gap-1 text-emerald-800 dark:text-emerald-300 hover:text-red-600 font-semibold cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                      Remove
                    </button>
                  </div>
                ) : (
                  <div className="rounded-xl border border-gray-200 dark:border-gray-700 overflow-hidden bg-gray-50/40 dark:bg-gray-900/30">
                    <button
                      type="button"
                      onClick={() => setShowCouponBox((prev) => !prev)}
                      className="w-full px-4 py-3.5 flex items-center justify-between gap-3 text-left hover:bg-gray-50 dark:hover:bg-gray-800/50 transition-colors cursor-pointer"
                    >
                      <div className="flex items-center gap-2.5 text-xs sm:text-[13px] font-medium text-gray-800 dark:text-gray-200">
                        <Tag className="w-4 h-4 text-[#05603a] dark:text-emerald-400 shrink-0" />
                        <span>Have a Coupon Code?</span>
                      </div>
                      <span className="inline-flex items-center gap-1 text-xs font-bold text-[#05603a] dark:text-emerald-400">
                        <span>Apply</span>
                        <ChevronDown
                          className={`w-4 h-4 transition-transform duration-200 ${showCouponBox ? 'rotate-180' : ''}`}
                        />
                      </span>
                    </button>

                    {showCouponBox && (
                      <div className="px-4 pb-4 pt-1 space-y-2 border-t border-gray-200/70 dark:border-gray-700 bg-white dark:bg-[#111827]">
                        <div className="flex gap-2 pt-2">
                          <input
                            type="text"
                            value={couponInput}
                            onChange={(e) => {
                              setCouponInput(e.target.value.toUpperCase());
                              if (couponError) setCouponError('');
                            }}
                            placeholder="Enter coupon code"
                            autoFocus
                            className="min-w-0 flex-1 text-xs font-mono uppercase bg-gray-50 dark:bg-gray-800 px-3.5 py-2.5 rounded-lg border border-gray-200 dark:border-gray-700 focus:outline-none focus:border-[#05603a] focus:ring-1 focus:ring-[#05603a]"
                          />
                          <button
                            type="button"
                            onClick={handleApplyCoupon}
                            disabled={validatingCoupon || !couponInput.trim()}
                            className="px-5 py-2.5 rounded-lg bg-[#05603a] hover:bg-[#044f2f] text-white text-xs font-bold disabled:opacity-40 cursor-pointer shrink-0 transition-colors"
                          >
                            {validatingCoupon ? 'Checking...' : 'Apply'}
                          </button>
                        </div>
                        {couponError && (
                          <p className="text-[11px] text-red-600 flex items-center gap-1">
                            <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                            <span>{couponError}</span>
                          </p>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Gateway Unconfigured Notice */}
              {gatewayUnconfigured && !isFreeByCoupon && !checkoutError && (
                <div className="p-3.5 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200/80 dark:border-amber-900 flex items-start gap-2.5 text-xs text-amber-800 dark:text-amber-300">
                  <AlertCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                  <span>
                    {user?.is_admin
                      ? 'Gateway keys not configured yet. Add CASHFREE_APP_ID, CASHFREE_SECRET_KEY, and CASHFREE_ENV in backend/.env to accept payments.'
                      : 'Online payments are temporarily unavailable. Please try again shortly.'}
                  </span>
                </div>
              )}

              {/* Error Banner */}
              {checkoutError && (
                <div className="p-3.5 rounded-xl bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900 flex items-start gap-2.5 text-xs text-red-700 dark:text-red-300">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{checkoutError}</span>
                </div>
              )}

              {/* Primary Gradient CTA Button */}
              <div className="space-y-2.5 pt-1">
                <button
                  type="submit"
                  disabled={processing || (gatewayUnconfigured && !isFreeByCoupon)}
                  className="w-full py-3.5 px-6 rounded-xl bg-gradient-to-r from-[#05603a] via-[#04784a] to-[#0c935a] hover:from-[#044f2f] hover:via-[#05603a] hover:to-[#087c4b] text-white text-sm sm:text-base font-bold shadow-lg shadow-emerald-900/20 transition-all disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer flex items-center justify-center gap-2"
                >
                  {processing ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>Processing...</span>
                    </>
                  ) : isFreeByCoupon ? (
                    <>
                      <span>Activate {selectedPlan.name} Free</span>
                      <ArrowRight className="w-4 h-4" />
                    </>
                  ) : (
                    <>
                      <Lock className="w-4 h-4" />
                      <span>Proceed to Pay {formatINR(payableInr)}</span>
                      <ArrowRight className="w-4 h-4" />
                    </>
                  )}
                </button>

                <p className="text-center text-xs text-gray-500 dark:text-gray-400 flex items-center justify-center gap-1.5">
                  <ShieldCheck className="w-4 h-4 text-[#05603a] dark:text-emerald-400" />
                  <span>Your payment is secure and encrypted</span>
                </p>
              </div>
            </div>
          </div>

          {/* RIGHT COLUMN: Sticky Order Summary Card */}
          <aside className="lg:col-span-4 lg:sticky lg:top-24 rounded-2xl bg-gradient-to-b from-[#e8f6ec] via-[#f2faf4] to-white dark:from-emerald-950/60 dark:via-[#111827] dark:to-[#111827] border border-emerald-200/90 dark:border-emerald-900/60 p-5 sm:p-6 shadow-sm space-y-5">
            {/* Header */}
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-xl bg-amber-100/90 dark:bg-amber-900/40 text-amber-500 flex items-center justify-center shrink-0">
                <Crown className="w-5 h-5 fill-amber-400 text-amber-500" />
              </div>
              <div>
                <h3 className="text-base font-extrabold text-gray-900 dark:text-white leading-tight">
                  Order Summary
                </h3>
                <p className="text-[11.5px] text-gray-500 dark:text-gray-400">
                  Upgrade to {selectedPlan.name}
                </p>
              </div>
            </div>

            {/* White Inner Plan Card */}
            <div className="bg-white dark:bg-gray-900/70 rounded-xl border border-emerald-100 dark:border-gray-800 p-4 flex items-center gap-3.5 shadow-2xs">
              <div className="w-12 h-12 rounded-xl bg-gradient-to-br from-[#05603a] to-[#0ea366] text-white flex items-center justify-center shrink-0 shadow-sm">
                <Crown className="w-6 h-6" />
              </div>
              <div className="min-w-0">
                <p className="text-sm font-bold text-gray-900 dark:text-white truncate">
                  {selectedPlan.name}
                </p>
                <p className="text-[11px] text-gray-500 dark:text-gray-400">Monthly Plan (30 days)</p>
                <p className="text-xl font-extrabold text-gray-900 dark:text-white mt-0.5 tracking-tight">
                  {formatINR(selectedPlan.price_inr)}{' '}
                  <span className="text-xs font-medium text-gray-500">/ month</span>
                </p>
              </div>
            </div>

            {/* Accurate Price Breakdown */}
            <div className="space-y-2.5 text-xs">
              <div className="flex items-center justify-between text-gray-600 dark:text-gray-400">
                <span>Subtotal</span>
                <span className="font-semibold text-gray-900 dark:text-white">
                  {formatINR(selectedPlan.price_inr)}
                </span>
              </div>
              {appliedCoupon && (
                <div className="flex items-center justify-between text-[#05603a] dark:text-emerald-400 font-semibold">
                  <span>Discount ({appliedCoupon.code})</span>
                  <span>-{formatINR(discountInr)}</span>
                </div>
              )}
              <div className="flex items-center justify-between text-gray-600 dark:text-gray-400">
                <span>Taxes &amp; Fees</span>
                <span className="font-medium text-emerald-700 dark:text-emerald-400">Included</span>
              </div>

              <div className="pt-3 border-t border-emerald-200/80 dark:border-gray-800 flex items-center justify-between">
                <span className="text-sm font-bold text-gray-900 dark:text-white">Total Amount</span>
                <span className="text-2xl font-extrabold text-[#05603a] dark:text-emerald-400 tracking-tight">
                  {formatINR(payableInr)}
                </span>
              </div>
            </div>

            {/* Benefits */}
            <ul className="space-y-2.5 pt-2 border-t border-emerald-100 dark:border-gray-800 text-xs text-gray-700 dark:text-gray-300">
              <li className="flex items-center gap-2.5">
                <Zap className="w-4 h-4 text-[#05603a] dark:text-emerald-400 shrink-0" />
                <span>Unlock Premium Features</span>
              </li>
              <li className="flex items-center gap-2.5">
                <Rocket className="w-4 h-4 text-[#05603a] dark:text-emerald-400 shrink-0" />
                <span>Unlimited Opportunity Matches</span>
              </li>
              <li className="flex items-center gap-2.5">
                <Sparkles className="w-4 h-4 text-[#05603a] dark:text-emerald-400 shrink-0" />
                <span>AI-Powered Career Tools</span>
              </li>
              <li className="flex items-center gap-2.5">
                <Headphones className="w-4 h-4 text-[#05603a] dark:text-emerald-400 shrink-0" />
                <span>Priority Support</span>
              </li>
            </ul>

            {/* Bottom Encouragement Card */}
            <div className="rounded-xl bg-[#e6f4ea] dark:bg-emerald-950/50 border border-emerald-200/80 dark:border-emerald-900/60 px-4 py-3 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <span className="w-8 h-8 rounded-lg bg-white dark:bg-gray-800 text-[#05603a] dark:text-emerald-400 flex items-center justify-center shrink-0 shadow-2xs">
                  <Rocket className="w-4 h-4" />
                </span>
                <p className="text-xs font-bold text-emerald-950 dark:text-emerald-100 leading-snug">
                  Take your career to the next level!
                </p>
              </div>
              <ArrowRight className="w-4 h-4 text-[#05603a] dark:text-emerald-400 shrink-0" />
            </div>
          </aside>
        </form>
      </div>
    );
  }

  /* ===================================================================== */
  /* PLANS SELECTION VIEW (Full-Viewport Fit; Scroll Down for Billing Only) */
  /* ===================================================================== */
  const scrollToBilling = () => {
    document.getElementById('billing-section')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  return (
    <div className="max-w-6xl mx-auto">
      {/* SECTION 1: Full-viewport Plans screen (fits completely without scroll on desktop) */}
      <section className="lg:min-h-[calc(100vh-9rem)] flex flex-col justify-between gap-4 pb-2">
        {/* Compact Header */}
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 pt-0.5">
          <div className="space-y-1">
            <p className="text-[11px] font-semibold uppercase tracking-widest text-[#05603a] dark:text-emerald-400">
              Pricing &amp; Plans
            </p>
            <h2 className="text-2xl sm:text-[28px] font-bold text-gray-900 dark:text-white tracking-tight leading-tight">
              Simple, transparent pricing
            </h2>
            <p className="text-xs sm:text-[13px] text-gray-500 dark:text-gray-400">
              Choose the plan that fits your job search. Pay easily in INR with Scan &amp; Pay QR, UPI, cards, net banking, or wallets.
            </p>
          </div>

          {user?.is_admin && (
            <Link
              to="/admin"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white dark:bg-gray-800 hover:bg-gray-50 dark:hover:bg-gray-700 border border-gray-200 dark:border-gray-700 text-xs font-medium text-gray-700 dark:text-gray-200 transition-colors shrink-0 self-start sm:self-auto"
            >
              <ShieldCheck className="w-3.5 h-3.5 text-[#05603a] dark:text-emerald-400" />
              <span>Admin Panel</span>
              <ChevronRight className="w-3.5 h-3.5 text-gray-400" />
            </Link>
          )}
        </div>

        {returnVerifyError && (
          <div className="p-3 rounded-lg bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900 text-xs text-amber-800 dark:text-amber-300 flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 text-amber-600" />
            <span>{returnVerifyError}</span>
          </div>
        )}

        {/* 3 Plans Grid — balanced & compact to fit comfortably above the fold */}
        {loading ? (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 lg:gap-5 flex-1 items-center">
            {[1, 2, 3].map((i) => (
              <div key={i} className="h-[360px] rounded-xl bg-gray-100 dark:bg-gray-800 animate-pulse" />
            ))}
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 lg:gap-5 items-stretch my-auto">
            {plans.map((p) => {
              const isCurrent =
                activePlan.toLowerCase() === (p.plan_name || p.name).toLowerCase().split(' ')[0];
              return (
                <div
                  key={p.id}
                  className={`rounded-xl p-5 flex flex-col justify-between bg-white dark:bg-[#111827] transition-all relative ${
                    p.popular
                      ? 'border border-[#05603a] ring-1 ring-[#05603a]/20 shadow-sm'
                      : 'border border-gray-200 dark:border-gray-800 hover:border-gray-300 dark:hover:border-gray-700'
                  }`}
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="text-sm font-semibold text-gray-900 dark:text-white">{p.name}</h3>
                      <div className="flex items-center gap-1.5">
                        {p.popular && (
                          <span className="px-2 py-0.5 rounded-md bg-[#05603a] text-white text-[10px] font-medium">
                            Popular
                          </span>
                        )}
                        {isCurrent && (
                          <span className="px-2 py-0.5 rounded-md bg-emerald-50 dark:bg-emerald-950/60 text-[#05603a] dark:text-emerald-400 border border-emerald-200/70 dark:border-emerald-800/60 text-[10px] font-medium">
                            Current
                          </span>
                        )}
                      </div>
                    </div>

                    <p className="text-[11.5px] text-gray-500 dark:text-gray-400 mt-1 leading-snug min-h-[32px]">
                      {p.description}
                    </p>

                    <div className="mt-3.5 pb-3.5 border-b border-gray-100 dark:border-gray-800 flex items-baseline gap-1">
                      <span className="text-3xl font-bold text-gray-900 dark:text-white tracking-tight tabular-nums">
                        {p.price || formatINR(p.price_inr)}
                      </span>
                      <span className="text-xs text-gray-500 dark:text-gray-400">/ {p.period}</span>
                    </div>

                    <ul className="mt-3.5 space-y-2 text-[11.5px] text-gray-600 dark:text-gray-300">
                      {p.features.map((feat, idx) => (
                        <li key={idx} className="flex items-start gap-2">
                          <Check className="w-3.5 h-3.5 text-[#05603a] dark:text-emerald-400 shrink-0 mt-0.5" />
                          <span className="leading-snug">{feat}</span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  <div className="mt-5 pt-3.5 border-t border-gray-100 dark:border-gray-800">
                    {isCurrent && user?.subscription_expires_at && p.price_inr > 0 && (
                      <p className="text-[10.5px] text-gray-500 dark:text-gray-400 text-center mb-2">
                        Valid until{' '}
                        <span className="font-medium text-gray-800 dark:text-gray-200">
                          {formatDate(user.subscription_expires_at)}
                        </span>
                      </p>
                    )}
                    <button
                      onClick={() => handleOpenCheckout(p)}
                      disabled={processing || (p.price_inr === 0 && isCurrent)}
                      className={`w-full py-2.5 rounded-lg text-xs font-medium transition-colors flex items-center justify-center gap-1.5 cursor-pointer ${
                        p.popular
                          ? 'bg-[#05603a] hover:bg-[#044f2f] text-white'
                          : 'bg-white dark:bg-gray-800 hover:bg-gray-50 dark:hover:bg-gray-700 text-gray-900 dark:text-white border border-gray-200 dark:border-gray-700'
                      } disabled:opacity-50 disabled:cursor-not-allowed`}
                    >
                      <span>
                        {p.price_inr === 0
                          ? isCurrent
                            ? 'Current plan'
                            : 'Free forever'
                          : isCurrent
                          ? 'Extend plan (+30 days)'
                          : `Get ${p.name}`}
                      </span>
                      {!(p.price_inr === 0 && isCurrent) && <ArrowRight className="w-3.5 h-3.5" />}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* Compact Footer Strip + Scroll-to-Billing trigger */}
        <div className="flex flex-col sm:flex-row items-center justify-between gap-2.5 pt-2.5 border-t border-gray-200/70 dark:border-gray-800 text-[11px] text-gray-500 dark:text-gray-400">
          <div className="flex flex-wrap items-center justify-center gap-2">
            <span className="inline-flex items-center gap-1 font-medium text-gray-600 dark:text-gray-300">
              <Lock className="w-3 h-3 text-[#05603a] dark:text-emerald-400" />
              Secured by Cashfree
            </span>
            <span className="text-gray-300 dark:text-gray-700">•</span>
            <span className="inline-flex items-center gap-1">
              <QrCode className="w-3 h-3 text-[#05603a] dark:text-emerald-400" />
              Scan &amp; Pay
            </span>
            <span className="hidden sm:inline text-gray-300 dark:text-gray-700">•</span>
            <div className="hidden sm:flex items-center gap-1.5">
              {UPI_APPS.slice(0, 4).map((app) => (
                <span key={app.id} title={app.name} className="inline-flex items-center gap-1">
                  <UpiAppLogo id={app.id} className="w-3.5 h-3.5" />
                  <span>{app.name}</span>
                </span>
              ))}
            </div>
          </div>

          <button
            type="button"
            onClick={scrollToBilling}
            className="inline-flex items-center gap-1 font-medium text-gray-700 dark:text-gray-300 hover:text-[#05603a] dark:hover:text-emerald-400 transition-colors cursor-pointer shrink-0"
          >
            <Receipt className="w-3.5 h-3.5" />
            <span>Billing history</span>
            <ChevronDown className="w-3.5 h-3.5" />
          </button>
        </div>
      </section>

      {/* SECTION 2: ONLY Billing History appears on scroll (strictly personal to logged-in email) */}
      <section id="billing-section" className="pt-8 pb-10 scroll-mt-24">
        <div className="bg-white dark:bg-[#111827] rounded-xl border border-gray-200 dark:border-gray-800 overflow-hidden">
          <div className="px-5 py-4 border-b border-gray-100 dark:border-gray-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-lg bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 flex items-center justify-center shrink-0">
                <Receipt className="w-4 h-4 text-gray-600 dark:text-gray-300" />
              </div>
              <div>
                <h3 className="text-sm font-semibold text-gray-900 dark:text-white">Billing &amp; Invoices</h3>
                <p className="text-[11px] text-gray-500 dark:text-gray-400">
                  Personal payment history strictly for{' '}
                  <span className="font-medium text-gray-700 dark:text-gray-300">
                    {user?.email || 'your account'}
                  </span>
                </p>
              </div>
            </div>

            <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-700 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200/60 dark:border-emerald-800/50 px-2.5 py-1 rounded-md self-start sm:self-auto">
              <Lock className="w-3 h-3" />
              <span>Private to your email</span>
            </span>
          </div>

          {history.length === 0 ? (
            <div className="px-6 py-12 text-center space-y-1.5">
              <Receipt className="w-7 h-7 text-gray-300 dark:text-gray-600 mx-auto" />
              <p className="text-sm font-medium text-gray-700 dark:text-gray-300">No billing history yet</p>
              <p className="text-xs text-gray-500 dark:text-gray-400 max-w-md mx-auto">
                Only payments completed while signed in as{' '}
                <span className="font-medium text-gray-700 dark:text-gray-300">{user?.email}</span>{' '}
                will appear here.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-gray-50/80 dark:bg-gray-900/50 text-gray-500 dark:text-gray-400 text-[11px] font-medium border-b border-gray-100 dark:border-gray-800">
                  <tr>
                    <th className="px-5 py-3">Date</th>
                    <th className="px-5 py-3">Plan</th>
                    <th className="px-5 py-3">Reference</th>
                    <th className="px-5 py-3">Method</th>
                    <th className="px-5 py-3">Coupon</th>
                    <th className="px-5 py-3 text-right">Amount</th>
                    <th className="px-5 py-3 text-right">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100 dark:divide-gray-800">
                  {history.map((tx) => (
                    <tr key={tx.id} className="hover:bg-gray-50/50 dark:hover:bg-gray-800/40">
                      <td className="px-5 py-3.5 text-gray-600 dark:text-gray-400 whitespace-nowrap">
                        {formatDate(tx.created_at)}
                      </td>
                      <td className="px-5 py-3.5 font-medium text-gray-900 dark:text-white">
                        {tx.plan_display_name || tx.plan}
                      </td>
                      <td className="px-5 py-3.5 font-mono text-[11px] text-gray-500 dark:text-gray-400">
                        {tx.transaction_id}
                      </td>
                      <td className="px-5 py-3.5 text-gray-600 dark:text-gray-400 capitalize">
                        {tx.payment_method === 'upi_qr' ? 'Scan & Pay' : tx.payment_method}
                        {tx.card_last4 ? ` •••• ${tx.card_last4}` : ''}
                      </td>
                      <td className="px-5 py-3.5 font-mono text-[11px] text-[#05603a] dark:text-emerald-400">
                        {tx.coupon_code || '—'}
                      </td>
                      <td className="px-5 py-3.5 text-right font-semibold text-gray-900 dark:text-white tabular-nums">
                        {tx.currency === 'INR' ? formatINR(tx.amount) : `$${tx.amount}`}
                      </td>
                      <td className="px-5 py-3.5 text-right">
                        <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-medium bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-400 border border-emerald-200/60 dark:border-emerald-800/50">
                          {tx.status === 'PAID_BY_COUPON' ? 'Paid (Coupon)' : 'Paid'}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}

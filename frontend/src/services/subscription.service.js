import api from './api';

export const loadCashfreeScript = () => {
  return new Promise((resolve) => {
    if (typeof window !== 'undefined' && window.Cashfree) {
      resolve(true);
      return;
    }
    const existing = document.querySelector('script[src="https://sdk.cashfree.com/js/v3/cashfree.js"]');
    if (existing) {
      existing.addEventListener('load', () => resolve(Boolean(window.Cashfree)), { once: true });
      existing.addEventListener('error', () => resolve(false), { once: true });
      // Fallback poll in case load event already fired before listener attached
      const check = setTimeout(() => resolve(Boolean(window.Cashfree)), 2500);
      existing.addEventListener('load', () => clearTimeout(check), { once: true });
      return;
    }
    const script = document.createElement('script');
    script.src = 'https://sdk.cashfree.com/js/v3/cashfree.js';
    script.async = true;
    script.onload = () => resolve(Boolean(window.Cashfree));
    script.onerror = () => resolve(false);
    document.body.appendChild(script);
  });
};

export const formatINR = (amount) => {
  const num = Number(amount || 0);
  if (Number.isNaN(num)) return '₹0';
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: num % 1 === 0 ? 0 : 2,
  }).format(num);
};

export const subscriptionService = {
  getPlans: async () => {
    const res = await api.get('/subscriptions/plans');
    return res.data;
  },
  getConfig: async () => {
    const res = await api.get('/subscriptions/config');
    return res.data;
  },
  validateCoupon: async (code, planId) => {
    const res = await api.post('/subscriptions/coupons/validate', {
      code,
      plan_id: planId,
    });
    return res.data;
  },
  createOrder: async ({ planId, couponCode, paymentMethod, upiApp, upiId, customerPhone }) => {
    const res = await api.post('/subscriptions/orders', {
      plan_id: planId,
      coupon_code: couponCode || null,
      payment_method: paymentMethod || 'upi_qr',
      upi_app: upiApp || null,
      upi_id: upiId || null,
      customer_phone: customerPhone || null,
    });
    return res.data;
  },
  verifyPayment: async (orderId) => {
    const res = await api.post('/subscriptions/verify', {
      order_id: orderId,
    });
    return res.data;
  },
  getHistory: async () => {
    const res = await api.get('/subscriptions/history');
    return res.data;
  },

  // Admin-only endpoints
  adminListCoupons: async () => {
    const res = await api.get('/subscriptions/admin/coupons');
    return res.data;
  },
  adminCreateCoupon: async (payload) => {
    const res = await api.post('/subscriptions/admin/coupons', payload);
    return res.data;
  },
  adminUpdateCoupon: async (couponId, payload) => {
    const res = await api.patch(`/subscriptions/admin/coupons/${couponId}`, payload);
    return res.data;
  },
  adminDeleteCoupon: async (couponId) => {
    const res = await api.delete(`/subscriptions/admin/coupons/${couponId}`);
    return res.data;
  },
  adminCouponRedemptions: async (couponId) => {
    const res = await api.get(`/subscriptions/admin/coupons/${couponId}/redemptions`);
    return res.data;
  },
  adminListPayments: async () => {
    const res = await api.get('/subscriptions/admin/payments');
    return res.data;
  },
};

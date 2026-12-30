import api from './api';

export const loadRazorpayScript = () => {
  return new Promise((resolve) => {
    if (typeof window !== 'undefined' && window.Razorpay) {
      resolve(true);
      return;
    }
    const existing = document.querySelector('script[src="https://checkout.razorpay.com/v1/checkout.js"]');
    if (existing) {
      existing.addEventListener('load', () => resolve(Boolean(window.Razorpay)), { once: true });
      existing.addEventListener('error', () => resolve(false), { once: true });
      return;
    }
    const script = document.createElement('script');
    script.src = 'https://checkout.razorpay.com/v1/checkout.js';
    script.async = true;
    script.onload = () => resolve(Boolean(window.Razorpay));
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
  createOrder: async ({ planId, couponCode, paymentMethod, upiApp, upiId }) => {
    const res = await api.post('/subscriptions/orders', {
      plan_id: planId,
      coupon_code: couponCode || null,
      payment_method: paymentMethod || 'upi',
      upi_app: upiApp || null,
      upi_id: upiId || null,
    });
    return res.data;
  },
  verifyPayment: async ({ razorpay_order_id, razorpay_payment_id, razorpay_signature }) => {
    const res = await api.post('/subscriptions/verify', {
      razorpay_order_id,
      razorpay_payment_id,
      razorpay_signature,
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

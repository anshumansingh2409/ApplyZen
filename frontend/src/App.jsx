import React from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { AuthProvider } from './context/AuthContext';

// Layouts
import PublicLayout from './layouts/PublicLayout';
import DashboardLayout from './layouts/DashboardLayout';
import AdminLayout from './layouts/AdminLayout';

// Pages
import LandingPage from './pages/landing/LandingPage';
import LoginPage from './pages/auth/LoginPage';
import SignupPage from './pages/auth/SignupPage';
import VerifyEmailPage from './pages/auth/VerifyEmailPage';
import OAuthCallbackPage from './pages/auth/OAuthCallbackPage';

import DashboardPage from './pages/dashboard/DashboardPage';
import OpportunitiesPage from './pages/opportunities/OpportunitiesPage';
import OpportunityDetailPage from './pages/opportunities/OpportunityDetailPage';
import ApplicationsPage from './pages/applications/ApplicationsPage';
import ApplicationDetailPage from './pages/applications/ApplicationDetailPage';
import ResumesPage from './pages/resumes/ResumesPage';
import CareerProfilePage from './pages/career-profile/CareerProfilePage';
import IntegrationsPage from './pages/integrations/IntegrationsPage';
import NotificationsPage from './pages/notifications/NotificationsPage';
import AssistantPage from './pages/assistant/AssistantPage';
import PricingPage from './pages/pricing/PricingPage';
import AdminDashboardPage from './pages/admin/AdminDashboardPage';
import SupportPage from './pages/support/SupportPage';
import SettingsPage from './pages/settings/SettingsPage';
import PrivacyPolicyPage from './pages/legal/PrivacyPolicyPage';
import TermsOfServicePage from './pages/legal/TermsOfServicePage';

export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          {/* Public Website Routes */}
          <Route element={<PublicLayout />}>
            <Route path="/" element={<LandingPage />} />
            <Route path="/privacy" element={<PrivacyPolicyPage />} />
            <Route path="/terms" element={<TermsOfServicePage />} />
          </Route>

          {/* Authentication Routes */}
          <Route path="/login" element={<LoginPage />} />
          <Route path="/admin/login" element={<LoginPage defaultMode="admin" />} />
          <Route path="/forgot-password" element={<LoginPage defaultMode="forgot" />} />
          <Route path="/signup" element={<SignupPage />} />
          <Route path="/verify-email" element={<VerifyEmailPage />} />
          <Route path="/auth/callback" element={<OAuthCallbackPage />} />
          <Route path="/auth/callback/google" element={<OAuthCallbackPage />} />
          <Route path="/auth/callback/microsoft" element={<OAuthCallbackPage />} />
          <Route path="/integrations/callback/google" element={<OAuthCallbackPage />} />
          <Route path="/integrations/callback/microsoft" element={<OAuthCallbackPage />} />

          {/* Authenticated Admin Dashboard Routes (completely separate shell) */}
          <Route element={<AdminLayout />}>
            <Route path="/admin" element={<AdminDashboardPage defaultTab="overview" />} />
            <Route path="/admin/users" element={<AdminDashboardPage defaultTab="users" />} />
            <Route path="/admin/billings" element={<AdminDashboardPage defaultTab="billings" />} />
            <Route path="/admin/coupons" element={<AdminDashboardPage defaultTab="coupons" />} />
            <Route path="/admin/tickets" element={<AdminDashboardPage defaultTab="tickets" />} />
          </Route>

          {/* Authenticated User Dashboard Routes */}
          <Route element={<DashboardLayout />}>
            <Route path="/dashboard" element={<DashboardPage />} />
            <Route path="/opportunities" element={<OpportunitiesPage />} />
            <Route path="/opportunities/:id" element={<OpportunityDetailPage />} />
            <Route path="/applications" element={<ApplicationsPage />} />
            <Route path="/applications/:id" element={<ApplicationDetailPage />} />
            <Route path="/resumes" element={<ResumesPage />} />
            <Route path="/career-profile" element={<CareerProfilePage />} />
            <Route path="/integrations" element={<IntegrationsPage />} />
            <Route path="/notifications" element={<NotificationsPage />} />
            <Route path="/assistant" element={<AssistantPage />} />
            <Route path="/pricing" element={<PricingPage />} />
            <Route path="/support" element={<SupportPage />} />
            <Route path="/settings" element={<SettingsPage />} />
          </Route>

          {/* Fallback */}
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
}

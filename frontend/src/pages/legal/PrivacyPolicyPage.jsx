import React from 'react';
import { Link } from 'react-router-dom';
import {
  ShieldCheck,
  Lock,
  Trash2,
  Database,
  Mail,
  FileCheck2,
  EyeOff,
  ArrowLeft,
  ArrowRight,
  ExternalLink,
  CheckCircle2,
  UserCheck,
  Scale,
} from 'lucide-react';

const SECTIONS = [
  { id: 'overview', num: '01', title: 'Overview', icon: ShieldCheck },
  { id: 'collect', num: '02', title: 'Information We Collect', icon: Database },
  { id: 'google-policy', num: '03', title: 'Google API Limited Use', icon: FileCheck2 },
  { id: 'storage', num: '04', title: 'Storage & Security', icon: Lock },
  { id: 'deletion', num: '05', title: 'Disconnect & Deletion', icon: Trash2 },
  { id: 'contact', num: '06', title: 'Contact Us', icon: Mail },
];

export default function PrivacyPolicyPage() {
  return (
    <div className="bg-[#fbfdfc] min-h-screen">
      {/* Hero Banner */}
      <section className="relative overflow-hidden border-b border-gray-200/80 bg-gradient-to-br from-[#eef9f2] via-white to-[#e6f4ea]/60">
        <div
          className="absolute inset-0 opacity-[0.35] pointer-events-none"
          style={{
            backgroundImage: 'radial-gradient(#05603a 0.65px, transparent 0.65px)',
            backgroundSize: '22px 22px',
          }}
        />
        <div className="relative max-w-6xl mx-auto px-6 py-12 sm:py-16">
          <div className="flex items-center justify-between gap-4 flex-wrap mb-6">
            <Link
              to="/"
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-gray-600 hover:text-[#05603a] transition-colors"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Back to Home</span>
            </Link>

            <div className="inline-flex items-center p-1 rounded-xl bg-white border border-gray-200 shadow-2xs">
              <Link
                to="/privacy"
                className="px-3.5 py-1.5 rounded-lg text-xs font-bold bg-[#05603a] text-white shadow-2xs"
              >
                Privacy Policy
              </Link>
              <Link
                to="/terms"
                className="px-3.5 py-1.5 rounded-lg text-xs font-semibold text-gray-600 hover:text-[#05603a] transition-colors"
              >
                Terms of Service
              </Link>
            </div>
          </div>

          <div className="max-w-3xl space-y-4">
            <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-[#e6f4ea] border border-emerald-200/80 text-[#05603a] text-[11px] font-bold tracking-wider uppercase">
              <span className="w-2 h-2 rounded-full bg-[#10b981] animate-pulse" />
              <span>Legal &amp; Trust Center</span>
            </div>

            <h1 className="text-3xl sm:text-5xl font-extrabold text-gray-900 tracking-tight leading-[1.12]">
              Privacy <span className="text-[#05603a]">Policy</span>
            </h1>

            <p className="text-sm sm:text-base text-gray-600 leading-relaxed max-w-2xl">
              Your career data and inbox privacy come first. Learn exactly what ApplyZen accesses, how we protect it,
              and how you stay in complete control at all times.
            </p>

            <div className="flex flex-wrap items-center gap-3 pt-1 text-xs font-medium text-gray-500">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white border border-gray-200">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                Last updated: December 29, 2026
              </span>
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white border border-gray-200">
                <ShieldCheck className="w-3.5 h-3.5 text-[#05603a]" />
                Google API Limited Use Compliant
              </span>
            </div>
          </div>

          {/* 3 Highlight Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mt-10">
            <div className="p-4 rounded-2xl bg-white border border-gray-200/90 shadow-2xs flex items-start gap-3">
              <div className="w-9 h-9 rounded-xl bg-[#e6f4ea] text-[#05603a] flex items-center justify-center shrink-0">
                <EyeOff className="w-4 h-4" />
              </div>
              <div>
                <h3 className="text-xs font-bold text-gray-900">Zero Data Selling</h3>
                <p className="text-[11px] text-gray-500 mt-0.5 leading-relaxed">
                  We never sell, rent, or share your emails, resume, or profile with advertisers or brokers.
                </p>
              </div>
            </div>

            <div className="p-4 rounded-2xl bg-white border border-gray-200/90 shadow-2xs flex items-start gap-3">
              <div className="w-9 h-9 rounded-xl bg-[#e6f4ea] text-[#05603a] flex items-center justify-center shrink-0">
                <UserCheck className="w-4 h-4" />
              </div>
              <div>
                <h3 className="text-xs font-bold text-gray-900">Strict Account Isolation</h3>
                <p className="text-[11px] text-gray-500 mt-0.5 leading-relaxed">
                  Every connected Gmail/Outlook account and profile is isolated per user over encrypted TLS.
                </p>
              </div>
            </div>

            <div className="p-4 rounded-2xl bg-white border border-gray-200/90 shadow-2xs flex items-start gap-3">
              <div className="w-9 h-9 rounded-xl bg-[#e6f4ea] text-[#05603a] flex items-center justify-center shrink-0">
                <Trash2 className="w-4 h-4" />
              </div>
              <div>
                <h3 className="text-xs font-bold text-gray-900">1-Click Permanent Delete</h3>
                <p className="text-[11px] text-gray-500 mt-0.5 leading-relaxed">
                  Disconnect mail or permanently delete all account records anytime directly from Settings.
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Main Content Grid: Sticky Sidebar + Cards */}
      <section className="max-w-6xl mx-auto px-6 py-12">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* Sticky Table of Contents */}
          <aside className="hidden lg:block lg:col-span-3 sticky top-24">
            <div className="rounded-2xl bg-white border border-gray-200/90 p-4 shadow-2xs space-y-3">
              <p className="text-[11px] font-bold uppercase tracking-wider text-gray-400 px-2">
                On this page
              </p>
              <nav className="space-y-1">
                {SECTIONS.map((s) => (
                  <a
                    key={s.id}
                    href={`#${s.id}`}
                    className="flex items-center gap-2.5 px-2.5 py-2 rounded-xl text-xs font-semibold text-gray-600 hover:text-[#05603a] hover:bg-[#e6f4ea]/60 transition-colors"
                  >
                    <span className="text-[10px] font-extrabold text-[#05603a] bg-[#e6f4ea] px-1.5 py-0.5 rounded-md tabular-nums">
                      {s.num}
                    </span>
                    <span className="truncate">{s.title}</span>
                  </a>
                ))}
              </nav>

              <div className="pt-3 mt-2 border-t border-gray-100 px-2">
                <Link
                  to="/terms"
                  className="inline-flex items-center gap-1.5 text-xs font-bold text-[#05603a] hover:underline"
                >
                  <Scale className="w-3.5 h-3.5" />
                  <span>Read Terms of Service</span>
                </Link>
              </div>
            </div>
          </aside>

          {/* Policy Section Cards */}
          <div className="lg:col-span-9 space-y-5">
            {/* 01 Overview */}
            <article id="overview" className="scroll-mt-24 rounded-2xl bg-white border border-gray-200/90 p-6 sm:p-7 shadow-2xs space-y-3">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-[#e6f4ea] text-[#05603a] flex items-center justify-center shrink-0">
                  <ShieldCheck className="w-5 h-5" />
                </div>
                <div>
                  <span className="text-[10px] font-extrabold uppercase tracking-wider text-[#05603a]">Section 01</span>
                  <h2 className="text-lg font-bold text-gray-900">Overview</h2>
                </div>
              </div>
              <p className="text-sm leading-relaxed text-gray-600">
                ApplyZen (&ldquo;we&rdquo;, &ldquo;our&rdquo;, or &ldquo;us&rdquo;) helps students and job seekers discover
                career opportunities from their connected email accounts, match resumes, prepare application forms from
                verified profile data, and track hiring workflows. This Privacy Policy explains how we collect, use,
                store, and protect your information when you use{' '}
                <strong className="text-gray-900">https://applyzen-aqmq.onrender.com</strong>.
              </p>
            </article>

            {/* 02 Information We Collect */}
            <article id="collect" className="scroll-mt-24 rounded-2xl bg-white border border-gray-200/90 p-6 sm:p-7 shadow-2xs space-y-4">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-[#e6f4ea] text-[#05603a] flex items-center justify-center shrink-0">
                  <Database className="w-5 h-5" />
                </div>
                <div>
                  <span className="text-[10px] font-extrabold uppercase tracking-wider text-[#05603a]">Section 02</span>
                  <h2 className="text-lg font-bold text-gray-900">Information We Collect</h2>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div className="p-4 rounded-xl bg-gray-50/80 border border-gray-100 space-y-1">
                  <h3 className="text-xs font-bold text-gray-900">Account Information</h3>
                  <p className="text-xs text-gray-600 leading-relaxed">
                    Name, email address, profile photo, and OAuth tokens when you sign in with email/password, Google OAuth, or Microsoft OAuth.
                  </p>
                </div>
                <div className="p-4 rounded-xl bg-gray-50/80 border border-gray-100 space-y-1">
                  <h3 className="text-xs font-bold text-gray-900">Career Profile Data</h3>
                  <p className="text-xs text-gray-600 leading-relaxed">
                    Education, skills, projects, experience, phone/WhatsApp number, college email, portfolio links, resumes, and consent preferences you explicitly save.
                  </p>
                </div>
                <div className="p-4 rounded-xl bg-gray-50/80 border border-gray-100 space-y-1">
                  <h3 className="text-xs font-bold text-gray-900">Email Data (Only When Connected)</h3>
                  <p className="text-xs text-gray-600 leading-relaxed">
                    When you connect Gmail or Outlook, ApplyZen reads only career- and placement-related emails (notices, assessments, admit cards, interviews, offers, rejections).
                  </p>
                </div>
                <div className="p-4 rounded-xl bg-gray-50/80 border border-gray-100 space-y-1">
                  <h3 className="text-xs font-bold text-gray-900">Application Records</h3>
                  <p className="text-xs text-gray-600 leading-relaxed">
                    Extracted form fields, matched resumes, draft answers, timelines, and submission status records linked strictly to your account.
                  </p>
                </div>
              </div>
            </article>

            {/* 03 Google API Services User Data Policy */}
            <article id="google-policy" className="scroll-mt-24 rounded-2xl bg-gradient-to-br from-[#f2fbf5] to-white border-2 border-[#05603a]/25 p-6 sm:p-7 shadow-2xs space-y-4">
              <div className="flex items-start justify-between gap-3 flex-wrap">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-[#05603a] text-white flex items-center justify-center shrink-0">
                    <FileCheck2 className="w-5 h-5" />
                  </div>
                  <div>
                    <span className="text-[10px] font-extrabold uppercase tracking-wider text-[#05603a]">Section 03 • Compliance</span>
                    <h2 className="text-lg font-bold text-gray-900">Google API Services User Data Policy (Limited Use)</h2>
                  </div>
                </div>
                <span className="px-2.5 py-1 rounded-full bg-[#e6f4ea] text-[#05603a] text-[10px] font-extrabold uppercase tracking-wider">
                  Verified Disclosure
                </span>
              </div>

              <p className="text-sm leading-relaxed text-gray-600">
                ApplyZen&apos;s use and transfer to any other app of information received from Google APIs adheres to the{' '}
                <a
                  href="https://developers.google.com/terms/api-services-user-data-policy"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-[#05603a] font-bold underline"
                >
                  <span>Google API Services User Data Policy</span>
                  <ExternalLink className="w-3 h-3" />
                </a>
                , including the Limited Use requirements.
              </p>

              <ul className="space-y-2.5 text-sm text-gray-700">
                {[
                  'We only access Google user data to provide user-facing ApplyZen features you explicitly enable (sign-in and career opportunity/application tracking).',
                  'We do not sell, rent, or trade your Google data or email contents to any third party.',
                  'We do not use Google Workspace or Gmail data for advertising, profiling, or training generalized AI/ML models.',
                  'Human access is prohibited except with your explicit consent, for security/abuse prevention, or to comply with applicable law.',
                ].map((item, idx) => (
                  <li key={idx} className="flex items-start gap-2.5">
                    <CheckCircle2 className="w-4 h-4 text-[#05603a] shrink-0 mt-0.5" />
                    <span className="text-xs sm:text-sm leading-relaxed">{item}</span>
                  </li>
                ))}
              </ul>
            </article>

            {/* 04 How We Use & Store Your Data */}
            <article id="storage" className="scroll-mt-24 rounded-2xl bg-white border border-gray-200/90 p-6 sm:p-7 shadow-2xs space-y-4">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-[#e6f4ea] text-[#05603a] flex items-center justify-center shrink-0">
                  <Lock className="w-5 h-5" />
                </div>
                <div>
                  <span className="text-[10px] font-extrabold uppercase tracking-wider text-[#05603a]">Section 04</span>
                  <h2 className="text-lg font-bold text-gray-900">How We Use &amp; Store Your Data</h2>
                </div>
              </div>
              <ul className="space-y-2.5 text-sm text-gray-600">
                <li className="flex items-start gap-2.5">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                  <span>Stored in encrypted cloud infrastructure (MongoDB Atlas over TLS and Redis Cloud), strictly isolated per user account and connected mailbox.</span>
                </li>
                <li className="flex items-start gap-2.5">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                  <span>Used strictly for form matching and pre-filling with a <strong>zero-hallucination policy</strong> — missing fields stay empty for manual entry.</span>
                </li>
                <li className="flex items-start gap-2.5">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                  <span>Optional AI answer drafting (e.g. &ldquo;Reason for Registering&rdquo;) sends only the question prompt and relevant profile skills/education to the configured AI provider.</span>
                </li>
              </ul>
            </article>

            {/* 05 Data Retention, Disconnect & Deletion */}
            <article id="deletion" className="scroll-mt-24 rounded-2xl bg-white border border-gray-200/90 p-6 sm:p-7 shadow-2xs space-y-4">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-[#e6f4ea] text-[#05603a] flex items-center justify-center shrink-0">
                  <Trash2 className="w-5 h-5" />
                </div>
                <div>
                  <span className="text-[10px] font-extrabold uppercase tracking-wider text-[#05603a]">Section 05</span>
                  <h2 className="text-lg font-bold text-gray-900">Data Retention, Disconnect &amp; Deletion</h2>
                </div>
              </div>
              <p className="text-sm leading-relaxed text-gray-600">
                You are always in control of your data. You can disconnect Gmail or Outlook anytime from{' '}
                <strong className="text-gray-900">Integrations</strong>, or permanently delete your account and all
                associated records (profile, resumes, opportunities, applications, ingested emails, notifications, and
                OAuth connections) directly from <strong className="text-gray-900">Settings</strong>.
              </p>
              <a
                href="https://myaccount.google.com/permissions"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-gray-50 hover:bg-[#e6f4ea] border border-gray-200 hover:border-emerald-200 text-xs font-bold text-gray-800 hover:text-[#05603a] transition-colors"
              >
                <span>Manage or Revoke Access on Google Account Permissions</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            </article>

            {/* 06 Contact CTA Card */}
            <article
              id="contact"
              className="scroll-mt-24 rounded-2xl bg-gradient-to-br from-[#05603a] to-[#034a27] p-6 sm:p-8 text-white shadow-lg flex flex-col sm:flex-row sm:items-center justify-between gap-6"
            >
              <div className="space-y-1.5">
                <span className="text-[10px] font-extrabold uppercase tracking-wider text-emerald-200">
                  Section 06 • Privacy Support
                </span>
                <h2 className="text-xl font-bold tracking-tight">Have questions about your data?</h2>
                <p className="text-xs sm:text-sm text-emerald-100/90 max-w-lg">
                  Reach out anytime for privacy questions, data exports, or manual deletion requests.
                </p>
              </div>
              <a
                href="mailto:anshumansingh2409@gmail.com"
                className="inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-white hover:bg-emerald-50 text-[#05603a] font-bold text-xs sm:text-sm shadow-sm transition-colors shrink-0"
              >
                <Mail className="w-4 h-4" />
                <span>anshumansingh2409@gmail.com</span>
              </a>
            </article>

            {/* Bottom Navigation */}
            <div className="pt-3 flex items-center justify-between gap-4 flex-wrap text-xs text-gray-500">
              <span>&copy; 2026 ApplyZen. All rights reserved.</span>
              <Link
                to="/terms"
                className="inline-flex items-center gap-1.5 font-bold text-[#05603a] hover:underline"
              >
                <span>Read Terms of Service</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}

import React from 'react';
import { Link } from 'react-router-dom';
import {
  FileText,
  Scale,
  UserCheck,
  ShieldAlert,
  Ban,
  AlertTriangle,
  Trash2,
  Mail,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';

const SECTIONS = [
  { id: 'acceptance', num: '01', title: 'Acceptance of Terms', icon: Scale },
  { id: 'service', num: '02', title: 'Description of Service', icon: Sparkles },
  { id: 'responsibilities', num: '03', title: 'User Responsibilities', icon: UserCheck },
  { id: 'acceptable-use', num: '04', title: 'Acceptable Use', icon: Ban },
  { id: 'availability', num: '05', title: 'Availability & Disclaimer', icon: AlertTriangle },
  { id: 'termination', num: '06', title: 'Account Deletion', icon: Trash2 },
  { id: 'contact', num: '07', title: 'Contact Us', icon: Mail },
];

export default function TermsOfServicePage() {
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
                className="px-3.5 py-1.5 rounded-lg text-xs font-semibold text-gray-600 hover:text-[#05603a] transition-colors"
              >
                Privacy Policy
              </Link>
              <Link
                to="/terms"
                className="px-3.5 py-1.5 rounded-lg text-xs font-bold bg-[#05603a] text-white shadow-2xs"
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
              Terms of <span className="text-[#05603a]">Service</span>
            </h1>

            <p className="text-sm sm:text-base text-gray-600 leading-relaxed max-w-2xl">
              Clear, fair guidelines for using ApplyZen&apos;s AI career workflow, resume matching, form auto-fill,
              and application tracking platform.
            </p>

            <div className="flex flex-wrap items-center gap-3 pt-1 text-xs font-medium text-gray-500">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white border border-gray-200">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                Last updated: December 29, 2026
              </span>
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white border border-gray-200">
                <ShieldCheck className="w-3.5 h-3.5 text-[#05603a]" />
                Ethical Human-in-the-Loop
              </span>
            </div>
          </div>

          {/* 3 Highlight Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mt-10">
            <div className="p-4 rounded-2xl bg-white border border-gray-200/90 shadow-2xs flex items-start gap-3">
              <div className="w-9 h-9 rounded-xl bg-[#e6f4ea] text-[#05603a] flex items-center justify-center shrink-0">
                <UserCheck className="w-4 h-4" />
              </div>
              <div>
                <h3 className="text-xs font-bold text-gray-900">You Stay In Control</h3>
                <p className="text-[11px] text-gray-500 mt-0.5 leading-relaxed">
                  Review pre-filled details and AI-drafted responses before submitting any application.
                </p>
              </div>
            </div>

            <div className="p-4 rounded-2xl bg-white border border-gray-200/90 shadow-2xs flex items-start gap-3">
              <div className="w-9 h-9 rounded-xl bg-[#e6f4ea] text-[#05603a] flex items-center justify-center shrink-0">
                <ShieldAlert className="w-4 h-4" />
              </div>
              <div>
                <h3 className="text-xs font-bold text-gray-900">No CAPTCHA Bypass</h3>
                <p className="text-[11px] text-gray-500 mt-0.5 leading-relaxed">
                  We respect external portal protections and never bypass CAPTCHAs or anti-bot gates.
                </p>
              </div>
            </div>

            <div className="p-4 rounded-2xl bg-white border border-gray-200/90 shadow-2xs flex items-start gap-3">
              <div className="w-9 h-9 rounded-xl bg-[#e6f4ea] text-[#05603a] flex items-center justify-center shrink-0">
                <FileText className="w-4 h-4" />
              </div>
              <div>
                <h3 className="text-xs font-bold text-gray-900">Transparent Rules</h3>
                <p className="text-[11px] text-gray-500 mt-0.5 leading-relaxed">
                  Straightforward terms designed for students, graduates, and job seekers — no hidden catches.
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
                  to="/privacy"
                  className="inline-flex items-center gap-1.5 text-xs font-bold text-[#05603a] hover:underline"
                >
                  <ShieldCheck className="w-3.5 h-3.5" />
                  <span>Read Privacy Policy</span>
                </Link>
              </div>
            </div>
          </aside>

          {/* Terms Section Cards */}
          <div className="lg:col-span-9 space-y-5">
            {/* 01 Acceptance */}
            <article id="acceptance" className="scroll-mt-24 rounded-2xl bg-white border border-gray-200/90 p-6 sm:p-7 shadow-2xs space-y-3">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-[#e6f4ea] text-[#05603a] flex items-center justify-center shrink-0">
                  <Scale className="w-5 h-5" />
                </div>
                <div>
                  <span className="text-[10px] font-extrabold uppercase tracking-wider text-[#05603a]">Section 01</span>
                  <h2 className="text-lg font-bold text-gray-900">Acceptance of Terms</h2>
                </div>
              </div>
              <p className="text-sm leading-relaxed text-gray-600">
                By accessing or using ApplyZen (
                <strong className="text-gray-900">https://applyzen-aqmq.onrender.com</strong>), you agree to these Terms
                of Service and our{' '}
                <Link to="/privacy" className="text-[#05603a] font-bold underline">
                  Privacy Policy
                </Link>
                . If you do not agree with any part of these terms, please do not use the service.
              </p>
            </article>

            {/* 02 Service Description */}
            <article id="service" className="scroll-mt-24 rounded-2xl bg-white border border-gray-200/90 p-6 sm:p-7 shadow-2xs space-y-3">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-[#e6f4ea] text-[#05603a] flex items-center justify-center shrink-0">
                  <Sparkles className="w-5 h-5" />
                </div>
                <div>
                  <span className="text-[10px] font-extrabold uppercase tracking-wider text-[#05603a]">Section 02</span>
                  <h2 className="text-lg font-bold text-gray-900">Description of Service</h2>
                </div>
              </div>
              <p className="text-sm leading-relaxed text-gray-600">
                ApplyZen provides career workflow automation tools including opportunity detection from user-connected
                email accounts, resume matching, form inspection and pre-fill assistance, AI-drafted descriptive
                responses, and real-time application status tracking.
              </p>
            </article>

            {/* 03 User Responsibilities */}
            <article id="responsibilities" className="scroll-mt-24 rounded-2xl bg-gradient-to-br from-[#f2fbf5] to-white border-2 border-[#05603a]/25 p-6 sm:p-7 shadow-2xs space-y-4">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-[#05603a] text-white flex items-center justify-center shrink-0">
                  <UserCheck className="w-5 h-5" />
                </div>
                <div>
                  <span className="text-[10px] font-extrabold uppercase tracking-wider text-[#05603a]">Section 03 • Important</span>
                  <h2 className="text-lg font-bold text-gray-900">User Responsibilities &amp; Accuracy</h2>
                </div>
              </div>
              <ul className="space-y-2.5 text-sm text-gray-700">
                {[
                  'You are responsible for ensuring that all information in your Career Profile, resumes, and submitted applications is accurate and truthful.',
                  'ApplyZen uses a human-in-the-loop approach. Always review pre-filled form values and AI-drafted answers before submitting any external application.',
                  'You must only connect email accounts that you own or are explicitly authorized to access.',
                  'External portals (such as Google Forms, Typeform, or company ATS sites) are governed by their own terms and may require manual verification or CAPTCHA completion. ApplyZen does not bypass CAPTCHAs or anti-bot protections.',
                ].map((item, idx) => (
                  <li key={idx} className="flex items-start gap-2.5">
                    <CheckCircle2 className="w-4 h-4 text-[#05603a] shrink-0 mt-0.5" />
                    <span className="text-xs sm:text-sm leading-relaxed">{item}</span>
                  </li>
                ))}
              </ul>
            </article>

            {/* 04 Acceptable Use */}
            <article id="acceptable-use" className="scroll-mt-24 rounded-2xl bg-white border border-gray-200/90 p-6 sm:p-7 shadow-2xs space-y-3">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-[#e6f4ea] text-[#05603a] flex items-center justify-center shrink-0">
                  <Ban className="w-5 h-5" />
                </div>
                <div>
                  <span className="text-[10px] font-extrabold uppercase tracking-wider text-[#05603a]">Section 04</span>
                  <h2 className="text-lg font-bold text-gray-900">Acceptable Use</h2>
                </div>
              </div>
              <p className="text-sm leading-relaxed text-gray-600">
                You agree not to misuse ApplyZen to send spam, impersonate others, attempt unauthorized access to other
                users&apos; accounts or data, disrupt platform operations, or violate any applicable laws or third-party
                platform policies.
              </p>
            </article>

            {/* 05 Availability & Disclaimer */}
            <article id="availability" className="scroll-mt-24 rounded-2xl bg-white border border-gray-200/90 p-6 sm:p-7 shadow-2xs space-y-3">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-[#e6f4ea] text-[#05603a] flex items-center justify-center shrink-0">
                  <AlertTriangle className="w-5 h-5" />
                </div>
                <div>
                  <span className="text-[10px] font-extrabold uppercase tracking-wider text-[#05603a]">Section 05</span>
                  <h2 className="text-lg font-bold text-gray-900">Availability &amp; Disclaimer</h2>
                </div>
              </div>
              <p className="text-sm leading-relaxed text-gray-600">
                ApplyZen is provided on an &ldquo;as is&rdquo; and &ldquo;as available&rdquo; basis without warranties of
                uninterrupted availability, guaranteed placement, or interview outcomes. We are not responsible for
                missed deadlines, third-party portal outages, or external email delivery failures.
              </p>
            </article>

            {/* 06 Termination & Account Deletion */}
            <article id="termination" className="scroll-mt-24 rounded-2xl bg-white border border-gray-200/90 p-6 sm:p-7 shadow-2xs space-y-3">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-[#e6f4ea] text-[#05603a] flex items-center justify-center shrink-0">
                  <Trash2 className="w-5 h-5" />
                </div>
                <div>
                  <span className="text-[10px] font-extrabold uppercase tracking-wider text-[#05603a]">Section 06</span>
                  <h2 className="text-lg font-bold text-gray-900">Termination &amp; Account Deletion</h2>
                </div>
              </div>
              <p className="text-sm leading-relaxed text-gray-600">
                You may stop using ApplyZen and permanently delete your account at any time from{' '}
                <strong className="text-gray-900">Settings</strong>. We may suspend accounts that violate these terms or
                pose a security risk to the platform or its users.
              </p>
            </article>

            {/* 07 Contact CTA Card */}
            <article
              id="contact"
              className="scroll-mt-24 rounded-2xl bg-gradient-to-br from-[#05603a] to-[#034a27] p-6 sm:p-8 text-white shadow-lg flex flex-col sm:flex-row sm:items-center justify-between gap-6"
            >
              <div className="space-y-1.5">
                <span className="text-[10px] font-extrabold uppercase tracking-wider text-emerald-200">
                  Section 07 • Legal Support
                </span>
                <h2 className="text-xl font-bold tracking-tight">Questions about these terms?</h2>
                <p className="text-xs sm:text-sm text-emerald-100/90 max-w-lg">
                  Reach out anytime and we&apos;ll be happy to clarify how ApplyZen operates.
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
              <Link
                to="/privacy"
                className="inline-flex items-center gap-1.5 font-bold text-[#05603a] hover:underline"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Back to Privacy Policy</span>
              </Link>
              <span>&copy; 2026 ApplyZen. All rights reserved.</span>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}

import React from 'react';
import { Link } from 'react-router-dom';
import { FileText, ArrowLeft } from 'lucide-react';

export default function TermsOfServicePage() {
  return (
    <div className="max-w-4xl mx-auto px-6 py-14 space-y-8 text-gray-800">
      <div className="space-y-3 border-b border-gray-200 pb-6">
        <Link
          to="/"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#05603a] hover:underline"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Back to Home</span>
        </Link>
        <div className="flex items-center gap-2.5">
          <FileText className="w-7 h-7 text-[#05603a]" />
          <h1 className="text-3xl font-bold text-gray-900 tracking-tight">Terms of Service</h1>
        </div>
        <p className="text-sm text-gray-500">
          Last updated: December 29, 2026 &bull; ApplyZen AI Career Operating System
        </p>
      </div>

      <section className="space-y-3">
        <h2 className="text-lg font-bold text-gray-900">1. Acceptance of Terms</h2>
        <p className="text-sm leading-relaxed text-gray-600">
          By accessing or using ApplyZen (<strong>https://applyzen-aqmq.onrender.com</strong>), you agree to these Terms
          of Service and our{' '}
          <Link to="/privacy" className="text-[#05603a] font-semibold underline">
            Privacy Policy
          </Link>
          . If you do not agree, please do not use the service.
        </p>
      </section>

      <section className="space-y-3">
        <h2 className="text-lg font-bold text-gray-900">2. Description of Service</h2>
        <p className="text-sm leading-relaxed text-gray-600">
          ApplyZen provides career workflow automation tools including opportunity detection from user-connected email
          accounts, resume matching, form inspection and pre-fill assistance, AI-drafted descriptive responses, and
          application status tracking.
        </p>
      </section>

      <section className="space-y-3">
        <h2 className="text-lg font-bold text-gray-900">3. User Responsibilities &amp; Accuracy</h2>
        <ul className="list-disc list-inside space-y-1.5 text-sm text-gray-600 leading-relaxed">
          <li>You are responsible for ensuring that all information in your Career Profile, resumes, and submitted applications is accurate and truthful.</li>
          <li>ApplyZen uses a human-in-the-loop approach. You should review pre-filled form values and AI-drafted answers before submitting any external application.</li>
          <li>You must only connect email accounts that you own or are authorized to access.</li>
          <li>External portals (such as Google Forms, Typeform, or company ATS sites) are governed by their respective terms and may require manual verification or CAPTCHA completion by you. ApplyZen does not bypass CAPTCHAs or anti-bot protections.</li>
        </ul>
      </section>

      <section className="space-y-3">
        <h2 className="text-lg font-bold text-gray-900">4. Acceptable Use</h2>
        <p className="text-sm leading-relaxed text-gray-600">
          You agree not to misuse ApplyZen to send spam, impersonate others, attempt unauthorized access to other
          users&apos; accounts or data, or violate any applicable laws or third-party platform policies.
        </p>
      </section>

      <section className="space-y-3">
        <h2 className="text-lg font-bold text-gray-900">5. Availability &amp; Disclaimer</h2>
        <p className="text-sm leading-relaxed text-gray-600">
          ApplyZen is provided on an &ldquo;as is&rdquo; and &ldquo;as available&rdquo; basis without warranties of
          uninterrupted availability, guaranteed placement, or interview outcomes. We are not responsible for missed
          deadlines, third-party portal outages, or external email delivery failures.
        </p>
      </section>

      <section className="space-y-3">
        <h2 className="text-lg font-bold text-gray-900">6. Termination &amp; Account Deletion</h2>
        <p className="text-sm leading-relaxed text-gray-600">
          You may stop using ApplyZen and permanently delete your account at any time from Settings. We may suspend
          accounts that violate these terms or pose a security risk.
        </p>
      </section>

      <section className="space-y-3">
        <h2 className="text-lg font-bold text-gray-900">7. Contact Us</h2>
        <p className="text-sm leading-relaxed text-gray-600">
          If you have any questions about these Terms of Service, please contact{' '}
          <a href="mailto:anshumansingh2409@gmail.com" className="text-[#05603a] font-semibold underline">
            anshumansingh2409@gmail.com
          </a>
          .
        </p>
      </section>

      <div className="pt-6 border-t border-gray-200 flex items-center justify-between text-xs text-gray-500">
        <Link to="/privacy" className="text-[#05603a] font-semibold hover:underline">
          &larr; Privacy Policy
        </Link>
        <span>&copy; 2026 ApplyZen</span>
      </div>
    </div>
  );
}

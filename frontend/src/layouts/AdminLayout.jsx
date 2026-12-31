import React, { useState, useEffect, useRef, useCallback } from 'react';
import { Outlet, Navigate, NavLink, Link, useLocation, useNavigate } from 'react-router-dom';
import {
  LayoutDashboard,
  Users,
  Receipt,
  TicketPercent,
  MessageSquare,
  LogOut,
  Menu,
  X,
  Sun,
  Moon,
  ChevronDown,
  Bell,
  AlertCircle,
  CheckCircle2,
  Clock,
  ShieldCheck,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { adminService } from '../services/admin.service';
import BrandLogo from '../components/common/BrandLogo';

const ADMIN_NAV = [
  { label: 'Overview', path: '/admin', icon: LayoutDashboard, end: true, desc: 'Platform health & key metrics' },
  { label: 'Users', path: '/admin/users', icon: Users, desc: 'Accounts, plans & inbox activity' },
  { label: 'Coupons', path: '/admin/coupons', icon: TicketPercent, desc: 'Promo codes & redemption tracking' },
  { label: 'All Billings', path: '/admin/billings', icon: Receipt, desc: 'Payments, orders & revenue ledger' },
  { label: 'Support Tickets', path: '/admin/tickets', icon: MessageSquare, desc: 'Client requests & issue queue' },
];

export default function AdminLayout() {
  const { isAuthenticated, loading, user, logout } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [showProfileMenu, setShowProfileMenu] = useState(false);
  const [showNotifMenu, setShowNotifMenu] = useState(false);
  const [alerts, setAlerts] = useState([]);
  const profileMenuRef = useRef(null);
  const notifMenuRef = useRef(null);

  const [theme, setTheme] = useState(() => {
    if (typeof window !== 'undefined') {
      return localStorage.getItem('applyzen_theme') === 'dark' ? 'dark' : 'light';
    }
    return 'light';
  });

  const applyThemeToDom = (targetTheme) => {
    if (typeof document === 'undefined') return;
    const root = document.documentElement;
    const body = document.body;
    const isDark = targetTheme === 'dark';
    root.setAttribute('data-theme', targetTheme);
    body?.setAttribute('data-theme', targetTheme);
    if (isDark) {
      root.classList.add('dark');
      body?.classList.add('dark');
      root.style.colorScheme = 'dark';
    } else {
      root.classList.remove('dark');
      body?.classList.remove('dark');
      root.style.colorScheme = 'light';
    }
    localStorage.setItem('applyzen_theme', targetTheme);
  };

  useEffect(() => {
    applyThemeToDom(theme);
  }, [theme]);

  useEffect(() => {
    const handleClickOutside = (e) => {
      if (profileMenuRef.current && !profileMenuRef.current.contains(e.target)) {
        setShowProfileMenu(false);
      }
      if (notifMenuRef.current && !notifMenuRef.current.contains(e.target)) {
        setShowNotifMenu(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Load real operational alerts for the notification bell
  const fetchAlerts = useCallback(async () => {
    if (!isAuthenticated || !user?.is_admin) return;
    try {
      const ov = await adminService.getOverview();
      const kpis = ov?.kpis || {};
      const items = [];
      if ((kpis.open_tickets || 0) > 0) {
        items.push({
          id: 'open-tickets',
          type: 'warning',
          title: `${kpis.open_tickets} open support ${kpis.open_tickets === 1 ? 'ticket' : 'tickets'}`,
          subtitle: 'Waiting for admin review',
          to: '/admin/tickets',
        });
      }
      if ((kpis.failed_orders || 0) > 0) {
        items.push({
          id: 'failed-orders',
          type: 'warning',
          title: `${kpis.failed_orders} failed payment ${kpis.failed_orders === 1 ? 'order' : 'orders'}`,
          subtitle: 'Inspect in All Billings',
          to: '/admin/billings',
        });
      }
      if ((kpis.pending_orders || 0) > 0) {
        items.push({
          id: 'pending-orders',
          type: 'info',
          title: `${kpis.pending_orders} pending ${kpis.pending_orders === 1 ? 'order' : 'orders'}`,
          subtitle: 'Awaiting checkout completion',
          to: '/admin/billings',
        });
      }
      const recentPay = ov?.recent_payments || [];
      if (recentPay.length > 0) {
        const latest = recentPay[0];
        items.push({
          id: `pay-${latest.id}`,
          type: 'success',
          title: `Latest payment: ${latest.amount_formatted}`,
          subtitle: `${latest.user_email} · ${latest.plan}`,
          to: '/admin/billings',
        });
      }
      setAlerts(items);
    } catch {
      // Keep quiet on transient error
    }
  }, [isAuthenticated, user?.is_admin]);

  useEffect(() => {
    fetchAlerts();
  }, [fetchAlerts]);

  const toggleTheme = () => {
    const next = theme === 'dark' ? 'light' : 'dark';
    setTheme(next);
    applyThemeToDom(next);
  };

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-white dark:bg-[#0b101b]">
        <div className="w-8 h-8 border-3 border-emerald-600 border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  if (!isAuthenticated) {
    return <Navigate to="/admin/login" replace />;
  }

  if (!user?.is_admin) {
    return <Navigate to="/dashboard" replace />;
  }

  const currentNav =
    ADMIN_NAV.find((item) =>
      item.end ? location.pathname === item.path : location.pathname.startsWith(item.path)
    ) || ADMIN_NAV[0];

  const badgeCount = alerts.filter((a) => a.type === 'warning' || a.type === 'info').length;

  return (
    <div className="min-h-screen flex bg-[#f6f8f7] dark:bg-[#0b101b] text-gray-900 dark:text-gray-100 overflow-x-hidden transition-colors duration-200">
      {/* Mobile Backdrop */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 bg-black/40 backdrop-blur-xs z-40 lg:hidden"
          onClick={() => setSidebarOpen(false)}
          aria-hidden="true"
        />
      )}

      {/* Dedicated Clean Admin Sidebar */}
      <aside
        className={`fixed top-0 left-0 z-50 h-screen w-64 bg-white dark:bg-[#111827] border-r border-gray-200/80 dark:border-gray-800 flex flex-col shrink-0 transition-transform duration-300 ease-in-out ${
          sidebarOpen ? 'translate-x-0 shadow-2xl' : '-translate-x-full lg:translate-x-0'
        }`}
      >
        {/* Clean Brand Logo (no clipped ADMIN badge) */}
        <div className="h-16 sm:h-20 px-5 flex items-center justify-between border-b border-gray-100 dark:border-gray-800 shrink-0">
          <Link to="/admin" className="flex items-center">
            <BrandLogo size="sm" />
          </Link>
          <button
            type="button"
            onClick={() => setSidebarOpen(false)}
            className="p-1.5 rounded-lg text-gray-400 hover:text-gray-700 dark:hover:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-800 lg:hidden cursor-pointer"
            aria-label="Close sidebar"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Navigation Links */}
        <nav className="flex-1 px-3.5 py-5 space-y-6 overflow-y-auto">
          <div>
            <div className="px-3 pb-2 text-[10px] font-bold uppercase tracking-widest text-gray-400 dark:text-gray-500">
              Admin Console
            </div>
            <div className="space-y-1">
              {ADMIN_NAV.map((item) => {
                const Icon = item.icon;
                return (
                  <NavLink
                    key={item.path}
                    to={item.path}
                    end={item.end}
                    onClick={() => setSidebarOpen(false)}
                    className={({ isActive }) =>
                      `flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-[13px] font-medium transition-all ${
                        isActive
                          ? 'bg-[#05603a] text-white shadow-sm shadow-emerald-900/15'
                          : 'text-gray-600 dark:text-gray-400 hover:bg-gray-50 dark:hover:bg-gray-800/70 hover:text-gray-900 dark:hover:text-gray-100'
                      }`
                    }
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span>{item.label}</span>
                  </NavLink>
                );
              })}
            </div>
          </div>
        </nav>

        {/* Bottom Sign Out only (email pill removed) */}
        <div className="p-4 border-t border-gray-100 dark:border-gray-800 shrink-0">
          <button
            onClick={() => {
              setSidebarOpen(false);
              logout();
            }}
            className="w-full flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl text-xs font-semibold text-red-600 bg-red-50/70 hover:bg-red-100/80 dark:bg-red-950/30 dark:hover:bg-red-950/50 transition-colors cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Sign Out</span>
          </button>
        </div>
      </aside>

      {/* Main Content Shell */}
      <div className="flex-1 flex flex-col min-w-0 max-w-full lg:pl-64">
        {/* Clean Executive Top Header */}
        <header className="h-16 sm:h-20 bg-white/95 dark:bg-[#111827]/95 backdrop-blur-sm border-b border-gray-200/80 dark:border-gray-800 px-4 sm:px-6 lg:px-8 flex items-center justify-between sticky top-0 z-30">
          {/* Left: Mobile Menu Toggle + Clean Admin Panel Label */}
          <div className="flex items-center gap-2.5 sm:gap-3">
            <button
              type="button"
              onClick={() => setSidebarOpen(!sidebarOpen)}
              className="lg:hidden p-2 -ml-1 rounded-xl text-gray-700 dark:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-800 cursor-pointer shrink-0"
              aria-label="Open navigation menu"
            >
              {sidebarOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
            <div className="flex items-center gap-2">
              <div className="w-7 h-7 rounded-lg bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200/70 dark:border-emerald-800/60 text-[#05603a] dark:text-emerald-400 flex items-center justify-center shrink-0">
                <ShieldCheck className="w-4 h-4" />
              </div>
              <span className="text-sm sm:text-[15px] font-semibold text-gray-900 dark:text-white tracking-tight">
                Admin Panel
              </span>
            </div>
          </div>

          {/* Right: Notification Bell (left of theme toggle) + Theme Toggle + Admin Profile */}
          <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0">
            {/* Notification Bell */}
            <div className="relative" ref={notifMenuRef}>
              <button
                type="button"
                onClick={() => {
                  const next = !showNotifMenu;
                  setShowNotifMenu(next);
                  setShowProfileMenu(false);
                  if (next) fetchAlerts();
                }}
                className="relative p-2 text-gray-500 hover:text-gray-900 dark:hover:text-gray-100 hover:bg-gray-100 dark:hover:bg-gray-800 rounded-xl transition-colors cursor-pointer"
                aria-label="Admin notifications"
                title="Notifications"
              >
                <Bell className="w-4 h-4" />
                {badgeCount > 0 && (
                  <span className="absolute top-1 right-1 min-w-[16px] h-4 px-1 bg-[#05603a] text-white rounded-full text-[9.5px] font-bold flex items-center justify-center ring-2 ring-white dark:ring-[#111827]">
                    {badgeCount}
                  </span>
                )}
              </button>

              {showNotifMenu && (
                <div className="absolute right-0 mt-2 w-80 bg-white dark:bg-[#111827] rounded-2xl shadow-xl border border-gray-200 dark:border-gray-800 py-2.5 z-50">
                  <div className="px-4 pb-2 border-b border-gray-100 dark:border-gray-800 flex items-center justify-between">
                    <div>
                      <h4 className="text-xs font-semibold text-gray-900 dark:text-white">Notifications</h4>
                      <p className="text-[10.5px] text-gray-500">Live operational alerts</p>
                    </div>
                  </div>
                  <div className="max-h-72 overflow-y-auto divide-y divide-gray-100 dark:divide-gray-800">
                    {alerts.length === 0 ? (
                      <div className="px-4 py-8 text-center">
                        <Bell className="w-5 h-5 text-gray-300 dark:text-gray-600 mx-auto mb-1.5" />
                        <p className="text-xs font-medium text-gray-600 dark:text-gray-300">All clear</p>
                        <p className="text-[11px] text-gray-400">No new operational alerts right now.</p>
                      </div>
                    ) : (
                      alerts.map((item) => (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => {
                            setShowNotifMenu(false);
                            navigate(item.to);
                          }}
                          className="w-full px-4 py-3 text-left hover:bg-gray-50 dark:hover:bg-gray-800/60 transition-colors flex items-start gap-2.5 cursor-pointer"
                        >
                          <div
                            className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 mt-0.5 ${
                              item.type === 'warning'
                                ? 'bg-amber-50 text-amber-600 dark:bg-amber-950/50 dark:text-amber-400'
                                : item.type === 'info'
                                ? 'bg-blue-50 text-blue-600 dark:bg-blue-950/50 dark:text-blue-400'
                                : 'bg-emerald-50 text-[#05603a] dark:bg-emerald-950/50 dark:text-emerald-400'
                            }`}
                          >
                            {item.type === 'warning' ? (
                              <AlertCircle className="w-3.5 h-3.5" />
                            ) : item.type === 'info' ? (
                              <Clock className="w-3.5 h-3.5" />
                            ) : (
                              <CheckCircle2 className="w-3.5 h-3.5" />
                            )}
                          </div>
                          <div className="min-w-0 flex-1">
                            <p className="text-xs font-medium text-gray-900 dark:text-white leading-snug">
                              {item.title}
                            </p>
                            <p className="text-[11px] text-gray-500 truncate mt-0.5">{item.subtitle}</p>
                          </div>
                        </button>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* Light / Dark Mode Toggle */}
            <button
              type="button"
              onClick={toggleTheme}
              className="p-2 text-gray-500 hover:text-gray-900 dark:hover:text-gray-100 hover:bg-gray-100 dark:hover:bg-gray-800 rounded-xl transition-colors cursor-pointer"
              title={theme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
              aria-label="Toggle light and dark mode"
            >
              {theme === 'dark' ? (
                <Sun className="w-4 h-4 text-amber-400" />
              ) : (
                <Moon className="w-4 h-4 text-gray-600" />
              )}
            </button>

            {/* Admin Profile Dropdown */}
            <div className="relative pl-2.5 sm:pl-3 border-l border-gray-200 dark:border-gray-700" ref={profileMenuRef}>
              <button
                onClick={() => {
                  setShowProfileMenu(!showProfileMenu);
                  setShowNotifMenu(false);
                }}
                className="flex items-center gap-2 p-1 rounded-xl hover:bg-gray-50 dark:hover:bg-gray-800 transition-colors cursor-pointer"
              >
                <div className="w-8 h-8 rounded-full bg-[#05603a] text-white flex items-center justify-center text-xs font-bold shrink-0 ring-2 ring-emerald-100 dark:ring-emerald-950">
                  {user?.full_name ? user.full_name.charAt(0).toUpperCase() : 'A'}
                </div>
                <div className="hidden sm:block text-left">
                  <p className="text-xs font-semibold text-gray-900 dark:text-white leading-tight">
                    {user?.full_name || 'Administrator'}
                  </p>
                  <p className="text-[10.5px] text-gray-500 dark:text-gray-400 leading-snug">
                    Admin Console
                  </p>
                </div>
                <ChevronDown className={`hidden sm:block w-3.5 h-3.5 text-gray-400 transition-transform ${showProfileMenu ? 'rotate-180' : ''}`} />
              </button>

              {showProfileMenu && (
                <div className="absolute right-0 mt-2 w-60 bg-white dark:bg-[#111827] rounded-2xl shadow-xl border border-gray-200 dark:border-gray-800 py-2 z-50 divide-y divide-gray-100 dark:divide-gray-800">
                  <div className="px-4 py-2.5">
                    <p className="text-xs font-semibold text-gray-900 dark:text-white truncate">
                      {user?.full_name || 'Administrator'}
                    </p>
                    <p className="text-[11px] text-gray-500 truncate">{user?.email}</p>
                  </div>
                  <div className="pt-1">
                    <button
                      onClick={() => {
                        setShowProfileMenu(false);
                        logout();
                      }}
                      className="w-full flex items-center gap-2 px-4 py-2 text-xs font-semibold text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40 transition-colors cursor-pointer"
                    >
                      <LogOut className="w-3.5 h-3.5" />
                      <span>Sign Out</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </header>

        {/* Full Distinct Page Content */}
        <main className="flex-1 p-4 sm:p-6 lg:p-8 overflow-y-auto min-w-0 max-w-full">
          <div className="max-w-7xl mx-auto mb-5">
            <h1 className="text-xl sm:text-2xl font-bold text-gray-900 dark:text-white tracking-tight leading-tight">
              {currentNav.label}
            </h1>
            <p className="text-xs sm:text-[13px] text-gray-500 dark:text-gray-400 mt-0.5">
              {currentNav.desc}
            </p>
          </div>
          <Outlet />
        </main>
      </div>
    </div>
  );
}

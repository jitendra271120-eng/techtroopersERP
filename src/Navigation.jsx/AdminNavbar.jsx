import React, { useEffect, useMemo, useRef, useState } from "react";
import { collection, getDocs } from "firebase/firestore";
import { NavLink, useOutlet } from "react-router-dom";

import { db } from "../firebase/firebase";
import AdminNavbar from "../Navigation.jsx/AdminNavbar";

/* ============================================================
   ROUTES
============================================================ */

const ROUTES = {
  users: "/admin/users",
  roles: "/admin/roles",
  permissions: "/admin/permissions",
  colleges: "/admin/colleges",
  departments: "/admin/departments",
  academics: "/admin/academics",
  students: "/admin/students",
  faculty: "/admin/faculty",
  timetable: "/admin/timetable",
  attendance: "/admin/attendance",
  examinations: "/admin/examinations",
  accounts: "/admin/accounts",
  hr: "/admin/hr",
  library: "/admin/library",
  reports: "/admin/reports",
  settings: "/admin/settings",
};

/* ============================================================
   SMALL INLINE ICONS
   No external icon library required
============================================================ */

const Icon = ({ name, size = 20 }) => {
  const props = {
    width: size,
    height: size,
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: "1.8",
    strokeLinecap: "round",
    strokeLinejoin: "round",
    "aria-hidden": "true",
  };

  const icons = {
    users: (
      <svg {...props}>
        <circle cx="9" cy="8" r="3" />
        <path d="M3.5 20c.5-4 2.3-6 5.5-6s5 2 5.5 6" />
        <circle cx="17.5" cy="9" r="2.3" />
        <path d="M15.7 14.5c3.2-.2 4.9 1.5 5.3 4.5" />
      </svg>
    ),

    student: (
      <svg {...props}>
        <circle cx="12" cy="7" r="3" />
        <path d="M5 21c.5-5 2.8-8 7-8s6.5 3 7 8" />
        <path d="m17 5 4-2v5" />
      </svg>
    ),

    faculty: (
      <svg {...props}>
        <circle cx="8" cy="7" r="3" />
        <path d="M3 20c.5-4.5 2.2-7 5-7s4.5 2.5 5 7" />
        <rect x="14" y="6" width="7" height="9" rx="1" />
      </svg>
    ),

    wallet: (
      <svg {...props}>
        <path d="M4 6h14a2 2 0 0 1 2 2v11H4a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h12" />
        <path d="M15 11h6v5h-6a2.5 2.5 0 0 1 0-5Z" />
      </svg>
    ),

    shield: (
      <svg {...props}>
        <path d="M12 3 20 6v5c0 5-3.3 8.4-8 10-4.7-1.6-8-5-8-10V6l8-3Z" />
        <path d="m9 12 2 2 4-5" />
      </svg>
    ),

    academic: (
      <svg {...props}>
        <path d="m3 8 9-5 9 5-9 5-9-5Z" />
        <path d="M7 11.5V16c3 2.2 7 2.2 10 0v-4.5" />
      </svg>
    ),

    calendar: (
      <svg {...props}>
        <rect x="3" y="5" width="18" height="16" rx="2" />
        <path d="M7 3v4M17 3v4M3 10h18" />
      </svg>
    ),

    attendance: (
      <svg {...props}>
        <rect x="4" y="3" width="16" height="18" rx="2" />
        <path d="M8 2v3M16 2v3M4 8h16" />
        <path d="m8 14 2.2 2.2L16 11" />
      </svg>
    ),

    exam: (
      <svg {...props}>
        <path d="M7 3h8l4 4v14H7V3Z" />
        <path d="M15 3v5h5M10 12h6M10 16h6" />
      </svg>
    ),

    hr: (
      <svg {...props}>
        <rect x="3" y="7" width="18" height="13" rx="2" />
        <path d="M9 7V4h6v3M3 12h18" />
      </svg>
    ),

    report: (
      <svg {...props}>
        <path d="M4 20V10M10 20V4M16 20v-7M22 20H2" />
      </svg>
    ),

    settings: (
      <svg {...props}>
        <circle cx="12" cy="12" r="3" />
        <path d="M19 13.5a7.6 7.6 0 0 0 0-3l2-1.4-2-3.4-2.3 1a8 8 0 0 0-2.6-1.5L13.8 3h-3.6l-.3 2.2a8 8 0 0 0-2.6 1.5l-2.3-1-2 3.4 2 1.4a7.6 7.6 0 0 0 0 3l-2 1.4 2 3.4 2.3-1a8 8 0 0 0 2.6 1.5l.3 2.2h3.6l.3-2.2a8 8 0 0 0 2.6-1.5l2.3 1 2-3.4-2-1.4Z" />
      </svg>
    ),

    arrow: (
      <svg {...props}>
        <path d="M5 12h14M14 7l5 5-5 5" />
      </svg>
    ),

    refresh: (
      <svg {...props}>
        <path d="M20 6v5h-5" />
        <path d="M19 11a7 7 0 1 0 1 4" />
      </svg>
    ),
  };

  return icons[name] || icons.academic;
};

/* ============================================================
   HELPERS
============================================================ */

const getUserRoles = (user) => {
  const roles = [];

  if (user?.role) {
    roles.push(String(user.role).trim().toLowerCase());
  }

  if (Array.isArray(user?.roles)) {
    user.roles.forEach((role) => {
      roles.push(String(role).trim().toLowerCase());
    });
  }

  return [...new Set(roles)];
};

const isActiveUser = (user) => {
  if (user?.status === undefined) {
    return true;
  }

  return String(user.status).toLowerCase() === "active";
};

const formatNumber = (value) =>
  Number(value || 0).toLocaleString();

/* ============================================================
   MAIN
============================================================ */

const AdminDashboard = () => {
  const outlet = useOutlet();
  const dashboardRef = useRef(null);
  const isDashboardHome = !outlet;

  // Match the actual ERP menu edges without changing AdminNavbar or its theme.
  useEffect(() => {
    if (!isDashboardHome || !dashboardRef.current) return;
    const root = dashboardRef.current;
    let menu = null;
    let frame = 0;
    const resizeObserver = typeof ResizeObserver !== "undefined"
      ? new ResizeObserver(() => schedule()) : null;

    function alignToMenu() {
      const originalMenu = document.getElementById("erpAdminNavbar")?.closest(".custom-navbar");
      const isVisible = (element) => element?.getClientRects().length && element.getBoundingClientRect().width > 0;
      const nextMenu = isVisible(originalMenu) ? originalMenu :
        Array.from(document.querySelectorAll(".custom-navbar")).find(isVisible);
      if (nextMenu !== menu) {
        if (menu) resizeObserver?.unobserve(menu);
        menu = nextMenu || null;
        if (menu) resizeObserver?.observe(menu);
      }
      if (!menu) {
        root.style.removeProperty("--erp-dashboard-left");
        root.style.removeProperty("--erp-dashboard-right");
        return;
      }
      const bounds = root.getBoundingClientRect();
      const nav = menu.getBoundingClientRect();
      const left = Math.max(0, nav.left - bounds.left);
      const right = Math.max(0, bounds.right - nav.right);
      if (bounds.width - left - right < 1) return;
      root.style.setProperty("--erp-dashboard-left", `${left}px`);
      root.style.setProperty("--erp-dashboard-right", `${right}px`);
    }
    function schedule() {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(alignToMenu);
    }
    resizeObserver?.observe(root);
    const mutationObserver = typeof MutationObserver !== "undefined"
      ? new MutationObserver(schedule) : null;
    mutationObserver?.observe(document.body, { childList: true, subtree: true });
    window.addEventListener("resize", schedule);
    alignToMenu();
    return () => {
      cancelAnimationFrame(frame);
      resizeObserver?.disconnect();
      mutationObserver?.disconnect();
      window.removeEventListener("resize", schedule);
    };
  }, [isDashboardHome]);

  const [loading, setLoading] = useState(true);

  const [dashboardData, setDashboardData] = useState({
    users: [],
    colleges: [],
    departments: [],
    roles: [],
    paymentVerifications: [],
  });

  const loggedUser = useMemo(() => {
    try {
      const saved = localStorage.getItem("erpUser");
      return saved ? JSON.parse(saved) : null;
    } catch {
      return null;
    }
  }, []);

  const fetchCollection = async (name) => {
    try {
      const snap = await getDocs(
        collection(db, name)
      );

      return snap.docs.map((item) => ({
        id: item.id,
        ...item.data(),
      }));
    } catch (error) {
      console.warn(
        `Unable to load ${name}:`,
        error
      );

      return [];
    }
  };

  const fetchDashboard = async () => {
    try {
      setLoading(true);

      const [
        users,
        colleges,
        departments,
        roles,
        paymentVerifications,
      ] = await Promise.all([
        fetchCollection("users"),
        fetchCollection("colleges"),
        fetchCollection("departments"),
        fetchCollection("role_master"),
        fetchCollection("payment_verifications"),
      ]);

      setDashboardData({
        users,
        colleges,
        departments,
        roles,
        paymentVerifications,
      });
    } catch (error) {
      console.error(
        "Unable to load dashboard:",
        error
      );
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchDashboard();
  }, []);

  const activeUsers =
    dashboardData.users.filter(
      isActiveUser
    );

  const students =
    dashboardData.users.filter(
      (user) =>
        getUserRoles(user).includes(
          "student"
        )
    );

  const faculty =
    dashboardData.users.filter(
      (user) =>
        getUserRoles(user).includes(
          "faculty"
        )
    );

  const activeRoles =
    dashboardData.roles.filter(
      (role) =>
        role.status === undefined ||
        String(role.status)
          .toLowerCase() === "active"
    );

  const pendingPayments =
    dashboardData.paymentVerifications.filter(
      (item) =>
        String(
          item.status || "pending"
        ).toLowerCase() === "pending"
    );

  const currentDate =
    new Date().toLocaleDateString(
      "en-IN",
      {
        day: "2-digit",
        month: "short",
        year: "numeric",
      }
    );

  const stats = [
    {
      title: "Total Users",
      tone: "lavender",
      value: dashboardData.users.length,
      sub: `${activeUsers.length} active`,
      route: ROUTES.users,
      icon: "users",
    },
    {
      title: "Students",
      tone: "blue",
      value: students.length,
      sub: "Registered students",
      route: ROUTES.students,
      icon: "student",
    },
    {
      title: "Faculty",
      tone: "mint",
      value: faculty.length,
      sub: "Faculty members",
      route: ROUTES.faculty,
      icon: "faculty",
    },
    {
      title: "Pending Payments",
      tone: "peach",
      value: pendingPayments.length,
      sub: "Need verification",
      route: ROUTES.accounts,
      icon: "wallet",
    },
  ];

  const shortcuts = [
    {
      title: "Users",
      tone: "lavender",
      route: ROUTES.users,
      icon: "users",
    },
    {
      title: "Permissions",
      tone: "pink",
      route: ROUTES.permissions,
      icon: "shield",
    },
    {
      title: "Academics",
      tone: "blue",
      route: ROUTES.academics,
      icon: "academic",
    },
    {
      title: "Timetable",
      tone: "mint",
      route: ROUTES.timetable,
      icon: "calendar",
    },
    {
      title: "Attendance",
      tone: "aqua",
      route: ROUTES.attendance,
      icon: "attendance",
    },
    {
      title: "Examinations",
      tone: "peach",
      route: ROUTES.examinations,
      icon: "exam",
    },
    {
      title: "Accounts",
      tone: "yellow",
      route: ROUTES.accounts,
      icon: "wallet",
    },
    {
      title: "HR",
      tone: "pink",
      route: ROUTES.hr,
      icon: "hr",
    },
    {
      title: "Reports",
      tone: "blue",
      route: ROUTES.reports,
      icon: "report",
    },
    {
      title: "Settings",
      tone: "lavender",
      route: ROUTES.settings,
      icon: "settings",
    },
  ];

  // Preserve the original route layout exactly. The dashboard home already
  // receives the header/menu from the existing ERP layout. Do not mount a
  // second navbar here or change its placement.
  if (outlet) {
    return (
      <>
        <AdminNavbar />
        {outlet}
      </>
    );
  }

  return (
    <>
        <main ref={dashboardRef} className="simple-admin-dashboard">
        <style>
          {`
            /* Dashboard-only styles: retain the ERP's existing font and theme. */
            .simple-admin-dashboard {
              --erp-purple: #713b91;
              --erp-muted: #71677c;
              --erp-ink: #342c42;
              --erp-dashboard-gutter: 15px;
              width: 100%;
              min-width: 0;
              min-height: calc(100vh - 120px);
              padding: 18px 0 30px;
              background: #f8f7fb;
              color: var(--erp-ink);
              font-family: inherit;
              box-sizing: border-box;
            }
            .simple-admin-dashboard *, .simple-admin-dashboard *::before,
            .simple-admin-dashboard *::after { box-sizing: border-box; }
            .simple-admin-dashboard .simple-admin-container {
              width: auto;
              max-width: none;
              margin-left: var(--erp-dashboard-left, var(--erp-dashboard-gutter));
              margin-right: var(--erp-dashboard-right, var(--erp-dashboard-gutter));
            }
            /* Soft pastel color tokens */
            .simple-admin-dashboard .tone-lavender { --tile: #f0e8fb; --ink: #7042a1; --icon-bg: #e4d6f7; --edge: #e7dcf4; }
            .simple-admin-dashboard .tone-blue { --tile: #eaf2fd; --ink: #375f9d; --icon-bg: #dce9fb; --edge: #dce7f7; }
            .simple-admin-dashboard .tone-mint { --tile: #e9f6ef; --ink: #327454; --icon-bg: #d8eee2; --edge: #d8ecdf; }
            .simple-admin-dashboard .tone-peach { --tile: #fff0e6; --ink: #a35c32; --icon-bg: #fce0cd; --edge: #f5dfd0; }
            .simple-admin-dashboard .tone-pink { --tile: #fbeaf1; --ink: #a14b72; --icon-bg: #f6d9e6; --edge: #f2dce7; }
            .simple-admin-dashboard .tone-yellow { --tile: #fff6dc; --ink: #886622; --icon-bg: #f8e9ba; --edge: #f2e8c9; }
            .simple-admin-dashboard .tone-aqua { --tile: #e7f5f5; --ink: #2c7779; --icon-bg: #d2ebeb; --edge: #d6eaea; }
            /* Welcome panel */
            .simple-admin-dashboard .simple-admin-top {
              display: flex; align-items: center; justify-content: space-between;
              gap: 16px; padding: 20px 22px; min-height: 108px; margin-bottom: 16px;
              background: linear-gradient(110deg, #eee4fa 0%, #f7eefb 58%, #eef0fc 100%);
              border: 1px solid #e8dff3; border-radius: 13px;
            }
            .simple-admin-dashboard .simple-kicker {
              display: block; font-size: 10px; font-weight: 700; letter-spacing: 1px;
              text-transform: uppercase; color: #785398; margin-bottom: 7px;
            }
            .simple-admin-dashboard .simple-admin-top h1 {
              margin: 0 0 5px; font-size: clamp(18px, 2vw, 23px); font-weight: 700;
              line-height: 1.35; color: #473058; overflow-wrap: anywhere;
            }
            .simple-admin-dashboard .simple-admin-top p {
              margin: 0; font-size: 12px; color: #70617f; line-height: 1.5;
            }
            .simple-admin-dashboard .simple-admin-actions {
              display: flex; align-items: flex-end; flex-direction: column; gap: 9px; flex-shrink: 0;
            }
            .simple-admin-dashboard .simple-admin-date {
              display: inline-flex; align-items: center; gap: 6px; font-size: 11px; color: #665175;
            }
            .simple-admin-dashboard .simple-refresh {
              display: inline-flex; align-items: center; justify-content: center; gap: 7px;
              padding: 8px 13px; min-height: 35px; border: 1px solid #e0d2ef;
              border-radius: 8px; background: #fff; color: #713b91;
              font: inherit; font-size: 11px; font-weight: 600; cursor: pointer;
              transition: background .18s ease, border-color .18s ease;
            }
            .simple-admin-dashboard .simple-refresh:hover:not(:disabled) { background: #f9f4ff; border-color: #bda3d8; }
            .simple-admin-dashboard .simple-refresh:disabled { opacity: .65; cursor: wait; }
            /* Overview metrics */
            .simple-admin-dashboard .simple-stat-grid {
              display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 14px; margin-bottom: 16px;
            }
            .simple-admin-dashboard .simple-stat-card {
              position: relative; display: flex; align-items: center; gap: 12px; min-width: 0;
              min-height: 105px; padding: 16px; border: 1px solid var(--edge, #e7dcf4);
              border-radius: 12px; background: var(--tile, #f0e8fb); color: var(--erp-ink) !important;
              text-decoration: none !important; transition: transform .18s ease, box-shadow .18s ease;
            }
            .simple-admin-dashboard .simple-stat-icon, .simple-admin-dashboard .simple-shortcut-icon,
            .simple-admin-dashboard .simple-summary-icon {
              display: inline-flex; align-items: center; justify-content: center; flex: 0 0 auto;
              width: 42px; height: 42px; border-radius: 11px;
              background: var(--icon-bg, #e4d6f7); color: var(--ink, #7042a1);
            }
            .simple-admin-dashboard .simple-stat-copy { flex: 1; min-width: 0; }
            .simple-admin-dashboard .simple-stat-title { font-size: 11px; font-weight: 600; color: var(--ink, #7042a1); line-height: 1.4; }
            .simple-admin-dashboard .simple-stat-value { margin: 3px 0; font-size: clamp(21px, 2.4vw, 28px); font-weight: 700; line-height: 1.15; color: #342c42; overflow-wrap: anywhere; font-variant-numeric: tabular-nums; }
            .simple-admin-dashboard .simple-stat-sub { font-size: 10px; line-height: 1.4; color: #665e70; overflow-wrap: anywhere; }
            .simple-admin-dashboard .simple-tile-arrow { flex-shrink: 0; color: var(--ink, #7042a1); opacity: .75; }
            /* Sections */
            .simple-admin-dashboard .simple-box { margin-bottom: 16px; padding: 17px; border: 1px solid #e9e5ee; border-radius: 13px; background: #fff; }
            .simple-admin-dashboard .simple-box-head { display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 5px 12px; margin-bottom: 14px; }
            .simple-admin-dashboard .simple-box-title { margin: 0; font-size: 14px; font-weight: 700; color: #43364e; line-height: 1.5; }
            .simple-admin-dashboard .simple-box-sub { font-size: 11px; color: var(--erp-muted); }
            /* Quick access: independent pastel tiles, no heavy separators */
            .simple-admin-dashboard .simple-shortcut-grid { display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); gap: 11px; }
            .simple-admin-dashboard .simple-shortcut {
              display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 9px;
              min-width: 0; min-height: 98px; padding: 12px 7px; border: 1px solid var(--edge, #e7dcf4);
              border-radius: 10px; background: var(--tile, #f0e8fb); color: var(--ink, #7042a1) !important;
              text-align: center; text-decoration: none !important; transition: transform .18s ease, box-shadow .18s ease;
            }
            .simple-admin-dashboard .simple-shortcut-icon { width: 38px; height: 38px; border-radius: 10px; }
            .simple-admin-dashboard .simple-shortcut-label { font-size: 11px; font-weight: 600; line-height: 1.4; overflow-wrap: anywhere; }
            .simple-admin-dashboard .simple-stat-card:hover, .simple-admin-dashboard .simple-shortcut:hover { transform: translateY(-2px); box-shadow: 0 5px 14px rgba(70, 45, 95, .09); }
            .simple-admin-dashboard a:focus-visible, .simple-admin-dashboard button:focus-visible { outline: 2px solid #713b91; outline-offset: 3px; }
            /* Snapshot */
            .simple-admin-dashboard .simple-summary { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 11px; }
            .simple-admin-dashboard .simple-summary-item { display: flex; align-items: center; gap: 10px; min-width: 0; padding: 13px; background: var(--tile, #f0e8fb); border: 1px solid var(--edge, #e7dcf4); border-radius: 10px; }
            .simple-admin-dashboard .simple-summary-icon { width: 34px; height: 34px; border-radius: 9px; }
            .simple-admin-dashboard .simple-summary-label { font-size: 11px; font-weight: 500; color: var(--ink, #7042a1); overflow-wrap: anywhere; }
            .simple-admin-dashboard .simple-summary-value { margin-top: 3px; color: #342c42; font-size: 20px; font-weight: 700; line-height: 1.2; font-variant-numeric: tabular-nums; overflow-wrap: anywhere; }
            .simple-admin-dashboard .simple-summary-copy { min-width: 0; }
            .simple-admin-dashboard .simple-loading { margin-bottom: 16px; padding: 12px 15px; background: #f0e8fb; border: 1px solid #e7dcf4; border-radius: 9px; font-size: 12px; color: #7042a1; }
            @media (max-width: 991.98px) {
              .simple-admin-dashboard .simple-stat-grid, .simple-admin-dashboard .simple-summary { grid-template-columns: repeat(2, minmax(0, 1fr)); }
              .simple-admin-dashboard .simple-shortcut-grid { grid-template-columns: repeat(3, minmax(0, 1fr)); }
            }
            @media (max-width: 575.98px) {
              .simple-admin-dashboard { --erp-dashboard-gutter: 10px; padding-top: 12px; }
              .simple-admin-dashboard .simple-admin-top { padding: 15px; flex-wrap: wrap; gap: 12px; }
              .simple-admin-dashboard .simple-admin-actions { width: 100%; flex-direction: row; align-items: center; justify-content: space-between; }
              .simple-admin-dashboard .simple-stat-grid, .simple-admin-dashboard .simple-summary, .simple-admin-dashboard .simple-shortcut-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 9px; }
              .simple-admin-dashboard .simple-stat-card { align-items: flex-start; flex-direction: column; gap: 7px; min-height: 115px; padding: 12px; }
              .simple-admin-dashboard .simple-stat-card .simple-tile-arrow { position: absolute; top: 14px; right: 12px; }
              .simple-admin-dashboard .simple-stat-icon { width: 34px; height: 34px; }
              .simple-admin-dashboard .simple-box { padding: 12px; }
              .simple-admin-dashboard .simple-shortcut { min-height: 89px; }
              .simple-admin-dashboard .simple-summary-item { padding: 10px; gap: 7px; }
              .simple-admin-dashboard .simple-summary-icon { width: 29px; height: 29px; }
            }
            @media (max-width: 340px) {
              .simple-admin-dashboard .simple-summary-item { flex-direction: column; align-items: flex-start; }
            }
            @media (prefers-reduced-motion: reduce) {
              .simple-admin-dashboard *, .simple-admin-dashboard *::before, .simple-admin-dashboard *::after { transition: none !important; }
              .simple-admin-dashboard .simple-stat-card:hover, .simple-admin-dashboard .simple-shortcut:hover { transform: none; }
            }
          `}
        </style>

          <div className="simple-admin-container">

            <section className="simple-admin-top">
              <div>
                <span className="simple-kicker">Administration dashboard</span>
                <h1>
                  Welcome,{" "}
                  {loggedUser?.name ||
                    "Super Admin"}
                </h1>

                <p>
                  Techtroopers ERP Administration
                </p>

              </div>
              <div className="simple-admin-actions">
                <div className="simple-admin-date">
                  <Icon name="calendar" size={14} />
                  {currentDate}
                </div>
              <button
                type="button"
                className="simple-refresh"
                onClick={fetchDashboard}
                disabled={loading}
              >
                <Icon
                  name="refresh"
                  size={14}
                />

                {loading
                  ? "Loading..."
                  : "Refresh"}
              </button>
              </div>
            </section>

            {loading && (
              <div className="simple-loading" role="status">
                Loading dashboard data...
              </div>
            )}

            {!loading && (
              <section className="simple-stat-grid">
                {stats.map((item) => (
                  <NavLink
                    key={item.title}
                    to={item.route}
                    className={`simple-stat-card tone-${item.tone}`}
                  >
                    <div className="simple-stat-icon">
                      <Icon
                        name={item.icon}
                        size={19}
                      />
                    </div>

                    <div className="simple-stat-copy">
                      <div className="simple-stat-title">
                        {item.title}
                      </div>

                      <div className="simple-stat-value">
                        {formatNumber(
                          item.value
                        )}
                      </div>

                      <div className="simple-stat-sub">
                        {item.sub}
                      </div>
                    </div>
                    <span className="simple-tile-arrow"><Icon name="arrow" size={15} /></span>
                  </NavLink>
                ))}
              </section>
            )}

            <section className="simple-box">
              <div className="simple-box-head">
                <h2 className="simple-box-title">
                  Quick Access
                </h2>

                <span className="simple-box-sub">
                  Main ERP modules
                </span>
              </div>

              <div className="simple-shortcut-grid">
                {shortcuts.map((item) => (
                  <NavLink
                    key={item.title}
                    to={item.route}
                    className={`simple-shortcut tone-${item.tone}`}
                  >
                    <span className="simple-shortcut-icon">
                      <Icon
                        name={item.icon}
                        size={19}
                      />
                    </span>

                    <span className="simple-shortcut-label">
                      {item.title}
                    </span>
                  </NavLink>
                ))}
              </div>
            </section>

            {!loading && (
              <section className="simple-box">
                <div className="simple-box-head">
                  <h2 className="simple-box-title">
                    ERP Snapshot
                  </h2>

                  <span className="simple-box-sub">
                    System overview
                  </span>
                </div>

                <div className="simple-summary">
                  <SummaryItem
                    label="Colleges"
                    tone="lavender"
                    icon="academic"
                    value={
                      dashboardData
                        .colleges.length
                    }
                  />

                  <SummaryItem
                    label="Departments"
                    tone="blue"
                    icon="hr"
                    value={
                      dashboardData
                        .departments.length
                    }
                  />

                  <SummaryItem
                    label="Active Roles"
                    tone="pink"
                    icon="shield"
                    value={
                      activeRoles.length
                    }
                  />

                  <SummaryItem
                    label="Active Users"
                    tone="mint"
                    icon="users"
                    value={
                      activeUsers.length
                    }
                  />
                </div>
              </section>
            )}

          </div>
        </main>
    </>
  );
};

const SummaryItem = ({ label, value, tone, icon }) => (
  <div className={`simple-summary-item tone-${tone}`}>
    <span className="simple-summary-icon"><Icon name={icon} size={17} /></span>
    <div className="simple-summary-copy">
      <div className="simple-summary-label">{label}</div>
      <div className="simple-summary-value">{formatNumber(value)}</div>
    </div>
  </div>
);

export default AdminDashboard;
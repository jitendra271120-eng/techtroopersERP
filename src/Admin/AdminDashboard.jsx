import React, { useEffect, useMemo, useState } from "react";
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
      value: dashboardData.users.length,
      sub: `${activeUsers.length} active`,
      route: ROUTES.users,
      icon: "users",
    },
    {
      title: "Students",
      value: students.length,
      sub: "Registered students",
      route: ROUTES.students,
      icon: "student",
    },
    {
      title: "Faculty",
      value: faculty.length,
      sub: "Faculty members",
      route: ROUTES.faculty,
      icon: "faculty",
    },
    {
      title: "Pending Payments",
      value: pendingPayments.length,
      sub: "Need verification",
      route: ROUTES.accounts,
      icon: "wallet",
    },
  ];

  const shortcuts = [
    {
      title: "Users",
      route: ROUTES.users,
      icon: "users",
    },
    {
      title: "Permissions",
      route: ROUTES.permissions,
      icon: "shield",
    },
    {
      title: "Academics",
      route: ROUTES.academics,
      icon: "academic",
    },
    {
      title: "Timetable",
      route: ROUTES.timetable,
      icon: "calendar",
    },
    {
      title: "Attendance",
      route: ROUTES.attendance,
      icon: "attendance",
    },
    {
      title: "Examinations",
      route: ROUTES.examinations,
      icon: "exam",
    },
    {
      title: "Accounts",
      route: ROUTES.accounts,
      icon: "wallet",
    },
    {
      title: "HR",
      route: ROUTES.hr,
      icon: "hr",
    },
    {
      title: "Reports",
      route: ROUTES.reports,
      icon: "report",
    },
    {
      title: "Settings",
      route: ROUTES.settings,
      icon: "settings",
    },
  ];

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

      <style>
        {`
          .simple-admin-dashboard{
            min-height:calc(100vh - 120px);
            background:#f5f2f7;
            padding:18px 0 30px;
          }

          .simple-admin-container{
            width:calc(100% - 40px);
            max-width:1650px;
            margin:0 auto;
          }

          /* TOP */

          .simple-admin-top{
            display:flex;
            align-items:center;
            justify-content:space-between;
            gap:15px;
            min-height:88px;
            padding:18px 20px;
            margin-bottom:14px;
            border-radius:7px;
            background:
              linear-gradient(
                115deg,
                #5d0b83,
                #7a13a3
              );
            color:#fff;
            box-shadow:
              0 6px 16px
              rgba(88,20,109,.13);
          }

          .simple-admin-top h1{
            margin:0 0 4px;
            color:#fff;
            font-size:18px;
            font-weight:700;
          }

          .simple-admin-top p{
            margin:0;
            color:rgba(255,255,255,.72);
            font-size:10px;
          }

          .simple-admin-date{
            margin-top:8px;
            color:#ead6f1;
            font-size:9px;
          }

          .simple-refresh{
            min-width:105px;
            height:34px;
            display:inline-flex;
            align-items:center;
            justify-content:center;
            gap:6px;
            padding:0 12px;
            border:1px solid
              rgba(255,255,255,.25);
            border-radius:5px;
            background:
              rgba(255,255,255,.1);
            color:#fff;
            font-size:9px;
            font-weight:600;
            cursor:pointer;
          }

          .simple-refresh:hover{
            background:
              rgba(255,255,255,.18);
          }

          /* STATS */

          .simple-stat-grid{
            display:grid;
            grid-template-columns:
              repeat(4,minmax(0,1fr));
            gap:12px;
            margin-bottom:14px;
          }

          .simple-stat-card{
            display:flex;
            align-items:center;
            gap:11px;
            min-height:85px;
            padding:13px 14px;
            border:1px solid #e7deeb;
            border-radius:6px;
            background:#fff;
            color:#333 !important;
            text-decoration:none !important;
            transition:.18s ease;
          }

          .simple-stat-card:hover{
            border-color:#cfaedc;
            box-shadow:
              0 5px 13px
              rgba(91,40,108,.07);
          }

          .simple-stat-icon{
            width:38px;
            height:38px;
            min-width:38px;
            display:flex;
            align-items:center;
            justify-content:center;
            border-radius:6px;
            background:#f4e9f8;
            color:#72109a;
          }

          .simple-stat-copy{
            flex:1;
            min-width:0;
          }

          .simple-stat-title{
            color:#817486;
            font-size:8.5px;
            font-weight:700;
            text-transform:uppercase;
            letter-spacing:.35px;
          }

          .simple-stat-value{
            margin:2px 0;
            color:#372d3a;
            font-size:20px;
            font-weight:700;
          }

          .simple-stat-sub{
            color:#9a909c;
            font-size:8.5px;
          }

          /* CONTENT BOX */

          .simple-box{
            overflow:hidden;
            margin-bottom:14px;
            border:1px solid #e7deeb;
            border-radius:7px;
            background:#fff;
          }

          .simple-box-head{
            display:flex;
            align-items:center;
            justify-content:space-between;
            min-height:46px;
            padding:10px 14px;
            border-bottom:1px solid #eee8f1;
            background:#fcfafd;
          }

          .simple-box-title{
            margin:0;
            color:#4a374f;
            font-size:11px;
            font-weight:700;
          }

          .simple-box-sub{
            color:#9a8e9d;
            font-size:8.5px;
          }

          /* SHORTCUTS */

          .simple-shortcut-grid{
            display:grid;
            grid-template-columns:
              repeat(5,minmax(0,1fr));
          }

          .simple-shortcut{
            min-height:102px;
            display:flex;
            flex-direction:column;
            align-items:center;
            justify-content:center;
            gap:7px;
            padding:12px 8px;
            border-right:1px solid #eee8f1;
            border-bottom:1px solid #eee8f1;
            color:#58455f !important;
            text-align:center;
            text-decoration:none !important;
            transition:.15s ease;
          }

          .simple-shortcut:nth-child(5n){
            border-right:0;
          }

          .simple-shortcut:nth-last-child(-n+5){
            border-bottom:0;
          }

          .simple-shortcut:hover{
            background:#faf5fc;
            color:#711099 !important;
          }

          .simple-shortcut-icon{
            width:35px;
            height:35px;
            display:flex;
            align-items:center;
            justify-content:center;
            border-radius:6px;
            background:#f4e9f8;
            color:#74139b;
          }

          .simple-shortcut span:last-child{
            font-size:9px;
            font-weight:600;
          }

          /* SUMMARY */

          .simple-summary{
            display:grid;
            grid-template-columns:
              repeat(4,minmax(0,1fr));
          }

          .simple-summary-item{
            padding:13px 14px;
            border-right:1px solid #eee8f1;
          }

          .simple-summary-item:last-child{
            border-right:0;
          }

          .simple-summary-label{
            color:#968a99;
            font-size:8.5px;
          }

          .simple-summary-value{
            margin-top:3px;
            color:#4a354f;
            font-size:15px;
            font-weight:700;
          }

          .simple-loading{
            margin-bottom:14px;
            padding:10px 12px;
            border:1px solid #e6dceb;
            border-radius:5px;
            background:#fff;
            color:#745f7c;
            font-size:9px;
          }

          @media(max-width:991.98px){
            .simple-stat-grid{
              grid-template-columns:
                repeat(2,minmax(0,1fr));
            }

            .simple-shortcut-grid{
              grid-template-columns:
                repeat(3,minmax(0,1fr));
            }

            .simple-shortcut:nth-child(5n),
            .simple-shortcut:nth-last-child(-n+5){
              border-right:1px solid #eee8f1;
              border-bottom:1px solid #eee8f1;
            }

            .simple-shortcut:nth-child(3n){
              border-right:0;
            }

            .simple-summary{
              grid-template-columns:
                repeat(2,minmax(0,1fr));
            }

            .simple-summary-item:nth-child(2){
              border-right:0;
            }

            .simple-summary-item:nth-child(-n+2){
              border-bottom:
                1px solid #eee8f1;
            }
          }

          @media(max-width:575.98px){
            .simple-admin-container{
              width:calc(100% - 20px);
            }

            .simple-admin-top{
              align-items:flex-start;
              flex-direction:column;
            }

            .simple-stat-grid{
              grid-template-columns:1fr;
            }

            .simple-shortcut-grid{
              grid-template-columns:
                repeat(2,minmax(0,1fr));
            }

            .simple-shortcut:nth-child(3n){
              border-right:
                1px solid #eee8f1;
            }

            .simple-shortcut:nth-child(2n){
              border-right:0;
            }

            .simple-summary{
              grid-template-columns:1fr;
            }

            .simple-summary-item{
              border-right:0;
              border-bottom:
                1px solid #eee8f1;
            }

            .simple-summary-item:last-child{
              border-bottom:0;
            }
          }
        `}
      </style>

      <main className="simple-admin-dashboard">
        <div className="simple-admin-container">

          <section className="simple-admin-top">
            <div>
              <h1>
                Welcome,{" "}
                {loggedUser?.name ||
                  "Super Admin"}
              </h1>

              <p>
                Techtroopers ERP Administration
              </p>

              <div className="simple-admin-date">
                {currentDate}
              </div>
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
          </section>

          {loading && (
            <div className="simple-loading">
              Loading dashboard data...
            </div>
          )}

          {!loading && (
            <section className="simple-stat-grid">
              {stats.map((item) => (
                <NavLink
                  key={item.title}
                  to={item.route}
                  className="simple-stat-card"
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
                  className="simple-shortcut"
                >
                  <span className="simple-shortcut-icon">
                    <Icon
                      name={item.icon}
                      size={19}
                    />
                  </span>

                  <span>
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
                  value={
                    dashboardData
                      .colleges.length
                  }
                />

                <SummaryItem
                  label="Departments"
                  value={
                    dashboardData
                      .departments.length
                  }
                />

                <SummaryItem
                  label="Active Roles"
                  value={
                    activeRoles.length
                  }
                />

                <SummaryItem
                  label="Active Users"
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

const SummaryItem = ({
  label,
  value,
}) => (
  <div className="simple-summary-item">
    <div className="simple-summary-label">
      {label}
    </div>

    <div className="simple-summary-value">
      {formatNumber(value)}
    </div>
  </div>
);

export default AdminDashboard;
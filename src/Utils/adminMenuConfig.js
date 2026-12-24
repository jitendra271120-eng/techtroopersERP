/* ============================================================
   adminMenuConfig.jsx

   CENTRAL MENU / ROLE PERMISSION HELPERS

   Firestore role document:

   role_page_permissions/{roleValue}
   {
     roleValue: "faculty",
     roleLabel: "Faculty",
     dashboardName: "Dashboard",
     dashboardUrl: "/faculty",
     dashboard: {
       menuName: "Dashboard",
       pageUrl: "/faculty",
       permissions: {
         view: true,
         add: false,
         edit: false,
         delete: false,
         print: false,
         import: false,
         export: false,
         approve: false,
         reject: false,
         download: false
       }
     },
     menus: [
       {
         menuId: "...",
         masterMenuName: "Faculty",
         menuOrder: 1,
         subMenus: [
           {
             subMenuId: "...",
             subMenuName: "My Subject",
             pageUrl: "/facultySubject",
             subMenuOrder: 1,
             permissions: {
               view: true,
               add: false,
               edit: true,
               delete: false,
               print: true,
               import: false,
               export: false,
               approve: false,
               reject: false,
               download: false
             }
           }
         ]
       }
     ],
     pages: [] // flattened copy, kept for easy route checks/backward compatibility
   }
============================================================ */

export const SUPER_ADMIN_ROLE = "superAdmin";

export const PERMISSION_ACTIONS = [
  "view",
  "add",
  "edit",
  "delete",
  "print",
  "import",
  "export",
  "approve",
  "reject",
  "download",
];

export const FULL_PERMISSIONS = {
  view: true,
  add: true,
  edit: true,
  delete: true,
  print: true,
  import: true,
  export: true,
  approve: true,
  reject: true,
  download: true,
};

export const EMPTY_PERMISSIONS = {
  view: false,
  add: false,
  edit: false,
  delete: false,
  print: false,
  import: false,
  export: false,
  approve: false,
  reject: false,
  download: false,
};

/* ============================================================
   NORMALIZERS
============================================================ */

export const normalizeRole = (value = "") =>
  String(value || "")
    .trim()
    .toLowerCase()
    .replace(/[\s_-]/g, "");

export const isSuperAdminRole = (role) =>
  normalizeRole(role) === "superadmin";

/*
 * Firestore role_page_permissions document IDs should use the role
 * value, not the display label. This helper is useful in App/Navbar.
 *
 * Examples:
 * "Faculty"     -> "faculty"
 * "faculty"     -> "faculty"
 * "Super Admin" -> "superadmin"
 * "superAdmin"  -> "superadmin"
 */
export const getPermissionRoleKey = (role = "") =>
  normalizeRole(role);

export const normalizeMenuPath = (value = "") => {
  if (!value) return "";

  let path = String(value).trim();
  if (!path) return "";

  try {
    if (path.startsWith("http://") || path.startsWith("https://")) {
      path = new URL(path).pathname;
    }
  } catch (error) {
    console.error("Invalid ERP URL:", error);
  }

  if (path.includes("?")) path = path.split("?")[0];
  if (path.includes("#")) path = path.split("#")[0];
  if (!path.startsWith("/")) path = `/${path}`;

  path = path.replace(/\/{2,}/g, "/");

  if (path.length > 1) {
    path = path.replace(/\/+$/, "");
  }

  return path;
};

export const humanizePath = (value = "") => {
  const path = normalizeMenuPath(value);
  if (!path || path === "/") return "Page";

  let text = path.split("/").filter(Boolean).pop() || "Page";
  text = text.replace(/([a-z])([A-Z])/g, "$1 $2");
  text = text.replace(/[-_]/g, " ");

  return text.replace(/\b\w/g, (letter) => letter.toUpperCase());
};

export const normalizePermissions = (source = {}) => {
  const result = { ...EMPTY_PERMISSIONS };

  PERMISSION_ACTIONS.forEach((action) => {
    result[action] = source?.[action] === true;
  });

  return result;
};

/* ============================================================
   SUPER ADMIN MASTER MENU

   This is the complete static ERP catalogue. Super Admin always
   sees this menu. Other roles NEVER use these arrays directly;
   they use role_page_permissions/{roleValue}.
============================================================ */

export const SUPER_ADMIN_MENU = [
  {
    label: "Dashboard",
    path: "/superAdmin",
    hasSubmenu: false,
  },
  {
    label: "Admins Hub",
    hasSubmenu: true,
    children: [
      { label: "Register Admins", path: "/adminRegisterUser" },
      { label: "View All Admins", path: "/adminViewUsers" },
      // { label: "Admin Users", path: "/adminUsers" },
      // { label: "Role Engine", path: "/addRoleEngine" },
      // { label: "Menu Controls", path: "/adminMenuControls" },
    ],
  },
  {
    label: "Register",
    hasSubmenu: true,
    children: [
      { label: "College", path: "/addCollege" },
      { label: "Departments", path: "/addDepartments" },
      { label: "Add Branch", path: "/addBranch" },
      { label: "Faculty Mapping", path: "/adminFacultyBranchMapping" },
    ],
  },
  {
    label: "Student Hub",
    hasSubmenu: true,
    children: [
      { label: "Register Students", path: "/adminRegisterStudents" },
      { label: "Add Fees / Dues / Facilities", path: "/addAmount" },
      { label: "Semester Mapping", path: "/adminSemesterMapping" },
      { label: "Pay Fee / Due", path: "/studentPayment" },
      { label: "Job / Internship", path: "/studentJobs" },
      { label: "Student Attendance Report", path: "/studentAttendanceReport" },
      { label: "Student Notes", path: "/studentNotes" },
    ],
  },
  {
    label: "Subject Hub",
    hasSubmenu: true,
    children: [
      { label: "Subject Creation", path: "/adminSubjectCreation" },
      { label: "Time Table Structure", path: "/adminTimeTableStructure" },
      { label: "Subject Mapping (Faculty)", path: "/adminSubjectMappingFac" },
      { label: "Time Table Creation", path: "/adminTimeTableCreation" },
      { label: "Subject Mapping (Student)", path: "/adminSubjectMappingStud" },
    ],
  },
  {
    label: "Examination",
    hasSubmenu: true,
    children: [
      { label: "Instructions Setup", path: "/addInstructions" },
      { label: "Marking System", path: "/addMarking" },
      { label: "Exam Schedule", path: "/addExamSchedule" },
      { label: "Exam Paper Creation", path: "/adminExamCreation" },
      { label: "View Exam Papers", path: "/adminExamView" },
      { label: "Attendance & Marks", path: "/adminExamAttendance" },
      { label: "View Exam Marks", path: "/viewExamMarks" },
      { label: "Result & Search Student", path: "/adminResultStudent" },
      { label: "CO / PO Attainment", path: "/adminCOPO" },
    ],
  },
  {
    label: "Faculty",
    hasSubmenu: true,
    children: [
      { label: "My Subject", path: "/facultySubject" },
      { label: "Faculty Timetable", path: "/facultyTimetable" },
      { label: "Mark Attendance", path: "/markAttendance" },
      { label: "Student Attendance", path: "/studentAttendance" },
      { label: "Leave Apply", path: "/leaveApply" },
      { label: "Leave Forward Panel", path: "/leaveForwardPanel" },
    ],
  },
  {
    label: "HR",
    hasSubmenu: true,
    children: [
      { label: "Attendance / Shift", path: "/hrAttendance" },
      { label: "Payroll Engine", path: "/payrollEngine" },
      { label: "Performance Record", path: "/performanceRecord" },
      { label: "Document Management", path: "/documentManagement" },
      { label: "Leave Creation", path: "/adminLeaveCredit" },
      { label: "Leave Credit To Faculty", path: "/adminFacultyLeaveCredit" },
      { label: "Leave Status", path: "/leaveStatus" },
      { label: "Track Leave", path: "/trackLeave" },
    ],
  },
  {
    label: "CO-PO",
    hasSubmenu: true,
    children: [
      { label: "CO PO Attainment Dashboard", path: "/coPoAttainmentDashboard" },
      { label: "Course Outcome Manager", path: "/courseOutcomeManager" },
      { label: "Program Outcome Manager", path: "/programOutcomeManager" },
      { label: "CO PO Mapping", path: "/coPoMapping" },
      { label: "CO Attainment Config", path: "/coAttainmentConfig" },
      { label: "CO Attainment Calculation", path: "/coAttainmentCalculation" },
    ],
  },
  {
    label: "Hostel",
    hasSubmenu: true,
    children: [
      { label: "Hostel Dashboard", path: "/hostelDashboard" },
      { label: "Hostel Manager", path: "/hostelMaster" },
      { label: "Room Management", path: "/roomManagement" },
      { label: "Hostel Allocation", path: "/hostelAllocation" },
      { label: "Outpass / Leave", path: "/hostelOutpass" },
      { label: "Complaints Management", path: "/hostelComplaint" },
      { label: "Visitor Entry", path: "/hostelVisitor" },
      { label: "Hostel Attendance", path: "/hostelAttendance" },
      { label: "Mess Management", path: "/messManagement" },
      { label: "Reports", path: "/hostelReport" },
    ],
  },
  {
    label: "Transport",
    hasSubmenu: true,
    children: [
      { label: "Vehicle Management", path: "/vehicleManagement" },
      { label: "Transport Allotment", path: "/transportAllotment" },
      { label: "Driver Management", path: "/driverManagement" },
      { label: "Transport Fees", path: "/transportFees" },
      { label: "Maintenance", path: "/maintanance" },
      { label: "Fuel Management", path: "/fuelManagement" },
      { label: "Assign Vehicle(Events)", path: "/assignVehicle" },
    ],
  },
  {
    label: "IQAC",
    hasSubmenu: true,
    children: [
      { label: "IQAC Dashboard", path: "/iqacdashboard" },
      { label: "NAAC Criteria Manager", path: "/naacCriteriaManager" },
      { label: "IQAC Meeting Manager", path: "/iqacMeetingManager" },
      { label: "IQAC Action Plan Tracker", path: "/iqacActionPlanTracker" },
      { label: "AQAR Management", path: "/aqarManagement" },
      { label: "SSR Data Manager", path: "/ssrDataManager" },
    ],
  },
  // {
  //   label: "AI & Communication",
  //   hasSubmenu: true,
  //   children: [
  //     { label: "AI Question Paper Generator", path: "/aiQuestionPaperGenerator" },
  //     { label: "Communication Login", path: "/CommunicationLogin" },
  //     { label: "Communication Home", path: "/communication/home" },
  //     { label: "Show Notification", path: "/showNotification" },
  //   ],
  // },
  {
    label: "Events",
    hasSubmenu: true,
    children: [
      { label: "Create Event", path: "/createEvents" },
      { label: "View Applications", path: "/viewApplications" }
    ],
  },
  {
    label: "Student Menu",
    hasSubmenu: true,
    children: [
      { label: "Dashboard", path: "/student" },
      { label: "Attendance", path: "/studentAttendanceInd" },
      { label: "Timetable", path: "/studentTimetableInd" },
      { label: "Assignment/Notes", path: "/studentAssignmentInd" },
      { label: "Result", path: "/studentResultInd" },
      { label: "Fee/Due/Fine", path: "/studentPaymentInd" },
    ],
  },
  {
    label: "Admin",
    hasSubmenu: true,
    children: [
      { label: "Role Master Manager", path: "/adminRoles" },
      { label: "Attendance Fine Rules", path: "/adminAttendanceRules" },
      { label: "Allow Back Date", path: "/adminBackDateRules" },
      { label: "Notification Center", path: "/adminNotification" },
      { label: "Permission Manager", path: "/adminPermissionManager" },
    ],
  },
];

/* Keep this export so old imports continue to compile. */
export const adminMenuConfig = {
  superAdmin: SUPER_ADMIN_MENU,
};

/* ============================================================
   MASTER MENU HELPERS
============================================================ */

const cloneMenu = (menu = []) =>
  menu.map((item) => ({
    ...item,
    children: Array.isArray(item.children)
      ? cloneMenu(item.children)
      : item.children,
  }));

export const flattenMenu = (menu = SUPER_ADMIN_MENU) => {
  const rows = [];

  menu.forEach((item) => {
    if (item.path) {
      rows.push({
        groupName: "",
        menuName: item.label,
        path: normalizeMenuPath(item.path),
      });
    }

    (item.children || []).forEach((child) => {
      if (!child.path) return;

      rows.push({
        groupName: item.label,
        menuName: child.label,
        path: normalizeMenuPath(child.path),
      });
    });
  });

  return rows;
};

export const getAllERPUrls = () => {
  const unique = new Map();

  flattenMenu(SUPER_ADMIN_MENU).forEach((row) => {
    if (!unique.has(row.path)) unique.set(row.path, row);
  });

  return Array.from(unique.values());
};

export const getStaticPageMeta = (path) => {
  const normalized = normalizeMenuPath(path);
  return (
    getAllERPUrls().find(
      (item) => item.path.toLowerCase() === normalized.toLowerCase()
    ) || null
  );
};

/* ============================================================
   DEFAULT DASHBOARD SUGGESTION
   Used by AdminPermissionManager only as an initial suggestion.
============================================================ */

export const suggestDashboardUrl = (role) => {
  const normalized = normalizeRole(role);

  const map = {
    superadmin: "/superAdmin",
    admin: "/admin",
    faculty: "/faculty",
    student: "/student",
    hod: "/hod",
    hr: "/hr",
    academicadmin: "/academic",
    academic: "/academic",
    chairman: "/chairman",
    warden: "/warden",
    hostel: "/hostel",
    director: "/director",
  };

  return map[normalized] || "";
};

/* ============================================================
   ROUTE MATCHING
============================================================ */

export const pathMatches = (configuredPath, actualPath) => {
  const configured = normalizeMenuPath(configuredPath).toLowerCase();
  const actual = normalizeMenuPath(actualPath).toLowerCase();

  if (!configured || !actual) return false;
  if (configured === actual) return true;

  if (configured.endsWith("/*")) {
    const base = configured.slice(0, -2);
    return actual === base || actual.startsWith(`${base}/`);
  }

  const configuredParts = configured.split("/").filter(Boolean);
  const actualParts = actual.split("/").filter(Boolean);

  if (configuredParts.length !== actualParts.length) return false;

  return configuredParts.every((part, index) => {
    if (part === "*" || part.startsWith(":")) return true;
    return part === actualParts[index];
  });
};

/* ============================================================
   PERMISSION DOCUMENT NORMALIZER

   Supports:
   - dashboard / dashboardUrl created by AdminPermissionManager
   - new menus/subMenus structure
   - old pages[] structure

   IMPORTANT:
   The dashboard is ALWAYS inserted into normalized.pages with
   view=true. Therefore the landing page is treated exactly like
   every other permitted route by App.jsx / ProtectedRoute.
============================================================ */

export const normalizePermissionDocument = (source = {}) => {
  const dashboardUrl = normalizeMenuPath(
    source?.dashboardUrl ||
      source?.dashboard?.pageUrl ||
      source?.dashboard?.path ||
      ""
  );

  const dashboardName = String(
    source?.dashboardName ||
      source?.dashboard?.menuName ||
      source?.dashboard?.label ||
      "Dashboard"
  ).trim() || "Dashboard";

  const sourceDashboardPermissions = normalizePermissions(
    source?.dashboard?.permissions || {}
  );

  /*
   * A configured landing page must always be viewable for that role.
   * Other action permissions remain exactly as saved.
   */
  const dashboardPermissions = dashboardUrl
    ? {
        ...sourceDashboardPermissions,
        view: true,
      }
    : {
        ...sourceDashboardPermissions,
      };

  let menus = [];

  /* ==========================================================
     NEW MASTER MENU -> SUB MENU STRUCTURE
  ========================================================== */

  if (Array.isArray(source?.menus) && source.menus.length > 0) {
    menus = source.menus
      .map((menu, menuIndex) => ({
        menuId: menu.menuId || `menu_${menuIndex + 1}`,

        masterMenuName: String(
          menu.masterMenuName ||
            menu.menuName ||
            menu.groupName ||
            ""
        ).trim(),

        menuOrder: Number(
          menu.menuOrder ||
            menuIndex + 1
        ),

        subMenus: (
          Array.isArray(menu.subMenus)
            ? menu.subMenus
            : []
        )
          .map((sub, subIndex) => ({
            subMenuId:
              sub.subMenuId ||
              `submenu_${menuIndex + 1}_${subIndex + 1}`,

            subMenuName: String(
              sub.subMenuName ||
                sub.menuName ||
                sub.pageName ||
                sub.pageLabel ||
                sub.label ||
                humanizePath(
                  sub.pageUrl ||
                    sub.path ||
                    sub.url
                )
            ).trim(),

            pageUrl: normalizeMenuPath(
              sub.pageUrl ||
                sub.path ||
                sub.url ||
                ""
            ),

            subMenuOrder: Number(
              sub.subMenuOrder ||
                sub.menuOrder ||
                subIndex + 1
            ),

            permissions: normalizePermissions(
              sub.permissions ||
                sub.actions ||
                {}
            ),
          }))
          .filter((sub) => sub.pageUrl),
      }))
      .filter(
        (menu) =>
          menu.masterMenuName ||
          menu.subMenus.length > 0
      );
  }

  /* ==========================================================
     OLD pages[] ONLY STRUCTURE

     We use this to rebuild menu groups only when menus[] is absent.
     Dashboard entries are excluded from menu groups because the
     dashboard is rendered separately as the first navbar item.
  ========================================================== */

  else if (Array.isArray(source?.pages)) {
    const groups = new Map();

    source.pages.forEach((page, pageIndex) => {
      const pageUrl = normalizeMenuPath(
        page.pageUrl ||
          page.path ||
          page.url ||
          ""
      );

      if (!pageUrl) return;

      const isDashboard =
        page.isDashboard === true ||
        (
          dashboardUrl &&
          pathMatches(pageUrl, dashboardUrl)
        );

      if (isDashboard) {
        return;
      }

      const staticMeta =
        getStaticPageMeta(pageUrl);

      const masterMenuName = String(
        page.masterMenuName ||
          page.groupName ||
          page.menuGroup ||
          staticMeta?.groupName ||
          "General"
      ).trim();

      const subMenuName = String(
        page.subMenuName ||
          page.menuName ||
          page.pageName ||
          page.pageLabel ||
          page.label ||
          staticMeta?.menuName ||
          humanizePath(pageUrl)
      ).trim();

      const groupKey =
        masterMenuName.toLowerCase();

      if (!groups.has(groupKey)) {
        groups.set(groupKey, {
          menuId:
            `legacy_menu_${groups.size + 1}`,

          masterMenuName,

          menuOrder: Number(
            page.menuOrder ||
              groups.size + 1
          ),

          subMenus: [],
        });
      }

      groups.get(groupKey).subMenus.push({
        subMenuId:
          `legacy_sub_${pageIndex + 1}`,

        subMenuName,

        pageUrl,

        subMenuOrder: Number(
          page.subMenuOrder ||
            pageIndex + 1
        ),

        permissions: normalizePermissions(
          page.permissions ||
            page.actions ||
            {}
        ),
      });
    });

    menus =
      Array.from(
        groups.values()
      );
  }

  /* ==========================================================
     ORDER MENUS
  ========================================================== */

  menus = menus
    .sort(
      (a, b) =>
        a.menuOrder -
        b.menuOrder
    )
    .map((menu) => ({
      ...menu,

      subMenus:
        [...menu.subMenus]
          .sort(
            (a, b) =>
              a.subMenuOrder -
              b.subMenuOrder
          ),
    }));

  /* ==========================================================
     FLATTEN ALL MENU PAGES
  ========================================================== */

  const pages = [];

  menus.forEach((menu) => {
    menu.subMenus.forEach((sub) => {
      pages.push({
        masterMenuName:
          menu.masterMenuName,

        subMenuName:
          sub.subMenuName,

        pageUrl:
          sub.pageUrl,

        menuOrder:
          menu.menuOrder,

        subMenuOrder:
          sub.subMenuOrder,

        permissions:
          normalizePermissions(
            sub.permissions
          ),

        isDashboard:
          false,
      });
    });
  });

  /* ==========================================================
     MERGE SAVED pages[]

     Do this EVEN WHEN menus[] EXISTS.

     This is the important fix. Previously, whenever menus[] existed,
     source.pages was ignored. Because AdminPermissionManager stores
     the default dashboard inside pages[], the landing page could
     disappear from normalized.pages and App.jsx could reject it.
  ========================================================== */

  if (Array.isArray(source?.pages)) {
    source.pages.forEach(
      (page, pageIndex) => {
        const pageUrl =
          normalizeMenuPath(
            page.pageUrl ||
              page.path ||
              page.url ||
              ""
          );

        if (!pageUrl) {
          return;
        }

        const sourceIsDashboard =
          page.isDashboard === true ||
          (
            dashboardUrl &&
            pathMatches(
              pageUrl,
              dashboardUrl
            )
          );

        const existingIndex =
          pages.findIndex(
            (item) =>
              pathMatches(
                item.pageUrl,
                pageUrl
              )
          );

        const permissions =
          normalizePermissions(
            page.permissions ||
              page.actions ||
              {}
          );

        if (sourceIsDashboard) {
          permissions.view = true;
        }

        const normalizedPage = {
          masterMenuName: String(
            page.masterMenuName ||
              page.groupName ||
              page.menuGroup ||
              ""
          ).trim(),

          subMenuName: String(
            page.subMenuName ||
              page.menuName ||
              page.pageName ||
              page.pageLabel ||
              page.label ||
              (
                sourceIsDashboard
                  ? dashboardName
                  : humanizePath(
                      pageUrl
                    )
              )
          ).trim(),

          pageUrl,

          menuOrder: Number(
            page.menuOrder ||
              pageIndex + 1
          ),

          subMenuOrder: Number(
            page.subMenuOrder ||
              pageIndex + 1
          ),

          permissions,

          isDashboard:
            sourceIsDashboard,
        };

        if (existingIndex >= 0) {
          pages[
            existingIndex
          ] = {
            ...pages[
              existingIndex
            ],

            ...normalizedPage,

            /*
             * Preserve any true permission already available
             * in either representation.
             */
            permissions:
              PERMISSION_ACTIONS.reduce(
                (
                  result,
                  action
                ) => {

                  result[action] =
                    pages[
                      existingIndex
                    ].permissions?.[
                      action
                    ] === true ||
                    normalizedPage
                      .permissions?.[
                      action
                    ] === true;

                  return result;
                },
                {}
              ),
          };
        } else {
          pages.push(
            normalizedPage
          );
        }
      }
    );
  }

  /* ==========================================================
     GUARANTEE DEFAULT DASHBOARD PAGE

     Even if older Firestore data has only dashboardUrl and does
     not yet have the new dashboard/pages entry, route access works.
  ========================================================== */

  let dashboardPage = null;

  if (dashboardUrl) {
    const existingDashboardIndex =
      pages.findIndex(
        (page) =>
          pathMatches(
            page.pageUrl,
            dashboardUrl
          )
      );

    if (
      existingDashboardIndex >= 0
    ) {
      pages[
        existingDashboardIndex
      ] = {
        ...pages[
          existingDashboardIndex
        ],

        isDashboard:
          true,

        subMenuName:
          dashboardName,

        permissions: {
          ...normalizePermissions(
            pages[
              existingDashboardIndex
            ].permissions
          ),

          ...dashboardPermissions,

          view:
            true,
        },
      };

      dashboardPage =
        pages[
          existingDashboardIndex
        ];
    } else {
      dashboardPage = {
        masterMenuName:
          "",

        subMenuName:
          dashboardName,

        menuName:
          dashboardName,

        pageUrl:
          dashboardUrl,

        menuOrder:
          0,

        subMenuOrder:
          0,

        isDashboard:
          true,

        permissions: {
          ...dashboardPermissions,
          view: true,
        },
      };

      pages.unshift(
        dashboardPage
      );
    }
  }

  /* ==========================================================
     REMOVE DUPLICATE URLS

     First occurrence wins after the dashboard merge above.
  ========================================================== */

  const uniquePages = [];
  const usedPaths = new Set();

  pages.forEach((page) => {
    const key =
      normalizeMenuPath(
        page.pageUrl
      ).toLowerCase();

    if (
      !key ||
      usedPaths.has(key)
    ) {
      return;
    }

    usedPaths.add(key);

    uniquePages.push(
      page
    );
  });

  return {
    ...source,

    dashboardName,

    dashboardUrl,

    dashboard: dashboardUrl
      ? {
          ...(source?.dashboard || {}),

          menuName:
            dashboardName,

          pageUrl:
            dashboardUrl,

          permissions: {
            ...dashboardPermissions,
            view: true,
          },
        }
      : null,

    menus,

    pages:
      uniquePages,
  };
};

/* ============================================================
   BUILD MENU FOR CURRENT ROLE
============================================================ */

export const buildRoleMenu = ({ role, permissionDoc = null } = {}) => {
  if (isSuperAdminRole(role)) {
    return cloneMenu(SUPER_ADMIN_MENU);
  }

  if (!permissionDoc) return [];

  const normalized = normalizePermissionDocument(permissionDoc);
  const result = [];

  if (normalized.dashboardUrl) {
    result.push({
      label:
        normalized.dashboardName ||
        "Dashboard",

      path:
        normalized.dashboardUrl,

      hasSubmenu:
        false,

      systemDashboard:
        true,
    });
  }

  normalized.menus.forEach((menu) => {
    const children = menu.subMenus
      .filter((sub) => sub.permissions?.view === true)
      .map((sub) => ({
        label: sub.subMenuName,
        path: sub.pageUrl,
        hasSubmenu: false,
      }));

    if (children.length > 0) {
      result.push({
        label: menu.masterMenuName,
        hasSubmenu: true,
        children,
      });
    }
  });

  return result;
};

export const getMenuPaths = (menu = []) => {
  const result = [];

  menu.forEach((item) => {
    if (item.path) result.push(normalizeMenuPath(item.path));

    (item.children || []).forEach((child) => {
      if (child.path) result.push(normalizeMenuPath(child.path));
    });
  });

  return [...new Set(result.filter(Boolean))];
};

export const getFirstMenuPath = (menu = []) => {
  for (const item of menu) {
    if (item.path) return normalizeMenuPath(item.path);

    const child = (item.children || []).find((row) => row.path);
    if (child) return normalizeMenuPath(child.path);
  }

  return "/";
};

/* ============================================================
   DASHBOARD / PAGE PERMISSION HELPERS
============================================================ */

export const getDashboardUrl = (
  role,
  permissionDoc = null
) => {
  if (
    isSuperAdminRole(
      role
    )
  ) {
    return "/superAdmin";
  }

  if (!permissionDoc) {
    return "";
  }

  const normalized =
    normalizePermissionDocument(
      permissionDoc
    );

  if (
    normalized.dashboardUrl
  ) {
    return (
      normalized.dashboardUrl
    );
  }

  const firstAllowed =
    normalized.pages.find(
      (page) =>
        page.permissions?.view ===
        true
    );

  return (
    firstAllowed?.pageUrl ||
    ""
  );
};


export const getDashboardPermission = (
  role,
  permissionDoc = null
) => {
  if (
    isSuperAdminRole(
      role
    )
  ) {
    return {
      ...FULL_PERMISSIONS,
    };
  }

  if (!permissionDoc) {
    return {
      ...EMPTY_PERMISSIONS,
    };
  }

  const normalized =
    normalizePermissionDocument(
      permissionDoc
    );

  if (
    !normalized.dashboardUrl
  ) {
    return {
      ...EMPTY_PERMISSIONS,
    };
  }

  const dashboardPage =
    normalized.pages.find(
      (page) =>
        page.isDashboard ===
          true ||
        pathMatches(
          page.pageUrl,
          normalized.dashboardUrl
        )
    );

  return {
    ...EMPTY_PERMISSIONS,

    ...normalizePermissions(
      dashboardPage
        ?.permissions ||
      normalized.dashboard
        ?.permissions ||
      {}
    ),

    /*
     * The configured landing page is always
     * viewable by the selected role.
     */
    view:
      true,
  };
};


export const findPagePermission = (
  permissionDoc,
  requestedPath
) => {
  if (!permissionDoc) {
    return null;
  }

  const normalized =
    normalizePermissionDocument(
      permissionDoc
    );

  return (
    normalized.pages.find(
      (page) =>
        pathMatches(
          page.pageUrl,
          requestedPath
        )
    ) ||
    null
  );
};


export const hasPagePermission = ({
  role,
  permissionDoc = null,
  path,
  action = "view",
} = {}) => {

  /* ==========================================================
     SUPER ADMIN BYPASS
  ========================================================== */

  if (
    isSuperAdminRole(
      role
    )
  ) {
    return true;
  }

  if (!permissionDoc) {
    return false;
  }

  const normalizedPath =
    normalizeMenuPath(
      path
    );

  if (!normalizedPath) {
    return false;
  }

  const normalized =
    normalizePermissionDocument(
      permissionDoc
    );

  /* ==========================================================
     DEFAULT DASHBOARD

     The URL chosen in AdminPermissionManager is automatically
     allowed for View.
  ========================================================== */

  if (
    normalized.dashboardUrl &&
    pathMatches(
      normalized.dashboardUrl,
      normalizedPath
    )
  ) {

    if (
      action === "view"
    ) {
      return true;
    }

    const dashboardPermission =
      getDashboardPermission(
        role,
        normalized
      );

    return (
      dashboardPermission?.[
        action
      ] === true
    );
  }

  /* ==========================================================
     NORMAL PAGE
  ========================================================== */

  const page =
    normalized.pages.find(
      (item) =>
        pathMatches(
          item.pageUrl,
          normalizedPath
        )
    );

  if (!page) {
    return false;
  }

  return (
    page.permissions?.[
      action
    ] === true
  );
};


export const canRoleAccessPath = ({
  role,
  permissionDoc = null,
  path,
} = {}) => {

  return hasPagePermission({
    role,
    permissionDoc,
    path,
    action:
      "view",
  });
};


export const getCurrentPagePermission = (
  role,
  permissionDoc = null,
  path = ""
) => {

  if (
    isSuperAdminRole(
      role
    )
  ) {
    return {
      ...FULL_PERMISSIONS,
    };
  }

  if (!permissionDoc) {
    return {
      ...EMPTY_PERMISSIONS,
    };
  }

  const normalized =
    normalizePermissionDocument(
      permissionDoc
    );

  if (
    normalized.dashboardUrl &&
    pathMatches(
      normalized.dashboardUrl,
      path
    )
  ) {
    return getDashboardPermission(
      role,
      normalized
    );
  }

  const page =
    normalized.pages.find(
      (item) =>
        pathMatches(
          item.pageUrl,
          path
        )
    );

  return page
    ? normalizePermissions(
        page.permissions
      )
    : {
        ...EMPTY_PERMISSIONS,
      };
};

/* ============================================================
   USER ROLE HELPERS
============================================================ */

const getRawRoleValue = (rawRole) => {
  if (!rawRole) return "";

  if (typeof rawRole === "string") return rawRole.trim();

  return String(
    rawRole.value ||
      rawRole.role ||
      rawRole.roleId ||
      rawRole.id ||
      rawRole.label ||
      rawRole.name ||
      rawRole.roleName ||
      ""
  ).trim();
};

const findRoleMaster = (rawRole, roleMaster = []) => {
  const rawValue = getRawRoleValue(rawRole);
  const normalized = normalizeRole(rawValue);

  if (!normalized) return null;

  return (
    roleMaster.find((role) =>
      [role.id, role.value, role.label, role.name, role.roleName]
        .filter(Boolean)
        .some((candidate) => normalizeRole(candidate) === normalized)
    ) || null
  );
};

export const extractAssignedRoles = (userData = {}, roleMaster = []) => {
  const rawRoles = [];

  if (Array.isArray(userData?.roles)) rawRoles.push(...userData.roles);

  [
    userData?.role,
    userData?.roleValue,
    userData?.userRole,
    userData?.roleKey,
    userData?.roleName,
    userData?.roleId,
    userData?.primaryRole,
  ]
    .filter(Boolean)
    .forEach((role) => rawRoles.push(role));

  const result = [];

  rawRoles.forEach((rawRole) => {
    const master = findRoleMaster(rawRole, roleMaster);
    const rawValue = getRawRoleValue(rawRole);

    const value = String(
      master?.value ||
      master?.roleValue ||
      rawValue ||
      ""
    ).trim();
    if (!value) return;

    if (
      result.some(
        (item) => normalizeRole(item.value) === normalizeRole(value)
      )
    ) {
      return;
    }

    result.push({
      id: master?.id || "",
      value,
      label:
        master?.label ||
        master?.name ||
        master?.roleName ||
        (typeof rawRole === "object"
          ? rawRole.label || rawRole.name || value
          : humanizePath(`/${value}`)),
    });
  });

  return result;
};

export const findAssignedRole = (roles = [], requestedRole = "") => {
  const normalized = normalizeRole(requestedRole);

  return (
    roles.find((role) => normalizeRole(role.value) === normalized) || null
  );
};

export default adminMenuConfig;

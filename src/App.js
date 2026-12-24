import React, {
  useEffect,
  useMemo,
  useState,
} from "react";

import {
  Navigate,
  Route,
  Routes,
  useLocation,
} from "react-router-dom";

import {
  collection,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  query,
  where,
} from "firebase/firestore";

import {
  onAuthStateChanged,
} from "firebase/auth";

import {
  auth,
  db,
} from "./firebase/firebase";

import LoginMasterPage from "./Login/LoginMaster";
import FacultyDashboard from "./Dashboard/FacultyDashboard";
import AdminDashboard from "./Admin/AdminDashboard";
import AdminRegisterUserPage from "./Admin/AdminUsers";
import Unauthorized from "./Components/Unauthorized";
import AcademicDashboard from "./Dashboard/AcademicDashboard";
import AdminViewUsers from "./Admin/AdminViewUsers";
import AdminAddCollegePage from "./Admin/AdminAddCollege";
import AdminAddDepartmentPage from "./Admin/AdminAddDepartment";
import AdminRoleEnginePage from "./Admin/AdminRoleEngine";
import AdminUsers from "./Admin/AdminUsers";
import AdminRegisterUsers from "./Admin/AdminRegisterUsers";
import AdminRoles from "./Admin/AdminRoles";
// import ExaminationDashboard from "./Dashboard/ExaminationDashboard";
import HomePage from "./Components/Home";
import FooterPage from "./Navigation.jsx/Footer";
import AdminNavbar from "./Navigation.jsx/AdminNavbar";
import AdminMenuControlsPage from "./Admin/AdminMenuControls";
import AdminAddBranchPage from "./Admin/AdminAddBranch";
import AdminRegisterStudentsPage from "./Admin/AdminRegisterStudents";
import AdminSubjectCreationPage from "./Admin/AdminSubjectCreation";
import AdminSemesterMapping from "./Admin/AdminSemesterMapping";
import AdminTimeTableCreationPage from "./Admin/AdminTimeTableCreation";
import AdminTimeTableStructure from "./Admin/AdminTimeTableStructure";
import AdminSubjectMappingFac from "./Admin/AdminSubjectMappingFac";
import AdminFacultyBranchMapping from "./Admin/AdminFacultyBranchMapping";
import AdminSubjectMappingStud from "./Admin/AdminSubjectMappingStud";
import AddInstructions from "./Admin Examination/AddInstructions";
import AddExamSchedule from "./Admin Examination/AddExamSchedule";
import AddMarking from "./Admin Examination/AddMarking";
import AdminExamCreation from "./Admin Examination/AdminExamCreation";
import AdminExamView from "./Admin Examination/AdminExamView";
import AdminExamAttendance from "./Admin Examination/AdminExamAttendance";
import AdminResultStudent from "./Admin Examination/AdminResultStudent";
import AdminCOPOAttainment from "./Admin Examination/AdminCOPOAttainment";
import FacultySubject from "./Faculty/FacultySubject";
import { StudentAttendance } from "./Faculty/StudentAttendance";
import { FacultyTimetable } from "./Faculty/FacultyTimetable";
import { AdminAttendanceRules } from "./Faculty/AdminAttendanceRules";
import { initAuthUser } from "./Login/AuthUser";
import { MarkAttendance } from "./Faculty/MarkAttendance";
import { AdminBackDateRules } from "./Faculty/AdminBackDateRules";
import { HrAttendance } from "./Hr/HrAttendance";
import { LeaveApply } from "./Faculty/LeaveApply";
import { AdminLeaveCredit } from "./Admin/AdminLeaveCredit";
import { AdminFacultyLeaveCredit } from "./Admin/AdminFacultyLeaveCredit";
import { LeaveForwardPanel } from "./Faculty/LeaveForwardPanel";
import HodDashboard from "./Dashboard/HodDashboard";
import { HrDashboard } from "./Dashboard/HrDashboard";
import { LeaveStatus } from "./Hr/LeaveStatus";
import { TrackLeave } from "./Hr/TrackLeave";
import { PayrollEngine } from "./Hr/PayrollEngine";
import { PerformanceRecord } from "./Hr/PerformanceRecord";
import { DocumentManagement } from "./Hr/DocumentManagement";
import { AddAmount } from "./Admin/AddAmount";
import { StudentPayment } from "./Student/StudentPayment";
import StudentDashboard from "./Dashboard/StudentDashboard";
import { StudentJobs } from "./Student/StudentJobs";
import { StudentAttendanceReport } from "./Student/StudentAttendanceReport";
import { StudentNotes } from "./Student/StudentNotes";
import { AdminNotification } from "./Admin/AdminNotification";
import { ShowNotification } from "./Common/ShowNotification";
import { HostelMaster } from "./Hostel/HostelMaster";
import { RoomManagement } from "./Hostel/RoomManagement";
import { HostelAllocation } from "./Hostel/HostelAllocation";
import { HostelOutpass } from "./Hostel/HostelOutpass";
import { HostelComplaint } from "./Hostel/HostelComplaint";
import { HostelVisitor } from "./Hostel/HostelVisitor";
import { HostelAttendance } from "./Hostel/HostelAttendance";
import { MessManagement } from "./Hostel/MessManagement";
import { HostelReport } from "./Hostel/HostelReport";
import { HostelDashboard } from "./Hostel/HostelDashboard";
import { CourseOutcomeManager } from "./COPO/CourseOutcomeManager";
import { ProgramOutcomeManager } from "./COPO/ProgramOutcomeManager";
import { CoPoMapping } from "./COPO/CoPoMapping";
import { CoAttainmentConfig } from "./COPO/CoAttainmentConfig";
import { CoAttainmentCalculation } from "./COPO/CoAttainmentCalculation";
import { CoPoAttainmentDashboard } from "./COPO/CoPoAttainmentDashboard";
import { IqacDashboard } from "./IQAC/IqacDashboard";
import { NaacCriteriaManager } from "./IQAC/NaacCriteriaManager";
import { IqacMeetingManager } from "./IQAC/IqacMeetingManager";
import { IqacActionPlanTracker } from "./IQAC/IqacActionPlanTracker";
import { AqarManagement } from "./IQAC/AqarManagement";
import { SsrDataManager } from "./IQAC/SsrDataManager";
import { AIQuestionPaperGenerator } from "./Questions/AIQuestionPaperGenerator";
import CommunicationHome, {
  Communication,
} from "./Communication/CommunicationHome";
import { CommunicationLogin } from "./Communication/CommunicationLogin";
import { WelcomeEmailPage } from "./Email/WelcomeEmail";
import ViewExamMarks from "./Admin Examination/viewExamMarks";
import { AdminPermissionManager } from "./Admin/AdminPermissionManager";

import {
  canRoleAccessPath,
  extractAssignedRoles,
  findAssignedRole,
  findPagePermission,
  getDashboardUrl,
  isSuperAdminRole,
  normalizeMenuPath,
  normalizeRole,
} from "./Utils/adminMenuConfig";
import { StudentAttendanceIndividual } from "./Student/StudentAttendanceIndividual";
import { StudentTimetableInd } from "./Student/StudentTimetableInd";
import { StudentAssignmentInd } from "./Student/StudentAssignmentInd";
import { StudentResultInd } from "./Student/StudentResultInd";
import { StudentPaymentInd } from "./Student/StudentPaymentInd";
import { CreateEvents } from "./Events/CreateEvents";
import { VehicleManagement } from "./Transport/VehicleManagement";
import { TransportAllotment } from "./Transport/TransportAllotment";
import DriverManagement from "./Transport/DriverManagement";
import { Maintanance } from "./Transport/Maintanance";
import TransportFees from "./Transport/TransportFees";
import { AssignVehicle } from "./Transport/AssignVehicle";


/* ============================================================
   LOADING SCREEN

   Important:
   Do not redirect to /unauthorized while Firebase/user/permission
   information is still loading.
============================================================ */

const ERPRouteLoading = () => (
  <div
    className="container-fluid d-flex align-items-center justify-content-center"
    style={{
      minHeight: "65vh",
    }}
  >
    <div className="text-center">
      <div
        className="spinner-border text-primary"
        role="status"
      />
      <div className="mt-3 text-muted">
        Loading your ERP access...
      </div>
    </div>
  </div>
);


/* ============================================================
   PROTECTED PAGE WRAPPER

   There are NO hard-coded allowedRoles here anymore.

   Access rules:
   1. superAdmin -> full access
   2. superAdminOnly page -> only superAdmin
   3. every other role -> role_page_permissions/{activeRole}
   4. configured dashboardUrl is automatically viewable
============================================================ */

const ERPProtectedPage = ({
  children,
  authReady,
  firebaseUser,
  activeRole,
  permissionDoc,
  userPermissionDoc,
  permissionReady,
  userPermissionReady,
  superAdminOnly = false,
}) => {
  const location =
    useLocation();

  /* ------------------------------------------------------------
     WAIT FOR AUTH
  ------------------------------------------------------------ */

  if (!authReady) {
    return <ERPRouteLoading />;
  }

  /* ------------------------------------------------------------
     NOT LOGGED IN
  ------------------------------------------------------------ */

  if (!firebaseUser) {
    return (
      <Navigate
        to="/login"
        replace
      />
    );
  }

  /* ------------------------------------------------------------
     ROLE NOT YET RESOLVED
  ------------------------------------------------------------ */

  if (!activeRole) {
    return <ERPRouteLoading />;
  }

  /* ------------------------------------------------------------
     SUPER ADMIN

     Super Admin never depends on Firestore page permissions.
  ------------------------------------------------------------ */

  if (
    isSuperAdminRole(
      activeRole
    )
  ) {
    return children;
  }

  /* ------------------------------------------------------------
     SYSTEM SECURITY PAGE
  ------------------------------------------------------------ */

  if (superAdminOnly) {
    return (
      <Navigate
        to="/unauthorized"
        replace
      />
    );
  }

  /* ------------------------------------------------------------
     WAIT FOR ROLE + USER PERMISSION DOCUMENTS
  ------------------------------------------------------------ */

  if (
    !permissionReady ||
    !userPermissionReady
  ) {
    return <ERPRouteLoading />;
  }

  /* ------------------------------------------------------------
     NO PERMISSION AT ALL
  ------------------------------------------------------------ */

  if (
    !permissionDoc &&
    !userPermissionDoc
  ) {
    return (
      <Navigate
        to="/unauthorized"
        replace
      />
    );
  }

  const currentPath =
    normalizeMenuPath(
      location.pathname
    );

  /* ------------------------------------------------------------
     USERNAME-WISE OVERRIDE

     If this URL exists in user_page_permissions, that user-specific
     View value wins over the role permission.

     This allows:
     - adding Hostel only for Arvind;
     - removing a role page only for one user by setting View=false.
  ------------------------------------------------------------ */

  const userDashboardUrl =
    userPermissionDoc
      ? getDashboardUrl(
          activeRole,
          userPermissionDoc
        )
      : "";

  const isUserDashboard =
    Boolean(
      userDashboardUrl &&
      normalizeMenuPath(
        userDashboardUrl
      ) === currentPath
    );

  const userPagePermission =
    userPermissionDoc
      ? findPagePermission(
          userPermissionDoc,
          currentPath
        )
      : null;

  let allowed = false;

  if (
    isUserDashboard
  ) {
    allowed = true;
  } else if (
    userPagePermission
  ) {
    /*
     * Explicit user permission overrides role permission.
     */
    allowed =
      userPagePermission
        ?.permissions
        ?.view === true;
  } else if (
    permissionDoc
  ) {
    /*
     * No user-specific setting for this URL:
     * fall back to the selected role.
     */
    allowed =
      canRoleAccessPath({
        role:
          activeRole,

        permissionDoc,

        path:
          currentPath,
      });
  }

  if (allowed) {
    return children;
  }

  /* ------------------------------------------------------------
     LANDING PAGE PRIORITY

     1. Username-wise dashboard
     2. Role-wise dashboard
  ------------------------------------------------------------ */

  const dashboardUrl =
    userDashboardUrl ||
    (
      permissionDoc
        ? getDashboardUrl(
            activeRole,
            permissionDoc
          )
        : ""
    );

  if (
    dashboardUrl &&
    normalizeMenuPath(
      dashboardUrl
    ) !== currentPath
  ) {
    return (
      <Navigate
        to={dashboardUrl}
        replace
      />
    );
  }

  return (
    <Navigate
      to="/unauthorized"
      replace
    />
  );
};


/* ============================================================
   UNAUTHORIZED RECOVERY

   If an older version of the ERP already placed the browser on
   /unauthorized, a valid logged-in user should be able to recover
   to his/her configured dashboard automatically.
============================================================ */

const UnauthorizedRecovery = ({
  authReady,
  firebaseUser,
  activeRole,
  permissionDoc,
  userPermissionDoc,
  permissionReady,
  userPermissionReady,
}) => {
  if (!authReady) {
    return <ERPRouteLoading />;
  }

  if (!firebaseUser) {
    return <Unauthorized />;
  }

  if (!activeRole) {
    return <ERPRouteLoading />;
  }

  if (
    isSuperAdminRole(
      activeRole
    )
  ) {
    return (
      <Navigate
        to="/superAdmin"
        replace
      />
    );
  }

  if (
    !permissionReady ||
    !userPermissionReady
  ) {
    return <ERPRouteLoading />;
  }

  const dashboardUrl =
    (
      userPermissionDoc
        ? getDashboardUrl(
            activeRole,
            userPermissionDoc
          )
        : ""
    ) ||
    (
      permissionDoc
        ? getDashboardUrl(
            activeRole,
            permissionDoc
          )
        : ""
    );

  if (dashboardUrl) {
    return (
      <Navigate
        to={dashboardUrl}
        replace
      />
    );
  }

  return <Unauthorized />;
};


/* ============================================================
   ROUTES

   Every route that existed in your old App.jsx is retained.
   The only change is that allowedRoles[] has been removed and
   replaced by AdminPermissionManager based access.
============================================================ */

const protectedRoutes = [
  /* DASHBOARDS */
  {
    path: "/superAdmin",
    component: AdminDashboard,
    superAdminOnly: true,
  },
  {
    path: "/admin",
    component: AdminDashboard,
  },
  {
    path: "/faculty",
    component: FacultyDashboard,

    /*
     * FacultyDashboard already contains AdminNavbar.
     * Do NOT render another navbar from App.jsx.
     */
    showNavbar: false,
  },
  {
    path: "/student",
    component: StudentDashboard,
    showNavbar: false,
  },
  {
    path: "/hod",
    component: HodDashboard,
    showNavbar: false,
  },
  {
    path: "/academic",
    component: AcademicDashboard,
    showNavbar: false,
  },
  {
    path: "/hr",
    component: HrDashboard,
  },
  {
    path: "/studentAttendanceInd",
    component: StudentAttendanceIndividual,
    showNavbar: true,
  },{
    path: "/studentTimetableInd",
    component: StudentTimetableInd,
    showNavbar: true,
  },{
    path: "/studentAssignmentInd",
    component: StudentAssignmentInd,
    showNavbar: true,
  },{
    path: "/studentResultInd",
    component: StudentResultInd,
    showNavbar: true,
  },{
    path: "/studentPaymentInd",
    component: StudentPaymentInd,
    showNavbar: true,
  },{
    path: "/createEvents",
    component: CreateEvents,
    showNavbar: true,
  },
  {
    path: "/vehicleManagement",
    component: VehicleManagement,
    showNavbar: true,
  },{
    path: "/transportAllotment",
    component: TransportAllotment,
    showNavbar: true,
  },{
    path: "/driverManagement",
    component: DriverManagement,
    showNavbar: true,
  },{
    path: "/transportFees",
    component: TransportFees,
    showNavbar: true,
  },{
    path: "/maintanance",
    component: Maintanance,
    showNavbar: true,
  },{
    path: "/assignVehicle",
    component: AssignVehicle,
    showNavbar: true,
  },
  /* ADMIN USERS / MASTER */
  {
    path: "/adminUsers",
    component: AdminUsers,
  },
  {
    path: "/adminRegisterUser",
    component: AdminRegisterUsers,
  },
  {
    path: "/adminViewUsers",
    component: AdminViewUsers,
  },
  {
    path: "/adminRegisterStudents",
    component: AdminRegisterStudentsPage,
  },
  {
    path: "/adminSemesterMapping",
    component: AdminSemesterMapping,
  },
  {
    path: "/addCollege",
    component: AdminAddCollegePage,
  },
  {
    path: "/addDepartments",
    component: AdminAddDepartmentPage,
  },
  {
    path: "/addBranch",
    component: AdminAddBranchPage,
  },
  {
    path: "/addRoleEngine",
    component: AdminRoleEnginePage,
  },
  {
    path: "/adminMenuControls",
    component: AdminMenuControlsPage,
  },
  {
    path: "/adminRoles",
    component: AdminRoles,
  },

  /* PERMISSION MANAGER - SUPER ADMIN ONLY */
  {
    path: "/adminPermissionManager",
    component: AdminPermissionManager,
    superAdminOnly: true,
  },

  /* SUBJECT / TIMETABLE */
  {
    path: "/adminSubjectCreation",
    component: AdminSubjectCreationPage,
  },
  {
    path: "/adminTimeTableStructure",
    component: AdminTimeTableStructure,
  },
  {
    path: "/adminTimeTableCreation",
    component: AdminTimeTableCreationPage,
  },
  {
    path: "/adminSubjectMappingFac",
    component: AdminSubjectMappingFac,
  },
  {
    path: "/adminFacultyBranchMapping",
    component: AdminFacultyBranchMapping,
  },
  {
    path: "/adminSubjectMappingStud",
    component: AdminSubjectMappingStud,
  },

  /* EXAMINATION */
  {
    path: "/addInstructions",
    component: AddInstructions,
  },
  {
    path: "/addExamSchedule",
    component: AddExamSchedule,
  },
  {
    path: "/viewExamMarks",
    component: ViewExamMarks,
  },
  {
    path: "/addMarking",
    component: AddMarking,
  },
  {
    path: "/adminExamCreation",
    component: AdminExamCreation,
  },
  {
    path: "/adminExamView",
    component: AdminExamView,
  },
  {
    path: "/adminExamAttendance",
    component: AdminExamAttendance,
  },
  {
    path: "/adminResultStudent",
    component: AdminResultStudent,
  },
  {
    path: "/adminCOPO",
    component: AdminCOPOAttainment,
  },

  /* FACULTY */
  {
    path: "/facultySubject",
    component: FacultySubject,
  },
  {
    path: "/facultyTimetable",
    component: FacultyTimetable,
  },
  {
    path: "/adminAttendanceRules",
    component: AdminAttendanceRules,
  },
  {
    path: "/studentAttendance",
    component: StudentAttendance,
  },
  {
    path: "/leaveApply",
    component: LeaveApply,
  },
  {
    path: "/leaveForwardPanel",
    component: LeaveForwardPanel,
  },
  {
    path: "/markAttendance",
    component: MarkAttendance,
  },
  {
    path: "/adminBackDateRules",
    component: AdminBackDateRules,
  },

  /* HR */
  {
    path: "/hrAttendance",
    component: HrAttendance,
  },
  {
    path: "/leaveStatus",
    component: LeaveStatus,
  },
  {
    path: "/trackLeave",
    component: TrackLeave,
  },
  {
    path: "/payrollEngine",
    component: PayrollEngine,
  },
  {
    path: "/performanceRecord",
    component: PerformanceRecord,
  },
  {
    path: "/documentManagement",
    component: DocumentManagement,
  },

  /* FEES / STUDENT */
  {
    path: "/addAmount",
    component: AddAmount,
  },
  {
    path: "/studentPayment",
    component: StudentPayment,
  },
  {
    path: "/studentJobs",
    component: StudentJobs,
  },
  {
    path: "/studentAttendanceReport",
    component: StudentAttendanceReport,
  },
  {
    path: "/studentNotes",
    component: StudentNotes,
  },

  /* LEAVE ADMIN */
  {
    path: "/adminLeaveCredit",
    component: AdminLeaveCredit,
  },
  {
    path: "/adminFacultyLeaveCredit",
    component: AdminFacultyLeaveCredit,
  },

  /* NOTIFICATION */
  {
    path: "/adminNotification",
    component: AdminNotification,
  },
  {
    path: "/showNotification",
    component: ShowNotification,
  },

  /* CO / PO */
  {
    path: "/courseOutcomeManager",
    component: CourseOutcomeManager,
  },
  {
    path: "/programOutcomeManager",
    component: ProgramOutcomeManager,
  },
  {
    path: "/coPoMapping",
    component: CoPoMapping,
  },
  {
    path: "/coAttainmentConfig",
    component: CoAttainmentConfig,
  },
  {
    path: "/coAttainmentCalculation",
    component: CoAttainmentCalculation,
  },
  {
    path: "/coPoAttainmentDashboard",
    component: CoPoAttainmentDashboard,
  },

  /* IQAC */
  {
    path: "/iqacdashboard",
    component: IqacDashboard,
  },
  {
    path: "/naacCriteriaManager",
    component: NaacCriteriaManager,
  },
  {
    path: "/iqacMeetingManager",
    component: IqacMeetingManager,
  },
  {
    path: "/iqacActionPlanTracker",
    component: IqacActionPlanTracker,
  },
  {
    path: "/aqarManagement",
    component: AqarManagement,
  },
  {
    path: "/ssrDataManager",
    component: SsrDataManager,
  },

  /* AI */
  {
    path: "/aiQuestionPaperGenerator",
    component: AIQuestionPaperGenerator,
  },

  /* COMMUNICATION */
  {
    path: "/CommunicationLogin",
    component: CommunicationLogin,
  },
  {
    path: "/communication/home",
    component: CommunicationHome,
  },

  /* HOSTEL */
  {
    path: "/hostelMaster",
    component: HostelMaster,
  },
  {
    path: "/roomManagement",
    component: RoomManagement,
  },
  {
    path: "/hostelAllocation",
    component: HostelAllocation,
  },
  {
    path: "/hostelOutpass",
    component: HostelOutpass,
  },
  {
    path: "/hostelComplaint",
    component: HostelComplaint,
  },
  {
    path: "/hostelVisitor",
    component: HostelVisitor,
  },
  {
    path: "/hostelAttendance",
    component: HostelAttendance,
  },
  {
    path: "/messManagement",
    component: MessManagement,
  },
  {
    path: "/hostelReport",
    component: HostelReport,
  },
  {
    path: "/hostelDashboard",
    component: HostelDashboard,
  },
];


/* ============================================================
   APP
============================================================ */

const App = () => {
  const [
    firebaseUser,
    setFirebaseUser,
  ] = useState(null);

  const [
    authReady,
    setAuthReady,
  ] = useState(false);

  const [
    erpUser,
    setErpUser,
  ] = useState(null);

  const [
    roleMaster,
    setRoleMaster,
  ] = useState([]);

  const [
    assignedRoles,
    setAssignedRoles,
  ] = useState([]);

  const [
    activeRole,
    setActiveRole,
  ] = useState("");

  const [
    permissionDoc,
    setPermissionDoc,
  ] = useState(null);

  const [
    permissionReady,
    setPermissionReady,
  ] = useState(false);

  /*
   * Username-wise permission created from AdminPermissionManager.
   *
   * Firestore:
   * user_page_permissions/{users-document-id}
   */
  const [
    userPermissionDoc,
    setUserPermissionDoc,
  ] = useState(null);

  const [
    userPermissionReady,
    setUserPermissionReady,
  ] = useState(false);


  /* ==========================================================
     KEEP YOUR EXISTING GLOBAL AuthUser INITIALIZATION
  ========================================================== */

  useEffect(() => {
    initAuthUser();
  }, []);


  /* ==========================================================
     LOAD ROLE MASTER
  ========================================================== */

  const loadRoleMaster =
    async () => {
      try {
        const snapshot =
          await getDocs(
            collection(
              db,
              "role_master"
            )
          );

        const list =
          snapshot.docs.map(
            (item) => ({
              id:
                item.id,
              ...item.data(),
            })
          );

        setRoleMaster(
          list
        );

        return list;
      } catch (error) {
        console.error(
          "Unable to load role master:",
          error
        );

        /*
         * Do not block login if role_master cannot be read.
         * extractAssignedRoles can still use raw roles from users.
         */
        setRoleMaster([]);

        return [];
      }
    };


  /* ==========================================================
     LOAD ERP USER

     Supports:
     users/{uid}
     OR users where email == Firebase email
  ========================================================== */

  const loadERPUser =
    async (
      authUser,
      masters
    ) => {
      let userData =
        null;

      try {
        const directSnapshot =
          await getDoc(
            doc(
              db,
              "users",
              authUser.uid
            )
          );

        if (
          directSnapshot.exists()
        ) {
          userData = {
            id:
              directSnapshot.id,
            ...directSnapshot.data(),
          };
        }
      } catch (error) {
        console.error(
          "users/{uid} lookup:",
          error
        );
      }

      if (
        !userData &&
        authUser.email
      ) {
        try {
          const emailSnapshot =
            await getDocs(
              query(
                collection(
                  db,
                  "users"
                ),
                where(
                  "email",
                  "==",
                  authUser.email
                )
              )
            );

          if (
            !emailSnapshot.empty
          ) {
            userData = {
              id:
                emailSnapshot.docs[0].id,
              ...emailSnapshot.docs[0].data(),
            };
          }
        } catch (error) {
          console.error(
            "users email lookup:",
            error
          );
        }
      }

      if (!userData) {
        userData = {
          id:
            authUser.uid,
          uid:
            authUser.uid,
          email:
            authUser.email || "",
          name:
            authUser.displayName || "",
          roles: [],
        };
      }

      setErpUser(
        userData
      );

      const roles =
        extractAssignedRoles(
          userData,
          masters
        );

      setAssignedRoles(
        roles
      );

      /* --------------------------------------------------------
         ACTIVE ROLE RESOLUTION

         IMPORTANT:
         A role stored from another account is accepted ONLY when
         that role is actually assigned to the currently logged-in
         user.
      -------------------------------------------------------- */

      const storedRole =
        localStorage.getItem(
          "erpActiveRole"
        ) ||
        localStorage.getItem(
          "activeRole"
        ) ||
        localStorage.getItem(
          "role"
        ) ||
        "";

      const storedMatch =
        findAssignedRole(
          roles,
          storedRole
        );

      /*
       * Prefer primaryRole / role when supplied by the user record.
       * Otherwise keep a valid role selected from the navbar.
       */
      const primaryCandidate =
        userData?.primaryRole ||
        userData?.role ||
        userData?.roleValue ||
        userData?.roleKey ||
        "";

      const primaryMatch =
        findAssignedRole(
          roles,
          primaryCandidate
        );

      let selectedRole =
        "";

      /*
       * When only one role exists, there is no ambiguity.
       */
      if (
        roles.length === 1
      ) {
        selectedRole =
          roles[0].value;
      } else {
        selectedRole =
          storedMatch?.value ||
          primaryMatch?.value ||
          roles[0]?.value ||
          "";
      }

      if (
        selectedRole
      ) {
        setActiveRole(
          selectedRole
        );

        localStorage.setItem(
          "role",
          selectedRole
        );

        localStorage.setItem(
          "activeRole",
          selectedRole
        );

        localStorage.setItem(
          "erpActiveRole",
          selectedRole
        );
      } else {
        setActiveRole("");
      }
    };


  /* ==========================================================
     AUTH LISTENER
  ========================================================== */

  useEffect(() => {
    const unsubscribe =
      onAuthStateChanged(
        auth,
        async (user) => {
          setAuthReady(false);

          if (!user) {
            setFirebaseUser(
              null
            );

            setErpUser(
              null
            );

            setAssignedRoles(
              []
            );

            setActiveRole(
              ""
            );

            setPermissionDoc(
              null
            );

            setPermissionReady(
              false
            );

            setUserPermissionDoc(
              null
            );

            setUserPermissionReady(
              false
            );

            setAuthReady(
              true
            );

            return;
          }

          setFirebaseUser(
            user
          );

          try {
            const masters =
              await loadRoleMaster();

            await loadERPUser(
              user,
              masters
            );
          } catch (error) {
            console.error(
              "ERP authentication initialization:",
              error
            );
          } finally {
            setAuthReady(
              true
            );
          }
        }
      );

    return () =>
      unsubscribe();
  }, []);


  /* ==========================================================
     LISTEN FOR ROLE SWITCH FROM AdminNavbar

     The navbar already dispatches these events.
  ========================================================== */

  useEffect(() => {
    const applyRole =
      (requestedRole) => {
        if (!requestedRole) {
          return;
        }

        const match =
          findAssignedRole(
            assignedRoles,
            requestedRole
          );

        if (!match) {
          return;
        }

        const roleValue =
          match.value;

        setActiveRole(
          roleValue
        );

        localStorage.setItem(
          "role",
          roleValue
        );

        localStorage.setItem(
          "activeRole",
          roleValue
        );

        localStorage.setItem(
          "erpActiveRole",
          roleValue
        );
      };

    const handlePermissionRoleChange =
      (event) => {
        const requestedRole =
          typeof event?.detail ===
            "object"
            ? (
                event.detail?.role ||
                event.detail?.value ||
                ""
              )
            : event?.detail;

        applyRole(
          requestedRole
        );
      };

    const handleLegacyRoleChange =
      (event) => {
        const requestedRole =
          event?.detail?.role ||
          event?.detail ||
          "";

        applyRole(
          requestedRole
        );
      };

    window.addEventListener(
      "erpActiveRoleChanged",
      handlePermissionRoleChange
    );

    window.addEventListener(
      "erpRoleChanged",
      handleLegacyRoleChange
    );

    return () => {
      window.removeEventListener(
        "erpActiveRoleChanged",
        handlePermissionRoleChange
      );

      window.removeEventListener(
        "erpRoleChanged",
        handleLegacyRoleChange
      );
    };
  }, [
    assignedRoles,
  ]);


  /* ==========================================================
     ROLE PERMISSION LISTENER

     IMPORTANT:
     The Firestore document ID is the role_master value such as:
       faculty
       admin
       hod
       hr

     Super Admin bypasses this collection.
  ========================================================== */

  useEffect(() => {
    setPermissionDoc(
      null
    );

    setPermissionReady(
      false
    );

    if (
      !activeRole
    ) {
      return;
    }

    if (
      isSuperAdminRole(
        activeRole
      )
    ) {
      setPermissionReady(
        true
      );

      return;
    }

    const permissionRef =
      doc(
        db,
        "role_page_permissions",
        activeRole
      );

    const unsubscribe =
      onSnapshot(
        permissionRef,

        (snapshot) => {
          if (
            snapshot.exists()
          ) {
            setPermissionDoc({
              id:
                snapshot.id,
              ...snapshot.data(),
            });
          } else {
            setPermissionDoc(
              null
            );
          }

          setPermissionReady(
            true
          );
        },

        (error) => {
          console.error(
            `Unable to load permission for role ${activeRole}:`,
            error
          );

          setPermissionDoc(
            null
          );

          setPermissionReady(
            true
          );
        }
      );

    return () =>
      unsubscribe();
  }, [
    activeRole,
  ]);


  /* ==========================================================
     USERNAME-WISE PERMISSION LISTENER

     AdminPermissionManager stores individual permission at:

       user_page_permissions/{erpUser.id}

     The user permission EXTENDS the current role permission and can
     override the same URL when it is explicitly configured.
  ========================================================== */

  useEffect(() => {
    setUserPermissionDoc(
      null
    );

    setUserPermissionReady(
      false
    );

    if (
      !activeRole
    ) {
      return;
    }

    /*
     * Super Admin always has full access.
     */
    if (
      isSuperAdminRole(
        activeRole
      )
    ) {
      setUserPermissionReady(
        true
      );

      return;
    }

    /*
     * ERP user document has not loaded yet.
     */
    if (
      !erpUser?.id
    ) {
      return;
    }

    const userPermissionRef =
      doc(
        db,
        "user_page_permissions",
        erpUser.id
      );

    const unsubscribe =
      onSnapshot(
        userPermissionRef,

        (snapshot) => {
          if (
            snapshot.exists()
          ) {
            setUserPermissionDoc({
              id:
                snapshot.id,
              ...snapshot.data(),
            });
          } else {
            setUserPermissionDoc(
              null
            );
          }

          setUserPermissionReady(
            true
          );
        },

        (error) => {
          console.error(
            `Unable to load username-wise permission for ${erpUser.id}:`,
            error
          );

          setUserPermissionDoc(
            null
          );

          setUserPermissionReady(
            true
          );
        }
      );

    return () =>
      unsubscribe();
  }, [
    activeRole,
    erpUser?.id,
  ]);


  /* ==========================================================
     ACTIVE ROLE INFORMATION - HELPFUL FOR DEBUGGING
  ========================================================== */

  const currentRoleLabel =
    useMemo(
      () =>
        assignedRoles.find(
          (role) =>
            normalizeRole(
              role.value
            ) ===
            normalizeRole(
              activeRole
            )
        )?.label ||
        activeRole,

      [
        assignedRoles,
        activeRole,
      ]
    );


  /* ==========================================================
     COMMON PROTECTED PAGE RENDERER
  ========================================================== */

  const renderProtectedPage =
    (
      PageComponent,
      options = {}
    ) => (
      <ERPProtectedPage
        authReady={
          authReady
        }

        firebaseUser={
          firebaseUser
        }

        activeRole={
          activeRole
        }

        permissionDoc={
          permissionDoc
        }

        userPermissionDoc={
          userPermissionDoc
        }

        permissionReady={
          permissionReady
        }

        userPermissionReady={
          userPermissionReady
        }

        superAdminOnly={
          options.superAdminOnly ===
          true
        }
      >
        <>
          {options.showNavbar !== false && (
            <AdminNavbar />
          )}

          <PageComponent />
        </>
      </ERPProtectedPage>
    );


  return (
    <>
      <Routes>

        {/* ====================================================
            PUBLIC
        ==================================================== */}

        <Route
          path="/"
          element={
            <HomePage />
          }
        />

        <Route
          path="/login"
          element={
            <LoginMasterPage />
          }
        />

        <Route
          path="/emailPanel"
          element={
            <WelcomeEmailPage />
          }
        />


        {/* ====================================================
            ALL ERP ROUTES

            No hard-coded roles.
            AdminPermissionManager controls access.
        ==================================================== */}

        {protectedRoutes.map(
          (route) => {
            const PageComponent =
              route.component;

            return (
              <Route
                key={
                  route.path
                }

                path={
                  route.path
                }

                element={
                  renderProtectedPage(
                    PageComponent,
                    {
                      superAdminOnly:
                        route.superAdminOnly,

                      showNavbar:
                        route.showNavbar,
                    }
                  )
                }
              />
            );
          }
        )}


        {/* ====================================================
            UNAUTHORIZED

            Valid logged-in roles automatically recover to the
            dashboard URL set in AdminPermissionManager.
        ==================================================== */}

        <Route
          path="/unauthorized"
          element={
            <UnauthorizedRecovery
              authReady={
                authReady
              }

              firebaseUser={
                firebaseUser
              }

              activeRole={
                activeRole
              }

              permissionDoc={
                permissionDoc
              }

              userPermissionDoc={
                userPermissionDoc
              }

              permissionReady={
                permissionReady
              }

              userPermissionReady={
                userPermissionReady
              }
            />
          }
        />


        {/* ====================================================
            UNKNOWN ROUTE

            Public unknown URLs return to home.
        ==================================================== */}

        <Route
          path="*"
          element={
            <Navigate
              to="/"
              replace
            />
          }
        />

      </Routes>

      <FooterPage />
    </>
  );
};

export default App;

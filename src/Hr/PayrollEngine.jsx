import React, {
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  collection,
  getDocs,
  getDoc,
  addDoc,
  serverTimestamp,
  query,
  where,
  doc,
  setDoc,
  writeBatch,
} from "firebase/firestore";
import { getAuth, onAuthStateChanged } from "firebase/auth";
import { db } from "../firebase/firebase";
import { usePagePermissions } from "../hooks/usePagePermissions";
import * as XLSX from "xlsx";
import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";
const clean = (value) => String(value ?? "").trim();
const normalizeRole = (value) =>
  clean(
    typeof value === "object"
      ? value?.value || value?.name || value?.label
      : value
  )
    .toLowerCase()
    .replace(/[\s_-]/g, "");
export const PayrollEngine = () => {
  /* ============================================================
     PAGE PERMISSIONS / ACTIVE ROLE / LOGIN SCOPE
  ============================================================ */
  const {
    activeRole,
    pagePath,
    loading: permissionLoading,
    error: permissionError,
    canView,
    canAdd,
    canEdit,
    canImport,
    canExport,
    canDownload,
    canApprove,
  } = usePagePermissions();
  const activeRoleKey = normalizeRole(activeRole);
  const isSuperAdmin = activeRoleKey === "superadmin";
  const isFacultyRole = activeRoleKey === "faculty";
  const [loggedInUser, setLoggedInUser] = useState(null);
  const [authReady, setAuthReady] = useState(false);
  const [roleScopeLoading, setRoleScopeLoading] = useState(false);
  const [scopeError, setScopeError] = useState("");
  const [scopedCollegeId, setScopedCollegeId] = useState("");
  /* ============================================================
     MASTER DATA
  ============================================================ */
  const [users, setUsers] = useState([]);
  const [colleges, setColleges] = useState([]);
  const [departments, setDepartments] = useState([]);
  const [roles, setRoles] = useState([]);
  const [attendanceRecords, setAttendanceRecords] = useState([]);
  const [leaveRequests, setLeaveRequests] = useState([]);
  /* ============================================================
     FILTERS
  ============================================================ */
  const [collegeId, setCollegeId] = useState("");
  const [departmentId, setDepartmentId] = useState("");
  const [roleId, setRoleId] = useState("");
  const [month, setMonth] = useState("");
  const [workingDays, setWorkingDays] = useState("");
  const [attendanceDate, setAttendanceDate] = useState("");
  const [searchText, setSearchText] = useState("");
  /* ============================================================
     PAYROLL
  ============================================================ */
  const [payroll, setPayroll] = useState([]);
  const [loading, setLoading] = useState(false);
  /* ============================================================
     QUICK ATTENDANCE
  ============================================================ */
  const [quickAttendance, setQuickAttendance] = useState({});
  const attendanceSelectRefs = useRef({});
  const importFileRef = useRef(null);
  const suppressAttendanceInitRef = useRef(false);
  /* ============================================================
     SAVED PAYROLL
  ============================================================ */
  const [savedRecords, setSavedRecords] = useState([]);
  const [selectedSavedPayrollId, setSelectedSavedPayrollId] =
    useState("");
  /*
   * If this has value, we are editing a saved payroll.
   */
  const [loadedSavedPayrollId, setLoadedSavedPayrollId] =
    useState("");
  const [loadedSavedPayrollTitle, setLoadedSavedPayrollTitle] =
    useState("");
  const [showSavedRecords, setShowSavedRecords] =
    useState(false);
  /* ============================================================
     SAVE MODAL
  ============================================================ */
  const [showSaveModal, setShowSaveModal] = useState(false);
  const [saveTitle, setSaveTitle] = useState("");
  const [saveStatus, setSaveStatus] = useState("Draft");
  /* ============================================================
     EXPORT
  ============================================================ */
  const [showExportModal, setShowExportModal] =
    useState(false);
  const [exportType, setExportType] = useState("");
  /* ============================================================
     ATTENDANCE STATUS
  ============================================================ */
  const attendanceStatuses = [
    "Present",
    "Absent",
    "Half Day",
    "CL",
    "ML",
    "SL",
    "EL",
    "PL",
    "LWP",
    "Unpaid Leave",
    "OD",
    "On Duty",
    "WFH",
    "Comp Off",
    "Holiday",
    "Weekly Off",
    "Leave",
  ];
  /* ============================================================
     EXPORT COLUMNS
  ============================================================ */
  const allColumns = [
    { key: "name", label: "Name" },
    { key: "email", label: "Email" },
    { key: "facultyCode", label: "Faculty Code" },
    {
      key: "departmentName",
      label: "Department",
    },
    {
      key: "roles",
      label: "Roles",
    },
    {
      key: "basicSalary",
      label: "Salary",
    },
    {
      key: "workingDays",
      label: "Working Days",
    },
    {
      key: "perDaySalary",
      label: "Per Day Salary",
    },
    {
      key: "presentDays",
      label: "Present Days",
    },
    {
      key: "halfDays",
      label: "Half Days",
    },
    {
      key: "absentDays",
      label: "Absent Days",
    },
    {
      key: "appliedLeaveSummary",
      label: "Leaves Applied",
    },
    {
      key: "approvedLeaveSummary",
      label: "Approved Leaves",
    },
    {
      key: "leaveStatusSummary",
      label: "Leave Status",
    },
    {
      key: "unpaidLeaveDays",
      label: "Unpaid Leave",
    },
    {
      key: "unmarkedDays",
      label: "Unmarked Days",
    },
    {
      key: "autoDeduction",
      label: "Auto Deduction",
    },
    {
      key: "finalDeduction",
      label: "Final Deduction",
    },
    {
      key: "deductionRemark",
      label: "Deduction Remark",
    },
    {
      key: "netSalary",
      label: "Net Salary",
    },
  ];
  const [selectedColumns, setSelectedColumns] = useState(
    allColumns.map((column) => column.key)
  );
  /* ============================================================
     INITIAL LOAD / AUTH / SELECTED ROLE SCOPE
  ============================================================ */
  useEffect(() => {
    const auth = getAuth();
    const unsubscribe = onAuthStateChanged(
      auth,
      async (firebaseUser) => {
        setAuthReady(false);
        setScopeError("");
        if (!firebaseUser) {
          setLoggedInUser(null);
          setScopedCollegeId("");
          clearRoleScopedData();
          setScopeError(
            "Please login to ERP to access Payroll & Attendance."
          );
          setAuthReady(true);
          return;
        }
        try {
          let profile = null;
          const directSnap = await getDoc(
            doc(db, "users", firebaseUser.uid)
          );
          if (directSnap.exists()) {
            profile = {
              id: directSnap.id,
              ...directSnap.data(),
            };
          } else if (firebaseUser.email) {
            const emailSnap = await getDocs(
              query(
                collection(db, "users"),
                where("email", "==", firebaseUser.email)
              )
            );
            if (!emailSnap.empty) {
              profile = {
                id: emailSnap.docs[0].id,
                ...emailSnap.docs[0].data(),
              };
            }
          }
          if (!profile) {
            setLoggedInUser(null);
            setScopeError(
              "ERP user profile not found for the logged-in account."
            );
          } else {
            setLoggedInUser(profile);
          }
        } catch (error) {
          console.error(
            "Payroll logged-in profile load error:",
            error
          );
          setLoggedInUser(null);
          setScopeError(
            "Unable to load the logged-in ERP user profile."
          );
        } finally {
          setAuthReady(true);
        }
      }
    );
    return () => unsubscribe();
  }, []);
  useEffect(() => {
    if (
      permissionLoading ||
      !authReady
    ) {
      return;
    }
    clearRoleScopedData();
    if (!canView || !loggedInUser) {
      return;
    }
    initializeRoleScope();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    permissionLoading,
    authReady,
    activeRole,
    canView,
    loggedInUser?.id,
  ]);
  /* ============================================================
     ROLE / COLLEGE SCOPE HELPERS
  ============================================================ */
  const clearRoleScopedData = () => {
    setUsers([]);
    setColleges([]);
    setDepartments([]);
    setRoles([]);
    setAttendanceRecords([]);
    setLeaveRequests([]);
    setCollegeId("");
    setDepartmentId("");
    setRoleId("");
    setMonth("");
    setWorkingDays("");
    setAttendanceDate("");
    setSearchText("");
    setPayroll([]);
    setQuickAttendance({});
    setSavedRecords([]);
    setSelectedSavedPayrollId("");
    setLoadedSavedPayrollId("");
    setLoadedSavedPayrollTitle("");
    setShowSavedRecords(false);
    setShowSaveModal(false);
    setShowExportModal(false);
  };
  const resolveOwnCollege = async (
    profile = loggedInUser
  ) => {
    const collegeKey =
      profile?.collegeId ||
      profile?.college?.id ||
      profile?.college?.value ||
      profile?.collegeCode ||
      (typeof profile?.college === "string"
        ? profile.college
        : "") ||
      profile?.collegeName ||
      "";
    if (!collegeKey) {
      return null;
    }
    try {
      const directSnap = await getDoc(
        doc(db, "colleges", String(collegeKey))
      );
      if (directSnap.exists()) {
        return {
          id: directSnap.id,
          ...directSnap.data(),
        };
      }
    } catch (error) {
      console.warn(
        "Direct college lookup failed:",
        error
      );
    }
    for (const field of [
      "collegeId",
      "collegeCode",
      "code",
      "name",
      "collegeName",
    ]) {
      try {
        const snapshot = await getDocs(
          query(
            collection(db, "colleges"),
            where(field, "==", collegeKey)
          )
        );
        if (!snapshot.empty) {
          return {
            id: snapshot.docs[0].id,
            ...snapshot.docs[0].data(),
          };
        }
      } catch (error) {
        console.warn(
          `College lookup failed for ${field}:`,
          error
        );
      }
    }
    return null;
  };
  const canAccessCollege = (
    targetCollegeId,
    explicitScopedCollegeId = ""
  ) => {
    if (isSuperAdmin) return true;
    const allowedCollegeId =
      clean(explicitScopedCollegeId) ||
      clean(scopedCollegeId);
    return Boolean(
      allowedCollegeId &&
      clean(targetCollegeId) ===
        allowedCollegeId
    );
  };
  const isOwnUser = (userOrRow) => {
    if (!userOrRow || !loggedInUser) {
      return false;
    }
    const authUid =
      getAuth().currentUser?.uid || "";
    const allowedIds = [
      loggedInUser.id,
      loggedInUser.uid,
      authUid,
    ]
      .filter(Boolean)
      .map(String);
    const targetId = String(
      userOrRow.id ||
      userOrRow.userId ||
      userOrRow.uid ||
      ""
    );
    if (
      targetId &&
      allowedIds.includes(targetId)
    ) {
      return true;
    }
    const myCode = clean(
      loggedInUser.facultyCode ||
      loggedInUser.employeeCode ||
      loggedInUser.employeeId ||
      loggedInUser.code
    ).toLowerCase();
    const targetCode = clean(
      userOrRow.facultyCode ||
      userOrRow.employeeCode ||
      userOrRow.employeeId ||
      userOrRow.code
    ).toLowerCase();
    return Boolean(
      myCode &&
      targetCode &&
      myCode === targetCode
    );
  };
  const canAccessPayrollRow = (row) => {
    if (!canView || !row) {
      return false;
    }
    const rowCollegeId =
      clean(row.collegeId) ||
      clean(collegeId);
    if (
      rowCollegeId &&
      !canAccessCollege(rowCollegeId)
    ) {
      return false;
    }
    if (isFacultyRole) {
      return isOwnUser(row);
    }
    return true;
  };
  const hasSavedAttendance = (
    userId,
    selectedDate = attendanceDate
  ) =>
    attendanceRecords.some(
      (record) =>
        getAttendanceUserId(record) ===
          userId &&
        toDateString(record.date) ===
          selectedDate
    );
  const canChangeAttendanceRow = (row) => {
    if (!row || !canAccessPayrollRow(row)) {
      return false;
    }
    return hasSavedAttendance(
      row.userId
    )
      ? canEdit
      : canAdd;
  };
  /* ============================================================
     FETCH MASTER DATA
  ============================================================ */
  const fetchRoles = async () => {
    try {
      const snapshot = await getDocs(
        collection(db, "role_master")
      );
      const list =
        snapshot.docs.map((item) => ({
          id: item.id,
          ...item.data(),
        }));
      setRoles(list);
      return list;
    } catch (error) {
      console.error(error);
      setRoles([]);
      return [];
    }
  };
  const fetchScopedMasters = async (
    profile = loggedInUser
  ) => {
    try {
      const roleList =
        await fetchRoles();
      if (isSuperAdmin) {
        const [
          collegeSnapshot,
          departmentSnapshot,
        ] = await Promise.all([
          getDocs(
            collection(db, "colleges")
          ),
          getDocs(
            collection(db, "departments")
          ),
        ]);
        const collegeList =
          collegeSnapshot.docs.map(
            (item) => ({
              id: item.id,
              ...item.data(),
            })
          );
        const departmentList =
          departmentSnapshot.docs.map(
            (item) => ({
              id: item.id,
              ...item.data(),
            })
          );
        setColleges(collegeList);
        setDepartments(departmentList);
        setScopedCollegeId("");
        return {
          roleList,
          ownCollege: null,
        };
      }
      const ownCollege =
        await resolveOwnCollege(profile);
      if (!ownCollege) {
        setColleges([]);
        setDepartments([]);
        setScopedCollegeId("");
        setScopeError(
          "No valid college is assigned to your ERP user account."
        );
        return null;
      }
      const departmentSnapshot =
        await getDocs(
          query(
            collection(db, "departments"),
            where(
              "collegeId",
              "==",
              ownCollege.id
            )
          )
        );
      const departmentList =
        departmentSnapshot.docs.map(
          (item) => ({
            id: item.id,
            ...item.data(),
          })
        );
      setColleges([ownCollege]);
      setDepartments(departmentList);
      setScopedCollegeId(
        ownCollege.id
      );
      setCollegeId(
        ownCollege.id
      );
      if (isFacultyRole) {
        const ownDepartmentId =
          clean(
            profile?.departmentId ||
            profile?.department?.id ||
            profile?.department?.value
          );
        if (
          ownDepartmentId &&
          departmentList.some(
            (item) =>
              item.id ===
              ownDepartmentId
          )
        ) {
          setDepartmentId(
            ownDepartmentId
          );
        }
      }
      return {
        roleList,
        ownCollege,
      };
    } catch (error) {
      console.error(
        "Payroll master load error:",
        error
      );
      setScopeError(
        "Unable to load payroll master data."
      );
      return null;
    }
  };
  const fetchUsers = async (
    targetCollegeId = "",
    onlyOwnUser = false,
    explicitScopedCollegeId = ""
  ) => {
    try {
      let snapshot;
      if (isSuperAdmin && !targetCollegeId) {
        snapshot = await getDocs(
          collection(db, "users")
        );
      } else {
        const allowedCollegeId =
          targetCollegeId ||
          scopedCollegeId;
        if (!allowedCollegeId) {
          setUsers([]);
          return [];
        }
        if (
          !isSuperAdmin &&
          !canAccessCollege(
            allowedCollegeId,
            explicitScopedCollegeId
          )
        ) {
          setUsers([]);
          return [];
        }
        snapshot = await getDocs(
          query(
            collection(db, "users"),
            where(
              "collegeId",
              "==",
              allowedCollegeId
            )
          )
        );
      }
      let data =
        snapshot.docs
          .map((item) => {
            const userData =
              item.data();
            let userRoles = [];
            if (
              Array.isArray(
                userData.roles
              )
            ) {
              userRoles =
                userData.roles;
            } else if (
              userData.role
            ) {
              userRoles = [
                userData.role,
              ];
            } else if (
              userData.roleName
            ) {
              userRoles = [
                userData.roleName,
              ];
            }
            return {
              id: item.id,
              ...userData,
              roles: userRoles,
              salary: Number(
                userData.salary ||
                userData.basicSalary ||
                0
              ),
            };
          })
          .filter((user) => {
            const roleValues =
              user.roles.map(
                (role) =>
                  String(role)
                    .trim()
                    .toLowerCase()
              );
            return !roleValues.includes(
              "student"
            );
          });
      if (
        onlyOwnUser ||
        isFacultyRole
      ) {
        data = data.filter(
          (user) =>
            isOwnUser(user)
        );
      }
      setUsers(data);
      return data;
    } catch (error) {
      console.error(
        "Payroll users load error:",
        error
      );
      setUsers([]);
      return [];
    }
  };
  const initializeRoleScope = async () => {
    try {
      setRoleScopeLoading(true);
      setScopeError("");
      const master =
        await fetchScopedMasters(
          loggedInUser
        );
      if (!master) {
        return;
      }
      const targetCollegeId =
        isSuperAdmin
          ? ""
          : master.ownCollege?.id ||
            "";
      const userList =
        await fetchUsers(
          targetCollegeId,
          isFacultyRole,
          master.ownCollege?.id || ""
        );
      const allowedUserIds =
        new Set(
          userList.map(
            (user) => user.id
          )
        );
      await Promise.all([
        fetchAttendance(
          allowedUserIds
        ),
        fetchLeaveRequests(
          allowedUserIds
        ),
      ]);
      if (
        !isSuperAdmin &&
        master.ownCollege?.id &&
        !isFacultyRole
      ) {
        await fetchSavedRecordsForCollege(
          master.ownCollege.id,
          false,
          master.ownCollege.id
        );
      }
    } catch (error) {
      console.error(
        "Payroll role scope initialization error:",
        error
      );
      setScopeError(
        error.message ||
        "Unable to prepare payroll access."
      );
    } finally {
      setRoleScopeLoading(false);
    }
  };
  /* ============================================================
     DATE HELPERS
  ============================================================ */
  const toDateString = (dateValue) => {
    if (!dateValue) {
      return "";
    }
    if (dateValue?.seconds) {
      const date = new Date(
        dateValue.seconds * 1000
      );
      return formatDateObject(date);
    }
    if (dateValue instanceof Date) {
      return formatDateObject(dateValue);
    }
    const value = String(dateValue).trim();
    if (
      /^\d{4}-\d{2}-\d{2}/.test(value)
    ) {
      return value.substring(0, 10);
    }
    const parsedDate = new Date(value);
    if (
      !Number.isNaN(parsedDate.getTime())
    ) {
      return formatDateObject(
        parsedDate
      );
    }
    return value;
  };
  const formatDateObject = (date) => {
    const year =
      date.getFullYear();
    const monthNumber =
      String(
        date.getMonth() + 1
      ).padStart(2, "0");
    const day =
      String(
        date.getDate()
      ).padStart(2, "0");
    return `${year}-${monthNumber}-${day}`;
  };
  /* ============================================================
     IDS
  ============================================================ */
  const getAttendanceUserId = (attendance) => {
    return (
      attendance.userId ||
      attendance.facultyId ||
      attendance.employeeId ||
      attendance.staffId ||
      ""
    );
  };
  const getLeaveUserId = (leave) => {
    return (
      leave.facultyId ||
      leave.userId ||
      leave.employeeId ||
      leave.staffId ||
      ""
    );
  };
  /* ============================================================
     ATTENDANCE FETCH
  ============================================================ */
  const fetchAttendance = async (allowedUserIds = null) => {
    try {
      const [
        legacySnapshot,
        attendanceLogSnapshot,
      ] = await Promise.all([
        getDocs(
          collection(db, "attendance")
        ),
        getDocs(
          collection(db, "attendance_logs")
        ),
      ]);
      const oldAttendance =
        legacySnapshot.docs.map((item) => ({
          id: item.id,
          collectionSource:
            "attendance",
          ...item.data(),
        }));
      const newAttendance =
        attendanceLogSnapshot.docs.map((item) => ({
          id: item.id,
          collectionSource:
            "attendance_logs",
          ...item.data(),
        }));
      /*
       * Merge using user + date.
       * attendance_logs gets priority.
       */
      const map = new Map();
      oldAttendance.forEach((record) => {
        const userId =
          getAttendanceUserId(record);
        const date =
          toDateString(record.date);
        if (userId && date) {
          map.set(
            `${userId}_${date}`,
            record
          );
        }
      });
      newAttendance.forEach((record) => {
        const userId =
          getAttendanceUserId(record);
        const date =
          toDateString(record.date);
        if (userId && date) {
          map.set(
            `${userId}_${date}`,
            record
          );
        }
      });
      let result =
        Array.from(
          map.values()
        );
      if (
        allowedUserIds instanceof Set
      ) {
        result = result.filter(
          (record) =>
            allowedUserIds.has(
              getAttendanceUserId(
                record
              )
            )
        );
      }
      setAttendanceRecords(
        result
      );
      return result;
    } catch (error) {
      console.error(
        "Attendance Fetch Error:",
        error
      );
      return [];
    }
  };
  /* ============================================================
     LEAVE FETCH
  ============================================================ */
  const fetchLeaveRequests = async (allowedUserIds = null) => {
    try {
      const snapshot = await getDocs(
        collection(db, "leave_requests")
      );
      let records =
        snapshot.docs.map((item) => ({
          id: item.id,
          ...item.data(),
        }));
      if (
        allowedUserIds instanceof Set
      ) {
        records = records.filter(
          (record) =>
            allowedUserIds.has(
              getLeaveUserId(
                record
              )
            )
        );
      }
      setLeaveRequests(
        records
      );
    } catch (error) {
      console.error(error);
    }
  };
  /* ============================================================
     NAMES
  ============================================================ */
  const getCollegeName = (id) => {
    return (
      colleges.find(
        (college) =>
          college.id === id
      )?.name || "-"
    );
  };
  const getDepartmentName = (id) => {
    return (
      departments.find(
        (department) =>
          department.id === id
      )?.name || "-"
    );
  };
  /* ============================================================
     ROLE
  ============================================================ */
  const getRoleObject = (value) => {
    return roles.find((role) => {
      return (
        role.id === value ||
        role.value === value ||
        role.label === value ||
        role.name === value
      );
    });
  };
  const getUserRoles = (user) => {
    let result = [];
    if (
      Array.isArray(
        user.roles
      )
    ) {
      result = [...user.roles];
    }
    if (user.role) {
      result.push(
        user.role
      );
    }
    if (user.roleName) {
      result.push(
        user.roleName
      );
    }
    if (user.roleId) {
      result.push(
        user.roleId
      );
      const roleObject =
        getRoleObject(
          user.roleId
        );
      if (roleObject) {
        result.push(
          roleObject.label,
          roleObject.name,
          roleObject.value
        );
      }
    }
    return [
      ...new Set(
        result.filter(Boolean)
      ),
    ];
  };
  /* ============================================================
     ATTENDANCE STATUS HELPERS
  ============================================================ */
  const normalizeStatus = (status) => {
    return String(status || "")
      .trim()
      .toLowerCase()
      .replace(/_/g, " ");
  };
  const isPresentStatus = (status) => {
    return [
      "present",
      "p",
    ].includes(
      normalizeStatus(status)
    );
  };
  const isHalfDayStatus = (status) => {
    return [
      "half day",
      "half-day",
      "hd",
    ].includes(
      normalizeStatus(status)
    );
  };
  const isAbsentStatus = (status) => {
    return [
      "absent",
      "a",
    ].includes(
      normalizeStatus(status)
    );
  };
  const isUnpaidAttendance = (status) => {
    return [
      "lwp",
      "unpaid leave",
      "leave without pay",
    ].includes(
      normalizeStatus(status)
    );
  };
  const normalizeImportedStatus = (status) => {
    const value =
      normalizeStatus(status);
    const aliases = {
      p: "Present",
      present: "Present",
      a: "Absent",
      absent: "Absent",
      hd: "Half Day",
      "half day": "Half Day",
      "half-day": "Half Day",
      cl: "CL",
      ml: "ML",
      sl: "SL",
      el: "EL",
      pl: "PL",
      lwp: "LWP",
      "unpaid leave":
        "Unpaid Leave",
      od: "OD",
      "on duty":
        "On Duty",
      wfh: "WFH",
      "comp off":
        "Comp Off",
      holiday:
        "Holiday",
      "weekly off":
        "Weekly Off",
      leave:
        "Leave",
    };
    return (
      aliases[value] ||
      ""
    );
  };
  /* ============================================================
     LEAVE HELPERS
  ============================================================ */
  const getLeaveType = (leave) => {
    return String(
      leave.leaveType ||
      leave.type ||
      leave.leaveCategory ||
      "Leave"
    ).trim();
  };
  const getLeaveStatus = (leave) => {
    return String(
      leave.status ||
      "Pending"
    ).trim();
  };
  /* ============================================================
     LEAVE OCCURRENCES
  ============================================================ */
  const getLeaveOccurrences = (leave) => {
    const startValue =
      leave.fromDate ||
      leave.startDate ||
      leave.date;
    const endValue =
      leave.toDate ||
      leave.endDate ||
      leave.date;
    const startDateString =
      toDateString(
        startValue
      );
    const endDateString =
      toDateString(
        endValue
      );
    if (!startDateString) {
      return [];
    }
    const halfDay =
      String(
        leave.dayType || ""
      )
        .toLowerCase()
        .includes("half");
    if (
      !endDateString ||
      startDateString ===
        endDateString
    ) {
      return [
        {
          date:
            startDateString,
          days:
            halfDay
              ? 0.5
              : 1,
        },
      ];
    }
    const start =
      new Date(
        `${startDateString}T00:00:00`
      );
    const end =
      new Date(
        `${endDateString}T00:00:00`
      );
    if (
      Number.isNaN(
        start.getTime()
      ) ||
      Number.isNaN(
        end.getTime()
      )
    ) {
      return [];
    }
    const result = [];
    const cursor =
      new Date(start);
    while (
      cursor <= end
    ) {
      result.push({
        date:
          formatDateObject(
            cursor
          ),
        days:
          1,
      });
      cursor.setDate(
        cursor.getDate() + 1
      );
    }
    return result;
  };
  /* ============================================================
     LEAVE SUMMARY
  ============================================================ */
  const formatLeaveCounts = (
    counts
  ) => {
    const entries =
      Object.entries(
        counts
      );
    if (
      entries.length === 0
    ) {
      return "-";
    }
    return entries
      .map(
        ([type, count]) => {
          const formatted =
            Number(count) % 1 === 0
              ? Number(count).toFixed(0)
              : Number(count).toFixed(1);
          return `${type}-${formatted}`;
        }
      )
      .join(", ");
  };
  /* ============================================================
     AVAILABLE DEPARTMENTS
  ============================================================ */
  const availableDepartments =
    useMemo(() => {
      if (!collegeId) {
        return departments;
      }
      return departments.filter(
        (department) =>
          department.collegeId ===
          collegeId
      );
    }, [
      departments,
      collegeId,
    ]);
  /* ============================================================
     SELECT EMPLOYEES
  ============================================================ */
  const getSelectedUsersForFilters = (
    activeCollegeId,
    activeDepartmentId,
    activeRoleId
  ) => {
    let selectedUsers =
      users.filter(
        (user) =>
          user.collegeId ===
          activeCollegeId
      );
    if (
      activeDepartmentId
    ) {
      selectedUsers =
        selectedUsers.filter(
          (user) =>
            user.departmentId ===
            activeDepartmentId
        );
    }
    if (activeRoleId) {
      const selectedRole =
        roles.find(
          (role) =>
            role.id ===
            activeRoleId
        );
      const possibleRoles = [
        activeRoleId,
        selectedRole?.id,
        selectedRole?.label,
        selectedRole?.name,
        selectedRole?.value,
      ]
        .filter(Boolean)
        .map(
          (value) =>
            String(value)
              .toLowerCase()
        );
      selectedUsers =
        selectedUsers.filter(
          (user) => {
            const employeeRoles =
              getUserRoles(user)
                .map(
                  (value) =>
                    String(value)
                      .toLowerCase()
                );
            return possibleRoles.some(
              (value) =>
                employeeRoles.includes(
                  value
                )
            );
          }
        );
    }
    return selectedUsers;
  };
  /* ============================================================
     PAYROLL BUILDER
  ============================================================ */
  const buildPayroll = (
    sourceAttendance = attendanceRecords,
    existingPayroll = payroll,
    config = {}
  ) => {
    const activeCollegeId =
      config.collegeId !== undefined
        ? config.collegeId
        : collegeId;
    const activeDepartmentId =
      config.departmentId !== undefined
        ? config.departmentId
        : departmentId;
    const activeRoleId =
      config.roleId !== undefined
        ? config.roleId
        : roleId;
    const activeMonth =
      config.month !== undefined
        ? config.month
        : month;
    const activeWorkingDays =
      Number(
        config.workingDays !== undefined
          ? config.workingDays
          : workingDays
      );
    if (
      !activeCollegeId ||
      !activeMonth ||
      activeWorkingDays <= 0
    ) {
      return [];
    }
    const selectedUsers =
      getSelectedUsersForFilters(
        activeCollegeId,
        activeDepartmentId,
        activeRoleId
      );
    return selectedUsers.map(
      (user) => {
        /* ======================================================
           ATTENDANCE FOR MONTH
        ====================================================== */
        const userAttendance =
          sourceAttendance.filter(
            (attendance) => {
              return (
                getAttendanceUserId(
                  attendance
                ) ===
                  user.id &&
                toDateString(
                  attendance.date
                ).startsWith(
                  activeMonth
                )
              );
            }
          );
        /*
         * These are MONTHLY DAYS.
         */
        const presentDays =
          userAttendance.filter(
            (attendance) =>
              isPresentStatus(
                attendance.status
              )
          ).length;
        const halfDays =
          userAttendance.filter(
            (attendance) =>
              isHalfDayStatus(
                attendance.status
              )
          ).length;
        const absentDays =
          userAttendance.filter(
            (attendance) =>
              isAbsentStatus(
                attendance.status
              )
          ).length;
        const attendanceUnpaidDays =
          userAttendance.filter(
            (attendance) =>
              isUnpaidAttendance(
                attendance.status
              )
          ).length;
        /* ======================================================
           LEAVES
        ====================================================== */
        const userLeaves =
          leaveRequests.filter(
            (leave) => {
              if (
                getLeaveUserId(
                  leave
                ) !== user.id
              ) {
                return false;
              }
              return getLeaveOccurrences(
                leave
              ).some(
                (occurrence) =>
                  occurrence.date.startsWith(
                    activeMonth
                  )
              );
            }
          );
        /* ======================================================
           APPLIED LEAVE COUNTS
        ====================================================== */
        const appliedLeaveCounts = {};
        userLeaves.forEach(
          (leave) => {
            const leaveType =
              getLeaveType(
                leave
              );
            const leaveDays =
              getLeaveOccurrences(
                leave
              )
                .filter(
                  (occurrence) =>
                    occurrence.date.startsWith(
                      activeMonth
                    )
                )
                .reduce(
                  (sum, occurrence) =>
                    sum +
                    occurrence.days,
                  0
                );
            appliedLeaveCounts[
              leaveType
            ] =
              (
                appliedLeaveCounts[
                  leaveType
                ] || 0
              ) +
              leaveDays;
          }
        );
        const appliedLeaveSummary =
          formatLeaveCounts(
            appliedLeaveCounts
          );
        /* ======================================================
           APPROVED LEAVES
        ====================================================== */
        const approvedLeaves =
          userLeaves.filter(
            (leave) =>
              getLeaveStatus(
                leave
              ).toLowerCase() ===
              "approved"
          );
        const approvedLeaveCounts = {};
        approvedLeaves.forEach(
          (leave) => {
            const leaveType =
              getLeaveType(
                leave
              );
            const days =
              getLeaveOccurrences(
                leave
              )
                .filter(
                  (occurrence) =>
                    occurrence.date.startsWith(
                      activeMonth
                    )
                )
                .reduce(
                  (sum, occurrence) =>
                    sum +
                    occurrence.days,
                  0
                );
            approvedLeaveCounts[
              leaveType
            ] =
              (
                approvedLeaveCounts[
                  leaveType
                ] || 0
              ) +
              days;
          }
        );
        const approvedLeaveSummary =
          formatLeaveCounts(
            approvedLeaveCounts
          );
        /* ======================================================
           LEAVE STATUS SUMMARY
        ====================================================== */
        const leaveStatusCounts = {};
        userLeaves.forEach(
          (leave) => {
            const status =
              getLeaveStatus(
                leave
              );
            const days =
              getLeaveOccurrences(
                leave
              )
                .filter(
                  (occurrence) =>
                    occurrence.date.startsWith(
                      activeMonth
                    )
                )
                .reduce(
                  (sum, occurrence) =>
                    sum +
                    occurrence.days,
                  0
                );
            leaveStatusCounts[
              status
            ] =
              (
                leaveStatusCounts[
                  status
                ] || 0
              ) +
              days;
          }
        );
        const leaveStatusSummary =
          formatLeaveCounts(
            leaveStatusCounts
          );
        /* ======================================================
           TOTAL APPROVED LEAVE
        ====================================================== */
        const totalApprovedLeaveDays =
          approvedLeaves.reduce(
            (total, leave) => {
              const days =
                getLeaveOccurrences(
                  leave
                )
                  .filter(
                    (occurrence) =>
                      occurrence.date.startsWith(
                        activeMonth
                      )
                  )
                  .reduce(
                    (sum, occurrence) =>
                      sum +
                      occurrence.days,
                    0
                  );
              return total + days;
            },
            0
          );
        /* ======================================================
           UNPAID LEAVES
        ====================================================== */
        const unpaidLeaves =
          approvedLeaves.filter(
            (leave) => {
              const type =
                getLeaveType(
                  leave
                ).toLowerCase();
              return [
                "unpaid",
                "unpaid leave",
                "lwp",
                "leave without pay",
              ].includes(
                type
              );
            }
          );
        const unpaidLeaveDays =
          unpaidLeaves.reduce(
            (total, leave) => {
              const days =
                getLeaveOccurrences(
                  leave
                )
                  .filter(
                    (occurrence) =>
                      occurrence.date.startsWith(
                        activeMonth
                      )
                  )
                  .reduce(
                    (sum, occurrence) =>
                      sum +
                      occurrence.days,
                    0
                  );
              return total + days;
            },
            0
          );
        /* ======================================================
           SALARY
        ====================================================== */
        const basicSalary =
          Number(
            user.salary ||
            user.basicSalary ||
            0
          );
        const perDaySalary =
          basicSalary /
          activeWorkingDays;
        /*
         * Absent  = 1 day
         * HalfDay = 0.5 day
         * LWP     = 1 day
         */
        const attendanceDeductionDays =
          absentDays +
          halfDays * 0.5 +
          attendanceUnpaidDays;
        /* ======================================================
           AVOID DOUBLE LWP DEDUCTION
        ====================================================== */
        let additionalUnpaidLeaveDays =
          0;
        unpaidLeaves.forEach(
          (leave) => {
            const occurrences =
              getLeaveOccurrences(
                leave
              ).filter(
                (occurrence) =>
                  occurrence.date.startsWith(
                    activeMonth
                  )
              );
            occurrences.forEach(
              (occurrence) => {
                const attendance =
                  userAttendance.find(
                    (record) =>
                      toDateString(
                        record.date
                      ) ===
                      occurrence.date
                  );
                let alreadyDeducted =
                  0;
                if (attendance) {
                  if (
                    isAbsentStatus(
                      attendance.status
                    ) ||
                    isUnpaidAttendance(
                      attendance.status
                    )
                  ) {
                    alreadyDeducted =
                      1;
                  } else if (
                    isHalfDayStatus(
                      attendance.status
                    )
                  ) {
                    alreadyDeducted =
                      0.5;
                  }
                }
                additionalUnpaidLeaveDays +=
                  Math.max(
                    0,
                    occurrence.days -
                    alreadyDeducted
                  );
              }
            );
          }
        );
        const automaticDeductionDays =
          attendanceDeductionDays +
          additionalUnpaidLeaveDays;
        const autoDeduction =
          automaticDeductionDays *
          perDaySalary;
        /* ======================================================
           MANUAL DEDUCTION
        ====================================================== */
        const oldRow =
          existingPayroll.find(
            (row) =>
              row.userId ===
              user.id
          );
        const deductionEdited =
          oldRow?.deductionEdited ===
          true;
        const finalDeduction =
          deductionEdited
            ? Number(
                oldRow.finalDeduction ||
                0
              )
            : autoDeduction;
        const deductionRemark =
          oldRow?.deductionRemark ||
          "";
        const netSalary =
          Math.max(
            0,
            basicSalary -
            finalDeduction
          );
        /* ======================================================
           UNMARKED DAYS
        ====================================================== */
        const coveredDates =
          new Set();
        userAttendance.forEach(
          (attendance) => {
            const date =
              toDateString(
                attendance.date
              );
            if (date) {
              coveredDates.add(
                date
              );
            }
          }
        );
        approvedLeaves.forEach(
          (leave) => {
            getLeaveOccurrences(
              leave
            )
              .filter(
                (occurrence) =>
                  occurrence.date.startsWith(
                    activeMonth
                  )
              )
              .forEach(
                (occurrence) =>
                  coveredDates.add(
                    occurrence.date
                  )
              );
          }
        );
        const unmarkedDays =
          Math.max(
            0,
            activeWorkingDays -
            coveredDates.size
          );
        /* ======================================================
           USER DETAILS
        ====================================================== */
        const facultyCode =
          user.facultyCode ||
          user.employeeCode ||
          user.employeeId ||
          "-";
        const employeeRoles =
          getUserRoles(
            user
          )
            .filter(Boolean)
            .join(", ");
        return {
          userId:
            user.id,
          name:
            user.name ||
            user.facultyName ||
            user.fullName ||
            user.displayName ||
            user.userName ||
            "-",
          email:
            user.email ||
            "-",
          facultyCode,
          roles:
            employeeRoles ||
            "-",
          collegeId:
            user.collegeId ||
            "",
          departmentId:
            user.departmentId ||
            "",
          departmentName:
            getDepartmentName(
              user.departmentId
            ),
          basicSalary,
          workingDays:
            activeWorkingDays,
          perDaySalary,
          /*
           * MONTHLY attendance totals
           */
          presentDays,
          halfDays,
          absentDays,
          attendanceUnpaidDays,
          totalApprovedLeaveDays,
          appliedLeaveSummary,
          approvedLeaveSummary,
          leaveStatusSummary,
          unpaidLeaveDays,
          attendanceDeductionDays,
          additionalUnpaidLeaveDays,
          automaticDeductionDays,
          autoDeduction,
          finalDeduction,
          deductionEdited,
          deductionRemark,
          unmarkedDays,
          netSalary,
        };
      }
    );
  };
  /* ============================================================
     BUILD PREVIEW ATTENDANCE
     Replaces attendance only for currently selected date.
  ============================================================ */
  const buildPreviewAttendanceSource = (
    attendanceState,
    selectedDate = attendanceDate
  ) => {
    if (!selectedDate) {
      return attendanceRecords;
    }
    const baseRecords =
      attendanceRecords.filter(
        (record) => {
          const userId =
            getAttendanceUserId(
              record
            );
          const date =
            toDateString(
              record.date
            );
          const replacement =
            attendanceState[
              userId
            ];
          /*
           * If this faculty has a status in dropdown,
           * replace the saved record for this date.
           */
          if (
            date ===
              selectedDate &&
            replacement?.status
          ) {
            return false;
          }
          return true;
        }
      );
    const previewRecords =
      Object.entries(
        attendanceState
      )
        .filter(
          ([, attendance]) =>
            attendance?.status
        )
        .map(
          ([userId, attendance]) => ({
            userId,
            date:
              selectedDate,
            status:
              attendance.status,
            checkIn:
              attendance.checkIn ||
              "",
            checkOut:
              attendance.checkOut ||
              "",
            remarks:
              attendance.remarks ||
              "",
            source:
              "PREVIEW",
          })
        );
    return [
      ...baseRecords,
      ...previewRecords,
    ];
  };
  /* ============================================================
     GENERATE PAYROLL
  ============================================================ */
  const generatePayroll = () => {
    if (!canView) {
      alert(
        "You do not have View permission."
      );
      return;
    }
    if (!collegeId) {
      alert(
        "Please select College."
      );
      return;
    }
    if (
      !canAccessCollege(
        collegeId
      )
    ) {
      alert(
        "You cannot generate payroll for another college."
      );
      return;
    }
    if (!month) {
      alert(
        "Please select Month."
      );
      return;
    }
    if (
      !workingDays ||
      Number(workingDays) <= 0
    ) {
      alert(
        "Please enter Working Days."
      );
      return;
    }
    setLoadedSavedPayrollId(
      ""
    );
    setLoadedSavedPayrollTitle(
      ""
    );
    setSelectedSavedPayrollId(
      ""
    );
    const result =
      buildPayroll(
        attendanceRecords,
        []
      );
    setPayroll(
      result
    );
    if (
      !attendanceDate ||
      !attendanceDate.startsWith(
        month
      )
    ) {
      setAttendanceDate(
        `${month}-01`
      );
    }
  };
  /* ============================================================
     QUICK ATTENDANCE INITIALIZATION
  ============================================================ */
  const payrollUserKey =
    useMemo(
      () =>
        payroll
          .map(
            (row) =>
              row.userId
          )
          .join("|"),
      [payroll]
    );
  useEffect(() => {
    if (
      suppressAttendanceInitRef.current
    ) {
      suppressAttendanceInitRef.current =
        false;
      return;
    }
    if (
      !attendanceDate ||
      payroll.length === 0
    ) {
      return;
    }
    const values = {};
    payroll.forEach(
      (row) => {
        const record =
          attendanceRecords.find(
            (attendance) => {
              return (
                getAttendanceUserId(
                  attendance
                ) ===
                  row.userId &&
                toDateString(
                  attendance.date
                ) ===
                  attendanceDate
              );
            }
          );
        values[
          row.userId
        ] = {
          status:
            record?.status ||
            "",
          checkIn:
            record?.checkIn ||
            "",
          checkOut:
            record?.checkOut ||
            "",
          remarks:
            record?.remarks ||
            "",
        };
      }
    );
    setQuickAttendance(
      values
    );
  }, [
    attendanceDate,
    attendanceRecords,
    payrollUserKey,
  ]);
  /* ============================================================
     SEARCH
  ============================================================ */
  const filteredPayroll =
    useMemo(() => {
      const search =
        searchText
          .trim()
          .toLowerCase();
      if (!search) {
        return payroll;
      }
      return payroll.filter(
        (row) => {
          return (
            row.name
              .toLowerCase()
              .includes(search) ||
            row.email
              .toLowerCase()
              .includes(search) ||
            row.facultyCode
              .toLowerCase()
              .includes(search) ||
            row.departmentName
              .toLowerCase()
              .includes(search) ||
            row.roles
              .toLowerCase()
              .includes(search) ||
            row.appliedLeaveSummary
              .toLowerCase()
              .includes(search)
          );
        }
      );
    }, [
      payroll,
      searchText,
    ]);
  /* ============================================================
     MONTHLY PAYROLL SUMMARY
     Used for salary figures only.
  ============================================================ */
  const payrollSummary =
    useMemo(() => {
      return payroll.reduce(
        (result, row) => {
          result.totalEmployees +=
            1;
          result.totalSalary +=
            Number(
              row.basicSalary ||
              0
            );
          result.totalAutoDeduction +=
            Number(
              row.autoDeduction ||
              0
            );
          result.totalDeduction +=
            Number(
              row.finalDeduction ||
              0
            );
          result.totalNetSalary +=
            Number(
              row.netSalary ||
              0
            );
          return result;
        },
        {
          totalEmployees: 0,
          totalSalary: 0,
          totalAutoDeduction: 0,
          totalDeduction: 0,
          totalNetSalary: 0,
        }
      );
    }, [payroll]);
  /* ============================================================
     DAILY HEADCOUNT SUMMARY
     THIS FIXES:
     6 Employees -> Present 7 / Absent 4
     Each faculty contributes to ONLY ONE status
     for the selected attendanceDate.
  ============================================================ */
  const dailyAttendanceSummary =
    useMemo(() => {
      const result = {
        employees:
          payroll.length,
        present:
          0,
        halfDay:
          0,
        absent:
          0,
        leave:
          0,
        other:
          0,
        unmarked:
          0,
      };
      payroll.forEach(
        (row) => {
          const attendance =
            quickAttendance[
              row.userId
            ];
          const status =
            attendance?.status ||
            "";
          const normalized =
            normalizeStatus(
              status
            );
          if (!normalized) {
            result.unmarked +=
              1;
            return;
          }
          if (
            isPresentStatus(
              status
            )
          ) {
            result.present +=
              1;
            return;
          }
          if (
            isHalfDayStatus(
              status
            )
          ) {
            result.halfDay +=
              1;
            return;
          }
          if (
            isAbsentStatus(
              status
            )
          ) {
            result.absent +=
              1;
            return;
          }
          if (
            [
              "cl",
              "ml",
              "sl",
              "el",
              "pl",
              "lwp",
              "unpaid leave",
              "leave",
            ].includes(
              normalized
            )
          ) {
            result.leave +=
              1;
            return;
          }
          result.other +=
            1;
        }
      );
      return result;
    }, [
      payroll,
      quickAttendance,
    ]);
  /* ============================================================
     QUICK ATTENDANCE CHANGE
     IMMEDIATE PAYROLL RECALCULATION
  ============================================================ */
  const updateQuickAttendance = (
    userId,
    field,
    value
  ) => {
    const payrollRow =
      payroll.find(
        (row) =>
          row.userId === userId
      );
    if (
      !payrollRow ||
      !canChangeAttendanceRow(
        payrollRow
      )
    ) {
      alert(
        hasSavedAttendance(userId)
          ? "Edit permission is required to modify existing attendance."
          : "Add permission is required to create new attendance."
      );
      return;
    }
    const oldAttendance =
      quickAttendance[
        userId
      ] || {
        status: "",
        checkIn: "",
        checkOut: "",
        remarks: "",
      };
    let updatedAttendance = {
      ...oldAttendance,
      [field]:
        value,
    };
    if (
      field === "status" &&
      [
        "Absent",
        "CL",
        "ML",
        "SL",
        "EL",
        "PL",
        "LWP",
        "Unpaid Leave",
        "Holiday",
        "Weekly Off",
        "Leave",
      ].includes(value)
    ) {
      updatedAttendance = {
        ...updatedAttendance,
        checkIn:
          "",
        checkOut:
          "",
      };
    }
    const updatedState = {
      ...quickAttendance,
      [userId]:
        updatedAttendance,
    };
    setQuickAttendance(
      updatedState
    );
    /*
     * If status changes,
     * immediately recalculate:
     *
     * P
     * A
     * HD
     * Auto Deduction
     * Net Salary
     */
    if (
      field === "status"
    ) {
      const previewRecords =
        buildPreviewAttendanceSource(
          updatedState
        );
      setPayroll(
        (currentPayroll) =>
          buildPayroll(
            previewRecords,
            currentPayroll
          )
      );
    }
  };
  /* ============================================================
     FAST TAB
  ============================================================ */
  const handleAttendanceTab = (
    event,
    userId
  ) => {
    if (
      event.key !== "Tab"
    ) {
      return;
    }
    const currentIndex =
      filteredPayroll.findIndex(
        (row) =>
          row.userId ===
          userId
      );
    if (
      currentIndex === -1
    ) {
      return;
    }
    const nextIndex =
      event.shiftKey
        ? currentIndex - 1
        : currentIndex + 1;
    if (
      nextIndex < 0 ||
      nextIndex >=
        filteredPayroll.length
    ) {
      return;
    }
    const nextUserId =
      filteredPayroll[
        nextIndex
      ].userId;
    const nextSelect =
      attendanceSelectRefs.current[
        nextUserId
      ];
    if (nextSelect) {
      event.preventDefault();
      nextSelect.focus();
    }
  };
  /* ============================================================
     MARK ALL PRESENT
  ============================================================ */
  const markAllPresent = () => {
    if (!attendanceDate) {
      alert(
        "Select Attendance Date."
      );
      return;
    }
    const updated = {
      ...quickAttendance,
    };
    let changed = 0;
    payroll.forEach(
      (row) => {
        if (
          !canChangeAttendanceRow(
            row
          )
        ) {
          return;
        }
        changed += 1;
        updated[
          row.userId
        ] = {
          ...(updated[
            row.userId
          ] || {}),
          status:
            "Present",
          checkIn:
            updated[
              row.userId
            ]?.checkIn ||
            "",
          checkOut:
            updated[
              row.userId
            ]?.checkOut ||
            "",
          remarks:
            updated[
              row.userId
            ]?.remarks ||
            "",
        };
      }
    );
    if (!changed) {
      alert(
        "No attendance rows are editable with your current Add/Edit permissions."
      );
      return;
    }
    setQuickAttendance(
      updated
    );
    const previewRecords =
      buildPreviewAttendanceSource(
        updated
      );
    setPayroll(
      (currentPayroll) =>
        buildPayroll(
          previewRecords,
          currentPayroll
        )
    );
  };
  /* ============================================================
     MARK ALL ABSENT
  ============================================================ */
  const markAllAbsent = () => {
    if (!attendanceDate) {
      alert(
        "Select Attendance Date."
      );
      return;
    }
    const updated = {
      ...quickAttendance,
    };
    let changed = 0;
    payroll.forEach(
      (row) => {
        if (
          !canChangeAttendanceRow(
            row
          )
        ) {
          return;
        }
        changed += 1;
        updated[
          row.userId
        ] = {
          status:
            "Absent",
          checkIn:
            "",
          checkOut:
            "",
          remarks:
            updated[
              row.userId
            ]?.remarks ||
            "",
        };
      }
    );
    if (!changed) {
      alert(
        "No attendance rows are editable with your current Add/Edit permissions."
      );
      return;
    }
    setQuickAttendance(
      updated
    );
    const previewRecords =
      buildPreviewAttendanceSource(
        updated
      );
    setPayroll(
      (currentPayroll) =>
        buildPayroll(
          previewRecords,
          currentPayroll
        )
    );
  };
  /* ============================================================
     SAVE SINGLE ATTENDANCE
  ============================================================ */
  const saveSingleAttendance = async (
    row
  ) => {
    if (
      !canAccessPayrollRow(row)
    ) {
      alert(
        "You cannot save attendance for this employee."
      );
      return;
    }
    if (
      !canChangeAttendanceRow(row)
    ) {
      alert(
        hasSavedAttendance(row.userId)
          ? "Edit permission is required to update existing attendance."
          : "Add permission is required to create attendance."
      );
      return;
    }
    if (!attendanceDate) {
      alert(
        "Select Attendance Date."
      );
      return;
    }
    const attendance =
      quickAttendance[
        row.userId
      ];
    if (
      !attendance?.status
    ) {
      alert(
        `Select attendance status for ${row.name}.`
      );
      return;
    }
    try {
      setLoading(true);
      const attendanceId =
        `${attendanceDate}_${row.userId}`;
      await setDoc(
        doc(
          db,
          "attendance_logs",
          attendanceId
        ),
        {
          userId:
            row.userId,
          userName:
            row.name,
          employeeCode:
            row.facultyCode === "-"
              ? ""
              : row.facultyCode,
          roleName:
            row.roles,
          collegeId:
            row.collegeId,
          departmentId:
            row.departmentId,
          date:
            attendanceDate,
          status:
            attendance.status,
          checkIn:
            attendance.checkIn ||
            "",
          checkOut:
            attendance.checkOut ||
            "",
          remarks:
            attendance.remarks ||
            "",
          source:
            "MANUAL_PAYROLL",
          lastUpdatedSource:
            "MANUAL_PAYROLL",
          updatedAt:
            serverTimestamp(),
        },
        {
          merge: true,
        }
      );
      const records =
        await fetchAttendance(
          new Set(
            users.map(
              (user) => user.id
            )
          )
        );
      setPayroll(
        (currentPayroll) =>
          buildPayroll(
            records,
            currentPayroll
          )
      );
      alert(
        `${row.name} attendance saved.`
      );
    } catch (error) {
      console.error(error);
      alert(
        error.message
      );
    } finally {
      setLoading(false);
    }
  };
  /* ============================================================
     SAVE ALL ATTENDANCE
  ============================================================ */
  const saveAllAttendance = async () => {
    if (
      !canAccessCollege(
        collegeId
      )
    ) {
      alert(
        "You cannot save attendance for another college."
      );
      return;
    }
    if (!attendanceDate) {
      alert(
        "Select Attendance Date."
      );
      return;
    }
    if (
      payroll.length === 0
    ) {
      return;
    }
    const editableRows =
      payroll.filter(
        (row) =>
          canChangeAttendanceRow(
            row
          )
      );
    if (!editableRows.length) {
      alert(
        "No attendance rows are editable with your current Add/Edit permissions."
      );
      return;
    }
    const blankAttendance =
      editableRows.filter(
        (row) =>
          !quickAttendance[
            row.userId
          ]?.status
      );
    if (
      blankAttendance.length > 0
    ) {
      alert(
        `${blankAttendance.length} faculty/staff still have blank attendance.`
      );
      return;
    }
    if (
      !window.confirm(
        `Save attendance for ${editableRows.length} editable faculty/staff record(s)?`
      )
    ) {
      return;
    }
    try {
      setLoading(true);
      const batch =
        writeBatch(db);
      editableRows.forEach(
        (row) => {
          const attendance =
            quickAttendance[
              row.userId
            ];
          const attendanceId =
            `${attendanceDate}_${row.userId}`;
          const reference =
            doc(
              db,
              "attendance_logs",
              attendanceId
            );
          batch.set(
            reference,
            {
              userId:
                row.userId,
              userName:
                row.name,
              employeeCode:
                row.facultyCode === "-"
                  ? ""
                  : row.facultyCode,
              roleName:
                row.roles,
              collegeId:
                row.collegeId,
              departmentId:
                row.departmentId,
              date:
                attendanceDate,
              status:
                attendance.status,
              checkIn:
                attendance.checkIn ||
                "",
              checkOut:
                attendance.checkOut ||
                "",
              remarks:
                attendance.remarks ||
                "",
              source:
                "MANUAL_PAYROLL",
              lastUpdatedSource:
                "MANUAL_PAYROLL",
              updatedAt:
                serverTimestamp(),
            },
            {
              merge: true,
            }
          );
        }
      );
      await batch.commit();
      const records =
        await fetchAttendance(
          new Set(
            users.map(
              (user) => user.id
            )
          )
        );
      setPayroll(
        (currentPayroll) =>
          buildPayroll(
            records,
            currentPayroll
          )
      );
      alert(
        "Attendance saved successfully."
      );
    } catch (error) {
      console.error(error);
      alert(
        error.message
      );
    } finally {
      setLoading(false);
    }
  };
  /* ============================================================
     DEDUCTION EDIT
  ============================================================ */
  const changeFinalDeduction = (
    userId,
    value
  ) => {
    const row =
      payroll.find(
        (item) =>
          item.userId === userId
      );
    if (
      !canEdit ||
      !canAccessPayrollRow(row)
    ) {
      alert(
        "Edit permission is required to change payroll deductions."
      );
      return;
    }
    const deduction =
      Number(
        value || 0
      );
    setPayroll(
      (previous) =>
        previous.map(
          (row) => {
            if (
              row.userId !==
              userId
            ) {
              return row;
            }
            return {
              ...row,
              finalDeduction:
                deduction,
              deductionEdited:
                true,
              netSalary:
                Math.max(
                  0,
                  row.basicSalary -
                  deduction
                ),
            };
          }
        )
    );
  };
  const changeDeductionRemark = (
    userId,
    value
  ) => {
    const row =
      payroll.find(
        (item) =>
          item.userId === userId
      );
    if (
      !canEdit ||
      !canAccessPayrollRow(row)
    ) {
      alert(
        "Edit permission is required to change deduction remarks."
      );
      return;
    }
    setPayroll(
      (previous) =>
        previous.map(
          (row) => {
            if (
              row.userId !==
              userId
            ) {
              return row;
            }
            return {
              ...row,
              deductionRemark:
                value,
            };
          }
        )
    );
  };
  const resetDeduction = (
    userId
  ) => {
    const row =
      payroll.find(
        (item) =>
          item.userId === userId
      );
    if (
      !canEdit ||
      !canAccessPayrollRow(row)
    ) {
      alert(
        "Edit permission is required to reset deductions."
      );
      return;
    }
    setPayroll(
      (previous) =>
        previous.map(
          (row) => {
            if (
              row.userId !==
              userId
            ) {
              return row;
            }
            return {
              ...row,
              finalDeduction:
                row.autoDeduction,
              deductionEdited:
                false,
              netSalary:
                Math.max(
                  0,
                  row.basicSalary -
                  row.autoDeduction
                ),
            };
          }
        )
    );
  };
  /* ============================================================
     SAVED PAYROLL FETCH
  ============================================================ */
  const fetchSavedRecordsForCollege = async (
    selectedCollegeId,
    showTable = false,
    explicitScopedCollegeId = ""
  ) => {
    if (!canView) {
      setSavedRecords([]);
      return [];
    }
    if (isFacultyRole) {
      setSavedRecords([]);
      setShowSavedRecords(false);
      return [];
    }
    if (!selectedCollegeId) {
      setSavedRecords([]);
      return [];
    }
    if (
      !canAccessCollege(
        selectedCollegeId,
        explicitScopedCollegeId
      )
    ) {
      alert(
        "You cannot view saved payroll from another college."
      );
      setSavedRecords([]);
      return [];
    }
    try {
      const savedQuery =
        query(
          collection(
            db,
            "payroll_records"
          ),
          where(
            "collegeId",
            "==",
            selectedCollegeId
          )
        );
      const snapshot =
        await getDocs(
          savedQuery
        );
      const records =
        snapshot.docs.map(
          (item) => ({
            id:
              item.id,
            ...item.data(),
          })
        );
      records.sort(
        (a, b) =>
          Number(
            b.updatedAt?.seconds ||
            b.createdAt?.seconds ||
            0
          ) -
          Number(
            a.updatedAt?.seconds ||
            a.createdAt?.seconds ||
            0
          )
      );
      setSavedRecords(
        records
      );
      if (showTable) {
        setShowSavedRecords(
          true
        );
      }
      return records;
    } catch (error) {
      console.error(error);
      return [];
    }
  };
  /* ============================================================
     LOAD SAVED PAYROLL
  ============================================================ */
  const loadSavedPayroll = (
    record
  ) => {
    if (!canView) {
      alert(
        "You do not have View permission."
      );
      return;
    }
    if (!record) {
      return;
    }
    if (
      !canAccessCollege(
        record.collegeId ||
        collegeId
      )
    ) {
      alert(
        "You cannot load payroll from another college."
      );
      return;
    }
    suppressAttendanceInitRef.current =
      true;
    const savedCollege =
      record.collegeId ||
      collegeId;
    const savedDepartment =
      record.departmentId ||
      "";
    const savedRole =
      record.roleId ||
      "";
    const savedMonth =
      record.month ||
      "";
    const savedWorkingDays =
      Number(
        record.workingDays ||
        0
      );
    const savedAttendanceDate =
      record.attendanceDate ||
      (
        savedMonth
          ? `${savedMonth}-01`
          : ""
      );
    setCollegeId(
      savedCollege
    );
    setDepartmentId(
      savedDepartment
    );
    setRoleId(
      savedRole
    );
    setMonth(
      savedMonth
    );
    setWorkingDays(
      String(
        savedWorkingDays
      )
    );
    setAttendanceDate(
      savedAttendanceDate
    );
    /*
     * Keep ID so UPDATE button becomes available.
     */
    setLoadedSavedPayrollId(
      record.id
    );
    setLoadedSavedPayrollTitle(
      record.title ||
      "Saved Payroll"
    );
    setSelectedSavedPayrollId(
      record.id
    );
    /*
     * New records contain exact payroll snapshot.
     */
    let loadedPayroll =
      [];
    if (
      Number(
        record.schemaVersion ||
        0
      ) >= 4 &&
      Array.isArray(
        record.records
      )
    ) {
      loadedPayroll =
        record.records;
    } else {
      /*
       * Old saved payroll:
       * recalculate from actual attendance
       * instead of trusting old P/A values.
       */
      loadedPayroll =
        buildPayroll(
          attendanceRecords,
          Array.isArray(
            record.records
          )
            ? record.records
            : [],
          {
            collegeId:
              savedCollege,
            departmentId:
              savedDepartment,
            roleId:
              savedRole,
            month:
              savedMonth,
            workingDays:
              savedWorkingDays,
          }
        );
    }
    loadedPayroll =
      loadedPayroll.filter(
        (row) =>
          canAccessPayrollRow(row)
      );
    setPayroll(
      loadedPayroll
    );
    /*
     * Restore attendance snapshot.
     */
    if (
      record.attendanceSnapshot &&
      typeof record.attendanceSnapshot ===
        "object"
    ) {
      const allowedUserIds =
        new Set(
          loadedPayroll.map(
            (row) => row.userId
          )
        );
      const scopedSnapshot =
        Object.fromEntries(
          Object.entries(
            record.attendanceSnapshot
          ).filter(
            ([userId]) =>
              allowedUserIds.has(
                userId
              )
          )
        );
      setQuickAttendance(
        scopedSnapshot
      );
    } else {
      const snapshot = {};
      loadedPayroll.forEach(
        (row) => {
          const attendance =
            attendanceRecords.find(
              (item) => {
                return (
                  getAttendanceUserId(
                    item
                  ) ===
                    row.userId &&
                  toDateString(
                    item.date
                  ) ===
                    savedAttendanceDate
                );
              }
            );
          snapshot[
            row.userId
          ] = {
            status:
              attendance?.status ||
              "",
            checkIn:
              attendance?.checkIn ||
              "",
            checkOut:
              attendance?.checkOut ||
              "",
            remarks:
              attendance?.remarks ||
              "",
          };
        }
      );
      setQuickAttendance(
        snapshot
      );
    }
    setShowSavedRecords(
      false
    );
  };
  const handleLoadSelectedPayroll = () => {
    if (
      !selectedSavedPayrollId
    ) {
      alert(
        "Select a Saved Payroll."
      );
      return;
    }
    const record =
      savedRecords.find(
        (item) =>
          item.id ===
          selectedSavedPayrollId
      );
    if (!record) {
      alert(
        "Saved Payroll not found."
      );
      return;
    }
    loadSavedPayroll(
      record
    );
  };
  /* ============================================================
     PAYLOAD FOR SAVED PAYROLL
     Used by both:
     SAVE NEW
     UPDATE EXISTING
  ============================================================ */
  const createPayrollPayload = (
    title,
    status
  ) => {
    /*
     * Apply current dropdown changes before saving.
     */
    const previewAttendance =
      buildPreviewAttendanceSource(
        quickAttendance
      );
    const payrollToSave =
      buildPayroll(
        previewAttendance,
        payroll
      );
    const totals =
      payrollToSave.reduce(
        (result, row) => {
          result.totalSalary +=
            Number(
              row.basicSalary ||
              0
            );
          result.totalAutoDeduction +=
            Number(
              row.autoDeduction ||
              0
            );
          result.totalDeduction +=
            Number(
              row.finalDeduction ||
              0
            );
          result.totalNetSalary +=
            Number(
              row.netSalary ||
              0
            );
          return result;
        },
        {
          totalSalary:
            0,
          totalAutoDeduction:
            0,
          totalDeduction:
            0,
          totalNetSalary:
            0,
        }
      );
    /*
     * Daily headcount.
     *
     * Never larger than total employees.
     */
    let dailyPresent =
      0;
    let dailyHalfDay =
      0;
    let dailyAbsent =
      0;
    let dailyLeave =
      0;
    let dailyOther =
      0;
    let dailyUnmarked =
      0;
    payrollToSave.forEach(
      (row) => {
        const status =
          quickAttendance[
            row.userId
          ]?.status ||
          "";
        const normalized =
          normalizeStatus(
            status
          );
        if (!normalized) {
          dailyUnmarked +=
            1;
        } else if (
          isPresentStatus(
            status
          )
        ) {
          dailyPresent +=
            1;
        } else if (
          isHalfDayStatus(
            status
          )
        ) {
          dailyHalfDay +=
            1;
        } else if (
          isAbsentStatus(
            status
          )
        ) {
          dailyAbsent +=
            1;
        } else if (
          [
            "cl",
            "ml",
            "sl",
            "el",
            "pl",
            "lwp",
            "unpaid leave",
            "leave",
          ].includes(
            normalized
          )
        ) {
          dailyLeave +=
            1;
        } else {
          dailyOther +=
            1;
        }
      }
    );
    return {
      payrollToSave,
      payload: {
        schemaVersion:
          4,
        title,
        status,
        collegeId,
        collegeName:
          getCollegeName(
            collegeId
          ),
        departmentId,
        departmentName:
          departmentId
            ? getDepartmentName(
                departmentId
              )
            : "All Departments",
        roleId,
        month,
        workingDays:
          Number(
            workingDays
          ),
        attendanceDate,
        attendanceSnapshot:
          quickAttendance,
        records:
          payrollToSave,
        totalEmployees:
          payrollToSave.length,
        /*
         * Daily headcount.
         */
        dailyPresent,
        dailyHalfDay,
        dailyAbsent,
        dailyLeave,
        dailyOther,
        dailyUnmarked,
        totalSalary:
          totals.totalSalary,
        totalAutoDeduction:
          totals.totalAutoDeduction,
        totalDeduction:
          totals.totalDeduction,
        totalNetSalary:
          totals.totalNetSalary,
      },
    };
  };
  /* ============================================================
     SAVE NEW PAYROLL
  ============================================================ */
  const openSaveModal = () => {
    if (!canAdd) {
      alert(
        "You do not have Add permission to save a new payroll."
      );
      return;
    }
    if (
      !canAccessCollege(
        collegeId
      )
    ) {
      alert(
        "You cannot save payroll for another college."
      );
      return;
    }
    if (
      payroll.length === 0
    ) {
      alert(
        "Generate Payroll first."
      );
      return;
    }
    setSaveTitle(
      ""
    );
    setSaveStatus(
      "Draft"
    );
    setShowSaveModal(
      true
    );
  };
  const savePayroll = async () => {
    if (!canAdd) {
      alert(
        "You do not have Add permission to save a new payroll."
      );
      return;
    }
    if (
      saveStatus === "Final" &&
      !canApprove
    ) {
      alert(
        "Approve permission is required to save payroll with Final status."
      );
      return;
    }
    if (
      !canAccessCollege(
        collegeId
      )
    ) {
      alert(
        "You cannot save payroll for another college."
      );
      return;
    }
    if (
      !saveTitle.trim()
    ) {
      alert(
        "Enter Payroll Title."
      );
      return;
    }
    try {
      setLoading(true);
      const {
        payrollToSave,
        payload,
      } =
        createPayrollPayload(
          saveTitle.trim(),
          saveStatus
        );
      const savedRef =
        await addDoc(
          collection(
            db,
            "payroll_records"
          ),
          {
            ...payload,
            createdAt:
              serverTimestamp(),
            updatedAt:
              serverTimestamp(),
          }
        );
      setPayroll(
        payrollToSave
      );
      setLoadedSavedPayrollId(
        savedRef.id
      );
      setLoadedSavedPayrollTitle(
        saveTitle.trim()
      );
      setSelectedSavedPayrollId(
        savedRef.id
      );
      setShowSaveModal(
        false
      );
      await fetchSavedRecordsForCollege(
        collegeId
      );
      alert(
        "Payroll saved successfully."
      );
    } catch (error) {
      console.error(error);
      alert(
        error.message
      );
    } finally {
      setLoading(false);
    }
  };
  /* ============================================================
     UPDATE EXISTING SAVED PAYROLL
     NEW FEATURE
  ============================================================ */
  const updateSavedPayroll = async () => {
    if (!canEdit) {
      alert(
        "You do not have Edit permission to update saved payroll."
      );
      return;
    }
    if (
      !canAccessCollege(
        collegeId
      )
    ) {
      alert(
        "You cannot update payroll for another college."
      );
      return;
    }
    if (
      !loadedSavedPayrollId
    ) {
      alert(
        "Load a Saved Payroll first."
      );
      return;
    }
    if (
      payroll.length === 0
    ) {
      alert(
        "No Payroll data to update."
      );
      return;
    }
    const record =
      savedRecords.find(
        (item) =>
          item.id ===
          loadedSavedPayrollId
      );
    const title =
      record?.title ||
      loadedSavedPayrollTitle ||
      "Payroll";
    const status =
      record?.status ||
      "Draft";
    if (
      String(status).toLowerCase() ===
        "final" &&
      !canApprove
    ) {
      alert(
        "Approve permission is required to modify a Final payroll."
      );
      return;
    }
    const confirmed =
      window.confirm(
        `Update saved payroll "${title}" with current changes?`
      );
    if (!confirmed) {
      return;
    }
    try {
      setLoading(true);
      const {
        payrollToSave,
        payload,
      } =
        createPayrollPayload(
          title,
          status
        );
      await setDoc(
        doc(
          db,
          "payroll_records",
          loadedSavedPayrollId
        ),
        {
          ...payload,
          updatedAt:
            serverTimestamp(),
        },
        {
          merge: true,
        }
      );
      setPayroll(
        payrollToSave
      );
      await fetchSavedRecordsForCollege(
        collegeId
      );
      alert(
        "Saved Payroll updated successfully."
      );
    } catch (error) {
      console.error(error);
      alert(
        error.message
      );
    } finally {
      setLoading(false);
    }
  };
  /* ============================================================
     DOWNLOAD SAMPLE
  ============================================================ */
  const downloadAttendanceSample = () => {
    if (!canDownload) {
      alert(
        "You do not have Download permission."
      );
      return;
    }
    if (
      !canAccessCollege(
        collegeId
      )
    ) {
      alert(
        "You cannot download a sample for another college."
      );
      return;
    }
    const sampleData =
      payroll.length > 0
        ? payroll.map(
            (row) => ({
              "Employee Code":
                row.facultyCode === "-"
                  ? ""
                  : row.facultyCode,
              Name:
                row.name,
              Email:
                row.email === "-"
                  ? ""
                  : row.email,
              Date:
                attendanceDate,
              Status:
                "",
              "Check In":
                "",
              "Check Out":
                "",
              Remark:
                "",
            })
          )
        : [
            {
              "Employee Code":
                "FAC001",
              Name:
                "Faculty Name",
              Email:
                "faculty@example.com",
              Date:
                attendanceDate ||
                "2026-09-19",
              Status:
                "Present",
              "Check In":
                "09:00",
              "Check Out":
                "17:00",
              Remark:
                "",
            },
          ];
    const workbook =
      XLSX.utils.book_new();
    const worksheet =
      XLSX.utils.json_to_sheet(
        sampleData
      );
    worksheet["!cols"] = [
      { wch: 18 },
      { wch: 28 },
      { wch: 30 },
      { wch: 14 },
      { wch: 18 },
      { wch: 12 },
      { wch: 12 },
      { wch: 35 },
    ];
    XLSX.utils.book_append_sheet(
      workbook,
      worksheet,
      "Attendance Import"
    );
    const instructions = [
      ["Attendance Import Instructions"],
      [],
      [
        "Do not change the column headings.",
      ],
      [
        "Employee is matched by Employee Code, Email or Name.",
      ],
      [
        "After import, check the records and click Save All Attendance.",
      ],
      [],
      [
        "Allowed Status",
      ],
      ...attendanceStatuses.map(
        (status) => [
          status,
        ]
      ),
      [],
      [
        "Short Code",
        "Status",
      ],
      ["P", "Present"],
      ["A", "Absent"],
      ["HD", "Half Day"],
      ["CL", "CL"],
      ["ML", "ML"],
      ["SL", "SL"],
      ["LWP", "LWP"],
      ["OD", "OD"],
      ["WFH", "WFH"],
    ];
    const instructionSheet =
      XLSX.utils.aoa_to_sheet(
        instructions
      );
    instructionSheet["!cols"] = [
      { wch: 70 },
      { wch: 25 },
    ];
    XLSX.utils.book_append_sheet(
      workbook,
      instructionSheet,
      "Instructions"
    );
    XLSX.writeFile(
      workbook,
      `Attendance_Sample_${
        attendanceDate ||
        "Template"
      }.xlsx`
    );
  };
  /* ============================================================
     EXCEL DATE
  ============================================================ */
  const excelDateToString = (
    value
  ) => {
    if (!value) {
      return "";
    }
    if (
      value instanceof Date
    ) {
      return toDateString(
        value
      );
    }
    if (
      typeof value ===
      "number"
    ) {
      const parsed =
        XLSX.SSF.parse_date_code(
          value
        );
      if (parsed) {
        return `${parsed.y}-${String(
          parsed.m
        ).padStart(
          2,
          "0"
        )}-${String(
          parsed.d
        ).padStart(
          2,
          "0"
        )}`;
      }
    }
    return toDateString(
      value
    );
  };
  /* ============================================================
     IMPORT ATTENDANCE
  ============================================================ */
  const handleAttendanceImport = (
    event
  ) => {
    if (!canImport) {
      alert(
        "You do not have Import permission."
      );
      if (
        importFileRef.current
      ) {
        importFileRef.current.value =
          "";
      }
      return;
    }
    if (
      !canAccessCollege(
        collegeId
      )
    ) {
      alert(
        "You cannot import attendance for another college."
      );
      return;
    }
    const file =
      event.target.files?.[0];
    if (!file) {
      return;
    }
    if (
      payroll.length === 0
    ) {
      alert(
        "Generate or load Payroll first."
      );
      event.target.value =
        "";
      return;
    }
    const reader =
      new FileReader();
    reader.onload = (
      fileEvent
    ) => {
      try {
        const bytes =
          new Uint8Array(
            fileEvent.target.result
          );
        const workbook =
          XLSX.read(
            bytes,
            {
              type:
                "array",
              cellDates:
                true,
            }
          );
        const sheetName =
          workbook.SheetNames[0];
        const sheet =
          workbook.Sheets[
            sheetName
          ];
        const rows =
          XLSX.utils.sheet_to_json(
            sheet,
            {
              defval:
                "",
              raw:
                true,
            }
          );
        if (
          rows.length === 0
        ) {
          alert(
            "Excel contains no records."
          );
          return;
        }
        const updated = {
          ...quickAttendance,
        };
        let imported =
          0;
        let unmatched =
          0;
        let invalidStatus =
          0;
        let wrongDate =
          0;
        rows.forEach(
          (item) => {
            const employeeCode =
              String(
                item["Employee Code"] ||
                item["Faculty Code"] ||
                item["Employee ID"] ||
                ""
              )
                .trim()
                .toLowerCase();
            const email =
              String(
                item.Email ||
                item.email ||
                ""
              )
                .trim()
                .toLowerCase();
            const name =
              String(
                item.Name ||
                item["Faculty Name"] ||
                ""
              )
                .trim()
                .toLowerCase();
            const employee =
              payroll.find(
                (row) => {
                  const rowCode =
                    String(
                      row.facultyCode === "-"
                        ? ""
                        : row.facultyCode
                    )
                      .trim()
                      .toLowerCase();
                  const rowEmail =
                    String(
                      row.email === "-"
                        ? ""
                        : row.email
                    )
                      .trim()
                      .toLowerCase();
                  const rowName =
                    String(
                      row.name
                    )
                      .trim()
                      .toLowerCase();
                  return (
                    (
                      employeeCode &&
                      rowCode &&
                      employeeCode ===
                        rowCode
                    ) ||
                    (
                      email &&
                      rowEmail &&
                      email ===
                        rowEmail
                    ) ||
                    (
                      name &&
                      rowName ===
                        name
                    )
                  );
                }
              );
            if (!employee) {
              unmatched +=
                1;
              return;
            }
            if (
              !canChangeAttendanceRow(
                employee
              )
            ) {
              return;
            }
            const status =
              normalizeImportedStatus(
                item.Status ||
                item.status
              );
            if (!status) {
              invalidStatus +=
                1;
              return;
            }
            const importedDate =
              excelDateToString(
                item.Date ||
                item.date
              );
            if (
              importedDate &&
              attendanceDate &&
              importedDate !==
                attendanceDate
            ) {
              wrongDate +=
                1;
              return;
            }
            updated[
              employee.userId
            ] = {
              status,
              checkIn:
                String(
                  item["Check In"] ||
                  item.CheckIn ||
                  ""
                ).trim(),
              checkOut:
                String(
                  item["Check Out"] ||
                  item.CheckOut ||
                  ""
                ).trim(),
              remarks:
                String(
                  item.Remark ||
                  item.Remarks ||
                  item[
                    "Attendance Remark"
                  ] ||
                  ""
                ).trim(),
            };
            imported +=
              1;
          }
        );
        setQuickAttendance(
          updated
        );
        /*
         * Recalculate payroll immediately.
         */
        const previewRecords =
          buildPreviewAttendanceSource(
            updated
          );
        setPayroll(
          (currentPayroll) =>
            buildPayroll(
              previewRecords,
              currentPayroll
            )
        );
        alert(
          `Import Complete\n\nImported: ${imported}\nNot Matched: ${unmatched}\nInvalid Status: ${invalidStatus}\nWrong Date: ${wrongDate}`
        );
      } catch (error) {
        console.error(error);
        alert(
          error.message
        );
      } finally {
        if (
          importFileRef.current
        ) {
          importFileRef.current.value =
            "";
        }
      }
    };
    reader.readAsArrayBuffer(
      file
    );
  };
  /* ============================================================
     EXPORT ATTENDANCE
  ============================================================ */
  const exportAttendanceExcel = () => {
    if (!canExport) {
      alert(
        "You do not have Export permission."
      );
      return;
    }
    if (
      !canAccessCollege(
        collegeId
      )
    ) {
      alert(
        "You cannot export attendance from another college."
      );
      return;
    }
    if (
      payroll.length === 0
    ) {
      return;
    }
    const data =
      payroll.map(
        (row) => {
          const attendance =
            quickAttendance[
              row.userId
            ] || {};
          return {
            "Employee Code":
              row.facultyCode === "-"
                ? ""
                : row.facultyCode,
            Name:
              row.name,
            Email:
              row.email === "-"
                ? ""
                : row.email,
            Department:
              row.departmentName,
            Role:
              row.roles,
            Date:
              attendanceDate,
            Status:
              attendance.status ||
              "",
            "Check In":
              attendance.checkIn ||
              "",
            "Check Out":
              attendance.checkOut ||
              "",
            Remark:
              attendance.remarks ||
              "",
            "Monthly Present Days":
              row.presentDays,
            "Monthly Half Days":
              row.halfDays,
            "Monthly Absent Days":
              row.absentDays,
            "Auto Deduction":
              row.autoDeduction,
            "Net Salary":
              row.netSalary,
          };
        }
      );
    const worksheet =
      XLSX.utils.json_to_sheet(
        data
      );
    const workbook =
      XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(
      workbook,
      worksheet,
      "Attendance"
    );
    XLSX.writeFile(
      workbook,
      `Attendance_${
        getCollegeName(
          collegeId
        )
      }_${attendanceDate}.xlsx`
    );
  };
  /* ============================================================
     PAYROLL EXPORT
  ============================================================ */
  const toggleColumn = (
    key
  ) => {
    setSelectedColumns(
      (previous) =>
        previous.includes(
          key
        )
          ? previous.filter(
              (column) =>
                column !==
                key
            )
          : [
              ...previous,
              key,
            ]
    );
  };
  const selectAllColumns = () => {
    setSelectedColumns(
      allColumns.map(
        (column) =>
          column.key
      )
    );
  };
  const deselectAllColumns = () => {
    setSelectedColumns([]);
  };
  const openExportModal = (
    type
  ) => {
    if (
      type === "excel" &&
      !canExport
    ) {
      alert(
        "You do not have Export permission."
      );
      return;
    }
    if (
      type === "pdf" &&
      !canDownload
    ) {
      alert(
        "You do not have Download permission."
      );
      return;
    }
    if (
      !canAccessCollege(
        collegeId
      )
    ) {
      alert(
        "You cannot export payroll from another college."
      );
      return;
    }
    if (
      payroll.length === 0
    ) {
      alert(
        "No Payroll data."
      );
      return;
    }
    setExportType(
      type
    );
    setShowExportModal(
      true
    );
  };
  const formatValue = (
    value
  ) => {
    if (
      typeof value ===
      "number"
    ) {
      return value.toFixed(
        2
      );
    }
    return value ?? "";
  };
  const handleExport = () => {
    if (
      exportType === "excel" &&
      !canExport
    ) {
      alert(
        "You do not have Export permission."
      );
      return;
    }
    if (
      exportType === "pdf" &&
      !canDownload
    ) {
      alert(
        "You do not have Download permission."
      );
      return;
    }
    if (
      !canAccessCollege(
        collegeId
      )
    ) {
      alert(
        "You cannot export payroll from another college."
      );
      return;
    }
    if (
      selectedColumns.length === 0
    ) {
      alert(
        "Select at least one column."
      );
      return;
    }
    const columns =
      allColumns.filter(
        (column) =>
          selectedColumns.includes(
            column.key
          )
      );
    const data =
      payroll.map(
        (row) => {
          const output = {};
          columns.forEach(
            (column) => {
              output[
                column.label
              ] =
                formatValue(
                  row[
                    column.key
                  ]
                );
            }
          );
          return output;
        }
      );
    const collegeName =
      getCollegeName(
        collegeId
      );
    if (
      exportType ===
      "excel"
    ) {
      const heading = [
        ["Payroll Report"],
        [
          `College: ${collegeName}`,
        ],
        [
          `Month: ${month}`,
        ],
        [
          `Working Days: ${workingDays}`,
        ],
        [],
      ];
      const worksheet =
        XLSX.utils.aoa_to_sheet(
          heading
        );
      XLSX.utils.sheet_add_json(
        worksheet,
        data,
        {
          origin:
            "A6",
          skipHeader:
            false,
        }
      );
      const workbook =
        XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(
        workbook,
        worksheet,
        "Payroll"
      );
      XLSX.writeFile(
        workbook,
        `Payroll_${collegeName}_${month}.xlsx`
      );
    }
    if (
      exportType ===
      "pdf"
    ) {
      const pdf =
        new jsPDF(
          "landscape"
        );
      pdf.setFontSize(
        14
      );
      pdf.text(
        "Payroll Report",
        14,
        15
      );
      pdf.setFontSize(
        9
      );
      pdf.text(
        `College: ${collegeName}`,
        14,
        23
      );
      pdf.text(
        `Month: ${month}`,
        14,
        29
      );
      pdf.text(
        `Working Days: ${workingDays}`,
        14,
        35
      );
      autoTable(
        pdf,
        {
          startY:
            42,
          head: [
            columns.map(
              (column) =>
                column.label
            ),
          ],
          body:
            payroll.map(
              (row) =>
                columns.map(
                  (column) =>
                    formatValue(
                      row[
                        column.key
                      ]
                    )
                )
            ),
          styles: {
            fontSize:
              6,
          },
        }
      );
      pdf.save(
        `Payroll_${collegeName}_${month}.pdf`
      );
    }
    setShowExportModal(
      false
    );
  };
  /* ============================================================
     ACCESS STATE
  ============================================================ */
  if (
    permissionLoading ||
    !authReady ||
    roleScopeLoading
  ) {
    return (
      <div className="container-fluid">
        <div className="content-wrapper">
          <div className="card">
            <div className="card-body text-center py-5">
              Loading Payroll & Attendance...
            </div>
          </div>
        </div>
      </div>
    );
  }
  if (!canView) {
    return (
      <div className="container-fluid">
        <div className="content-wrapper">
          <div className="card">
            <div className="card-body">
              <div className="alert alert-danger">
                You do not have View permission for this page.
              </div>
              <small className="d-block">
                Active Role:{" "}
                <strong>{activeRole || "-"}</strong>
              </small>
              <small className="d-block">
                Page:{" "}
                <strong>{pagePath || "-"}</strong>
              </small>
              {permissionError && (
                <div className="alert alert-warning mt-3 mb-0">
                  {permissionError}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    );
  }
  /* ============================================================
     UI
  ============================================================ */
  return (
    <div className="container-fluid">
      {/* PAGE HEADER */}
      <div className="page-header">
        <ol className="breadcrumb">
          <li className="breadcrumb-item">
            HR
          </li>
          <li className="breadcrumb-item active">
            Payroll & Attendance
          </li>
        </ol>
      </div>
      <div className="content-wrapper payroll-engine-page">
        {scopeError && (
          <div className="alert alert-danger">
            {scopeError}
          </div>
        )}
        {/* ======================================================
            FILTER CARD
        ====================================================== */}
        <div className="row gutters">
          <div className="col-xl-12">
            <div className="card">
              <div className="card-header">
                <div className="card-title">
                  <u>
                    Advanced Payroll & Attendance Engine
                  </u>
                </div>
              </div>
              <div className="card-body">
                <div className="row">
                  {/* COLLEGE */}
                  <div className="col-md-3">
                    <div className="form-group">
                      <label>
                        College
                      </label>
                      {isSuperAdmin ? (
                        <select
                          className="form-control"
                          value={collegeId}
                          onChange={async (
                            event
                          ) => {
                            const value =
                              event.target.value;
                            setCollegeId(
                              value
                            );
                            setDepartmentId(
                              ""
                            );
                            setRoleId(
                              ""
                            );
                            setPayroll(
                              []
                            );
                            setQuickAttendance(
                              {}
                            );
                            setLoadedSavedPayrollId(
                              ""
                            );
                            setLoadedSavedPayrollTitle(
                              ""
                            );
                            setSelectedSavedPayrollId(
                              ""
                            );
                            if (value) {
                              await fetchSavedRecordsForCollege(
                                value
                              );
                            } else {
                              setSavedRecords(
                                []
                              );
                            }
                          }}
                        >
                          <option value="">
                            Select College
                          </option>
                          {colleges.map(
                            (college) => (
                              <option
                                key={
                                  college.id
                                }
                                value={
                                  college.id
                                }
                              >
                                {college.name}
                              </option>
                            )
                          )}
                        </select>
                      ) : (
                        <input
                          type="text"
                          className="form-control"
                          value={
                            getCollegeName(
                              collegeId
                            ) !== "-"
                              ? getCollegeName(
                                  collegeId
                                )
                              : loggedInUser?.collegeName ||
                                "-"
                          }
                          readOnly
                        />
                      )}
                    </div>
                  </div>
                  {/* DEPARTMENT */}
                  <div className="col-md-2">
                    <div className="form-group">
                      <label>
                        Department
                      </label>
                      {isFacultyRole ? (
                        <input
                          type="text"
                          className="form-control"
                          value={
                            departmentId
                              ? getDepartmentName(
                                  departmentId
                                )
                              : loggedInUser?.departmentName ||
                                "-"
                          }
                          readOnly
                        />
                      ) : (
                        <select
                          className="form-control"
                          disabled={
                            !collegeId
                          }
                          value={
                            departmentId
                          }
                          onChange={(
                            event
                          ) => {
                            setDepartmentId(
                              event.target.value
                            );
                            setPayroll(
                              []
                            );
                            setLoadedSavedPayrollId(
                              ""
                            );
                          }}
                        >
                          <option value="">
                            All Departments
                          </option>
                          {availableDepartments.map(
                            (department) => (
                              <option
                                key={
                                  department.id
                                }
                                value={
                                  department.id
                                }
                              >
                                {
                                  department.name
                                }
                              </option>
                            )
                          )}
                        </select>
                      )}
                    </div>
                  </div>
                  {/* ROLE */}
                  <div className="col-md-2">
                    <div className="form-group">
                      <label>
                        Role
                      </label>
                      {isFacultyRole ? (
                        <input
                          type="text"
                          className="form-control"
                          value={
                            activeRole ||
                            loggedInUser?.roleName ||
                            loggedInUser?.role ||
                            "Faculty"
                          }
                          readOnly
                        />
                      ) : (
                        <select
                          className="form-control"
                          value={
                            roleId
                          }
                          onChange={(
                            event
                          ) => {
                            setRoleId(
                              event.target.value
                            );
                            setPayroll(
                              []
                            );
                            setLoadedSavedPayrollId(
                              ""
                            );
                          }}
                        >
                          <option value="">
                            All Roles
                          </option>
                          {roles.map(
                            (role) => (
                              <option
                                key={
                                  role.id
                                }
                                value={
                                  role.id
                                }
                              >
                                {
                                  role.label ||
                                  role.name ||
                                  role.value
                                }
                              </option>
                            )
                          )}
                        </select>
                      )}
                    </div>
                  </div>
                  {/* MONTH */}
                  <div className="col-md-2">
                    <div className="form-group">
                      <label>
                        Month
                      </label>
                      <input
                        type="month"
                        className="form-control"
                        value={
                          month
                        }
                        onChange={(
                          event
                        ) => {
                          const value =
                            event.target.value;
                          setMonth(
                            value
                          );
                          setPayroll(
                            []
                          );
                          setLoadedSavedPayrollId(
                            ""
                          );
                          if (value) {
                            setAttendanceDate(
                              `${value}-01`
                            );
                          }
                        }}
                      />
                    </div>
                  </div>
                  {/* WORKING DAYS */}
                  <div className="col-md-2">
                    <div className="form-group">
                      <label>
                        Working Days
                      </label>
                      <input
                        type="number"
                        min="1"
                        max="31"
                        className="form-control"
                        value={
                          workingDays
                        }
                        placeholder="26"
                        onChange={(
                          event
                        ) =>
                          setWorkingDays(
                            event.target.value
                          )
                        }
                      />
                    </div>
                  </div>
                  {/* SHOW */}
                  <div className="col-md-1 d-flex align-items-end">
                    <div className="form-group w-100">
                      <button
                        type="button"
                        className="btn btn-primary w-100"
                        onClick={
                          generatePayroll
                        }
                      >
                        Show
                      </button>
                    </div>
                  </div>
                </div>
                {/* ==============================================
                    SAVED PAYROLL DROPDOWN
                ============================================== */}
                {collegeId &&
                  !isFacultyRole && (
                  <div className="row mt-2">
                    <div className="col-md-6">
                      <div className="form-group">
                        <label>
                          Load Saved Payroll
                        </label>
                        <select
                          className="form-control"
                          value={
                            selectedSavedPayrollId
                          }
                          onChange={(
                            event
                          ) =>
                            setSelectedSavedPayrollId(
                              event.target.value
                            )
                          }
                        >
                          <option value="">
                            Select Saved Payroll
                          </option>
                          {savedRecords.map(
                            (record) => (
                              <option
                                key={
                                  record.id
                                }
                                value={
                                  record.id
                                }
                              >
                                {
                                  record.title ||
                                  "Payroll"
                                }
                                {" | "}
                                {
                                  record.month ||
                                  "-"
                                }
                                {" | "}
                                {
                                  record.status ||
                                  "Draft"
                                }
                              </option>
                            )
                          )}
                        </select>
                      </div>
                    </div>
                    <div className="col-md-2 d-flex align-items-end">
                      <div className="form-group w-100">
                        <button
                          type="button"
                          className="btn btn-info w-100"
                          disabled={
                            !selectedSavedPayrollId
                          }
                          onClick={
                            handleLoadSelectedPayroll
                          }
                        >
                          Load Payroll
                        </button>
                      </div>
                    </div>
                    <div className="col-md-2 d-flex align-items-end">
                      <div className="form-group w-100">
                        <button
                          type="button"
                          className="btn btn-secondary w-100"
                          onClick={() =>
                            fetchSavedRecordsForCollege(
                              collegeId,
                              true
                            )
                          }
                        >
                          View Saved
                        </button>
                      </div>
                    </div>
                    <div className="col-md-2 d-flex align-items-end">
                      <div className="form-group w-100">
                        <button
                          type="button"
                          className="btn btn-light w-100"
                          onClick={() =>
                            fetchSavedRecordsForCollege(
                              collegeId
                            )
                          }
                        >
                          Refresh
                        </button>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
        {/* ======================================================
            EDITING SAVED PAYROLL NOTICE
        ====================================================== */}
        {loadedSavedPayrollId && (
          <div className="row gutters">
            <div className="col-xl-12">
              <div className="alert alert-warning">
                <strong>
                  Editing Saved Payroll:
                </strong>
                {" "}
                {
                  loadedSavedPayrollTitle
                }
                {" "}
                — after making changes, use
                {" "}
                <strong>
                  Update Saved Payroll
                </strong>
                {" "}
                to update this same record.
              </div>
            </div>
          </div>
        )}
        {/* ======================================================
            QUICK ATTENDANCE
        ====================================================== */}
        {payroll.length > 0 && (
          <div className="row gutters">
            <div className="col-xl-12">
              <div className="card">
                <div className="card-header">
                  <div className="card-title">
                    Quick Attendance Marking
                  </div>
                </div>
                <div className="card-body">
                  <div className="row">
                    {/* DATE */}
                    <div className="col-xl-2 col-md-4">
                      <div className="form-group">
                        <label>
                          Attendance Date
                        </label>
                        <input
                          type="date"
                          className="form-control"
                          value={
                            attendanceDate
                          }
                          onChange={(
                            event
                          ) =>
                            setAttendanceDate(
                              event.target.value
                            )
                          }
                        />
                      </div>
                    </div>
                    {/* ALL PRESENT */}
                    <div className="col-xl-2 col-md-4 d-flex align-items-end">
                      <div className="form-group w-100">
                        {(canAdd || canEdit) && (
                          <button
                            className="btn btn-success w-100"
                            onClick={
                              markAllPresent
                            }
                          >
                            Mark All Present
                          </button>
                        )}
                      </div>
                    </div>
                    {/* ALL ABSENT */}
                    <div className="col-xl-2 col-md-4 d-flex align-items-end">
                      <div className="form-group w-100">
                        {(canAdd || canEdit) && (
                          <button
                            className="btn btn-danger w-100"
                            onClick={
                              markAllAbsent
                            }
                          >
                            Mark All Absent
                          </button>
                        )}
                      </div>
                    </div>
                    {/* SAMPLE */}
                    <div className="col-xl-2 col-md-4 d-flex align-items-end">
                      <div className="form-group w-100">
                        {canDownload && (
                          <button
                            className="btn btn-info w-100"
                            onClick={
                              downloadAttendanceSample
                            }
                          >
                            Download Sample
                          </button>
                        )}
                      </div>
                    </div>
                    {/* IMPORT */}
                    <div className="col-xl-2 col-md-4 d-flex align-items-end">
                      <div className="form-group w-100">
                        {canImport && (
                          <>
                            <input
                              ref={
                                importFileRef
                              }
                              type="file"
                              accept=".xlsx,.xls"
                              style={{
                                display:
                                  "none",
                              }}
                              onChange={
                                handleAttendanceImport
                              }
                            />
                            <button
                              className="btn btn-warning w-100"
                              onClick={() =>
                                importFileRef.current?.click()
                              }
                            >
                              Import Attendance
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                    {/* EXPORT */}
                    <div className="col-xl-2 col-md-4 d-flex align-items-end">
                      <div className="form-group w-100">
                        {canExport && (
                          <button
                            className="btn btn-secondary w-100"
                            onClick={
                              exportAttendanceExcel
                            }
                          >
                            Export Attendance
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                  <div className="row">
                    <div className="col-md-12">
                      {(canAdd || canEdit) && (
                        <button
                          type="button"
                          className="btn btn-primary"
                          disabled={
                            loading ||
                            !payroll.some(
                              (row) =>
                                canChangeAttendanceRow(
                                  row
                                )
                            )
                          }
                          onClick={
                            saveAllAttendance
                          }
                        >
                          {loading
                            ? "Saving..."
                            : "Save All Attendance"}
                        </button>
                      )}
                      <span className="ml-3">
                        Press{" "}
                        <kbd>
                          Tab
                        </kbd>
                        {" "}to move directly to the next attendance dropdown.
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}
        {/* ======================================================
            DAILY SUMMARY
            FIXED:
            EMPLOYEES 6 CANNOT SHOW PRESENT 7.
        ====================================================== */}
        {payroll.length > 0 && (
          <div className="row gutters">
            {/* EMPLOYEE */}
            <div className="col-xl-2 col-md-4">
              <div className="card">
                <div className="card-body">
                  <small>
                    Employees
                  </small>
                  <h4>
                    {
                      dailyAttendanceSummary.employees
                    }
                  </h4>
                </div>
              </div>
            </div>
            {/* PRESENT */}
            <div className="col-xl-2 col-md-4">
              <div className="card">
                <div className="card-body">
                  <small>
                    Present
                  </small>
                  <h4 className="text-success">
                    {
                      dailyAttendanceSummary.present
                    }
                  </h4>
                </div>
              </div>
            </div>
            {/* HALF DAY */}
            <div className="col-xl-2 col-md-4">
              <div className="card">
                <div className="card-body">
                  <small>
                    Half Day
                  </small>
                  <h4 className="text-warning">
                    {
                      dailyAttendanceSummary.halfDay
                    }
                  </h4>
                </div>
              </div>
            </div>
            {/* ABSENT */}
            <div className="col-xl-2 col-md-4">
              <div className="card">
                <div className="card-body">
                  <small>
                    Absent
                  </small>
                  <h4 className="text-danger">
                    {
                      dailyAttendanceSummary.absent
                    }
                  </h4>
                </div>
              </div>
            </div>
            {/* DEDUCTION */}
            <div className="col-xl-2 col-md-4">
              <div className="card">
                <div className="card-body">
                  <small>
                    Total Deduction
                  </small>
                  <h5 className="text-danger">
                    ₹
                    {
                      payrollSummary.totalDeduction.toFixed(
                        2
                      )
                    }
                  </h5>
                </div>
              </div>
            </div>
            {/* NET */}
            <div className="col-xl-2 col-md-4">
              <div className="card">
                <div className="card-body">
                  <small>
                    Net Payroll
                  </small>
                  <h5 className="text-success">
                    ₹
                    {
                      payrollSummary.totalNetSalary.toFixed(
                        2
                      )
                    }
                  </h5>
                </div>
              </div>
            </div>
          </div>
        )}
        {/* ======================================================
            PAYROLL TABLE
        ====================================================== */}
        {payroll.length > 0 && (
          <div className="row gutters">
            <div className="col-xl-12">
              <div className="card">
                <div className="card-header">
                  <div className="card-title">
                    Faculty Attendance, Leave & Payroll
                  </div>
                </div>
                <div className="card-body">
                  {/* SEARCH + BUTTONS */}
                  <div className="row mb-3">
                    <div className="col-md-5">
                      <input
                        type="text"
                        className="form-control"
                        placeholder="Search faculty, code, department, role or leave..."
                        value={
                          searchText
                        }
                        onChange={(
                          event
                        ) =>
                          setSearchText(
                            event.target.value
                          )
                        }
                      />
                    </div>
                    <div className="col-md-7 text-right">
                      {/* NEW PAYROLL */}
                      {canAdd && (
                        <>
                          <button
                            className="btn btn-success"
                            onClick={
                              openSaveModal
                            }
                          >
                            Save As New Payroll
                          </button>
                          &nbsp;
                        </>
                      )}
                      {/* UPDATE */}
                      {loadedSavedPayrollId &&
                        canEdit && (
                        <>
                          <button
                            className="btn btn-primary"
                            disabled={
                              loading
                            }
                            onClick={
                              updateSavedPayroll
                            }
                          >
                            {loading
                              ? "Updating..."
                              : "Update Saved Payroll"}
                          </button>
                          &nbsp;
                        </>
                      )}
                      {canExport && (
                        <>
                          <button
                            className="btn btn-warning"
                            onClick={() =>
                              openExportModal(
                                "excel"
                              )
                            }
                          >
                            Excel
                          </button>
                          &nbsp;
                        </>
                      )}
                      {canDownload && (
                        <button
                          className="btn btn-danger"
                          onClick={() =>
                            openExportModal(
                              "pdf"
                            )
                          }
                        >
                          PDF
                        </button>
                      )}
                    </div>
                  </div>
                  {/* TABLE */}
                  <div className="table-responsive">
                    <table className="table table-bordered table-striped table-hover">
                      <thead>
                        <tr>
                          <th>
                            #
                          </th>
                          <th style={{
                            minWidth:
                              "190px",
                          }}>
                            Faculty
                          </th>
                          <th style={{
                            minWidth:
                              "150px",
                          }}>
                            Dept. / Role
                          </th>
                          <th>
                            Salary
                          </th>
                          {/* ATTENDANCE EARLY */}
                          <th style={{
                            minWidth:
                              "170px",
                          }}>
                            Attendance
                          </th>
                          <th style={{
                            minWidth:
                              "180px",
                          }}>
                            Attendance Remark
                          </th>
                          <th>
                            Save
                          </th>
                          <th>
                            Per Day
                          </th>
                          <th>
                            Monthly P
                          </th>
                          <th>
                            Monthly HD
                          </th>
                          <th>
                            Monthly A
                          </th>
                          <th style={{
                            minWidth:
                              "150px",
                          }}>
                            Leaves Applied
                          </th>
                          <th style={{
                            minWidth:
                              "150px",
                          }}>
                            Approved Leaves
                          </th>
                          <th style={{
                            minWidth:
                              "150px",
                          }}>
                            Leave Status
                          </th>
                          <th>
                            Unpaid
                          </th>
                          <th>
                            Unmarked
                          </th>
                          <th style={{
                            minWidth:
                              "140px",
                          }}>
                            Auto Deduction
                          </th>
                          <th style={{
                            minWidth:
                              "170px",
                          }}>
                            Final Deduction
                          </th>
                          <th style={{
                            minWidth:
                              "190px",
                          }}>
                            Deduction Remark
                          </th>
                          <th>
                            Net Salary
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        {filteredPayroll.map(
                          (
                            row,
                            index
                          ) => {
                            const attendance =
                              quickAttendance[
                                row.userId
                              ] || {
                                status:
                                  "",
                                remarks:
                                  "",
                                checkIn:
                                  "",
                                checkOut:
                                  "",
                              };
                            return (
                              <tr
                                key={
                                  row.userId
                                }
                              >
                                {/* # */}
                                <td>
                                  {
                                    index + 1
                                  }
                                </td>
                                {/* FACULTY */}
                                <td>
                                  <strong>
                                    {
                                      row.name
                                    }
                                  </strong>
                                  <br />
                                  <small>
                                    {
                                      row.facultyCode
                                    }
                                  </small>
                                  <br />
                                  <small>
                                    {
                                      row.email
                                    }
                                  </small>
                                </td>
                                {/* DEPT */}
                                <td>
                                  {
                                    row.departmentName
                                  }
                                  <br />
                                  <small>
                                    {
                                      row.roles
                                    }
                                  </small>
                                </td>
                                {/* SALARY */}
                                <td>
                                  ₹
                                  {
                                    row.basicSalary.toFixed(
                                      2
                                    )
                                  }
                                </td>
                                {/* ATTENDANCE */}
                                <td>
                                  <select
                                    ref={(
                                      element
                                    ) => {
                                      if (
                                        element
                                      ) {
                                        attendanceSelectRefs.current[
                                          row.userId
                                        ] =
                                          element;
                                      }
                                    }}
                                    className="form-control"
                                    value={
                                      attendance.status
                                    }
                                    disabled={
                                      !canChangeAttendanceRow(
                                        row
                                      )
                                    }
                                    onChange={(
                                      event
                                    ) =>
                                      updateQuickAttendance(
                                        row.userId,
                                        "status",
                                        event.target.value
                                      )
                                    }
                                    onKeyDown={(
                                      event
                                    ) =>
                                      handleAttendanceTab(
                                        event,
                                        row.userId
                                      )
                                    }
                                  >
                                    <option value="">
                                      Select Status
                                    </option>
                                    {attendanceStatuses.map(
                                      (status) => (
                                        <option
                                          key={
                                            status
                                          }
                                          value={
                                            status
                                          }
                                        >
                                          {
                                            status
                                          }
                                        </option>
                                      )
                                    )}
                                  </select>
                                </td>
                                {/* ATTENDANCE REMARK */}
                                <td>
                                  <input
                                    type="text"
                                    className="form-control"
                                    placeholder="Attendance remark"
                                    value={
                                      attendance.remarks
                                    }
                                    disabled={
                                      !canChangeAttendanceRow(
                                        row
                                      )
                                    }
                                    onChange={(
                                      event
                                    ) =>
                                      updateQuickAttendance(
                                        row.userId,
                                        "remarks",
                                        event.target.value
                                      )
                                    }
                                  />
                                </td>
                                {/* SAVE */}
                                <td>
                                  <button
                                    type="button"
                                    className="btn btn-sm btn-primary"
                                    disabled={
                                      loading ||
                                      !canChangeAttendanceRow(
                                        row
                                      )
                                    }
                                    onClick={() =>
                                      saveSingleAttendance(
                                        row
                                      )
                                    }
                                  >
                                    Save
                                  </button>
                                </td>
                                {/* PER DAY */}
                                <td>
                                  ₹
                                  {
                                    row.perDaySalary.toFixed(
                                      2
                                    )
                                  }
                                </td>
                                {/* MONTHLY P */}
                                <td className="text-success">
                                  <strong>
                                    {
                                      row.presentDays
                                    }
                                  </strong>
                                </td>
                                {/* MONTHLY HD */}
                                <td className="text-warning">
                                  <strong>
                                    {
                                      row.halfDays
                                    }
                                  </strong>
                                </td>
                                {/* MONTHLY A */}
                                <td className="text-danger">
                                  <strong>
                                    {
                                      row.absentDays
                                    }
                                  </strong>
                                </td>
                                {/* LEAVES */}
                                <td>
                                  {
                                    row.appliedLeaveSummary
                                  }
                                </td>
                                <td>
                                  {
                                    row.approvedLeaveSummary
                                  }
                                </td>
                                <td>
                                  {
                                    row.leaveStatusSummary
                                  }
                                </td>
                                <td>
                                  {
                                    row.unpaidLeaveDays
                                  }
                                </td>
                                <td>
                                  {
                                    row.unmarkedDays
                                  }
                                </td>
                                {/* AUTO DEDUCTION */}
                                <td>
                                  <strong className="text-danger">
                                    ₹
                                    {
                                      row.autoDeduction.toFixed(
                                        2
                                      )
                                    }
                                  </strong>
                                  <br />
                                  <small>
                                    {
                                      row.automaticDeductionDays.toFixed(
                                        1
                                      )
                                    }
                                    {" day(s)"}
                                  </small>
                                </td>
                                {/* FINAL DEDUCTION */}
                                <td>
                                  <div className="input-group">
                                    <input
                                      type="number"
                                      className="form-control"
                                      min="0"
                                      step="0.01"
                                      value={
                                        row.finalDeduction
                                      }
                                      disabled={
                                        !canEdit ||
                                        !canAccessPayrollRow(
                                          row
                                        )
                                      }
                                      onChange={(
                                        event
                                      ) =>
                                        changeFinalDeduction(
                                          row.userId,
                                          event.target.value
                                        )
                                      }
                                    />
                                    <div className="input-group-append">
                                      <button
                                        type="button"
                                        className="btn btn-secondary"
                                        disabled={
                                          !canEdit ||
                                          !canAccessPayrollRow(
                                            row
                                          )
                                        }
                                        onClick={() =>
                                          resetDeduction(
                                            row.userId
                                          )
                                        }
                                      >
                                        Auto
                                      </button>
                                    </div>
                                  </div>
                                  {row.deductionEdited && (
                                    <small className="text-warning">
                                      Manual Override
                                    </small>
                                  )}
                                </td>
                                {/* DEDUCTION REMARK */}
                                <td>
                                  <input
                                    type="text"
                                    className="form-control"
                                    placeholder="Deduction reason"
                                    value={
                                      row.deductionRemark
                                    }
                                    disabled={
                                      !canEdit ||
                                      !canAccessPayrollRow(
                                        row
                                      )
                                    }
                                    onChange={(
                                      event
                                    ) =>
                                      changeDeductionRemark(
                                        row.userId,
                                        event.target.value
                                      )
                                    }
                                  />
                                </td>
                                {/* NET */}
                                <td>
                                  <strong className="text-success">
                                    ₹
                                    {
                                      row.netSalary.toFixed(
                                        2
                                      )
                                    }
                                  </strong>
                                </td>
                              </tr>
                            );
                          }
                        )}
                        {filteredPayroll.length ===
                          0 && (
                          <tr>
                            <td
                              colSpan="20"
                              className="text-center"
                            >
                              No Faculty / Staff Found
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                  <div className="alert alert-info mt-3">
                    <strong>
                      Important:
                    </strong>
                    {" "}
                    the cards above represent the selected attendance date only, while Monthly P / HD / A in the table represent the entire selected payroll month.
                    <br />
                    Absent = 1 day salary deduction. Half Day = 0.5 day salary deduction. LWP / Unpaid Leave = 1 day salary deduction.
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}
        {/* ======================================================
            SAVED PAYROLL TABLE
        ====================================================== */}
        {showSavedRecords && (
          <div className="row gutters">
            <div className="col-xl-12">
              <div className="card">
                <div className="card-header">
                  <div className="card-title">
                    Saved Payroll Records
                  </div>
                </div>
                <div className="card-body table-responsive">
                  <table className="table table-bordered table-striped">
                    <thead>
                      <tr>
                        <th>
                          Title
                        </th>
                        <th>
                          Status
                        </th>
                        <th>
                          Month
                        </th>
                        <th>
                          Attendance Date
                        </th>
                        <th>
                          Employees
                        </th>
                        <th>
                          P
                        </th>
                        <th>
                          HD
                        </th>
                        <th>
                          A
                        </th>
                        <th>
                          Deduction
                        </th>
                        <th>
                          Net Salary
                        </th>
                        <th>
                          Action
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {savedRecords.length ===
                      0 ? (
                        <tr>
                          <td
                            colSpan="11"
                            className="text-center"
                          >
                            No Saved Records
                          </td>
                        </tr>
                      ) : (
                        savedRecords.map(
                          (record) => (
                            <tr
                              key={
                                record.id
                              }
                            >
                              <td>
                                {
                                  record.title
                                }
                              </td>
                              <td>
                                {
                                  record.status ||
                                  "Draft"
                                }
                              </td>
                              <td>
                                {
                                  record.month
                                }
                              </td>
                              <td>
                                {
                                  record.attendanceDate ||
                                  "-"
                                }
                              </td>
                              <td>
                                {
                                  record.totalEmployees ||
                                  record.records?.length ||
                                  0
                                }
                              </td>
                              {/* DAILY HEADCOUNT ONLY */}
                              <td className="text-success">
                                {
                                  record.dailyPresent ??
                                  "-"
                                }
                              </td>
                              <td className="text-warning">
                                {
                                  record.dailyHalfDay ??
                                  "-"
                                }
                              </td>
                              <td className="text-danger">
                                {
                                  record.dailyAbsent ??
                                  "-"
                                }
                              </td>
                              <td className="text-danger">
                                ₹
                                {Number(
                                  record.totalDeduction ||
                                  0
                                ).toFixed(
                                  2
                                )}
                              </td>
                              <td className="text-success">
                                ₹
                                {Number(
                                  record.totalNetSalary ||
                                  0
                                ).toFixed(
                                  2
                                )}
                              </td>
                              <td>
                                <button
                                  className="btn btn-sm btn-primary"
                                  onClick={() =>
                                    loadSavedPayroll(
                                      record
                                    )
                                  }
                                >
                                  {canEdit
                                    ? "Load & Edit"
                                    : "Load"}
                                </button>
                              </td>
                            </tr>
                          )
                        )
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
      {/* ============================================================
          SAVE NEW PAYROLL MODAL
      ============================================================ */}
      {showSaveModal && (
        <div className="modal d-block bg-dark bg-opacity-50 payroll-modal-shell">
          <div className="modal-dialog">
            <div className="modal-content">
              <div className="modal-header">
                <h5>
                  Save New Payroll
                </h5>
                <button
                  type="button"
                  className="btn btn-link text-dark p-0 payroll-modal-close"
                  aria-label="Close"
                  onClick={() =>
                    setShowSaveModal(
                      false
                    )
                  }
                >
                  ×
                </button>
              </div>
              <div className="modal-body">
                <div className="form-group">
                  <label>
                    Payroll Title
                  </label>
                  <input
                    type="text"
                    className="form-control"
                    placeholder="September 2026 Faculty Payroll"
                    value={
                      saveTitle
                    }
                    onChange={(
                      event
                    ) =>
                      setSaveTitle(
                        event.target.value
                      )
                    }
                  />
                </div>
                <div className="form-group">
                  <label>
                    Status
                  </label>
                  <select
                    className="form-control"
                    value={
                      saveStatus
                    }
                    onChange={(
                      event
                    ) =>
                      setSaveStatus(
                        event.target.value
                      )
                    }
                  >
                    <option value="Draft">
                      Draft
                    </option>
                    <option value="Verified">
                      Verified
                    </option>
                    <option
                      value="Final"
                      disabled={!canApprove}
                    >
                      Final
                    </option>
                  </select>
                </div>
                <div className="alert alert-info">
                  Faculty:
                  {" "}
                  <strong>
                    {
                      dailyAttendanceSummary.employees
                    }
                  </strong>
                  <br />
                  Selected Date:
                  {" "}
                  <strong>
                    {
                      attendanceDate
                    }
                  </strong>
                  <br />
                  Present:
                  {" "}
                  <strong className="text-success">
                    {
                      dailyAttendanceSummary.present
                    }
                  </strong>
                  {" | "}
                  Half Day:
                  {" "}
                  <strong className="text-warning">
                    {
                      dailyAttendanceSummary.halfDay
                    }
                  </strong>
                  {" | "}
                  Absent:
                  {" "}
                  <strong className="text-danger">
                    {
                      dailyAttendanceSummary.absent
                    }
                  </strong>
                  <br />
                  Deduction:
                  {" "}
                  <strong className="text-danger">
                    ₹
                    {
                      payrollSummary.totalDeduction.toFixed(
                        2
                      )
                    }
                  </strong>
                  <br />
                  Net Payroll:
                  {" "}
                  <strong className="text-success">
                    ₹
                    {
                      payrollSummary.totalNetSalary.toFixed(
                        2
                      )
                    }
                  </strong>
                </div>
              </div>
              <div className="modal-footer">
                <button
                  className="btn btn-secondary"
                  onClick={() =>
                    setShowSaveModal(
                      false
                    )
                  }
                >
                  Cancel
                </button>
                <button
                  className="btn btn-success"
                  disabled={
                    loading ||
                    !canAdd
                  }
                  onClick={
                    savePayroll
                  }
                >
                  {loading
                    ? "Saving..."
                    : "Save New Payroll"}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
      {/* ============================================================
          EXPORT MODAL
      ============================================================ */}
      {showExportModal && (
        <div className="modal d-block bg-dark bg-opacity-50 payroll-modal-shell">
          <div className="modal-dialog modal-dialog-scrollable">
            <div className="modal-content">
              <div className="modal-header">
                <h5>
                  Select Export Columns
                </h5>
                <button
                  type="button"
                  className="btn btn-link text-dark p-0 payroll-modal-close"
                  aria-label="Close"
                  onClick={() =>
                    setShowExportModal(
                      false
                    )
                  }
                >
                  ×
                </button>
              </div>
              <div className="modal-body">
                <button
                  className="btn btn-sm btn-primary"
                  onClick={
                    selectAllColumns
                  }
                >
                  Select All
                </button>
                &nbsp;
                <button
                  className="btn btn-sm btn-secondary"
                  onClick={
                    deselectAllColumns
                  }
                >
                  Deselect All
                </button>
                <hr />
                {allColumns.map(
                  (column) => (
                    <div
                      className="form-check"
                      key={
                        column.key
                      }
                    >
                      <input
                        type="checkbox"
                        className="form-check-input"
                        id={
                          `column_${column.key}`
                        }
                        checked={
                          selectedColumns.includes(
                            column.key
                          )
                        }
                        onChange={() =>
                          toggleColumn(
                            column.key
                          )
                        }
                      />
                      <label
                        className="form-check-label"
                        htmlFor={
                          `column_${column.key}`
                        }
                      >
                        {
                          column.label
                        }
                      </label>
                    </div>
                  )
                )}
              </div>
              <div className="modal-footer">
                <button
                  className="btn btn-secondary"
                  onClick={() =>
                    setShowExportModal(
                      false
                    )
                  }
                >
                  Cancel
                </button>
                <button
                  className="btn btn-primary"
                  disabled={
                    exportType === "excel"
                      ? !canExport
                      : !canDownload
                  }
                  onClick={
                    handleExport
                  }
                >
                  Export{" "}
                  {
                    exportType.toUpperCase()
                  }
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
      <style>{`
        .payroll-engine-page .table-responsive {
          overflow-x: auto;
          -webkit-overflow-scrolling: touch;
        }
        .payroll-engine-page .table {
          min-width: 1500px;
        }
        .payroll-modal-shell {
          position: fixed;
          inset: 0;
          padding: 10px;
          overflow: hidden !important;
        }
        .payroll-modal-shell .modal-dialog {
          height: calc(100dvh - 20px);
          max-height: calc(100dvh - 20px);
          margin: 0 auto;
          display: flex;
          align-items: stretch;
        }
        .payroll-modal-shell .modal-content {
          width: 100%;
          height: 100%;
          max-height: 100%;
          display: flex;
          flex-direction: column;
          overflow: hidden;
        }
        .payroll-modal-shell .modal-header,
        .payroll-modal-shell .modal-footer {
          flex: 0 0 auto;
        }
        .payroll-modal-shell .modal-body {
          flex: 1 1 auto;
          min-height: 0;
          overflow-y: auto;
          overflow-x: auto;
          -webkit-overflow-scrolling: touch;
        }
        .payroll-modal-shell .modal-footer {
          position: sticky;
          bottom: 0;
          z-index: 5;
          background: #fff;
          flex-wrap: wrap;
          padding-bottom: max(.75rem, env(safe-area-inset-bottom));
        }
        .payroll-modal-close {
          font-size: 2rem;
          line-height: 1;
          text-decoration: none !important;
        }
        @media (max-width: 767px) {
          .payroll-engine-page .row > [class*="col-"] {
            margin-bottom: 10px;
          }
          .payroll-engine-page .text-right {
            text-align: left !important;
          }
          .payroll-engine-page .text-right .btn {
            margin-top: 6px;
            margin-bottom: 6px;
          }
          .payroll-engine-page .btn {
            white-space: normal;
          }
          .payroll-engine-page .input-group {
            flex-wrap: nowrap;
            min-width: 160px;
          }
          .payroll-modal-shell {
            padding: 6px;
          }
          .payroll-modal-shell .modal-dialog {
            height: calc(100dvh - 12px);
            max-height: calc(100dvh - 12px);
          }
          .payroll-modal-shell .modal-footer .btn {
            flex: 1 1 auto;
          }
        }
      `}</style>
    </div>
  );
};
export default PayrollEngine;
import React, { useEffect, useMemo, useState } from "react";

import {

  collection,

  getDocs,

  getDoc,

  query,

  where,

  doc,

  writeBatch,

  serverTimestamp,

} from "firebase/firestore";

import { getAuth, onAuthStateChanged } from "firebase/auth";

import {

  startRegistration,

  startAuthentication,

  platformAuthenticatorIsAvailable,

  browserSupportsWebAuthn,

} from "@simplewebauthn/browser";

import { db } from "../firebase/firebase";
import { usePagePermissions } from "../hooks/usePagePermissions";

/*

|--------------------------------------------------------------------------

| API

|--------------------------------------------------------------------------

|

| IMPORTANT:

| We are NOT writing:

|

| http\://localhost:5000/api/...

|

| React will use package.json:

|

| "proxy": "http\://localhost:5000"

|

| Therefore:

|

| /api/... -> localhost:5000/api/...

|

*/

const API_BASE = "/api";

const clean = (value) => String(value ?? "").trim();

const normalizeRole = (role) =>
  clean(
    typeof role === "object"
      ? role?.value || role?.name || role?.label
      : role
  )
    .toLowerCase()
    .replace(/[\s_-]/g, "");

/* ========================================================================

   HELPERS

\======================================================================== */

const getToday = () => {

  const now = new Date();

  const localDate = new Date(

    now.getTime() - now.getTimezoneOffset() * 60000

  );

  return localDate.toISOString().split("T")[0];

};

const getCurrentTime = () => {

  return new Date().toLocaleTimeString("en-GB", {

    hour: "2-digit",

    minute: "2-digit",

    hour12: false,

  });

};

/* ========================================================================

   COMPONENT

\======================================================================== */

export const HrAttendance = () => {

  /* ======================================================================

     PAGE PERMISSIONS / ACTIVE ROLE

  ====================================================================== */

  const {
    activeRole,
    pagePath,
    loading: permissionLoading,
    error: permissionError,
    canView,
    canAdd,
    canEdit
  } = usePagePermissions();

  const activeRoleKey = normalizeRole(activeRole);
  const isSuperAdmin = activeRoleKey === "superadmin";
  const isFacultyRole = activeRoleKey === "faculty";

  const [loggedInUser, setLoggedInUser] = useState(null);
  const [authReady, setAuthReady] = useState(false);
  const [scopeError, setScopeError] = useState("");
  const [scopedCollegeId, setScopedCollegeId] = useState("");
  const [roleScopeLoading, setRoleScopeLoading] = useState(false);

  /* ======================================================================

     STATES

  ====================================================================== */

  const [activeTab, setActiveTab] = useState("manual");

  const [roles, setRoles] = useState([]);

  const [colleges, setColleges] = useState([]);

  const [departments, setDepartments] = useState([]);

  const [employees, setEmployees] = useState([]);

  const [attendanceRows, setAttendanceRows] = useState([]);

  const [filters, setFilters] = useState({

    collegeId: "",

    roleId: "",

    departmentId: "",

    date: getToday(),

  });

  const [selectedEmployeeId, setSelectedEmployeeId] = useState("");

  const [searchText, setSearchText] = useState("");

  const [loading, setLoading] = useState(false);

  const [biometricLoading, setBiometricLoading] = useState(false);

  const [webAuthnSupported, setWebAuthnSupported] = useState(false);

  const [platformAuthenticatorAvailable, setPlatformAuthenticatorAvailable] =

    useState(false);

  const [backendOnline, setBackendOnline] = useState(false);

  const [backendChecking, setBackendChecking] = useState(true);

  const [punchAction, setPunchAction] = useState("AUTO");

  /* ======================================================================

     INITIAL LOAD

  ====================================================================== */

  useEffect(() => {
    checkBiometricSupport();
    checkBackend();

    const auth = getAuth();

    const unsubscribe = onAuthStateChanged(
      auth,
      async (firebaseUser) => {
        setAuthReady(false);
        setScopeError("");

        if (!firebaseUser) {
          setLoggedInUser(null);
          setScopedCollegeId("");
          setScopeError(
            "Please login to ERP to access HR Attendance."
          );
          clearRoleScopedData();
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
              ...directSnap.data()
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
                ...emailSnap.docs[0].data()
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
            "Logged-in ERP profile load error:",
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
    // eslint-disable-next-line react-hooks/exhaustive-deps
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
    loggedInUser?.id
  ]);

  /* ======================================================================

     CHECK BACKEND

  ====================================================================== */

  const checkBackend = async () => {

    try {

      setBackendChecking(true);

      const response = await fetch(`${API_BASE}/health`);

      if (!response.ok) {

        throw new Error("Backend unavailable");

      }

      const data = await response.json();

      setBackendOnline(data?.success === true);

    } catch (error) {

      console.error("Backend connection error:", error);

      setBackendOnline(false);

    } finally {

      setBackendChecking(false);

    }

  };

  /* ======================================================================

     WEBAUTHN SUPPORT

  ====================================================================== */

  const checkBiometricSupport = async () => {

    try {

      const supported = browserSupportsWebAuthn();

      setWebAuthnSupported(supported);

      if (!supported) {

        setPlatformAuthenticatorAvailable(false);

        return;

      }

      const available = await platformAuthenticatorIsAvailable();

      setPlatformAuthenticatorAvailable(available);

    } catch (error) {

      console.error("WebAuthn check:", error);

      setWebAuthnSupported(false);

      setPlatformAuthenticatorAvailable(false);

    }

  };

  /* ======================================================================

     LOAD MASTER DATA

  ====================================================================== */

  const resolveOwnCollege = async (profile) => {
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
          ...directSnap.data()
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
      "collegeName"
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
            ...snapshot.docs[0].data()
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

  const isOwnEmployee = (employee) => {
    if (!employee || !loggedInUser) {
      return false;
    }

    const authUid =
      getAuth().currentUser?.uid || "";

    const ids = [
      loggedInUser.id,
      loggedInUser.uid,
      authUid
    ]
      .filter(Boolean)
      .map(String);

    if (
      ids.includes(
        String(employee.id || employee.uid || "")
      )
    ) {
      return true;
    }

    const loggedCode = clean(
      loggedInUser.facultyCode ||
      loggedInUser.employeeCode ||
      loggedInUser.employeeId
    );

    const employeeCode = clean(
      employee.facultyCode ||
      employee.employeeCode ||
      employee.employeeId
    );

    return Boolean(
      loggedCode &&
      employeeCode &&
      loggedCode.toLowerCase() ===
      employeeCode.toLowerCase()
    );
  };

  const canAccessEmployee = (employee) => {
    if (!canView || !employee) {
      return false;
    }

    const employeeCollegeId =
      clean(employee.collegeId) ||
      clean(filters.collegeId);

    if (
      employeeCollegeId &&
      !canAccessCollege(employeeCollegeId)
    ) {
      return false;
    }

    if (isFacultyRole) {
      return isOwnEmployee(employee);
    }

    return true;
  };

  const rowCanBeChanged = (row) => {
    if (!row) return false;

    const employee =
      employees.find(
        (item) => item.id === row.userId
      ) || {
        id: row.userId,
        collegeId: row.collegeId,
        employeeCode: row.employeeCode
      };

    if (!canAccessEmployee(employee)) {
      return false;
    }

    return row.previouslySaved
      ? canEdit
      : canAdd;
  };

  const clearRoleScopedData = () => {
    setRoles([]);
    setColleges([]);
    setDepartments([]);
    setEmployees([]);
    setAttendanceRows([]);
    setSelectedEmployeeId("");
    setSearchText("");
    setActiveTab("manual");
    setFilters({
      collegeId: "",
      roleId: "",
      departmentId: "",
      date: getToday()
    });
  };

  const loadMasters = async (
    profile = loggedInUser
  ) => {
    try {
      const rolesSnapshot = await getDocs(
        collection(db, "role_master")
      );

      const roleList =
        rolesSnapshot.docs.map((item) => ({
          id: item.id,
          ...item.data()
        }));

      setRoles(roleList);

      if (isSuperAdmin) {
        const collegesSnapshot =
          await getDocs(
            collection(db, "colleges")
          );

        const collegeList =
          collegesSnapshot.docs.map((item) => ({
            id: item.id,
            ...item.data()
          }));

        setColleges(collegeList);
        setScopedCollegeId("");

        return {
          roles: roleList,
          ownCollege: null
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

      setScopedCollegeId(
        ownCollege.id
      );
      setColleges([ownCollege]);

      setFilters((previous) => ({
        ...previous,
        collegeId: ownCollege.id
      }));

      await loadDepartments(
        ownCollege.id
      );

      return {
        roles: roleList,
        ownCollege
      };
    } catch (error) {
      console.error(error);
      setRoles([]);
      setColleges([]);
      setDepartments([]);
      alert("Unable to load HR master data.");
      return null;
    }
  };

  const initializeRoleScope = async () => {
    try {
      setRoleScopeLoading(true);
      setScopeError("");

      const master =
        await loadMasters(
          loggedInUser
        );

      if (!master) {
        return;
      }

      if (!isFacultyRole) {
        return;
      }

      const ownCollegeId =
        master.ownCollege?.id || "";

      const ownDepartmentId =
        clean(
          loggedInUser.departmentId ||
          loggedInUser.department?.id ||
          loggedInUser.department?.value
        );

      setFilters((previous) => ({
        ...previous,
        collegeId: ownCollegeId,
        departmentId:
          ownDepartmentId,
        date: getToday()
      }));

      await loadEmployeesForContext({
        collegeId: ownCollegeId,
        departmentId:
          ownDepartmentId,
        roleId: "",
        date: getToday(),
        onlyOwnUser: true,
        scopedCollegeIdOverride:
          ownCollegeId
      });
    } catch (error) {
      console.error(
        "Role scope initialization error:",
        error
      );

      setScopeError(
        error.message ||
        "Unable to prepare role-based HR attendance access."
      );
    } finally {
      setRoleScopeLoading(false);
    }
  };

  /* ======================================================================

     LOAD DEPARTMENTS

  ====================================================================== */

  const loadDepartments = async (collegeId) => {

    try {
      if (!collegeId) {
        setDepartments([]);
        return [];
      }

      if (
        !isSuperAdmin &&
        scopedCollegeId &&
        !canAccessCollege(collegeId)
      ) {
        setDepartments([]);
        return [];
      }

      const departmentQuery = query(
        collection(db, "departments"),
        where("collegeId", "==", collegeId)
      );

      const snapshot = await getDocs(
        departmentQuery
      );

      const departmentList =
        snapshot.docs.map((item) => ({
          id: item.id,
          ...item.data()
        }));

      setDepartments(
        departmentList
      );

      return departmentList;
    } catch (error) {
      console.error(error);
      alert(
        "Unable to load departments."
      );
      setDepartments([]);
      return [];
    }

  };

  /* ======================================================================

     FILTER

  ====================================================================== */

  const handleFilterChange = (event) => {

    const { name, value } = event.target;

    if (name === "collegeId") {

      if (!isSuperAdmin) {
        return;
      }

      setFilters((previous) => ({

        ...previous,

        collegeId: value,

        departmentId: "",

      }));

      setDepartments([]);

      setEmployees([]);

      setAttendanceRows([]);

      setSelectedEmployeeId("");

      if (value) {

        loadDepartments(value);

      }

      return;

    }

    setFilters((previous) => ({

      ...previous,

      [name]: value,

    }));

    if (name !== "date") {

      setEmployees([]);

      setAttendanceRows([]);

      setSelectedEmployeeId("");

    }

  };

  /* ======================================================================

     ROLE INFORMATION

  ====================================================================== */

  const getRoleInformation = (roleId) => {

    return roles.find(

      (role) =>

        role.id === roleId ||

        role.value === roleId ||

        role.label === roleId

    );

  };

  const getRoleName = (employee) => {

    if (employee.roleName) {

      return employee.roleName;

    }

    const role =

      getRoleInformation(employee.roleId) ||

      getRoleInformation(employee.role);

    return (

      role?.label ||

      role?.name ||

      role?.value ||

      employee.role ||

      ""

    );

  };

  /* ======================================================================

     LOAD FACULTY / STAFF

  ====================================================================== */

  const loadEmployeesForContext = async ({
    collegeId: targetCollegeId,
    roleId: targetRoleId = "",
    departmentId: targetDepartmentId = "",
    date: targetDate = filters.date,
    onlyOwnUser = false,
    scopedCollegeIdOverride = ""
  }) => {
    if (!targetCollegeId) {
      return [];
    }

    if (
      !isSuperAdmin &&
      !canAccessCollege(
        targetCollegeId,
        scopedCollegeIdOverride
      )
    ) {
      alert(
        "You cannot load attendance for another college."
      );
      return [];
    }

    const usersQuery = query(
      collection(db, "users"),
      where("collegeId", "==", targetCollegeId)
    );

    const snapshot = await getDocs(
      usersQuery
    );

    let employeeList =
      snapshot.docs.map((item) => ({
        id: item.id,
        ...item.data()
      }));

    if (targetRoleId) {
      const selectedRole = roles.find(
        (role) =>
          role.id === targetRoleId ||
          role.value === targetRoleId ||
          role.label === targetRoleId
      );

      employeeList =
        employeeList.filter((employee) => (
          employee.roleId === targetRoleId ||
          employee.role === targetRoleId ||
          employee.role === selectedRole?.value ||
          employee.role === selectedRole?.label ||
          employee.roleName === selectedRole?.label
        ));
    }

    if (targetDepartmentId) {
      employeeList =
        employeeList.filter(
          (employee) =>
            !employee.departmentId ||
            employee.departmentId ===
            targetDepartmentId
        );
    }

    if (
      onlyOwnUser ||
      isFacultyRole
    ) {
      employeeList =
        employeeList.filter(
          (employee) =>
            isOwnEmployee(employee)
        );
    }

    employeeList.sort((a, b) => {
      const nameA =
        a.name ||
        a.fullName ||
        a.displayName ||
        a.userName ||
        "";

      const nameB =
        b.name ||
        b.fullName ||
        b.displayName ||
        b.userName ||
        "";

      return nameA.localeCompare(
        nameB
      );
    });

    setEmployees(employeeList);

    await loadAttendance(
      employeeList,
      targetDate
    );

    if (
      isFacultyRole &&
      employeeList.length === 1
    ) {
      setSelectedEmployeeId(
        employeeList[0].id
      );
    }

    return employeeList;
  };

  const loadEmployees = async () => {

    if (!canView) {
      alert(
        "You do not have View permission."
      );
      return;
    }

    if (!filters.collegeId) {
      alert("Please select College.");
      return;
    }

    if (
      !isSuperAdmin &&
      !canAccessCollege(
        filters.collegeId
      )
    ) {
      alert(
        "You cannot load attendance for another college."
      );
      return;
    }

    try {
      setLoading(true);

      await loadEmployeesForContext({
        collegeId:
          filters.collegeId,
        roleId:
          filters.roleId,
        departmentId:
          filters.departmentId,
        date:
          filters.date,
        onlyOwnUser:
          isFacultyRole
      });
    } catch (error) {
      console.error(error);
      alert(
        "Unable to load faculty/staff."
      );
    } finally {
      setLoading(false);
    }

  };

  /* ======================================================================

     LOAD ATTENDANCE

  ====================================================================== */

  const loadAttendance = async (
    employeeList,
    attendanceDate = filters.date
  ) => {

    try {
      const rows = await Promise.all(
        employeeList.map(async (employee) => {
          const attendanceId =
            `${attendanceDate}_${employee.id}`;

          const attendanceRef = doc(
            db,
            "attendance_logs",
            attendanceId
          );

          const attendanceSnapshot =
            await getDoc(
              attendanceRef
            );

          const savedAttendance =
            attendanceSnapshot.exists()
              ? attendanceSnapshot.data()
              : {};

          return {
            attendanceId,
            userId: employee.id,
            userName:
              employee.name ||
              employee.fullName ||
              employee.displayName ||
              employee.userName ||
              "Unknown",
            email:
              employee.email || "",
            employeeCode:
              employee.employeeCode ||
              employee.employeeId ||
              employee.facultyCode ||
              "",
            roleId:
              employee.roleId ||
              employee.role ||
              "",
            roleName:
              getRoleName(employee),
            collegeId:
              employee.collegeId || "",
            departmentId:
              employee.departmentId || "",
            biometricRegistered:
              employee.biometricRegistered === true,
            status:
              savedAttendance.status ||
              "Present",
            checkIn:
              savedAttendance.checkIn ||
              "",
            checkOut:
              savedAttendance.checkOut ||
              "",
            remarks:
              savedAttendance.remarks ||
              "",
            source:
              savedAttendance.source ||
              "MANUAL_HR",
            previouslySaved:
              attendanceSnapshot.exists()
          };
        })
      );

      setAttendanceRows(
        rows
      );
    } catch (error) {
      console.error(error);
      alert(
        "Unable to load attendance."
      );
    }

  };

  /* ======================================================================

     UPDATE ATTENDANCE ROW

  ====================================================================== */

  const updateAttendanceRow = (
    userId,
    field,
    value
  ) => {
    const targetRow =
      attendanceRows.find(
        (row) =>
          row.userId === userId
      );

    if (
      !targetRow ||
      !rowCanBeChanged(
        targetRow
      )
    ) {
      alert(
        targetRow?.previouslySaved
          ? "Edit permission is required to modify existing attendance."
          : "Add permission is required to create new attendance."
      );
      return;
    }

    setAttendanceRows((previous) =>
      previous.map((row) =>
        row.userId === userId
          ? {
            ...row,
            [field]: value
          }
          : row
      )
    );
  };

  /* ======================================================================

     MARK ALL PRESENT

  ====================================================================== */

  const markAllPresent = () => {
    const currentTime =
      getCurrentTime();

    let changed = 0;

    setAttendanceRows((previous) =>
      previous.map((row) => {
        if (!rowCanBeChanged(row)) {
          return row;
        }

        changed += 1;

        return {
          ...row,
          status: "Present",
          checkIn:
            row.checkIn ||
            currentTime
        };
      })
    );

    if (!changed) {
      alert(
        "No rows are editable with your current Add/Edit permissions."
      );
    }
  };

  /* ======================================================================

     CLEAR TIMES FOR ABSENT ETC.

  ====================================================================== */

  const handleStatusChange = (
    row,
    status
  ) => {
    if (!rowCanBeChanged(row)) {
      alert(
        row?.previouslySaved
          ? "Edit permission is required to modify existing attendance."
          : "Add permission is required to create new attendance."
      );
      return;
    }

    setAttendanceRows((previous) =>
      previous.map((item) => {
        if (
          item.userId !==
          row.userId
        ) {
          return item;
        }

        if (
          status === "Absent" ||
          status === "Leave" ||
          status === "CL" ||
          status === "SL" ||
          status === "Holiday"
        ) {
          return {
            ...item,
            status,
            checkIn: "",
            checkOut: ""
          };
        }

        return {
          ...item,
          status
        };
      })
    );
  };

  /* ======================================================================

     SAVE MANUAL ATTENDANCE

  ====================================================================== */

  const saveManualAttendance = async () => {
    if (!attendanceRows.length) {
      alert(
        "No attendance records to save."
      );
      return;
    }

    if (
      !canAccessCollege(
        filters.collegeId
      )
    ) {
      alert(
        "You cannot save attendance for another college."
      );
      return;
    }

    const editableRows =
      attendanceRows.filter(
        (row) =>
          rowCanBeChanged(row)
      );

    if (!editableRows.length) {
      alert(
        "No attendance rows are editable with your current Add/Edit permissions."
      );
      return;
    }

    try {
      setLoading(true);

      const batch =
        writeBatch(db);

      editableRows.forEach((row) => {
        const attendanceRef = doc(
          db,
          "attendance_logs",
          row.attendanceId
        );

        const previousBiometricSource =
          row.source === "BIOMETRIC_WEBAUTHN" ||
          row.source === "BIOMETRIC_DEVICE";

        batch.set(
          attendanceRef,
          {
            userId:
              row.userId,
            userName:
              row.userName,
            employeeCode:
              row.employeeCode || "",
            roleId:
              row.roleId || "",
            roleName:
              row.roleName || "",
            collegeId:
              row.collegeId || "",
            departmentId:
              row.departmentId || "",
            date:
              filters.date,
            status:
              row.status || "Present",
            checkIn:
              row.checkIn || "",
            checkOut:
              row.checkOut || "",
            remarks:
              row.remarks || "",
            source:
              previousBiometricSource
                ? row.source
                : "MANUAL_HR",
            lastUpdatedSource:
              "MANUAL_HR",
            updatedAt:
              serverTimestamp()
          },
          {
            merge: true
          }
        );
      });

      await batch.commit();

      alert(
        `Attendance saved successfully for ${editableRows.length} record(s).`
      );

      await loadEmployees();
    } catch (error) {
      console.error(error);

      alert(
        `Attendance could not be saved.\n\n${error.message}`
      );
    } finally {
      setLoading(false);
    }
  };

  /* ======================================================================

     CALCULATE HOURS

  ====================================================================== */

  const calculateHours = (

    checkIn,

    checkOut

  ) => {

    if (!checkIn || !checkOut) {

      return "-";

    }

    const [inHour, inMinute] = checkIn

      .split(":")

      .map(Number);

    const [outHour, outMinute] = checkOut

      .split(":")

      .map(Number);

    const checkInMinutes =

      inHour * 60 + inMinute;

    const checkOutMinutes =

      outHour * 60 + outMinute;

    if (

      Number.isNaN(checkInMinutes) ||

      Number.isNaN(checkOutMinutes) ||

      checkOutMinutes < checkInMinutes

    ) {

      return "-";

    }

    const difference =

      checkOutMinutes - checkInMinutes;

    const hours = Math.floor(

      difference / 60

    );

    const minutes =

      difference % 60;

    return `${hours}h ${minutes}m`;

  };

  /* ======================================================================

     API REQUEST

  ====================================================================== */

  const apiRequest = async (

    url,

    data = {}

  ) => {

    try {

      const auth = getAuth();

      const currentUser =

        auth.currentUser;

      if (!currentUser) {

        throw new Error(

          "Please login to ERP again."

        );

      }

      const token =

        await currentUser.getIdToken();

      const response = await fetch(

        `${API_BASE}${url}`,

        {

          method: "POST",

          headers: {

            "Content-Type":

              "application/json",

            Authorization:

              `Bearer ${token}`,

          },

          body: JSON.stringify(data),

        }

      );

      let responseData = {};

      const contentType =

        response.headers.get(

          "content-type"

        );

      if (

        contentType &&

        contentType.includes(

          "application/json"

        )

      ) {

        responseData =

          await response.json();

      } else {

        const text =

          await response.text();

        responseData = {

          message: text,

        };

      }

      if (!response.ok) {

        throw new Error(

          responseData.message ||

          responseData.error ||

          `Server error ${response.status}`

        );

      }

      return responseData;

    } catch (error) {

      console.error(

        "Biometric API Error:",

        error

      );

      if (

        error instanceof TypeError &&

        error.message.includes(

          "fetch"

        )

      ) {

        throw new Error(

          "Biometric backend is not running. Start the backend server on port 5000."

        );

      }

      throw error;

    }

  };

  /* ======================================================================

     REGISTER WINDOWS HELLO

  ====================================================================== */

  const registerBiometric = async () => {

    if (!selectedEmployeeId) {

      alert(

        "Please select Faculty / Staff."

      );

      return;

    }

    const employee =
      employees.find(
        (item) =>
          item.id ===
          selectedEmployeeId
      );

    if (
      !employee ||
      !canAccessEmployee(employee)
    ) {
      alert(
        "You cannot manage biometric registration for this employee."
      );
      return;
    }

    const alreadyRegistered =
      selectedAttendance?.biometricRegistered ||
      employee.biometricRegistered;

    if (
      alreadyRegistered
        ? !canEdit
        : !canAdd
    ) {
      alert(
        alreadyRegistered
          ? "Edit permission is required to re-register biometric."
          : "Add permission is required to register biometric."
      );
      return;
    }

    if (!backendOnline) {

      alert(

        "Biometric backend is offline.\n\nPlease start the backend server first."

      );

      return;

    }

    if (!webAuthnSupported) {

      alert(

        "WebAuthn is not supported by this browser."

      );

      return;

    }

    if (

      !platformAuthenticatorAvailable

    ) {

      alert(

        "Windows Hello / platform authenticator is not available on this computer."

      );

      return;

    }

    try {

      setBiometricLoading(true);

      /* ------------------------------------------------------------

         1. GET REGISTRATION OPTIONS

      ------------------------------------------------------------ */

      const optionsJSON =

        await apiRequest(

          "/hr-biometric/register-options",

          {

            userId:

              selectedEmployeeId,

          }

        );

      /* ------------------------------------------------------------

         2. WINDOWS HELLO

      ------------------------------------------------------------ */

      const registrationResponse =

        await startRegistration({

          optionsJSON,

        });

      /* ------------------------------------------------------------

         3. VERIFY

      ------------------------------------------------------------ */

      const verification =

        await apiRequest(

          "/hr-biometric/register-verify",

          {

            userId:

              selectedEmployeeId,

            response:

              registrationResponse,

          }

        );

      if (verification.verified) {

        alert(

          "Biometric / Windows Hello registration completed successfully."

        );

        await loadEmployees();

      } else {

        alert(

          "Biometric registration could not be verified."

        );

      }

    } catch (error) {

      console.error(error);

      if (

        error?.name ===

        "NotAllowedError"

      ) {

        alert(

          "Windows Hello registration was cancelled or timed out."

        );

        return;

      }

      if (

        error?.name ===

        "InvalidStateError"

      ) {

        alert(

          "This Windows Hello credential may already be registered."

        );

        return;

      }

      alert(

        `Registration failed.\n\n${error.message}`

      );

    } finally {

      setBiometricLoading(false);

    }

  };

  /* ======================================================================

     BIOMETRIC PUNCH

  ====================================================================== */

  const biometricPunch = async () => {

    if (!selectedEmployeeId) {

      alert(

        "Please select Faculty / Staff."

      );

      return;

    }

    const employee =
      employees.find(
        (item) =>
          item.id ===
          selectedEmployeeId
      );

    if (
      !employee ||
      !canAccessEmployee(employee)
    ) {
      alert(
        "You cannot record biometric attendance for this employee."
      );
      return;
    }

    const hasExistingAttendance =
      Boolean(
        selectedAttendance?.previouslySaved ||
        selectedAttendance?.checkIn ||
        selectedAttendance?.checkOut
      );

    if (
      hasExistingAttendance
        ? !canEdit
        : !canAdd
    ) {
      alert(
        hasExistingAttendance
          ? "Edit permission is required to update existing attendance."
          : "Add permission is required to create attendance."
      );
      return;
    }

    if (!backendOnline) {

      alert(

        "Biometric backend is offline."

      );

      return;

    }

    try {

      setBiometricLoading(true);

      /* ------------------------------------------------------------

         AUTH OPTIONS

      ------------------------------------------------------------ */

      const optionsJSON =

        await apiRequest(

          "/hr-biometric/auth-options",

          {

            userId:

              selectedEmployeeId,

          }

        );

      /* ------------------------------------------------------------

         WINDOWS HELLO

      ------------------------------------------------------------ */

      const authenticationResponse =

        await startAuthentication({

          optionsJSON,

        });

      /* ------------------------------------------------------------

         VERIFY + ATTENDANCE

      ------------------------------------------------------------ */

      const result =

        await apiRequest(

          "/hr-biometric/auth-verify",

          {

            userId:

              selectedEmployeeId,

            action:

              punchAction,

            response:

              authenticationResponse,

          }

        );

      if (result.verified) {

        alert(

          result.message ||

          "Attendance recorded successfully."

        );

        await loadEmployees();

      }

    } catch (error) {

      console.error(error);

      if (

        error?.name ===

        "NotAllowedError"

      ) {

        alert(

          "Biometric verification was cancelled or timed out."

        );

        return;

      }

      alert(

        `Biometric attendance failed.\n\n${error.message}`

      );

    } finally {

      setBiometricLoading(false);

    }

  };

  /* ======================================================================

     EMPLOYEE FILTER

  ====================================================================== */

  const visibleRows = useMemo(() => {

    if (!searchText.trim()) {

      return attendanceRows;

    }

    const search =

      searchText

        .trim()

        .toLowerCase();

    return attendanceRows.filter(

      (row) =>

        row.userName

          .toLowerCase()

          .includes(search) ||

        row.employeeCode

          .toLowerCase()

          .includes(search) ||

        row.roleName

          .toLowerCase()

          .includes(search) ||

        row.email

          .toLowerCase()

          .includes(search)

    );

  }, [attendanceRows, searchText]);

  /* ======================================================================

     SELECTED EMPLOYEE

  ====================================================================== */

  const selectedEmployee =

    employees.find(

      (employee) =>

        employee.id ===

        selectedEmployeeId

    );

  const selectedAttendance =

    attendanceRows.find(

      (row) =>

        row.userId ===

        selectedEmployeeId

    );

  /* ======================================================================

     SOURCE LABEL

  ====================================================================== */

  const getSourceLabel = (source) => {

    switch (source) {

      case "BIOMETRIC_WEBAUTHN":

        return "Biometric";

      case "BIOMETRIC_DEVICE":

        return "Device";

      default:

        return "Manual";

    }

  };

  /* ======================================================================

     ACCESS STATE

  ====================================================================== */

  if (
    permissionLoading ||
    !authReady ||
    roleScopeLoading
  ) {
    return (
      <div className="content-wrapper">
        <div className="card">
          <div className="card-body text-center py-5">
            Loading HR Attendance...
          </div>
        </div>
      </div>
    );
  }

  if (!canView) {
    return (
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
    );
  }

  /* ======================================================================

     RENDER

  ====================================================================== */

  return (

    <div className="content-wrapper hr-attendance-page">

      {scopeError && (
        <div className="alert alert-danger">
          {scopeError}
        </div>
      )}

      {/* ================================================================

          PAGE TITLE

      ================================================================ */}

      <div className="row gutters">

        <div className="col-xl-12">

          <div className="card">

            <div className="card-header">

              <div className="card-title">

                HR Attendance Management

              </div>

            </div>

            <div className="card-body">

              <p className="mb-2">

                Manage Faculty / Staff manual and

                biometric attendance.

              </p>

              <div>

                <span className="mr-3">

                  Biometric Server:{" "}

                  {backendChecking ? (

                    <b>Checking...</b>

                  ) : backendOnline ? (

                    <b className="text-success">

                      Connected

                    </b>

                  ) : (

                    <b className="text-danger">

                      Offline

                    </b>

                  )}

                </span>

                <span className="ml-3">

                  Windows Hello:{" "}

                  {platformAuthenticatorAvailable ? (

                    <b className="text-success">

                      Available

                    </b>

                  ) : (

                    <b className="text-danger">

                      Not Available

                    </b>

                  )}

                </span>

                {!backendOnline && (

                  <button

                    type="button"

                    className="btn btn-sm btn-secondary ml-3"

                    onClick={checkBackend}

                  >

                    Recheck Server

                  </button>

                )}

              </div>

            </div>

          </div>

        </div>

      </div>

      {/* ================================================================

          TABS

      ================================================================ */}

      <div className="row gutters">

        <div className="col-xl-12">

          <div className="card">

            <div className="card-body">

              <button

                type="button"

                className={`btn mr-2 ${activeTab === "manual"

                    ? "btn-primary"

                    : "btn-light"

                  }`}

                onClick={() =>

                  setActiveTab("manual")

                }

              >

                Manual Attendance

              </button>

              {(canAdd || canEdit) && (
                <button

                  type="button"

                  className={`btn mr-2 ${activeTab === "register"

                      ? "btn-primary"

                      : "btn-light"

                    }`}

                  onClick={() =>

                    setActiveTab("register")

                  }

                >

                  Register Biometric

                </button>
              )}

              {(canAdd || canEdit) && (
                <button

                  type="button"

                  className={`btn mr-2 ${activeTab === "punch"

                      ? "btn-primary"

                      : "btn-light"

                    }`}

                  onClick={() =>

                    setActiveTab("punch")

                  }

                >

                  Biometric Punch

                </button>
              )}

              <button

                type="button"

                className={`btn ${activeTab === "device"

                    ? "btn-primary"

                    : "btn-light"

                  }`}

                onClick={() =>

                  setActiveTab("device")

                }

              >

                Biometric Device

              </button>

            </div>

          </div>

        </div>

      </div>

      {/* ================================================================

          FILTERS

      ================================================================ */}

      <div className="row gutters">

        <div className="col-xl-12">

          <div className="card">

            <div className="card-header">

              <div className="card-title">

                Attendance Filter

              </div>

            </div>

            <div className="card-body">

              <div className="row gutters">

                {/* COLLEGE */}

                <div className="col-xl-3 col-lg-3 col-md-6">

                  <div className="form-group">

                    <label>College</label>

                    {isSuperAdmin ? (
                      <select
                        className="form-control"
                        name="collegeId"
                        value={filters.collegeId}
                        onChange={handleFilterChange}
                      >
                        <option value="">
                          Select College
                        </option>

                        {colleges.map(
                          (college) => (
                            <option
                              key={college.id}
                              value={college.id}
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
                          colleges.find(
                            (college) =>
                              college.id ===
                              filters.collegeId
                          )?.name ||
                          loggedInUser?.collegeName ||
                          "-"
                        }
                        readOnly
                      />
                    )}

                  </div>

                </div>

                {/* ROLE */}

                <div className="col-xl-3 col-lg-3 col-md-6">

                  <div className="form-group">

                    <label>Role</label>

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
                        name="roleId"
                        value={filters.roleId}
                        onChange={handleFilterChange}
                      >
                        <option value="">
                          All Roles
                        </option>

                        {roles.map(
                          (role) => (
                            <option
                              key={role.id}
                              value={role.id}
                            >
                              {role.label ||
                                role.name ||
                                role.value}
                            </option>
                          )
                        )}
                      </select>
                    )}

                  </div>

                </div>

                {/* DEPARTMENT */}

                <div className="col-xl-3 col-lg-3 col-md-6">

                  <div className="form-group">

                    <label>

                      Department

                    </label>

                    {isFacultyRole ? (
                      <input
                        type="text"
                        className="form-control"
                        value={
                          departments.find(
                            (department) =>
                              department.id ===
                              filters.departmentId
                          )?.name ||
                          loggedInUser?.departmentName ||
                          "-"
                        }
                        readOnly
                      />
                    ) : (
                      <select
                        className="form-control"
                        name="departmentId"
                        value={filters.departmentId}
                        onChange={handleFilterChange}
                        disabled={!filters.collegeId}
                      >
                        <option value="">
                          All Departments
                        </option>

                        {departments.map(
                          (department) => (
                            <option
                              key={department.id}
                              value={department.id}
                            >
                              {department.name}
                            </option>
                          )
                        )}
                      </select>
                    )}

                  </div>

                </div>

                {/* DATE */}

                <div className="col-xl-2 col-lg-2 col-md-6">

                  <div className="form-group">

                    <label>Date</label>

                    <input

                      type="date"

                      className="form-control"

                      name="date"

                      value={filters.date}

                      onChange={

                        handleFilterChange

                      }

                    />

                  </div>

                </div>

                {/* LOAD */}

                <div className="col-xl-1 col-lg-1 col-md-12">

                  <div className="form-group">

                    <label>&nbsp;</label>

                    <button

                      type="button"

                      className="btn btn-primary btn-block"

                      onClick={

                        loadEmployees

                      }

                      disabled={

                        loading ||

                        !filters.collegeId

                      }

                    >

                      {loading

                        ? "..."

                        : "Load"}

                    </button>

                  </div>

                </div>

              </div>

            </div>

          </div>

        </div>

      </div>

      {/* ================================================================

          MANUAL ATTENDANCE

      ================================================================ */}

      {activeTab === "manual" && (

        <div className="row gutters">

          <div className="col-xl-12">

            <div className="card">

              <div className="card-header">

                <div className="card-title">

                  Attendance Records

                </div>

              </div>

              <div className="card-body">

                {attendanceRows.length >

                  0 && (

                    <div className="row gutters mb-3">

                      <div className="col-xl-5">

                        <input

                          type="text"

                          className="form-control"

                          placeholder="Search name, employee code, role or email..."

                          value={

                            searchText

                          }

                          onChange={(e) =>

                            setSearchText(

                              e.target

                                .value

                            )

                          }

                        />

                      </div>

                      <div className="col-xl-7 text-right">

                        <span className="mr-3">

                          Total:{" "}

                          <b>

                            {

                              attendanceRows.length

                            }

                          </b>

                        </span>

                        {(canAdd || canEdit) && (
                          <>
                            <button
                              type="button"
                              className="btn btn-info mr-2 mb-2"
                              onClick={markAllPresent}
                            >
                              Mark All Present
                            </button>

                            <button
                              type="button"
                              className="btn btn-success mb-2"
                              onClick={saveManualAttendance}
                              disabled={
                                loading ||
                                !attendanceRows.some(
                                  (row) =>
                                    rowCanBeChanged(row)
                                )
                              }
                            >
                              Save Attendance
                            </button>
                          </>
                        )}

                      </div>

                    </div>

                  )}

                <div className="table-responsive">

                  <table className="table table-bordered table-striped table-hover">

                    <thead>

                      <tr>

                        <th>#</th>

                        <th>

                          Faculty /

                          Staff

                        </th>

                        <th>

                          Employee ID

                        </th>

                        <th>Role</th>

                        <th>Status</th>

                        <th>

                          Check In

                        </th>

                        <th>

                          Check Out

                        </th>

                        <th>

                          Working Hours

                        </th>

                        <th>

                          Source

                        </th>

                        <th>Remarks</th>

                      </tr>

                    </thead>

                    <tbody>

                      {visibleRows.map(

                        (

                          row,

                          index

                        ) => (

                          <tr

                            key={

                              row.userId

                            }

                          >

                            <td>

                              {index +

                                1}

                            </td>

                            <td>

                              <b>

                                {

                                  row.userName

                                }

                              </b>

                              {row.email && (

                                <>

                                  <br />

                                  <small>

                                    {

                                      row.email

                                    }

                                  </small>

                                </>

                              )}

                            </td>

                            <td>

                              {row.employeeCode ||

                                "-"}

                            </td>

                            <td>

                              {row.roleName ||

                                "-"}

                            </td>

                            <td>

                              <select

                                className="form-control"

                                value={

                                  row.status

                                }

                                disabled={
                                  !rowCanBeChanged(row)
                                }

                                onChange={(

                                  e

                                ) =>

                                  handleStatusChange(

                                    row,

                                    e

                                      .target

                                      .value

                                  )

                                }

                              >

                                <option value="Present">

                                  Present

                                </option>

                                <option value="Absent">

                                  Absent

                                </option>

                                <option value="Half Day">

                                  Half Day

                                </option>

                                <option value="Leave">

                                  Leave

                                </option>

                                <option value="CL">

                                  CL

                                </option>

                                <option value="SL">

                                  SL

                                </option>

                                <option value="OD">

                                  OD

                                </option>

                                <option value="WFH">

                                  WFH

                                </option>

                                <option value="Holiday">

                                  Holiday

                                </option>

                              </select>

                            </td>

                            <td>

                              <div className="input-group">

                                <input

                                  type="time"

                                  className="form-control"

                                  value={

                                    row.checkIn

                                  }

                                  disabled={
                                    !rowCanBeChanged(row)
                                  }

                                  onChange={(

                                    e

                                  ) =>

                                    updateAttendanceRow(

                                      row.userId,

                                      "checkIn",

                                      e

                                        .target

                                        .value

                                    )

                                  }

                                />

                                <div className="input-group-append">

                                  <button

                                    type="button"

                                    className="btn btn-secondary"

                                    disabled={
                                      !rowCanBeChanged(row)
                                    }

                                    onClick={() =>

                                      updateAttendanceRow(

                                        row.userId,

                                        "checkIn",

                                        getCurrentTime()

                                      )

                                    }

                                  >

                                    Now

                                  </button>

                                </div>

                              </div>

                            </td>

                            <td>

                              <div className="input-group">

                                <input

                                  type="time"

                                  className="form-control"

                                  value={

                                    row.checkOut

                                  }

                                  disabled={
                                    !rowCanBeChanged(row)
                                  }

                                  onChange={(

                                    e

                                  ) =>

                                    updateAttendanceRow(

                                      row.userId,

                                      "checkOut",

                                      e

                                        .target

                                        .value

                                    )

                                  }

                                />

                                <div className="input-group-append">

                                  <button

                                    type="button"

                                    className="btn btn-secondary"

                                    disabled={
                                      !rowCanBeChanged(row)
                                    }

                                    onClick={() =>

                                      updateAttendanceRow(

                                        row.userId,

                                        "checkOut",

                                        getCurrentTime()

                                      )

                                    }

                                  >

                                    Now

                                  </button>

                                </div>

                              </div>

                            </td>

                            <td>

                              {calculateHours(

                                row.checkIn,

                                row.checkOut

                              )}

                            </td>

                            <td>

                              {getSourceLabel(

                                row.source

                              )}

                            </td>

                            <td>

                              <input

                                type="text"

                                className="form-control"

                                value={

                                  row.remarks

                                }

                                disabled={
                                  !rowCanBeChanged(row)
                                }

                                placeholder="Remarks"

                                onChange={(

                                  e

                                ) =>

                                  updateAttendanceRow(

                                    row.userId,

                                    "remarks",

                                    e

                                      .target

                                      .value

                                  )

                                }

                              />

                            </td>

                          </tr>

                        )

                      )}

                      {attendanceRows.length ===

                        0 && (

                          <tr>

                            <td

                              colSpan="10"

                              className="text-center"

                            >

                              Select

                              College /

                              Role /

                              Department

                              and click

                              Load.

                            </td>

                          </tr>

                        )}

                    </tbody>

                  </table>

                </div>

              </div>

            </div>

          </div>

        </div>

      )}

      {/* ================================================================

          REGISTER BIOMETRIC

      ================================================================ */}

      {activeTab === "register" && (

        <div className="row gutters">

          <div className="col-xl-8 col-lg-8">

            <div className="card">

              <div className="card-header">

                <div className="card-title">

                  Register Faculty /

                  Staff Biometric

                </div>

              </div>

              <div className="card-body">

                <p>

                  First select the

                  College, Role and

                  Department above and

                  click Load.

                </p>

                <div className="form-group">

                  <label>

                    Faculty / Staff

                  </label>

                  <select

                    className="form-control"

                    value={

                      selectedEmployeeId

                    }

                    onChange={(e) =>

                      setSelectedEmployeeId(

                        e.target

                          .value

                      )

                    }

                  >

                    <option value="">

                      Select Faculty /

                      Staff

                    </option>

                    {employees.map(

                      (employee) => (

                        <option

                          key={

                            employee.id

                          }

                          value={

                            employee.id

                          }

                        >

                          {employee.name ||

                            employee.fullName ||

                            employee.displayName ||

                            employee.userName ||

                            "Unknown"}

                          {employee.employeeCode ||

                            employee.employeeId

                            ? ` - ${employee.employeeCode ||

                            employee.employeeId

                            }`

                            : ""}

                        </option>

                      )

                    )}

                  </select>

                </div>

                {selectedEmployee && (

                  <div className="card mb-3">

                    <div className="card-body">

                      <b>

                        {selectedEmployee.name ||

                          selectedEmployee.fullName ||

                          selectedEmployee.displayName ||

                          selectedEmployee.userName}

                      </b>

                      <br />

                      {selectedEmployee.email && (

                        <small>

                          {

                            selectedEmployee.email

                          }

                        </small>

                      )}

                      <br />

                      <span>

                        Biometric:{" "}

                        {selectedAttendance?.biometricRegistered ||

                          selectedEmployee.biometricRegistered ? (

                          <b className="text-success">

                            Registered

                          </b>

                        ) : (

                          <b className="text-danger">

                            Not

                            Registered

                          </b>

                        )}

                      </span>

                    </div>

                  </div>

                )}

                {!backendOnline && (

                  <div className="alert alert-danger">

                    Biometric server is

                    offline. Start the

                    backend on port 5000

                    before registering

                    biometric.

                  </div>

                )}

                {!platformAuthenticatorAvailable && (

                  <div className="alert alert-warning">

                    Windows Hello /

                    platform

                    authenticator was

                    not detected.

                  </div>

                )}

                <button

                  type="button"

                  className="btn btn-primary"

                  onClick={

                    registerBiometric

                  }

                  disabled={

                    biometricLoading ||

                    !selectedEmployeeId ||

                    !backendOnline ||

                    !platformAuthenticatorAvailable ||

                    !(
                      (
                        selectedAttendance?.biometricRegistered ||
                        selectedEmployee?.biometricRegistered
                      )
                        ? canEdit
                        : canAdd
                    )

                  }

                >

                  {biometricLoading

                    ? "Registering..."

                    : "Register Windows Hello / Fingerprint"}

                </button>

              </div>

            </div>

          </div>

          <div className="col-xl-4 col-lg-4">

            <div className="card">

              <div className="card-header">

                <div className="card-title">

                  Device Status

                </div>

              </div>

              <div className="card-body">

                <p>

                  WebAuthn Browser:

                  {" "}

                  <b>

                    {webAuthnSupported

                      ? "Supported"

                      : "Not Supported"}

                  </b>

                </p>

                <p>

                  Windows Hello:

                  {" "}

                  <b>

                    {platformAuthenticatorAvailable

                      ? "Available"

                      : "Not Available"}

                  </b>

                </p>

                <p>

                  Backend:

                  {" "}

                  <b>

                    {backendOnline

                      ? "Connected"

                      : "Offline"}

                  </b>

                </p>

              </div>

            </div>

          </div>

        </div>

      )}

      {/* ================================================================

          BIOMETRIC PUNCH

      ================================================================ */}

      {activeTab === "punch" && (

        <div className="row gutters">

          <div className="col-xl-8">

            <div className="card">

              <div className="card-header">

                <div className="card-title">

                  Biometric Check-In /

                  Check-Out

                </div>

              </div>

              <div className="card-body">

                <div className="form-group">

                  <label>

                    Faculty / Staff

                  </label>

                  <select

                    className="form-control"

                    value={

                      selectedEmployeeId

                    }

                    onChange={(e) =>

                      setSelectedEmployeeId(

                        e.target

                          .value

                      )

                    }

                  >

                    <option value="">

                      Select Faculty /

                      Staff

                    </option>

                    {employees.map(

                      (employee) => (

                        <option

                          key={

                            employee.id

                          }

                          value={

                            employee.id

                          }

                        >

                          {employee.name ||

                            employee.fullName ||

                            employee.displayName ||

                            employee.userName}

                        </option>

                      )

                    )}

                  </select>

                </div>

                <div className="form-group">

                  <label>

                    Attendance Action

                  </label>

                  <select

                    className="form-control"

                    value={

                      punchAction

                    }

                    onChange={(e) =>

                      setPunchAction(

                        e.target

                          .value

                      )

                    }

                  >

                    <option value="AUTO">

                      Auto Check-In /

                      Check-Out

                    </option>

                    <option value="CHECK_IN">

                      Check In

                    </option>

                    <option value="CHECK_OUT">

                      Check Out

                    </option>

                  </select>

                </div>

                {selectedAttendance && (

                  <div className="card mb-3">

                    <div className="card-body">

                      <div className="row">

                        <div className="col-md-4">

                          Current Status:

                          <br />

                          <b>

                            {

                              selectedAttendance.status

                            }

                          </b>

                        </div>

                        <div className="col-md-4">

                          Check In:

                          <br />

                          <b>

                            {selectedAttendance.checkIn ||

                              "-"}

                          </b>

                        </div>

                        <div className="col-md-4">

                          Check Out:

                          <br />

                          <b>

                            {selectedAttendance.checkOut ||

                              "-"}

                          </b>

                        </div>

                      </div>

                    </div>

                  </div>

                )}

                <button

                  type="button"

                  className="btn btn-success"

                  onClick={

                    biometricPunch

                  }

                  disabled={

                    biometricLoading ||

                    !selectedEmployeeId ||

                    !backendOnline ||

                    !(
                      (
                        selectedAttendance?.previouslySaved ||
                        selectedAttendance?.checkIn ||
                        selectedAttendance?.checkOut
                      )
                        ? canEdit
                        : canAdd
                    )

                  }

                >

                  {biometricLoading

                    ? "Authenticating..."

                    : "Verify Biometric & Record Attendance"}

                </button>

              </div>

            </div>

          </div>

        </div>

      )}

      {/* ================================================================

          EXTERNAL BIOMETRIC DEVICE

      ================================================================ */}

      {activeTab === "device" && (

        <div className="row gutters">

          <div className="col-xl-12">

            <div className="card">

              <div className="card-header">

                <div className="card-title">

                  External Biometric

                  Device

                </div>

              </div>

              <div className="card-body">

                <div className="alert alert-info">

                  This section is ready

                  for an actual

                  fingerprint attendance

                  device such as eSSL,

                  ZKTeco, Mantra,

                  Startek, SecuGen, etc.

                </div>

                <p>

                  Once the device/model

                  is finalized, its SDK

                  or API can be

                  connected here for:

                </p>

                <ul>

                  <li>

                    Faculty fingerprint

                    enrollment

                  </li>

                  <li>

                    Device User ID

                    mapping

                  </li>

                  <li>

                    Automatic check-in

                  </li>

                  <li>

                    Automatic check-out

                  </li>

                  <li>

                    Attendance

                    synchronization

                  </li>

                  <li>

                    Multiple punch logs

                  </li>

                </ul>

                <button

                  type="button"

                  className="btn btn-secondary"

                  disabled

                >

                  Device Not Configured

                </button>

              </div>

            </div>

          </div>

        </div>

      )}

      <style>{`
        .hr-attendance-page .table-responsive {
          overflow-x: auto;
          -webkit-overflow-scrolling: touch;
        }

        .hr-attendance-page .table {
          min-width: 1100px;
        }

        @media (max-width: 767px) {
          .hr-attendance-page .row.gutters > [class*="col-"] {
            margin-bottom: 10px;
          }

          .hr-attendance-page .card-header .d-flex,
          .hr-attendance-page .card-body .d-flex {
            gap: 8px;
          }

          .hr-attendance-page .btn {
            white-space: normal;
          }

          .hr-attendance-page .input-group {
            flex-wrap: nowrap;
            min-width: 150px;
          }

          .hr-attendance-page .form-control {
            min-width: 0;
          }

          .hr-attendance-page .text-right {
            text-align: left !important;
          }

          .hr-attendance-page .text-right .btn {
            margin-top: 8px;
          }
        }
      `}</style>

    </div>

  );

};

export default HrAttendance;
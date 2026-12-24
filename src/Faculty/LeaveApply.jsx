import React, { useEffect, useMemo, useState } from "react";
import {
  collection,
  getDocs,
  query,
  where,
  doc,
  getDoc,
  runTransaction,
  serverTimestamp,
  arrayUnion
} from "firebase/firestore";
import { db } from "../firebase/firebase";
import { uid } from "../Login/AuthUser";
import { usePagePermissions } from "../hooks/usePagePermissions";

const clean = value => String(value ?? "").trim();

const normalizeRole = role =>
  clean(
    typeof role === "object"
      ? role?.value || role?.name || role?.label
      : role
  )
    .toLowerCase()
    .replace(/[\s_-]/g, "");

export const LeaveApply = () => {
  const today = new Date().toISOString().split("T")[0];

  // ============================================================
  // PAGE PERMISSIONS / ACTIVE ROLE
  // ============================================================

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
  const isStaffView = canView && !isFacultyRole;

  const [scopeError, setScopeError] = useState("");
  const [scopedCollegeId, setScopedCollegeId] = useState("");
  const [roleScopeLoading, setRoleScopeLoading] = useState(false);

  // ============================================================
  // MASTER FILTERS
  // ============================================================

  const [colleges, setColleges] = useState([]);
  const [departments, setDepartments] = useState([]);
  const [branches, setBranches] = useState([]);

  const [collegeId, setCollegeId] = useState("");
  const [departmentId, setDepartmentId] = useState("");
  const [branchId, setBranchId] = useState("");

  const [loadingMasters, setLoadingMasters] = useState(false);
  const [loadingFaculty, setLoadingFaculty] = useState(false);

  // ============================================================
  // USERS / FACULTY
  // ============================================================

  const [facultyList, setFacultyList] = useState([]);
  const [facultySearch, setFacultySearch] = useState("");
  const [selectedFacultyId, setSelectedFacultyId] = useState("");
  const [selectedFaculty, setSelectedFaculty] = useState(null);

  const [userMap, setUserMap] = useState({});
  const [loggedInUser, setLoggedInUser] = useState(null);

  // ============================================================
  // LEAVE POLICY / BALANCE
  // ============================================================

  const [leavePolicies, setLeavePolicies] = useState([]);
  const [leaveBalances, setLeaveBalances] = useState({});
  const [loadingBalance, setLoadingBalance] = useState(false);

  // ============================================================
  // TIMETABLE / LECTURE ADJUSTMENT
  // ============================================================

  const [lectures, setLectures] = useState([]);
  const [filteredLectures, setFilteredLectures] = useState([]);
  const [adjustments, setAdjustments] = useState({});
  const [loadingLectures, setLoadingLectures] = useState(false);

  // ============================================================
  // LEAVE FORM
  // ============================================================

  const [selectedDate, setSelectedDate] = useState("");
  const [reason, setReason] = useState("");
  const [leaveType, setLeaveType] = useState("");
  const [dayType, setDayType] = useState("Full Day");
  const [submitting, setSubmitting] = useState(false);

  const [existingLeaveForDate, setExistingLeaveForDate] = useState(null);

  // ============================================================
  // LEAVE RECORDS / FORWARDING
  // ============================================================

  const [records, setRecords] = useState([]);
  const [loadingRecords, setLoadingRecords] = useState(false);

  const [recordSearch, setRecordSearch] = useState("");
  const [recordStatusFilter, setRecordStatusFilter] = useState("all");

  const [forwardSelections, setForwardSelections] = useState({});
  const [forwardingId, setForwardingId] = useState("");
  const [forwardEditId, setForwardEditId] = useState("");

  // ============================================================
  // INITIAL LOAD / ACTIVE ROLE SCOPE
  // ============================================================

  useEffect(() => {
    fetchLoggedInUser();
  }, []);

  useEffect(() => {
    if (permissionLoading || !loggedInUser) {
      return;
    }

    if (!canView) {
      clearRoleScopedData();
      return;
    }

    initializeRoleScope();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    permissionLoading,
    activeRole,
    canView,
    loggedInUser?.id
  ]);

  const fetchLoggedInUser = async () => {
    if (!uid) {
      setScopeError(
        "Logged-in ERP user could not be identified."
      );
      return;
    }

    try {
      const snap = await getDoc(
        doc(db, "users", uid)
      );

      if (snap.exists()) {
        setLoggedInUser({
          id: snap.id,
          ...snap.data()
        });
        return;
      }

      const uidSnap = await getDocs(
        query(
          collection(db, "users"),
          where("uid", "==", uid)
        )
      );

      if (!uidSnap.empty) {
        setLoggedInUser({
          id: uidSnap.docs[0].id,
          ...uidSnap.docs[0].data()
        });
        return;
      }

      setLoggedInUser(null);
      setScopeError(
        "ERP user profile not found for the logged-in account."
      );
    } catch (err) {
      console.error(
        "Unable to load logged in user:",
        err
      );
      setScopeError(
        "Unable to load logged-in ERP user profile."
      );
    }
  };

  const resolveOwnCollege = async profile => {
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

    if (!collegeKey) return null;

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
    } catch (err) {
      console.warn(
        "Direct college lookup failed:",
        err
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
        const snap = await getDocs(
          query(
            collection(db, "colleges"),
            where(field, "==", collegeKey)
          )
        );

        if (!snap.empty) {
          return {
            id: snap.docs[0].id,
            ...snap.docs[0].data()
          };
        }
      } catch (err) {
        console.warn(
          `College lookup failed for ${field}:`,
          err
        );
      }
    }

    return null;
  };

  const fetchColleges = async () => {
    try {
      const snap = await getDocs(
        collection(db, "colleges")
      );

      const data = snap.docs
        .map(d => ({
          id: d.id,
          ...d.data()
        }))
        .sort((a, b) =>
          String(a.name || "").localeCompare(
            String(b.name || "")
          )
        );

      setColleges(data);
      return data;
    } catch (err) {
      alert(
        "Unable to load colleges: " +
          err.message
      );
      setColleges([]);
      return [];
    }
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
        String(targetCollegeId || "") ===
          String(allowedCollegeId)
    );
  };

  const isOwnFaculty = faculty => {
    if (!faculty || !loggedInUser) {
      return false;
    }

    const loggedCode = clean(
      loggedInUser.facultyCode ||
        loggedInUser.employeeCode ||
        loggedInUser.code
    );

    const facultyCode = clean(
      faculty.facultyCode ||
        faculty.employeeCode ||
        faculty.code
    );

    if (
      loggedCode &&
      facultyCode &&
      loggedCode.toLowerCase() ===
        facultyCode.toLowerCase()
    ) {
      return true;
    }

    const loggedIds = [
      loggedInUser.id,
      loggedInUser.uid,
      uid
    ]
      .filter(Boolean)
      .map(String);

    return loggedIds.includes(
      String(faculty.id || faculty.uid || "")
    );
  };

  const canAccessFaculty = (
    faculty,
    explicitCollegeId = "",
    explicitScopedCollegeId = ""
  ) => {
    if (!canView || !faculty) {
      return false;
    }

    const facultyCollegeId =
      clean(explicitCollegeId) ||
      clean(faculty.collegeId) ||
      clean(collegeId);

    if (
      facultyCollegeId &&
      !canAccessCollege(
        facultyCollegeId,
        explicitScopedCollegeId
      )
    ) {
      return false;
    }

    if (isFacultyRole) {
      return isOwnFaculty(faculty);
    }

    return true;
  };

  const clearRoleScopedData = () => {
    setCollegeId("");
    setDepartmentId("");
    setBranchId("");
    setDepartments([]);
    setBranches([]);
    setFacultyList([]);
    setUserMap({});
    setLeavePolicies([]);
    resetFacultySelection();
  };

  const findFacultyAcademicContext = async (
    profile,
    ownCollegeId
  ) => {
    let resolvedDepartmentId =
      clean(profile?.departmentId);

    let resolvedBranchId =
      clean(profile?.branchId);

    const facultyCode = clean(
      profile?.facultyCode ||
        profile?.employeeCode ||
        profile?.code
    );

    if (
      (!resolvedDepartmentId ||
        !resolvedBranchId) &&
      facultyCode
    ) {
      try {
        const snap = await getDocs(
          query(
            collection(
              db,
              "faculty_subject_mapping"
            ),
            where(
              "facultyCode",
              "==",
              facultyCode
            )
          )
        );

        const mappings = snap.docs
          .map(d => ({
            id: d.id,
            ...d.data()
          }))
          .filter(mapping => {
            if (
              mapping.isActive === false
            ) {
              return false;
            }

            if (
              mapping.collegeId &&
              ownCollegeId &&
              String(mapping.collegeId) !==
                String(ownCollegeId)
            ) {
              return false;
            }

            return true;
          });

        const preferred =
          mappings.find(
            mapping =>
              (!resolvedDepartmentId ||
                mapping.departmentId ===
                  resolvedDepartmentId) &&
              (!resolvedBranchId ||
                mapping.branchId ===
                  resolvedBranchId)
          ) ||
          mappings[0] ||
          null;

        if (preferred) {
          resolvedDepartmentId =
            resolvedDepartmentId ||
            clean(
              preferred.departmentId
            );

          resolvedBranchId =
            resolvedBranchId ||
            clean(preferred.branchId);
        }
      } catch (err) {
        console.warn(
          "Unable to resolve faculty academic context:",
          err
        );
      }
    }

    return {
      departmentId: resolvedDepartmentId,
      branchId: resolvedBranchId
    };
  };

  const initializeRoleScope = async () => {
    try {
      setRoleScopeLoading(true);
      setScopeError("");
      clearRoleScopedData();

      if (isSuperAdmin) {
        setScopedCollegeId("");
        await fetchColleges();
        return;
      }

      const ownCollege =
        await resolveOwnCollege(
          loggedInUser
        );

      if (!ownCollege) {
        setScopedCollegeId("");
        setColleges([]);
        setScopeError(
          "No valid college is assigned to your ERP user account."
        );
        return;
      }

      setScopedCollegeId(
        ownCollege.id
      );
      setColleges([ownCollege]);
      setCollegeId(ownCollege.id);

      const [
        departmentList
      ] = await Promise.all([
        fetchDepartments(
          ownCollege.id
        ),
        fetchLeavePolicies(
          ownCollege.id
        ),
        fetchUsersForMap(
          ownCollege.id
        )
      ]);

      if (!isFacultyRole) {
        return;
      }

      const context =
        await findFacultyAcademicContext(
          loggedInUser,
          ownCollege.id
        );

      const ownFaculty = {
        ...loggedInUser,
        id: loggedInUser.id,
        facultyCode: clean(
          loggedInUser.facultyCode ||
            loggedInUser.employeeCode ||
            loggedInUser.code
        )
      };

      setSelectedFaculty(
        ownFaculty
      );
      setSelectedFacultyId(
        ownFaculty.id
      );

      if (!context.departmentId) {
        setScopeError(
          "Department is missing from your faculty profile/mapping."
        );
        return;
      }

      const departmentExists =
        departmentList.some(
          department =>
            department.id ===
            context.departmentId
        );

      if (!departmentExists) {
        setScopeError(
          "Your faculty department is not available in the assigned college."
        );
        return;
      }

      setDepartmentId(
        context.departmentId
      );

      const branchList =
        await fetchBranches(
          context.departmentId
        );

      if (!context.branchId) {
        setScopeError(
          "Branch is missing from your faculty profile/mapping."
        );
        return;
      }

      const branchExists =
        branchList.some(
          branch =>
            branch.id ===
            context.branchId
        );

      if (!branchExists) {
        setScopeError(
          "Your faculty branch is not available in the assigned department."
        );
        return;
      }

      setBranchId(
        context.branchId
      );

      await fetchFaculty(
        context.branchId,
        ownCollege.id,
        context.departmentId
      );

      await handleSelectFaculty(
        ownFaculty,
        {
          collegeId:
            ownCollege.id,
          scopedCollegeId:
            ownCollege.id,
          branchId:
            context.branchId
        }
      );
    } catch (err) {
      console.error(
        "Role scope initialization error:",
        err
      );
      setScopeError(
        err.message ||
          "Unable to prepare role-based leave access."
      );
    } finally {
      setRoleScopeLoading(false);
    }
  };

  // ============================================================
  // MASTER CHAIN
  // ============================================================

  const handleCollegeChange = async value => {
    if (!isSuperAdmin) {
      return;
    }

    setCollegeId(value);

    setDepartmentId("");
    setBranchId("");

    setDepartments([]);
    setBranches([]);

    resetFacultySelection();
    setFacultyList([]);
    setLeavePolicies([]);

    if (!value) return;

    try {
      setLoadingMasters(true);

      await Promise.all([
        fetchDepartments(value),
        fetchLeavePolicies(value),
        fetchUsersForMap(value)
      ]);
    } finally {
      setLoadingMasters(false);
    }
  };

  const fetchDepartments = async selectedCollegeId => {
    try {
      const q = query(
        collection(db, "departments"),
        where("collegeId", "==", selectedCollegeId)
      );

      const snap = await getDocs(q);

      const data = snap.docs
        .map(d => ({
          id: d.id,
          ...d.data()
        }))
        .sort((a, b) =>
          String(a.name || "").localeCompare(
            String(b.name || "")
          )
        );

      setDepartments(data);
      return data;
    } catch (err) {
      alert(
        "Unable to load departments: " +
          err.message
      );
      setDepartments([]);
      return [];
    }
  };

  const handleDepartmentChange = async value => {
    if (
      !isSuperAdmin &&
      !canAccessCollege(collegeId)
    ) {
      return;
    }

    setDepartmentId(value);

    setBranchId("");
    setBranches([]);

    resetFacultySelection();
    setFacultyList([]);

    if (!value) return;

    await fetchBranches(value);
  };

  const fetchBranches = async selectedDepartmentId => {
    try {
      const q = query(
        collection(db, "branches"),
        where("departmentId", "==", selectedDepartmentId)
      );

      const snap = await getDocs(q);

      const data = snap.docs
        .map(d => ({
          id: d.id,
          ...d.data()
        }))
        .sort((a, b) =>
          String(a.name || "").localeCompare(
            String(b.name || "")
          )
        );

      setBranches(data);
      return data;
    } catch (err) {
      alert(
        "Unable to load branches: " +
          err.message
      );
      setBranches([]);
      return [];
    }
  };

  const handleBranchChange = async value => {
    if (
      !isSuperAdmin &&
      !canAccessCollege(collegeId)
    ) {
      return;
    }

    setBranchId(value);
    resetFacultySelection();
    setFacultyList([]);

    if (!value) return;

    await fetchFaculty(
      value,
      collegeId,
      departmentId
    );
  };

  // ============================================================
  // USERS / FACULTY
  // ============================================================

  const isFacultyUser = user => {
    const role =
      normalizeRole(user?.role);

    const roles = Array.isArray(
      user?.roles
    )
      ? user.roles.map(
          item =>
            normalizeRole(item)
        )
      : [];

    return (
      role === "faculty" ||
      roles.includes("faculty")
    );
  };

  const isActiveUser = user => {
    if (user.status === undefined || user.status === null || user.status === "") {
      return true;
    }

    return String(user.status).toLowerCase() === "active";
  };

  const fetchUsersForMap = async selectedCollegeId => {
    if (
      !isSuperAdmin &&
      scopedCollegeId &&
      String(selectedCollegeId) !==
        String(scopedCollegeId)
    ) {
      return {};
    }

    try {
      const q = query(
        collection(db, "users"),
        where("collegeId", "==", selectedCollegeId)
      );

      const snap = await getDocs(q);

      const users = snap.docs.map(d => ({
        id: d.id,
        ...d.data()
      }));

      const map = {};

      users.forEach(user => {
        const label =
          `${user.name || "Unknown"}${
            user.facultyCode ? ` (${user.facultyCode})` : ""
          }`;

        map[user.id] = label;

        if (user.facultyCode) {
          map[user.facultyCode] = label;
        }
      });

      setUserMap(map);
      return map;
    } catch (err) {
      console.error(
        "Unable to create user lookup map:",
        err
      );
      setUserMap({});
      return {};
    }
  };

  const fetchFaculty = async (
    selectedBranchId,
    selectedCollegeId = collegeId,
    selectedDepartmentId = departmentId
  ) => {
    if (
      !canView ||
      !selectedCollegeId ||
      !selectedDepartmentId ||
      !selectedBranchId
    ) {
      return [];
    }

    if (
      !isSuperAdmin &&
      scopedCollegeId &&
      String(selectedCollegeId) !==
        String(scopedCollegeId)
    ) {
      setFacultyList([]);
      return [];
    }

    try {
      setLoadingFaculty(true);

      /*
        Querying by college only keeps the Firestore query simple and
        supports ERP data where some faculty may not have branchId stored.
        Department/branch filtering is performed safely on the client.
      */
      const q = query(
        collection(db, "users"),
        where("collegeId", "==", selectedCollegeId)
      );

      const snap = await getDocs(q);

      const users = snap.docs.map(d => ({
        id: d.id,
        ...d.data()
      }));

      const faculty = users
        .filter(user => {
          if (!isFacultyUser(user) || !isActiveUser(user)) {
            return false;
          }

          if (
            selectedDepartmentId &&
            user.departmentId &&
            user.departmentId !== selectedDepartmentId
          ) {
            return false;
          }

          /*
            If a faculty document contains branchId, respect it.
            If branchId is absent, keep the faculty available because
            many faculty members can teach across branches.
          */
          if (
            selectedBranchId &&
            user.branchId &&
            user.branchId !== selectedBranchId
          ) {
            return false;
          }

          return true;
        })
        .sort((a, b) =>
          String(a.name || "").localeCompare(String(b.name || ""))
        );

      setFacultyList(faculty);
      return faculty;
    } catch (err) {
      alert(
        "Unable to load faculty: " +
          err.message
      );
      setFacultyList([]);
      return [];
    } finally {
      setLoadingFaculty(false);
    }
  };

  // ============================================================
  // LEAVE POLICIES
  // ============================================================

  const fetchLeavePolicies = async selectedCollegeId => {
    if (
      !isSuperAdmin &&
      scopedCollegeId &&
      String(selectedCollegeId) !==
        String(scopedCollegeId)
    ) {
      setLeavePolicies([]);
      return [];
    }

    try {
      const q = query(
        collection(db, "leave_credits"),
        where("collegeId", "==", selectedCollegeId)
      );

      const snap = await getDocs(q);

      const data = snap.docs.map(d => ({
        id: d.id,
        ...d.data()
      }));

      setLeavePolicies(data);
      return data;
    } catch (err) {
      alert(
        "Unable to load leave policies: " +
          err.message
      );
      setLeavePolicies([]);
      return [];
    }
  };

  const getPolicyLeaveName = policy => {
    if (!policy) return "";

    return policy.leaveType === "Other"
      ? String(policy.customLeaveType || "Other").trim()
      : String(policy.leaveType || "").trim();
  };

  const isPolicyCurrentlyActive = policy => {
    if (!policy) return false;

    if (String(policy.status || "active").toLowerCase() === "inactive") {
      return false;
    }

    if (policy.validFrom && policy.validFrom > today) {
      return false;
    }

    if (policy.validTill && policy.validTill < today) {
      return false;
    }

    return true;
  };

  const selectedLeavePolicy = useMemo(() => {
    return (
      leavePolicies.find(
        policy =>
          getPolicyLeaveName(policy) === leaveType &&
          isPolicyCurrentlyActive(policy)
      ) || null
    );
  }, [leavePolicies, leaveType, today]);

  // ============================================================
  // RESET FACULTY-DEPENDENT DATA
  // ============================================================

  const resetFacultySelection = () => {
    setFacultySearch("");
    setSelectedFacultyId("");
    setSelectedFaculty(null);

    setLeaveBalances({});

    setLectures([]);
    setFilteredLectures([]);
    setAdjustments({});

    setSelectedDate("");
    setReason("");
    setLeaveType("");
    setDayType("Full Day");

    setExistingLeaveForDate(null);

    setRecords([]);
    setForwardSelections({});
    setForwardEditId("");
  };

  // ============================================================
  // FACULTY SEARCH / SELECT
  // ============================================================

  const filteredFacultyList = useMemo(() => {
    const text = facultySearch.trim().toLowerCase();

    if (!text) return facultyList;

    return facultyList.filter(faculty =>
      [
        faculty.name,
        faculty.facultyCode,
        faculty.email,
        faculty.mobile,
        faculty.departmentName,
        faculty.branchName
      ]
        .join(" ")
        .toLowerCase()
        .includes(text)
    );
  }, [facultyList, facultySearch]);

  const handleFacultySelectById = async facultyId => {
    if (isFacultyRole) {
      return;
    }

    setSelectedFacultyId(facultyId);

    const faculty = facultyList.find(f => f.id === facultyId) || null;

    if (!faculty) {
      setSelectedFaculty(null);
      return;
    }

    await handleSelectFaculty(faculty);
  };

  const handleSelectFaculty = async (
    faculty,
    context = {}
  ) => {
    if (!canView) {
      return;
    }

    if (
      !canAccessFaculty(
        faculty,
        context.collegeId || collegeId,
        context.scopedCollegeId || ""
      )
    ) {
      alert(
        "You cannot access leave details for this faculty."
      );
      return;
    }

    setSelectedFaculty(faculty);
    setSelectedFacultyId(faculty.id);

    setSelectedDate("");
    setReason("");
    setLeaveType("");
    setDayType("Full Day");

    setLectures([]);
    setFilteredLectures([]);
    setAdjustments({});
    setExistingLeaveForDate(null);

    try {
      await Promise.all([
        fetchFacultyLeaveBalance(
          faculty,
          context.collegeId || collegeId,
          context.scopedCollegeId || ""
        ),
        fetchFacultyLectures(
          faculty,
          context.branchId || branchId,
          context.collegeId || collegeId,
          context.scopedCollegeId || ""
        ),
        fetchRecords(
          faculty,
          context.collegeId || collegeId,
          context.scopedCollegeId || ""
        )
      ]);
    } catch (err) {
      alert("Unable to load faculty leave data: " + err.message);
    }
  };

  // ============================================================
  // LEAVE BALANCE
  // ============================================================

  const fetchFacultyLeaveBalance = async (
    faculty,
    explicitCollegeId = "",
    explicitScopedCollegeId = ""
  ) => {
    if (
      !faculty?.id ||
      !canAccessFaculty(
        faculty,
        explicitCollegeId,
        explicitScopedCollegeId
      )
    ) {
      setLeaveBalances({});
      return;
    }

    try {
      setLoadingBalance(true);

      const ref = doc(
        db,
        "faculty_leave_balance",
        faculty.id
      );

      const snap = await getDoc(ref);

      setLeaveBalances(
        snap.exists()
          ? snap.data().leaveBalances || {}
          : {}
      );
    } finally {
      setLoadingBalance(false);
    }
  };

  const totalAvailableLeave = useMemo(
    () =>
      Object.values(leaveBalances).reduce(
        (sum, value) => sum + Number(value || 0),
        0
      ),
    [leaveBalances]
  );

  // ============================================================
  // ROBUST TIMETABLE PARSER
  //
  // FIXES:
  //   TypeError: value.match is not a function
  //
  // Timetable values can be:
  //   1. old string:
  //      "Web Technology (BBC302)"
  //
  //   2. newer object:
  //      {
  //        subjectName: "Web Technology",
  //        subjectCode: "BBC302",
  //        facultyCode: "ASK006",
  //        roomNumber: "301"
  //      }
  //
  // This helper safely supports both formats.
  // ============================================================

  const normalizeTimetableEntry = value => {
    if (value === null || value === undefined) {
      return {
        raw: value,
        subjectCode: "",
        subjectName: "",
        facultyCode: "",
        facultyName: "",
        roomNumber: "",
        displayText: ""
      };
    }

    // ---------------- OLD STRING FORMAT ----------------
    if (typeof value === "string") {
      const text = value.trim();

      const match = text.match(/\(([^()]*)\)\s*$/);

      const subjectCode =
        match?.[1]?.trim() || "";

      const subjectName =
        match
          ? text.replace(/\(([^()]*)\)\s*$/, "").trim()
          : text;

      return {
        raw: value,
        subjectCode,
        subjectName,
        facultyCode: "",
        facultyName: "",
        roomNumber: "",
        displayText: text
      };
    }

    // ---------------- NEW OBJECT FORMAT ----------------
    if (typeof value === "object") {
      const subjectObj =
        value.subject &&
        typeof value.subject === "object"
          ? value.subject
          : {};

      const facultyObj =
        value.faculty &&
        typeof value.faculty === "object"
          ? value.faculty
          : {};

      const subjectCode = String(
        value.subjectCode ??
          value.code ??
          value.courseCode ??
          subjectObj.subjectCode ??
          subjectObj.code ??
          ""
      ).trim();

      const subjectName = String(
        value.subjectName ??
          value.subjectTitle ??
          value.name ??
          (typeof value.subject === "string"
            ? value.subject
            : "") ??
          subjectObj.subjectName ??
          subjectObj.name ??
          ""
      ).trim();

      const facultyCode = String(
        value.facultyCode ??
          value.assignedFacultyCode ??
          value.teacherCode ??
          facultyObj.facultyCode ??
          facultyObj.code ??
          ""
      ).trim();

      const facultyName = String(
        value.facultyName ??
          value.assignedFacultyName ??
          value.teacherName ??
          facultyObj.facultyName ??
          facultyObj.name ??
          ""
      ).trim();

      const roomNumber = String(
        value.roomNumber ??
          value.room ??
          value.roomNo ??
          ""
      ).trim();

      const activity = String(
        value.activity ??
          value.lectureType ??
          value.type ??
          ""
      ).trim();

      const subjectText =
        subjectName && subjectCode
          ? `${subjectName} (${subjectCode})`
          : subjectName ||
            subjectCode ||
            activity ||
            "Lecture";

      const roomText =
        roomNumber
          ? ` | Room: ${roomNumber}`
          : "";

      return {
        raw: value,
        subjectCode,
        subjectName,
        facultyCode,
        facultyName,
        roomNumber,
        displayText: `${subjectText}${roomText}`
      };
    }

    // ---------------- FALLBACK ----------------
    return {
      raw: value,
      subjectCode: "",
      subjectName: String(value),
      facultyCode: "",
      facultyName: "",
      roomNumber: "",
      displayText: String(value)
    };
  };

  // ============================================================
  // FACULTY SUBJECT MAPPING + TIMETABLE
  // ============================================================

  const fetchFacultyLectures = async (
    faculty,
    selectedBranchId = branchId,
    explicitCollegeId = "",
    explicitScopedCollegeId = ""
  ) => {
    if (
      !faculty?.id ||
      !selectedBranchId ||
      !canAccessFaculty(
        faculty,
        explicitCollegeId,
        explicitScopedCollegeId
      )
    ) {
      setLectures([]);
      return;
    }

    try {
      setLoadingLectures(true);

      const subjectCodes = new Set();
      const schemeValues = new Set();

      /*
        Mapping may use facultyCode. If a faculty does not yet have a code,
        timetable object facultyCode matching cannot be used, but UID-based
        future data is also supported below.
      */
      if (faculty.facultyCode) {
        const qMap = query(
          collection(db, "faculty_subject_mapping"),
          where("facultyCode", "==", faculty.facultyCode)
        );

        const mapSnap = await getDocs(qMap);

        mapSnap.forEach(mapDoc => {
          const data = mapDoc.data();

          if (data.schemeValue) {
            schemeValues.add(
              String(data.schemeValue)
            );
          }

          (data.subjects || []).forEach(subject => {
            const code = String(
              subject.subjectCode ||
                subject.code ||
                ""
            ).trim();

            if (code) {
              subjectCodes.add(code);
            }
          });
        });
      }

      /*
        Query timetable by branch only.
        This is more robust than using only one schemeValue because a faculty
        can have mappings in multiple semesters/schemes.
      */
      const timetableQuery = query(
        collection(db, "timetables"),
        where("branchId", "==", selectedBranchId)
      );

      const timetableSnap =
        await getDocs(timetableQuery);

      const lectureList = [];

      timetableSnap.forEach(timetableDoc => {
        const data = timetableDoc.data();

        if (
          schemeValues.size > 0 &&
          data.schemeValue &&
          !schemeValues.has(
            String(data.schemeValue)
          )
        ) {
          return;
        }

        const section =
          data.section || "";

        Object.entries(
          data.timetable || {}
        ).forEach(([key, value]) => {
          const normalized =
            normalizeTimetableEntry(value);

          const entryFacultyCode =
            String(
              normalized.facultyCode || ""
            ).trim();

          const entryFacultyId =
            typeof value === "object" &&
            value !== null
              ? String(
                  value.facultyId ??
                    value.uid ??
                    value.teacherId ??
                    ""
                ).trim()
              : "";

          const subjectCode =
            normalized.subjectCode;

          const hasFacultyIdentity =
            Boolean(
              entryFacultyCode ||
                entryFacultyId
            );

          const facultyMatches =
            (entryFacultyCode &&
              faculty.facultyCode &&
              entryFacultyCode ===
                String(
                  faculty.facultyCode
                )) ||
            (entryFacultyId &&
              entryFacultyId ===
                faculty.id);

          const subjectMatches =
            subjectCode &&
            subjectCodes.has(
              subjectCode
            );

          /*
            Priority:
            - If timetable explicitly identifies a faculty, use that.
            - Otherwise use subject mapping as fallback for old timetable data.
          */
          const belongsToFaculty =
            hasFacultyIdentity
              ? facultyMatches
              : subjectMatches;

          if (!belongsToFaculty) {
            return;
          }

          const uniqueKey =
            `${timetableDoc.id}_${key}_${section}`;

          lectureList.push({
            key,
            slot: key,
            section,
            uniqueKey,

            subjectCode:
              normalized.subjectCode,

            subjectName:
              normalized.subjectName,

            subject:
              normalized.displayText ||
              String(value || ""),

            roomNumber:
              normalized.roomNumber,

            schemeValue:
              data.schemeValue || "",

            timetableId:
              timetableDoc.id
          });
        });
      });

      /*
        Prevent duplicate lectures that may come from duplicate timetable docs.
      */
      const uniqueLectures =
        Array.from(
          new Map(
            lectureList.map(lecture => [
              `${lecture.key}_${lecture.section}_${lecture.subjectCode}_${lecture.roomNumber}`,
              lecture
            ])
          ).values()
        );

      uniqueLectures.sort((a, b) =>
        String(a.key).localeCompare(
          String(b.key)
        )
      );

      setLectures(uniqueLectures);
    } catch (err) {
      console.error(
        "Unable to load timetable:",
        err
      );

      alert(
        "Unable to load faculty timetable: " +
          err.message
      );
    } finally {
      setLoadingLectures(false);
    }
  };

  // ============================================================
  // DATE → LECTURES
  // ============================================================

  useEffect(() => {
    if (!selectedDate) {
      setFilteredLectures([]);
      setAdjustments({});
      setExistingLeaveForDate(null);
      return;
    }

    const selectedDay = new Date(
      `${selectedDate}T00:00:00`
    ).toLocaleDateString(
      "en-US",
      {
        weekday: "long"
      }
    );

    const dayLower =
      selectedDay.toLowerCase();

    const filtered =
      lectures.filter(lecture =>
        String(lecture.key || "")
          .toLowerCase()
          .startsWith(dayLower)
      );

    setFilteredLectures(filtered);

    if (selectedFaculty) {
      loadExistingLeave(
        selectedFaculty,
        selectedDate
      );
    }
  }, [
    selectedDate,
    lectures,
    selectedFaculty
  ]);

  // ============================================================
  // LOAD EXISTING LEAVE FOR SAME DATE
  // ============================================================

  const loadExistingLeave = async (
    faculty,
    date
  ) => {
    if (
      !faculty?.id ||
      !date ||
      !canAccessFaculty(faculty)
    ) {
      setExistingLeaveForDate(null);
      return;
    }

    try {
      const q = query(
        collection(db, "leave_requests"),
        where("facultyId", "==", faculty.id),
        where("date", "==", date)
      );

      const snap = await getDocs(q);

      if (snap.empty) {
        setExistingLeaveForDate(null);
        setAdjustments({});
        return;
      }

      const existingDocs =
        snap.docs.map(d => ({
          id: d.id,
          ...d.data()
        }));

      /*
        Rejected/cancelled records should not block a fresh application.
      */
      const activeRecord =
        existingDocs.find(record => {
          const status = String(
            record.status || "pending"
          ).toLowerCase();

          return ![
            "rejected",
            "cancelled",
            "canceled"
          ].includes(status);
        }) || null;

      setExistingLeaveForDate(
        activeRecord
      );

      if (!activeRecord) {
        setAdjustments({});
        return;
      }

      const map = {};

      (activeRecord.lectures || []).forEach(
        lecture => {
          const matchingLecture =
            filteredLectures.find(
              current =>
                current.key ===
                  lecture.slot &&
                String(
                  current.section || ""
                ) ===
                  String(
                    lecture.section || ""
                  )
            );

          const key =
            matchingLecture?.uniqueKey ||
            `${lecture.slot}_${lecture.section}`;

          if (
            lecture.assignedTo?.facultyId
          ) {
            map[key] = {
              facultyId:
                lecture.assignedTo
                  .facultyId,

              facultyName:
                lecture.assignedTo
                  .facultyName || "",

              facultyCode:
                lecture.assignedTo
                  .facultyCode || ""
            };
          }
        }
      );

      setAdjustments(map);
    } catch (err) {
      console.error(
        "Unable to load existing leave:",
        err
      );
    }
  };

  // ============================================================
  // ASSIGN SUBSTITUTE FACULTY
  // ============================================================

  const handleAssign = (
    lectureKey,
    facultyId
  ) => {
    if (
      !canAdd ||
      !canAccessFaculty(
        selectedFaculty
      ) ||
      existingLeaveForDate
    ) {
      return;
    }

    if (!facultyId) {
      setAdjustments(prev => {
        const next = {
          ...prev
        };

        delete next[lectureKey];

        return next;
      });

      return;
    }

    const faculty =
      facultyList.find(
        item =>
          item.id === facultyId
      );

    setAdjustments(prev => ({
      ...prev,

      [lectureKey]: {
        facultyId,

        facultyName:
          faculty?.name || "",

        facultyCode:
          faculty?.facultyCode || ""
      }
    }));
  };

  const availableSubstituteFaculty =
    useMemo(
      () =>
        facultyList.filter(
          faculty =>
            faculty.id !==
            selectedFaculty?.id
        ),
      [
        facultyList,
        selectedFaculty
      ]
    );

  // ============================================================
  // LEAVE RECORDS
  // ============================================================

  const fetchRecords = async (
    faculty = selectedFaculty,
    explicitCollegeId = "",
    explicitScopedCollegeId = ""
  ) => {
    if (
      !faculty?.id ||
      !canAccessFaculty(
        faculty,
        explicitCollegeId,
        explicitScopedCollegeId
      )
    ) {
      setRecords([]);
      return;
    }

    try {
      setLoadingRecords(true);

      const q = query(
        collection(db, "leave_requests"),
        where("facultyId", "==", faculty.id)
      );

      const snap = await getDocs(q);

      const data =
        snap.docs.map(d => ({
          id: d.id,
          ...d.data()
        }));

      data.sort((a, b) => {
        const aDate =
          a.date || "";

        const bDate =
          b.date || "";

        if (aDate !== bDate) {
          return bDate.localeCompare(aDate);
        }

        return getTimestampMillis(
          b.createdAt
        ) -
          getTimestampMillis(
            a.createdAt
          );
      });

      setRecords(data);
    } catch (err) {
      alert(
        "Unable to load leave records: " +
          err.message
      );
    } finally {
      setLoadingRecords(false);
    }
  };

  const getTimestampMillis = value => {
    if (!value) return 0;

    if (
      typeof value?.toMillis ===
      "function"
    ) {
      return value.toMillis();
    }

    if (
      typeof value?.toDate ===
      "function"
    ) {
      return value
        .toDate()
        .getTime();
    }

    if (typeof value === "number") {
      return value;
    }

    if (typeof value === "string") {
      const millis =
        new Date(value).getTime();

      return Number.isNaN(millis)
        ? 0
        : millis;
    }

    return 0;
  };

  const filteredRecords =
    useMemo(() => {
      const text =
        recordSearch
          .trim()
          .toLowerCase();

      return records.filter(record => {
        const status =
          String(
            record.status ||
              "pending"
          ).toLowerCase();

        if (
          recordStatusFilter !==
            "all" &&
          status !==
            recordStatusFilter
        ) {
          return false;
        }

        if (!text) return true;

        return [
          record.facultyName,
          record.facultyCode,
          record.date,
          record.leaveType,
          record.dayType,
          record.reason,
          record.status,
          record.forwardedTo
            ?.facultyName,
          record.forwardedTo
            ?.facultyCode
        ]
          .join(" ")
          .toLowerCase()
          .includes(text);
      });
    }, [
      records,
      recordSearch,
      recordStatusFilter
    ]);

  // ============================================================
  // LEAVE SUMMARY
  // ============================================================

  const leaveRecordSummary =
    useMemo(() => {
      const total =
        records.length;

      const pending =
        records.filter(
          record =>
            String(
              record.status ||
                "pending"
            ).toLowerCase() ===
            "pending"
        ).length;

      const forwarded =
        records.filter(
          record =>
            String(
              record.status || ""
            ).toLowerCase() ===
            "forwarded"
        ).length;

      const approved =
        records.filter(
          record =>
            String(
              record.status || ""
            ).toLowerCase() ===
            "approved"
        ).length;

      const rejected =
        records.filter(
          record =>
            String(
              record.status || ""
            ).toLowerCase() ===
            "rejected"
        ).length;

      return {
        total,
        pending,
        forwarded,
        approved,
        rejected
      };
    }, [records]);

  // ============================================================
  // SUBMIT LEAVE
  // ============================================================

  const handleSubmit = async () => {
    if (!canAdd) {
      alert(
        "You do not have Add permission to apply leave."
      );
      return;
    }

    if (
      !selectedFaculty ||
      !canAccessFaculty(
        selectedFaculty
      )
    ) {
      alert(
        selectedFaculty
          ? "You cannot apply leave for this faculty."
          : "Please select faculty."
      );
      return;
    }

    if (!selectedDate) {
      alert(
        "Please select leave date."
      );
      return;
    }

    if (!leaveType) {
      alert(
        "Please select leave type."
      );
      return;
    }

    if (!reason.trim()) {
      alert(
        "Please enter leave reason."
      );
      return;
    }

    if (existingLeaveForDate) {
      alert(
        "An active leave request already exists for this faculty on the selected date."
      );
      return;
    }

    const policy =
      selectedLeavePolicy;

    if (
      dayType === "Half Day" &&
      policy &&
      policy.allowHalfDay === false
    ) {
      alert(
        `${leaveType} does not allow half-day leave according to the HR policy.`
      );
      return;
    }

    const deduction =
      dayType === "Full Day"
        ? 1
        : 0.5;

    const available =
      Number(
        leaveBalances[
          leaveType
        ] || 0
      );

    if (available < deduction) {
      alert(
        `Insufficient ${leaveType} balance. Available: ${available}, Required: ${deduction}`
      );
      return;
    }

    /*
      For a leave day containing lectures, every affected lecture should
      have a substitute before submission. This prevents uncovered lectures.
    */
    const unassignedLectures =
      filteredLectures.filter(
        lecture =>
          !adjustments[
            lecture.uniqueKey
          ]?.facultyId
      );

    if (
      filteredLectures.length > 0 &&
      unassignedLectures.length > 0
    ) {
      if (
        !window.confirm(
          `${unassignedLectures.length} lecture(s) have no substitute faculty assigned.\n\nSubmit leave anyway?`
        )
      ) {
        return;
      }
    }

    if (
      !window.confirm(
        `Apply ${dayType} ${leaveType} for ${selectedFaculty.name} on ${selectedDate}?\n\n${deduction} leave will be deducted immediately.`
      )
    ) {
      return;
    }

    if (
      !canAccessCollege(collegeId)
    ) {
      alert(
        "You cannot apply leave for another college."
      );
      return;
    }

    try {
      setSubmitting(true);

      const balanceRef =
        doc(
          db,
          "faculty_leave_balance",
          selectedFaculty.id
        );

      const leaveRequestRef =
        doc(
          collection(
            db,
            "leave_requests"
          )
        );

      const leaveTransactionRef =
        doc(
          collection(
            db,
            "faculty_leave_transactions"
          )
        );

      await runTransaction(
        db,
        async transaction => {
          const balanceSnap =
            await transaction.get(
              balanceRef
            );

          if (!balanceSnap.exists()) {
            throw new Error(
              "Faculty leave balance record not found."
            );
          }

          const balanceData =
            balanceSnap.data();

          const balances = {
            ...(balanceData.leaveBalances ||
              {})
          };

          const currentBalance =
            Number(
              balances[leaveType] ||
                0
            );

          if (
            currentBalance <
            deduction
          ) {
            throw new Error(
              `Insufficient ${leaveType} balance. Current balance: ${currentBalance}`
            );
          }

          const newBalance =
            currentBalance -
            deduction;

          balances[
            leaveType
          ] = newBalance;

          const lecturePayload =
            filteredLectures.map(
              lecture => ({
                slot:
                  lecture.key,

                section:
                  lecture.section,

                subject:
                  lecture.subject,

                subjectCode:
                  lecture.subjectCode,

                subjectName:
                  lecture.subjectName,

                roomNumber:
                  lecture.roomNumber,

                schemeValue:
                  lecture.schemeValue,

                timetableId:
                  lecture.timetableId,

                assignedTo:
                  adjustments[
                    lecture.uniqueKey
                  ] || null
              })
            );

          transaction.update(
            balanceRef,
            {
              leaveBalances:
                balances,

              updatedAt:
                serverTimestamp()
            }
          );

          transaction.set(
            leaveRequestRef,
            {
              facultyId:
                selectedFaculty.id,

              facultyName:
                selectedFaculty.name ||
                "",

              facultyCode:
                selectedFaculty.facultyCode ||
                "",

              collegeId,
              departmentId,
              branchId,

              date:
                selectedDate,

              reason:
                reason.trim(),

              leaveType,

              dayType,

              deduction,

              balanceBefore:
                currentBalance,

              balanceAfter:
                newBalance,

              lectures:
                lecturePayload,

              status:
                "pending",

              forwardedTo:
                null,

              forwardedBy:
                null,

              forwardingChain:
                [],

              appliedBy: {
                userId:
                  loggedInUser?.id ||
                  uid ||
                  "",

                name:
                  loggedInUser?.name ||
                  "",

                facultyCode:
                  loggedInUser
                    ?.facultyCode ||
                  ""
              },

              createdAt:
                serverTimestamp(),

              updatedAt:
                serverTimestamp()
            }
          );

          transaction.set(
            leaveTransactionRef,
            {
              facultyId:
                selectedFaculty.id,

              facultyName:
                selectedFaculty.name ||
                "",

              facultyCode:
                selectedFaculty.facultyCode ||
                "",

              collegeId,
              departmentId,

              leaveType,

              changeType:
                "deduct",

              requestedAmount:
                deduction,

              actualAmount:
                deduction,

              previousBalance:
                currentBalance,

              newBalance,

              remarks:
                `Leave application: ${reason.trim()}`,

              source:
                "leave_application",

              leaveRequestId:
                leaveRequestRef.id,

              leaveDate:
                selectedDate,

              createdAt:
                serverTimestamp()
            }
          );
        }
      );

      alert(
        "Leave applied successfully and balance updated."
      );

      setReason("");
      setLeaveType("");
      setDayType("Full Day");
      setAdjustments({});

      await Promise.all([
        fetchFacultyLeaveBalance(
          selectedFaculty
        ),
        fetchRecords(
          selectedFaculty
        )
      ]);

      await loadExistingLeave(
        selectedFaculty,
        selectedDate
      );
    } catch (err) {
      alert(
        "Unable to apply leave: " +
          err.message
      );
    } finally {
      setSubmitting(false);
    }
  };

  // ============================================================
  // FORWARD LEAVE - ONE PERSON ONLY + LOCK + EDIT
  // ============================================================

  const isFinalLeaveStatus = status => {
    const value = String(status || "").toLowerCase();

    return [
      "approved",
      "rejected",
      "cancelled",
      "canceled"
    ].includes(value);
  };

  const handleStartForwardEdit = record => {
    if (
      !canEdit ||
      !canAccessFaculty(
        selectedFaculty
      ) ||
      record?.facultyId !==
        selectedFaculty?.id
    ) {
      alert(
        "You do not have Edit permission for this leave request."
      );
      return;
    }

    if (!record?.forwardedTo?.facultyId) {
      alert("This leave request has not been forwarded yet.");
      return;
    }

    if (isFinalLeaveStatus(record.status)) {
      alert(
        `Forwarding cannot be changed because this leave request is ${String(
          record.status
        ).toUpperCase()}.`
      );
      return;
    }

    setForwardEditId(record.id);

    // Load the currently forwarded faculty in the dropdown.
    setForwardSelections(prev => ({
      ...prev,
      [record.id]: record.forwardedTo.facultyId
    }));
  };

  const handleCancelForwardEdit = recordId => {
    setForwardEditId("");

    setForwardSelections(prev => ({
      ...prev,
      [recordId]: ""
    }));
  };

  const handleForward = async record => {
    if (
      !canEdit ||
      !canAccessFaculty(
        selectedFaculty
      ) ||
      record?.facultyId !==
        selectedFaculty?.id
    ) {
      alert(
        "You do not have Edit permission to forward this leave request."
      );
      return;
    }

    const isEditMode = forwardEditId === record.id;

    const facultyId = forwardSelections[record.id];

    if (!facultyId) {
      alert(
        isEditMode
          ? "Please select the faculty member you want to forward this request to."
          : "Please select one faculty member to forward this leave request."
      );
      return;
    }

    const targetFaculty = facultyList.find(
      faculty => faculty.id === facultyId
    );

    if (!targetFaculty) {
      alert("Selected forwarding faculty not found.");
      return;
    }

    if (facultyId === record.facultyId) {
      alert("Leave request cannot be forwarded to the same faculty.");
      return;
    }

    if (
      isEditMode &&
      record.forwardedTo?.facultyId === facultyId
    ) {
      alert(
        "Please select a different faculty member. The leave request is already forwarded to this person."
      );
      return;
    }

    const confirmationMessage = isEditMode
      ? `Change forwarding from ${
          record.forwardedTo?.facultyName || "current faculty"
        } to ${targetFaculty.name}?\n\nAfter saving, forwarding will be locked again.`
      : `Forward this leave request to ${targetFaculty.name}?\n\nOnly one person can be selected. After forwarding, it will be locked. Use Edit Forward if you need to change it later.`;

    if (!window.confirm(confirmationMessage)) {
      return;
    }

    try {
      setForwardingId(record.id);

      /*
        IMPORTANT:
        This page is the FACULTY-END leave application page.

        The first forwarding sender must be the faculty who applied
        for leave, not the admin/operator who happens to be logged in.

        Example:
          Applicant: Utkarsh Tripathi (ASK005)
          Forward To: Pradeep Bhandari (ASK001)

        Chain must show:
          Utkarsh Tripathi (ASK005) -> Pradeep Bhandari (ASK001)
      */
      const currentUser = {
        facultyId:
          record.facultyId ||
          selectedFaculty?.id ||
          "",

        facultyName:
          record.facultyName ||
          selectedFaculty?.name ||
          "",

        facultyCode:
          record.facultyCode ||
          selectedFaculty?.facultyCode ||
          ""
      };

      const recordRef = doc(
        db,
        "leave_requests",
        record.id
      );

      await runTransaction(db, async transaction => {
        const freshSnap = await transaction.get(recordRef);

        if (!freshSnap.exists()) {
          throw new Error("Leave request not found.");
        }

        const freshData = freshSnap.data();

        if (isFinalLeaveStatus(freshData.status)) {
          throw new Error(
            `Forwarding cannot be changed because this leave request is ${String(
              freshData.status
            ).toUpperCase()}.`
          );
        }

        const existingForward = freshData.forwardedTo || null;
        const hasAlreadyForwarded = Boolean(
          existingForward?.facultyId
        );

        /*
          IMPORTANT LOCK RULE:

          1. First forward is allowed only when no forwardedTo exists.
          2. Once forwardedTo exists, normal Forward is blocked.
          3. The user must explicitly click Edit Forward to change it.
          4. After Update Forward, the record becomes locked again.

          This transaction also protects the record if the page is stale or
          opened in two tabs.
        */
        if (hasAlreadyForwarded && !isEditMode) {
          throw new Error(
            `This leave request is already forwarded to ${
              existingForward.facultyName || "another faculty member"
            }. Click Edit Forward if you want to change it.`
          );
        }

        if (!hasAlreadyForwarded && isEditMode) {
          throw new Error(
            "The forwarding record has changed. Refresh the page and try again."
          );
        }

        if (
          isEditMode &&
          existingForward?.facultyId === targetFaculty.id
        ) {
          throw new Error(
            "Please select a different faculty member before updating."
          );
        }

        const existingChain = Array.isArray(
          freshData.forwardingChain
        )
          ? freshData.forwardingChain
          : [];

        const fromUser = {
          facultyId:
            currentUser.facultyId,

          facultyName:
            currentUser.facultyName,

          facultyCode:
            currentUser.facultyCode
        };

        const toUser = {
          facultyId:
            targetFaculty.id,

          facultyName:
            targetFaculty.name || "",

          facultyCode:
            targetFaculty.facultyCode || ""
        };

        const newStep = {
          action:
            isEditMode
              ? "FORWARD_EDITED"
              : "FORWARDED",

          from:
            fromUser,

          to:
            toUser,

          previousTo:
            isEditMode
              ? existingForward
              : null,

          timestamp:
            Date.now()
        };

        /*
          First forward:
            append applicant -> target

          Edit forward:
            replace the applicant's existing first route step.
            Do NOT append another active route.
        */
        let nextForwardingChain = [
          ...existingChain
        ];

        if (isEditMode) {
          if (
            nextForwardingChain.length >
            0
          ) {
            nextForwardingChain[0] =
              newStep;
          } else {
            nextForwardingChain.push(
              newStep
            );
          }
        } else {
          nextForwardingChain.push(
            newStep
          );
        }

        const existingActions = {
          ...(freshData.forwardActions ||
            {})
        };

        existingActions[
          currentUser.facultyId
        ] = {
          locked: true,

          fromFacultyId:
            currentUser.facultyId,

          fromFacultyName:
            currentUser.facultyName,

          fromFacultyCode:
            currentUser.facultyCode,

          toFacultyId:
            targetFaculty.id,

          toFacultyName:
            targetFaculty.name || "",

          toFacultyCode:
            targetFaculty.facultyCode || "",

          editCount:
            Number(
              existingActions[
                currentUser.facultyId
              ]?.editCount ||
                0
            ) +
            (isEditMode ? 1 : 0),

          lastAction:
            isEditMode
              ? "edited"
              : "forwarded",

          updatedAtMs:
            Date.now()
        };


        transaction.update(recordRef, {
          forwardedTo: {
            facultyId: targetFaculty.id,
            facultyName: targetFaculty.name || "",
            facultyCode: targetFaculty.facultyCode || ""
          },

          forwardedBy:
            currentUser,

          /*
            Store the action under the APPLICANT's faculty id.
          */
          forwardActions:
            existingActions,

          forwardingActors:
            arrayUnion(
              currentUser.facultyId
            ),

          // Explicit field to show that forwarding is locked after save.
          forwardLocked: true,

          forwardEditCount:
            Number(freshData.forwardEditCount || 0) +
            (isEditMode ? 1 : 0),

          lastForwardAction:
            isEditMode
              ? "edited"
              : "forwarded",

          lastForwardedAt:
            serverTimestamp(),

          forwardingChain:
            nextForwardingChain,

          status: "forwarded",
          updatedAt: serverTimestamp()
        });
      });

      setForwardSelections(prev => ({
        ...prev,
        [record.id]: ""
      }));

      setForwardEditId("");

      alert(
        isEditMode
          ? "Forwarding updated successfully and locked again."
          : "Leave request forwarded successfully. Forwarding is now locked."
      );

      await fetchRecords(selectedFaculty);
    } catch (err) {
      alert(
        "Unable to forward leave: " +
          err.message
      );
    } finally {
      setForwardingId("");
    }
  };

  // ============================================================
  // DISPLAY HELPERS
  // ============================================================

  const resolveUser = value => {
    if (!value) return "-";

    /*
      NEW forwarding-chain records store people as objects:

      {
        facultyId: "...",
        facultyName: "Utkarsh Tripathi",
        facultyCode: "ASK005"
      }

      OLD records may still store only facultyCode / uid strings.

      IMPORTANT:
      This function must ALWAYS return a string because returning
      the object directly causes:
      "Objects are not valid as a React child".
    */
    if (typeof value === "object") {
      const facultyId = String(
        value.facultyId ??
          value.id ??
          value.uid ??
          ""
      ).trim();

      const facultyName = String(
        value.facultyName ??
          value.name ??
          ""
      ).trim();

      const facultyCode = String(
        value.facultyCode ??
          value.code ??
          ""
      ).trim();

      // Best display: Name (Code)
      if (facultyName && facultyCode) {
        return `${facultyName} (${facultyCode})`;
      }

      // If only name is available
      if (facultyName) {
        return facultyName;
      }

      // Resolve code through the college user map if possible
      if (facultyCode) {
        return (
          userMap[facultyCode] ||
          facultyCode
        );
      }

      // Resolve uid through the user map if possible
      if (facultyId) {
        return (
          userMap[facultyId] ||
          facultyId
        );
      }

      return "-";
    }

    const stringValue =
      String(value).trim();

    if (
      stringValue === "APPROVED" ||
      stringValue === "REJECTED"
    ) {
      return stringValue;
    }

    return (
      userMap[stringValue] ||
      stringValue ||
      "-"
    );
  };

  const formatDateTime = timestamp => {
    if (!timestamp) return "-";

    let date = null;

    if (
      typeof timestamp?.toDate ===
      "function"
    ) {
      date =
        timestamp.toDate();
    } else if (
      typeof timestamp ===
      "string" ||
      typeof timestamp ===
      "number"
    ) {
      date =
        new Date(timestamp);
    }

    if (
      !date ||
      Number.isNaN(
        date.getTime()
      )
    ) {
      return "-";
    }

    return date.toLocaleString(
      "en-IN",
      {
        day: "2-digit",
        month: "short",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit"
      }
    );
  };

  const getStatusBadgeClass = status => {
    const value =
      String(
        status || "pending"
      ).toLowerCase();

    if (value === "approved") {
      return "badge bg-success";
    }

    if (value === "rejected") {
      return "badge bg-danger";
    }

    if (value === "forwarded") {
      return "badge bg-info text-dark";
    }

    if (
      value === "cancelled" ||
      value === "canceled"
    ) {
      return "badge bg-secondary";
    }

    return "badge bg-warning text-dark";
  };

  const selectedCollegeName =
    colleges.find(
      item =>
        item.id === collegeId
    )?.name || "";

  const selectedDepartmentName =
    departments.find(
      item =>
        item.id === departmentId
    )?.name || "";

  const selectedBranchName =
    branches.find(
      item =>
        item.id === branchId
    )?.name || "";

  // ============================================================
  // ACCESS STATE
  // ============================================================

  if (
    permissionLoading ||
    roleScopeLoading
  ) {
    return (
      <div className="container-fluid">
        <div className="content-wrapper">
          <div className="card">
            <div className="card-body text-center py-5">
              Loading leave access...
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (!canView) {
    return (
      <div className="container-fluid">
        <div className="page-header">
          <ol className="breadcrumb">
            <li className="breadcrumb-item">
              Faculty
            </li>
            <li className="breadcrumb-item active">
              Leave Apply
            </li>
          </ol>
        </div>

        <div className="content-wrapper">
          <div className="card">
            <div className="card-body">
              <div className="alert alert-danger mb-2">
                You do not have View permission for this page.
              </div>

              <small className="d-block">
                Active Role:{" "}
                <strong>
                  {activeRole || "-"}
                </strong>
              </small>

              <small className="d-block">
                Page:{" "}
                <strong>
                  {pagePath || "-"}
                </strong>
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

  // ============================================================
  // UI
  // ============================================================

  return (
    <div className="container-fluid leave-apply-page">
      <style>{`
        .leave-apply-page .table-responsive {
          -webkit-overflow-scrolling: touch;
        }

        .leave-apply-page .leave-adjustment-table {
          min-width: 860px;
        }

        .leave-apply-page .leave-record-table {
          min-width: 1500px;
        }

        .leave-apply-page .leave-action-row {
          display: flex;
          flex-wrap: wrap;
          gap: .4rem;
        }

        .leave-apply-page .leave-locked-field {
          background: #f8f9fa;
        }

        @media (max-width: 767px) {
          .leave-apply-page .card-header,
          .leave-apply-page .card-body {
            padding-left: 12px;
            padding-right: 12px;
          }

          .leave-apply-page .leave-record-filters {
            width: 100%;
          }

          .leave-apply-page .leave-record-filters .form-control {
            width: 100%;
            margin-right: 0 !important;
          }

          .leave-apply-page .leave-apply-button {
            width: 100%;
          }

          .leave-apply-page .btn {
            white-space: normal;
          }
        }
      `}</style>

      {/* PAGE HEADER */}
      <div className="page-header">
        <ol className="breadcrumb">
          <li className="breadcrumb-item">
            Faculty
          </li>

          <li className="breadcrumb-item active">
            Leave Apply
          </li>
        </ol>
      </div>

      <div className="content-wrapper">
        <div className="row gutters">

          <div className="col-12">
            {scopeError && (
              <div className="alert alert-danger">
                {scopeError}
              </div>
            )}

            <div className="alert alert-light border">
              <strong>
                {isSuperAdmin
                  ? "Super Admin View"
                  : isFacultyRole
                    ? "Faculty Self-Service"
                    : `${activeRole || "Staff"} View`}
              </strong>
              <div className="small text-muted mt-1">
                {isSuperAdmin
                  ? "You can select any college and faculty permitted on this page."
                  : isFacultyRole
                    ? `Showing leave details only for ${loggedInUser?.name || "the logged-in faculty"}.`
                    : "College is locked to your ERP profile. You can work only with faculty from that college."}
              </div>
            </div>
          </div>

          {/* ===================================================
              FILTER PANEL
          =================================================== */}

          <div className="col-xl-12 col-lg-12 col-md-12 col-sm-12">
            <div className="card mb-3">
              <div className="card-header">
                <div className="card-title">
                  <u>
                    Leave Application Setup
                  </u>
                </div>
              </div>

              <div className="card-body">
                <div className="row">

                  <div className="col-xl-3 col-lg-4 col-md-6 col-sm-12 mb-3">
                    <label>
                      College
                    </label>

                    {isSuperAdmin ? (
                      <select
                        className="form-control"
                        value={collegeId}
                        onChange={e =>
                          handleCollegeChange(
                            e.target.value
                          )
                        }
                      >
                        <option value="">
                          Select College
                        </option>

                        {colleges.map(
                          college => (
                            <option
                              key={
                                college.id
                              }
                              value={
                                college.id
                              }
                            >
                              {
                                college.name
                              }
                            </option>
                          )
                        )}
                      </select>
                    ) : (
                      <input
                        className="form-control leave-locked-field"
                        value={
                          selectedCollegeName ||
                          loggedInUser?.collegeName ||
                          "-"
                        }
                        readOnly
                      />
                    )}
                  </div>

                  <div className="col-xl-3 col-lg-4 col-md-6 col-sm-12 mb-3">
                    <label>
                      Department
                    </label>

                    {isFacultyRole ? (
                      <input
                        className="form-control leave-locked-field"
                        value={
                          selectedDepartmentName ||
                          loggedInUser?.departmentName ||
                          "-"
                        }
                        readOnly
                      />
                    ) : (
                      <select
                        className="form-control"
                        value={
                          departmentId
                        }
                        disabled={
                          !collegeId
                        }
                        onChange={e =>
                          handleDepartmentChange(
                            e.target.value
                          )
                        }
                      >
                        <option value="">
                          Select Department
                        </option>

                        {departments.map(
                          department => (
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

                  <div className="col-xl-3 col-lg-4 col-md-6 col-sm-12 mb-3">
                    <label>
                      Branch
                    </label>

                    {isFacultyRole ? (
                      <input
                        className="form-control leave-locked-field"
                        value={
                          selectedBranchName ||
                          loggedInUser?.branchName ||
                          "-"
                        }
                        readOnly
                      />
                    ) : (
                      <select
                        className="form-control"
                        value={branchId}
                        disabled={
                          !departmentId
                        }
                        onChange={e =>
                          handleBranchChange(
                            e.target.value
                          )
                        }
                      >
                        <option value="">
                          Select Branch
                        </option>

                        {branches.map(
                          branch => (
                            <option
                              key={
                                branch.id
                              }
                              value={
                                branch.id
                              }
                            >
                              {
                                branch.name
                              }
                            </option>
                          )
                        )}
                      </select>
                    )}
                  </div>

                  <div className="col-xl-3 col-lg-12 col-md-6 col-sm-12 mb-3">
                    <label>
                      Faculty Search
                    </label>

                    {isFacultyRole ? (
                      <input
                        type="text"
                        className="form-control leave-locked-field"
                        value={
                          selectedFaculty?.name ||
                          loggedInUser?.name ||
                          ""
                        }
                        readOnly
                      />
                    ) : (
                      <input
                        type="text"
                        className="form-control"
                        value={
                          facultySearch
                        }
                        disabled={
                          !branchId
                        }
                        placeholder="Name / Code / Email / Mobile"
                        onChange={e =>
                          setFacultySearch(
                            e.target.value
                          )
                        }
                      />
                    )}
                  </div>
                </div>

                {loadingMasters && (
                  <div className="alert alert-warning mb-0">
                    Loading college data...
                  </div>
                )}

                {loadingFaculty && (
                  <div className="alert alert-warning mb-0">
                    Loading faculty...
                  </div>
                )}

                {!isFacultyRole &&
                  branchId &&
                  !loadingFaculty && (
                    <div className="row">
                      <div className="col-xl-6 col-lg-8 col-md-12 col-sm-12">
                        <label>
                          Select Faculty
                        </label>

                        <select
                          className="form-control"
                          value={
                            selectedFacultyId
                          }
                          onChange={e =>
                            handleFacultySelectById(
                              e.target.value
                            )
                          }
                        >
                          <option value="">
                            Select Faculty
                          </option>

                          {filteredFacultyList.map(
                            faculty => (
                              <option
                                key={
                                  faculty.id
                                }
                                value={
                                  faculty.id
                                }
                              >
                                {
                                  faculty.name
                                }
                                {faculty.facultyCode
                                  ? ` (${faculty.facultyCode})`
                                  : ""}
                              </option>
                            )
                          )}
                        </select>
                      </div>
                    </div>
                  )}

                {collegeId &&
                  departmentId &&
                  branchId && (
                    <div className="mt-3">
                      <span className="badge bg-warning me-2">
                        {
                          selectedCollegeName
                        }
                      </span>

                      <span className="badge bg-info text-dark me-2">
                        {
                          selectedDepartmentName
                        }
                      </span>

                      <span className="badge bg-secondary">
                        {
                          selectedBranchName
                        }
                      </span>
                    </div>
                  )}
              </div>
            </div>
          </div>

          {/* ===================================================
              SELECTED FACULTY SUMMARY
          =================================================== */}

          {selectedFaculty && (
            <div className="col-xl-12 col-lg-12 col-md-12 col-sm-12">
              <div className="row">

                <div className="col-xl-3 col-lg-4 col-md-6 col-sm-12 mb-3">
                  <div className="alert alert-primary mb-0">
                    <b>Faculty</b>
                    <br />
                    {selectedFaculty.name ||
                      "-"}
                  </div>
                </div>

                <div className="col-xl-3 col-lg-4 col-md-6 col-sm-12 mb-3">
                  <div className="alert alert-secondary mb-0">
                    <b>
                      Faculty Code
                    </b>
                    <br />
                    {selectedFaculty.facultyCode ||
                      "-"}
                  </div>
                </div>

                <div className="col-xl-3 col-lg-4 col-md-6 col-sm-12 mb-3">
                  <div className="alert alert-info mb-0">
                    <b>
                      Available Leave
                    </b>
                    <br />
                    {loadingBalance
                      ? "Loading..."
                      : totalAvailableLeave}
                  </div>
                </div>

                <div className="col-xl-3 col-lg-4 col-md-6 col-sm-12 mb-3">
                  <div className="alert alert-success mb-0">
                    <b>
                      Assigned Lectures
                    </b>
                    <br />
                    {loadingLectures
                      ? "Loading..."
                      : lectures.length}
                  </div>
                </div>

              </div>
            </div>
          )}

          {/* ===================================================
              LEAVE BALANCE
          =================================================== */}

          {selectedFaculty && (
            <div className="col-xl-12 col-lg-12 col-md-12 col-sm-12">
              <div className="card mb-3">
                <div className="card-header">
                  <div className="card-title">
                    <u>
                      Available Leave Balance
                    </u>
                  </div>
                </div>

                <div className="card-body">
                  {Object.keys(
                    leaveBalances
                  ).length === 0 ? (
                    <div className="alert alert-warning mb-0">
                      No leave balance found for this faculty.
                    </div>
                  ) : (
                    <div className="table-responsive">
                      <table className="table table-bordered table-striped mb-0">
                        <thead>
                          <tr>
                            <th>
                              Leave Type
                            </th>

                            <th>
                              Available
                            </th>

                            <th>
                              Half Day
                            </th>

                            <th>
                              Policy Status
                            </th>
                          </tr>
                        </thead>

                        <tbody>
                          {Object.entries(
                            leaveBalances
                          ).map(
                            ([
                              type,
                              value
                            ]) => {
                              const policy =
                                leavePolicies.find(
                                  item =>
                                    getPolicyLeaveName(
                                      item
                                    ) ===
                                    type
                                );

                              const policyActive =
                                policy
                                  ? isPolicyCurrentlyActive(
                                      policy
                                    )
                                  : false;

                              return (
                                <tr
                                  key={
                                    type
                                  }
                                >
                                  <td>
                                    <b>
                                      {
                                        type
                                      }
                                    </b>
                                  </td>

                                  <td>
                                    {
                                      value
                                    }
                                  </td>

                                  <td>
                                    {policy
                                      ?.allowHalfDay ===
                                    false
                                      ? "No"
                                      : "Yes"}
                                  </td>

                                  <td>
                                    {policy ? (
                                      <span
                                        className={
                                          policyActive
                                            ? "badge bg-success"
                                            : "badge bg-secondary"
                                        }
                                      >
                                        {policyActive
                                          ? "ACTIVE"
                                          : "INACTIVE / EXPIRED"}
                                      </span>
                                    ) : (
                                      <span className="badge bg-secondary">
                                        BALANCE ONLY
                                      </span>
                                    )}
                                  </td>
                                </tr>
                              );
                            }
                          )}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* ===================================================
              DATE + LECTURE ADJUSTMENT
          =================================================== */}

          {selectedFaculty && (
            <div className="col-xl-12 col-lg-12 col-md-12 col-sm-12">
              <div className="card mb-3">
                <div className="card-header">
                  <div className="card-title">
                    <u>
                      Date & Lecture Adjustment
                    </u>
                  </div>
                </div>

                <div className="card-body">

                  <div className="row">
                    <div className="col-xl-3 col-lg-4 col-md-6 col-sm-12 mb-3">
                      <label>
                        Leave Date
                      </label>

                      <input
                        type="date"
                        className="form-control"
                        min={today}
                        value={
                          selectedDate
                        }
                        disabled={!canAdd}
                        onChange={e =>
                          setSelectedDate(
                            e.target.value
                          )
                        }
                      />
                    </div>
                  </div>

                  {loadingLectures && (
                    <div className="alert alert-warning">
                      Loading timetable...
                    </div>
                  )}

                  {existingLeaveForDate && (
                    <div className="alert alert-danger">
                      An active leave request already exists for this faculty on{" "}
                      <b>
                        {
                          selectedDate
                        }
                      </b>
                      . Current Status:{" "}
                      <b>
                        {String(
                          existingLeaveForDate.status ||
                            "pending"
                        ).toUpperCase()}
                      </b>
                    </div>
                  )}

                  {selectedDate &&
                    !loadingLectures &&
                    filteredLectures.length ===
                      0 && (
                      <div className="alert alert-info">
                        No assigned lecture found for this faculty on the selected day.
                      </div>
                    )}

                  {filteredLectures.length >
                    0 && (
                    <div className="table-responsive">
                      <table className="table table-bordered table-striped leave-adjustment-table">
                        <thead>
                          <tr>
                            <th>#</th>
                            <th>
                              Day / Lecture
                            </th>
                            <th>
                              Subject
                            </th>
                            <th>
                              Section
                            </th>
                            <th>
                              Room
                            </th>
                            <th>
                              Substitute Faculty
                            </th>
                          </tr>
                        </thead>

                        <tbody>
                          {filteredLectures.map(
                            (
                              lecture,
                              index
                            ) => (
                              <tr
                                key={
                                  lecture.uniqueKey
                                }
                              >
                                <td>
                                  {index +
                                    1}
                                </td>

                                <td>
                                  {
                                    lecture.key
                                  }
                                </td>

                                <td>
                                  <b>
                                    {lecture.subjectName ||
                                      lecture.subject ||
                                      "-"}
                                  </b>

                                  {lecture.subjectCode && (
                                    <>
                                      <br />
                                      <small className="text-muted">
                                        {
                                          lecture.subjectCode
                                        }
                                      </small>
                                    </>
                                  )}
                                </td>

                                <td>
                                  {lecture.section ||
                                    "-"}
                                </td>

                                <td>
                                  {lecture.roomNumber ||
                                    "-"}
                                </td>

                                <td>
                                  <select
                                    className="form-control"
                                    value={
                                      adjustments[
                                        lecture
                                          .uniqueKey
                                      ]
                                        ?.facultyId ||
                                      ""
                                    }
                                    disabled={
                                      !canAdd ||
                                      Boolean(
                                        existingLeaveForDate
                                      )
                                    }
                                    onChange={e =>
                                      handleAssign(
                                        lecture.uniqueKey,
                                        e.target.value
                                      )
                                    }
                                  >
                                    <option value="">
                                      Select Substitute Faculty
                                    </option>

                                    {availableSubstituteFaculty.map(
                                      faculty => (
                                        <option
                                          key={
                                            faculty.id
                                          }
                                          value={
                                            faculty.id
                                          }
                                        >
                                          {
                                            faculty.name
                                          }
                                          {faculty.facultyCode
                                            ? ` (${faculty.facultyCode})`
                                            : ""}
                                        </option>
                                      )
                                    )}
                                  </select>
                                </td>
                              </tr>
                            )
                          )}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* ===================================================
              POST LEAVE FORM
          =================================================== */}

          {selectedFaculty && (
            <div className="col-xl-12 col-lg-12 col-md-12 col-sm-12">
              <div className="card mb-3">

                <div className="card-header">
                  <div className="card-title">
                    <u>
                      Leave Application
                    </u>
                  </div>
                </div>

                <div className="card-body">
                  <div className="row">

                    <div className="col-xl-3 col-lg-4 col-md-6 col-sm-12 mb-3">
                      <label>
                        Leave Type
                      </label>

                      <select
                        className="form-control"
                        value={leaveType}
                        disabled={
                          !canAdd ||
                          Boolean(
                            existingLeaveForDate
                          )
                        }
                        onChange={e =>
                          setLeaveType(
                            e.target.value
                          )
                        }
                      >
                        <option value="">
                          Select Leave Type
                        </option>

                        {Object.entries(
                          leaveBalances
                        )
                          .filter(
                            ([, balance]) =>
                              Number(
                                balance ||
                                  0
                              ) > 0
                          )
                          .map(
                            ([
                              type,
                              balance
                            ]) => (
                              <option
                                key={
                                  type
                                }
                                value={
                                  type
                                }
                              >
                                {type} - Available{" "}
                                {
                                  balance
                                }
                              </option>
                            )
                          )}
                      </select>
                    </div>

                    <div className="col-xl-3 col-lg-4 col-md-6 col-sm-12 mb-3">
                      <label>
                        Day Type
                      </label>

                      <select
                        className="form-control"
                        value={dayType}
                        disabled={
                          !canAdd ||
                          Boolean(
                            existingLeaveForDate
                          )
                        }
                        onChange={e =>
                          setDayType(
                            e.target.value
                          )
                        }
                      >
                        <option value="Full Day">
                          Full Day
                        </option>

                        <option value="Half Day">
                          Half Day
                        </option>
                      </select>

                      {leaveType &&
                        selectedLeavePolicy
                          ?.allowHalfDay ===
                          false && (
                          <small className="text-danger">
                            Half day is not allowed for this leave type.
                          </small>
                        )}
                    </div>

                    <div className="col-xl-6 col-lg-4 col-md-12 col-sm-12 mb-3">
                      <label>
                        Reason
                      </label>

                      <textarea
                        rows="3"
                        className="form-control"
                        placeholder="Enter leave reason..."
                        value={reason}
                        disabled={
                          !canAdd ||
                          Boolean(
                            existingLeaveForDate
                          )
                        }
                        onChange={e =>
                          setReason(
                            e.target.value
                          )
                        }
                      />
                    </div>
                  </div>

                  {leaveType && (
                    <div className="alert alert-info">
                      Selected Balance:{" "}
                      <b>
                        {Number(
                          leaveBalances[
                            leaveType
                          ] || 0
                        )}
                      </b>
                      {" | "}
                      Leave Deduction:{" "}
                      <b>
                        {dayType ===
                        "Full Day"
                          ? 1
                          : 0.5}
                      </b>
                      {" | "}
                      Balance After Application:{" "}
                      <b>
                        {Math.max(
                          Number(
                            leaveBalances[
                              leaveType
                            ] || 0
                          ) -
                            (dayType ===
                            "Full Day"
                              ? 1
                              : 0.5),
                          0
                        )}
                      </b>
                    </div>
                  )}

                  {!canAdd && (
                    <div className="alert alert-info py-2">
                      You have View permission only. Add permission is required to apply leave.
                    </div>
                  )}

                  <button
                    type="button"
                    className="btn btn-primary leave-apply-button"
                    onClick={
                      handleSubmit
                    }
                    disabled={
                      !canAdd ||
                      submitting ||
                      Boolean(
                        existingLeaveForDate
                      )
                    }
                  >
                    {submitting
                      ? "Submitting..."
                      : "Apply Leave"}
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* ===================================================
              RECORD SUMMARY
          =================================================== */}

          {selectedFaculty && (
            <div className="col-xl-12 col-lg-12 col-md-12 col-sm-12">
              <div className="row">

                <div className="col-xl col-lg-4 col-md-4 col-sm-6 mb-3">
                  <div className="alert alert-primary mb-0">
                    <b>Total</b>
                    <br />
                    {
                      leaveRecordSummary.total
                    }
                  </div>
                </div>

                <div className="col-xl col-lg-4 col-md-4 col-sm-6 mb-3">
                  <div className="alert alert-warning mb-0">
                    <b>
                      Pending
                    </b>
                    <br />
                    {
                      leaveRecordSummary.pending
                    }
                  </div>
                </div>

                <div className="col-xl col-lg-4 col-md-4 col-sm-6 mb-3">
                  <div className="alert alert-info mb-0">
                    <b>
                      Forwarded
                    </b>
                    <br />
                    {
                      leaveRecordSummary.forwarded
                    }
                  </div>
                </div>

                <div className="col-xl col-lg-4 col-md-4 col-sm-6 mb-3">
                  <div className="alert alert-success mb-0">
                    <b>
                      Approved
                    </b>
                    <br />
                    {
                      leaveRecordSummary.approved
                    }
                  </div>
                </div>

                <div className="col-xl col-lg-4 col-md-4 col-sm-6 mb-3">
                  <div className="alert alert-danger mb-0">
                    <b>
                      Rejected
                    </b>
                    <br />
                    {
                      leaveRecordSummary.rejected
                    }
                  </div>
                </div>

              </div>
            </div>
          )}

          {/* ===================================================
              LEAVE RECORDS
          =================================================== */}

          {selectedFaculty && (
            <div className="col-xl-12 col-lg-12 col-md-12 col-sm-12">
              <div className="card mb-3">

                <div className="card-header">
                  <div className="d-flex justify-content-between align-items-center flex-wrap">

                    <div className="card-title mb-2">
                      <u>
                        Leave Records
                      </u>
                    </div>

                    <div className="d-flex flex-wrap leave-record-filters">

                      <input
                        type="text"
                        className="form-control me-2 mb-2"
                        placeholder="Search records..."
                        value={
                          recordSearch
                        }
                        onChange={e =>
                          setRecordSearch(
                            e.target.value
                          )
                        }
                      />

                      <select
                        className="form-control mb-2"
                        value={
                          recordStatusFilter
                        }
                        onChange={e =>
                          setRecordStatusFilter(
                            e.target.value
                          )
                        }
                      >
                        <option value="all">
                          All Status
                        </option>

                        <option value="pending">
                          Pending
                        </option>

                        <option value="forwarded">
                          Forwarded
                        </option>

                        <option value="approved">
                          Approved
                        </option>

                        <option value="rejected">
                          Rejected
                        </option>

                        <option value="cancelled">
                          Cancelled
                        </option>
                      </select>
                    </div>
                  </div>
                </div>

                <div className="card-body">

                  {loadingRecords ? (
                    <div className="alert alert-warning">
                      Loading leave records...
                    </div>
                  ) : filteredRecords.length ===
                    0 ? (
                    <div className="alert alert-secondary">
                      No leave records found.
                    </div>
                  ) : (
                    <div className="table-responsive">
                      <table className="table table-bordered table-striped leave-record-table">
                        <thead>
                          <tr>
                            <th>#</th>
                            <th>Date</th>
                            <th>
                              Leave Type
                            </th>
                            <th>
                              Day
                            </th>
                            <th>
                              Reason
                            </th>
                            <th>
                              Deduction
                            </th>
                            <th>
                              Forward To
                            </th>
                            <th>
                              Forwarded To
                            </th>
                            <th>
                              Forwarded By
                            </th>
                            <th>
                              Forwarding Chain
                            </th>
                            <th>
                              Status
                            </th>
                            <th>
                              Posted On
                            </th>
                          </tr>
                        </thead>

                        <tbody>
                          {filteredRecords.map(
                            (
                              record,
                              index
                            ) => (
                              <tr
                                key={
                                  record.id
                                }
                              >
                                <td>
                                  {index +
                                    1}
                                </td>

                                <td>
                                  {
                                    record.date
                                  }
                                </td>

                                <td>
                                  {
                                    record.leaveType
                                  }
                                </td>

                                <td>
                                  {
                                    record.dayType
                                  }
                                </td>

                                <td>
                                  {record.reason ||
                                    "-"}
                                </td>

                                <td>
                                  {record.deduction ??
                                    (record.dayType ===
                                    "Half Day"
                                      ? 0.5
                                      : 1)}
                                </td>

                                <td style={{ minWidth: "330px" }}>
                                  {(() => {
                                    const hasForwarded = Boolean(
                                      record.forwardedTo?.facultyId
                                    );

                                    const isEditingForward =
                                      forwardEditId === record.id;

                                    const finalStatus =
                                      isFinalLeaveStatus(record.status);

                                    /*
                                      AFTER FIRST FORWARD:
                                      - dropdown disappears
                                      - forward button disappears
                                      - LOCKED badge is shown
                                      - Edit Forward button is shown

                                      AFTER CLICKING EDIT:
                                      - dropdown starts again
                                      - current faculty is selected
                                      - Save Change / Cancel buttons appear
                                      - after saving it locks again
                                    */
                                    if (
                                      hasForwarded &&
                                      !isEditingForward
                                    ) {
                                      return (
                                        <div>
                                          <div className="mb-1">
                                            <span className="badge bg-secondary me-1">
                                              LOCKED
                                            </span>

                                            <small className="text-muted">
                                              One faculty already selected
                                            </small>
                                          </div>

                                          {!finalStatus &&
                                            canEdit && (
                                            <button
                                              type="button"
                                              className="btn btn-warning btn-sm"
                                              onClick={() =>
                                                handleStartForwardEdit(record)
                                              }
                                            >
                                              Edit Forward
                                            </button>
                                          )}

                                          {finalStatus && (
                                            <small className="text-muted d-block">
                                              Final status - forwarding cannot be changed
                                            </small>
                                          )}
                                        </div>
                                      );
                                    }

                                    if (!canEdit) {
                                      return (
                                        <small className="text-muted">
                                          Edit permission is required to forward this leave request.
                                        </small>
                                      );
                                    }

                                    return (
                                      <div>
                                        <select
                                          className="form-control mb-1"
                                          value={
                                            forwardSelections[
                                              record.id
                                            ] || ""
                                          }
                                          disabled={
                                            forwardingId === record.id ||
                                            finalStatus
                                          }
                                          onChange={e =>
                                            setForwardSelections(prev => ({
                                              ...prev,
                                              [record.id]: e.target.value
                                            }))
                                          }
                                        >
                                          <option value="">
                                            Select One Faculty
                                          </option>

                                          {availableSubstituteFaculty.map(
                                            faculty => (
                                              <option
                                                key={faculty.id}
                                                value={faculty.id}
                                              >
                                                {faculty.name}
                                                {faculty.facultyCode
                                                  ? ` (${faculty.facultyCode})`
                                                  : ""}
                                              </option>
                                            )
                                          )}
                                        </select>

                                        <div className="d-flex flex-wrap leave-action-row">
                                          <button
                                            type="button"
                                            className={
                                              isEditingForward
                                                ? "btn btn-success btn-sm me-1"
                                                : "btn btn-primary btn-sm me-1"
                                            }
                                            disabled={
                                              forwardingId === record.id ||
                                              finalStatus
                                            }
                                            onClick={() =>
                                              handleForward(record)
                                            }
                                          >
                                            {forwardingId === record.id
                                              ? isEditingForward
                                                ? "Updating..."
                                                : "Forwarding..."
                                              : isEditingForward
                                                ? "Save Change"
                                                : "Forward"}
                                          </button>

                                          {isEditingForward && (
                                            <button
                                              type="button"
                                              className="btn btn-secondary btn-sm"
                                              disabled={
                                                forwardingId === record.id
                                              }
                                              onClick={() =>
                                                handleCancelForwardEdit(
                                                  record.id
                                                )
                                              }
                                            >
                                              Cancel
                                            </button>
                                          )}
                                        </div>

                                        {!isEditingForward && (
                                          <small className="text-muted d-block mt-1">
                                            Can be forwarded to only one person
                                          </small>
                                        )}

                                        {isEditingForward && (
                                          <small className="text-warning d-block mt-1">
                                            Edit mode: choose another faculty and save
                                          </small>
                                        )}
                                      </div>
                                    );
                                  })()}
                                </td>

                                <td>
                                  {record.forwardedTo ? (
                                    <div>
                                      <b>
                                        {`${record.forwardedTo.facultyName || ""}${
                                          record.forwardedTo.facultyCode
                                            ? ` (${record.forwardedTo.facultyCode})`
                                            : ""
                                        }`}
                                      </b>
                                      <br />
                                      <span className="badge bg-secondary mt-1">
                                        FORWARD LOCKED
                                      </span>
                                    </div>
                                  ) : (
                                    "-"
                                  )}
                                </td>

                                <td>
                                  {record.forwardedBy
                                    ? `${record.forwardedBy.facultyName || ""}${
                                        record.forwardedBy.facultyCode
                                          ? ` (${record.forwardedBy.facultyCode})`
                                          : ""
                                      }`
                                    : "-"}
                                </td>

                                <td>
                                  {record
                                    .forwardingChain
                                    ?.length >
                                  0 ? (
                                    <ul className="mb-0 ps-3">
                                      {record.forwardingChain.map(
                                        (
                                          step,
                                          chainIndex
                                        ) => {
                                          const safeStep =
                                            step &&
                                            typeof step === "object"
                                              ? step
                                              : {};

                                          return (
                                            <li
                                              key={
                                                chainIndex
                                              }
                                            >
                                              {safeStep.action ===
                                                "FORWARD_EDITED" && (
                                                <span className="badge bg-warning text-dark me-1">
                                                  EDIT
                                                </span>
                                              )}

                                              {resolveUser(
                                                safeStep.from
                                              )}{" "}
                                              →{" "}
                                              {resolveUser(
                                                safeStep.to
                                              )}
                                            </li>
                                          );
                                        }
                                      )}
                                    </ul>
                                  ) : (
                                    "-"
                                  )}
                                </td>

                                <td>
                                  <span
                                    className={getStatusBadgeClass(
                                      record.status
                                    )}
                                  >
                                    {String(
                                      record.status ||
                                        "pending"
                                    ).toUpperCase()}
                                  </span>
                                </td>

                                <td>
                                  {formatDateTime(
                                    record.createdAt
                                  )}
                                </td>
                              </tr>
                            )
                          )}
                        </tbody>
                      </table>
                    </div>
                  )}

                </div>
              </div>
            </div>
          )}

        </div>
      </div>
    </div>
  );
};
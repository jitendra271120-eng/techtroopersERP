import React, { useEffect, useMemo, useState } from "react";
import {
  collection,
  doc,
  getDoc,
  getDocs,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where
} from "firebase/firestore";
import { onAuthStateChanged } from "firebase/auth";
import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";
import * as XLSX from "xlsx";
import { auth, db } from "../firebase/firebase";
import { usePagePermissions } from "../hooks/usePagePermissions";

/* =========================================================
   HELPERS / CONSTANTS
========================================================= */

const DEFAULT_DAYS = [
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday"
];

const clean = (value) => String(value ?? "").trim();

const lower = (value) => clean(value).toLowerCase();

const same = (a, b) => lower(a) === lower(b);

const uniqueStrings = (values = []) => {
  const map = new Map();

  values.forEach((value) => {
    const text = clean(value);
    if (!text) return;

    const key = lower(text);

    if (!map.has(key)) {
      map.set(key, text);
    }
  });

  return [...map.values()];
};

const normalizeRole = (role) =>
  lower(
    typeof role === "object"
      ? role?.value || role?.name || role?.label
      : role
  ).replace(/[\s_-]/g, "");

const getUserRoles = (profile = {}) => {
  const result = [];

  if (Array.isArray(profile.roles)) {
    result.push(...profile.roles);
  }

  if (profile.role) {
    result.push(profile.role);
  }

  return uniqueStrings(
    result.map((role) =>
      typeof role === "object"
        ? role?.value || role?.name || role?.label || ""
        : role
    )
  );
};

const hasAnyRole = (profile, wantedRoles = []) => {
  const userRoles = getUserRoles(profile).map(normalizeRole);

  return wantedRoles
    .map(normalizeRole)
    .some((role) => userRoles.includes(role));
};

const getLocalDateString = (date = new Date()) => {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");

  return `${year}-${month}-${day}`;
};

const parseLocalDate = (value) => {
  const [year, month, day] = String(value || "")
    .split("-")
    .map(Number);

  if (!year || !month || !day) {
    return new Date();
  }

  return new Date(year, month - 1, day);
};

const getDayName = (dateValue) =>
  parseLocalDate(dateValue).toLocaleDateString("en-US", {
    weekday: "long"
  });

const getDisplayDate = (dateValue) =>
  parseLocalDate(dateValue).toLocaleDateString("en-GB");

const extractRoomFromString = (value) => {
  const text = clean(value);

  if (!text) return "";

  const patterns = [
    /\broom\s*(?:no\.?|number)?\s*[:#-]?\s*([a-z0-9/_-]+)/i,
    /\br\.?\s*no\.?\s*[:#-]?\s*([a-z0-9/_-]+)/i,
    /\brn\s*[:#-]?\s*([a-z0-9/_-]+)/i
  ];

  for (const pattern of patterns) {
    const match = text.match(pattern);

    if (match?.[1]) {
      return clean(match[1]);
    }
  }

  return "";
};

const isLunchText = (value) =>
  /\blunch\b/i.test(clean(value));

const isSpecialActivityText = (value) =>
  /\b(lunch|library|sport|sports|yoga|mmm|mentoring|mentor|activity|s\s*&\s*e|seminar|meeting|project|other)\b/i.test(
    clean(value)
  );

const safeSubjectKey = (value) =>
  clean(value)
    .replace(/[./#[\]$]/g, "_")
    .replace(/\s+/g, "_")
    .slice(0, 150);

const safeFileName = (value) =>
  clean(value || "attendance")
    .replace(/[\\/:*?"<>|]/g, "_")
    .replace(/\s+/g, "_");

const normalizePeriodNumber = (value) => {
  const raw = clean(value);
  const number = Number(raw.replace(/[^\d.]/g, ""));

  return Number.isNaN(number) ? 9999 : number;
};

const periodToMinutes = (timeValue) => {
  const text = clean(timeValue);

  if (!text) return null;

  // Supports 09:00, 1:30 PM, 01:30, etc.
  const amPmMatch = text.match(
    /(\d{1,2})\s*:\s*(\d{2})\s*(am|pm)?/i
  );

  if (!amPmMatch) return null;

  let hour = Number(amPmMatch[1]);
  const minute = Number(amPmMatch[2]);
  const suffix = lower(amPmMatch[3]);

  if (suffix === "pm" && hour < 12) {
    hour += 12;
  }

  if (suffix === "am" && hour === 12) {
    hour = 0;
  }

  // College timetable values commonly use 01:30 instead of 13:30.
  // Treat 1-8 as afternoon when AM/PM is not explicitly present.
  if (!suffix && hour >= 1 && hour <= 8) {
    hour += 12;
  }

  return hour * 60 + minute;
};

const formatCellDisplay = (item) => {
  if (!item) return "";

  if (item.isLunch) return "LUNCH";

  if (item.subjectName && item.subjectCode) {
    return `${item.subjectName} (${item.subjectCode})`;
  }

  return (
    item.subjectName ||
    item.subjectCode ||
    item.rawText ||
    item.specialType ||
    "-"
  );
};

/* =========================================================
   COMPONENT
========================================================= */

export const FacultyTimetable = () => {
  /* =========================================================
     PAGE PERMISSIONS / AUTH / PROFILE
  ========================================================= */

  const {
    activeRole,
    pagePath,
    loading: permissionLoading,
    error: permissionError,
    canView,
    canAdd,
    canEdit,
    canExport,
    canDownload
  } = usePagePermissions();

  const activeRoleKey = normalizeRole(activeRole);
  const isSuperAdmin = activeRoleKey === "superadmin";
  const isFacultyView = activeRoleKey === "faculty";
  const isAdminView = canView && !isFacultyView;

  const [authReady, setAuthReady] = useState(false);
  const [currentUser, setCurrentUser] = useState(null);
  const [userProfile, setUserProfile] = useState(null);
  const [scopeError, setScopeError] = useState("");
  const [scopedCollegeId, setScopedCollegeId] = useState("");

  /* =========================================================
     MASTER DATA
  ========================================================= */

  const [colleges, setColleges] = useState([]);
  const [allDepartments, setAllDepartments] = useState([]);
  const [allBranches, setAllBranches] = useState([]);

  const [departments, setDepartments] = useState([]);
  const [branches, setBranches] = useState([]);

  const [collegeId, setCollegeId] = useState("");
  const [departmentId, setDepartmentId] = useState("");
  const [branchId, setBranchId] = useState("");

  /* =========================================================
     FACULTY
  ========================================================= */

  const [facultyList, setFacultyList] = useState([]);
  const [facultySearch, setFacultySearch] = useState("");
  const [selectedFaculty, setSelectedFaculty] = useState(null);

  const [facultyContexts, setFacultyContexts] = useState([]);
  const [selectedContextKey, setSelectedContextKey] = useState("");

  /* =========================================================
     TIMETABLE
  ========================================================= */

  const [workingDays, setWorkingDays] = useState([]);
  const [periods, setPeriods] = useState([]);
  const [timetableData, setTimetableData] = useState({});
  const [matchedTimetableRecords, setMatchedTimetableRecords] =
    useState([]);

  const [showFullTimetable, setShowFullTimetable] = useState(false);
  const [loading, setLoading] = useState(false);
  const [loadingTimetable, setLoadingTimetable] = useState(false);

  /* =========================================================
     ATTENDANCE
  ========================================================= */

  const [attendanceSummary, setAttendanceSummary] = useState({});
  const [attendanceStudents, setAttendanceStudents] = useState([]);
  const [attendanceSearch, setAttendanceSearch] = useState("");

  const [showAttendance, setShowAttendance] = useState(false);
  const [selectedSlot, setSelectedSlot] = useState("");
  const [selectedClass, setSelectedClass] = useState(null);

  const [showSectionSelector, setShowSectionSelector] = useState(false);
  const [slotClasses, setSlotClasses] = useState([]);

  const [attendanceLoading, setAttendanceLoading] = useState(false);
  const [attendanceSaving, setAttendanceSaving] = useState(false);

  const [allowedBackDays, setAllowedBackDays] = useState(0);

  const [selectedDate, setSelectedDate] = useState(
    getLocalDateString()
  );

  /* =========================================================
     MESSAGE
  ========================================================= */

  const [message, setMessage] = useState({
    type: "",
    text: ""
  });

  const showMessage = (type, text) => {
    setMessage({
      type,
      text
    });

    window.clearTimeout(
      window.__facultyTimetableMessageTimer
    );

    window.__facultyTimetableMessageTimer =
      window.setTimeout(() => {
        setMessage({
          type: "",
          text: ""
        });
      }, 6000);
  };

  /* =========================================================
     DERIVED AUTH / ACTIVE ROLE SCOPE
  ========================================================= */

  const currentUserCollegeKey =
    userProfile?.collegeId ||
    userProfile?.college?.id ||
    userProfile?.college?.value ||
    userProfile?.collegeCode ||
    (typeof userProfile?.college === "string"
      ? userProfile.college
      : "") ||
    userProfile?.collegeName ||
    "";

  const currentFacultyCode =
    clean(
      userProfile?.facultyCode ||
        userProfile?.employeeCode ||
        userProfile?.code
    );

  const canAccessCollege = (
    targetCollegeId,
    explicitScopedCollegeId = ""
  ) => {
    if (isSuperAdmin) return true;

    const allowedCollegeId =
      clean(explicitScopedCollegeId) ||
      clean(scopedCollegeId);

    return (
      Boolean(allowedCollegeId) &&
      clean(targetCollegeId) === allowedCollegeId
    );
  };

  const facultyBelongsToCurrentLogin = (faculty) => {
    if (!faculty || !userProfile) return false;
    if (!isFacultyView) return true;

    if (
      currentFacultyCode &&
      faculty.facultyCode
    ) {
      return same(
        currentFacultyCode,
        faculty.facultyCode
      );
    }

    const profileIds = [
      userProfile?.id,
      userProfile?.uid,
      currentUser?.uid
    ]
      .filter(Boolean)
      .map(String);

    return Boolean(
      faculty.id &&
      profileIds.includes(String(faculty.id))
    );
  };

  const canAccessFaculty = (
    faculty,
    targetCollegeId = collegeId,
    explicitScopedCollegeId = ""
  ) => {
    if (!canView || !faculty || !userProfile) {
      return false;
    }

    if (
      !canAccessCollege(
        targetCollegeId,
        explicitScopedCollegeId
      )
    ) {
      return false;
    }

    return facultyBelongsToCurrentLogin(faculty);
  };

  const canMarkAttendance = (
    faculty,
    student = null
  ) => {
    if (
      !canAccessFaculty(
        faculty,
        selectedClass?.collegeId || collegeId
      )
    ) {
      return false;
    }

    if (!isDateAllowed(selectedDate)) {
      return false;
    }

    if (student) {
      return student.previouslySaved
        ? canEdit
        : canAdd;
    }

    return canAdd || canEdit;
  };

  /* =========================================================
     INITIAL LOAD
  ========================================================= */

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(
      auth,
      async (firebaseUser) => {
        setCurrentUser(firebaseUser || null);
        setScopeError("");

        if (!firebaseUser) {
          setAuthReady(true);
          setUserProfile(null);
          setScopedCollegeId("");
          clearRoleScopedData();
          return;
        }

        await loadAuthenticatedProfile(firebaseUser);

        setAuthReady(true);
      }
    );

    return () => unsubscribe();
  }, []);

  const resolveOwnCollege = async (profile = userProfile) => {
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
    } catch (error) {
      console.warn(
        "Direct college lookup failed:",
        error
      );
    }

    const fields = [
      "collegeId",
      "collegeCode",
      "code",
      "name",
      "collegeName"
    ];

    for (const field of fields) {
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
      } catch (error) {
        console.warn(
          `College lookup failed for ${field}:`,
          error
        );
      }
    }

    return null;
  };

  const loadMasterData = async (
    profile = userProfile
  ) => {
    try {
      if (isSuperAdmin) {
        const [collegeSnap, departmentSnap, branchSnap] =
          await Promise.all([
            getDocs(collection(db, "colleges")),
            getDocs(collection(db, "departments")),
            getDocs(collection(db, "branches"))
          ]);

        const collegeList = collegeSnap.docs.map(
          (document) => ({
            id: document.id,
            ...document.data()
          })
        );

        const departmentList =
          departmentSnap.docs.map((document) => ({
            id: document.id,
            ...document.data()
          }));

        const branchList = branchSnap.docs.map(
          (document) => ({
            id: document.id,
            ...document.data()
          })
        );

        setColleges(collegeList);
        setAllDepartments(departmentList);
        setAllBranches(branchList);
        setDepartments([]);
        setBranches([]);
        setScopedCollegeId("");

        return {
          ownCollege: null,
          colleges: collegeList,
          departments: departmentList,
          branches: branchList
        };
      }

      const ownCollege =
        await resolveOwnCollege(profile);

      if (!ownCollege) {
        setColleges([]);
        setAllDepartments([]);
        setAllBranches([]);
        setDepartments([]);
        setBranches([]);
        setScopedCollegeId("");
        setScopeError(
          "No valid college is assigned to your ERP user account."
        );

        return null;
      }

      const departmentSnap = await getDocs(
        query(
          collection(db, "departments"),
          where("collegeId", "==", ownCollege.id)
        )
      );

      const departmentList =
        departmentSnap.docs.map((document) => ({
          id: document.id,
          ...document.data()
        }));

      const branchGroups = await Promise.all(
        departmentList.map(async (department) => {
          const branchSnap = await getDocs(
            query(
              collection(db, "branches"),
              where(
                "departmentId",
                "==",
                department.id
              )
            )
          );

          return branchSnap.docs
            .map((document) => ({
              id: document.id,
              ...document.data()
            }))
            .filter(
              (branch) =>
                !branch.collegeId ||
                String(branch.collegeId) ===
                  String(ownCollege.id)
            );
        })
      );

      const branchList = branchGroups.flat();

      setColleges([ownCollege]);
      setAllDepartments(departmentList);
      setAllBranches(branchList);
      setDepartments(departmentList);
      setBranches([]);
      setScopedCollegeId(ownCollege.id);
      setCollegeId(ownCollege.id);

      return {
        ownCollege,
        colleges: [ownCollege],
        departments: departmentList,
        branches: branchList
      };
    } catch (error) {
      console.error(
        "Master data load error:",
        error
      );

      setColleges([]);
      setAllDepartments([]);
      setAllBranches([]);
      setDepartments([]);
      setBranches([]);

      showMessage(
        "danger",
        "Could not load College / Department / Branch master data."
      );

      return null;
    }
  };

  const loadAuthenticatedProfile = async (firebaseUser) => {
    try {
      let profileDocument = null;

      // First try users document keyed by Firebase uid.
      try {
        const directSnap = await getDoc(
          doc(db, "users", firebaseUser.uid)
        );

        if (directSnap.exists()) {
          profileDocument = {
            id: directSnap.id,
            ...directSnap.data()
          };
        }
      } catch (error) {
        console.warn(
          "Direct user profile lookup failed:",
          error
        );
      }

      // Fallback to email lookup.
      if (!profileDocument && firebaseUser.email) {
        const emailSnap = await getDocs(
          query(
            collection(db, "users"),
            where("email", "==", firebaseUser.email)
          )
        );

        if (!emailSnap.empty) {
          profileDocument = {
            id: emailSnap.docs[0].id,
            ...emailSnap.docs[0].data()
          };
        }
      }

      if (!profileDocument) {
        showMessage(
          "warning",
          "ERP user profile not found for the logged-in account."
        );

        setUserProfile(null);
        return;
      }

      setUserProfile(profileDocument);
      setScopeError("");
    } catch (error) {
      console.error("Load authenticated profile error:", error);

      showMessage(
        "danger",
        "Could not load logged-in faculty information."
      );
    }
  };

  const clearRoleScopedData = () => {
    setCollegeId("");
    setDepartmentId("");
    setBranchId("");
    setDepartments([]);
    setBranches([]);
    setFacultyList([]);
    setFacultySearch("");
    setSelectedFaculty(null);
    setFacultyContexts([]);
    setSelectedContextKey("");
    clearTimetable();
    setAttendanceStudents([]);
    setAttendanceSearch("");
    setSelectedDate(getLocalDateString());
    setShowFullTimetable(false);
  };

  useEffect(() => {
    if (
      permissionLoading ||
      !authReady
    ) {
      return;
    }

    clearRoleScopedData();
    setScopeError("");

    if (!canView) {
      return;
    }

    if (!currentUser || !userProfile) {
      return;
    }

    const initialize = async () => {
      const master =
        await loadMasterData(userProfile);

      if (!master) return;

      if (isFacultyView) {
        await prepareFacultyLogin(
          userProfile,
          master
        );
      }
    };

    initialize();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    permissionLoading,
    authReady,
    activeRole,
    canView,
    currentUser?.uid,
    userProfile?.id,
    currentUserCollegeKey
  ]);

  /* =========================================================
     FACULTY LOGIN AUTO-CONTEXT
  ========================================================= */

  const prepareFacultyLogin = async (
    profile,
    masterData = null
  ) => {
    const code = clean(
      profile.facultyCode ||
        profile.employeeCode ||
        profile.code
    );

    if (!code) {
      showMessage(
        "warning",
        "Faculty Code is missing from your ERP profile."
      );

      return;
    }

    const faculty = {
      id: profile.id,
      name: clean(profile.name) || clean(profile.displayName),
      email: clean(profile.email),
      facultyCode: code
    };

    setSelectedFaculty(faculty);

    try {
      const mappingSnap = await getDocs(
        query(
          collection(db, "faculty_subject_mapping"),
          where("facultyCode", "==", code)
        )
      );

      const allowedCollegeId =
        masterData?.ownCollege?.id ||
        scopedCollegeId ||
        clean(profile.collegeId);

      const mappings = mappingSnap.docs
        .map((document) => ({
          id: document.id,
          ...document.data()
        }))
        .filter((mapping) => {
          if (mapping.isActive === false) {
            return false;
          }

          if (
            allowedCollegeId &&
            mapping.collegeId &&
            String(mapping.collegeId) !==
              String(allowedCollegeId)
          ) {
            return false;
          }

          return true;
        });

      if (!mappings.length) {
        showMessage(
          "warning",
          "No active faculty-subject mapping was found for your Faculty Code."
        );

        return;
      }

      const contextMap = new Map();

      mappings.forEach((mapping) => {
        const cId =
          clean(mapping.collegeId) ||
          clean(profile.collegeId);

        const dId =
          clean(mapping.departmentId) ||
          clean(profile.departmentId);

        const bId =
          clean(mapping.branchId) ||
          clean(profile.branchId);

        if (!cId || !dId || !bId) return;

        const key = `${cId}__${dId}__${bId}`;

        if (!contextMap.has(key)) {
          contextMap.set(key, {
            key,
            collegeId: cId,
            collegeName: clean(mapping.collegeName),

            departmentId: dId,
            departmentName: clean(
              mapping.departmentName
            ),

            branchId: bId,
            branchName: clean(mapping.branchName)
          });
        }
      });

      const contexts = [...contextMap.values()];

      setFacultyContexts(contexts);

      if (!contexts.length) {
        showMessage(
          "warning",
          "No academic context is available in the faculty mapping."
        );

        return;
      }

      const preferred =
        contexts.find(
          (context) =>
            (!profile.collegeId ||
              context.collegeId ===
                profile.collegeId) &&
            (!profile.departmentId ||
              context.departmentId ===
                profile.departmentId) &&
            (!profile.branchId ||
              context.branchId === profile.branchId)
        ) || contexts[0];

      setSelectedContextKey(preferred.key);

      applyAcademicContext(
        preferred,
        masterData?.departments,
        masterData?.branches
      );

      await handleShowTimetable(
        faculty,
        preferred,
        masterData?.ownCollege?.id || ""
      );
    } catch (error) {
      console.error(
        "Prepare faculty login error:",
        error
      );

      showMessage(
        "danger",
        "Could not load faculty academic mappings."
      );
    }
  };

  const applyAcademicContext = (
    context,
    departmentSource = allDepartments,
    branchSource = allBranches
  ) => {
    setCollegeId(context.collegeId || "");
    setDepartmentId(context.departmentId || "");
    setBranchId(context.branchId || "");

    setDepartments(
      (departmentSource || []).filter(
        (department) =>
          !department.collegeId ||
          department.collegeId === context.collegeId
      )
    );

    setBranches(
      (branchSource || []).filter(
        (branch) =>
          branch.departmentId ===
          context.departmentId
      )
    );
  };

  /* =========================================================
     ADMIN FILTERS
  ========================================================= */

  const handleCollegeChange = (value) => {
    if (!isSuperAdmin) {
      return;
    }

    setCollegeId(value);
    setDepartmentId("");
    setBranchId("");

    setDepartments(
      allDepartments.filter(
        (department) =>
          department.collegeId === value
      )
    );

    setBranches([]);
    setFacultyList([]);
    setSelectedFaculty(null);

    clearTimetable();
  };

  const handleDepartmentChange = (value) => {
    setDepartmentId(value);
    setBranchId("");

    setBranches(
      allBranches.filter(
        (branch) =>
          branch.departmentId === value
      )
    );

    setFacultyList([]);
    setSelectedFaculty(null);

    clearTimetable();
  };

  const handleBranchChange = (value) => {
    setBranchId(value);
    setFacultyList([]);
    setSelectedFaculty(null);

    clearTimetable();
  };

  const fetchFaculty = async () => {
    if (!canView) {
      showMessage(
        "warning",
        "You do not have View permission."
      );
      return;
    }

    if (
      !isSuperAdmin &&
      !canAccessCollege(collegeId)
    ) {
      showMessage(
        "danger",
        "You cannot access another college's faculty."
      );
      return;
    }

    if (
      !collegeId ||
      !departmentId ||
      !branchId
    ) {
      showMessage(
        "warning",
        "Select College, Department and Branch first."
      );

      return;
    }

    try {
      setLoading(true);
      setFacultyList([]);

      // Single-field query avoids a large composite Firestore index.
      const snap = await getDocs(
        query(
          collection(db, "users"),
          where("branchId", "==", branchId)
        )
      );

      const list = snap.docs
        .map((document) => ({
          id: document.id,
          ...document.data()
        }))
        .filter((profile) => {
          const active =
            !profile.status ||
            same(profile.status, "active");

          const facultyRole =
            hasAnyRole(profile, ["faculty"]) ||
            normalizeRole(profile.role) ===
              "faculty";

          return (
            active &&
            facultyRole &&
            (!profile.collegeId ||
              profile.collegeId === collegeId) &&
            (!profile.departmentId ||
              profile.departmentId ===
                departmentId)
          );
        })
        .map((profile) => ({
          id: profile.id,
          name:
            clean(profile.name) ||
            clean(profile.displayName),
          email: clean(profile.email),
          facultyCode: clean(profile.facultyCode)
        }))
        .filter((faculty) => faculty.facultyCode)
        .sort((a, b) =>
          clean(a.name).localeCompare(clean(b.name))
        );

      setFacultyList(list);

      if (!list.length) {
        showMessage(
          "info",
          "No active faculty found for the selected Branch."
        );
      }
    } catch (error) {
      console.error("Fetch faculty error:", error);

      showMessage(
        "danger",
        error.message || "Could not load faculty list."
      );
    } finally {
      setLoading(false);
    }
  };

  const filteredFacultyList = useMemo(() => {
    const term = lower(facultySearch);

    if (!term) return facultyList;

    return facultyList.filter((faculty) =>
      [
        faculty.name,
        faculty.email,
        faculty.facultyCode
      ]
        .join(" ")
        .toLowerCase()
        .includes(term)
    );
  }, [facultyList, facultySearch]);

  /* =========================================================
     TIMETABLE DATA HELPERS
  ========================================================= */

  const clearTimetable = () => {
    setWorkingDays([]);
    setPeriods([]);
    setTimetableData({});
    setMatchedTimetableRecords([]);
    setAttendanceSummary({});
    setShowAttendance(false);
    setShowSectionSelector(false);
    setSelectedClass(null);
    setSelectedSlot("");
  };

  const mappingMatchesTimetable = (
    mapping,
    timetableRecord
  ) => {
    if (
      mapping.collegeId &&
      timetableRecord.collegeId &&
      mapping.collegeId !==
        timetableRecord.collegeId
    ) {
      return false;
    }

    if (
      mapping.departmentId &&
      timetableRecord.departmentId &&
      mapping.departmentId !==
        timetableRecord.departmentId
    ) {
      return false;
    }

    if (
      mapping.branchId &&
      timetableRecord.branchId &&
      mapping.branchId !== timetableRecord.branchId
    ) {
      return false;
    }

    if (
      mapping.session &&
      timetableRecord.session &&
      !same(
        mapping.session,
        timetableRecord.session
      )
    ) {
      return false;
    }

    if (
      mapping.schemeType &&
      timetableRecord.schemeType &&
      !same(
        mapping.schemeType,
        timetableRecord.schemeType
      )
    ) {
      return false;
    }

    if (
      mapping.schemeValue &&
      timetableRecord.schemeValue &&
      !same(
        mapping.schemeValue,
        timetableRecord.schemeValue
      )
    ) {
      return false;
    }

    // CRITICAL FACULTY OWNERSHIP FIX:
    // faculty_subject_mapping is section-specific.
    // A faculty teaching the same subject code in another section
    // must NOT inherit this timetable cell.
    if (
      mapping.section &&
      timetableRecord.section &&
      !same(
        mapping.section,
        timetableRecord.section
      )
    ) {
      return false;
    }

    return true;
  };

  const getMappedSubjectsForRecord = (
    mappings,
    timetableRecord
  ) => {
    const result = [];

    mappings.forEach((mapping) => {
      if (
        !mappingMatchesTimetable(
          mapping,
          timetableRecord
        )
      ) {
        return;
      }

      const subjectList = Array.isArray(
        mapping.subjects
      )
        ? mapping.subjects
        : [];

      subjectList.forEach((subject) => {
        result.push({
          subjectId:
            clean(subject.subjectId) ||
            clean(subject.id),

          subjectCode:
            clean(subject.subjectCode) ||
            clean(subject.code),

          subjectName:
            clean(subject.subjectName) ||
            clean(subject.name)
        });
      });

      if (
        mapping.subjectCode ||
        mapping.subjectName
      ) {
        result.push({
          subjectId: clean(mapping.subjectId),
          subjectCode: clean(mapping.subjectCode),
          subjectName: clean(mapping.subjectName)
        });
      }
    });

    const map = new Map();

    result.forEach((subject) => {
      const key = `${lower(
        subject.subjectCode
      )}__${lower(subject.subjectName)}`;

      if (!map.has(key)) {
        map.set(key, subject);
      }
    });

    return [...map.values()];
  };

  const getCellSubjectOwners = (
    rawValue,
    allMappings,
    timetableRecord
  ) => {
    const rawText =
      typeof rawValue === "string"
        ? clean(rawValue)
        : clean(
            rawValue?.displayText ||
              rawValue?.label ||
              rawValue?.subject ||
              rawValue?.subjectName ||
              rawValue?.value
          );

    const explicitSubjectCode =
      typeof rawValue === "object" && rawValue
        ? clean(rawValue.subjectCode || rawValue.code)
        : "";

    const explicitSubjectName =
      typeof rawValue === "object" && rawValue
        ? clean(rawValue.subjectName || rawValue.name)
        : "";

    const owners = [];

    allMappings.forEach((mapping) => {
      if (mapping.isActive === false) return;

      if (
        !mappingMatchesTimetable(
          mapping,
          timetableRecord
        )
      ) {
        return;
      }

      const subjectList = Array.isArray(mapping.subjects)
        ? mapping.subjects
        : [];

      let ownsCell = false;

      subjectList.forEach((subject) => {
        if (ownsCell) return;

        const subjectCode = clean(
          subject.subjectCode || subject.code
        );

        const subjectName = clean(
          subject.subjectName || subject.name
        );

        const codeMatch =
          explicitSubjectCode && subjectCode
            ? same(explicitSubjectCode, subjectCode)
            : subjectCode &&
              new RegExp(
                `(^|[^A-Za-z0-9])${subjectCode.replace(
                  /[.*+?^${}()|[\]\\]/g,
                  "\\$&"
                )}([^A-Za-z0-9]|$)`,
                "i"
              ).test(rawText);

        const nameMatch =
          explicitSubjectName && subjectName
            ? same(explicitSubjectName, subjectName)
            : subjectName &&
              lower(rawText).includes(lower(subjectName));

        if (codeMatch || nameMatch) {
          ownsCell = true;
        }
      });

      if (!ownsCell && (mapping.subjectCode || mapping.subjectName)) {
        const subjectCode = clean(mapping.subjectCode);
        const subjectName = clean(mapping.subjectName);

        ownsCell =
          Boolean(
            subjectCode &&
              (explicitSubjectCode
                ? same(explicitSubjectCode, subjectCode)
                : new RegExp(
                    `(^|[^A-Za-z0-9])${subjectCode.replace(
                      /[.*+?^${}()|[\]\\]/g,
                      "\\$&"
                    )}([^A-Za-z0-9]|$)`,
                    "i"
                  ).test(rawText))
          ) ||
          Boolean(
            subjectName &&
              (explicitSubjectName
                ? same(explicitSubjectName, subjectName)
                : lower(rawText).includes(lower(subjectName)))
          );
      }

      if (ownsCell) {
        const ownerKey = clean(mapping.facultyCode);

        if (
          ownerKey &&
          !owners.some((item) =>
            same(item.facultyCode, ownerKey)
          )
        ) {
          owners.push({
            facultyId: clean(mapping.facultyId),
            facultyCode: ownerKey,
            facultyName: clean(mapping.facultyName),
            mappingId: mapping.id
          });
        }
      }
    });

    return owners;
  };

  const parseTimetableCell = (
    rawValue,
    faculty,
    mappings,
    timetableRecord,
    allContextMappings = mappings
  ) => {
    if (
      rawValue === null ||
      rawValue === undefined ||
      rawValue === ""
    ) {
      return null;
    }

    let value = rawValue;

    // Future-proof: support JSON string cell records.
    if (
      typeof value === "string" &&
      value.trim().startsWith("{")
    ) {
      try {
        const parsed = JSON.parse(value);

        if (
          parsed &&
          typeof parsed === "object"
        ) {
          value = parsed;
        }
      } catch (error) {
        // Keep as normal string.
      }
    }

    const mappedSubjects =
      getMappedSubjectsForRecord(
        mappings,
        timetableRecord
      );

    if (
      value &&
      typeof value === "object" &&
      !Array.isArray(value)
    ) {
      const explicitFacultyCode = clean(
        value.facultyCode ||
          value.employeeCode ||
          value.teacherCode
      );

      const explicitFacultyId = clean(
        value.facultyId ||
          value.teacherId
      );

      const explicitFacultyName = clean(
        value.facultyName ||
          value.teacherName
      );

      const subjectCode = clean(
        value.subjectCode ||
          value.code
      );

      const subjectName = clean(
        value.subjectName ||
          value.name ||
          value.title
      );

      const specialType = clean(
        value.specialType ||
          value.activityType ||
          value.type
      );

      const rawText = clean(
        value.label ||
          value.displayText ||
          value.subject ||
          value.value ||
          `${subjectName}${
            subjectCode
              ? ` (${subjectCode})`
              : ""
          }`
      );

      const isLunch =
        same(specialType, "lunch") ||
        isLunchText(rawText);

      const hasExplicitFaculty =
        Boolean(
          explicitFacultyCode ||
            explicitFacultyId ||
            explicitFacultyName
        );

      const facultyMatch =
        (explicitFacultyCode &&
          same(
            explicitFacultyCode,
            faculty.facultyCode
          )) ||
        (explicitFacultyId &&
          explicitFacultyId === faculty.id) ||
        (explicitFacultyName &&
          same(explicitFacultyName, faculty.name));

      const mappedMatch =
        mappedSubjects.find(
          (subject) =>
            (subjectCode &&
              subject.subjectCode &&
              same(
                subjectCode,
                subject.subjectCode
              )) ||
            (subjectName &&
              subject.subjectName &&
              same(
                subjectName,
                subject.subjectName
              ))
        ) || null;

      // If AdminTimeTableCreation saved explicit faculty identity,
      // that identity is authoritative. Do not fall back to subject code.
      if (
        !isLunch &&
        hasExplicitFaculty &&
        !facultyMatch
      ) {
        return null;
      }

      // For legacy cells without explicit faculty identity, use the exact
      // faculty mapping for the same session/scheme/section.
      if (
        !isLunch &&
        !hasExplicitFaculty &&
        !mappedMatch
      ) {
        return null;
      }

      const finalSubjectCode =
        subjectCode ||
        clean(mappedMatch?.subjectCode);

      const finalSubjectName =
        subjectName ||
        clean(mappedMatch?.subjectName) ||
        specialType ||
        rawText;

      return {
        rawValue,
        rawText,

        subjectId:
          clean(value.subjectId) ||
          clean(mappedMatch?.subjectId),

        subjectCode: finalSubjectCode,
        subjectName: finalSubjectName,

        facultyId:
          explicitFacultyId ||
          faculty.id,

        facultyCode:
          explicitFacultyCode ||
          faculty.facultyCode,

        facultyName:
          explicitFacultyName ||
          faculty.name,

        roomNo:
          clean(
            value.roomNo ||
              value.room ||
              timetableRecord.room
          ),

        specialType,
        isSpecial:
          isLunch ||
          Boolean(specialType) ||
          isSpecialActivityText(rawText),

        isLunch,

        canTakeAttendance:
          !isLunch &&
          Boolean(
            facultyMatch ||
              mappedMatch ||
              explicitFacultyCode
          )
      };
    }

    const rawText = clean(value);

    if (!rawText) return null;

    const isLunch = isLunchText(rawText);

    const facultyCode = clean(
      faculty.facultyCode
    );

    const facultyName = clean(faculty.name);

    const facultyCodeMatch =
      facultyCode &&
      new RegExp(
        `(^|[^A-Za-z0-9])${facultyCode.replace(
          /[.*+?^${}()|[\]\\]/g,
          "\\$&"
        )}([^A-Za-z0-9]|$)`,
        "i"
      ).test(rawText);

    const facultyNameMatch =
      facultyName &&
      lower(rawText).includes(
        lower(facultyName)
      );

    const mappedMatch =
      mappedSubjects.find((subject) => {
        const subjectCode =
          clean(subject.subjectCode);

        const subjectName =
          clean(subject.subjectName);

        const codeMatch =
          subjectCode &&
          new RegExp(
            `(^|[^A-Za-z0-9])${subjectCode.replace(
              /[.*+?^${}()|[\]\\]/g,
              "\\$&"
            )}([^A-Za-z0-9]|$)`,
            "i"
          ).test(rawText);

        const nameMatch =
          subjectName &&
          lower(rawText).includes(
            lower(subjectName)
          );

        return codeMatch || nameMatch;
      }) || null;

    if (
      !isLunch &&
      !facultyCodeMatch &&
      !facultyNameMatch &&
      !mappedMatch
    ) {
      return null;
    }

    // STRICT OWNER CHECK FOR LEGACY STRING CELLS.
    // Example legacy value:
    // "Programming in C (BCC0641)"
    //
    // Subject code alone is NOT enough when multiple faculty members teach
    // the same paper. Resolve owners from faculty_subject_mapping using the
    // exact timetable context including SECTION.
    if (
      !isLunch &&
      !facultyCodeMatch &&
      !facultyNameMatch
    ) {
      const owners = getCellSubjectOwners(
        rawValue,
        allContextMappings,
        timetableRecord
      );

      // If this exact class/section subject belongs to one or more faculty,
      // the selected faculty must explicitly be one of those owners.
      if (
        owners.length &&
        !owners.some((owner) =>
          same(
            owner.facultyCode,
            faculty.facultyCode
          )
        )
      ) {
        return null;
      }

      // If no exact ownership mapping exists, do not guess from a common
      // subject code. This prevents another faculty's timetable appearing.
      if (!owners.length) {
        return null;
      }
    }

    const special =
      isLunch ||
      isSpecialActivityText(rawText);

    let subjectName =
      clean(mappedMatch?.subjectName);

    let subjectCode =
      clean(mappedMatch?.subjectCode);

    // Legacy AdminTimeTableCreation format:
    // Subject Name (SubjectCode)
    if (!subjectCode) {
      const parenthesisMatches = [
        ...rawText.matchAll(/\((.*?)\)/g)
      ]
        .map((match) => clean(match[1]))
        .filter(Boolean);

      const mappedCodeCandidate =
        parenthesisMatches.find((candidate) =>
          mappedSubjects.some((subject) =>
            same(
              subject.subjectCode,
              candidate
            )
          )
        );

      if (mappedCodeCandidate) {
        subjectCode = mappedCodeCandidate;
      }
    }

    if (!subjectName) {
      if (isLunch) {
        subjectName = "LUNCH";
      } else {
        subjectName = rawText
          .replace(/\([^)]*\)/g, "")
          .replace(
            /\broom\s*(?:no\.?|number)?\s*[:#-]?\s*[a-z0-9/_-]+/gi,
            ""
          )
          .trim();
      }
    }

    let specialType = "";

    if (isLunch) {
      specialType = "LUNCH";
    } else if (special) {
      const specialMatch = rawText.match(
        /\b(library|sports?|yoga|mmm|mentoring|activity|seminar|meeting|project|other)\b/i
      );

      specialType = clean(
        specialMatch?.[1]
      ).toUpperCase();
    }

    return {
      rawValue,
      rawText,

      subjectId: clean(
        mappedMatch?.subjectId
      ),

      subjectCode,
      subjectName,

      facultyId: faculty.id,
      facultyCode,
      facultyName,

      roomNo:
        extractRoomFromString(rawText) ||
        clean(timetableRecord.room),

      specialType,
      isSpecial: special,
      isLunch,

      canTakeAttendance:
        !isLunch &&
        Boolean(
          mappedMatch ||
            facultyCodeMatch ||
            facultyNameMatch
        )
    };
  };

  /* =========================================================
     LOAD PARTICULAR FACULTY TIMETABLE
  ========================================================= */

  const handleShowTimetable = async (
    faculty,
    forcedContext = null,
    explicitScopedCollegeId = ""
  ) => {
    if (!canView) {
      showMessage(
        "warning",
        "You do not have View permission."
      );
      return;
    }

    if (!faculty?.facultyCode) {
      showMessage(
        "warning",
        "Faculty Code is missing."
      );

      return;
    }

    const context = {
      collegeId:
        forcedContext?.collegeId ||
        collegeId,

      departmentId:
        forcedContext?.departmentId ||
        departmentId,

      branchId:
        forcedContext?.branchId ||
        branchId
    };

    if (
      !context.collegeId ||
      !context.departmentId ||
      !context.branchId
    ) {
      showMessage(
        "warning",
        "Academic context is incomplete."
      );

      return;
    }

    if (
      !canAccessCollege(
        context.collegeId,
        explicitScopedCollegeId
      )
    ) {
      showMessage(
        "danger",
        "You cannot view another college's timetable."
      );
      return;
    }

    if (
      isFacultyView &&
      !facultyBelongsToCurrentLogin(faculty)
    ) {
      showMessage(
        "danger",
        "Faculty role can view only the logged-in faculty timetable."
      );
      return;
    }

    try {
      setLoadingTimetable(true);

      setSelectedFaculty(faculty);
      setShowAttendance(false);
      setShowSectionSelector(false);
      setAttendanceStudents([]);
      setSelectedClass(null);
      setSelectedSlot("");

      /* -----------------------------------------
         1. FACULTY SUBJECT MAPPINGS
         Collect ALL schemes instead of overwriting
         one schemeValue.
      ----------------------------------------- */

      const mappingSnap = await getDocs(
        query(
          collection(
            db,
            "faculty_subject_mapping"
          ),
          where(
            "facultyCode",
            "==",
            faculty.facultyCode
          )
        )
      );

      const mappings = mappingSnap.docs
        .map((document) => ({
          id: document.id,
          ...document.data()
        }))
        .filter((mapping) => {
          if (mapping.isActive === false) {
            return false;
          }

          return (
            (!mapping.collegeId ||
              mapping.collegeId ===
                context.collegeId) &&
            (!mapping.departmentId ||
              mapping.departmentId ===
                context.departmentId) &&
            (!mapping.branchId ||
              mapping.branchId ===
                context.branchId)
          );
        });

      // Load ALL faculty mappings in the selected branch/context too.
      // This is required to decide who owns a legacy timetable cell when
      // two faculty members teach the same subject code.
      const allMappingSnap = await getDocs(
        query(
          collection(db, "faculty_subject_mapping"),
          where("branchId", "==", context.branchId)
        )
      );

      const allContextMappings = allMappingSnap.docs
        .map((document) => ({
          id: document.id,
          ...document.data()
        }))
        .filter((mapping) => {
          if (mapping.isActive === false) return false;

          return (
            (!mapping.collegeId ||
              mapping.collegeId === context.collegeId) &&
            (!mapping.departmentId ||
              mapping.departmentId === context.departmentId)
          );
        });

      /* -----------------------------------------
         2. CLASS TIMETABLE RECORDS
         AdminTimeTableCreation stores one record
         per class/section, not one record per faculty.
      ----------------------------------------- */

      const timetableSnap = await getDocs(
        query(
          collection(db, "timetables"),
          where(
            "branchId",
            "==",
            context.branchId
          )
        )
      );

      const timetableRecords =
        timetableSnap.docs
          .map((document) => ({
            id: document.id,
            ...document.data()
          }))
          .filter(
            (record) =>
              (!record.collegeId ||
                record.collegeId ===
                  context.collegeId) &&
              (!record.departmentId ||
                record.departmentId ===
                  context.departmentId)
          );

      /* -----------------------------------------
         3. BUILD FACULTY SLOT MAP
      ----------------------------------------- */

      const finalMap = {};
      const matchedRecords = [];
      const dedupe = new Set();

      timetableRecords.forEach(
        (record) => {
          const timetable =
            record.timetable || {};

          let recordMatched = false;

          Object.entries(timetable).forEach(
            ([key, rawValue]) => {
              const parsed =
                parseTimetableCell(
                  rawValue,
                  faculty,
                  mappings,
                  record,
                  allContextMappings
                );

              if (!parsed) return;

              const item = {
                ...parsed,

                timetableId: record.id,
                structureId:
                  clean(record.structureId),

                collegeId:
                  clean(record.collegeId) ||
                  context.collegeId,

                collegeName: clean(
                  record.collegeName
                ),

                departmentId:
                  clean(
                    record.departmentId
                  ) ||
                  context.departmentId,

                departmentName: clean(
                  record.departmentName
                ),

                branchId:
                  clean(record.branchId) ||
                  context.branchId,

                branchName: clean(
                  record.branchName
                ),

                session: clean(
                  record.session
                ),

                schemeType: clean(
                  record.schemeType
                ),

                schemeValue: clean(
                  record.schemeValue
                ),

                section: clean(
                  record.section
                ),

                defaultRoom: clean(
                  record.room
                )
              };

              const uniqueKey = [
                key,
                lower(item.subjectCode),
                lower(item.subjectName),
                lower(item.section),
                lower(item.schemeValue),
                lower(item.session),
                lower(item.roomNo)
              ].join("||");

              if (dedupe.has(uniqueKey)) {
                return;
              }

              dedupe.add(uniqueKey);

              if (!finalMap[key]) {
                finalMap[key] = [];
              }

              finalMap[key].push(item);

              recordMatched = true;
            }
          );

          if (recordMatched) {
            matchedRecords.push(record);
          }
        }
      );

      /* -----------------------------------------
         4. LOAD TIMETABLE STRUCTURE
         Uses the same timetable_configs structure
         used by AdminTimeTableCreation.
      ----------------------------------------- */

      const configSnap = await getDocs(
        query(
          collection(db, "timetable_configs"),
          where(
            "branchId",
            "==",
            context.branchId
          )
        )
      );

      const configs = configSnap.docs
        .map((document) => ({
          id: document.id,
          ...document.data()
        }))
        .filter(
          (config) =>
            (!config.collegeId ||
              config.collegeId ===
                context.collegeId) &&
            (!config.departmentId ||
              config.departmentId ===
                context.departmentId)
        );

      const usedStructureIds = new Set(
        matchedRecords
          .map((record) =>
            clean(record.structureId)
          )
          .filter(Boolean)
      );

      const relevantConfigs =
        configs.filter(
          (config) =>
            !usedStructureIds.size ||
            usedStructureIds.has(config.id)
        );

      const configSource =
        relevantConfigs.length
          ? relevantConfigs
          : configs;

      const dayList = [];

      configSource.forEach((config) => {
        (config.workingDays || []).forEach(
          (day) => {
            if (
              !dayList.some((item) =>
                same(item, day)
              )
            ) {
              dayList.push(day);
            }
          }
        );
      });

      // Fallback from timetable keys.
      if (!dayList.length) {
        Object.keys(finalMap).forEach((key) => {
          const day = key.split("_")[0];

          if (
            day &&
            !dayList.some((item) =>
              same(item, day)
            )
          ) {
            dayList.push(day);
          }
        });
      }

      if (!dayList.length) {
        dayList.push(...DEFAULT_DAYS);
      }

      const periodMap = new Map();

      configSource.forEach((config) => {
        (config.periods || []).forEach(
          (period, index) => {
            const periodLabel = clean(
              period.period ??
                period.label ??
                period.name ??
                index + 1
            );

            if (!periodLabel) return;

            if (!periodMap.has(periodLabel)) {
              periodMap.set(periodLabel, {
                ...period,
                period: periodLabel
              });
            }
          }
        );
      });

      // Fallback periods from timetable slot keys.
      if (!periodMap.size) {
        Object.keys(finalMap).forEach((key) => {
          const splitIndex =
            key.indexOf("_");

          if (splitIndex === -1) return;

          const periodLabel =
            key.slice(splitIndex + 1);

          if (
            periodLabel &&
            !periodMap.has(periodLabel)
          ) {
            periodMap.set(periodLabel, {
              period: periodLabel,
              from: "",
              to: ""
            });
          }
        });
      }

      const finalPeriods = [
        ...periodMap.values()
      ].sort(
        (a, b) =>
          normalizePeriodNumber(
            a.period
          ) -
          normalizePeriodNumber(b.period)
      );

      setWorkingDays(dayList);
      setPeriods(finalPeriods);
      setTimetableData(finalMap);
      setMatchedTimetableRecords(
        matchedRecords
      );

      await loadAttendanceSummary(
        faculty,
        context
      );

      if (!Object.keys(finalMap).length) {
        showMessage(
          "info",
          `No timetable slots found for ${faculty.name || faculty.facultyCode}.`
        );
      }
    } catch (error) {
      console.error(
        "Load faculty timetable error:",
        error
      );

      setTimetableData({});
      setAttendanceSummary({});

      showMessage(
        "danger",
        error.message ||
          "Error loading faculty timetable."
      );
    } finally {
      setLoadingTimetable(false);
    }
  };

  /* =========================================================
     ATTENDANCE SUMMARY
  ========================================================= */

  const attendanceSubjectBelongsToFaculty = (
    subject,
    faculty
  ) => {
    if (!subject || !faculty) return false;

    if (
      subject.facultyId &&
      subject.facultyId === faculty.id
    ) {
      return true;
    }

    if (
      subject.facultyCode &&
      same(
        subject.facultyCode,
        faculty.facultyCode
      )
    ) {
      return true;
    }

    if (
      subject.facultyName &&
      same(
        subject.facultyName,
        faculty.name
      )
    ) {
      return true;
    }

    return (
      Array.isArray(subject.attendance) &&
      subject.attendance.some(
        (entry) =>
          (entry.markedBy &&
            entry.markedBy === faculty.id) ||
          (entry.markedByFacultyCode &&
            same(
              entry.markedByFacultyCode,
              faculty.facultyCode
            )) ||
          (entry.markedByName &&
            same(
              entry.markedByName,
              faculty.name
            ))
      )
    );
  };

  const loadAttendanceSummary = async (
    faculty,
    forcedContext = null
  ) => {
    if (!faculty || !canView) return;

    const context = {
      collegeId:
        forcedContext?.collegeId ||
        collegeId,

      departmentId:
        forcedContext?.departmentId ||
        departmentId,

      branchId:
        forcedContext?.branchId ||
        branchId
    };

    if (!context.branchId) return;

    if (
      !canAccessCollege(context.collegeId) ||
      !facultyBelongsToCurrentLogin(faculty)
    ) {
      setAttendanceSummary({});
      return;
    }

    try {
      const snap = await getDocs(
        query(
          collection(db, "attendance"),
          where(
            "branchId",
            "==",
            context.branchId
          )
        )
      );

      const summaryMap = {};

      snap.docs.forEach((document) => {
        const data = document.data();

        if (
          data.collegeId &&
          data.collegeId !==
            context.collegeId
        ) {
          return;
        }

        if (
          data.departmentId &&
          data.departmentId !==
            context.departmentId
        ) {
          return;
        }

        const sessions =
          data.sessions || {};

        Object.values(sessions).forEach(
          (session) => {
            const subjects =
              session?.subjects || {};

            Object.values(subjects).forEach(
              (subject) => {
                if (
                  !attendanceSubjectBelongsToFaculty(
                    subject,
                    faculty
                  )
                ) {
                  return;
                }

                const subjectSection =
                  clean(subject.section);

                (subject.attendance || []).forEach(
                  (entry) => {
                    if (
                      entry.date !== selectedDate
                    ) {
                      return;
                    }

                    // If attendance entries themselves store who marked
                    // them, use that as an additional faculty guard.
                    if (
                      entry.markedByFacultyCode &&
                      !same(
                        entry.markedByFacultyCode,
                        faculty.facultyCode
                      )
                    ) {
                      return;
                    }

                    const slot = clean(
                      entry.slot
                    );

                    if (!slot) return;

                    const section =
                      clean(entry.section) ||
                      subjectSection;

                    const sectionKey = `${slot}_${section}`;

                    if (
                      !summaryMap[
                        sectionKey
                      ]
                    ) {
                      summaryMap[
                        sectionKey
                      ] = {
                        present: 0,
                        absent: 0
                      };
                    }

                    if (!summaryMap[slot]) {
                      summaryMap[slot] = {
                        present: 0,
                        absent: 0
                      };
                    }

                    if (
                      same(
                        entry.status,
                        "present"
                      )
                    ) {
                      summaryMap[
                        sectionKey
                      ].present += 1;

                      summaryMap[
                        slot
                      ].present += 1;
                    } else {
                      summaryMap[
                        sectionKey
                      ].absent += 1;

                      summaryMap[
                        slot
                      ].absent += 1;
                    }
                  }
                );
              }
            );
          }
        );
      });

      setAttendanceSummary(summaryMap);
    } catch (error) {
      console.error(
        "Attendance summary error:",
        error
      );

      setAttendanceSummary({});
    }
  };

  /* =========================================================
     DATE / BACKDATE RULE
  ========================================================= */

  useEffect(() => {
    const fetchBackdateRule = async () => {
      if (!branchId) {
        setAllowedBackDays(0);
        return;
      }

      try {
        const snap = await getDocs(
          query(
            collection(
              db,
              "attendance_backdate_rules"
            ),
            where(
              "branchId",
              "==",
              branchId
            )
          )
        );

        const matching =
          snap.docs
            .map((document) => ({
              id: document.id,
              ...document.data()
            }))
            .find(
              (record) =>
                (!record.collegeId ||
                  record.collegeId ===
                    collegeId) &&
                (!record.departmentId ||
                  record.departmentId ===
                    departmentId)
            ) || null;

        setAllowedBackDays(
          Number(
            matching?.allowedDays || 0
          )
        );
      } catch (error) {
        console.error(
          "Backdate rule error:",
          error
        );

        setAllowedBackDays(0);
      }
    };

    fetchBackdateRule();
  }, [
    collegeId,
    departmentId,
    branchId
  ]);

  useEffect(() => {
    if (selectedFaculty && branchId) {
      loadAttendanceSummary(
        selectedFaculty
      );

      setShowAttendance(false);
      setShowSectionSelector(false);
    }
  }, [selectedDate]);

  // Faculty attendance policy for now:
  // attendance can be marked only on the CURRENT calendar day.
  // Yesterday / older dates become read-only automatically.
  // Admin-controlled back attendance will be added separately later.
  const isDateAllowed = (dateValue) => {
    return dateValue === getLocalDateString();
  };

  const isTimeWithinSlot = (
    from,
    to
  ) => {
    const fromMinutes =
      periodToMinutes(from);

    const toMinutes =
      periodToMinutes(to);

    if (
      fromMinutes === null ||
      toMinutes === null
    ) {
      // If structure has no timings, don't block.
      return true;
    }

    const now = new Date();

    const nowMinutes =
      now.getHours() * 60 +
      now.getMinutes();

    return (
      nowMinutes >= fromMinutes &&
      nowMinutes <= toMinutes
    );
  };

  /* =========================================================
     OPEN ATTENDANCE
  ========================================================= */

  const handleOpenAttendance = async (
    day,
    period
  ) => {
    if (!selectedFaculty || !canView) return;

    if (
      !canAccessFaculty(
        selectedFaculty,
        collegeId
      )
    ) {
      showMessage(
        "danger",
        "You cannot access attendance for this faculty."
      );
      return;
    }

    const key = `${day}_${period}`;

    const allSlotData =
      timetableData[key] || [];

    const attendanceClasses =
      allSlotData.filter(
        (item) =>
          item.canTakeAttendance &&
          !item.isLunch
      );

    if (!attendanceClasses.length) {
      showMessage(
        "info",
        "No attendance-enabled class is assigned in this slot."
      );

      return;
    }

    setSelectedSlot(key);

    if (
      attendanceClasses.length > 1
    ) {
      setSlotClasses(
        attendanceClasses
      );

      setShowSectionSelector(true);

      return;
    }

    await loadStudentsForClass(
      attendanceClasses[0],
      key
    );
  };

  /* =========================================================
     STUDENT LOADING
  ========================================================= */

  const subjectMatchesClass = (
    subject,
    cls
  ) => {
    if (!subject) return false;

    if (
      cls.subjectCode &&
      (same(
        subject.subjectCode,
        cls.subjectCode
      ) ||
        same(
          subject.code,
          cls.subjectCode
        ))
    ) {
      return true;
    }

    if (
      cls.subjectName &&
      (same(
        subject.subjectName,
        cls.subjectName
      ) ||
        same(
          subject.name,
          cls.subjectName
        ))
    ) {
      return true;
    }

    return false;
  };

  const loadStudentsForClass = async (
    cls,
    key
  ) => {
    if (!canView) {
      showMessage(
        "warning",
        "You do not have View permission."
      );
      return;
    }

    const classCollegeId =
      cls?.collegeId || collegeId;

    if (
      !canAccessCollege(classCollegeId) ||
      !facultyBelongsToCurrentLogin(
        selectedFaculty
      )
    ) {
      showMessage(
        "danger",
        "You cannot access this class attendance."
      );
      return;
    }

    try {
      setAttendanceLoading(true);

      setSelectedClass(cls);
      setShowAttendance(true);
      setAttendanceSearch("");
      setAttendanceStudents([]);

      const classDepartmentId =
        cls.departmentId ||
        departmentId;

      const classBranchId =
        cls.branchId || branchId;

      const classSession =
        clean(cls.session);

      const classSchemeType =
        clean(cls.schemeType);

      const classSchemeValue =
        clean(cls.schemeValue);

      const classSection =
        clean(cls.section);

      /* -----------------------------------------
         1. STUDENT SUBJECT MAPPING
      ----------------------------------------- */

      const mappingSnap = await getDocs(
        query(
          collection(
            db,
            "student_subject_mapping"
          ),
          where(
            "branchId",
            "==",
            classBranchId
          )
        )
      );

      const matchingMappings =
        mappingSnap.docs
          .map((document) => ({
            id: document.id,
            ...document.data()
          }))
          .filter((mapping) => {
            if (
              mapping.collegeId &&
              mapping.collegeId !==
                classCollegeId
            ) {
              return false;
            }

            if (
              mapping.departmentId &&
              mapping.departmentId !==
                classDepartmentId
            ) {
              return false;
            }

            if (
              classSession &&
              mapping.session &&
              !same(
                mapping.session,
                classSession
              )
            ) {
              return false;
            }

            if (
              classSchemeType &&
              mapping.schemeType &&
              !same(
                mapping.schemeType,
                classSchemeType
              )
            ) {
              return false;
            }

            if (
              classSchemeValue &&
              mapping.schemeValue &&
              !same(
                mapping.schemeValue,
                classSchemeValue
              )
            ) {
              return false;
            }

            if (
              classSection &&
              mapping.section &&
              !same(
                mapping.section,
                classSection
              )
            ) {
              return false;
            }

            return true;
          });

      const mappedStudents = new Map();

      matchingMappings.forEach(
        (mapping) => {
          const mappingSubjects =
            Array.isArray(
              mapping.subjects
            )
              ? mapping.subjects
              : [];

          const mappingHasSubject =
            !cls.subjectCode ||
            mappingSubjects.some(
              (subject) =>
                subjectMatchesClass(
                  subject,
                  cls
                )
            );

          (mapping.students || []).forEach(
            (student) => {
              const studentSubjects =
                Array.isArray(
                  student.subjects
                )
                  ? student.subjects
                  : mappingSubjects;

              const studentHasSubject =
                !cls.subjectCode ||
                studentSubjects.some(
                  (subject) =>
                    subjectMatchesClass(
                      subject,
                      cls
                    )
                );

              // Special faculty activities (MMM, etc.) may not be
              // in subject mapping. For them, class/section match is enough.
              const specialAllowed =
                cls.isSpecial &&
                !cls.isLunch;

              if (
                !mappingHasSubject &&
                !studentHasSubject &&
                !specialAllowed
              ) {
                return;
              }

              const studentId =
                clean(student.studentId) ||
                clean(student.uid) ||
                clean(student.id);

              if (!studentId) return;

              if (
                !mappedStudents.has(
                  studentId
                )
              ) {
                mappedStudents.set(
                  studentId,
                  {
                    studentId,
                    studentName:
                      clean(
                        student.studentName
                      ) ||
                      clean(student.name),

                    section:
                      clean(student.section) ||
                      classSection,

                    present: true
                  }
                );
              }
            }
          );
        }
      );

      /* -----------------------------------------
         2. USER MASTER
         Query by branch only, then client filter.
         This supports mappings storing either user
         document ID or Firebase uid.
      ----------------------------------------- */

      const userSnap = await getDocs(
        query(
          collection(db, "users"),
          where(
            "branchId",
            "==",
            classBranchId
          )
        )
      );

      const users = userSnap.docs
        .map((document) => ({
          documentId: document.id,
          ...document.data()
        }))
        .filter((user) => {
          const studentRole =
            hasAnyRole(user, [
              "student"
            ]) ||
            normalizeRole(user.role) ===
              "student";

          if (!studentRole) {
            return false;
          }

          if (
            user.status &&
            !same(
              user.status,
              "active"
            )
          ) {
            return false;
          }

          if (
            user.collegeId &&
            user.collegeId !==
              classCollegeId
          ) {
            return false;
          }

          if (
            user.departmentId &&
            user.departmentId !==
              classDepartmentId
          ) {
            return false;
          }

          if (
            classSession &&
            user.session &&
            !same(
              user.session,
              classSession
            )
          ) {
            return false;
          }

          if (
            classSchemeValue &&
            user.semesterOrYear &&
            !same(
              user.semesterOrYear,
              classSchemeValue
            )
          ) {
            return false;
          }

          if (
            classSection &&
            user.section &&
            !same(
              user.section,
              classSection
            )
          ) {
            return false;
          }

          return true;
        });

      const userMap = new Map();

      users.forEach((user) => {
        userMap.set(
          user.documentId,
          user
        );

        if (user.uid) {
          userMap.set(user.uid, user);
        }
      });

      /* -----------------------------------------
         3. BUILD FINAL STUDENT LIST

         If student_subject_mapping is not yet created,
         fallback to active users in same class/section.
      ----------------------------------------- */

      let baseStudents = [];

      if (mappedStudents.size) {
        baseStudents = [
          ...mappedStudents.values()
        ].map((student) => {
          const user =
            userMap.get(
              student.studentId
            ) || {};

          return {
            ...student,

            studentName:
              clean(user.name) ||
              student.studentName ||
              "-",

            rollNumber:
              clean(user.rollNumber),

            registrationNumber:
              clean(
                user.registrationCode ||
                  user.registrationNumber
              ),

            semesterOrYear:
              clean(
                user.semesterOrYear
              ) ||
              classSchemeValue,

            session:
              clean(user.session) ||
              classSession,

            section:
              clean(user.section) ||
              student.section ||
              classSection,

            email: clean(user.email)
          };
        });
      } else {
        baseStudents = users.map(
          (user) => ({
            studentId:
              clean(user.uid) ||
              user.documentId,

            studentName:
              clean(user.name) || "-",

            rollNumber:
              clean(user.rollNumber),

            registrationNumber:
              clean(
                user.registrationCode ||
                  user.registrationNumber
              ),

            semesterOrYear:
              clean(
                user.semesterOrYear
              ) ||
              classSchemeValue,

            session:
              clean(user.session) ||
              classSession,

            section:
              clean(user.section) ||
              classSection,

            email: clean(user.email),

            present: true
          })
        );
      }

      // Dedupe.
      const studentDedup = new Map();

      baseStudents.forEach((student) => {
        const key =
          clean(student.studentId) ||
          clean(student.registrationNumber) ||
          clean(student.rollNumber);

        if (!key) return;

        if (!studentDedup.has(key)) {
          studentDedup.set(
            key,
            student
          );
        }
      });

      baseStudents = [
        ...studentDedup.values()
      ].sort((a, b) => {
        const rollCompare =
          clean(
            a.rollNumber
          ).localeCompare(
            clean(b.rollNumber),
            undefined,
            {
              numeric: true
            }
          );

        if (rollCompare !== 0) {
          return rollCompare;
        }

        return clean(
          a.studentName
        ).localeCompare(
          clean(b.studentName)
        );
      });

      /* -----------------------------------------
         4. LOAD EXISTING ATTENDANCE
      ----------------------------------------- */

      const attendanceSnap =
        await getDocs(
          query(
            collection(db, "attendance"),
            where(
              "branchId",
              "==",
              classBranchId
            )
          )
        );

      const attendanceDocMap =
        new Map();

      attendanceSnap.docs.forEach(
        (document) => {
          const data = document.data();

          const keys = [
            document.id,
            clean(data.studentId),
            clean(data.rollNumber),
            clean(
              data.registrationNumber
            )
          ].filter(Boolean);

          keys.forEach((value) => {
            attendanceDocMap.set(
              value,
              data
            );
          });
        }
      );

      const subjectCode =
        clean(cls.subjectCode) ||
        safeSubjectKey(
          cls.specialType ||
            cls.subjectName ||
            cls.rawText
        );

      const finalStudents =
        baseStudents.map((student) => {
          const attendanceData =
            attendanceDocMap.get(
              student.rollNumber
            ) ||
            attendanceDocMap.get(
              student.registrationNumber
            ) ||
            attendanceDocMap.get(
              student.studentId
            ) ||
            null;

          let present = true;
          let previouslySaved = false;

          if (attendanceData) {
            const sessionCandidates =
              uniqueStrings([
                classSession,
                student.session
              ]);

            for (const sessionKey of sessionCandidates) {
              const sessionObj =
                attendanceData.sessions?.[
                  sessionKey
                ];

              if (!sessionObj) continue;

              let subject =
                sessionObj.subjects?.[
                  subjectCode
                ];

              // Legacy fallback by subject name.
              if (!subject) {
                subject =
                  Object.values(
                    sessionObj.subjects || {}
                  ).find(
                    (candidate) =>
                      same(
                        candidate?.subjectName,
                        cls.subjectName
                      )
                  );
              }

              if (!subject) continue;

              const entry =
                (
                  subject.attendance || []
                ).find(
                  (attendance) =>
                    attendance.date ===
                      selectedDate &&
                    attendance.slot ===
                      key &&
                    same(
                      attendance.section ||
                        subject.section,
                      classSection
                    )
                );

              if (entry) {
                present = same(
                  entry.status,
                  "present"
                );

                previouslySaved = true;
                break;
              }
            }
          }

          return {
            ...student,
            present,
            previouslySaved
          };
        });

      setAttendanceStudents(
        finalStudents
      );

      if (!finalStudents.length) {
        showMessage(
          "warning",
          `No students found for ${
            classSection
              ? `Section ${classSection}`
              : "this class"
          }.`
        );
      }
    } catch (error) {
      console.error(
        "Load attendance students error:",
        error
      );

      showMessage(
        "danger",
        error.message ||
          "Error fetching students."
      );

      setAttendanceStudents([]);
    } finally {
      setAttendanceLoading(false);
    }
  };

  /* =========================================================
     ATTENDANCE CONTROLS
  ========================================================= */

  const filteredAttendanceStudents =
    useMemo(() => {
      const term = lower(
        attendanceSearch
      );

      if (!term) {
        return attendanceStudents.map(
          (student, originalIndex) => ({
            ...student,
            originalIndex
          })
        );
      }

      return attendanceStudents
        .map(
          (
            student,
            originalIndex
          ) => ({
            ...student,
            originalIndex
          })
        )
        .filter((student) =>
          [
            student.studentName,
            student.rollNumber,
            student.registrationNumber,
            student.email
          ]
            .join(" ")
            .toLowerCase()
            .includes(term)
        );
    }, [
      attendanceStudents,
      attendanceSearch
    ]);

  const toggleAttendance = (
    originalIndex
  ) => {
    const student =
      attendanceStudents[originalIndex];

    if (
      !student ||
      !canMarkAttendance(
        selectedFaculty,
        student
      )
    ) {
      showMessage(
        "warning",
        student?.previouslySaved
          ? "Edit permission is required to change previously saved attendance."
          : "Add permission is required to mark new attendance."
      );
      return;
    }

    setAttendanceStudents((prev) =>
      prev.map((item, index) =>
        index === originalIndex
          ? {
              ...item,
              present: !item.present
            }
          : item
      )
    );
  };

  const markAllAttendance = (
    present
  ) => {
    if (!isDateAllowed(selectedDate)) {
      showMessage(
        "warning",
        "Previous-date attendance is read-only."
      );
      return;
    }

    let changed = 0;

    setAttendanceStudents((prev) =>
      prev.map((student) => {
        if (
          canMarkAttendance(
            selectedFaculty,
            student
          )
        ) {
          changed += 1;

          return {
            ...student,
            present
          };
        }

        return student;
      })
    );

    if (!changed) {
      showMessage(
        "warning",
        "You do not have Add/Edit permission for these attendance records."
      );
    }
  };

  const totalPresent =
    attendanceStudents.filter(
      (student) => student.present
    ).length;

  const totalAbsent =
    attendanceStudents.length -
    totalPresent;

  /* =========================================================
     ATTENDANCE EXPORT
     Exports the currently loaded class attendance.
  ========================================================= */

  const getAttendanceExportMeta = () => {
    const cls = selectedClass || {};

    const collegeName =
      clean(cls.collegeName) ||
      colleges.find(
        (college) =>
          college.id ===
          (cls.collegeId || collegeId)
      )?.name ||
      "-";

    const departmentName =
      clean(cls.departmentName) ||
      allDepartments.find(
        (department) =>
          department.id ===
          (cls.departmentId || departmentId)
      )?.name ||
      "-";

    const branchName =
      clean(cls.branchName) ||
      allBranches.find(
        (branch) =>
          branch.id ===
          (cls.branchId || branchId)
      )?.name ||
      "-";

    return {
      collegeName,
      departmentName,
      branchName,

      facultyName:
        clean(selectedFaculty?.name) || "-",

      facultyCode:
        clean(selectedFaculty?.facultyCode) || "-",

      subjectName:
        clean(cls.subjectName) ||
        clean(cls.rawText) ||
        "-",

      subjectCode:
        clean(cls.subjectCode) || "-",

      session:
        clean(cls.session) || "-",

      schemeType:
        clean(cls.schemeType) || "Semester",

      schemeValue:
        clean(cls.schemeValue) || "-",

      section:
        clean(cls.section) || "-",

      roomNo:
        clean(cls.roomNo) || "-",

      date:
        selectedDateFormatted || "-",

      slot:
        clean(selectedSlot) || "-"
    };
  };

  const exportAttendanceExcel = () => {
    if (!canExport) {
      showMessage(
        "warning",
        "You do not have Export permission."
      );
      return;
    }

    if (
      !selectedClass ||
      !attendanceStudents.length
    ) {
      showMessage(
        "warning",
        "No attendance records are available to export."
      );
      return;
    }

    const meta =
      getAttendanceExportMeta();

    const sheetRows = [
      ["FACULTY ATTENDANCE REPORT"],
      [],
      ["College", meta.collegeName],
      ["Department", meta.departmentName],
      ["Branch", meta.branchName],
      ["Faculty", meta.facultyName],
      ["Faculty Code", meta.facultyCode],
      ["Subject", meta.subjectName],
      ["Subject Code", meta.subjectCode],
      ["Session", meta.session],
      [
        meta.schemeType === "year"
          ? "Year"
          : "Semester",
        meta.schemeValue
      ],
      ["Section", meta.section],
      ["Room", meta.roomNo],
      ["Date", meta.date],
      ["Slot", meta.slot],
      [],
      [
        "S.No.",
        "Registration Number",
        "Roll Number",
        "Student Name",
        "Email",
        "Semester / Year",
        "Session",
        "Section",
        "Attendance Status",
        "Previously Saved"
      ]
    ];

    attendanceStudents.forEach(
      (student, index) => {
        sheetRows.push([
          index + 1,
          student.registrationNumber || "",
          student.rollNumber || "",
          student.studentName || "",
          student.email || "",
          student.semesterOrYear || "",
          student.session || "",
          student.section || meta.section,
          student.present
            ? "Present"
            : "Absent",
          student.previouslySaved
            ? "Yes"
            : "No"
        ]);
      }
    );

    sheetRows.push([]);
    sheetRows.push([
      "Summary",
      "",
      "",
      "",
      "",
      "",
      "",
      "",
      `Present: ${totalPresent}`,
      `Absent: ${totalAbsent}`
    ]);

    const ws =
      XLSX.utils.aoa_to_sheet(sheetRows);

    ws["!cols"] = [
      { wch: 8 },
      { wch: 24 },
      { wch: 18 },
      { wch: 28 },
      { wch: 30 },
      { wch: 18 },
      { wch: 16 },
      { wch: 12 },
      { wch: 18 },
      { wch: 18 }
    ];

    const wb =
      XLSX.utils.book_new();

    XLSX.utils.book_append_sheet(
      wb,
      ws,
      "Attendance"
    );

    XLSX.writeFile(
      wb,
      `${safeFileName(
        `${meta.subjectCode}_${meta.section}_${selectedDate}`
      )}_Attendance.xlsx`
    );
  };

  const exportAttendancePDF = () => {
    if (!canDownload) {
      showMessage(
        "warning",
        "You do not have Download permission."
      );
      return;
    }

    if (
      !selectedClass ||
      !attendanceStudents.length
    ) {
      showMessage(
        "warning",
        "No attendance records are available to export."
      );
      return;
    }

    const meta =
      getAttendanceExportMeta();

    const pdf = new jsPDF({
      orientation: "landscape",
      unit: "mm",
      format: "a4"
    });

    const pageWidth =
      pdf.internal.pageSize.getWidth();

    pdf.setFont("helvetica", "bold");
    pdf.setFontSize(15);

    pdf.text(
      "FACULTY ATTENDANCE REPORT",
      pageWidth / 2,
      13,
      {
        align: "center"
      }
    );

    pdf.setFontSize(10);

    if (
      meta.collegeName &&
      meta.collegeName !== "-"
    ) {
      pdf.text(
        meta.collegeName,
        pageWidth / 2,
        20,
        {
          align: "center"
        }
      );
    }

    pdf.setFont(
      "helvetica",
      "normal"
    );

    const metaBody = [
      [
        "Faculty",
        `${meta.facultyName} (${meta.facultyCode})`,
        "Date",
        meta.date
      ],
      [
        "Subject",
        `${meta.subjectName} (${meta.subjectCode})`,
        "Slot",
        meta.slot
      ],
      [
        "Department / Branch",
        `${meta.departmentName} / ${meta.branchName}`,
        "Section",
        meta.section
      ],
      [
        "Session",
        meta.session,
        meta.schemeType === "year"
          ? "Year"
          : "Semester",
        meta.schemeValue
      ],
      [
        "Room",
        meta.roomNo,
        "Summary",
        `Present: ${totalPresent} | Absent: ${totalAbsent}`
      ]
    ];

    autoTable(pdf, {
      startY: 25,
      body: metaBody,
      theme: "grid",
      margin: {
        left: 10,
        right: 10
      },
      styles: {
        fontSize: 8.5,
        cellPadding: 2
      },
      columnStyles: {
        0: {
          fontStyle: "bold",
          cellWidth: 30
        },
        2: {
          fontStyle: "bold",
          cellWidth: 25
        }
      }
    });

    const studentRows =
      attendanceStudents.map(
        (student, index) => [
          index + 1,
          student.registrationNumber || "-",
          student.rollNumber || "-",
          student.studentName || "-",
          student.email || "-",
          student.semesterOrYear || "-",
          student.session || meta.session,
          student.section || meta.section,
          student.present
            ? "Present"
            : "Absent"
        ]
      );

    autoTable(pdf, {
      startY:
        pdf.lastAutoTable.finalY + 5,

      head: [
        [
          "S.No.",
          "Registration",
          "Roll No.",
          "Student Name",
          "Email",
          "Sem/Year",
          "Session",
          "Section",
          "Status"
        ]
      ],

      body: studentRows,

      theme: "grid",

      margin: {
        left: 10,
        right: 10
      },

      styles: {
        fontSize: 7.5,
        cellPadding: 1.8,
        overflow: "linebreak"
      },

      headStyles: {
        fontStyle: "bold"
      },

      columnStyles: {
        0: {
          cellWidth: 12,
          halign: "center"
        },
        1: {
          cellWidth: 28
        },
        2: {
          cellWidth: 22
        },
        3: {
          cellWidth: 42
        },
        4: {
          cellWidth: 48
        },
        5: {
          cellWidth: 20,
          halign: "center"
        },
        6: {
          cellWidth: 24,
          halign: "center"
        },
        7: {
          cellWidth: 18,
          halign: "center"
        },
        8: {
          cellWidth: 22,
          halign: "center"
        }
      }
    });

    pdf.setFontSize(7.5);
    pdf.setTextColor(100);

    pdf.text(
      `Generated on ${new Date().toLocaleString()}`,
      10,
      pdf.internal.pageSize.getHeight() -
        6
    );

    pdf.save(
      `${safeFileName(
        `${meta.subjectCode}_${meta.section}_${selectedDate}`
      )}_Attendance.pdf`
    );
  };

  /* =========================================================
     SAVE ATTENDANCE
  ========================================================= */

  const handleSaveAttendance =
    async () => {
      if (
        !canAccessFaculty(
          selectedFaculty,
          selectedClass?.collegeId || collegeId
        )
      ) {
        showMessage(
          "danger",
          "You are not authorized to manage attendance for this faculty."
        );

        return;
      }

      if (!isDateAllowed(selectedDate)) {
        showMessage(
          "warning",
          "Previous-date attendance is read-only."
        );
        return;
      }

      if (
        !selectedClass ||
        !selectedSlot
      ) {
        showMessage(
          "warning",
          "Class information is missing."
        );

        return;
      }

      if (!attendanceStudents.length) {
        showMessage(
          "warning",
          "No students are loaded."
        );

        return;
      }

      const editableStudents =
        attendanceStudents.filter((student) =>
          canMarkAttendance(
            selectedFaculty,
            student
          )
        );

      if (!editableStudents.length) {
        showMessage(
          "warning",
          "No attendance rows are editable with your current Add/Edit permissions."
        );
        return;
      }

      try {
        setAttendanceSaving(true);

        const cls = selectedClass;

        const subjectCode =
          clean(cls.subjectCode) ||
          safeSubjectKey(
            cls.specialType ||
              cls.subjectName ||
              cls.rawText
          );

        const subjectName =
          clean(cls.subjectName) ||
          clean(cls.rawText) ||
          subjectCode;

        const now = new Date();

        const classSession =
          clean(cls.session) ||
          attendanceStudents[0]
            ?.session ||
          "";

        const classSection =
          clean(cls.section);

        await Promise.all(
          editableStudents.map(
            async (student) => {
              const docId =
                clean(
                  student.rollNumber
                ) ||
                clean(
                  student.registrationNumber
                ) ||
                clean(
                  student.studentId
                );

              if (!docId) return;

              const attendanceRef = doc(
                db,
                "attendance",
                docId
              );

              const snap =
                await getDoc(
                  attendanceRef
                );

              const existingData =
                snap.exists()
                  ? snap.data()
                  : {};

              // Deep-copy attendance object so React / Firestore data
              // isn't mutated unexpectedly.
              const sessions =
                JSON.parse(
                  JSON.stringify(
                    existingData.sessions ||
                      {}
                  )
                );

              const sessionObj =
                sessions[
                  classSession
                ] || {
                  subjects: {}
                };

              if (!sessionObj.subjects) {
                sessionObj.subjects = {};
              }

              const subject =
                sessionObj.subjects[
                  subjectCode
                ] || {
                  subjectName,
                  subjectCode,

                  facultyId:
                    selectedFaculty.id,

                  facultyCode:
                    selectedFaculty.facultyCode,

                  facultyName:
                    selectedFaculty.name,

                  collegeId:
                    cls.collegeId ||
                    collegeId,

                  departmentId:
                    cls.departmentId ||
                    departmentId,

                  branchId:
                    cls.branchId ||
                    branchId,

                  session:
                    classSession,

                  schemeType:
                    clean(
                      cls.schemeType
                    ),

                  schemeValue:
                    clean(
                      cls.schemeValue
                    ),

                  section:
                    classSection,

                  timetableId:
                    clean(
                      cls.timetableId
                    ),

                  attendance: []
                };

              subject.subjectName =
                subjectName;

              subject.subjectCode =
                subjectCode;

              subject.facultyId =
                selectedFaculty.id;

              subject.facultyCode =
                selectedFaculty.facultyCode;

              subject.facultyName =
                selectedFaculty.name;

              subject.section =
                classSection;

              subject.schemeType =
                clean(cls.schemeType);

              subject.schemeValue =
                clean(cls.schemeValue);

              subject.timetableId =
                clean(cls.timetableId);

              if (
                !Array.isArray(
                  subject.attendance
                )
              ) {
                subject.attendance = [];
              }

              const newEntry = {
                date: selectedDate,
                slot: selectedSlot,
                section:
                  classSection,

                status:
                  student.present
                    ? "present"
                    : "absent",

                markedBy:
                  selectedFaculty.id,

                markedByFacultyCode:
                  selectedFaculty.facultyCode,

                markedByName:
                  selectedFaculty.name,

                markedAt:
                  now.toISOString(),

                time:
                  now.toLocaleTimeString(),

                timetableId:
                  clean(
                    cls.timetableId
                  ),

                subjectCode,
                subjectName
              };

              const existingIndex =
                subject.attendance.findIndex(
                  (entry) =>
                    entry.date ===
                      selectedDate &&
                    entry.slot ===
                      selectedSlot &&
                    same(
                      entry.section,
                      classSection
                    )
                );

              if (
                existingIndex >= 0
              ) {
                subject.attendance[
                  existingIndex
                ] = newEntry;
              } else {
                subject.attendance.push(
                  newEntry
                );
              }

              // Recalculate counts from source entries.
              subject.totalClasses =
                subject.attendance.length;

              subject.present =
                subject.attendance.filter(
                  (entry) =>
                    same(
                      entry.status,
                      "present"
                    )
                ).length;

              subject.absent =
                subject.attendance.filter(
                  (entry) =>
                    !same(
                      entry.status,
                      "present"
                    )
                ).length;

              sessionObj.subjects[
                subjectCode
              ] = subject;

              sessions[classSession] =
                sessionObj;

              const payload = {
                studentId:
                  student.studentId ||
                  existingData.studentId ||
                  "",

                rollNumber:
                  student.rollNumber ||
                  existingData.rollNumber ||
                  "",

                registrationNumber:
                  student.registrationNumber ||
                  existingData.registrationNumber ||
                  "",

                studentName:
                  student.studentName ||
                  existingData.studentName ||
                  "",

                collegeId:
                  cls.collegeId ||
                  collegeId,

                departmentId:
                  cls.departmentId ||
                  departmentId,

                branchId:
                  cls.branchId ||
                  branchId,

                sessions,

                updatedAt:
                  serverTimestamp()
              };

              if (snap.exists()) {
                await updateDoc(
                  attendanceRef,
                  payload
                );
              } else {
                await setDoc(
                  attendanceRef,
                  {
                    ...payload,
                    createdAt:
                      serverTimestamp()
                  }
                );
              }
            }
          )
        );

        const savedPresent =
          editableStudents.filter(
            (student) => student.present
          ).length;

        const savedAbsent =
          editableStudents.length -
          savedPresent;

        showMessage(
          "success",
          `Attendance saved for ${editableStudents.length} student(s): ${savedPresent} Present, ${savedAbsent} Absent.`
        );

        setShowAttendance(false);

        await loadAttendanceSummary(
          selectedFaculty
        );
      } catch (error) {
        console.error(
          "Save attendance error:",
          error
        );

        showMessage(
          "danger",
          error.message ||
            "Error saving attendance."
        );
      } finally {
        setAttendanceSaving(false);
      }
    };

  /* =========================================================
     FACULTY CONTEXT SWITCH
  ========================================================= */

  const handleFacultyContextChange =
    async (value) => {
      setSelectedContextKey(value);

      const context =
        facultyContexts.find(
          (item) =>
            item.key === value
        );

      if (
        !context ||
        !selectedFaculty
      ) {
        return;
      }

      if (
        !canAccessCollege(
          context.collegeId
        )
      ) {
        showMessage(
          "danger",
          "You cannot switch to another college context."
        );
        return;
      }

      applyAcademicContext(context);

      await handleShowTimetable(
        selectedFaculty,
        context
      );
    };

  /* =========================================================
     TIMETABLE VIEW HELPERS
  ========================================================= */

  const selectedDayName =
    getDayName(selectedDate);

  const selectedDateFormatted =
    getDisplayDate(selectedDate);

  const actualTodayDate =
    getLocalDateString();

  const displayedDays =
    workingDays.filter(
      (day) =>
        showFullTimetable ||
        same(
          day,
          selectedDayName
        )
    );

  const getCombinedSummary = (
    slotKey,
    items = []
  ) => {
    const summary = {
      present: 0,
      absent: 0
    };

    items.forEach((item) => {
      const sectionSummary =
        attendanceSummary[
          `${slotKey}_${item.section}`
        ];

      if (sectionSummary) {
        summary.present +=
          sectionSummary.present || 0;

        summary.absent +=
          sectionSummary.absent || 0;
      }
    });

    return summary;
  };

  const getCellCanClick = (
    day,
    period,
    slotItems
  ) => {
    if (
      !selectedFaculty ||
      !canView
    ) {
      return false;
    }

    const attendanceItems =
      (slotItems || []).filter(
        (item) =>
          item.canTakeAttendance &&
          !item.isLunch
      );

    if (!attendanceItems.length) {
      return false;
    }

    if (
      !canAccessFaculty(
        selectedFaculty,
        attendanceItems[0]?.collegeId ||
          collegeId
      )
    ) {
      return false;
    }

    // View permission can open historical attendance.
    // Add/Edit permissions decide whether rows are editable.
    return true;
  };

  const getCellTitle = (
    day,
    period,
    canClick,
    slotItems
  ) => {
    if (
      !(slotItems || []).some(
        (item) =>
          item.canTakeAttendance &&
          !item.isLunch
      )
    ) {
      return "No attendance-enabled class in this slot.";
    }

    if (!canClick) {
      return "Attendance unavailable.";
    }

    if (selectedDate !== actualTodayDate) {
      return "Click to view attendance. Previous dates are read-only.";
    }

    if (!same(day, getDayName(actualTodayDate))) {
      return "Click to view attendance for this timetable slot.";
    }

    if (!canMarkAttendance(selectedFaculty)) {
      return "Click to view attendance. Your current permissions are read-only.";
    }

    return "Click to mark / update attendance for today's class.";
  };

  /* =========================================================
     BODY SCROLL
  ========================================================= */

  useEffect(() => {
    const modalOpen =
      showAttendance ||
      showSectionSelector;

    document.body.style.overflow =
      modalOpen ? "hidden" : "";

    return () => {
      document.body.style.overflow =
        "";
    };
  }, [
    showAttendance,
    showSectionSelector
  ]);

  /* =========================================================
     LOADING
  ========================================================= */

  if (!authReady || permissionLoading) {
    return (
      <div
        className="d-flex justify-content-center align-items-center"
        style={{
          height: "80vh"
        }}
      >
        <h5>Loading user data...</h5>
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
              Faculty Timetable & Attendance
            </li>
          </ol>
        </div>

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

  /* =========================================================
     UI
  ========================================================= */

  return (
    <div className="container-fluid">
      <style>{`
        .faculty-timetable-role {
          border-left: 4px solid #6f1496;
          background: #faf7fc;
          padding: 10px 12px;
          margin-bottom: 15px;
        }

        .faculty-manager-card,
        .faculty-selector-card {
          height: 376px;
          width: 100%;
        }

        .faculty-manager-card .card-body,
        .faculty-selector-card .card-body {
          min-height: 0;
        }

        .faculty-selector-card .card-body {
          display: flex;
          flex-direction: column;
        }

        .faculty-card-list {
          flex: 1 1 auto;
          min-height: 0;
          overflow-y: auto;
          max-height: none;
        }

        .faculty-mini-card {
          border: 1px solid #dfe3ea;
          background: #fff;
          padding: 10px;
          margin-bottom: 8px;
        }

        .faculty-mini-card.active {
          border-color: #6f1496;
          box-shadow: inset 3px 0 0 #6f1496;
        }

        .faculty-timetable-table th,
        .faculty-timetable-table td {
          vertical-align: top;
          min-width: 165px;
        }

        .faculty-timetable-table th:first-child,
        .faculty-timetable-table td:first-child {
          min-width: 105px;
          position: sticky;
          left: 0;
          background: #fff;
          z-index: 2;
        }

        .faculty-slot-class {
          border: 1px solid #e0e4eb;
          background: #fff;
          padding: 7px;
          margin-bottom: 6px;
          text-align: left;
        }

        .faculty-slot-class:last-child {
          margin-bottom: 0;
        }

        .faculty-slot-lunch {
          background: #fff7df;
          border-color: #efd687;
          text-align: center;
          font-weight: 700;
        }

        .faculty-slot-subject {
          font-size: 12px;
          font-weight: 700;
          line-height: 1.25;
        }

        .faculty-slot-meta {
          font-size: 10px;
          color: #6c757d;
          line-height: 1.35;
          margin-top: 3px;
        }

        .faculty-slot-room {
          display: inline-block;
          margin-top: 4px;
          font-size: 10px;
          padding: 2px 5px;
          background: #f1f3f6;
          border: 1px solid #dde2e8;
        }

        .attendance-clickable {
          cursor: pointer;
        }

        .attendance-disabled {
          cursor: not-allowed;
          opacity: .72;
        }

        .attendance-search {
          max-width: 390px;
        }

        .attendance-student-table th,
        .attendance-student-table td {
          vertical-align: middle;
        }

        .status-toggle-btn {
          min-width: 88px;
        }

        .faculty-context-card {
          border: 1px solid #e2e6ec;
          background: #fff;
          padding: 12px;
        }

        .faculty-modal-shell {
          position: fixed;
          inset: 0;
          padding: 10px;
          overflow: hidden;
        }

        .faculty-modal-shell .modal-dialog {
          height: calc(100dvh - 20px);
          max-height: calc(100dvh - 20px);
          margin: 0 auto;
          display: flex;
          align-items: stretch;
        }

        .faculty-modal-shell .modal-content {
          height: 100%;
          max-height: 100%;
          display: flex;
          flex-direction: column;
          overflow: hidden;
        }

        .faculty-modal-shell .modal-header,
        .faculty-modal-shell .modal-footer {
          flex: 0 0 auto;
        }

        .faculty-modal-shell .modal-body {
          flex: 1 1 auto;
          min-height: 0;
          overflow-y: auto !important;
          overflow-x: auto;
          -webkit-overflow-scrolling: touch;
          max-height: none !important;
        }

        .faculty-modal-shell .modal-footer {
          background: #fff;
          flex-wrap: wrap;
          padding-bottom: max(.75rem, env(safe-area-inset-bottom));
        }

        .attendance-student-table {
          min-width: 980px;
        }

        @media (max-width: 767px) {
          .faculty-manager-card,
          .faculty-selector-card {
            height: auto;
          }

          .faculty-card-list {
            max-height: 320px;
          }

          .faculty-timetable-table th,
          .faculty-timetable-table td {
            min-width: 150px;
          }
        }
      `}</style>

      {/* ================= PAGE HEADER ================= */}

      <div className="page-header">
        <ol className="breadcrumb">
          <li className="breadcrumb-item">
            Faculty
          </li>

          <li className="breadcrumb-item active">
            Faculty Timetable & Attendance
          </li>
        </ol>
      </div>

      <div className="content-wrapper">
        <div className="row gutters">
          <div className="col-xl-12 col-lg-12 col-md-12 col-sm-12">
            {message.text && (
              <div
                className={`alert alert-${message.type} py-2`}
              >
                {message.text}
              </div>
            )}

            {scopeError && (
              <div className="alert alert-danger py-2">
                {scopeError}
              </div>
            )}

            {/* ================= ROLE BANNER ================= */}

            <div className="faculty-timetable-role">
              <strong>
                {isSuperAdmin
                  ? "Super Admin View"
                  : isFacultyView
                    ? "Faculty View"
                    : `${activeRole || "Staff"} View`}
              </strong>

              <div className="small text-muted mt-1">
                {isAdminView
                  ? isSuperAdmin
                    ? "Select any college, academic context and faculty member to view the faculty's complete timetable and attendance."
                    : "College is locked to your ERP profile. Select Department, Branch and Faculty within your college."
                  : `Showing timetable only for ${
                      selectedFaculty?.name ||
                      userProfile?.name ||
                      "the logged-in faculty"
                    }${
                      selectedFaculty?.facultyCode
                        ? ` (${selectedFaculty.facultyCode})`
                        : ""
                    }.`}
              </div>
            </div>

            {/* =================================================
                ADMIN CONTROLS
            ================================================= */}

            {isAdminView ? (
              <div className="row gutters">
                <div className="col-xl-4 col-lg-4 col-md-5 col-sm-12">
                  <div className="card faculty-manager-card">
                    <div className="card-header">
                      <div className="card-title">
                        <u>
                          Faculty Timetable Manager
                        </u>
                      </div>
                    </div>

                    <div className="card-body">
                      <div className="form-group">
                        <label className="small font-weight-bold">
                          College
                        </label>

                        {isSuperAdmin ? (
                          <select
                            className="form-control"
                            value={collegeId}
                            onChange={(event) =>
                              handleCollegeChange(
                                event.target.value
                              )
                            }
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
                            className="form-control"
                            value={
                              colleges.find(
                                (college) =>
                                  college.id ===
                                  collegeId
                              )?.name ||
                              userProfile?.collegeName ||
                              "-"
                            }
                            readOnly
                          />
                        )}
                      </div>

                      <div className="form-group">
                        <label className="small font-weight-bold">
                          Department
                        </label>

                        <select
                          className="form-control"
                          value={departmentId}
                          onChange={(event) =>
                            handleDepartmentChange(
                              event.target.value
                            )
                          }
                          disabled={!collegeId}
                        >
                          <option value="">
                            Select Department
                          </option>

                          {departments.map(
                            (department) => (
                              <option
                                key={department.id}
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
                      </div>

                      <div className="form-group">
                        <label className="small font-weight-bold">
                          Branch
                        </label>

                        <select
                          className="form-control"
                          value={branchId}
                          onChange={(event) =>
                            handleBranchChange(
                              event.target.value
                            )
                          }
                          disabled={
                            !departmentId
                          }
                        >
                          <option value="">
                            Select Branch
                          </option>

                          {branches.map(
                            (branch) => (
                              <option
                                key={branch.id}
                                value={branch.id}
                              >
                                {branch.name}
                              </option>
                            )
                          )}
                        </select>
                      </div>

                      <button
                        className="btn btn-primary w-100"
                        onClick={fetchFaculty}
                        disabled={
                          loading ||
                          !collegeId ||
                          !departmentId ||
                          !branchId
                        }
                      >
                        {loading
                          ? "Loading Faculty..."
                          : "Show Faculty List"}
                      </button>
                    </div>
                  </div>
                </div>

                <div className="col-xl-8 col-lg-8 col-md-7 col-sm-12">
                  <div className="card faculty-selector-card">
                    <div className="card-header">
                      <div className="card-title">
                        <u>
                          Select Faculty
                        </u>
                      </div>
                    </div>

                    <div className="card-body">
                      <input
                        type="text"
                        className="form-control mb-3"
                        placeholder="Search faculty name, code or email..."
                        value={facultySearch}
                        onChange={(event) =>
                          setFacultySearch(
                            event.target.value
                          )
                        }
                      />

                      <div className="faculty-card-list">
                        {filteredFacultyList.length ? (
                          filteredFacultyList.map(
                            (faculty) => (
                              <div
                                className={`faculty-mini-card ${
                                  selectedFaculty?.id ===
                                  faculty.id
                                    ? "active"
                                    : ""
                                }`}
                                key={faculty.id}
                              >
                                <div className="d-flex flex-wrap align-items-center justify-content-between">
                                  <div>
                                    <strong>
                                      {faculty.name}
                                    </strong>

                                    <div className="small text-muted">
                                      {faculty.email ||
                                        "-"}
                                    </div>

                                    <div className="small text-primary">
                                      Faculty Code:{" "}
                                      {
                                        faculty.facultyCode
                                      }
                                    </div>
                                  </div>

                                  <button
                                    className="btn btn-success btn-sm mt-2 mt-md-0"
                                    onClick={() =>
                                      handleShowTimetable(
                                        faculty
                                      )
                                    }
                                  >
                                    Show Timetable
                                  </button>
                                </div>
                              </div>
                            )
                          )
                        ) : (
                          <div className="text-center text-muted py-4">
                            {facultyList.length
                              ? "No faculty matches the search."
                              : "Select the academic context and load faculty."}
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            ) : (
              /* =================================================
                 FACULTY LOGIN CONTEXT
              ================================================= */
              <div className="card mb-3">
                <div className="card-header">
                  <div className="card-title">
                    <u>
                      My Timetable Context
                    </u>
                  </div>
                </div>

                <div className="card-body">
                  <div className="row align-items-end">
                    <div className="col-xl-5 col-lg-6 col-md-8 mb-2">
                      <label className="small font-weight-bold">
                        Academic Context
                      </label>

                      <select
                        className="form-control"
                        value={
                          selectedContextKey
                        }
                        onChange={(event) =>
                          handleFacultyContextChange(
                            event.target.value
                          )
                        }
                        disabled={
                          facultyContexts.length <=
                          1
                        }
                      >
                        {facultyContexts.map(
                          (context) => (
                            <option
                              value={
                                context.key
                              }
                              key={
                                context.key
                              }
                            >
                              {context.collegeName ||
                                colleges.find(
                                  (college) =>
                                    college.id ===
                                    context.collegeId
                                )?.name ||
                                context.collegeId}
                              {" | "}
                              {context.departmentName ||
                                allDepartments.find(
                                  (department) =>
                                    department.id ===
                                    context.departmentId
                                )?.name ||
                                context.departmentId}
                              {" | "}
                              {context.branchName ||
                                allBranches.find(
                                  (branch) =>
                                    branch.id ===
                                    context.branchId
                                )?.name ||
                                context.branchId}
                            </option>
                          )
                        )}
                      </select>

                      {facultyContexts.length >
                        1 && (
                        <small className="text-muted">
                          You have mappings in
                          multiple academic
                          contexts. Choose one to
                          switch timetable.
                        </small>
                      )}
                    </div>

                    <div className="col-xl-3 col-lg-4 col-md-4 mb-2">
                      <button
                        className="btn btn-outline-primary w-100"
                        onClick={() =>
                          selectedFaculty &&
                          handleShowTimetable(
                            selectedFaculty
                          )
                        }
                        disabled={
                          !selectedFaculty
                        }
                      >
                        Refresh My Timetable
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* =================================================
                TIMETABLE TOOLBAR
            ================================================= */}

            {selectedFaculty && (
              <div className="card mb-3">
                <div className="card-header">
                  <div className="d-flex flex-wrap align-items-center justify-content-between w-100">
                    <div>
                      <div className="card-title mb-0">
                        <u>
                          {
                            selectedFaculty.name
                          }{" "}
                          - Timetable
                        </u>
                      </div>

                      <small className="text-muted">
                        Faculty Code:{" "}
                        {
                          selectedFaculty.facultyCode
                        }
                      </small>
                    </div>

                    <div className="mt-2 mt-md-0">
                      <span className="badge badge-primary mr-2">
                        {selectedDayName}
                      </span>

                      <span className="badge badge-light">
                        {selectedDateFormatted}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="card-body">
                  <div className="row align-items-end">
                    <div className="col-xl-4 col-lg-5 col-md-6 mb-2">
                      <label className="small font-weight-bold">
                        Attendance Date
                      </label>

                      <input
                        type="date"
                        className="form-control"
                        value={selectedDate}
                        max={actualTodayDate}
                        onChange={(event) =>
                          setSelectedDate(
                            event.target.value
                          )
                        }
                      />

                      <small className="text-muted">
                        Faculty can mark attendance for the current day only.
                        Previous dates are read-only.
                      </small>
                    </div>

                    <div className="col-xl-3 col-lg-4 col-md-6 mb-2">
                      <button
                        className="btn btn-primary w-100"
                        onClick={() =>
                          setShowFullTimetable(
                            (prev) => !prev
                          )
                        }
                      >
                        {showFullTimetable
                          ? "Show Selected Day Only"
                          : "View Full Timetable"}
                      </button>
                    </div>

                    <div className="col-xl-3 col-lg-3 col-md-6 mb-2">
                      <button
                        className="btn btn-outline-secondary w-100"
                        onClick={() =>
                          handleShowTimetable(
                            selectedFaculty
                          )
                        }
                        disabled={
                          loadingTimetable
                        }
                      >
                        {loadingTimetable
                          ? "Refreshing..."
                          : "Refresh Timetable"}
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* =================================================
                TIMETABLE
            ================================================= */}

            {selectedFaculty && (
              <div className="card">
                <div className="card-header">
                  <div className="d-flex flex-wrap align-items-center justify-content-between w-100">
                    <div className="card-title mb-0">
                      <u>
                        Faculty Timetable
                      </u>
                    </div>

                    <div className="small text-muted mt-2 mt-md-0">
                      {matchedTimetableRecords.length}{" "}
                      class timetable record(s) matched by Faculty + Session + Scheme + Section + Subject.
                    </div>
                  </div>
                </div>

                <div className="card-body">
                  {loadingTimetable ? (
                    <div className="text-center py-5">
                      Loading faculty timetable...
                    </div>
                  ) : periods.length &&
                    displayedDays.length ? (
                    <div className="table-responsive">
                      <table className="table table-bordered faculty-timetable-table">
                        <thead className="table-primary">
                          <tr>
                            <th>
                              Day / Time
                            </th>

                            {periods.map(
                              (period) => (
                                <th
                                  key={
                                    period.period
                                  }
                                >
                                  P
                                  {
                                    period.period
                                  }

                                  {(period.from ||
                                    period.to) && (
                                    <>
                                      <br />

                                      <small>
                                        {
                                          period.from
                                        }{" "}
                                        -{" "}
                                        {
                                          period.to
                                        }
                                      </small>
                                    </>
                                  )}
                                </th>
                              )
                            )}
                          </tr>
                        </thead>

                        <tbody>
                          {displayedDays.map(
                            (day) => (
                              <tr key={day}>
                                <td>
                                  <strong>
                                    {day}
                                  </strong>
                                </td>

                                {periods.map(
                                  (period) => {
                                    const key = `${day}_${period.period}`;

                                    const slotItems =
                                      timetableData[
                                        key
                                      ] || [];

                                    const combinedSummary =
                                      getCombinedSummary(
                                        key,
                                        slotItems
                                      );

                                    const canClick =
                                      getCellCanClick(
                                        day,
                                        period,
                                        slotItems
                                      );

                                    return (
                                      <td
                                        key={
                                          period.period
                                        }
                                        className={
                                          canClick
                                            ? "attendance-clickable"
                                            : "attendance-disabled"
                                        }
                                        title={getCellTitle(
                                          day,
                                          period,
                                          canClick,
                                          slotItems
                                        )}
                                        onClick={() =>
                                          canClick &&
                                          handleOpenAttendance(
                                            day,
                                            period.period
                                          )
                                        }
                                      >
                                        {slotItems.length ? (
                                          slotItems.map(
                                            (
                                              item,
                                              index
                                            ) => (
                                              <div
                                                className={`faculty-slot-class ${
                                                  item.isLunch
                                                    ? "faculty-slot-lunch"
                                                    : ""
                                                }`}
                                                key={`${item.timetableId}-${index}`}
                                              >
                                                <div className="faculty-slot-subject">
                                                  {formatCellDisplay(
                                                    item
                                                  )}
                                                </div>

                                                {!item.isLunch && (
                                                  <>
                                                    <div className="faculty-slot-meta">
                                                      {
                                                        item.departmentName
                                                      }{" "}
                                                      |{" "}
                                                      {
                                                        item.branchName
                                                      }
                                                    </div>

                                                    <div className="faculty-slot-meta">
                                                      {item.schemeType
                                                        ? `${item.schemeType}: `
                                                        : ""}
                                                      {
                                                        item.schemeValue
                                                      }
                                                      {item.section
                                                        ? ` | Sec: ${item.section}`
                                                        : ""}
                                                    </div>

                                                    <div className="faculty-slot-meta">
                                                      Session:{" "}
                                                      {
                                                        item.session ||
                                                        "-"
                                                      }
                                                    </div>

                                                    {item.roomNo && (
                                                      <span className="faculty-slot-room">
                                                        Room:{" "}
                                                        {
                                                          item.roomNo
                                                        }
                                                      </span>
                                                    )}
                                                  </>
                                                )}
                                              </div>
                                            )
                                          )
                                        ) : (
                                          "-"
                                        )}

                                        {(combinedSummary.present >
                                          0 ||
                                          combinedSummary.absent >
                                            0) && (
                                          <div className="mt-2">
                                            <span className="badge badge-success mr-1">
                                              P:{" "}
                                              {
                                                combinedSummary.present
                                              }
                                            </span>

                                            <span className="badge badge-danger">
                                              A:{" "}
                                              {
                                                combinedSummary.absent
                                              }
                                            </span>
                                          </div>
                                        )}
                                      </td>
                                    );
                                  }
                                )}
                              </tr>
                            )
                          )}
                        </tbody>
                      </table>
                    </div>
                  ) : (
                    <div className="text-center text-muted py-5">
                      No timetable is available for
                      this faculty in the selected
                      academic context.
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* =====================================================
          MULTIPLE CLASS / SECTION SELECTOR
      ===================================================== */}

      {showSectionSelector && (
        <div
          className="modal fade show d-block faculty-modal-shell"
          style={{
            backgroundColor:
              "rgba(0,0,0,0.6)"
          }}
        >
          <div className="modal-dialog modal-lg">
            <div className="modal-content">
              <div className="modal-header">
                <div>
                  <h5 className="modal-title mb-1">
                    Select Class / Section
                  </h5>

                  <small className="text-muted">
                    This faculty has more than
                    one class in the selected
                    period.
                  </small>
                </div>

                <button
                  type="button"
                  className="close"
                  onClick={() =>
                    setShowSectionSelector(false)
                  }
                >
                  &times;
                </button>
              </div>

              <div className="modal-body">
                {slotClasses.map(
                  (cls, index) => (
                    <div
                      className="card mb-2"
                      key={`${cls.timetableId}-${index}`}
                    >
                      <div className="card-body">
                        <strong>
                          {formatCellDisplay(
                            cls
                          )}
                        </strong>

                        <div className="small text-muted mt-1">
                          {
                            cls.departmentName
                          }{" "}
                          | {cls.branchName}
                        </div>

                        <div className="small text-muted">
                          {cls.schemeType ||
                            "Scheme"}{" "}
                          {cls.schemeValue}
                          {cls.section
                            ? ` | Section ${cls.section}`
                            : ""}
                          {cls.session
                            ? ` | ${cls.session}`
                            : ""}
                        </div>

                        {cls.roomNo && (
                          <div className="small text-muted">
                            Room:{" "}
                            {cls.roomNo}
                          </div>
                        )}

                        <button
                          className="btn btn-primary btn-sm mt-2"
                          onClick={async () => {
                            setShowSectionSelector(
                              false
                            );

                            await loadStudentsForClass(
                              cls,
                              selectedSlot
                            );
                          }}
                        >
                          Take / View Attendance
                        </button>
                      </div>
                    </div>
                  )
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* =====================================================
          ATTENDANCE MODAL
      ===================================================== */}

      {showAttendance && selectedClass && (
        <div
          className="modal fade show d-block faculty-modal-shell"
          style={{
            backgroundColor:
              "rgba(0,0,0,0.6)",
            backdropFilter:
              "blur(3px)",
            WebkitBackdropFilter:
              "blur(3px)"
          }}
        >
          <div className="modal-dialog modal-xl">
            <div className="modal-content">
              {/* HEADER */}

              <div className="modal-header">
                <div>
                  <h5 className="modal-title mb-1">
                    Attendance -{" "}
                    {formatCellDisplay(
                      selectedClass
                    )}
                  </h5>

                  <small className="text-muted">
                    {selectedDateFormatted} |{" "}
                    {selectedSlot}
                    {selectedClass.section
                      ? ` | Section ${selectedClass.section}`
                      : ""}
                    {selectedClass.roomNo
                      ? ` | Room ${selectedClass.roomNo}`
                      : ""}
                  </small>
                </div>

                <button
                  type="button"
                  className="close"
                  onClick={() =>
                    setShowAttendance(false)
                  }
                >
                  &times;
                </button>
              </div>

              {/* SUMMARY / TOOLS */}

              <div className="px-3 pt-3">
                <div className="row align-items-end">
                  <div className="col-xl-5 col-lg-5 col-md-12 mb-2">
                    <label className="small font-weight-bold">
                      Search Student
                    </label>

                    <input
                      type="text"
                      className="form-control attendance-search"
                      placeholder="Search name, roll, registration or email..."
                      value={attendanceSearch}
                      onChange={(event) =>
                        setAttendanceSearch(
                          event.target.value
                        )
                      }
                    />
                  </div>

                  <div className="col-xl-7 col-lg-7 col-md-12 mb-2">
                    <div className="d-flex flex-wrap justify-content-lg-end">
                      {canDownload && (
                        <button
                          className="btn btn-sm btn-outline-danger mr-2 mb-1"
                          onClick={exportAttendancePDF}
                          disabled={
                            !attendanceStudents.length
                          }
                        >
                          Export PDF
                        </button>
                      )}

                      {canExport && (
                        <button
                          className="btn btn-sm btn-outline-success mr-3 mb-1"
                          onClick={exportAttendanceExcel}
                          disabled={
                            !attendanceStudents.length
                          }
                        >
                          Export Excel
                        </button>
                      )}

                      {(canAdd || canEdit) &&
                        isDateAllowed(selectedDate) && (
                          <>
                            <button
                              className="btn btn-sm btn-success mr-2 mb-1"
                              onClick={() =>
                                markAllAttendance(
                                  true
                                )
                              }
                            >
                              All Present
                            </button>

                            <button
                              className="btn btn-sm btn-danger mr-3 mb-1"
                              onClick={() =>
                                markAllAttendance(
                                  false
                                )
                              }
                            >
                              All Absent
                            </button>
                          </>
                        )}

                      <span className="badge badge-success mr-2 p-2">
                        Present:{" "}
                        {totalPresent}
                      </span>

                      <span className="badge badge-danger p-2">
                        Absent:{" "}
                        {totalAbsent}
                      </span>
                    </div>
                  </div>
                </div>
              </div>

              {!isDateAllowed(selectedDate) && (
                <div className="alert alert-info mx-3 mb-0 py-2">
                  This attendance is read-only because the selected date is not today.
                </div>
              )}

              {isDateAllowed(selectedDate) &&
                !(canAdd || canEdit) && (
                  <div className="alert alert-info mx-3 mb-0 py-2">
                    You have View permission only. Attendance changes are disabled.
                  </div>
                )}

              {/* BODY */}

              <div
                className="modal-body"
                style={{
                  maxHeight: "66vh",
                  overflowY: "auto"
                }}
              >
                {attendanceLoading ? (
                  <div className="text-center p-5">
                    Loading students and attendance...
                  </div>
                ) : filteredAttendanceStudents.length ? (
                  <div className="table-responsive">
                    <table className="table table-bordered table-hover attendance-student-table">
                      <thead className="table-primary">
                        <tr>
                          <th>#</th>
                          <th>
                            Registration Number
                          </th>
                          <th>Roll Number</th>
                          <th>
                            Semester / Session
                          </th>
                          <th>Name</th>
                          <th>Email</th>
                          <th>
                            Existing
                          </th>
                          <th>Status</th>
                        </tr>
                      </thead>

                      <tbody>
                        {filteredAttendanceStudents.map(
                          (student, index) => (
                            <tr
                              key={
                                student.studentId ||
                                `${student.rollNumber}-${index}`
                              }
                            >
                              <td>
                                {index + 1}
                              </td>

                              <td>
                                {student.registrationNumber ||
                                  "-"}
                              </td>

                              <td>
                                {student.rollNumber ||
                                  "-"}
                              </td>

                              <td>
                                {student.semesterOrYear ||
                                  "-"}{" "}
                                -{" "}
                                {student.session ||
                                  "-"}
                              </td>

                              <td>
                                <strong>
                                  {
                                    student.studentName
                                  }
                                </strong>
                              </td>

                              <td>
                                {student.email ||
                                  "-"}
                              </td>

                              <td>
                                {student.previouslySaved ? (
                                  <span className="badge badge-info">
                                    Previously Saved
                                  </span>
                                ) : (
                                  <span className="badge badge-light">
                                    New
                                  </span>
                                )}
                              </td>

                              <td>
                                <button
                                  className={`btn btn-sm status-toggle-btn ${
                                    student.present
                                      ? "btn-success"
                                      : "btn-danger"
                                  }`}
                                  disabled={
                                    !canMarkAttendance(
                                      selectedFaculty,
                                      student
                                    )
                                  }
                                  onClick={() =>
                                    toggleAttendance(
                                      student.originalIndex
                                    )
                                  }
                                >
                                  {student.present
                                    ? "Present"
                                    : "Absent"}
                                </button>
                              </td>
                            </tr>
                          )
                        )}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <div className="text-center p-5 text-muted">
                    {attendanceStudents.length
                      ? "No student matches the search."
                      : "No students were found for this class."}
                  </div>
                )}
              </div>

              {/* FOOTER */}

              <div className="modal-footer">
                {canDownload && (
                  <button
                    className="btn btn-outline-danger"
                    onClick={exportAttendancePDF}
                    disabled={
                      !attendanceStudents.length
                    }
                  >
                    Download PDF
                  </button>
                )}

                {canExport && (
                  <button
                    className="btn btn-outline-success"
                    onClick={exportAttendanceExcel}
                    disabled={
                      !attendanceStudents.length
                    }
                  >
                    Download Excel
                  </button>
                )}

                <button
                  className="btn btn-secondary"
                  onClick={() =>
                    setShowAttendance(false)
                  }
                >
                  Close
                </button>

                {(canAdd || canEdit) &&
                  isDateAllowed(selectedDate) && (
                    <button
                      className="btn btn-primary"
                      onClick={
                        handleSaveAttendance
                      }
                      disabled={
                        attendanceSaving ||
                        !attendanceStudents.some(
                          (student) =>
                            canMarkAttendance(
                              selectedFaculty,
                              student
                            )
                        )
                      }
                    >
                      {attendanceSaving
                        ? "Saving Attendance..."
                        : "Save Attendance"}
                    </button>
                  )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default FacultyTimetable;

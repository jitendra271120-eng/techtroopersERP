import React, { useEffect, useMemo, useState } from "react";
import {
  collection,
  getDoc,
  getDocs,
  doc,
  query,
  serverTimestamp,
  setDoc,
  where
} from "firebase/firestore";
import { onAuthStateChanged } from "firebase/auth";
import { auth, db } from "../firebase/firebase";
import { usePagePermissions } from "../hooks/usePagePermissions";
import * as XLSX from "xlsx";

const normalizeRole = (value) =>
  String(value || "")
    .trim()
    .toLowerCase()
    .replace(/[\s_-]/g, "");

const AdminExamAttendance = () => {
  /* =========================================================
     PAGE PERMISSIONS
  ========================================================= */
  const {
    activeRole,
    pagePath,
    loading: permissionLoading,
    error: permissionError,
    canView,
    canAdd,
    canExport
  } = usePagePermissions();

  const isSuperAdmin = normalizeRole(activeRole) === "superadmin";
  const isFaculty = normalizeRole(activeRole) === "faculty";

  /* =========================================================
     CURRENT ERP USER / COLLEGE SCOPE
  ========================================================= */
  const [currentERPUser, setCurrentERPUser] = useState(null);
  const [currentUserLoading, setCurrentUserLoading] = useState(true);
  const [scopeError, setScopeError] = useState("");
  const [scopedCollegeId, setScopedCollegeId] = useState("");

  const currentUserCollegeKey =
    currentERPUser?.collegeId ||
    currentERPUser?.college?.id ||
    currentERPUser?.college?.value ||
    currentERPUser?.collegeCode ||
    (typeof currentERPUser?.college === "string" ? currentERPUser.college : "") ||
    currentERPUser?.collegeName ||
    "";

  const currentFacultyCode =
    currentERPUser?.facultyCode ||
    currentERPUser?.employeeCode ||
    currentERPUser?.code ||
    "";

  /* =========================================================
     MASTER / DEPENDENCY STATE
  ========================================================= */
  const [colleges, setColleges] = useState([]);
  const [allDepartments, setAllDepartments] = useState([]);
  const [allBranches, setAllBranches] = useState([]);

  const [departments, setDepartments] = useState([]);
  const [branches, setBranches] = useState([]);
  const [sessions, setSessions] = useState([]);
  const [sections, setSections] = useState([]);
  const [schemeType, setSchemeType] = useState("");
  const [schemeValues, setSchemeValues] = useState([]);

  const [subjects, setSubjects] = useState([]);
  const [students, setStudents] = useState([]);

  const [loadingStudents, setLoadingStudents] = useState(false);
  const [saving, setSaving] = useState(false);
  const [submittedSkipped, setSubmittedSkipped] = useState(0);
  const [message, setMessage] = useState({ type: "", text: "" });

  const [form, setForm] = useState({
    collegeId: "",
    departmentId: "",
    branchId: "",
    session: "",
    schemeValue: "",
    section: "",
    subjectKey: "",
    subjectCode: ""
  });

  /* =========================================================
     HELPERS
  ========================================================= */
  const clean = (value) => String(value ?? "").trim();

  const same = (a, b) =>
    clean(a).toLowerCase() === clean(b).toLowerCase();

  const uniqueStrings = (values = []) => {
    const map = new Map();

    values.forEach((value) => {
      const text = clean(value);
      if (!text) return;

      const key = text.toLowerCase();
      if (!map.has(key)) map.set(key, text);
    });

    return [...map.values()];
  };

  const getSessionValue = (data = {}) =>
    clean(
      data.session ||
        data.sessionName ||
        data.academicSession ||
        data.academicYear
    );

  const getSchemeValue = (data = {}) =>
    clean(
      data.schemeValue ||
        data.semesterId ||
        data.semester ||
        data.semesterName ||
        data.yearId ||
        data.year ||
        data.scheme
    );

  const getSectionLabel = (section) => {
    if (typeof section === "string" || typeof section === "number") {
      return clean(section);
    }

    if (section && typeof section === "object") {
      return clean(
        section.name ||
          section.sectionName ||
          section.section ||
          section.label ||
          section.value ||
          section.code
      );
    }

    return "";
  };

  const extractSections = (data = {}) => {
    const result = [];

    if (Array.isArray(data.sections)) {
      data.sections.forEach((section) =>
        result.push(getSectionLabel(section))
      );
    }

    if (Array.isArray(data.sectionNames)) {
      data.sectionNames.forEach((section) =>
        result.push(getSectionLabel(section))
      );
    }

    if (data.section) result.push(getSectionLabel(data.section));
    if (data.sectionName) result.push(getSectionLabel(data.sectionName));

    return uniqueStrings(result);
  };

  const showMessage = (type, text) => {
    setMessage({ type, text });

    window.clearTimeout(window.__examAttendanceMessageTimer);
    window.__examAttendanceMessageTimer = window.setTimeout(() => {
      setMessage({ type: "", text: "" });
    }, 6000);
  };

  const canAccessCollege = (collegeId) => {
    if (isSuperAdmin) return true;

    return (
      Boolean(scopedCollegeId) &&
      String(collegeId || "") === String(scopedCollegeId)
    );
  };

  const scheduleBelongsToCurrentFaculty = (schedule = {}) => {
    if (!isFaculty) return true;
    if (!currentERPUser) return false;

    const scheduleFacultyId = clean(schedule.facultyId);
    const currentUserIds = [
      currentERPUser?.id,
      currentERPUser?.firebaseUid
    ]
      .filter(Boolean)
      .map(String);

    if (
      scheduleFacultyId &&
      currentUserIds.includes(String(scheduleFacultyId))
    ) {
      return true;
    }

    if (
      currentFacultyCode &&
      schedule.facultyCode &&
      same(currentFacultyCode, schedule.facultyCode)
    ) {
      return true;
    }

    if (
      currentERPUser?.email &&
      schedule.facultyEmail &&
      same(currentERPUser.email, schedule.facultyEmail)
    ) {
      return true;
    }

    return false;
  };

  /* =========================================================
     SUBJECT LIST FOR SELECTED SECTION
     Also removes duplicate Exam / Subject options without
     changing the existing UI/design.
  ========================================================= */
  const availableSubjects = useMemo(() => {
    const sectionFiltered = subjects.filter((subject) => {
      if (!form.section) return true;

      const scheduleSections = Array.isArray(subject.scheduleSections)
        ? subject.scheduleSections
            .map((section) => getSectionLabel(section))
            .filter(Boolean)
        : [];

      if (!scheduleSections.length) return true;

      return scheduleSections.some((section) => same(section, form.section));
    });

    const uniqueMap = new Map();

    sectionFiltered.forEach((subject) => {
      const logicalKey = [
        clean(subject.examName).toLowerCase(),
        clean(subject.examCategory).toLowerCase(),
        clean(subject.subjectCode).toLowerCase(),
        clean(subject.subjectName).toLowerCase(),
        clean(subject.date),
        clean(subject.time),
        clean(subject.roomNo),
        Number(subject.totalMarks || 0)
      ].join("__");

      if (!uniqueMap.has(logicalKey)) {
        uniqueMap.set(logicalKey, subject);
      }
    });

    return [...uniqueMap.values()].sort((a, b) => {
      const examCompare = clean(a.examName).localeCompare(
        clean(b.examName),
        undefined,
        { numeric: true }
      );

      if (examCompare !== 0) return examCompare;

      return clean(a.subjectCode).localeCompare(
        clean(b.subjectCode),
        undefined,
        { numeric: true }
      );
    });
  }, [subjects, form.section]);

  const selectedSubject = useMemo(
    () =>
      availableSubjects.find(
        (subject) => subject.subjectKey === form.subjectKey
      ) ||
      subjects.find((subject) => subject.subjectKey === form.subjectKey) ||
      null,
    [availableSubjects, subjects, form.subjectKey]
  );

  /* =========================================================
     RESET HELPERS
  ========================================================= */
  const clearStudentArea = () => {
    setStudents([]);
    setSubmittedSkipped(0);
  };

  const clearFromDepartment = () => {
    setBranches([]);
    setSessions([]);
    setSections([]);
    setSchemeType("");
    setSchemeValues([]);
    setSubjects([]);
    clearStudentArea();
  };

  const clearFromBranch = () => {
    setSessions([]);
    setSections([]);
    setSubjects([]);
    clearStudentArea();
  };

  const clearFromSession = () => {
    setSections([]);
    setSubjects([]);
    clearStudentArea();
  };

  const resetRoleSensitiveState = () => {
    setDepartments([]);
    setBranches([]);
    setSessions([]);
    setSections([]);
    setSchemeType("");
    setSchemeValues([]);
    setSubjects([]);
    setStudents([]);
    setSubmittedSkipped(0);
    setForm({
      collegeId: "",
      departmentId: "",
      branchId: "",
      session: "",
      schemeValue: "",
      section: "",
      subjectKey: "",
      subjectCode: ""
    });
  };

  /* =========================================================
     CURRENT ERP USER
  ========================================================= */
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (firebaseUser) => {
      setCurrentUserLoading(true);
      setScopeError("");

      if (!firebaseUser) {
        setCurrentERPUser(null);
        setCurrentUserLoading(false);
        return;
      }

      try {
        let userData = null;

        const directSnap = await getDoc(
          doc(db, "users", firebaseUser.uid)
        );

        if (directSnap.exists()) {
          userData = {
            id: directSnap.id,
            firebaseUid: firebaseUser.uid,
            ...directSnap.data()
          };
        }

        if (!userData && firebaseUser.email) {
          const userQ = query(
            collection(db, "users"),
            where("email", "==", firebaseUser.email)
          );

          const userSnap = await getDocs(userQ);

          if (!userSnap.empty) {
            userData = {
              id: userSnap.docs[0].id,
              firebaseUid: firebaseUser.uid,
              ...userSnap.docs[0].data()
            };
          }
        }

        setCurrentERPUser(userData);
      } catch (error) {
        console.error("Current ERP user error:", error);
        setCurrentERPUser(null);
        setScopeError("Unable to determine the logged-in ERP user.");
      } finally {
        setCurrentUserLoading(false);
      }
    });

    return () => unsubscribe();
  }, []);

  /* =========================================================
     RESOLVE LOGGED-IN USER COLLEGE
  ========================================================= */
  const resolveOwnCollege = async () => {
    if (!currentUserCollegeKey) return null;

    try {
      const direct = await getDoc(
        doc(db, "colleges", String(currentUserCollegeKey))
      );

      if (direct.exists()) {
        return {
          id: direct.id,
          ...direct.data()
        };
      }
    } catch (error) {
      console.warn("Direct college lookup:", error);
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
        const collegeQ = query(
          collection(db, "colleges"),
          where(field, "==", currentUserCollegeKey)
        );

        const snap = await getDocs(collegeQ);

        if (!snap.empty) {
          return {
            id: snap.docs[0].id,
            ...snap.docs[0].data()
          };
        }
      } catch (error) {
        console.warn(`College lookup ${field}:`, error);
      }
    }

    return null;
  };

  /* =========================================================
     INITIAL MASTER DATA
  ========================================================= */
  const loadInitialData = async () => {
    try {
      setScopeError("");
      resetRoleSensitiveState();

      /* SUPER ADMIN: all colleges */
      if (isSuperAdmin) {
        const [collegeSnap, deptSnap, branchSnap] = await Promise.all([
          getDocs(collection(db, "colleges")),
          getDocs(collection(db, "departments")),
          getDocs(collection(db, "branches"))
        ]);

        setColleges(
          collegeSnap.docs.map((d) => ({ id: d.id, ...d.data() }))
        );

        setAllDepartments(
          deptSnap.docs.map((d) => ({ id: d.id, ...d.data() }))
        );

        setAllBranches(
          branchSnap.docs.map((d) => ({ id: d.id, ...d.data() }))
        );

        setScopedCollegeId("");
        return;
      }

      /* ALL OTHER ACTIVE ROLES: own college only */
      const ownCollege = await resolveOwnCollege();

      if (!ownCollege) {
        setColleges([]);
        setAllDepartments([]);
        setAllBranches([]);
        setScopedCollegeId("");
        setScopeError(
          "No valid college is assigned to this ERP user. Please update the user's college mapping."
        );
        return;
      }

      const deptSnap = await getDocs(
        query(
          collection(db, "departments"),
          where("collegeId", "==", ownCollege.id)
        )
      );

      const departmentList = deptSnap.docs.map((d) => ({
        id: d.id,
        ...d.data()
      }));

      const branchGroups = await Promise.all(
        departmentList.map(async (department) => {
          const branchSnap = await getDocs(
            query(
              collection(db, "branches"),
              where("departmentId", "==", department.id)
            )
          );

          return branchSnap.docs
            .map((d) => ({ id: d.id, ...d.data() }))
            .filter(
              (branch) =>
                !branch.collegeId ||
                String(branch.collegeId) === String(ownCollege.id)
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

      setForm({
        collegeId: ownCollege.id,
        departmentId: "",
        branchId: "",
        session: "",
        schemeValue: "",
        section: "",
        subjectKey: "",
        subjectCode: ""
      });
    } catch (error) {
      console.error("Initial data load error:", error);
      setScopeError("Could not load College / Department / Branch master data.");
      showMessage(
        "danger",
        "Could not load College / Department / Branch master data."
      );
    }
  };

  useEffect(() => {
    if (permissionLoading || currentUserLoading) return;

    if (!canView) {
      resetRoleSensitiveState();
      return;
    }

    if (!isSuperAdmin && !currentUserCollegeKey) {
      setScopeError("No college is assigned to your ERP user account.");
      resetRoleSensitiveState();
      return;
    }

    loadInitialData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    permissionLoading,
    currentUserLoading,
    activeRole,
    canView,
    isSuperAdmin,
    currentUserCollegeKey
  ]);

  /* =========================================================
     DEPENDENCY CHANGE
  ========================================================= */
  const handleChange = async (e) => {
    const { name, value } = e.target;

    if (name === "collegeId") {
      /* Only selected SuperAdmin role can change college. */
      if (!isSuperAdmin) return;

      setForm({
        collegeId: value,
        departmentId: "",
        branchId: "",
        session: "",
        schemeValue: "",
        section: "",
        subjectKey: "",
        subjectCode: ""
      });

      setDepartments(
        allDepartments.filter((d) => d.collegeId === value)
      );

      clearFromDepartment();
      return;
    }

    if (!canAccessCollege(form.collegeId)) {
      showMessage(
        "danger",
        "You cannot access another college's exam attendance data."
      );
      return;
    }

    if (name === "departmentId") {
      const dept = allDepartments.find((d) => d.id === value);

      setForm((prev) => ({
        ...prev,
        departmentId: value,
        branchId: "",
        session: "",
        schemeValue: "",
        section: "",
        subjectKey: "",
        subjectCode: ""
      }));

      setBranches(
        allBranches.filter(
          (b) =>
            b.departmentId === value &&
            (isSuperAdmin ||
              !b.collegeId ||
              String(b.collegeId) === String(form.collegeId))
        )
      );

      setSchemeType(clean(dept?.schemeType) || "semester");
      setSchemeValues(
        Array.isArray(dept?.schemeValues) ? dept.schemeValues : []
      );

      setSessions([]);
      setSections([]);
      setSubjects([]);
      clearStudentArea();
      return;
    }

    if (name === "branchId") {
      const branch = allBranches.find((b) => b.id === value);
      const dept = allDepartments.find(
        (d) => d.id === form.departmentId
      );

      setForm((prev) => ({
        ...prev,
        branchId: value,
        session: "",
        schemeValue: "",
        section: "",
        subjectKey: "",
        subjectCode: ""
      }));

      const branchSchemeValues = Array.isArray(branch?.schemeValues)
        ? branch.schemeValues
        : [];

      const deptSchemeValues = Array.isArray(dept?.schemeValues)
        ? dept.schemeValues
        : [];

      setSchemeType(
        clean(branch?.schemeType || dept?.schemeType) || "semester"
      );

      setSchemeValues(
        branchSchemeValues.length
          ? branchSchemeValues
          : deptSchemeValues
      );

      clearFromBranch();
      await loadSessions(value);
      return;
    }

    if (name === "session") {
      const updatedForm = {
        ...form,
        session: value,
        schemeValue: "",
        section: "",
        subjectKey: "",
        subjectCode: ""
      };

      setForm(updatedForm);
      clearFromSession();
      return;
    }

    if (name === "schemeValue") {
      const updatedForm = {
        ...form,
        schemeValue: value,
        section: "",
        subjectKey: "",
        subjectCode: ""
      };

      setForm(updatedForm);
      setSections([]);
      setSubjects([]);
      clearStudentArea();

      if (value) {
        await Promise.all([
          loadSections(updatedForm),
          loadSubjects(updatedForm)
        ]);
      }

      return;
    }

    if (name === "section") {
      setForm((prev) => ({
        ...prev,
        section: value,
        subjectKey: "",
        subjectCode: ""
      }));

      clearStudentArea();
      return;
    }

    if (name === "subjectKey") {
      const subject = availableSubjects.find(
        (item) => item.subjectKey === value
      );

      setForm((prev) => ({
        ...prev,
        subjectKey: value,
        subjectCode: subject?.subjectCode || ""
      }));

      clearStudentArea();
    }
  };

  /* =========================================================
     LOAD SESSIONS
  ========================================================= */
  const loadSessions = async (branchId) => {
    if (!branchId) {
      setSessions([]);
      return;
    }

    if (!canAccessCollege(form.collegeId)) {
      setSessions([]);
      return;
    }

    try {
      const snap = await getDocs(
        query(
          collection(db, "sessions"),
          where("branchId", "==", branchId)
        )
      );

      const values = uniqueStrings(
        snap.docs
          .map((d) => getSessionValue(d.data()))
          .filter(Boolean)
      );

      setSessions(values);
    } catch (error) {
      console.error("Session load error:", error);
      setSessions([]);
      showMessage(
        "danger",
        "Could not load sessions for this branch."
      );
    }
  };

  /* =========================================================
     LOAD SECTIONS
  ========================================================= */
  const loadSections = async (context) => {
    if (
      !context.branchId ||
      !context.session ||
      !context.schemeValue
    ) {
      setSections([]);
      return;
    }

    if (!canAccessCollege(context.collegeId)) {
      setSections([]);
      return;
    }

    try {
      const snap = await getDocs(
        query(
          collection(db, "sessions"),
          where("branchId", "==", context.branchId)
        )
      );

      const result = [];

      snap.docs.forEach((docSnap) => {
        const data = docSnap.data();

        const sessionMatches = same(
          getSessionValue(data),
          context.session
        );

        const recordScheme = getSchemeValue(data);

        const schemeMatches =
          !recordScheme ||
          same(recordScheme, context.schemeValue);

        const collegeMatches =
          !data.collegeId ||
          String(data.collegeId) === String(context.collegeId);

        const departmentMatches =
          !data.departmentId ||
          String(data.departmentId) === String(context.departmentId);

        if (
          sessionMatches &&
          schemeMatches &&
          collegeMatches &&
          departmentMatches
        ) {
          result.push(...extractSections(data));
        }
      });

      if (!result.length) {
        try {
          const sectionSnap = await getDocs(
            query(
              collection(db, "sections"),
              where("branchId", "==", context.branchId)
            )
          );

          sectionSnap.docs.forEach((docSnap) => {
            const data = docSnap.data();

            const recordSession = getSessionValue(data);
            const recordScheme = getSchemeValue(data);

            const sessionMatches =
              !recordSession ||
              same(recordSession, context.session);

            const schemeMatches =
              !recordScheme ||
              same(recordScheme, context.schemeValue);

            const collegeMatches =
              !data.collegeId ||
              String(data.collegeId) === String(context.collegeId);

            const departmentMatches =
              !data.departmentId ||
              String(data.departmentId) === String(context.departmentId);

            if (
              sessionMatches &&
              schemeMatches &&
              collegeMatches &&
              departmentMatches
            ) {
              result.push(...extractSections(data));
            }
          });
        } catch (fallbackError) {
          console.warn(
            "Separate sections collection not available:",
            fallbackError
          );
        }
      }

      setSections(
        uniqueStrings(result).sort((a, b) =>
          a.localeCompare(b, undefined, { numeric: true })
        )
      );
    } catch (error) {
      console.error("Section load error:", error);
      setSections([]);
      showMessage(
        "danger",
        "Could not load sections for this Session / Semester."
      );
    }
  };

  /* =========================================================
     LOAD SCHEDULED SUBJECTS
     Faculty active role sees only own scheduled subjects.
     Same Exam/Subject repetition is removed later per section.
  ========================================================= */
  const loadSubjects = async (context) => {
    if (
      !context.branchId ||
      !context.session ||
      !context.schemeValue
    ) {
      setSubjects([]);
      return;
    }

    if (!canAccessCollege(context.collegeId)) {
      setSubjects([]);
      return;
    }

    try {
      const q = query(
        collection(db, "exam_schedules"),
        where("branchId", "==", context.branchId)
      );

      const snap = await getDocs(q);
      const scheduledSubjects = [];

      snap.docs.forEach((docSnap) => {
        const data = docSnap.data();

        if (
          !same(data.session, context.session) ||
          !same(data.schemeValue, context.schemeValue)
        ) {
          return;
        }

        if (
          data.collegeId &&
          String(data.collegeId) !== String(context.collegeId)
        ) {
          return;
        }

        if (
          data.departmentId &&
          String(data.departmentId) !== String(context.departmentId)
        ) {
          return;
        }

        if (!scheduleBelongsToCurrentFaculty(data)) {
          return;
        }

        (data.subjects || []).forEach((sub) => {
          const subjectCode = clean(sub.subjectCode);
          const subjectId = clean(sub.subjectId) || subjectCode;

          scheduledSubjects.push({
            subjectKey: `${docSnap.id}__${subjectId}`,
            examScheduleId: docSnap.id,
            subjectId,
            subjectCode,
            subjectName: clean(sub.subjectName),
            date: clean(sub.date),
            time: clean(sub.time),
            roomNo: clean(sub.roomNo || data.roomNo),
            totalMarks: Number(data.totalMarks || 0),
            examName: clean(data.examName),
            examCategory: clean(data.examCategory),
            facultyId: clean(data.facultyId),
            facultyName: clean(data.facultyName),
            facultyCode: clean(data.facultyCode),
            scheduleSections: Array.isArray(data.sections)
              ? data.sections
              : []
          });
        });
      });

      const uniqueByRawSchedule = [];
      const seenRawKeys = new Set();

      scheduledSubjects.forEach((item) => {
        if (seenRawKeys.has(item.subjectKey)) return;
        seenRawKeys.add(item.subjectKey);
        uniqueByRawSchedule.push(item);
      });

      setSubjects(uniqueByRawSchedule);
    } catch (error) {
      console.error("Subject load error:", error);
      setSubjects([]);
      showMessage(
        "danger",
        "Could not load scheduled exam subjects."
      );
    }
  };

  /* =========================================================
     DETECT WHETHER THIS STUDENT IS ALREADY SUBMITTED
  ========================================================= */
  const isAlreadySubmitted = (
    attendanceDoc,
    semester,
    subjectCode,
    examName
  ) => {
    const semesterData = attendanceDoc?.semesters?.[semester];
    const subjectData = semesterData?.subjects?.[subjectCode];

    if (!subjectData) return false;

    const examData = subjectData?.[examName];

    if (!examData || typeof examData !== "object") {
      return false;
    }

    if (examData.submittedOn) return true;
    if (subjectData.submittedOn) return true;

    if (
      Object.prototype.hasOwnProperty.call(
        examData,
        "obtainedMarks"
      ) ||
      Object.prototype.hasOwnProperty.call(
        examData,
        "totalMarks"
      )
    ) {
      return true;
    }

    return false;
  };

  /* =========================================================
     LOAD ONLY PENDING STUDENTS
  ========================================================= */
  const loadStudents = async () => {
    if (!canView) {
      showMessage("warning", "You do not have View permission.");
      return;
    }

    if (!canAccessCollege(form.collegeId)) {
      showMessage(
        "danger",
        "You cannot access another college's students."
      );
      return;
    }

    if (
      !form.collegeId ||
      !form.departmentId ||
      !form.branchId ||
      !form.session ||
      !form.schemeValue ||
      !form.section ||
      !form.subjectKey
    ) {
      showMessage(
        "warning",
        "Please select College, Department, Branch, Session, Semester/Year, Section and Subject."
      );
      return;
    }

    if (!selectedSubject) {
      showMessage("warning", "Invalid subject / exam selection.");
      return;
    }

    if (isFaculty) {
      const scheduleAllowed = scheduleBelongsToCurrentFaculty({
        facultyId: selectedSubject.facultyId,
        facultyCode: selectedSubject.facultyCode
      });

      if (!scheduleAllowed) {
        showMessage(
          "danger",
          "This exam/subject is not assigned to the logged-in faculty member."
        );
        return;
      }
    }

    try {
      setLoadingStudents(true);
      setStudents([]);
      setSubmittedSkipped(0);

      const q = query(
        collection(db, "users"),
        where("role", "==", "student"),
        where("collegeId", "==", form.collegeId),
        where("departmentId", "==", form.departmentId),
        where("branchId", "==", form.branchId),
        where("session", "==", form.session),
        where("semesterOrYear", "==", form.schemeValue),
        where("section", "==", form.section),
        where("status", "==", "active")
      );

      const snap = await getDocs(q);

      const studentList = snap.docs.map((docSnap) => ({
        studentId: docSnap.id,
        studentName: docSnap.data().name || "-",
        rollNumber: docSnap.data().rollNumber || "-",
        registrationNumber:
          docSnap.data().registrationCode ||
          docSnap.data().registrationNumber ||
          "-",
        email: docSnap.data().email || "-",
        semester:
          docSnap.data().semesterOrYear ||
          form.schemeValue ||
          "-",
        attendance: "absent",
        obtainedMarks: "",
        submittedOn: ""
      }));

      const pendingStudents = [];
      let skipped = 0;

      for (const student of studentList) {
        if (
          !student.registrationNumber ||
          student.registrationNumber === "-"
        ) {
          pendingStudents.push(student);
          continue;
        }

        const docRef = doc(
          db,
          "exam_attendance",
          student.registrationNumber
        );

        const resultSnap = await getDoc(docRef);

        if (resultSnap.exists()) {
          const alreadySubmitted = isAlreadySubmitted(
            resultSnap.data(),
            student.semester,
            selectedSubject.subjectCode,
            selectedSubject.examName
          );

          if (alreadySubmitted) {
            skipped += 1;
            continue;
          }
        }

        pendingStudents.push(student);
      }

      setStudents(pendingStudents);
      setSubmittedSkipped(skipped);

      if (!pendingStudents.length && skipped > 0) {
        showMessage(
          "success",
          `All ${skipped} student record(s) for this exam have already been submitted. They are available on View Exam Marks.`
        );
      } else if (skipped > 0) {
        showMessage(
          "info",
          `${skipped} already-submitted record(s) were hidden. ${pendingStudents.length} pending record(s) are shown.`
        );
      }
    } catch (error) {
      console.error("Student load error:", error);
      showMessage(
        "danger",
        error.message || "Could not load students."
      );
    } finally {
      setLoadingStudents(false);
    }
  };

  /* =========================================================
     ATTENDANCE CONTROLS
     ADD permission controls new attendance/marks submission.
  ========================================================= */
  const handleSelectAll = (status) => {
    if (!canAdd) {
      showMessage(
        "warning",
        "You do not have Add permission to enter attendance/marks."
      );
      return;
    }

    setStudents((prev) =>
      prev.map((student) => ({
        ...student,
        attendance: status,
        obtainedMarks:
          status === "absent"
            ? ""
            : student.obtainedMarks,
        submittedOn: new Date().toLocaleString()
      }))
    );
  };

  const setStudentAttendance = (index, status) => {
    if (!canAdd) return;

    setStudents((prev) =>
      prev.map((student, i) =>
        i === index
          ? {
              ...student,
              attendance: status,
              obtainedMarks:
                status === "absent"
                  ? ""
                  : student.obtainedMarks,
              submittedOn: new Date().toLocaleString()
            }
          : student
      )
    );
  };

  const setStudentMarks = (index, value) => {
    if (!canAdd) return;

    const maxMarks = Number(selectedSubject?.totalMarks || 0);

    if (value === "") {
      setStudents((prev) =>
        prev.map((student, i) =>
          i === index
            ? { ...student, obtainedMarks: "" }
            : student
        )
      );
      return;
    }

    const numericValue = Number(value);

    if (Number.isNaN(numericValue)) {
      return;
    }

    if (numericValue < 0) {
      return;
    }

    if (numericValue > maxMarks) {
      showMessage(
        "warning",
        `Maximum allowed marks are ${maxMarks}. You cannot enter more than ${maxMarks}.`
      );
      return;
    }

    setStudents((prev) =>
      prev.map((student, i) =>
        i === index
          ? { ...student, obtainedMarks: value }
          : student
      )
    );
  };

  /* =========================================================
     SGPA CALCULATION
  ========================================================= */
  const calculateSGPA = (subjectMap) => {
    if (!subjectMap) return 0;

    let totalMarks = 0;
    let obtainedMarks = 0;

    Object.values(subjectMap).forEach((subject) => {
      if (!subject || typeof subject !== "object") return;

      Object.values(subject).forEach((exam) => {
        if (
          exam &&
          typeof exam === "object" &&
          exam.totalMarks != null &&
          exam.obtainedMarks != null
        ) {
          totalMarks += Number(exam.totalMarks || 0);
          obtainedMarks += Number(exam.obtainedMarks || 0);
        }
      });
    });

    if (!totalMarks) return 0;

    return Number(
      ((obtainedMarks / totalMarks) * 10).toFixed(2)
    );
  };

  /* =========================================================
     SAVE ATTENDANCE + MARKS
  ========================================================= */
  const handleSaveAttendance = async () => {
    if (!canAdd) {
      showMessage(
        "warning",
        "You do not have Add permission to submit attendance/marks."
      );
      return;
    }

    if (!canAccessCollege(form.collegeId)) {
      showMessage(
        "danger",
        "You cannot submit attendance/marks for another college."
      );
      return;
    }

    if (!students.length) {
      showMessage("warning", "No pending students found.");
      return;
    }

    if (!selectedSubject) {
      showMessage("warning", "Subject data not found.");
      return;
    }

    if (isFaculty) {
      const scheduleAllowed = scheduleBelongsToCurrentFaculty({
        facultyId: selectedSubject.facultyId,
        facultyCode: selectedSubject.facultyCode
      });

      if (!scheduleAllowed) {
        showMessage(
          "danger",
          "You cannot submit marks for a subject that is not assigned to your faculty login."
        );
        return;
      }
    }

    const maxMarks = Number(selectedSubject.totalMarks || 0);

    for (const student of students) {
      if (
        student.attendance === "present" &&
        clean(student.obtainedMarks) === ""
      ) {
        showMessage(
          "warning",
          `Enter marks for ${student.studentName}.`
        );
        return;
      }

      const marks = Number(student.obtainedMarks || 0);

      if (
        student.attendance === "present" &&
        (Number.isNaN(marks) ||
          marks < 0 ||
          marks > maxMarks)
      ) {
        showMessage(
          "warning",
          `Marks for ${student.studentName} must be between 0 and ${maxMarks}.`
        );
        return;
      }
    }

    try {
      setSaving(true);

      const examType = selectedSubject.examName;
      const submittedAt = new Date().toLocaleString();
      let savedCount = 0;

      for (const student of students) {
        if (
          !student.registrationNumber ||
          student.registrationNumber === "-"
        ) {
          continue;
        }

        const docRef = doc(
          db,
          "exam_attendance",
          student.registrationNumber
        );

        const snap = await getDoc(docRef);

        let studentData = {
          registrationNumber: student.registrationNumber,
          rollNumber: student.rollNumber,
          studentName: student.studentName,
          studentId: student.studentId,
          collegeId: form.collegeId,
          departmentId: form.departmentId,
          branchId: form.branchId,
          session: form.session,
          section: form.section,
          semesters: {}
        };

        if (snap.exists()) {
          studentData = {
            ...studentData,
            ...snap.data()
          };
        }

        if (!studentData.semesters) {
          studentData.semesters = {};
        }

        if (!studentData.semesters[student.semester]) {
          studentData.semesters[student.semester] = {
            sgpa: 0,
            subjects: {}
          };
        }

        if (!studentData.semesters[student.semester].subjects) {
          studentData.semesters[student.semester].subjects = {};
        }

        if (
          !studentData.semesters[student.semester].subjects[
            selectedSubject.subjectCode
          ]
        ) {
          studentData.semesters[student.semester].subjects[
            selectedSubject.subjectCode
          ] = {
            subjectCode: selectedSubject.subjectCode,
            subjectName: selectedSubject.subjectName
          };
        }

        const subjectData =
          studentData.semesters[student.semester].subjects[
            selectedSubject.subjectCode
          ];

        const rowSubmittedOn =
          student.submittedOn || submittedAt;

        /* Keep old fields for backward compatibility. */
        subjectData.attendance = student.attendance;
        subjectData.examCategory = selectedSubject.examCategory;
        subjectData.submittedOn = rowSubmittedOn;

        /* Exam-specific data. */
        subjectData[examType] = {
          totalMarks: maxMarks,
          obtainedMarks:
            student.attendance === "present"
              ? Number(student.obtainedMarks || 0)
              : 0,
          attendance: student.attendance,
          submittedOn: rowSubmittedOn,
          examCategory: selectedSubject.examCategory,
          examScheduleId: selectedSubject.examScheduleId,
          examDate: selectedSubject.date,
          examTime: selectedSubject.time,
          roomNo: selectedSubject.roomNo || ""
        };

        studentData.semesters[student.semester].sgpa =
          calculateSGPA(
            studentData.semesters[student.semester].subjects
          );

        studentData.collegeId = form.collegeId;
        studentData.departmentId = form.departmentId;
        studentData.branchId = form.branchId;
        studentData.session = form.session;
        studentData.section = form.section;
        studentData.updatedAt = serverTimestamp();

        await setDoc(docRef, studentData);
        savedCount += 1;
      }

      setStudents([]);
      setSubmittedSkipped((prev) => prev + savedCount);

      showMessage(
        "success",
        `${savedCount} attendance/marks record(s) submitted successfully. They have been removed from this page and are now available on View Exam Marks.`
      );
    } catch (error) {
      console.error("Attendance save error:", error);
      showMessage(
        "danger",
        error.message ||
          "Could not save attendance and marks."
      );
    } finally {
      setSaving(false);
    }
  };

  /* =========================================================
     EXPORT CURRENT PENDING SHEET
  ========================================================= */
  const exportToExcel = () => {
    if (!canExport) {
      showMessage("warning", "You do not have Export permission.");
      return;
    }

    if (!canAccessCollege(form.collegeId)) {
      showMessage(
        "danger",
        "You cannot export another college's records."
      );
      return;
    }

    if (!selectedSubject) {
      showMessage(
        "warning",
        "Please select subject first."
      );
      return;
    }

    if (!students.length) {
      showMessage(
        "warning",
        "No pending students available to export."
      );
      return;
    }

    const collegeName =
      colleges.find((c) => c.id === form.collegeId)?.name ||
      colleges.find((c) => c.id === form.collegeId)?.collegeName ||
      "-";

    const departmentName =
      departments.find(
        (d) => d.id === form.departmentId
      )?.name || "-";

    const branchName =
      branches.find((b) => b.id === form.branchId)?.name ||
      "-";

    const wsData = [
      ["PENDING STUDENT EXAM ATTENDANCE & MARKS"],
      [],
      ["College", collegeName],
      ["Department", departmentName],
      ["Branch", branchName],
      ["Session", form.session || "-"],
      ["Semester/Year", form.schemeValue || "-"],
      ["Section", form.section || "-"],
      ["Exam", selectedSubject.examName || "-"],
      ["Subject Code", selectedSubject.subjectCode || "-"],
      ["Subject Name", selectedSubject.subjectName || "-"],
      ["Total Marks", selectedSubject.totalMarks || 0],
      [],
      [
        "S.No.",
        "Registration",
        "Roll No",
        "Name",
        "Email",
        "Semester",
        "Attendance",
        "Obtained Marks"
      ]
    ];

    students.forEach((student, index) => {
      wsData.push([
        index + 1,
        student.registrationNumber,
        student.rollNumber,
        student.studentName,
        student.email,
        student.semester,
        student.attendance,
        student.attendance === "present"
          ? student.obtainedMarks
          : 0
      ]);
    });

    const ws = XLSX.utils.aoa_to_sheet(wsData);
    ws["!cols"] = [
      { wch: 8 },
      { wch: 20 },
      { wch: 18 },
      { wch: 28 },
      { wch: 30 },
      { wch: 12 },
      { wch: 14 },
      { wch: 16 }
    ];

    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(
      wb,
      ws,
      "Pending Attendance"
    );

    XLSX.writeFile(
      wb,
      `${selectedSubject.subjectCode}_${selectedSubject.examName}_${form.section}_Pending.xlsx`
    );
  };

  const currentCollegeName =
    colleges.find((c) => c.id === form.collegeId)?.name ||
    colleges.find((c) => c.id === form.collegeId)?.collegeName ||
    currentERPUser?.collegeName ||
    "-";

  /* =========================================================
     LOADING / VIEW DENIED
  ========================================================= */
  if (permissionLoading || currentUserLoading) {
    return (
      <div className="container-fluid">
        <div className="page-header">
          <ol className="breadcrumb">
            <li className="breadcrumb-item">Examination</li>
            <li className="breadcrumb-item active">
              Attendance & Marks
            </li>
          </ol>
        </div>

        <div className="content-wrapper">
          <div className="card">
            <div className="card-body text-center py-5">
              <div className="spinner-border text-primary" role="status" />
              <div className="mt-2">
                Loading permissions and login scope...
              </div>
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
            <li className="breadcrumb-item">Examination</li>
            <li className="breadcrumb-item active">
              Attendance & Marks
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
                Active Role: <strong>{activeRole || "-"}</strong>
              </small>

              <small className="d-block">
                Page: <strong>{pagePath || "-"}</strong>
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
     Existing design retained; only mobile safety added.
  ========================================================= */
  return (
    <>
      <style>{`
        .exam-attendance-table {
          min-width: 980px;
        }

        .exam-attendance-actions {
          display: flex;
          flex-wrap: wrap;
          align-items: center;
          gap: 8px;
        }

        .exam-attendance-actions .btn {
          margin: 0 !important;
        }

        .exam-attendance-filter .form-control {
          min-width: 0;
        }

        @media (max-width: 767.98px) {
          .exam-attendance-card-header {
            align-items: flex-start !important;
          }

          .exam-attendance-actions {
            width: 100%;
            margin-top: 10px !important;
          }

          .exam-attendance-actions .btn {
            flex: 1 1 100%;
            width: 100%;
          }

          .exam-attendance-bulk-actions {
            width: 100%;
          }

          .exam-attendance-bulk-actions .btn {
            flex: 1 1 100%;
            width: 100%;
            margin-right: 0 !important;
          }

          .exam-attendance-table td,
          .exam-attendance-table th {
            white-space: nowrap;
          }
        }
      `}</style>

      <div className="container-fluid">
        <div className="page-header">
          <ol className="breadcrumb">
            <li className="breadcrumb-item">Examination</li>
            <li className="breadcrumb-item active">
              Attendance & Marks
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

              {!isSuperAdmin && scopedCollegeId && (
                <div className="alert alert-info py-2">
                  Showing exam attendance only for{" "}
                  <strong>{currentCollegeName}</strong>.
                  {isFaculty && (
                    <>
                      {" "}Logged-in Faculty:{" "}
                      <strong>
                        {currentERPUser?.name ||
                          currentERPUser?.fullName ||
                          currentERPUser?.email ||
                          "Current Faculty"}
                      </strong>
                      {currentFacultyCode
                        ? ` (${currentFacultyCode})`
                        : ""}
                      . Only your assigned exam schedules are available.
                    </>
                  )}
                </div>
              )}

              {!canAdd && (
                <div className="alert alert-info py-2">
                  This role has view-only access to pending exam attendance.
                  Attendance/marks entry and submission require Add permission.
                </div>
              )}

              {/* ================= FILTER CARD ================= */}
              <div className="card">
                <div className="card-header">
                  <div className="card-title">
                    <u>Exam Attendance & Marks Entry</u>
                  </div>
                </div>

                <div className="card-body">
                  <div className="row exam-attendance-filter">
                    <div className="col-xl-2 col-lg-3 col-md-4 col-sm-6 col-12 mb-3">
                      <label className="small font-weight-bold">
                        College
                      </label>

                      {isSuperAdmin ? (
                        <select
                          name="collegeId"
                          value={form.collegeId}
                          onChange={handleChange}
                          className="form-control"
                        >
                          <option value="">
                            Select College
                          </option>
                          {colleges.map((college) => (
                            <option
                              key={college.id}
                              value={college.id}
                            >
                              {college.name || college.collegeName}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <input
                          type="text"
                          className="form-control"
                          value={currentCollegeName}
                          readOnly
                        />
                      )}
                    </div>

                    <div className="col-xl-2 col-lg-3 col-md-4 col-sm-6 col-12 mb-3">
                      <label className="small font-weight-bold">
                        Department
                      </label>
                      <select
                        name="departmentId"
                        value={form.departmentId}
                        onChange={handleChange}
                        className="form-control"
                        disabled={!form.collegeId}
                      >
                        <option value="">
                          Select Department
                        </option>
                        {departments.map((department) => (
                          <option
                            key={department.id}
                            value={department.id}
                          >
                            {department.name || department.departmentName}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="col-xl-2 col-lg-3 col-md-4 col-sm-6 col-12 mb-3">
                      <label className="small font-weight-bold">
                        Branch
                      </label>
                      <select
                        name="branchId"
                        value={form.branchId}
                        onChange={handleChange}
                        className="form-control"
                        disabled={!form.departmentId}
                      >
                        <option value="">
                          Select Branch
                        </option>
                        {branches.map((branch) => (
                          <option
                            key={branch.id}
                            value={branch.id}
                          >
                            {branch.name || branch.branchName}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="col-xl-2 col-lg-3 col-md-4 col-sm-6 col-12 mb-3">
                      <label className="small font-weight-bold">
                        Session
                      </label>
                      <select
                        name="session"
                        value={form.session}
                        onChange={handleChange}
                        className="form-control"
                        disabled={!form.branchId}
                      >
                        <option value="">
                          Select Session
                        </option>
                        {sessions.map((session) => (
                          <option
                            key={session}
                            value={session}
                          >
                            {session}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="col-xl-2 col-lg-3 col-md-4 col-sm-6 col-12 mb-3">
                      <label className="small font-weight-bold">
                        {schemeType === "year"
                          ? "Year"
                          : "Semester"}
                      </label>
                      <select
                        name="schemeValue"
                        value={form.schemeValue}
                        onChange={handleChange}
                        className="form-control"
                        disabled={!form.session}
                      >
                        <option value="">
                          Select{" "}
                          {schemeType === "year"
                            ? "Year"
                            : "Semester"}
                        </option>
                        {schemeValues.map((value) => (
                          <option
                            key={value}
                            value={value}
                          >
                            {schemeType === "year"
                              ? `Year ${value}`
                              : `Semester ${value}`}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="col-xl-2 col-lg-3 col-md-4 col-sm-6 col-12 mb-3">
                      <label className="small font-weight-bold">
                        Section
                      </label>
                      <select
                        name="section"
                        value={form.section}
                        onChange={handleChange}
                        className="form-control"
                        disabled={!form.schemeValue}
                      >
                        <option value="">
                          Select Section
                        </option>
                        {sections.map((section) => (
                          <option
                            key={section}
                            value={section}
                          >
                            {section}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="col-xl-5 col-lg-6 col-md-8 col-sm-12 col-12 mb-3">
                      <label className="small font-weight-bold">
                        Exam / Subject
                      </label>
                      <select
                        name="subjectKey"
                        value={form.subjectKey}
                        onChange={handleChange}
                        className="form-control"
                        disabled={
                          !form.section ||
                          !availableSubjects.length
                        }
                      >
                        <option value="">
                          Select Exam / Subject
                        </option>

                        {availableSubjects.map((subject) => (
                          <option
                            key={subject.subjectKey}
                            value={subject.subjectKey}
                          >
                            {subject.totalMarks} Marks -{" "}
                            {subject.examName}
                            {subject.examCategory
                              ? ` (${subject.examCategory})`
                              : ""}
                            {" | "}
                            {subject.subjectCode} -{" "}
                            {subject.subjectName}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="col-xl-2 col-lg-3 col-md-4 col-sm-6 col-12 mb-3 d-flex align-items-end">
                      <button
                        onClick={loadStudents}
                        className="btn btn-primary w-100"
                        disabled={
                          loadingStudents ||
                          !form.subjectKey
                        }
                      >
                        {loadingStudents
                          ? "Loading..."
                          : "Load Pending Students"}
                      </button>
                    </div>
                  </div>

                  {selectedSubject && (
                    <div className="border bg-light p-3 mt-1">
                      <div className="row">
                        <div className="col-md-3 col-12 mb-1">
                          <strong>Exam:</strong>{" "}
                          {selectedSubject.examName}
                        </div>
                        <div className="col-md-3 col-12 mb-1">
                          <strong>Subject:</strong>{" "}
                          {selectedSubject.subjectCode} -{" "}
                          {selectedSubject.subjectName}
                        </div>
                        <div className="col-md-2 col-6 mb-1">
                          <strong>Date:</strong>{" "}
                          {selectedSubject.date || "-"}
                        </div>
                        <div className="col-md-2 col-6 mb-1">
                          <strong>Time:</strong>{" "}
                          {selectedSubject.time || "-"}
                        </div>
                        <div className="col-md-2 col-6 mb-1">
                          <strong>Marks:</strong>{" "}
                          {selectedSubject.totalMarks}
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              </div>

              {/* ================= PENDING / SUBMITTED NOTICE ================= */}
              {submittedSkipped > 0 && (
                <div className="alert alert-info mt-3">
                  <strong>{submittedSkipped}</strong>{" "}
                  previously submitted record(s) are hidden from this page.
                  They are available on{" "}
                  <strong>View Exam Marks</strong>.
                </div>
              )}

              {/* ================= STUDENT ENTRY TABLE ================= */}
              {loadingStudents ? (
                <div className="card mt-3">
                  <div className="card-body text-center py-5">
                    Loading students...
                  </div>
                </div>
              ) : students.length > 0 ? (
                <div className="card mt-3">
                  <div className="card-header d-flex flex-wrap align-items-center justify-content-between exam-attendance-card-header">
                    <div>
                      <div className="card-title mb-0">
                        <u>Pending Attendance & Marks</u>
                      </div>
                      <small className="text-muted">
                        Only records that have not yet been submitted for
                        this exam are displayed.
                      </small>
                    </div>

                    <div className="mt-2 mt-md-0 exam-attendance-actions">
                      {canExport && (
                        <button
                          className="btn btn-light btn-sm"
                          onClick={exportToExcel}
                        >
                          Export Current Sheet
                        </button>
                      )}

                      {canAdd && (
                        <button
                          className="btn btn-success btn-sm"
                          onClick={handleSaveAttendance}
                          disabled={saving}
                        >
                          {saving
                            ? "Submitting..."
                            : "Submit Attendance & Marks"}
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="card-body table-responsive">
                    {canAdd && (
                      <div className="d-flex flex-wrap mb-3 exam-attendance-bulk-actions">
                        <button
                          className="btn btn-sm btn-success mr-2 mb-2"
                          onClick={() =>
                            handleSelectAll("present")
                          }
                        >
                          All Present
                        </button>

                        <button
                          className="btn btn-sm btn-danger mb-2"
                          onClick={() =>
                            handleSelectAll("absent")
                          }
                        >
                          All Absent
                        </button>
                      </div>
                    )}

                    <table className="table table-bordered table-hover align-middle text-start exam-attendance-table">
                      <thead className="table-primary">
                        <tr>
                          <th style={{ width: 65 }}>
                            S.No.
                          </th>
                          <th>Registration</th>
                          <th>Roll No</th>
                          <th>Name</th>
                          <th>Email</th>
                          <th>Semester</th>
                          <th style={{ minWidth: 130 }}>
                            Attendance
                          </th>
                          <th style={{ minWidth: 145 }}>
                            Obtained Marks
                          </th>
                        </tr>
                      </thead>

                      <tbody>
                        {students.map(
                          (student, index) => (
                            <tr
                              key={
                                student.studentId ||
                                `${student.registrationNumber}-${index}`
                              }
                            >
                              <td>{index + 1}</td>
                              <td>
                                {student.registrationNumber}
                              </td>
                              <td>
                                {student.rollNumber}
                              </td>
                              <td>
                                <strong>
                                  {student.studentName}
                                </strong>
                              </td>
                              <td>{student.email}</td>
                              <td>
                                {student.semester}
                              </td>

                              <td>
                                <select
                                  className={`form-control form-control-sm ${
                                    student.attendance === "present"
                                      ? "border-success"
                                      : "border-danger"
                                  }`}
                                  value={student.attendance}
                                  disabled={!canAdd}
                                  onChange={(e) =>
                                    setStudentAttendance(
                                      index,
                                      e.target.value
                                    )
                                  }
                                >
                                  <option value="present">
                                    Present
                                  </option>
                                  <option value="absent">
                                    Absent
                                  </option>
                                </select>
                              </td>

                              <td>
                                {student.attendance === "present" ? (
                                  <div className="input-group input-group-sm">
                                    <input
                                      type="number"
                                      className="form-control"
                                      min="0"
                                      max={
                                        selectedSubject?.totalMarks ||
                                        0
                                      }
                                      step="0.01"
                                      placeholder="Marks"
                                      value={student.obtainedMarks}
                                      disabled={!canAdd}
                                      onKeyDown={(e) => {
                                        if (
                                          e.key === "e" ||
                                          e.key === "E" ||
                                          e.key === "+" ||
                                          e.key === "-"
                                        ) {
                                          e.preventDefault();
                                        }
                                      }}
                                      onWheel={(e) => e.currentTarget.blur()}
                                      onChange={(e) =>
                                        setStudentMarks(
                                          index,
                                          e.target.value
                                        )
                                      }
                                    />

                                    <div className="input-group-append">
                                      <span className="input-group-text">
                                        /{" "}
                                        {selectedSubject?.totalMarks ||
                                          0}
                                      </span>
                                    </div>
                                  </div>
                                ) : (
                                  <span className="badge badge-danger">
                                    Absent
                                  </span>
                                )}
                              </td>
                            </tr>
                          )
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              ) : form.subjectKey && !loadingStudents ? (
                <div className="card mt-3">
                  <div className="card-body text-center py-5">
                    <h6 className="mb-2">
                      No pending students to display
                    </h6>
                    <div className="text-muted">
                      Click <strong>Load Pending Students</strong>. If all
                      records have already been submitted, they will only
                      appear on the <strong>View Exam Marks</strong> page.
                    </div>
                  </div>
                </div>
              ) : null}
            </div>
          </div>
        </div>
      </div>
    </>
  );
};

export default AdminExamAttendance;

import React, { useEffect, useMemo, useState } from "react";
import {
  collection,
  doc,
  getDoc,
  getDocs,
  query,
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

const ViewExamMarks = () => {
  /* =========================================================
     PAGE PERMISSIONS
  ========================================================= */
  const {
    activeRole,
    pagePath,
    loading: permissionLoading,
    error: permissionError,
    canView,
    canExport
  } = usePagePermissions();

  const isSuperAdmin = normalizeRole(activeRole) === "superadmin";
  const isFaculty = normalizeRole(activeRole) === "faculty";
  const isStudent = normalizeRole(activeRole) === "student";

  /* =========================================================
     CURRENT ERP USER / SCOPE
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
    (typeof currentERPUser?.college === "string"
      ? currentERPUser.college
      : "") ||
    currentERPUser?.collegeName ||
    "";

  const currentFacultyCode =
    currentERPUser?.facultyCode ||
    currentERPUser?.employeeCode ||
    currentERPUser?.code ||
    "";

  const currentStudentRegistration =
    currentERPUser?.registrationCode ||
    currentERPUser?.registrationNumber ||
    currentERPUser?.regNo ||
    "";

  /* =========================================================
     MASTER / FILTER STATE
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

  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(false);

  const [searchTerm, setSearchTerm] = useState("");
  const [examFilter, setExamFilter] = useState("");
  const [subjectFilter, setSubjectFilter] = useState("");
  const [attendanceFilter, setAttendanceFilter] = useState("");

  const [message, setMessage] = useState({
    type: "",
    text: ""
  });

  const [form, setForm] = useState({
    collegeId: "",
    departmentId: "",
    branchId: "",
    session: "",
    schemeValue: "",
    section: ""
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
      data.sections.forEach((item) =>
        result.push(getSectionLabel(item))
      );
    }

    if (Array.isArray(data.sectionNames)) {
      data.sectionNames.forEach((item) =>
        result.push(getSectionLabel(item))
      );
    }

    if (data.section) {
      result.push(getSectionLabel(data.section));
    }

    if (data.sectionName) {
      result.push(getSectionLabel(data.sectionName));
    }

    return uniqueStrings(result);
  };

  const showMessage = (type, text) => {
    setMessage({ type, text });

    window.clearTimeout(window.__viewExamMarksMessageTimer);
    window.__viewExamMarksMessageTimer = window.setTimeout(() => {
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
    const currentIds = [
      currentERPUser?.id,
      currentERPUser?.firebaseUid,
      currentERPUser?.uid
    ]
      .filter(Boolean)
      .map(String);

    if (
      scheduleFacultyId &&
      currentIds.includes(String(scheduleFacultyId))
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

  const rowBelongsToCurrentStudent = (row = {}) => {
    if (!isStudent) return true;
    if (!currentERPUser) return false;

    if (
      currentERPUser.id &&
      row.studentId &&
      String(row.studentId) === String(currentERPUser.id)
    ) {
      return true;
    }

    if (
      currentStudentRegistration &&
      row.registrationNumber &&
      same(currentStudentRegistration, row.registrationNumber)
    ) {
      return true;
    }

    return false;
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
     RESET RESULT / ROLE STATE
  ========================================================= */
  const clearResults = () => {
    setRows([]);
    setSearchTerm("");
    setExamFilter("");
    setSubjectFilter("");
    setAttendanceFilter("");
  };

  const resetRoleSensitiveState = () => {
    setDepartments([]);
    setBranches([]);
    setSessions([]);
    setSections([]);
    setSchemeType("");
    setSchemeValues([]);
    clearResults();

    setForm({
      collegeId: "",
      departmentId: "",
      branchId: "",
      session: "",
      schemeValue: "",
      section: ""
    });
  };

  /* =========================================================
     MASTER LOAD
  ========================================================= */
  const loadInitialData = async () => {
    try {
      setScopeError("");
      resetRoleSensitiveState();

      /* SUPER ADMIN: all colleges */
      if (isSuperAdmin) {
        const [collegeSnap, departmentSnap, branchSnap] =
          await Promise.all([
            getDocs(collection(db, "colleges")),
            getDocs(collection(db, "departments")),
            getDocs(collection(db, "branches"))
          ]);

        setColleges(
          collegeSnap.docs.map((d) => ({ id: d.id, ...d.data() }))
        );

        setAllDepartments(
          departmentSnap.docs.map((d) => ({ id: d.id, ...d.data() }))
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

      const departmentSnap = await getDocs(
        query(
          collection(db, "departments"),
          where("collegeId", "==", ownCollege.id)
        )
      );

      const departmentList = departmentSnap.docs.map((d) => ({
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
      setScopedCollegeId(ownCollege.id);

      /* Student login: preload and lock own academic context. */
      if (isStudent) {
        const studentDepartmentId = clean(currentERPUser?.departmentId);
        const studentBranchId = clean(currentERPUser?.branchId);
        const studentSession = clean(currentERPUser?.session);
        const studentSchemeValue = clean(
          currentERPUser?.semesterOrYear ||
            currentERPUser?.schemeValue ||
            currentERPUser?.semester ||
            currentERPUser?.year
        );
        const studentSection = clean(currentERPUser?.section);

        const selectedDepartment = departmentList.find(
          (item) => item.id === studentDepartmentId
        );

        const selectedBranch = branchList.find(
          (item) => item.id === studentBranchId
        );

        const branchSchemeValues = Array.isArray(
          selectedBranch?.schemeValues
        )
          ? selectedBranch.schemeValues
          : [];

        const departmentSchemeValues = Array.isArray(
          selectedDepartment?.schemeValues
        )
          ? selectedDepartment.schemeValues
          : [];

        const resolvedSchemeType =
          clean(
            selectedBranch?.schemeType ||
              selectedDepartment?.schemeType
          ) || "semester";

        setBranches(
          branchList.filter(
            (branch) => branch.departmentId === studentDepartmentId
          )
        );

        setSchemeType(resolvedSchemeType);
        setSchemeValues(
          branchSchemeValues.length
            ? branchSchemeValues
            : departmentSchemeValues
        );

        setForm({
          collegeId: ownCollege.id,
          departmentId: studentDepartmentId,
          branchId: studentBranchId,
          session: studentSession,
          schemeValue: studentSchemeValue,
          section: studentSection
        });

        if (studentBranchId) {
          await loadSessions(studentBranchId, ownCollege.id);
        }

        if (
          studentBranchId &&
          studentSession &&
          studentSchemeValue
        ) {
          await loadSections({
            collegeId: ownCollege.id,
            departmentId: studentDepartmentId,
            branchId: studentBranchId,
            session: studentSession,
            schemeValue: studentSchemeValue
          });
        }

        return;
      }

      setForm({
        collegeId: ownCollege.id,
        departmentId: "",
        branchId: "",
        session: "",
        schemeValue: "",
        section: ""
      });
    } catch (error) {
      console.error("Master load error:", error);
      setScopeError("Could not load master data.");
      showMessage("danger", "Could not load master data.");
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
    isStudent,
    currentUserCollegeKey
  ]);

  /* =========================================================
     DEPENDENCY CHANGE
  ========================================================= */
  const handleChange = async (e) => {
    const { name, value } = e.target;

    if (isStudent) {
      return;
    }

    if (name === "collegeId") {
      if (!isSuperAdmin) return;

      setForm({
        collegeId: value,
        departmentId: "",
        branchId: "",
        session: "",
        schemeValue: "",
        section: ""
      });

      setDepartments(
        allDepartments.filter((department) => department.collegeId === value)
      );

      setBranches([]);
      setSessions([]);
      setSections([]);
      setSchemeType("");
      setSchemeValues([]);
      clearResults();
      return;
    }

    if (!canAccessCollege(form.collegeId)) {
      showMessage(
        "danger",
        "You cannot access another college's exam marks."
      );
      return;
    }

    if (name === "departmentId") {
      const department = allDepartments.find(
        (item) => item.id === value
      );

      setForm((prev) => ({
        ...prev,
        departmentId: value,
        branchId: "",
        session: "",
        schemeValue: "",
        section: ""
      }));

      setBranches(
        allBranches.filter(
          (branch) =>
            branch.departmentId === value &&
            (isSuperAdmin ||
              !branch.collegeId ||
              String(branch.collegeId) === String(form.collegeId))
        )
      );

      setSchemeType(clean(department?.schemeType) || "semester");
      setSchemeValues(
        Array.isArray(department?.schemeValues)
          ? department.schemeValues
          : []
      );

      setSessions([]);
      setSections([]);
      clearResults();
      return;
    }

    if (name === "branchId") {
      const branch = allBranches.find((item) => item.id === value);
      const department = allDepartments.find(
        (item) => item.id === form.departmentId
      );

      setForm((prev) => ({
        ...prev,
        branchId: value,
        session: "",
        schemeValue: "",
        section: ""
      }));

      const branchSchemeValues = Array.isArray(branch?.schemeValues)
        ? branch.schemeValues
        : [];

      const departmentSchemeValues = Array.isArray(
        department?.schemeValues
      )
        ? department.schemeValues
        : [];

      setSchemeType(
        clean(branch?.schemeType || department?.schemeType) ||
          "semester"
      );

      setSchemeValues(
        branchSchemeValues.length
          ? branchSchemeValues
          : departmentSchemeValues
      );

      setSessions([]);
      setSections([]);
      clearResults();

      if (value) {
        await loadSessions(value, form.collegeId);
      }

      return;
    }

    if (name === "session") {
      setForm((prev) => ({
        ...prev,
        session: value,
        schemeValue: "",
        section: ""
      }));

      setSections([]);
      clearResults();
      return;
    }

    if (name === "schemeValue") {
      const updatedForm = {
        ...form,
        schemeValue: value,
        section: ""
      };

      setForm(updatedForm);
      setSections([]);
      clearResults();

      if (value) {
        await loadSections(updatedForm);
      }

      return;
    }

    if (name === "section") {
      setForm((prev) => ({
        ...prev,
        section: value
      }));

      clearResults();
    }
  };

  /* =========================================================
     LOAD SESSIONS
  ========================================================= */
  const loadSessions = async (branchId, collegeId = form.collegeId) => {
    if (!branchId) {
      setSessions([]);
      return [];
    }

    if (!isSuperAdmin && !canAccessCollege(collegeId)) {
      setSessions([]);
      return [];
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
          .filter((d) => {
            const data = d.data();
            return (
              !data.collegeId ||
              String(data.collegeId) === String(collegeId)
            );
          })
          .map((d) => getSessionValue(d.data()))
          .filter(Boolean)
      );

      setSessions(values);
      return values;
    } catch (error) {
      console.error("Session load error:", error);
      setSessions([]);
      return [];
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
      return [];
    }

    if (!isSuperAdmin && !canAccessCollege(context.collegeId)) {
      setSections([]);
      return [];
    }

    try {
      const result = [];

      const snap = await getDocs(
        query(
          collection(db, "sessions"),
          where("branchId", "==", context.branchId)
        )
      );

      snap.docs.forEach((docSnap) => {
        const data = docSnap.data();

        const sessionMatches = same(
          getSessionValue(data),
          context.session
        );

        const recordScheme = getSchemeValue(data);

        const schemeMatches =
          !recordScheme || same(recordScheme, context.schemeValue);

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
              !recordSession || same(recordSession, context.session);

            const schemeMatches =
              !recordScheme || same(recordScheme, context.schemeValue);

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
          console.warn("Sections fallback unavailable:", fallbackError);
        }
      }

      const finalSections = uniqueStrings(result).sort((a, b) =>
        a.localeCompare(b, undefined, { numeric: true })
      );

      setSections(finalSections);
      return finalSections;
    } catch (error) {
      console.error("Sections load error:", error);
      setSections([]);
      return [];
    }
  };

  /* =========================================================
     FLATTEN exam_attendance DOCUMENTS
  ========================================================= */
  const flattenAttendanceDocument = (documentId, data) => {
    const flattened = [];

    Object.entries(data?.semesters || {}).forEach(
      ([semester, semesterData]) => {
        Object.entries(semesterData?.subjects || {}).forEach(
          ([subjectCodeKey, subjectData]) => {
            if (!subjectData || typeof subjectData !== "object") {
              return;
            }

            const subjectCode =
              clean(subjectData.subjectCode) || subjectCodeKey;

            const subjectName = clean(subjectData.subjectName);
            const legacyAttendance = clean(subjectData.attendance);
            const legacySubmittedOn = clean(subjectData.submittedOn);
            const legacyCategory = clean(subjectData.examCategory);

            Object.entries(subjectData).forEach(
              ([examName, examData]) => {
                if (
                  !examData ||
                  typeof examData !== "object" ||
                  Array.isArray(examData)
                ) {
                  return;
                }

                const isExamObject =
                  Object.prototype.hasOwnProperty.call(
                    examData,
                    "totalMarks"
                  ) ||
                  Object.prototype.hasOwnProperty.call(
                    examData,
                    "obtainedMarks"
                  );

                if (!isExamObject) return;

                const attendance =
                  clean(examData.attendance) ||
                  legacyAttendance ||
                  "present";

                const submittedOn =
                  clean(examData.submittedOn) ||
                  legacySubmittedOn ||
                  "-";

                const totalMarks = Number(examData.totalMarks || 0);
                const obtainedMarks = Number(
                  examData.obtainedMarks || 0
                );

                flattened.push({
                  id: `${documentId}__${semester}__${subjectCode}__${examName}`,
                  studentDocumentId: documentId,
                  registrationNumber:
                    clean(data.registrationNumber) || documentId,
                  rollNumber: clean(data.rollNumber),
                  studentName: clean(data.studentName),
                  studentId: clean(data.studentId),
                  collegeId: clean(data.collegeId),
                  departmentId: clean(data.departmentId),
                  branchId: clean(data.branchId),
                  session: clean(data.session),
                  section: clean(data.section),
                  semester: clean(semester),
                  subjectCode,
                  subjectName,
                  examName: clean(examName),
                  examCategory:
                    clean(examData.examCategory) || legacyCategory,
                  attendance,
                  totalMarks,
                  obtainedMarks,
                  percentage:
                    totalMarks > 0
                      ? ((obtainedMarks / totalMarks) * 100).toFixed(2)
                      : "0.00",
                  submittedOn,
                  examScheduleId: clean(examData.examScheduleId),
                  examDate: clean(examData.examDate),
                  examTime: clean(examData.examTime),
                  roomNo: clean(examData.roomNo),
                  sgpa: Number(semesterData?.sgpa || 0)
                });
              }
            );
          }
        );
      }
    );

    return flattened;
  };

  /* =========================================================
     FACULTY SCHEDULE ACCESS
  ========================================================= */
  const loadFacultyScheduleAccess = async (context) => {
    const result = {
      scheduleIds: new Set(),
      logicalKeys: new Set()
    };

    if (!isFaculty) return result;

    const scheduleSnap = await getDocs(
      query(
        collection(db, "exam_schedules"),
        where("branchId", "==", context.branchId)
      )
    );

    scheduleSnap.docs.forEach((scheduleDoc) => {
      const schedule = scheduleDoc.data();

      if (
        schedule.collegeId &&
        String(schedule.collegeId) !== String(context.collegeId)
      ) {
        return;
      }

      if (
        schedule.departmentId &&
        String(schedule.departmentId) !== String(context.departmentId)
      ) {
        return;
      }

      if (!same(schedule.session, context.session)) return;
      if (!same(schedule.schemeValue, context.schemeValue)) return;
      if (!scheduleBelongsToCurrentFaculty(schedule)) return;

      const scheduleSections = Array.isArray(schedule.sections)
        ? schedule.sections.map(getSectionLabel).filter(Boolean)
        : [];

      if (
        context.section &&
        scheduleSections.length &&
        !scheduleSections.some((section) => same(section, context.section))
      ) {
        return;
      }

      result.scheduleIds.add(scheduleDoc.id);

      (schedule.subjects || []).forEach((subject) => {
        const key = `${clean(schedule.examName).toLowerCase()}__${clean(
          subject.subjectCode
        ).toLowerCase()}`;

        result.logicalKeys.add(key);
      });
    });

    return result;
  };

  /* =========================================================
     LOAD SUBMITTED MARKS
  ========================================================= */
  const loadSubmittedMarks = async () => {
    if (!canView) {
      showMessage("warning", "You do not have View permission.");
      return;
    }

    if (!canAccessCollege(form.collegeId)) {
      showMessage(
        "danger",
        "You cannot view another college's exam marks."
      );
      return;
    }

    if (
      !form.collegeId ||
      !form.departmentId ||
      !form.branchId ||
      !form.session ||
      !form.schemeValue ||
      !form.section
    ) {
      showMessage(
        "warning",
        "Please select College, Department, Branch, Session, Semester/Year and Section."
      );
      return;
    }

    try {
      setLoading(true);
      setRows([]);

      const facultyAccess = isFaculty
        ? await loadFacultyScheduleAccess(form)
        : null;

      if (
        isFaculty &&
        !facultyAccess.scheduleIds.size &&
        !facultyAccess.logicalKeys.size
      ) {
        showMessage(
          "info",
          "No submitted marks were found for exam schedules assigned to this faculty login."
        );
        setRows([]);
        return;
      }

      const snap = await getDocs(
        query(
          collection(db, "exam_attendance"),
          where("branchId", "==", form.branchId)
        )
      );

      const flattened = [];

      snap.docs.forEach((docSnap) => {
        const data = docSnap.data();

        if (
          data.collegeId &&
          String(data.collegeId) !== String(form.collegeId)
        ) {
          return;
        }

        if (
          data.departmentId &&
          String(data.departmentId) !== String(form.departmentId)
        ) {
          return;
        }

        if (!same(data.session, form.session)) return;
        if (!same(data.section, form.section)) return;

        const studentRows = flattenAttendanceDocument(
          docSnap.id,
          data
        );

        studentRows.forEach((row) => {
          if (!same(row.semester, form.schemeValue)) return;
          if (!rowBelongsToCurrentStudent(row)) return;

          if (isFaculty) {
            const exactScheduleAllowed =
              row.examScheduleId &&
              facultyAccess.scheduleIds.has(row.examScheduleId);

            const logicalKey = `${clean(row.examName).toLowerCase()}__${clean(
              row.subjectCode
            ).toLowerCase()}`;

            const legacyAllowed =
              !row.examScheduleId &&
              facultyAccess.logicalKeys.has(logicalKey);

            if (!exactScheduleAllowed && !legacyAllowed) return;
          }

          flattened.push(row);
        });
      });

      flattened.sort((a, b) => {
        const rollCompare = clean(a.rollNumber).localeCompare(
          clean(b.rollNumber),
          undefined,
          { numeric: true }
        );

        if (rollCompare !== 0) return rollCompare;

        return clean(a.studentName).localeCompare(clean(b.studentName));
      });

      setRows(flattened);

      if (!flattened.length) {
        showMessage(
          "info",
          isStudent
            ? "No submitted exam attendance / marks were found for your login and selected context."
            : isFaculty
              ? "No submitted exam attendance / marks were found for your assigned exams in this selection."
              : "No submitted exam attendance / marks found for this selection."
        );
      }
    } catch (error) {
      console.error("Submitted marks load error:", error);
      showMessage(
        "danger",
        error.message || "Could not load submitted exam marks."
      );
    } finally {
      setLoading(false);
    }
  };

  /* =========================================================
     DERIVED FILTER OPTIONS
  ========================================================= */
  const examOptions = useMemo(
    () => uniqueStrings(rows.map((row) => row.examName)).sort(),
    [rows]
  );

  const subjectOptions = useMemo(() => {
    const map = new Map();

    rows.forEach((row) => {
      if (!row.subjectCode) return;

      const key = row.subjectCode.toLowerCase();

      if (!map.has(key)) {
        map.set(key, {
          code: row.subjectCode,
          label: `${row.subjectCode}${
            row.subjectName ? ` - ${row.subjectName}` : ""
          }`
        });
      }
    });

    return [...map.values()].sort((a, b) =>
      a.code.localeCompare(b.code, undefined, { numeric: true })
    );
  }, [rows]);

  /* =========================================================
     SEARCH / FILTER
  ========================================================= */
  const filteredRows = useMemo(() => {
    const search = clean(searchTerm).toLowerCase();

    return rows.filter((row) => {
      if (examFilter && !same(row.examName, examFilter)) {
        return false;
      }

      if (subjectFilter && !same(row.subjectCode, subjectFilter)) {
        return false;
      }

      if (
        attendanceFilter &&
        !same(row.attendance, attendanceFilter)
      ) {
        return false;
      }

      if (!search) return true;

      const haystack = [
        row.studentName,
        row.registrationNumber,
        row.rollNumber,
        row.subjectCode,
        row.subjectName,
        row.examName,
        row.examCategory,
        row.attendance,
        row.submittedOn,
        row.roomNo
      ]
        .join(" ")
        .toLowerCase();

      return haystack.includes(search);
    });
  }, [
    rows,
    searchTerm,
    examFilter,
    subjectFilter,
    attendanceFilter
  ]);

  /* =========================================================
     SUMMARY
  ========================================================= */
  const summary = useMemo(() => {
    const total = filteredRows.length;

    const present = filteredRows.filter((row) =>
      same(row.attendance, "present")
    ).length;

    const absent = filteredRows.filter((row) =>
      same(row.attendance, "absent")
    ).length;

    const percentageRows = filteredRows.filter(
      (row) => Number(row.totalMarks) > 0
    );

    const average = percentageRows.length
      ? (
          percentageRows.reduce(
            (sum, row) => sum + Number(row.percentage || 0),
            0
          ) / percentageRows.length
        ).toFixed(2)
      : "0.00";

    return {
      total,
      present,
      absent,
      average
    };
  }, [filteredRows]);

  /* =========================================================
     EXPORT
  ========================================================= */
  const exportExcel = () => {
    if (!canExport) {
      showMessage("warning", "You do not have Export permission.");
      return;
    }

    if (!canAccessCollege(form.collegeId)) {
      showMessage(
        "danger",
        "You cannot export another college's exam marks."
      );
      return;
    }

    if (!filteredRows.length) {
      showMessage(
        "warning",
        "No submitted marks available to export."
      );
      return;
    }

    const collegeName =
      colleges.find((college) => college.id === form.collegeId)?.name ||
      colleges.find((college) => college.id === form.collegeId)?.collegeName ||
      "-";

    const departmentName =
      departments.find(
        (department) => department.id === form.departmentId
      )?.name ||
      departments.find(
        (department) => department.id === form.departmentId
      )?.departmentName ||
      "-";

    const branchName =
      branches.find((branch) => branch.id === form.branchId)?.name ||
      branches.find((branch) => branch.id === form.branchId)?.branchName ||
      "-";

    const data = filteredRows.map((row, index) => ({
      "S.No.": index + 1,
      College: collegeName,
      Department: departmentName,
      Branch: branchName,
      Session: row.session,
      "Semester/Year": row.semester,
      Section: row.section,
      Registration: row.registrationNumber,
      "Roll No": row.rollNumber,
      Student: row.studentName,
      "Subject Code": row.subjectCode,
      Subject: row.subjectName,
      Exam: row.examName,
      "Exam Category": row.examCategory,
      Attendance: row.attendance,
      "Obtained Marks": row.obtainedMarks,
      "Total Marks": row.totalMarks,
      Percentage: `${row.percentage}%`,
      SGPA: row.sgpa,
      "Exam Date": row.examDate,
      "Exam Time": row.examTime,
      Room: row.roomNo,
      "Submitted On": row.submittedOn
    }));

    const ws = XLSX.utils.json_to_sheet(data);

    ws["!cols"] = [
      { wch: 8 },
      { wch: 24 },
      { wch: 24 },
      { wch: 18 },
      { wch: 14 },
      { wch: 16 },
      { wch: 10 },
      { wch: 20 },
      { wch: 16 },
      { wch: 26 },
      { wch: 16 },
      { wch: 28 },
      { wch: 20 },
      { wch: 18 },
      { wch: 12 },
      { wch: 16 },
      { wch: 14 },
      { wch: 14 },
      { wch: 10 },
      { wch: 14 },
      { wch: 12 },
      { wch: 14 },
      { wch: 22 }
    ];

    const wb = XLSX.utils.book_new();

    XLSX.utils.book_append_sheet(
      wb,
      ws,
      "Submitted Exam Marks"
    );

    XLSX.writeFile(
      wb,
      `View_Exam_Marks_${form.session}_${form.schemeValue}_${form.section}.xlsx`
    );
  };

  const exportCsv = () => {
    if (!canExport) {
      showMessage("warning", "You do not have Export permission.");
      return;
    }

    if (!canAccessCollege(form.collegeId)) {
      showMessage(
        "danger",
        "You cannot export another college's exam marks."
      );
      return;
    }

    if (!filteredRows.length) {
      showMessage(
        "warning",
        "No submitted marks available to export."
      );
      return;
    }

    const exportRows = filteredRows.map((row) => ({
      Registration: row.registrationNumber,
      "Roll No": row.rollNumber,
      Student: row.studentName,
      Semester: row.semester,
      Section: row.section,
      "Subject Code": row.subjectCode,
      Subject: row.subjectName,
      Exam: row.examName,
      Attendance: row.attendance,
      "Obtained Marks": row.obtainedMarks,
      "Total Marks": row.totalMarks,
      Percentage: row.percentage,
      "Submitted On": row.submittedOn
    }));

    const ws = XLSX.utils.json_to_sheet(exportRows);
    const csv = XLSX.utils.sheet_to_csv(ws);

    const blob = new Blob(["\uFEFF" + csv], {
      type: "text/csv;charset=utf-8;"
    });

    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");

    link.href = url;
    link.download = "Submitted_Exam_Marks.csv";
    link.click();

    URL.revokeObjectURL(url);
  };

  /* =========================================================
     RESET
  ========================================================= */
  const resetAll = async () => {
    clearResults();
    setSessions([]);
    setSections([]);
    setSchemeType("");
    setSchemeValues([]);

    if (isSuperAdmin) {
      setForm({
        collegeId: "",
        departmentId: "",
        branchId: "",
        session: "",
        schemeValue: "",
        section: ""
      });

      setDepartments([]);
      setBranches([]);
      return;
    }

    if (isStudent && currentERPUser && scopedCollegeId) {
      const studentDepartmentId = clean(currentERPUser?.departmentId);
      const studentBranchId = clean(currentERPUser?.branchId);
      const studentSession = clean(currentERPUser?.session);
      const studentSchemeValue = clean(
        currentERPUser?.semesterOrYear ||
          currentERPUser?.schemeValue ||
          currentERPUser?.semester ||
          currentERPUser?.year
      );
      const studentSection = clean(currentERPUser?.section);

      const selectedDepartment = allDepartments.find(
        (item) => item.id === studentDepartmentId
      );

      const selectedBranch = allBranches.find(
        (item) => item.id === studentBranchId
      );

      const branchSchemeValues = Array.isArray(
        selectedBranch?.schemeValues
      )
        ? selectedBranch.schemeValues
        : [];

      const departmentSchemeValues = Array.isArray(
        selectedDepartment?.schemeValues
      )
        ? selectedDepartment.schemeValues
        : [];

      setDepartments(allDepartments);
      setBranches(
        allBranches.filter(
          (branch) => branch.departmentId === studentDepartmentId
        )
      );
      setSchemeType(
        clean(
          selectedBranch?.schemeType ||
            selectedDepartment?.schemeType
        ) || "semester"
      );
      setSchemeValues(
        branchSchemeValues.length
          ? branchSchemeValues
          : departmentSchemeValues
      );

      setForm({
        collegeId: scopedCollegeId,
        departmentId: studentDepartmentId,
        branchId: studentBranchId,
        session: studentSession,
        schemeValue: studentSchemeValue,
        section: studentSection
      });

      if (studentBranchId) {
        await loadSessions(studentBranchId, scopedCollegeId);
      }

      if (studentBranchId && studentSession && studentSchemeValue) {
        await loadSections({
          collegeId: scopedCollegeId,
          departmentId: studentDepartmentId,
          branchId: studentBranchId,
          session: studentSession,
          schemeValue: studentSchemeValue
        });
      }

      return;
    }

    setForm({
      collegeId: scopedCollegeId,
      departmentId: "",
      branchId: "",
      session: "",
      schemeValue: "",
      section: ""
    });

    setDepartments(
      allDepartments.filter(
        (department) => department.collegeId === scopedCollegeId
      )
    );
    setBranches([]);
  };

  const currentCollegeName =
    colleges.find((college) => college.id === form.collegeId)?.name ||
    colleges.find((college) => college.id === form.collegeId)?.collegeName ||
    currentERPUser?.collegeName ||
    "-";

  /* =========================================================
     LOADING / ACCESS DENIED
  ========================================================= */
  if (permissionLoading || currentUserLoading) {
    return (
      <div className="container-fluid">
        <div className="page-header">
          <ol className="breadcrumb">
            <li className="breadcrumb-item">Examination</li>
            <li className="breadcrumb-item active">
              View Exam Marks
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
              View Exam Marks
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
     UI - ORIGINAL DESIGN RETAINED
  ========================================================= */
  return (
    <>
      <style>{`
        .view-exam-marks-table {
          min-width: 1250px;
        }

        .view-exam-marks-toolbar {
          display: flex;
          flex-wrap: wrap;
          gap: 8px;
          align-items: center;
        }

        .view-exam-marks-toolbar .btn {
          margin: 0 !important;
        }

        .view-exam-marks-filter .form-control {
          min-width: 0;
        }

        @media (max-width: 767.98px) {
          .view-exam-marks-header {
            align-items: flex-start !important;
          }

          .view-exam-marks-toolbar {
            width: 100%;
            margin-top: 10px !important;
          }

          .view-exam-marks-toolbar .btn {
            width: 100%;
            flex: 1 1 100%;
          }

          .view-exam-marks-summary .card-body {
            padding: 12px;
          }

          .view-exam-marks-table th,
          .view-exam-marks-table td {
            white-space: nowrap;
          }
        }
      `}</style>

      <div className="container-fluid">
        <div className="page-header">
          <ol className="breadcrumb">
            <li className="breadcrumb-item">Examination</li>
            <li className="breadcrumb-item active">
              View Exam Marks
            </li>
          </ol>
        </div>

        <div className="content-wrapper">
          <div className="row gutters">
            <div className="col-xl-12 col-lg-12 col-md-12 col-sm-12">
              {message.text && (
                <div className={`alert alert-${message.type} py-2`}>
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
                  Showing submitted exam marks only for{" "}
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
                      . Only marks from your assigned exam schedules are shown.
                    </>
                  )}

                  {isStudent && (
                    <>
                      {" "}Logged-in Student:{" "}
                      <strong>
                        {currentERPUser?.name ||
                          currentERPUser?.fullName ||
                          currentERPUser?.email ||
                          "Current Student"}
                      </strong>
                      {currentStudentRegistration
                        ? ` (${currentStudentRegistration})`
                        : ""}
                      . Only your own submitted marks are shown.
                    </>
                  )}
                </div>
              )}

              {!canExport && (
                <div className="alert alert-light py-2">
                  This role has View access only. Export requires Export permission.
                </div>
              )}

              {/* ================= FILTER CARD ================= */}
              <div className="card">
                <div className="card-header">
                  <div className="card-title">
                    <u>
                      Submitted Exam Attendance & Marks
                    </u>
                  </div>
                </div>

                <div className="card-body">
                  <div className="row view-exam-marks-filter">
                    <div className="col-xl-2 col-lg-3 col-md-4 col-sm-6 col-12 mb-3">
                      <label className="small font-weight-bold">
                        College
                      </label>

                      {isSuperAdmin ? (
                        <select
                          className="form-control"
                          name="collegeId"
                          value={form.collegeId}
                          onChange={handleChange}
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
                        className="form-control"
                        name="departmentId"
                        value={form.departmentId}
                        onChange={handleChange}
                        disabled={!form.collegeId || isStudent}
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
                        className="form-control"
                        name="branchId"
                        value={form.branchId}
                        onChange={handleChange}
                        disabled={!form.departmentId || isStudent}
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
                        className="form-control"
                        name="session"
                        value={form.session}
                        onChange={handleChange}
                        disabled={!form.branchId || isStudent}
                      >
                        <option value="">
                          Select Session
                        </option>
                        {sessions.map((session) => (
                          <option key={session} value={session}>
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
                        className="form-control"
                        name="schemeValue"
                        value={form.schemeValue}
                        onChange={handleChange}
                        disabled={!form.session || isStudent}
                      >
                        <option value="">
                          Select{" "}
                          {schemeType === "year"
                            ? "Year"
                            : "Semester"}
                        </option>

                        {schemeValues.map((value) => (
                          <option key={value} value={value}>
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
                        className="form-control"
                        name="section"
                        value={form.section}
                        onChange={handleChange}
                        disabled={!form.schemeValue || isStudent}
                      >
                        <option value="">
                          Select Section
                        </option>
                        {sections.map((section) => (
                          <option key={section} value={section}>
                            {section}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div className="view-exam-marks-toolbar">
                    <button
                      className="btn btn-primary"
                      onClick={loadSubmittedMarks}
                      disabled={loading}
                    >
                      {loading
                        ? "Loading..."
                        : isStudent
                          ? "Load My Submitted Marks"
                          : "Load Submitted Marks"}
                    </button>

                    <button
                      className="btn btn-light"
                      onClick={resetAll}
                      disabled={loading}
                    >
                      Reset
                    </button>
                  </div>
                </div>
              </div>

              {/* ================= RESULTS ================= */}
              {rows.length > 0 && (
                <>
                  {/* SUMMARY */}
                  <div className="row gutters mt-3 view-exam-marks-summary">
                    <div className="col-xl-3 col-lg-3 col-md-6 col-sm-6 col-6 mb-3">
                      <div className="card h-100">
                        <div className="card-body">
                          <small className="text-muted">
                            Visible Records
                          </small>
                          <h4 className="mb-0">
                            {summary.total}
                          </h4>
                        </div>
                      </div>
                    </div>

                    <div className="col-xl-3 col-lg-3 col-md-6 col-sm-6 col-6 mb-3">
                      <div className="card h-100">
                        <div className="card-body">
                          <small className="text-muted">
                            Present
                          </small>
                          <h4 className="mb-0 text-success">
                            {summary.present}
                          </h4>
                        </div>
                      </div>
                    </div>

                    <div className="col-xl-3 col-lg-3 col-md-6 col-sm-6 col-6 mb-3">
                      <div className="card h-100">
                        <div className="card-body">
                          <small className="text-muted">
                            Absent
                          </small>
                          <h4 className="mb-0 text-danger">
                            {summary.absent}
                          </h4>
                        </div>
                      </div>
                    </div>

                    <div className="col-xl-3 col-lg-3 col-md-6 col-sm-6 col-6 mb-3">
                      <div className="card h-100">
                        <div className="card-body">
                          <small className="text-muted">
                            Average %
                          </small>
                          <h4 className="mb-0">
                            {summary.average}%
                          </h4>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* TOOLBAR + TABLE */}
                  <div className="card">
                    <div className="card-header">
                      <div className="d-flex flex-wrap align-items-center justify-content-between w-100 view-exam-marks-header">
                        <div>
                          <div className="card-title mb-0">
                            <u>Submitted Marks Records</u>
                          </div>
                          <small className="text-muted">
                            Search, filter and export submitted attendance / marks.
                          </small>
                        </div>

                        {canExport && (
                          <div className="view-exam-marks-toolbar mt-2 mt-md-0">
                            <button
                              className="btn btn-success btn-sm"
                              onClick={exportExcel}
                            >
                              Export Excel
                            </button>

                            <button
                              className="btn btn-light btn-sm"
                              onClick={exportCsv}
                            >
                              Export CSV
                            </button>
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="card-body">
                      <div className="row mb-3">
                        <div className="col-xl-5 col-lg-5 col-md-12 col-12 mb-2">
                          <input
                            type="text"
                            className="form-control"
                            placeholder="Search student, registration, roll, subject, exam..."
                            value={searchTerm}
                            onChange={(e) =>
                              setSearchTerm(e.target.value)
                            }
                          />
                        </div>

                        <div className="col-xl-3 col-lg-3 col-md-4 col-12 mb-2">
                          <select
                            className="form-control"
                            value={examFilter}
                            onChange={(e) =>
                              setExamFilter(e.target.value)
                            }
                          >
                            <option value="">
                              All Exams
                            </option>
                            {examOptions.map((exam) => (
                              <option key={exam} value={exam}>
                                {exam}
                              </option>
                            ))}
                          </select>
                        </div>

                        <div className="col-xl-2 col-lg-2 col-md-4 col-12 mb-2">
                          <select
                            className="form-control"
                            value={subjectFilter}
                            onChange={(e) =>
                              setSubjectFilter(e.target.value)
                            }
                          >
                            <option value="">
                              All Subjects
                            </option>
                            {subjectOptions.map(({ code, label }) => (
                              <option key={code} value={code}>
                                {label}
                              </option>
                            ))}
                          </select>
                        </div>

                        <div className="col-xl-2 col-lg-2 col-md-4 col-12 mb-2">
                          <select
                            className="form-control"
                            value={attendanceFilter}
                            onChange={(e) =>
                              setAttendanceFilter(e.target.value)
                            }
                          >
                            <option value="">
                              All Attendance
                            </option>
                            <option value="present">
                              Present
                            </option>
                            <option value="absent">
                              Absent
                            </option>
                          </select>
                        </div>
                      </div>

                      <div className="table-responsive">
                        <table className="table table-bordered table-hover align-middle view-exam-marks-table">
                          <thead className="table-primary">
                            <tr>
                              <th>S.No.</th>
                              <th>Student</th>
                              <th>Registration</th>
                              <th>Roll No.</th>
                              <th>Subject</th>
                              <th>Exam</th>
                              <th>Attendance</th>
                              <th>Marks</th>
                              <th>%</th>
                              <th>SGPA</th>
                              <th>Exam Date/Time</th>
                              <th>Submitted On</th>
                            </tr>
                          </thead>

                          <tbody>
                            {filteredRows.length ? (
                              filteredRows.map((row, index) => (
                                <tr key={row.id}>
                                  <td>{index + 1}</td>

                                  <td>
                                    <strong>{row.studentName}</strong>
                                  </td>

                                  <td>{row.registrationNumber}</td>

                                  <td>{row.rollNumber}</td>

                                  <td style={{ minWidth: 180 }}>
                                    <strong>{row.subjectName}</strong>
                                    <div className="text-muted small">
                                      {row.subjectCode}
                                    </div>
                                  </td>

                                  <td style={{ minWidth: 150 }}>
                                    <strong>{row.examName}</strong>
                                    <div className="text-muted small">
                                      {row.examCategory}
                                    </div>
                                  </td>

                                  <td>
                                    <span
                                      className={`badge ${
                                        same(row.attendance, "present")
                                          ? "badge-success"
                                          : "badge-danger"
                                      }`}
                                    >
                                      {row.attendance}
                                    </span>
                                  </td>

                                  <td>
                                    <strong>{row.obtainedMarks}</strong>
                                    {" / "}
                                    {row.totalMarks}
                                  </td>

                                  <td>{row.percentage}%</td>

                                  <td>{row.sgpa}</td>

                                  <td>
                                    <div>{row.examDate || "-"}</div>
                                    <small className="text-muted">
                                      {row.examTime || "-"}
                                    </small>
                                  </td>

                                  <td style={{ minWidth: 170 }}>
                                    {row.submittedOn}
                                  </td>
                                </tr>
                              ))
                            ) : (
                              <tr>
                                <td
                                  colSpan="12"
                                  className="text-center py-4"
                                >
                                  No records match the current search/filter.
                                </td>
                              </tr>
                            )}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  </div>
                </>
              )}

              {!loading && !rows.length && form.section && (
                <div className="card mt-3">
                  <div className="card-body text-center py-5 text-muted">
                    {isStudent ? (
                      <>
                        Click <strong>Load My Submitted Marks</strong> to view your records.
                      </>
                    ) : (
                      <>
                        Select the academic context and click{" "}
                        <strong>Load Submitted Marks</strong> to view records.
                      </>
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </>
  );
};

export default ViewExamMarks;

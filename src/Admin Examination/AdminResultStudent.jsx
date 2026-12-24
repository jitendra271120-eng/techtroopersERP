import React, { useEffect, useMemo, useState } from "react";
import {
  collection,
  getDocs,
  query,
  where,
  doc,
  getDoc
} from "firebase/firestore";
import { onAuthStateChanged } from "firebase/auth";
import { auth, db } from "../firebase/firebase";
import { usePagePermissions } from "../hooks/usePagePermissions";
import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";
import * as XLSX from "xlsx";

const normalizeRole = (value) =>
  String(value || "")
    .trim()
    .toLowerCase()
    .replace(/[\s_-]/g, "");

const AdminResultStudent = () => {
  /* =========================================================
     PAGE PERMISSIONS
  ========================================================= */
  const {
    activeRole,
    pagePath,
    loading: permissionLoading,
    error: permissionError,
    canView,
    canExport,
    canDownload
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

  const [students, setStudents] = useState([]);
  const [loadingStudents, setLoadingStudents] = useState(false);

  /* =========================================================
     RESULT / MODAL STATE
  ========================================================= */
  const [resultData, setResultData] = useState(null);
  const [selectedStudent, setSelectedStudent] = useState(null);
  const [showResult, setShowResult] = useState(false);
  const [selectedSemester, setSelectedSemester] = useState("");

  /* =========================================================
     ADVANCED TABLE / REPORT STATE
  ========================================================= */
  const [searchTerm, setSearchTerm] = useState("");
  const [resultFilter, setResultFilter] = useState("all");
  const [sortBy, setSortBy] = useState("roll");
  const [rankList, setRankList] = useState([]);
  const [naacReport, setNaacReport] = useState(null);
  const [message, setMessage] = useState({ type: "", text: "" });
  const [downloadingId, setDownloadingId] = useState("");

  const [form, setForm] = useState({
    collegeId: "",
    departmentId: "",
    branchId: "",
    session: "",
    schemeValue: "",
    section: ""
  });

  /* =========================================================
     BASIC HELPERS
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

  const safeFileName = (value) =>
    clean(value || "student")
      .replace(/[\\/:*?"<>|]/g, "_")
      .replace(/\s+/g, "_");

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
      data.sections.forEach((item) => result.push(getSectionLabel(item)));
    }

    if (Array.isArray(data.sectionNames)) {
      data.sectionNames.forEach((item) =>
        result.push(getSectionLabel(item))
      );
    }

    if (data.section) result.push(getSectionLabel(data.section));
    if (data.sectionName) result.push(getSectionLabel(data.sectionName));

    return uniqueStrings(result);
  };

  const showMessage = (type, text) => {
    setMessage({ type, text });

    window.clearTimeout(window.__resultStudentMessageTimer);
    window.__resultStudentMessageTimer = window.setTimeout(() => {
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

  const studentMatchesCurrentLogin = (student = {}) => {
    if (!isStudent) return true;
    if (!currentERPUser) return false;

    if (
      currentERPUser.id &&
      student.studentId &&
      String(student.studentId) === String(currentERPUser.id)
    ) {
      return true;
    }

    if (
      currentStudentRegistration &&
      student.registrationNumber &&
      same(currentStudentRegistration, student.registrationNumber)
    ) {
      return true;
    }

    return false;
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
        const qCollege = query(
          collection(db, "colleges"),
          where(field, "==", currentUserCollegeKey)
        );

        const snap = await getDocs(qCollege);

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
     RESULT CALCULATION HELPERS
  ========================================================= */

  // Only objects containing marks are treated as exam records.
  // This safely ignores subjectName, subjectCode, attendance, etc.
  const isExamRecord = (value) =>
    value &&
    typeof value === "object" &&
    !Array.isArray(value) &&
    (Object.prototype.hasOwnProperty.call(value, "totalMarks") ||
      Object.prototype.hasOwnProperty.call(value, "obtainedMarks"));

  const getSubjectSummary = (subject = {}) => {
    let obtained = 0;
    let total = 0;
    let presentCount = 0;
    let absentCount = 0;
    const exams = [];

    Object.entries(subject).forEach(([examName, exam]) => {
      if (!isExamRecord(exam)) return;

      const examTotal = Number(exam.totalMarks || 0);
      const examObtained = Number(exam.obtainedMarks ?? 0);
      const attendance = clean(exam.attendance || subject.attendance || "present");

      obtained += examObtained;
      total += examTotal;

      if (same(attendance, "absent")) {
        absentCount += 1;
      } else {
        presentCount += 1;
      }

      exams.push({
        examName,
        totalMarks: examTotal,
        obtainedMarks: examObtained,
        attendance,
        submittedOn: clean(exam.submittedOn || subject.submittedOn),
        examCategory: clean(exam.examCategory || subject.examCategory),
        examDate: clean(exam.examDate),
        examTime: clean(exam.examTime),
        roomNo: clean(exam.roomNo)
      });
    });

    const percentage = total > 0 ? (obtained / total) * 100 : 0;

    return {
      subjectCode: clean(subject.subjectCode),
      subjectName: clean(subject.subjectName),
      attendance: clean(subject.attendance),
      obtained,
      total,
      percentage,
      presentCount,
      absentCount,
      exams
    };
  };

  const getSemesterSummary = (semesterData = {}) => {
    const subjects = Object.values(semesterData?.subjects || {}).map(
      getSubjectSummary
    );

    const obtained = subjects.reduce(
      (sum, subject) => sum + Number(subject.obtained || 0),
      0
    );

    const total = subjects.reduce(
      (sum, subject) => sum + Number(subject.total || 0),
      0
    );

    return {
      subjects,
      obtained,
      total,
      percentage: total > 0 ? (obtained / total) * 100 : 0,
      sgpa: Number(semesterData?.sgpa || 0)
    };
  };

  const calculateCGPA = (semesters = {}) => {
    const values = Object.values(semesters)
      .map((semester) => Number(semester?.sgpa || 0))
      .filter((value) => Number.isFinite(value));

    if (!values.length) return "0.00";

    return (
      values.reduce((sum, value) => sum + value, 0) / values.length
    ).toFixed(2);
  };

  const getSemesterKeys = (data) =>
    Object.keys(data?.semesters || {}).sort((a, b) =>
      a.localeCompare(b, undefined, { numeric: true })
    );

  /* =========================================================
     INITIAL MASTER DATA / ACTIVE-ROLE SCOPE
  ========================================================= */
  const loadInitialData = async () => {
    try {
      setScopeError("");
      setStudents([]);
      setRankList([]);
      setNaacReport(null);
      setShowResult(false);
      setResultData(null);
      setSelectedStudent(null);
      setSelectedSemester("");

      setDepartments([]);
      setBranches([]);
      setSessions([]);
      setSections([]);
      setSchemeType("");
      setSchemeValues([]);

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

        setForm({
          collegeId: "",
          departmentId: "",
          branchId: "",
          session: "",
          schemeValue: "",
          section: ""
        });

        return;
      }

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
      setScopedCollegeId(ownCollege.id);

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

        setBranches(
          branchList.filter(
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
      console.error("Master data load error:", error);
      setScopeError(
        "Could not load College / Department / Branch master data."
      );
      showMessage(
        "danger",
        "Could not load College / Department / Branch master data."
      );
    }
  };

  useEffect(() => {
    if (permissionLoading || currentUserLoading) return;

    if (!canView) {
      setStudents([]);
      setRankList([]);
      setNaacReport(null);
      setShowResult(false);
      return;
    }

    if (!isSuperAdmin && !currentUserCollegeKey) {
      setScopeError("No college is assigned to your ERP user account.");
      setStudents([]);
      setRankList([]);
      setNaacReport(null);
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
     FILTER DEPENDENCIES
  ========================================================= */
  const clearResults = () => {
    setStudents([]);
    setSearchTerm("");
    setResultFilter("all");
    setSortBy("roll");
    setRankList([]);
    setNaacReport(null);
  };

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
        allDepartments.filter(
          (department) => department.collegeId === value
        )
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
        "You cannot access another college's result data."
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
      const branch = allBranches.find(
        (item) => item.id === value
      );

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

      const branchSchemeValues = Array.isArray(
        branch?.schemeValues
      )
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

  const loadSessions = async (
    branchId,
    collegeId = form.collegeId
  ) => {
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
      showMessage("danger", "Could not load sessions.");
      return [];
    }
  };

  const loadSections = async (context) => {
    if (
      !context.branchId ||
      !context.session ||
      !context.schemeValue
    ) {
      setSections([]);
      return [];
    }

    if (
      !isSuperAdmin &&
      !canAccessCollege(context.collegeId)
    ) {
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
          !recordScheme ||
          same(recordScheme, context.schemeValue);

        const collegeMatches =
          !data.collegeId ||
          String(data.collegeId) ===
            String(context.collegeId);

        const departmentMatches =
          !data.departmentId ||
          String(data.departmentId) ===
            String(context.departmentId);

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
              String(data.collegeId) ===
                String(context.collegeId);

            const departmentMatches =
              !data.departmentId ||
              String(data.departmentId) ===
                String(context.departmentId);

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
            "Separate sections collection unavailable:",
            fallbackError
          );
        }
      }

      const finalSections = uniqueStrings(result).sort(
        (a, b) =>
          a.localeCompare(b, undefined, {
            numeric: true
          })
      );

      setSections(finalSections);
      return finalSections;
    } catch (error) {
      console.error("Section load error:", error);
      setSections([]);
      showMessage("danger", "Could not load sections.");
      return [];
    }
  };

  /* =========================================================
     FACULTY RESULT ACCESS
     Faculty can only see exam data from schedules assigned to
     the currently logged-in faculty for the selected context.
  ========================================================= */
  const loadFacultyScheduleAccess = async (context) => {
    const access = {
      scheduleIds: new Set(),
      logicalKeys: new Set()
    };

    if (!isFaculty) return access;

    const snap = await getDocs(
      query(
        collection(db, "exam_schedules"),
        where("branchId", "==", context.branchId)
      )
    );

    snap.docs.forEach((scheduleDoc) => {
      const schedule = scheduleDoc.data();

      if (
        schedule.collegeId &&
        String(schedule.collegeId) !==
          String(context.collegeId)
      ) {
        return;
      }

      if (
        schedule.departmentId &&
        String(schedule.departmentId) !==
          String(context.departmentId)
      ) {
        return;
      }

      if (!same(schedule.session, context.session)) return;

      if (
        !same(schedule.schemeValue, context.schemeValue)
      ) {
        return;
      }

      if (!scheduleBelongsToCurrentFaculty(schedule)) {
        return;
      }

      const scheduleSections = Array.isArray(
        schedule.sections
      )
        ? schedule.sections
            .map(getSectionLabel)
            .filter(Boolean)
        : [];

      if (
        context.section &&
        scheduleSections.length &&
        !scheduleSections.some((section) =>
          same(section, context.section)
        )
      ) {
        return;
      }

      access.scheduleIds.add(scheduleDoc.id);

      (schedule.subjects || []).forEach((subject) => {
        const logicalKey =
          `${clean(schedule.examName).toLowerCase()}__` +
          `${clean(subject.subjectCode).toLowerCase()}`;

        access.logicalKeys.add(logicalKey);
      });
    });

    return access;
  };

  const filterResultForFaculty = (
    data,
    facultyAccess,
    targetSemester = form.schemeValue
  ) => {
    if (!isFaculty || !data) return data;

    const sourceSemester =
      data?.semesters?.[targetSemester];

    if (!sourceSemester) {
      return {
        ...data,
        semesters: {}
      };
    }

    const filteredSubjects = {};

    Object.entries(
      sourceSemester.subjects || {}
    ).forEach(([subjectKey, subject]) => {
      if (!subject || typeof subject !== "object") return;

      const filteredSubject = {
        subjectCode:
          clean(subject.subjectCode) ||
          clean(subjectKey),
        subjectName: clean(subject.subjectName)
      };

      let hasAllowedExam = false;

      Object.entries(subject).forEach(
        ([examName, exam]) => {
          if (!isExamRecord(exam)) return;

          const exactScheduleAllowed =
            exam.examScheduleId &&
            facultyAccess.scheduleIds.has(
              clean(exam.examScheduleId)
            );

          const logicalKey =
            `${clean(examName).toLowerCase()}__` +
            `${clean(
              subject.subjectCode || subjectKey
            ).toLowerCase()}`;

          const legacyAllowed =
            !exam.examScheduleId &&
            facultyAccess.logicalKeys.has(logicalKey);

          if (
            exactScheduleAllowed ||
            legacyAllowed
          ) {
            filteredSubject[examName] = exam;
            hasAllowedExam = true;
          }
        }
      );

      if (hasAllowedExam) {
        const summary =
          getSubjectSummary(filteredSubject);

        filteredSubject.attendance =
          summary.absentCount > 0 &&
          summary.presentCount === 0
            ? "absent"
            : "present";

        filteredSubjects[subjectKey] =
          filteredSubject;
      }
    });

    const filteredSemester = {
      subjects: filteredSubjects
    };

    const summary =
      getSemesterSummary(filteredSemester);

    filteredSemester.sgpa =
      summary.total > 0
        ? Number(
            (
              (summary.obtained /
                summary.total) *
              10
            ).toFixed(2)
          )
        : 0;

    return {
      ...data,
      semesters: {
        [targetSemester]: filteredSemester
      }
    };
  };

  /* =========================================================
     LOAD STUDENTS + RESULT SUMMARY
  ========================================================= */
  const loadStudents = async () => {
    if (!canView) {
      showMessage(
        "warning",
        "You do not have View permission for this page."
      );
      return;
    }

    if (!canAccessCollege(form.collegeId)) {
      showMessage(
        "danger",
        "You cannot access another college's student results."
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
        "Please select all filters."
      );
      return;
    }

    try {
      setLoadingStudents(true);
      setStudents([]);
      setRankList([]);
      setNaacReport(null);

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
          "No exam schedules are assigned to this faculty login for the selected academic context."
        );
        return;
      }

      let baseStudents = [];

      if (isStudent) {
        const ownStudent = {
          studentId:
            currentERPUser?.id || "",
          studentName:
            currentERPUser?.name ||
            currentERPUser?.fullName ||
            "-",
          rollNumber:
            currentERPUser?.rollNumber || "-",
          registrationNumber:
            currentERPUser?.registrationCode ||
            currentERPUser?.registrationNumber ||
            currentERPUser?.regNo ||
            "-",
          email:
            currentERPUser?.email || "-",
          semester:
            currentERPUser?.semesterOrYear ||
            form.schemeValue ||
            "-"
        };

        const contextMatches =
          String(currentERPUser?.collegeId || scopedCollegeId) ===
            String(form.collegeId) &&
          same(
            currentERPUser?.departmentId,
            form.departmentId
          ) &&
          same(
            currentERPUser?.branchId,
            form.branchId
          ) &&
          same(
            currentERPUser?.session,
            form.session
          ) &&
          same(
            currentERPUser?.semesterOrYear ||
              currentERPUser?.schemeValue ||
              currentERPUser?.semester ||
              currentERPUser?.year,
            form.schemeValue
          ) &&
          same(
            currentERPUser?.section,
            form.section
          );

        if (contextMatches) {
          baseStudents = [ownStudent];
        }
      } else {
        const qStudents = query(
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

        const snap = await getDocs(qStudents);

        baseStudents = snap.docs.map((docSnap) => ({
          studentId: docSnap.id,
          studentName: docSnap.data().name || "-",
          rollNumber: docSnap.data().rollNumber || "-",
          registrationNumber:
            docSnap.data().registrationCode ||
            docSnap.data().registrationNumber ||
            "-",
          email: docSnap.data().email || "-",
          semester:
            docSnap.data().semesterOrYear || "-"
        }));
      }

      baseStudents = baseStudents.filter(
        studentMatchesCurrentLogin
      );

      const enriched = await Promise.all(
        baseStudents.map(async (student) => {
          if (
            !student.registrationNumber ||
            student.registrationNumber === "-"
          ) {
            return {
              ...student,
              hasResult: false,
              resultData: null,
              currentSgpa: 0,
              cgpa: 0,
              currentPercentage: 0,
              currentObtained: 0,
              currentTotal: 0
            };
          }

          try {
            const resultSnap = await getDoc(
              doc(
                db,
                "exam_attendance",
                student.registrationNumber
              )
            );

            if (!resultSnap.exists()) {
              return {
                ...student,
                hasResult: false,
                resultData: null,
                currentSgpa: 0,
                cgpa: 0,
                currentPercentage: 0,
                currentObtained: 0,
                currentTotal: 0
              };
            }

            let data = resultSnap.data();

            if (
              data.collegeId &&
              String(data.collegeId) !==
                String(form.collegeId)
            ) {
              return {
                ...student,
                hasResult: false,
                resultData: null,
                currentSgpa: 0,
                cgpa: 0,
                currentPercentage: 0,
                currentObtained: 0,
                currentTotal: 0
              };
            }

            if (
              isFaculty
            ) {
              data = filterResultForFaculty(
                data,
                facultyAccess,
                form.schemeValue
              );
            }

            const currentSem =
              data?.semesters?.[form.schemeValue];

            const currentSummary =
              getSemesterSummary(
                currentSem || {}
              );

            const hasResult =
              Boolean(currentSem) &&
              currentSummary.total > 0;

            return {
              ...student,
              hasResult,
              resultData: data,
              currentSgpa: hasResult
                ? Number(currentSem?.sgpa || 0)
                : 0,
              cgpa: hasResult
                ? Number(
                    calculateCGPA(
                      data?.semesters || {}
                    )
                  )
                : 0,
              currentPercentage:
                currentSummary.percentage,
              currentObtained:
                currentSummary.obtained,
              currentTotal:
                currentSummary.total
            };
          } catch (error) {
            console.warn(
              "Could not load result for:",
              student.registrationNumber,
              error
            );

            return {
              ...student,
              hasResult: false,
              resultData: null,
              currentSgpa: 0,
              cgpa: 0,
              currentPercentage: 0,
              currentObtained: 0,
              currentTotal: 0
            };
          }
        })
      );

      const finalStudents = isFaculty
        ? enriched.filter(
            (student) => student.hasResult
          )
        : enriched;

      setStudents(finalStudents);

      if (!finalStudents.length) {
        showMessage(
          "info",
          isStudent
            ? "No result was found for your login and academic context."
            : isFaculty
              ? "No submitted result data was found for exams assigned to this faculty login."
              : "No active students found for this academic selection."
        );
      }
    } catch (error) {
      console.error(
        "Student load error:",
        error
      );

      showMessage(
        "danger",
        error.message ||
          "Could not load students."
      );
    } finally {
      setLoadingStudents(false);
    }
  };

  /* =========================================================
     SEARCH / FILTER / SORT
  ========================================================= */
  const filteredStudents = useMemo(() => {
    const term = clean(searchTerm).toLowerCase();

    let data = students.filter((student) => {
      if (resultFilter === "withResult" && !student.hasResult) {
        return false;
      }

      if (resultFilter === "withoutResult" && student.hasResult) {
        return false;
      }

      if (!term) return true;

      const haystack = [
        student.studentName,
        student.registrationNumber,
        student.rollNumber,
        student.email,
        student.semester
      ]
        .join(" ")
        .toLowerCase();

      return haystack.includes(term);
    });

    data = [...data].sort((a, b) => {
      if (sortBy === "name") {
        return clean(a.studentName).localeCompare(clean(b.studentName));
      }

      if (sortBy === "sgpaHigh") {
        return Number(b.currentSgpa || 0) - Number(a.currentSgpa || 0);
      }

      if (sortBy === "percentageHigh") {
        return (
          Number(b.currentPercentage || 0) -
          Number(a.currentPercentage || 0)
        );
      }

      return clean(a.rollNumber).localeCompare(
        clean(b.rollNumber),
        undefined,
        { numeric: true }
      );
    });

    return data;
  }, [students, searchTerm, resultFilter, sortBy]);

  const listSummary = useMemo(() => {
    const total = students.length;
    const withResult = students.filter((student) => student.hasResult).length;
    const withoutResult = total - withResult;

    const resultStudents = students.filter(
      (student) => student.hasResult
    );

    const averageSgpa = resultStudents.length
      ? (
          resultStudents.reduce(
            (sum, student) =>
              sum + Number(student.currentSgpa || 0),
            0
          ) / resultStudents.length
        ).toFixed(2)
      : "0.00";

    return {
      total,
      withResult,
      withoutResult,
      averageSgpa
    };
  }, [students]);

  /* =========================================================
     RESULT FETCH / VIEW
  ========================================================= */
  const fetchStudentResult = async (student) => {
    if (!canView) {
      showMessage(
        "warning",
        "You do not have View permission for this page."
      );
      return null;
    }

    if (!studentMatchesCurrentLogin(student)) {
      showMessage(
        "danger",
        "You cannot view another student's result."
      );
      return null;
    }

    if (student?.resultData) {
      return student.resultData;
    }

    if (
      !student?.registrationNumber ||
      student.registrationNumber === "-"
    ) {
      return null;
    }

    const snap = await getDoc(
      doc(
        db,
        "exam_attendance",
        student.registrationNumber
      )
    );

    if (!snap.exists()) return null;

    let data = snap.data();

    if (
      data.collegeId &&
      !canAccessCollege(data.collegeId)
    ) {
      showMessage(
        "danger",
        "You cannot access another college's result."
      );
      return null;
    }

    if (isFaculty) {
      const facultyAccess =
        await loadFacultyScheduleAccess(form);

      data = filterResultForFaculty(
        data,
        facultyAccess,
        form.schemeValue
      );
    }

    return data;
  };

  const openResultPopup = async (student) => {
    if (!canView) {
      showMessage(
        "warning",
        "You do not have View permission."
      );
      return;
    }

    if (!studentMatchesCurrentLogin(student)) {
      showMessage(
        "danger",
        "You cannot view another student's result."
      );
      return;
    }

    try {
      const data = await fetchStudentResult(student);

      if (!data) {
        showMessage(
          "warning",
          `No result found for ${student.studentName}.`
        );
        return;
      }

      const semesterKeys = getSemesterKeys(data);

      setSelectedStudent(student);
      setResultData(data);
      setSelectedSemester(
        semesterKeys.includes(form.schemeValue)
          ? form.schemeValue
          : semesterKeys[0] || ""
      );
      setShowResult(true);
    } catch (error) {
      console.error("Open result error:", error);
      showMessage(
        "danger",
        "Could not load the student result."
      );
    }
  };

  /* =========================================================
     PROFESSIONAL INDIVIDUAL PDF
  ========================================================= */
  const downloadStudentPDF = async (
    student,
    semesterOnly = null,
    silent = false
  ) => {
    if (!canDownload) {
      if (!silent) {
        showMessage(
          "warning",
          "You do not have Download permission."
        );
      }
      return;
    }

    if (!studentMatchesCurrentLogin(student)) {
      if (!silent) {
        showMessage(
          "danger",
          "You cannot download another student's result."
        );
      }
      return;
    }

    try {
      setDownloadingId(`${student.studentId || student.registrationNumber}-pdf`);

      const data = await fetchStudentResult(student);

      if (!data) {
        if (!silent) {
          showMessage(
            "warning",
            `No result found for ${student.studentName}.`
          );
        }
        return;
      }

      const pdf = new jsPDF({
        orientation: "portrait",
        unit: "mm",
        format: "a4"
      });

      const pageWidth = pdf.internal.pageSize.getWidth();
      const margin = 14;

      pdf.setFont("helvetica", "bold");
      pdf.setFontSize(16);
      pdf.text("STUDENT RESULT REPORT", pageWidth / 2, 16, {
        align: "center"
      });

      pdf.setFont("helvetica", "normal");
      pdf.setFontSize(9);

      const collegeName =
        colleges.find((c) => c.id === form.collegeId)?.name || "";

      const departmentName =
        departments.find((d) => d.id === form.departmentId)?.name || "";

      const branchName =
        branches.find((b) => b.id === form.branchId)?.name || "";

      let y = 25;

      if (collegeName) {
        pdf.setFont("helvetica", "bold");
        pdf.setFontSize(11);
        pdf.text(collegeName, pageWidth / 2, y, {
          align: "center"
        });
        y += 6;
      }

      pdf.setFont("helvetica", "normal");
      pdf.setFontSize(9);

      const infoRows = [
        ["Student Name", data.studentName || student.studentName || "-"],
        [
          "Registration",
          data.registrationNumber || student.registrationNumber || "-"
        ],
        ["Roll Number", data.rollNumber || student.rollNumber || "-"],
        ["Department", departmentName || "-"],
        ["Branch", branchName || "-"],
        ["Session", data.session || form.session || "-"],
        ["Section", data.section || form.section || "-"],
        ["Overall CGPA", calculateCGPA(data.semesters || {})]
      ];

      autoTable(pdf, {
        startY: y,
        body: infoRows,
        theme: "grid",
        margin: { left: margin, right: margin },
        styles: {
          fontSize: 8.5,
          cellPadding: 2.2
        },
        columnStyles: {
          0: { fontStyle: "bold", cellWidth: 38 }
        }
      });

      y = pdf.lastAutoTable.finalY + 8;

      const semesterKeys = semesterOnly
        ? [String(semesterOnly)]
        : getSemesterKeys(data);

      semesterKeys.forEach((semester, semesterIndex) => {
        const semesterData = data?.semesters?.[semester];
        if (!semesterData) return;

        const summary = getSemesterSummary(semesterData);

        if (semesterIndex > 0 && y > 215) {
          pdf.addPage();
          y = 18;
        }

        pdf.setFont("helvetica", "bold");
        pdf.setFontSize(11);
        pdf.text(
          `${schemeType === "year" ? "Year" : "Semester"} ${semester}`,
          margin,
          y
        );
        y += 5;

        const subjectRows = summary.subjects.map((subject) => [
          `${subject.subjectName || "-"}${
            subject.subjectCode ? ` (${subject.subjectCode})` : ""
          }`,
          String(subject.obtained),
          String(subject.total),
          `${subject.percentage.toFixed(2)}%`
        ]);

        autoTable(pdf, {
          startY: y,
          head: [["Subject", "Obtained", "Total", "%"]],
          body: subjectRows,
          theme: "grid",
          margin: { left: margin, right: margin },
          styles: {
            fontSize: 8,
            cellPadding: 2
          },
          headStyles: {
            fontStyle: "bold"
          },
          columnStyles: {
            0: { cellWidth: 92 },
            1: { halign: "center" },
            2: { halign: "center" },
            3: { halign: "center" }
          }
        });

        y = pdf.lastAutoTable.finalY + 5;

        pdf.setFont("helvetica", "normal");
        pdf.setFontSize(9);
        pdf.text(
          `Semester Total: ${summary.obtained}/${summary.total}`,
          margin,
          y
        );

        pdf.text(
          `Percentage: ${summary.percentage.toFixed(2)}%`,
          margin + 65,
          y
        );

        pdf.text(
          `SGPA: ${Number(semesterData.sgpa || 0).toFixed(2)}`,
          margin + 125,
          y
        );

        y += 10;
      });

      pdf.setFontSize(8);
      pdf.setTextColor(100);
      pdf.text(
        `Generated on ${new Date().toLocaleString()}`,
        margin,
        pdf.internal.pageSize.getHeight() - 10
      );

      const suffix = semesterOnly
        ? `_Sem_${semesterOnly}`
        : "_Complete_Result";

      pdf.save(
        `${safeFileName(
          student.registrationNumber || student.studentName
        )}${suffix}.pdf`
      );
    } catch (error) {
      console.error("PDF download error:", error);
      if (!silent) {
        showMessage("danger", "Could not create the PDF.");
      }
    } finally {
      setDownloadingId("");
    }
  };

  /* =========================================================
     INDIVIDUAL STUDENT EXCEL
  ========================================================= */
  const downloadStudentExcel = async (student) => {
    if (!canExport) {
      showMessage(
        "warning",
        "You do not have Export permission."
      );
      return;
    }

    if (!studentMatchesCurrentLogin(student)) {
      showMessage(
        "danger",
        "You cannot export another student's result."
      );
      return;
    }

    try {
      setDownloadingId(
        `${student.studentId || student.registrationNumber}-excel`
      );

      const data = await fetchStudentResult(student);

      if (!data) {
        showMessage(
          "warning",
          `No result found for ${student.studentName}.`
        );
        return;
      }

      const workbook = XLSX.utils.book_new();

      const infoRows = [
        ["STUDENT RESULT RECORD"],
        [],
        ["Student Name", data.studentName || student.studentName || "-"],
        [
          "Registration Number",
          data.registrationNumber || student.registrationNumber || "-"
        ],
        ["Roll Number", data.rollNumber || student.rollNumber || "-"],
        ["Session", data.session || form.session || "-"],
        ["Section", data.section || form.section || "-"],
        ["CGPA", calculateCGPA(data.semesters || {})]
      ];

      const infoSheet = XLSX.utils.aoa_to_sheet(infoRows);
      infoSheet["!cols"] = [{ wch: 24 }, { wch: 35 }];

      XLSX.utils.book_append_sheet(
        workbook,
        infoSheet,
        "Student Info"
      );

      getSemesterKeys(data).forEach((semester) => {
        const semesterData = data?.semesters?.[semester];
        if (!semesterData) return;

        const summary = getSemesterSummary(semesterData);
        const rows = [];

        summary.subjects.forEach((subject) => {
          if (subject.exams.length) {
            subject.exams.forEach((exam) => {
              rows.push({
                "Subject Code": subject.subjectCode,
                Subject: subject.subjectName,
                Exam: exam.examName,
                "Exam Category": exam.examCategory,
                Attendance: exam.attendance,
                "Obtained Marks": exam.obtainedMarks,
                "Total Marks": exam.totalMarks,
                Percentage:
                  exam.totalMarks > 0
                    ? (
                        (exam.obtainedMarks / exam.totalMarks) *
                        100
                      ).toFixed(2)
                    : "0.00",
                "Exam Date": exam.examDate,
                "Exam Time": exam.examTime,
                "Submitted On": exam.submittedOn
              });
            });
          } else {
            rows.push({
              "Subject Code": subject.subjectCode,
              Subject: subject.subjectName,
              Exam: "-",
              "Exam Category": "-",
              Attendance: subject.attendance || "-",
              "Obtained Marks": subject.obtained,
              "Total Marks": subject.total,
              Percentage: subject.percentage.toFixed(2),
              "Exam Date": "-",
              "Exam Time": "-",
              "Submitted On": "-"
            });
          }
        });

        rows.push({});
        rows.push({
          Subject: "SEMESTER TOTAL",
          "Obtained Marks": summary.obtained,
          "Total Marks": summary.total,
          Percentage: summary.percentage.toFixed(2)
        });
        rows.push({
          Subject: "SGPA",
          "Obtained Marks": Number(semesterData.sgpa || 0)
        });

        const sheet = XLSX.utils.json_to_sheet(rows);
        sheet["!cols"] = [
          { wch: 16 },
          { wch: 30 },
          { wch: 22 },
          { wch: 18 },
          { wch: 14 },
          { wch: 16 },
          { wch: 14 },
          { wch: 14 },
          { wch: 14 },
          { wch: 12 },
          { wch: 24 }
        ];

        XLSX.utils.book_append_sheet(
          workbook,
          sheet,
          `Sem ${semester}`.slice(0, 31)
        );
      });

      XLSX.writeFile(
        workbook,
        `${safeFileName(
          student.registrationNumber || student.studentName
        )}_Complete_Result.xlsx`
      );
    } catch (error) {
      console.error("Excel download error:", error);
      showMessage("danger", "Could not create the Excel file.");
    } finally {
      setDownloadingId("");
    }
  };

  /* =========================================================
     BULK MARKSHEET PDF - PRESERVES EXISTING FEATURE
  ========================================================= */
  const generateAllMarksheet = async () => {
    if (!canDownload) {
      showMessage(
        "warning",
        "You do not have Download permission."
      );
      return;
    }

    const resultStudents = filteredStudents.filter(
      (student) => student.hasResult
    );

    if (!resultStudents.length) {
      showMessage(
        "warning",
        "No result-bearing students are available for PDF generation."
      );
      return;
    }

    const proceed = window.confirm(
      `Generate ${resultStudents.length} individual PDF marksheet(s) for ${schemeType === "year" ? "Year" : "Semester"} ${form.schemeValue}?`
    );

    if (!proceed) return;

    for (const student of resultStudents) {
      await downloadStudentPDF(student, form.schemeValue, true);
    }

    showMessage(
      "success",
      `${resultStudents.length} marksheet PDF download(s) processed.`
    );
  };

  /* =========================================================
     TABULATION SHEET - PRESERVES / IMPROVES EXISTING FEATURE
  ========================================================= */
  const generateTabulationSheet = () => {
    if (!canExport) {
      showMessage(
        "warning",
        "You do not have Export permission."
      );
      return;
    }

    const data = [];

    students.forEach((student) => {
      const result = student.resultData;
      const sem = result?.semesters?.[form.schemeValue];

      if (!sem) return;

      const row = {
        Roll: student.rollNumber,
        Registration: student.registrationNumber,
        Name: student.studentName,
        SGPA: Number(sem.sgpa || 0)
      };

      Object.values(sem.subjects || {}).forEach((subject) => {
        const summary = getSubjectSummary(subject);
        row[summary.subjectCode || summary.subjectName || "Subject"] =
          summary.obtained;
      });

      data.push(row);
    });

    if (!data.length) {
      showMessage("warning", "No result data is available.");
      return;
    }

    const ws = XLSX.utils.json_to_sheet(data);
    const wb = XLSX.utils.book_new();

    XLSX.utils.book_append_sheet(wb, ws, "Result");

    XLSX.writeFile(
      wb,
      `Result_Tabulation_${form.session}_${form.schemeValue}_${form.section}.xlsx`
    );
  };

  /* =========================================================
     NAAC REPORT - PRESERVES EXISTING FEATURE
  ========================================================= */
  const generateNAACReport = () => {
    let appeared = 0;
    let passed = 0;
    let sgpaTotal = 0;

    students.forEach((student) => {
      const sem =
        student.resultData?.semesters?.[form.schemeValue];

      if (!sem) return;

      appeared += 1;
      sgpaTotal += Number(sem.sgpa || 0);

      if (Number(sem.sgpa || 0) >= 4) {
        passed += 1;
      }
    });

    if (!appeared) {
      setNaacReport(null);
      showMessage(
        "warning",
        "No result records are available for NAAC calculation."
      );
      return;
    }

    const passPercent = (passed / appeared) * 100;
    const avgSGPA = sgpaTotal / appeared;

    setNaacReport({
      appeared,
      passed,
      failed: appeared - passed,
      passPercent: passPercent.toFixed(2),
      avgSGPA: avgSGPA.toFixed(2)
    });
  };

  /* =========================================================
     RANK LIST - PRESERVES / IMPROVES EXISTING FEATURE
  ========================================================= */
  const generateRankList = () => {
    const list = students
      .filter((student) => student.hasResult)
      .map((student) => ({
        name: student.studentName,
        roll: student.rollNumber,
        registration: student.registrationNumber,
        sgpa: Number(student.currentSgpa || 0),
        percentage: Number(student.currentPercentage || 0)
      }))
      .sort((a, b) => {
        if (b.sgpa !== a.sgpa) return b.sgpa - a.sgpa;
        return b.percentage - a.percentage;
      });

    setRankList(list);

    if (!list.length) {
      showMessage("warning", "No result data is available for ranking.");
    }
  };

  /* =========================================================
     EXPORT SEARCHED / FILTERED STUDENT LIST
  ========================================================= */
  const exportStudentList = () => {
    if (!canExport) {
      showMessage(
        "warning",
        "You do not have Export permission."
      );
      return;
    }

    if (!filteredStudents.length) {
      showMessage("warning", "No student records available to export.");
      return;
    }

    const data = filteredStudents.map((student, index) => ({
      "S.No.": index + 1,
      Registration: student.registrationNumber,
      "Roll No": student.rollNumber,
      Name: student.studentName,
      Email: student.email,
      "Semester/Year": student.semester,
      "Result Available": student.hasResult ? "Yes" : "No",
      SGPA: student.hasResult ? student.currentSgpa : "",
      CGPA: student.hasResult ? student.cgpa : "",
      Percentage: student.hasResult
        ? student.currentPercentage.toFixed(2)
        : ""
    }));

    const ws = XLSX.utils.json_to_sheet(data);

    ws["!cols"] = [
      { wch: 8 },
      { wch: 22 },
      { wch: 16 },
      { wch: 28 },
      { wch: 32 },
      { wch: 16 },
      { wch: 16 },
      { wch: 10 },
      { wch: 10 },
      { wch: 14 }
    ];

    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Students");

    XLSX.writeFile(
      wb,
      `Student_Result_List_${form.session}_${form.schemeValue}_${form.section}.xlsx`
    );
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
    setShowResult(false);
    setResultData(null);
    setSelectedStudent(null);
    setSelectedSemester("");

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
          (branch) =>
            branch.departmentId === studentDepartmentId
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
        await loadSessions(
          studentBranchId,
          scopedCollegeId
        );
      }

      if (
        studentBranchId &&
        studentSession &&
        studentSchemeValue
      ) {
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
        (department) =>
          department.collegeId === scopedCollegeId
      )
    );

    setBranches([]);
  };

  /* =========================================================
     GRAPH COMPONENTS
     No additional chart library is required.
  ========================================================= */

  const SemesterTrendGraph = ({ data }) => {
    const semesterKeys = getSemesterKeys(data);

    if (!semesterKeys.length) {
      return (
        <div className="text-center text-muted py-4">
          No semester performance data available.
        </div>
      );
    }

    const width = 760;
    const height = 230;
    const left = 48;
    const right = 28;
    const top = 20;
    const bottom = 42;
    const innerWidth = width - left - right;
    const innerHeight = height - top - bottom;

    const points = semesterKeys.map((semester, index) => {
      const sgpa = Math.max(
        0,
        Math.min(
          10,
          Number(data?.semesters?.[semester]?.sgpa || 0)
        )
      );

      const x =
        semesterKeys.length === 1
          ? left + innerWidth / 2
          : left +
            (index / (semesterKeys.length - 1)) * innerWidth;

      const y = top + innerHeight - (sgpa / 10) * innerHeight;

      return {
        semester,
        sgpa,
        x,
        y
      };
    });

    const polyline = points.map((p) => `${p.x},${p.y}`).join(" ");

    return (
      <div className="result-chart-wrapper">
        <div className="small font-weight-bold mb-2">
          Semester-wise SGPA Trend
        </div>

        <svg
          viewBox={`0 0 ${width} ${height}`}
          width="100%"
          role="img"
          aria-label="Semester SGPA performance graph"
        >
          {[0, 2, 4, 6, 8, 10].map((value) => {
            const y =
              top + innerHeight - (value / 10) * innerHeight;

            return (
              <g key={value}>
                <line
                  x1={left}
                  x2={width - right}
                  y1={y}
                  y2={y}
                  stroke="#e6e8ee"
                  strokeWidth="1"
                />
                <text
                  x={left - 10}
                  y={y + 4}
                  fontSize="11"
                  textAnchor="end"
                  fill="#6c757d"
                >
                  {value}
                </text>
              </g>
            );
          })}

          <line
            x1={left}
            x2={left}
            y1={top}
            y2={height - bottom}
            stroke="#adb5bd"
          />

          <line
            x1={left}
            x2={width - right}
            y1={height - bottom}
            y2={height - bottom}
            stroke="#adb5bd"
          />

          {points.length > 1 && (
            <polyline
              points={polyline}
              fill="none"
              stroke="#6f1496"
              strokeWidth="4"
              strokeLinejoin="round"
              strokeLinecap="round"
            />
          )}

          {points.map((point) => (
            <g key={point.semester}>
              <circle
                cx={point.x}
                cy={point.y}
                r="6"
                fill="#6f1496"
                stroke="#ffffff"
                strokeWidth="2"
              />

              <text
                x={point.x}
                y={point.y - 11}
                fontSize="11"
                fontWeight="700"
                textAnchor="middle"
                fill="#343a40"
              >
                {point.sgpa.toFixed(2)}
              </text>

              <text
                x={point.x}
                y={height - 17}
                fontSize="11"
                textAnchor="middle"
                fill="#495057"
              >
                {schemeType === "year" ? "Yr" : "Sem"}{" "}
                {point.semester}
              </text>
            </g>
          ))}
        </svg>
      </div>
    );
  };

  const SubjectPerformanceGraph = ({ semesterData }) => {
    const summary = getSemesterSummary(semesterData || {});

    if (!summary.subjects.length) {
      return (
        <div className="text-center text-muted py-4">
          No subject performance data available.
        </div>
      );
    }

    return (
      <div className="result-chart-wrapper">
        <div className="small font-weight-bold mb-3">
          Subject-wise Performance
        </div>

        {summary.subjects.map((subject, index) => {
          const percentage = Math.max(
            0,
            Math.min(100, Number(subject.percentage || 0))
          );

          return (
            <div
              className="subject-performance-row"
              key={`${subject.subjectCode}-${index}`}
            >
              <div className="subject-performance-label">
                <strong>
                  {subject.subjectCode || `Subject ${index + 1}`}
                </strong>
                <span className="text-muted ml-1">
                  {subject.subjectName}
                </span>
              </div>

              <div className="subject-performance-track">
                <div
                  className="subject-performance-bar"
                  style={{ width: `${percentage}%` }}
                />
              </div>

              <div className="subject-performance-value">
                {percentage.toFixed(1)}%
              </div>
            </div>
          );
        })}
      </div>
    );
  };

  /* =========================================================
     RESULT MODAL DERIVED DATA
  ========================================================= */
  const selectedSemesterData =
    resultData?.semesters?.[selectedSemester] || null;

  const selectedSemesterSummary = getSemesterSummary(
    selectedSemesterData || {}
  );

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
              Result and Search Student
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
              Result and Search Student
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

  const currentCollegeName =
    colleges.find((college) => college.id === form.collegeId)?.name ||
    colleges.find((college) => college.id === form.collegeId)?.collegeName ||
    currentERPUser?.collegeName ||
    "-";

  /* =========================================================
     UI
  ========================================================= */
  return (
    <div className="container-fluid">
      <style>{`
        .result-summary-card {
          border: 1px solid #e5e7eb;
          background: #fff;
          height: 100%;
        }

        .result-summary-card .value {
          font-size: 23px;
          line-height: 1.1;
          font-weight: 700;
        }

        .result-toolbar {
          display: flex;
          flex-wrap: wrap;
          gap: 7px;
        }

        .result-actions {
          display: flex;
          flex-wrap: wrap;
          gap: 5px;
          min-width: 260px;
        }

        .result-chart-wrapper {
          border: 1px solid #e3e6ea;
          background: #fff;
          padding: 14px;
          margin-bottom: 15px;
        }

        .subject-performance-row {
          display: grid;
          grid-template-columns: minmax(150px, 240px) 1fr 58px;
          align-items: center;
          gap: 10px;
          margin-bottom: 11px;
        }

        .subject-performance-label {
          font-size: 12px;
          overflow: hidden;
          white-space: nowrap;
          text-overflow: ellipsis;
        }

        .subject-performance-track {
          width: 100%;
          height: 14px;
          background: #edf0f5;
          overflow: hidden;
        }

        .subject-performance-bar {
          height: 100%;
          background: #6f1496;
          min-width: 2px;
        }

        .subject-performance-value {
          font-size: 12px;
          font-weight: 700;
          text-align: right;
        }

        .student-result-modal {
          position: fixed;
          inset: 0;
          overflow: hidden;
          padding: 12px;
        }

        .student-result-modal .modal-dialog {
          max-width: 1180px;
          width: 100%;
          height: calc(100dvh - 24px);
          margin: 0 auto;
        }

        .student-result-modal .modal-content {
          height: 100%;
          display: flex;
          flex-direction: column;
          overflow: hidden;
        }

        .student-result-modal .modal-header {
          flex: 0 0 auto;
        }

        .student-result-modal .modal-body {
          flex: 1 1 auto;
          min-height: 0;
          overflow-y: auto;
          overflow-x: auto;
          -webkit-overflow-scrolling: touch;
          max-height: none;
        }

        .student-result-modal .modal-footer {
          flex: 0 0 auto;
          background: #fff;
          position: sticky;
          bottom: 0;
          z-index: 3;
          padding-bottom: max(12px, env(safe-area-inset-bottom));
        }

        .result-table {
          min-width: 1080px;
        }

        .result-table td,
        .result-table th {
          vertical-align: middle;
        }

        @media (max-width: 768px) {
          .subject-performance-row {
            grid-template-columns: 1fr;
            gap: 5px;
          }

          .subject-performance-value {
            text-align: left;
          }

          .result-toolbar {
            width: 100%;
          }

          .result-toolbar .btn {
            width: 100%;
            flex: 1 1 100%;
          }

          .result-actions {
            min-width: 0;
            width: 100%;
          }

          .result-actions .btn {
            width: 100%;
            flex: 1 1 100%;
          }

          .student-result-modal {
            padding: 10px;
          }

          .student-result-modal .modal-dialog {
            height: calc(100dvh - 20px);
          }

          .student-result-modal .modal-header,
          .student-result-modal .modal-footer {
            padding-left: 12px;
            padding-right: 12px;
          }

          .result-summary-card .value {
            font-size: 19px;
          }
        }
      `}</style>

      <div className="page-header">
        <ol className="breadcrumb">
          <li className="breadcrumb-item">Examination</li>
          <li className="breadcrumb-item active">
            Result and Search Student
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
                Showing result data only for{" "}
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
                    . Only result data from your assigned exam schedules is shown.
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
                    . Only your own result is available.
                  </>
                )}
              </div>
            )}

            {/* ================= FILTER CARD ================= */}
            <div className="card">
              <div className="card-header">
                <div className="card-title">
                  <u>Result and Search Student</u>
                </div>
              </div>

              <div className="card-body">
                <div className="row">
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
                        <option value="">Select College</option>

                        {colleges.map((college) => (
                          <option key={college.id} value={college.id}>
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
                      disabled={!form.collegeId || isStudent}
                    >
                      <option value="">Select Department</option>

                      {departments.map((department) => (
                        <option
                          key={department.id}
                          value={department.id}
                        >
                          {department.name}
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
                      disabled={!form.departmentId || isStudent}
                    >
                      <option value="">Select Branch</option>

                      {branches.map((branch) => (
                        <option key={branch.id} value={branch.id}>
                          {branch.name}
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
                      disabled={!form.branchId || isStudent}
                    >
                      <option value="">Select Session</option>

                      {sessions.map((session) => (
                        <option key={session} value={session}>
                          {session}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="col-xl-2 col-lg-3 col-md-4 col-sm-6 col-12 mb-3">
                    <label className="small font-weight-bold">
                      {schemeType === "year" ? "Year" : "Semester"}
                    </label>

                    <select
                      name="schemeValue"
                      value={form.schemeValue}
                      onChange={handleChange}
                      className="form-control"
                      disabled={!form.session || isStudent}
                    >
                      <option value="">
                        Select{" "}
                        {schemeType === "year" ? "Year" : "Semester"}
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
                      name="section"
                      value={form.section}
                      onChange={handleChange}
                      className="form-control"
                      disabled={!form.schemeValue || isStudent}
                    >
                      <option value="">Select Section</option>

                      {sections.map((section) => (
                        <option key={section} value={section}>
                          {section}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="result-toolbar">
                  <button
                    onClick={loadStudents}
                    className="btn btn-primary"
                    disabled={loadingStudents}
                  >
                    {loadingStudents ? "Loading..." : "Load Students"}
                  </button>

                  <button
                    onClick={resetAll}
                    className="btn btn-light"
                    disabled={loadingStudents}
                  >
                    Reset
                  </button>
                </div>
              </div>
            </div>

            {/* ================= MAIN REPORT TOOLBAR ================= */}
            {students.length > 0 && (
              <>
                <div className="row gutters mt-3">
                  <div className="col-xl-3 col-lg-3 col-md-6 col-sm-6 mb-3">
                    <div className="result-summary-card p-3">
                      <small className="text-muted">Students Loaded</small>
                      <div className="value mt-1">
                        {listSummary.total}
                      </div>
                    </div>
                  </div>

                  <div className="col-xl-3 col-lg-3 col-md-6 col-sm-6 mb-3">
                    <div className="result-summary-card p-3">
                      <small className="text-muted">Result Available</small>
                      <div className="value mt-1 text-success">
                        {listSummary.withResult}
                      </div>
                    </div>
                  </div>

                  <div className="col-xl-3 col-lg-3 col-md-6 col-sm-6 mb-3">
                    <div className="result-summary-card p-3">
                      <small className="text-muted">Result Pending</small>
                      <div className="value mt-1 text-danger">
                        {listSummary.withoutResult}
                      </div>
                    </div>
                  </div>

                  <div className="col-xl-3 col-lg-3 col-md-6 col-sm-6 mb-3">
                    <div className="result-summary-card p-3">
                      <small className="text-muted">Average SGPA</small>
                      <div className="value mt-1">
                        {listSummary.averageSgpa}
                      </div>
                    </div>
                  </div>
                </div>

                {!isStudent && (
                  <div className="card mb-3">
                    <div className="card-body">
                      <div className="result-toolbar">
                        {canDownload && (
                          <button
                            className="btn btn-success"
                            onClick={generateAllMarksheet}
                          >
                            All Marksheet PDFs
                          </button>
                        )}

                        {canExport && (
                          <button
                            className="btn btn-outline-info"
                            onClick={generateTabulationSheet}
                          >
                            Tabulation Sheet
                          </button>
                        )}

                        <button
                          className="btn btn-outline-warning"
                          onClick={generateNAACReport}
                        >
                          NAAC Report
                        </button>

                        <button
                          className="btn btn-outline-dark"
                          onClick={generateRankList}
                        >
                          Rank List
                        </button>

                        {canExport && (
                          <button
                            className="btn btn-outline-success"
                            onClick={exportStudentList}
                          >
                            Export Student List
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                )}
              </>
            )}

            {/* ================= STUDENT LIST ================= */}
            {loadingStudents ? (
              <div className="card mt-3">
                <div className="card-body text-center py-5">
                  Loading students and result data...
                </div>
              </div>
            ) : students.length > 0 ? (
              <div className="card">
                <div className="card-header">
                  <div className="card-title">
                    <u>Student Result Records</u>
                  </div>
                </div>

                <div className="card-body">
                  {/* SEARCH + FILTERS */}
                  <div className="row mb-3">
                    <div className="col-xl-5 col-lg-5 col-md-12 mb-2">
                      <input
                        type="text"
                        className="form-control"
                        placeholder="Search by name, registration, roll no, email..."
                        value={searchTerm}
                        onChange={(e) =>
                          setSearchTerm(e.target.value)
                        }
                      />
                    </div>

                    <div className="col-xl-3 col-lg-3 col-md-6 mb-2">
                      <select
                        className="form-control"
                        value={resultFilter}
                        onChange={(e) =>
                          setResultFilter(e.target.value)
                        }
                      >
                        <option value="all">All Students</option>
                        <option value="withResult">
                          Result Available
                        </option>
                        <option value="withoutResult">
                          Result Pending
                        </option>
                      </select>
                    </div>

                    <div className="col-xl-3 col-lg-3 col-md-6 mb-2">
                      <select
                        className="form-control"
                        value={sortBy}
                        onChange={(e) => setSortBy(e.target.value)}
                      >
                        <option value="roll">Sort by Roll No.</option>
                        <option value="name">Sort by Name</option>
                        <option value="sgpaHigh">
                          Highest SGPA First
                        </option>
                        <option value="percentageHigh">
                          Highest Percentage First
                        </option>
                      </select>
                    </div>

                    <div className="col-xl-1 col-lg-1 col-md-12 mb-2 d-flex align-items-center">
                      <span className="badge badge-info">
                        {filteredStudents.length}
                      </span>
                    </div>
                  </div>

                  <div className="table-responsive">
                    <table className="table table-bordered table-hover result-table">
                      <thead className="table-primary">
                        <tr>
                          <th>S.No.</th>
                          <th>Registration</th>
                          <th>Roll No.</th>
                          <th>Name</th>
                          <th>Email</th>
                          <th>
                            {schemeType === "year"
                              ? "Year"
                              : "Semester"}
                          </th>
                          <th>SGPA</th>
                          <th>CGPA</th>
                          <th>Percentage</th>
                          <th>Status</th>
                          <th style={{ minWidth: 290 }}>Actions</th>
                        </tr>
                      </thead>

                      <tbody>
                        {filteredStudents.length ? (
                          filteredStudents.map((student, index) => (
                            <tr key={student.studentId || index}>
                              <td>{index + 1}</td>
                              <td>{student.registrationNumber}</td>
                              <td>{student.rollNumber}</td>
                              <td>
                                <strong>{student.studentName}</strong>
                              </td>
                              <td>{student.email}</td>
                              <td>{student.semester}</td>

                              <td>
                                {student.hasResult
                                  ? Number(
                                      student.currentSgpa || 0
                                    ).toFixed(2)
                                  : "-"}
                              </td>

                              <td>
                                {student.hasResult
                                  ? Number(student.cgpa || 0).toFixed(2)
                                  : "-"}
                              </td>

                              <td>
                                {student.hasResult
                                  ? `${Number(
                                      student.currentPercentage || 0
                                    ).toFixed(2)}%`
                                  : "-"}
                              </td>

                              <td>
                                {student.hasResult ? (
                                  <span className="badge badge-success">
                                    Available
                                  </span>
                                ) : (
                                  <span className="badge badge-warning">
                                    Pending
                                  </span>
                                )}
                              </td>

                              <td>
                                <div className="result-actions">
                                  <button
                                    className="btn btn-sm btn-primary"
                                    disabled={!student.hasResult}
                                    onClick={() =>
                                      openResultPopup(student)
                                    }
                                  >
                                    View Result
                                  </button>

                                  {canDownload && (
                                    <button
                                      className="btn btn-sm btn-danger"
                                      disabled={
                                        !student.hasResult ||
                                        downloadingId ===
                                          `${
                                            student.studentId ||
                                            student.registrationNumber
                                          }-pdf`
                                      }
                                      onClick={() =>
                                        downloadStudentPDF(student)
                                      }
                                    >
                                      {downloadingId ===
                                      `${
                                        student.studentId ||
                                        student.registrationNumber
                                      }-pdf`
                                        ? "PDF..."
                                        : "PDF"}
                                    </button>
                                  )}

                                  {canExport && (
                                    <button
                                      className="btn btn-sm btn-success"
                                      disabled={
                                        !student.hasResult ||
                                        downloadingId ===
                                          `${
                                            student.studentId ||
                                            student.registrationNumber
                                          }-excel`
                                      }
                                      onClick={() =>
                                        downloadStudentExcel(student)
                                      }
                                    >
                                      {downloadingId ===
                                      `${
                                        student.studentId ||
                                        student.registrationNumber
                                      }-excel`
                                        ? "Excel..."
                                        : "Excel"}
                                    </button>
                                  )}
                                </div>
                              </td>
                            </tr>
                          ))
                        ) : (
                          <tr>
                            <td
                              colSpan="11"
                              className="text-center py-4"
                            >
                              No student matches your search/filter.
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            ) : null}

            {/* ================= NAAC REPORT ================= */}
            {naacReport && (
              <div className="card mt-3">
                <div className="card-header">
                  <div className="card-title">
                    <u>NAAC Result Analysis</u>
                  </div>
                </div>

                <div className="card-body">
                  <div className="row">
                    <div className="col-md-3 mb-2">
                      <strong>Appeared:</strong>{" "}
                      {naacReport.appeared}
                    </div>

                    <div className="col-md-3 mb-2">
                      <strong>Passed:</strong> {naacReport.passed}
                    </div>

                    <div className="col-md-3 mb-2">
                      <strong>Pass %:</strong>{" "}
                      {naacReport.passPercent}%
                    </div>

                    <div className="col-md-3 mb-2">
                      <strong>Avg. SGPA:</strong>{" "}
                      {naacReport.avgSGPA}
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* ================= RANK LIST ================= */}
            {rankList.length > 0 && (
              <div className="card mt-3">
                <div className="card-header">
                  <div className="card-title">
                    <u>Topper Rank List</u>
                  </div>
                </div>

                <div className="card-body table-responsive">
                  <table className="table table-bordered">
                    <thead className="table-primary">
                      <tr>
                        <th>Rank</th>
                        <th>Name</th>
                        <th>Registration</th>
                        <th>Roll</th>
                        <th>SGPA</th>
                        <th>Percentage</th>
                      </tr>
                    </thead>

                    <tbody>
                      {rankList.map((rank, index) => (
                        <tr
                          key={`${rank.registration}-${index}`}
                        >
                          <td>
                            <strong>{index + 1}</strong>
                          </td>
                          <td>{rank.name}</td>
                          <td>{rank.registration}</td>
                          <td>{rank.roll}</td>
                          <td>{rank.sgpa.toFixed(2)}</td>
                          <td>{rank.percentage.toFixed(2)}%</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* =====================================================
          ADVANCED RESULT MODAL
      ===================================================== */}
      {showResult && resultData && selectedStudent && (
        <div
          className="modal fade show d-block student-result-modal"
          style={{ background: "rgba(0,0,0,0.55)" }}
          tabIndex="-1"
        >
          <div className="modal-dialog modal-xl">
            <div className="modal-content">
              <div className="modal-header bg-dark text-white">
                <div>
                  <h5 className="modal-title mb-1">
                    Student Performance Report
                  </h5>
                  <small>
                    {resultData.studentName ||
                      selectedStudent.studentName}{" "}
                    ·{" "}
                    {resultData.registrationNumber ||
                      selectedStudent.registrationNumber}
                  </small>
                </div>

                <button
                  type="button"
                  className="close text-white"
                  onClick={() => {
                    setShowResult(false);
                    setResultData(null);
                    setSelectedStudent(null);
                    setSelectedSemester("");
                  }}
                >
                  &times;
                </button>
              </div>

              <div className="modal-body">
                {/* DOWNLOAD BUTTONS */}
                <div className="d-flex flex-wrap justify-content-between align-items-center mb-3">
                  <div className="d-flex flex-wrap">
                    {getSemesterKeys(resultData).map((semester) => (
                      <button
                        key={semester}
                        className={`btn btn-sm mr-2 mb-2 ${
                          same(selectedSemester, semester)
                            ? "btn-primary"
                            : "btn-outline-primary"
                        }`}
                        onClick={() =>
                          setSelectedSemester(semester)
                        }
                      >
                        {schemeType === "year"
                          ? `Year ${semester}`
                          : `Semester ${semester}`}
                      </button>
                    ))}
                  </div>

                  <div className="result-toolbar">
                    {canDownload && (
                      <button
                        className="btn btn-sm btn-danger"
                        onClick={() =>
                          downloadStudentPDF(selectedStudent)
                        }
                      >
                        Download Full PDF
                      </button>
                    )}

                    {canExport && (
                      <button
                        className="btn btn-sm btn-success"
                        onClick={() =>
                          downloadStudentExcel(selectedStudent)
                        }
                      >
                        Download Excel
                      </button>
                    )}
                  </div>
                </div>

                {/* OVERALL SUMMARY */}
                <div className="row mb-3">
                  <div className="col-lg-3 col-md-6 mb-2">
                    <div className="border p-3 h-100">
                      <small className="text-muted">
                        Semester SGPA
                      </small>
                      <h4 className="mb-0">
                        {Number(
                          selectedSemesterData?.sgpa || 0
                        ).toFixed(2)}
                      </h4>
                    </div>
                  </div>

                  <div className="col-lg-3 col-md-6 mb-2">
                    <div className="border p-3 h-100">
                      <small className="text-muted">
                        Overall CGPA
                      </small>
                      <h4 className="mb-0">
                        {calculateCGPA(
                          resultData?.semesters || {}
                        )}
                      </h4>
                    </div>
                  </div>

                  <div className="col-lg-3 col-md-6 mb-2">
                    <div className="border p-3 h-100">
                      <small className="text-muted">
                        Semester Marks
                      </small>
                      <h4 className="mb-0">
                        {selectedSemesterSummary.obtained}/
                        {selectedSemesterSummary.total}
                      </h4>
                    </div>
                  </div>

                  <div className="col-lg-3 col-md-6 mb-2">
                    <div className="border p-3 h-100">
                      <small className="text-muted">
                        Semester %
                      </small>
                      <h4 className="mb-0">
                        {selectedSemesterSummary.percentage.toFixed(
                          2
                        )}
                        %
                      </h4>
                    </div>
                  </div>
                </div>

                {/* PERFORMANCE GRAPHS */}
                <div className="row">
                  <div className="col-xl-7 col-lg-7 mb-3">
                    <SemesterTrendGraph data={resultData} />
                  </div>

                  <div className="col-xl-5 col-lg-5 mb-3">
                    <SubjectPerformanceGraph
                      semesterData={selectedSemesterData}
                    />
                  </div>
                </div>

                {/* SUBJECT DETAILS */}
                {selectedSemesterData && (
                  <div className="table-responsive">
                    <table className="table table-bordered table-hover">
                      <thead className="table-dark">
                        <tr>
                          <th>Subject</th>
                          <th>Obtained</th>
                          <th>Total</th>
                          <th>%</th>
                          <th>Exam Details</th>
                        </tr>
                      </thead>

                      <tbody>
                        {selectedSemesterSummary.subjects.map(
                          (subject, index) => (
                            <tr
                              key={`result-subject-${index}`}
                            >
                              <td>
                                <strong>
                                  {subject.subjectName || "-"}
                                </strong>
                                <div className="text-muted small">
                                  {subject.subjectCode}
                                </div>
                              </td>

                              <td>{subject.obtained}</td>
                              <td>{subject.total}</td>
                              <td>
                                {subject.percentage.toFixed(2)}%
                              </td>

                              <td style={{ minWidth: 270 }}>
                                {subject.exams.length ? (
                                  subject.exams.map(
                                    (exam, examIndex) => (
                                      <div
                                        key={`${exam.examName}-${examIndex}`}
                                        className={
                                          examIndex
                                            ? "border-top pt-2 mt-2"
                                            : ""
                                        }
                                      >
                                        <strong>
                                          {exam.examName}
                                        </strong>

                                        {exam.examCategory && (
                                          <span className="text-muted ml-1">
                                            ({exam.examCategory})
                                          </span>
                                        )}

                                        <div className="small mt-1">
                                          {exam.obtainedMarks}/
                                          {exam.totalMarks} ·{" "}
                                          <span
                                            className={
                                              same(
                                                exam.attendance,
                                                "absent"
                                              )
                                                ? "text-danger"
                                                : "text-success"
                                            }
                                          >
                                            {exam.attendance ||
                                              "present"}
                                          </span>
                                        </div>

                                        {(exam.examDate ||
                                          exam.examTime) && (
                                          <div className="small text-muted">
                                            {exam.examDate || "-"}{" "}
                                            {exam.examTime
                                              ? `· ${exam.examTime}`
                                              : ""}
                                          </div>
                                        )}
                                      </div>
                                    )
                                  )
                                ) : (
                                  <span className="text-muted">
                                    No exam breakup
                                  </span>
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

              <div className="modal-footer">
                <button
                  className="btn btn-secondary"
                  onClick={() => {
                    setShowResult(false);
                    setResultData(null);
                    setSelectedStudent(null);
                    setSelectedSemester("");
                  }}
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default AdminResultStudent;

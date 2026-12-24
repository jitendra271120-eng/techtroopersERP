import React, { useEffect, useMemo, useState } from "react";
import {
  collection,
  getDocs,
  addDoc,
  updateDoc,
  deleteDoc,
  doc,
  getDoc,
  serverTimestamp,
  query,
  where,
} from "firebase/firestore";
import { getAuth, onAuthStateChanged } from "firebase/auth";
import { db } from "../firebase/firebase";
import { usePagePermissions } from "../hooks/usePagePermissions";
const emptyForm = {
  collegeId: "",
  departmentId: "",
  branchId: "",
  subjectId: "",
  coId: "",
  internalMaxMarks: "30",
  externalMaxMarks: "70",
  calculationRemark: "",
};
const clean = (value) => String(value ?? "").trim();
const normalizeRole = (value) =>
  clean(
    typeof value === "object"
      ? value?.value || value?.name || value?.label
      : value
  )
    .toLowerCase()
    .replace(/[\s_-]/g, "");
const unique = (values) =>
  Array.from(
    new Set(
      (values || [])
        .filter(Boolean)
        .map((value) => String(value))
    )
  );
export const CoAttainmentCalculation = () => {
  /* ============================================================
     PAGE PERMISSIONS / ACTIVE ROLE
  ============================================================ */
  const {
    activeRole,
    pagePath,
    loading: permissionLoading,
    error: permissionError,
    canView,
    canAdd,
    canEdit,
    canDelete,
  } = usePagePermissions();
  const activeRoleKey = normalizeRole(activeRole);
  const isSuperAdmin = activeRoleKey === "superadmin";
  const isFacultyRole = activeRoleKey === "faculty";
  /* ============================================================
     AUTH / ROLE SCOPE
  ============================================================ */
  const [loggedInUser, setLoggedInUser] = useState(null);
  const [authReady, setAuthReady] = useState(false);
  const [roleScopeLoading, setRoleScopeLoading] = useState(false);
  const [scopeError, setScopeError] = useState("");
  const [scopedCollegeId, setScopedCollegeId] = useState("");
  const [facultySubjectScope, setFacultySubjectScope] = useState({
    ids: [],
    codes: [],
    departmentIds: [],
    branchIds: [],
  });
  /* ============================================================
     ORIGINAL STATE
  ============================================================ */
  const [colleges, setColleges] = useState([]);
  const [departments, setDepartments] = useState([]);
  const [branches, setBranches] = useState([]);
  const [subjects, setSubjects] = useState([]);
  const [courseOutcomes, setCourseOutcomes] = useState([]);
  const [students, setStudents] = useState([]);
  const [configs, setConfigs] = useState([]);
  const [coMarks, setCoMarks] = useState([]);
  const [coAttainments, setCoAttainments] = useState([]);
  const [form, setForm] = useState(emptyForm);
  const [studentMarks, setStudentMarks] = useState({});
  const [filterCollegeId, setFilterCollegeId] = useState("");
  const [filterDepartmentId, setFilterDepartmentId] = useState("");
  const [filterBranchId, setFilterBranchId] = useState("");
  const [filterSubjectId, setFilterSubjectId] = useState("");
  const [filterDepartments, setFilterDepartments] = useState([]);
  const [filterBranches, setFilterBranches] = useState([]);
  const [filterSubjects, setFilterSubjects] = useState([]);
  const [searchText, setSearchText] = useState("");
  const [loading, setLoading] = useState(false);
  const [savingMarks, setSavingMarks] = useState(false);
  const [calculating, setCalculating] = useState(false);
  const [deletingId, setDeletingId] = useState("");
  /* ============================================================
     DISPLAY HELPERS
  ============================================================ */
  const getCollegeName = (college) =>
    college?.name ||
    college?.collegeName ||
    college?.college_name ||
    "";
  const getDepartmentName = (department) =>
    department?.name ||
    department?.departmentName ||
    "";
  const getBranchName = (branch) =>
    branch?.name ||
    branch?.branchName ||
    "";
  const getSubjectName = (subject) =>
    subject?.subjectName ||
    subject?.name ||
    "";
  const getSubjectCode = (subject) =>
    subject?.subjectCode ||
    subject?.code ||
    "";
  const getStudentName = (student) =>
    student?.name ||
    student?.studentName ||
    student?.fullName ||
    student?.displayName ||
    student?.email ||
    "";
  const getStudentRoll = (student) =>
    student?.rollNumber ||
    student?.rollNo ||
    student?.registrationNumber ||
    student?.registrationCode ||
    student?.enrollmentNo ||
    "";
  const getUserRoleValues = (user) => {
    const values = [];
    if (user?.role) values.push(user.role);
    if (user?.roleName) values.push(user.roleName);
    if (user?.userRole) values.push(user.userRole);
    if (user?.type) values.push(user.type);
    if (Array.isArray(user?.roles)) {
      values.push(...user.roles);
    }
    return values
      .map((value) => normalizeRole(value))
      .filter(Boolean);
  };
  const isStudentUser = (user) => {
    const roles = getUserRoleValues(user);
    return Boolean(
      roles.includes("student") ||
        user?.isStudent === true ||
        user?.rollNumber ||
        user?.registrationNumber ||
        user?.registrationCode
    );
  };
  /* ============================================================
     LOGIN PROFILE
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
            "Please login to ERP to access CO Attainment Calculation."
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
            "CO Attainment Calculation profile load error:",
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
  /* ============================================================
     ACTIVE ROLE INITIALIZATION
  ============================================================ */
  useEffect(() => {
    if (permissionLoading || !authReady) {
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
     RESET / CLEAR
  ============================================================ */
  const clearRoleScopedData = () => {
    setColleges([]);
    setDepartments([]);
    setBranches([]);
    setSubjects([]);
    setCourseOutcomes([]);
    setStudents([]);
    setConfigs([]);
    setCoMarks([]);
    setCoAttainments([]);
    setForm(emptyForm);
    setStudentMarks({});
    setFilterCollegeId("");
    setFilterDepartmentId("");
    setFilterBranchId("");
    setFilterSubjectId("");
    setFilterDepartments([]);
    setFilterBranches([]);
    setFilterSubjects([]);
    setSearchText("");
    setScopedCollegeId("");
    setFacultySubjectScope({
      ids: [],
      codes: [],
      departmentIds: [],
      branchIds: [],
    });
    setDeletingId("");
  };
  const resetForm = () => {
    const collegeForForm = isSuperAdmin ? "" : scopedCollegeId;
    setForm({
      ...emptyForm,
      collegeId: collegeForForm,
    });
    setDepartments([]);
    setBranches([]);
    setSubjects([]);
    setCourseOutcomes([]);
    setStudents([]);
    setStudentMarks({});
    if (collegeForForm) {
      fetchDepartments(collegeForForm);
    }
  };
  /* ============================================================
     COLLEGE SCOPE
  ============================================================ */
  const resolveOwnCollege = async (profile = loggedInUser) => {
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
      console.warn("Direct college lookup failed:", error);
    }
    for (const field of [
      "collegeId",
      "collegeCode",
      "code",
      "name",
      "collegeName",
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
            ...snap.docs[0].data(),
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
    if (isSuperAdmin) {
      return true;
    }
    const allowedCollegeId =
      clean(explicitScopedCollegeId) ||
      clean(scopedCollegeId);
    return Boolean(
      allowedCollegeId &&
        clean(targetCollegeId) === allowedCollegeId
    );
  };
  /* ============================================================
     FACULTY SUBJECT SCOPE
  ============================================================ */
  const currentFacultyIdentifiers = () => {
    const authUid = getAuth().currentUser?.uid || "";
    return {
      ids: unique([
        loggedInUser?.id,
        loggedInUser?.uid,
        authUid,
      ]),
      code: clean(
        loggedInUser?.facultyCode ||
          loggedInUser?.employeeCode ||
          loggedInUser?.employeeId ||
          loggedInUser?.code
      ).toLowerCase(),
      email: clean(loggedInUser?.email).toLowerCase(),
    };
  };
  const mappingBelongsToCurrentFaculty = (mapping) => {
    if (!mapping || !isFacultyRole) {
      return true;
    }
    const identifiers = currentFacultyIdentifiers();
    const mappingIds = unique([
      mapping.facultyId,
      mapping.userId,
      mapping.uid,
    ]);
    if (
      mappingIds.some((id) =>
        identifiers.ids.includes(String(id))
      )
    ) {
      return true;
    }
    const mappingCode = clean(
      mapping.facultyCode ||
        mapping.employeeCode ||
        mapping.code
    ).toLowerCase();
    if (
      identifiers.code &&
      mappingCode &&
      identifiers.code === mappingCode
    ) {
      return true;
    }
    const mappingEmail = clean(
      mapping.facultyEmail ||
        mapping.email
    ).toLowerCase();
    return Boolean(
      identifiers.email &&
        mappingEmail &&
        identifiers.email === mappingEmail
    );
  };
  const buildFacultySubjectScope = (mappings) => {
    const ids = new Set();
    const codes = new Set();
    const departmentIds = new Set();
    const branchIds = new Set();
    (mappings || []).forEach((mapping) => {
      if (mapping.departmentId) {
        departmentIds.add(String(mapping.departmentId));
      }
      if (mapping.branchId) {
        branchIds.add(String(mapping.branchId));
      }
      const mappedSubjects = Array.isArray(mapping.subjects)
        ? mapping.subjects
        : [];
      mappedSubjects.forEach((subject) => {
        const subjectId = clean(
          subject?.id ||
            subject?.subjectId ||
            subject?.value
        );
        const subjectCode = clean(
          subject?.subjectCode ||
            subject?.code
        ).toLowerCase();
        if (subjectId) {
          ids.add(subjectId);
        }
        if (subjectCode) {
          codes.add(subjectCode);
        }
      });
      const singleSubjectId = clean(mapping.subjectId);
      const singleSubjectCode = clean(
        mapping.subjectCode
      ).toLowerCase();
      if (singleSubjectId) {
        ids.add(singleSubjectId);
      }
      if (singleSubjectCode) {
        codes.add(singleSubjectCode);
      }
    });
    return {
      ids: Array.from(ids),
      codes: Array.from(codes),
      departmentIds: Array.from(departmentIds),
      branchIds: Array.from(branchIds),
    };
  };
  const fetchFacultySubjectScope = async (targetCollegeId) => {
    if (!isFacultyRole || !targetCollegeId) {
      return {
        ids: [],
        codes: [],
        departmentIds: [],
        branchIds: [],
      };
    }
    const snap = await getDocs(
      query(
        collection(db, "faculty_subject_mapping"),
        where("collegeId", "==", targetCollegeId)
      )
    );
    const mappings = snap.docs
      .map((item) => ({
        id: item.id,
        ...item.data(),
      }))
      .filter((mapping) => mapping.isActive !== false)
      .filter(mappingBelongsToCurrentFaculty);
    return buildFacultySubjectScope(mappings);
  };
  const departmentInFacultyScope = (
    departmentId,
    explicitScope = facultySubjectScope
  ) => {
    if (!isFacultyRole) {
      return true;
    }
    return Boolean(
      departmentId &&
        explicitScope.departmentIds.includes(
          String(departmentId)
        )
    );
  };
  const branchInFacultyScope = (
    branchId,
    explicitScope = facultySubjectScope
  ) => {
    if (!isFacultyRole) {
      return true;
    }
    return Boolean(
      branchId &&
        explicitScope.branchIds.includes(String(branchId))
    );
  };
  const subjectInFacultyScope = (
    subject,
    explicitScope = facultySubjectScope
  ) => {
    if (!isFacultyRole) {
      return true;
    }
    if (!subject) {
      return false;
    }
    const subjectId = clean(
      subject.id ||
        subject.subjectId
    );
    const subjectCode = clean(
      subject.subjectCode ||
        subject.code
    ).toLowerCase();
    return Boolean(
      (subjectId &&
        explicitScope.ids.includes(subjectId)) ||
        (subjectCode &&
          explicitScope.codes.includes(subjectCode))
    );
  };
  const recordInFacultyScope = (
    record,
    explicitScope = facultySubjectScope
  ) => {
    if (!isFacultyRole) {
      return true;
    }
    if (!record) {
      return false;
    }
    const subjectId = clean(record.subjectId);
    const subjectCode = clean(
      record.subjectCode
    ).toLowerCase();
    return Boolean(
      (subjectId &&
        explicitScope.ids.includes(subjectId)) ||
        (subjectCode &&
          explicitScope.codes.includes(subjectCode))
    );
  };
  const canAccessAcademicRecord = (
    record,
    explicitCollegeScope = scopedCollegeId,
    explicitSubjectScope = facultySubjectScope
  ) => {
    if (!canView || !record) {
      return false;
    }
    const recordCollegeId =
      clean(record.collegeId) ||
      clean(explicitCollegeScope);
    if (
      recordCollegeId &&
      !canAccessCollege(
        recordCollegeId,
        explicitCollegeScope
      )
    ) {
      return false;
    }
    if (
      isFacultyRole &&
      !recordInFacultyScope(
        record,
        explicitSubjectScope
      )
    ) {
      return false;
    }
    return true;
  };
  /* ============================================================
     ROLE INITIALIZATION
  ============================================================ */
  const initializeRoleScope = async () => {
    try {
      setRoleScopeLoading(true);
      setScopeError("");
      if (isSuperAdmin) {
        const collegeSnap = await getDocs(
          collection(db, "colleges")
        );
        const collegeData = collegeSnap.docs
          .map((item) => ({
            id: item.id,
            ...item.data(),
          }))
          .sort((a, b) =>
            getCollegeName(a).localeCompare(
              getCollegeName(b)
            )
          );
        setColleges(collegeData);
        setScopedCollegeId("");
        setFacultySubjectScope({
          ids: [],
          codes: [],
          departmentIds: [],
          branchIds: [],
        });
        await Promise.all([
          fetchConfigs(
            "",
            {
              ids: [],
              codes: [],
              departmentIds: [],
              branchIds: [],
            }
          ),
          fetchCoMarks(
            "",
            {
              ids: [],
              codes: [],
              departmentIds: [],
              branchIds: [],
            }
          ),
          fetchCoAttainments(
            "",
            {
              ids: [],
              codes: [],
              departmentIds: [],
              branchIds: [],
            }
          ),
        ]);
        return;
      }
      const ownCollege = await resolveOwnCollege(
        loggedInUser
      );
      if (!ownCollege) {
        setScopeError(
          "No valid college is assigned to your ERP user account."
        );
        return;
      }
      const subjectScope =
        await fetchFacultySubjectScope(
          ownCollege.id
        );
      setColleges([ownCollege]);
      setScopedCollegeId(ownCollege.id);
      setFacultySubjectScope(subjectScope);
      setForm({
        ...emptyForm,
        collegeId: ownCollege.id,
      });
      setFilterCollegeId(ownCollege.id);
      await Promise.all([
        fetchDepartments(
          ownCollege.id,
          subjectScope,
          ownCollege.id
        ),
        fetchFilterDepartments(
          ownCollege.id,
          subjectScope,
          ownCollege.id
        ),
        fetchConfigs(
          ownCollege.id,
          subjectScope,
          ownCollege.id
        ),
        fetchCoMarks(
          ownCollege.id,
          subjectScope,
          ownCollege.id
        ),
        fetchCoAttainments(
          ownCollege.id,
          subjectScope,
          ownCollege.id
        ),
      ]);
      if (
        isFacultyRole &&
        subjectScope.ids.length === 0 &&
        subjectScope.codes.length === 0
      ) {
        setScopeError(
          "No active subject mapping was found for the logged-in Faculty."
        );
      }
    } catch (error) {
      console.error(
        "CO Attainment Calculation role scope error:",
        error
      );
      setScopeError(
        error.message ||
          "Unable to prepare CO Attainment Calculation access."
      );
    } finally {
      setRoleScopeLoading(false);
    }
  };
  /* ============================================================
     MASTER FETCHERS
  ============================================================ */
  const fetchDepartments = async (
    collegeId,
    explicitScope = facultySubjectScope,
    allowedCollegeOverride = ""
  ) => {
    try {
      if (!collegeId) {
        setDepartments([]);
        return [];
      }
      if (
        !canAccessCollege(
          collegeId,
          allowedCollegeOverride
        )
      ) {
        setDepartments([]);
        return [];
      }
      const snap = await getDocs(
        query(
          collection(db, "departments"),
          where("collegeId", "==", collegeId)
        )
      );
      let data = snap.docs.map((item) => ({
        id: item.id,
        ...item.data(),
      }));
      if (isFacultyRole) {
        data = data.filter((department) =>
          departmentInFacultyScope(
            department.id,
            explicitScope
          )
        );
      }
      data.sort((a, b) =>
        getDepartmentName(a).localeCompare(
          getDepartmentName(b)
        )
      );
      setDepartments(data);
      return data;
    } catch (error) {
      console.error("Department fetch error:", error);
      alert("Failed to load departments");
      setDepartments([]);
      return [];
    }
  };
  const fetchBranches = async (
    departmentId,
    explicitScope = facultySubjectScope
  ) => {
    try {
      if (!departmentId) {
        setBranches([]);
        return [];
      }
      if (
        isFacultyRole &&
        !departmentInFacultyScope(
          departmentId,
          explicitScope
        )
      ) {
        setBranches([]);
        return [];
      }
      const snap = await getDocs(
        query(
          collection(db, "branches"),
          where("departmentId", "==", departmentId)
        )
      );
      let data = snap.docs.map((item) => ({
        id: item.id,
        ...item.data(),
      }));
      if (isFacultyRole) {
        data = data.filter((branch) =>
          branchInFacultyScope(
            branch.id,
            explicitScope
          )
        );
      }
      data.sort((a, b) =>
        getBranchName(a).localeCompare(
          getBranchName(b)
        )
      );
      setBranches(data);
      return data;
    } catch (error) {
      console.error("Branch fetch error:", error);
      alert("Failed to load branches");
      setBranches([]);
      return [];
    }
  };
  const fetchSubjects = async (
    branchId,
    explicitScope = facultySubjectScope
  ) => {
    try {
      if (!branchId) {
        setSubjects([]);
        return [];
      }
      if (
        isFacultyRole &&
        !branchInFacultyScope(
          branchId,
          explicitScope
        )
      ) {
        setSubjects([]);
        return [];
      }
      const snap = await getDocs(
        query(
          collection(db, "subjects"),
          where("branchId", "==", branchId)
        )
      );
      let data = snap.docs.map((item) => ({
        id: item.id,
        ...item.data(),
      }));
      if (isFacultyRole) {
        data = data.filter((subject) =>
          subjectInFacultyScope(
            subject,
            explicitScope
          )
        );
      }
      data.sort((a, b) =>
        `${getSubjectName(a)} ${getSubjectCode(a)}`.localeCompare(
          `${getSubjectName(b)} ${getSubjectCode(b)}`
        )
      );
      setSubjects(data);
      return data;
    } catch (error) {
      console.error("Subject fetch error:", error);
      alert("Failed to load subjects");
      setSubjects([]);
      return [];
    }
  };
  const fetchCourseOutcomes = async (subjectId) => {
    try {
      if (!subjectId) {
        setCourseOutcomes([]);
        return [];
      }
      const subject = subjects.find(
        (item) =>
          item.id === subjectId
      );
      if (
        !subject ||
        (isFacultyRole &&
          !subjectInFacultyScope(subject))
      ) {
        setCourseOutcomes([]);
        return [];
      }
      const snap = await getDocs(
        query(
          collection(db, "course_outcomes"),
          where("subjectId", "==", subjectId),
          where("status", "==", "Active")
        )
      );
      const data = snap.docs.map((item) => ({
        id: item.id,
        ...item.data(),
      }));
      setCourseOutcomes(data);
      return data;
    } catch (error) {
      console.error("CO fetch error:", error);
      alert("Failed to load course outcomes");
      setCourseOutcomes([]);
      return [];
    }
  };
  const fetchStudents = async (
    collegeId,
    departmentId,
    branchId
  ) => {
    try {
      if (
        !collegeId ||
        !departmentId ||
        !branchId
      ) {
        setStudents([]);
        setStudentMarks({});
        return [];
      }
      if (!canAccessCollege(collegeId)) {
        setStudents([]);
        setStudentMarks({});
        return [];
      }
      if (
        isFacultyRole &&
        (!departmentInFacultyScope(departmentId) ||
          !branchInFacultyScope(branchId))
      ) {
        setStudents([]);
        setStudentMarks({});
        return [];
      }
      const snap = await getDocs(
        query(
          collection(db, "users"),
          where("collegeId", "==", collegeId)
        )
      );
      const data = snap.docs
        .map((item) => ({
          id: item.id,
          ...item.data(),
        }))
        .filter(isStudentUser)
        .filter(
          (student) =>
            clean(student.departmentId) ===
              clean(departmentId) &&
            clean(student.branchId) ===
              clean(branchId)
        )
        .sort((a, b) => {
          const rollA = String(
            getStudentRoll(a) || ""
          );
          const rollB = String(
            getStudentRoll(b) || ""
          );
          return rollA.localeCompare(
            rollB,
            undefined,
            { numeric: true }
          );
        });
      setStudents(data);
      await prepareStudentMarks(data);
      return data;
    } catch (error) {
      console.error("Student fetch error:", error);
      alert("Failed to load students");
      setStudents([]);
      setStudentMarks({});
      return [];
    }
  };
  /* ============================================================
     SCOPED COLLECTION FETCHERS
  ============================================================ */
  const fetchConfigs = async (
    explicitCollegeId =
      isSuperAdmin
        ? ""
        : scopedCollegeId,
    explicitScope = facultySubjectScope,
    allowedCollegeOverride = ""
  ) => {
    if (!canView) {
      setConfigs([]);
      return [];
    }
    try {
      let snap;
      if (
        isSuperAdmin &&
        !explicitCollegeId
      ) {
        snap = await getDocs(
          collection(
            db,
            "co_attainment_config"
          )
        );
      } else {
        if (!explicitCollegeId) {
          setConfigs([]);
          return [];
        }
        if (
          !canAccessCollege(
            explicitCollegeId,
            allowedCollegeOverride
          )
        ) {
          setConfigs([]);
          return [];
        }
        snap = await getDocs(
          query(
            collection(
              db,
              "co_attainment_config"
            ),
            where(
              "collegeId",
              "==",
              explicitCollegeId
            )
          )
        );
      }
      let data = snap.docs.map((item) => ({
        id: item.id,
        ...item.data(),
      }));
      if (isFacultyRole) {
        data = data.filter((config) =>
          recordInFacultyScope(
            config,
            explicitScope
          )
        );
      }
      setConfigs(data);
      return data;
    } catch (error) {
      console.error("Config fetch error:", error);
      setConfigs([]);
      return [];
    }
  };
  const fetchCoMarks = async (
    explicitCollegeId =
      isSuperAdmin
        ? ""
        : scopedCollegeId,
    explicitScope = facultySubjectScope,
    allowedCollegeOverride = ""
  ) => {
    if (!canView) {
      setCoMarks([]);
      return [];
    }
    try {
      let snap;
      if (
        isSuperAdmin &&
        !explicitCollegeId
      ) {
        snap = await getDocs(
          collection(db, "co_marks")
        );
      } else {
        if (!explicitCollegeId) {
          setCoMarks([]);
          return [];
        }
        if (
          !canAccessCollege(
            explicitCollegeId,
            allowedCollegeOverride
          )
        ) {
          setCoMarks([]);
          return [];
        }
        snap = await getDocs(
          query(
            collection(db, "co_marks"),
            where(
              "collegeId",
              "==",
              explicitCollegeId
            )
          )
        );
      }
      let data = snap.docs.map((item) => ({
        id: item.id,
        ...item.data(),
      }));
      if (isFacultyRole) {
        data = data.filter((mark) =>
          recordInFacultyScope(
            mark,
            explicitScope
          )
        );
      }
      setCoMarks(data);
      return data;
    } catch (error) {
      console.error("CO marks fetch error:", error);
      setCoMarks([]);
      return [];
    }
  };
  const fetchCoAttainments = async (
    explicitCollegeId =
      isSuperAdmin
        ? ""
        : scopedCollegeId,
    explicitScope = facultySubjectScope,
    allowedCollegeOverride = ""
  ) => {
    if (!canView) {
      setCoAttainments([]);
      return [];
    }
    try {
      setLoading(true);
      let snap;
      if (
        isSuperAdmin &&
        !explicitCollegeId
      ) {
        snap = await getDocs(
          collection(db, "co_attainment")
        );
      } else {
        if (!explicitCollegeId) {
          setCoAttainments([]);
          return [];
        }
        if (
          !canAccessCollege(
            explicitCollegeId,
            allowedCollegeOverride
          )
        ) {
          setCoAttainments([]);
          return [];
        }
        snap = await getDocs(
          query(
            collection(db, "co_attainment"),
            where(
              "collegeId",
              "==",
              explicitCollegeId
            )
          )
        );
      }
      let data = snap.docs.map((item) => ({
        id: item.id,
        ...item.data(),
      }));
      if (isFacultyRole) {
        data = data.filter((item) =>
          recordInFacultyScope(
            item,
            explicitScope
          )
        );
      }
      data.sort((a, b) =>
        `${a.subjectName || ""} ${a.coCode || ""}`.localeCompare(
          `${b.subjectName || ""} ${b.coCode || ""}`
        )
      );
      setCoAttainments(data);
      return data;
    } catch (error) {
      console.error(
        "CO attainment fetch error:",
        error
      );
      alert(
        "Failed to load CO attainment records"
      );
      setCoAttainments([]);
      return [];
    } finally {
      setLoading(false);
    }
  };
  /* ============================================================
     FILTER MASTER FETCHERS
  ============================================================ */
  const fetchFilterDepartments = async (
    collegeId,
    explicitScope = facultySubjectScope,
    allowedCollegeOverride = ""
  ) => {
    try {
      if (!collegeId) {
        setFilterDepartments([]);
        return [];
      }
      if (
        !canAccessCollege(
          collegeId,
          allowedCollegeOverride
        )
      ) {
        setFilterDepartments([]);
        return [];
      }
      const snap = await getDocs(
        query(
          collection(db, "departments"),
          where("collegeId", "==", collegeId)
        )
      );
      let data = snap.docs.map((item) => ({
        id: item.id,
        ...item.data(),
      }));
      if (isFacultyRole) {
        data = data.filter((department) =>
          departmentInFacultyScope(
            department.id,
            explicitScope
          )
        );
      }
      setFilterDepartments(data);
      return data;
    } catch (error) {
      console.error(
        "Filter department fetch error:",
        error
      );
      setFilterDepartments([]);
      return [];
    }
  };
  const fetchFilterBranches = async (
    departmentId,
    explicitScope = facultySubjectScope
  ) => {
    try {
      if (!departmentId) {
        setFilterBranches([]);
        return [];
      }
      if (
        isFacultyRole &&
        !departmentInFacultyScope(
          departmentId,
          explicitScope
        )
      ) {
        setFilterBranches([]);
        return [];
      }
      const snap = await getDocs(
        query(
          collection(db, "branches"),
          where("departmentId", "==", departmentId)
        )
      );
      let data = snap.docs.map((item) => ({
        id: item.id,
        ...item.data(),
      }));
      if (isFacultyRole) {
        data = data.filter((branch) =>
          branchInFacultyScope(
            branch.id,
            explicitScope
          )
        );
      }
      setFilterBranches(data);
      return data;
    } catch (error) {
      console.error(
        "Filter branch fetch error:",
        error
      );
      setFilterBranches([]);
      return [];
    }
  };
  const fetchFilterSubjects = async (
    branchId,
    explicitScope = facultySubjectScope
  ) => {
    try {
      if (!branchId) {
        setFilterSubjects([]);
        return [];
      }
      if (
        isFacultyRole &&
        !branchInFacultyScope(
          branchId,
          explicitScope
        )
      ) {
        setFilterSubjects([]);
        return [];
      }
      const snap = await getDocs(
        query(
          collection(db, "subjects"),
          where("branchId", "==", branchId)
        )
      );
      let data = snap.docs.map((item) => ({
        id: item.id,
        ...item.data(),
      }));
      if (isFacultyRole) {
        data = data.filter((subject) =>
          subjectInFacultyScope(
            subject,
            explicitScope
          )
        );
      }
      setFilterSubjects(data);
      return data;
    } catch (error) {
      console.error(
        "Filter subject fetch error:",
        error
      );
      setFilterSubjects([]);
      return [];
    }
  };
  /* ============================================================
     STUDENT MARK PREPARATION
  ============================================================ */
  const prepareStudentMarks = async (studentList) => {
    if (!form.coId) {
      const state = {};
      studentList.forEach((student) => {
        state[student.id] = {
          markId: "",
          internalObtained: "",
          externalObtained: "",
          internalMaxMarks:
            form.internalMaxMarks ||
            "30",
          externalMaxMarks:
            form.externalMaxMarks ||
            "70",
          remarks: "",
        };
      });
      setStudentMarks(state);
      return;
    }
    const snap = await getDocs(
      query(
        collection(db, "co_marks"),
        where("coId", "==", form.coId)
      )
    );
    const existingMarks = snap.docs
      .map((item) => ({
        id: item.id,
        ...item.data(),
      }))
      .filter((item) =>
        canAccessAcademicRecord(item)
      );
    const state = {};
    studentList.forEach((student) => {
      const existing = existingMarks.find(
        (mark) =>
          mark.studentId ===
          student.id
      );
      state[student.id] = {
        markId: existing?.id || "",
        internalObtained:
          existing?.internalObtained ??
          "",
        externalObtained:
          existing?.externalObtained ??
          "",
        internalMaxMarks:
          existing?.internalMaxMarks ??
          form.internalMaxMarks ??
          "30",
        externalMaxMarks:
          existing?.externalMaxMarks ??
          form.externalMaxMarks ??
          "70",
        remarks:
          existing?.remarks || "",
      };
    });
    setStudentMarks(state);
  };
  /* ============================================================
     FORM CHAIN
  ============================================================ */
  const handleCollegeChange = async (event) => {
    if (!isSuperAdmin) {
      return;
    }
    const collegeId = event.target.value;
    setForm({
      ...form,
      collegeId,
      departmentId: "",
      branchId: "",
      subjectId: "",
      coId: "",
    });
    setDepartments([]);
    setBranches([]);
    setSubjects([]);
    setCourseOutcomes([]);
    setStudents([]);
    setStudentMarks({});
    await fetchDepartments(collegeId);
  };
  const handleDepartmentChange = async (event) => {
    const departmentId = event.target.value;
    setForm({
      ...form,
      departmentId,
      branchId: "",
      subjectId: "",
      coId: "",
    });
    setBranches([]);
    setSubjects([]);
    setCourseOutcomes([]);
    setStudents([]);
    setStudentMarks({});
    await fetchBranches(departmentId);
  };
  const handleBranchChange = async (event) => {
    const branchId = event.target.value;
    setForm({
      ...form,
      branchId,
      subjectId: "",
      coId: "",
    });
    setSubjects([]);
    setCourseOutcomes([]);
    setStudents([]);
    setStudentMarks({});
    await fetchSubjects(branchId);
    await fetchStudents(
      form.collegeId,
      form.departmentId,
      branchId
    );
  };
  const handleSubjectChange = async (event) => {
    const subjectId = event.target.value;
    setForm({
      ...form,
      subjectId,
      coId: "",
    });
    setCourseOutcomes([]);
    setStudentMarks({});
    await fetchCourseOutcomes(subjectId);
  };
  const handleCoChange = async (event) => {
    const coId = event.target.value;
    const updatedForm = {
      ...form,
      coId,
    };
    setForm(updatedForm);
    if (!coId) {
      await prepareStudentMarks(students);
      return;
    }
    if (students.length > 0) {
      const snap = await getDocs(
        query(
          collection(db, "co_marks"),
          where("coId", "==", coId)
        )
      );
      const existingMarks = snap.docs
        .map((item) => ({
          id: item.id,
          ...item.data(),
        }))
        .filter((item) =>
          canAccessAcademicRecord(item)
        );
      const state = {};
      students.forEach((student) => {
        const existing =
          existingMarks.find(
            (mark) =>
              mark.studentId ===
              student.id
          );
        state[student.id] = {
          markId:
            existing?.id || "",
          internalObtained:
            existing?.internalObtained ??
            "",
          externalObtained:
            existing?.externalObtained ??
            "",
          internalMaxMarks:
            existing?.internalMaxMarks ??
            updatedForm.internalMaxMarks,
          externalMaxMarks:
            existing?.externalMaxMarks ??
            updatedForm.externalMaxMarks,
          remarks:
            existing?.remarks || "",
        };
      });
      setStudentMarks(state);
    }
  };
  const handleFormChange = (event) => {
    setForm({
      ...form,
      [event.target.name]:
        event.target.value,
    });
  };
  /* ============================================================
     MARK PERMISSION HELPERS
  ============================================================ */
  const hasSavedMark = (studentId) =>
    Boolean(
      studentMarks?.[studentId]
        ?.markId
    );
  const canChangeStudentMark = (studentId) =>
    hasSavedMark(studentId)
      ? canEdit
      : canAdd;
  const handleStudentMarkChange = (
    studentId,
    field,
    value
  ) => {
    if (
      !canChangeStudentMark(
        studentId
      )
    ) {
      return;
    }
    setStudentMarks((previous) => ({
      ...previous,
      [studentId]: {
        ...previous[studentId],
        [field]: value,
      },
    }));
  };
  /* ============================================================
     VALIDATION
  ============================================================ */
  const validateAcademicScope = () => {
    if (!form.collegeId) {
      alert("Please select college");
      return false;
    }
    if (
      !canAccessCollege(
        form.collegeId
      )
    ) {
      alert(
        "You cannot manage CO attainment for another college."
      );
      return false;
    }
    if (!form.departmentId) {
      alert("Please select department");
      return false;
    }
    const department =
      departments.find(
        (item) =>
          item.id ===
          form.departmentId
      );
    if (!department) {
      alert(
        "The selected department is outside your permitted scope."
      );
      return false;
    }
    if (
      isFacultyRole &&
      !departmentInFacultyScope(
        form.departmentId
      )
    ) {
      alert(
        "You cannot manage CO attainment for this department."
      );
      return false;
    }
    if (!form.branchId) {
      alert("Please select branch");
      return false;
    }
    const branch =
      branches.find(
        (item) =>
          item.id ===
          form.branchId
      );
    if (!branch) {
      alert(
        "The selected branch is outside your permitted scope."
      );
      return false;
    }
    if (
      isFacultyRole &&
      !branchInFacultyScope(
        form.branchId
      )
    ) {
      alert(
        "You cannot manage CO attainment for this branch."
      );
      return false;
    }
    if (!form.subjectId) {
      alert("Please select subject");
      return false;
    }
    const subject =
      subjects.find(
        (item) =>
          item.id ===
          form.subjectId
      );
    if (!subject) {
      alert(
        "The selected subject is outside your permitted scope."
      );
      return false;
    }
    if (
      isFacultyRole &&
      !subjectInFacultyScope(
        subject
      )
    ) {
      alert(
        "You can manage CO attainment only for subjects assigned to your Faculty account."
      );
      return false;
    }
    return true;
  };
  const validateBaseForm = () => {
    if (!validateAcademicScope()) {
      return false;
    }
    if (!form.coId) {
      alert(
        "Please select course outcome"
      );
      return false;
    }
    if (
      !courseOutcomes.some(
        (co) =>
          co.id === form.coId
      )
    ) {
      alert(
        "The selected Course Outcome is not available in your current scope."
      );
      return false;
    }
    if (
      !form.internalMaxMarks ||
      Number(form.internalMaxMarks) <= 0
    ) {
      alert(
        "Please enter valid internal max marks"
      );
      return false;
    }
    if (
      !form.externalMaxMarks ||
      Number(form.externalMaxMarks) <= 0
    ) {
      alert(
        "Please enter valid external max marks"
      );
      return false;
    }
    if (students.length === 0) {
      alert(
        "No students found for selected branch"
      );
      return false;
    }
    return true;
  };
  const validateMarks = () => {
    const editableStudents =
      students.filter((student) =>
        canChangeStudentMark(
          student.id
        )
      );
    if (
      editableStudents.length ===
      0
    ) {
      alert(
        "There are no student mark rows that your current permission can Add or Edit."
      );
      return false;
    }
    for (
      const student of
      editableStudents
    ) {
      const mark =
        studentMarks[
          student.id
        ] || {};
      if (
        mark.internalObtained ===
          "" ||
        mark.internalObtained ===
          null ||
        mark.internalObtained ===
          undefined
      ) {
        alert(
          `Please enter internal marks for ${getStudentName(
            student
          )}`
        );
        return false;
      }
      if (
        mark.externalObtained ===
          "" ||
        mark.externalObtained ===
          null ||
        mark.externalObtained ===
          undefined
      ) {
        alert(
          `Please enter external marks for ${getStudentName(
            student
          )}`
        );
        return false;
      }
      if (
        Number(
          mark.internalObtained
        ) < 0
      ) {
        alert(
          `Internal marks cannot be negative for ${getStudentName(
            student
          )}`
        );
        return false;
      }
      if (
        Number(
          mark.externalObtained
        ) < 0
      ) {
        alert(
          `External marks cannot be negative for ${getStudentName(
            student
          )}`
        );
        return false;
      }
      if (
        Number(
          mark.internalObtained
        ) >
        Number(
          form.internalMaxMarks
        )
      ) {
        alert(
          `Internal marks cannot be greater than max marks for ${getStudentName(
            student
          )}`
        );
        return false;
      }
      if (
        Number(
          mark.externalObtained
        ) >
        Number(
          form.externalMaxMarks
        )
      ) {
        alert(
          `External marks cannot be greater than max marks for ${getStudentName(
            student
          )}`
        );
        return false;
      }
    }
    return true;
  };
  /* ============================================================
     SELECTED MASTER HELPERS
  ============================================================ */
  const getSelectedCO = () =>
    courseOutcomes.find(
      (co) =>
        co.id === form.coId
    );
  const getSelectedSubject = () =>
    subjects.find(
      (subject) =>
        subject.id ===
        form.subjectId
    );
  const getSelectedCollege = () =>
    colleges.find(
      (college) =>
        college.id ===
        form.collegeId
    );
  const getSelectedDepartment = () =>
    departments.find(
      (department) =>
        department.id ===
        form.departmentId
    );
  const getSelectedBranch = () =>
    branches.find(
      (branch) =>
        branch.id ===
        form.branchId
    );
  const getConfigForSubject = () =>
    configs.find(
      (config) =>
        config.subjectId ===
          form.subjectId &&
        config.status ===
          "Active" &&
        canAccessAcademicRecord(
          config
        )
    );
  /* ============================================================
     ATTAINMENT LEVEL
  ============================================================ */
  const getAttainmentLevel = (
    finalAttainment,
    config
  ) => {
    if (!config) {
      return "Not Configured";
    }
    const level1From =
      config.level1From ??
      config.attainmentLevels
        ?.level1?.from ??
      40;
    const level1To =
      config.level1To ??
      config.attainmentLevels
        ?.level1?.to ??
      49;
    const level2From =
      config.level2From ??
      config.attainmentLevels
        ?.level2?.from ??
      50;
    const level2To =
      config.level2To ??
      config.attainmentLevels
        ?.level2?.to ??
      59;
    const level3From =
      config.level3From ??
      config.attainmentLevels
        ?.level3?.from ??
      60;
    const level3To =
      config.level3To ??
      config.attainmentLevels
        ?.level3?.to ??
      100;
    const value =
      Number(
        finalAttainment || 0
      );
    if (
      value >=
        Number(level3From) &&
      value <=
        Number(level3To)
    ) {
      return "Level 3";
    }
    if (
      value >=
        Number(level2From) &&
      value <=
        Number(level2To)
    ) {
      return "Level 2";
    }
    if (
      value >=
        Number(level1From) &&
      value <=
        Number(level1To)
    ) {
      return "Level 1";
    }
    return "Below Level";
  };
  /* ============================================================
     CO MARKS
  ============================================================ */
  const checkDuplicateMark = async (
    studentId,
    coId
  ) => {
    const snap = await getDocs(
      query(
        collection(db, "co_marks"),
        where(
          "studentId",
          "==",
          studentId
        ),
        where(
          "coId",
          "==",
          coId
        )
      )
    );
    if (snap.empty) {
      return null;
    }
    const record = {
      id: snap.docs[0].id,
      ...snap.docs[0].data(),
    };
    return canAccessAcademicRecord(
      record
    )
      ? record
      : null;
  };
  const handleSaveMarks = async (
    event
  ) => {
    event.preventDefault();
    if (!canAdd && !canEdit) {
      alert(
        "You do not have Add or Edit permission for CO marks."
      );
      return;
    }
    if (!validateBaseForm()) {
      return;
    }
    if (!validateMarks()) {
      return;
    }
    try {
      setSavingMarks(true);
      const college =
        getSelectedCollege();
      const department =
        getSelectedDepartment();
      const branch =
        getSelectedBranch();
      const subject =
        getSelectedSubject();
      const co =
        getSelectedCO();
      let createdCount = 0;
      let updatedCount = 0;
      let skippedCount = 0;
      for (
        const student of
        students
      ) {
        const mark =
          studentMarks[
            student.id
          ] || {};
        const existing =
          await checkDuplicateMark(
            student.id,
            form.coId
          );
        if (
          existing &&
          !canEdit
        ) {
          skippedCount += 1;
          continue;
        }
        if (
          !existing &&
          !canAdd
        ) {
          skippedCount += 1;
          continue;
        }
        const payload = {
          collegeId:
            form.collegeId,
          collegeName:
            getCollegeName(
              college
            ),
          departmentId:
            form.departmentId,
          departmentName:
            getDepartmentName(
              department
            ),
          branchId:
            form.branchId,
          branchName:
            getBranchName(
              branch
            ),
          subjectId:
            form.subjectId,
          subjectName:
            getSubjectName(
              subject
            ),
          subjectCode:
            getSubjectCode(
              subject
            ),
          coId:
            form.coId,
          coCode:
            co?.coCode || "",
          coTitle:
            co?.coTitle || "",
          studentId:
            student.id,
          studentName:
            getStudentName(
              student
            ),
          studentEmail:
            student.email || "",
          studentRoll:
            getStudentRoll(
              student
            ),
          internalObtained:
            Number(
              mark.internalObtained ||
                0
            ),
          externalObtained:
            Number(
              mark.externalObtained ||
                0
            ),
          internalMaxMarks:
            Number(
              form.internalMaxMarks ||
                0
            ),
          externalMaxMarks:
            Number(
              form.externalMaxMarks ||
                0
            ),
          remarks:
            mark.remarks || "",
          updatedAt:
            serverTimestamp(),
        };
        if (existing) {
          await updateDoc(
            doc(
              db,
              "co_marks",
              existing.id
            ),
            payload
          );
          updatedCount += 1;
        } else {
          await addDoc(
            collection(
              db,
              "co_marks"
            ),
            {
              ...payload,
              createdAt:
                serverTimestamp(),
            }
          );
          createdCount += 1;
        }
      }
      alert(
        `CO marks save completed.\n\nCreated: ${createdCount}\nUpdated: ${updatedCount}\nSkipped by permission: ${skippedCount}`
      );
      await fetchCoMarks();
      await handleCoChange({
        target: {
          value: form.coId,
        },
      });
    } catch (error) {
      console.error(
        "Save CO marks error:",
        error
      );
      alert(
        "Failed to save CO marks"
      );
    } finally {
      setSavingMarks(false);
    }
  };
  /* ============================================================
     ATTAINMENT CALCULATION
  ============================================================ */
  const checkDuplicateAttainment = async (
    coId
  ) => {
    const snap = await getDocs(
      query(
        collection(
          db,
          "co_attainment"
        ),
        where(
          "subjectId",
          "==",
          form.subjectId
        ),
        where(
          "coId",
          "==",
          coId
        )
      )
    );
    if (snap.empty) {
      return null;
    }
    const record = {
      id: snap.docs[0].id,
      ...snap.docs[0].data(),
    };
    return canAccessAcademicRecord(
      record
    )
      ? record
      : null;
  };
  const hasSavedAttainment = (
    coId,
    subjectId = form.subjectId
  ) =>
    coAttainments.some(
      (item) =>
        item.coId === coId &&
        item.subjectId ===
          subjectId &&
        canAccessAcademicRecord(
          item
        )
    );
  const canChangeAttainment = (
    coId,
    subjectId = form.subjectId
  ) =>
    hasSavedAttainment(
      coId,
      subjectId
    )
      ? canEdit
      : canAdd;
  const calculateSingleCO = async (
    co
  ) => {
    if (
      !co ||
      !validateAcademicScope()
    ) {
      return null;
    }
    const config =
      getConfigForSubject();
    if (!config) {
      alert(
        "Please create active CO attainment configuration for this subject"
      );
      return null;
    }
    const snap = await getDocs(
      query(
        collection(db, "co_marks"),
        where(
          "subjectId",
          "==",
          form.subjectId
        ),
        where(
          "coId",
          "==",
          co.id
        )
      )
    );
    const marks = snap.docs
      .map((item) => ({
        id: item.id,
        ...item.data(),
      }))
      .filter((item) =>
        canAccessAcademicRecord(
          item
        )
      );
    if (marks.length === 0) {
      return null;
    }
    const internalPercentages =
      marks.map((mark) => {
        const obtained =
          Number(
            mark.internalObtained ||
              0
          );
        const max =
          Number(
            mark.internalMaxMarks ||
              form.internalMaxMarks ||
              0
          );
        return max > 0
          ? (obtained / max) *
              100
          : 0;
      });
    const externalPercentages =
      marks.map((mark) => {
        const obtained =
          Number(
            mark.externalObtained ||
              0
          );
        const max =
          Number(
            mark.externalMaxMarks ||
              form.externalMaxMarks ||
              0
          );
        return max > 0
          ? (obtained / max) *
              100
          : 0;
      });
    const internalAttainment =
      internalPercentages.reduce(
        (sum, value) =>
          sum + value,
        0
      ) /
      internalPercentages.length;
    const externalAttainment =
      externalPercentages.reduce(
        (sum, value) =>
          sum + value,
        0
      ) /
      externalPercentages.length;
    const internalWeight =
      Number(
        config.internalWeight ||
          40
      );
    const externalWeight =
      Number(
        config.externalWeight ||
          60
      );
    const finalAttainment =
      (internalAttainment *
        internalWeight) /
        100 +
      (externalAttainment *
        externalWeight) /
        100;
    const minimumPassing =
      Number(
        config.minimumPassingPercentage ||
          40
      );
    const passedStudents =
      marks.filter((mark) => {
        const internalPercentage =
          Number(
            mark.internalMaxMarks ||
              0
          ) > 0
            ? (Number(
                mark.internalObtained ||
                  0
              ) /
                Number(
                  mark.internalMaxMarks ||
                    0
                )) *
              100
            : 0;
        const externalPercentage =
          Number(
            mark.externalMaxMarks ||
              0
          ) > 0
            ? (Number(
                mark.externalObtained ||
                  0
              ) /
                Number(
                  mark.externalMaxMarks ||
                    0
                )) *
              100
            : 0;
        const studentFinal =
          (internalPercentage *
            internalWeight) /
            100 +
          (externalPercentage *
            externalWeight) /
            100;
        return (
          studentFinal >=
          minimumPassing
        );
      }).length;
    const target =
      Number(
        config.targetPercentage ||
          co.targetAttainment ||
          60
      );
    const attainmentLevel =
      getAttainmentLevel(
        finalAttainment,
        config
      );
    return {
      co,
      marks,
      internalAttainment:
        Number(
          internalAttainment.toFixed(
            2
          )
        ),
      externalAttainment:
        Number(
          externalAttainment.toFixed(
            2
          )
        ),
      finalAttainment:
        Number(
          finalAttainment.toFixed(
            2
          )
        ),
      target,
      attainmentLevel,
      status:
        finalAttainment >=
        target
          ? "Achieved"
          : "Not Achieved",
      totalStudents:
        marks.length,
      passedStudents,
      passPercentage:
        marks.length > 0
          ? Number(
              (
                (passedStudents /
                  marks.length) *
                100
              ).toFixed(2)
            )
          : 0,
      config,
    };
  };
  const saveAttainmentResult = async (
    result
  ) => {
    if (
      !result ||
      !validateAcademicScope()
    ) {
      return {
        status: "skipped",
        reason:
          "Invalid academic scope.",
      };
    }
    const existing =
      await checkDuplicateAttainment(
        result.co.id
      );
    if (
      existing &&
      !canEdit
    ) {
      return {
        status: "skipped",
        reason:
          "Edit permission is required to recalculate an existing CO attainment.",
      };
    }
    if (
      !existing &&
      !canAdd
    ) {
      return {
        status: "skipped",
        reason:
          "Add permission is required to create a CO attainment result.",
      };
    }
    const college =
      getSelectedCollege();
    const department =
      getSelectedDepartment();
    const branch =
      getSelectedBranch();
    const subject =
      getSelectedSubject();
    const payload = {
      collegeId:
        form.collegeId,
      collegeName:
        getCollegeName(
          college
        ) ||
        result.co.collegeName ||
        "",
      departmentId:
        form.departmentId,
      departmentName:
        getDepartmentName(
          department
        ) ||
        result.co.departmentName ||
        "",
      branchId:
        form.branchId,
      branchName:
        getBranchName(
          branch
        ) ||
        result.co.branchName ||
        "",
      subjectId:
        form.subjectId,
      subjectName:
        getSubjectName(
          subject
        ) ||
        result.co.subjectName ||
        "",
      subjectCode:
        getSubjectCode(
          subject
        ) ||
        result.co.subjectCode ||
        "",
      coId:
        result.co.id,
      courseOutcomeId:
        result.co.id,
      coCode:
        result.co.coCode ||
        "",
      coTitle:
        result.co.coTitle ||
        "",
      coDescription:
        result.co.coDescription ||
        "",
      bloomLevel:
        result.co.bloomLevel ||
        "",
      internalWeight:
        Number(
          result.config
            .internalWeight ||
            40
        ),
      externalWeight:
        Number(
          result.config
            .externalWeight ||
            60
        ),
      internalAttainment:
        result.internalAttainment,
      externalAttainment:
        result.externalAttainment,
      finalAttainment:
        result.finalAttainment,
      overallAttainment:
        result.finalAttainment,
      attainment:
        result.finalAttainment,
      target:
        result.target,
      targetPercentage:
        result.target,
      attainmentLevel:
        result.attainmentLevel,
      status:
        result.status,
      totalStudents:
        result.totalStudents,
      passedStudents:
        result.passedStudents,
      passPercentage:
        result.passPercentage,
      calculationRemark:
        form.calculationRemark ||
        "",
      calculatedAt:
        serverTimestamp(),
      updatedAt:
        serverTimestamp(),
    };
    if (existing) {
      await updateDoc(
        doc(
          db,
          "co_attainment",
          existing.id
        ),
        payload
      );
      return {
        status: "updated",
      };
    }
    await addDoc(
      collection(
        db,
        "co_attainment"
      ),
      {
        ...payload,
        createdAt:
          serverTimestamp(),
      }
    );
    return {
      status: "created",
    };
  };
  const handleCalculateSelectedCO = async () => {
    if (!canAdd && !canEdit) {
      alert(
        "You do not have Add or Edit permission to calculate CO attainment."
      );
      return;
    }
    if (!validateBaseForm()) {
      return;
    }
    const selectedCO =
      getSelectedCO();
    if (!selectedCO) {
      alert(
        "Selected CO not found"
      );
      return;
    }
    if (
      !canChangeAttainment(
        selectedCO.id
      )
    ) {
      alert(
        hasSavedAttainment(
          selectedCO.id
        )
          ? "Edit permission is required to recalculate this CO attainment."
          : "Add permission is required to calculate this CO attainment."
      );
      return;
    }
    try {
      setCalculating(true);
      const result =
        await calculateSingleCO(
          selectedCO
        );
      if (!result) {
        alert(
          "No marks found for selected CO. Please save marks first."
        );
        return;
      }
      const saveResult =
        await saveAttainmentResult(
          result
        );
      if (
        saveResult.status ===
        "skipped"
      ) {
        alert(
          saveResult.reason
        );
        return;
      }
      alert(
        saveResult.status ===
          "created"
          ? "Selected CO attainment calculated successfully"
          : "Selected CO attainment recalculated successfully"
      );
      await fetchCoAttainments();
    } catch (error) {
      console.error(
        "Selected CO calculation error:",
        error
      );
      alert(
        "Failed to calculate selected CO attainment"
      );
    } finally {
      setCalculating(false);
    }
  };
  const handleCalculateAllCO = async () => {
    if (!canAdd && !canEdit) {
      alert(
        "You do not have Add or Edit permission to calculate CO attainment."
      );
      return;
    }
    if (!validateAcademicScope()) {
      return;
    }
    if (!form.subjectId) {
      alert(
        "Please select subject first"
      );
      return;
    }
    if (
      courseOutcomes.length ===
      0
    ) {
      alert(
        "No CO found for selected subject"
      );
      return;
    }
    try {
      setCalculating(true);
      let createdCount = 0;
      let updatedCount = 0;
      let skippedCount = 0;
      let noMarksCount = 0;
      for (
        const co of
        courseOutcomes
      ) {
        if (
          !canChangeAttainment(
            co.id
          )
        ) {
          skippedCount += 1;
          continue;
        }
        const result =
          await calculateSingleCO(
            co
          );
        if (!result) {
          noMarksCount += 1;
          continue;
        }
        const saveResult =
          await saveAttainmentResult(
            result
          );
        if (
          saveResult.status ===
          "created"
        ) {
          createdCount += 1;
        } else if (
          saveResult.status ===
          "updated"
        ) {
          updatedCount += 1;
        } else {
          skippedCount += 1;
        }
      }
      alert(
        `CO attainment calculation completed.\n\nCreated: ${createdCount}\nRecalculated: ${updatedCount}\nSkipped by permission: ${skippedCount}\nNo marks found: ${noMarksCount}`
      );
      await fetchCoAttainments();
    } catch (error) {
      console.error(
        "All CO calculation error:",
        error
      );
      alert(
        "Failed to calculate all CO attainments"
      );
    } finally {
      setCalculating(false);
    }
  };
  /* ============================================================
     FILTER HANDLERS
  ============================================================ */
  const handleFilterCollegeChange = async (event) => {
    if (!isSuperAdmin) {
      return;
    }
    const collegeId = event.target.value;
    setFilterCollegeId(collegeId);
    setFilterDepartmentId("");
    setFilterBranchId("");
    setFilterSubjectId("");
    setFilterDepartments([]);
    setFilterBranches([]);
    setFilterSubjects([]);
    await fetchFilterDepartments(collegeId);
  };
  const handleFilterDepartmentChange = async (event) => {
    const departmentId = event.target.value;
    setFilterDepartmentId(departmentId);
    setFilterBranchId("");
    setFilterSubjectId("");
    setFilterBranches([]);
    setFilterSubjects([]);
    await fetchFilterBranches(departmentId);
  };
  const handleFilterBranchChange = async (event) => {
    const branchId = event.target.value;
    setFilterBranchId(branchId);
    setFilterSubjectId("");
    setFilterSubjects([]);
    await fetchFilterSubjects(branchId);
  };
  /* ============================================================
     DELETE ATTAINMENT
  ============================================================ */
  const handleDeleteAttainment = async (item) => {
    if (!canDelete) {
      alert(
        "You do not have Delete permission."
      );
      return;
    }
    if (
      !item ||
      !canAccessAcademicRecord(
        item
      )
    ) {
      alert(
        "You cannot delete this CO attainment record."
      );
      return;
    }
    if (
      !window.confirm(
        "Delete this CO attainment calculation record?"
      )
    ) {
      return;
    }
    try {
      setDeletingId(item.id);
      await deleteDoc(
        doc(
          db,
          "co_attainment",
          item.id
        )
      );
      alert(
        "CO attainment record deleted successfully"
      );
      await fetchCoAttainments();
    } catch (error) {
      console.error(
        "CO attainment delete error:",
        error
      );
      alert(
        "Failed to delete CO attainment record"
      );
    } finally {
      setDeletingId("");
    }
  };
  /* ============================================================
     FILTERED ATTAINMENTS
  ============================================================ */
  const filteredAttainments = useMemo(() => {
    return coAttainments.filter((item) => {
      if (
        !canAccessAcademicRecord(
          item
        )
      ) {
        return false;
      }
      const collegeMatch =
        filterCollegeId
          ? item.collegeId ===
            filterCollegeId
          : true;
      const departmentMatch =
        filterDepartmentId
          ? item.departmentId ===
            filterDepartmentId
          : true;
      const branchMatch =
        filterBranchId
          ? item.branchId ===
            filterBranchId
          : true;
      const subjectMatch =
        filterSubjectId
          ? item.subjectId ===
            filterSubjectId
          : true;
      const text = `
        ${item.collegeName || ""}
        ${item.departmentName || ""}
        ${item.branchName || ""}
        ${item.subjectName || ""}
        ${item.subjectCode || ""}
        ${item.coCode || ""}
        ${item.coTitle || ""}
        ${item.coDescription || ""}
        ${item.status || ""}
        ${item.attainmentLevel || ""}
      `.toLowerCase();
      return (
        collegeMatch &&
        departmentMatch &&
        branchMatch &&
        subjectMatch &&
        text.includes(
          searchText.toLowerCase()
        )
      );
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    coAttainments,
    filterCollegeId,
    filterDepartmentId,
    filterBranchId,
    filterSubjectId,
    searchText,
    activeRole,
    scopedCollegeId,
    facultySubjectScope,
  ]);
  /* ============================================================
     STATS
  ============================================================ */
  const stats = useMemo(() => {
    const total =
      filteredAttainments.length;
    const achieved =
      filteredAttainments.filter(
        (item) =>
          item.status ===
          "Achieved"
      ).length;
    const notAchieved =
      filteredAttainments.filter(
        (item) =>
          item.status ===
          "Not Achieved"
      ).length;
    const avgInternal =
      total > 0
        ? (
            filteredAttainments.reduce(
              (sum, item) =>
                sum +
                Number(
                  item.internalAttainment ||
                    0
                ),
              0
            ) / total
          ).toFixed(2)
        : 0;
    const avgExternal =
      total > 0
        ? (
            filteredAttainments.reduce(
              (sum, item) =>
                sum +
                Number(
                  item.externalAttainment ||
                    0
                ),
              0
            ) / total
          ).toFixed(2)
        : 0;
    const avgFinal =
      total > 0
        ? (
            filteredAttainments.reduce(
              (sum, item) =>
                sum +
                Number(
                  item.finalAttainment ||
                    0
                ),
              0
            ) / total
          ).toFixed(2)
        : 0;
    return {
      total,
      achieved,
      notAchieved,
      avgInternal,
      avgExternal,
      avgFinal,
    };
  }, [filteredAttainments]);
  const selectedAttainmentCanChange =
    form.coId
      ? canChangeAttainment(
          form.coId
        )
      : false;
  /* ============================================================
     ACCESS STATES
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
              Loading CO Attainment Calculation...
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
              OBE Hub
            </li>
            <li className="breadcrumb-item active">
              CO Attainment Calculation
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
  /* ============================================================
     UI
  ============================================================ */
  return (
    <div className="container-fluid co-attainment-calculation-page">
      <div className="page-header">
        <ol className="breadcrumb">
          <li className="breadcrumb-item">
            OBE Hub
          </li>
          <li className="breadcrumb-item active">
            CO Attainment Calculation
          </li>
        </ol>
      </div>
      <div className="content-wrapper">
        {scopeError && (
          <div className="alert alert-warning">
            {scopeError}
          </div>
        )}
        <div className="row gutters">
          <div className="col-xl-12 col-lg-12 col-md-12 col-sm-12">
            <div className="card">
              <div className="card-header">
                <div className="d-flex justify-content-between align-items-center flex-wrap">
                  <div className="card-title">
                    <u>
                      CO Attainment Calculation Manager
                    </u>
                  </div>
                  <div className="text-right mt-2 mt-md-0">
                    <small className="d-block">
                      Active Role:{" "}
                      <strong>
                        {activeRole || "-"}
                      </strong>
                    </small>
                    {isFacultyRole && (
                      <small className="text-muted">
                        Mapped subjects only
                      </small>
                    )}
                  </div>
                </div>
              </div>
              <div className="card-body">
                <form onSubmit={handleSaveMarks}>
                  {/* Academic selection */}
                  <div className="row mb-3">
                    <div className="col-12 col-md-3 mb-2">
                      {isSuperAdmin ? (
                        <select
                          className="form-control defineDrop"
                          name="collegeId"
                          required
                          value={form.collegeId}
                          onChange={handleCollegeChange}
                        >
                          <option value="">
                            Select College
                          </option>
                          {colleges.map((college) => (
                            <option
                              key={college.id}
                              value={college.id}
                            >
                              {getCollegeName(college)}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <input
                          className="form-control"
                          value={
                            colleges.find(
                              (college) =>
                                college.id ===
                                form.collegeId
                            )
                              ? getCollegeName(
                                  colleges.find(
                                    (college) =>
                                      college.id ===
                                      form.collegeId
                                  )
                                )
                              : loggedInUser?.collegeName ||
                                "-"
                          }
                          readOnly
                        />
                      )}
                    </div>
                    <div className="col-12 col-md-3 mb-2">
                      <select
                        className="form-control defineDrop"
                        name="departmentId"
                        required
                        value={form.departmentId}
                        onChange={handleDepartmentChange}
                      >
                        <option value="">
                          Select Department
                        </option>
                        {departments.map((department) => (
                          <option
                            key={department.id}
                            value={department.id}
                          >
                            {getDepartmentName(department)}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="col-12 col-md-3 mb-2">
                      <select
                        className="form-control defineDrop"
                        name="branchId"
                        required
                        value={form.branchId}
                        onChange={handleBranchChange}
                      >
                        <option value="">
                          Select Branch
                        </option>
                        {branches.map((branch) => (
                          <option
                            key={branch.id}
                            value={branch.id}
                          >
                            {getBranchName(branch)}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="col-12 col-md-3 mb-2">
                      <select
                        className="form-control defineDrop"
                        name="subjectId"
                        required
                        value={form.subjectId}
                        onChange={handleSubjectChange}
                      >
                        <option value="">
                          Select Subject
                        </option>
                        {subjects.map((subject) => (
                          <option
                            key={subject.id}
                            value={subject.id}
                          >
                            {getSubjectName(subject)}
                            {getSubjectCode(subject)
                              ? ` - ${getSubjectCode(subject)}`
                              : ""}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                  {/* CO + marks settings */}
                  <div className="row mb-3">
                    <div className="col-12 col-md-3 mb-2">
                      <select
                        className="form-control defineDrop"
                        name="coId"
                        required
                        value={form.coId}
                        onChange={handleCoChange}
                      >
                        <option value="">
                          Select CO
                        </option>
                        {courseOutcomes.map((co) => (
                          <option
                            key={co.id}
                            value={co.id}
                          >
                            {co.coCode} - {co.coTitle}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="col-12 col-md-2 mb-2">
                      <input
                        type="number"
                        min="1"
                        className="form-control"
                        name="internalMaxMarks"
                        placeholder="Internal Max"
                        value={form.internalMaxMarks}
                        onChange={handleFormChange}
                        disabled={
                          !canAdd &&
                          !canEdit
                        }
                      />
                    </div>
                    <div className="col-12 col-md-2 mb-2">
                      <input
                        type="number"
                        min="1"
                        className="form-control"
                        name="externalMaxMarks"
                        placeholder="External Max"
                        value={form.externalMaxMarks}
                        onChange={handleFormChange}
                        disabled={
                          !canAdd &&
                          !canEdit
                        }
                      />
                    </div>
                    <div className="col-12 col-md-3 mb-2">
                      <input
                        className="form-control"
                        name="calculationRemark"
                        placeholder="Calculation Remarks"
                        value={form.calculationRemark}
                        onChange={handleFormChange}
                        disabled={
                          !canAdd &&
                          !canEdit
                        }
                      />
                    </div>
                    <div className="col-12 col-md-2 mb-2">
                      {(canAdd || canEdit) && (
                        <button
                          className="btn btn-primary w-100 defineButton"
                          disabled={
                            savingMarks ||
                            !form.coId
                          }
                        >
                          {savingMarks
                            ? "Saving..."
                            : "Save Marks"}
                        </button>
                      )}
                    </div>
                  </div>
                  {/* Calculation controls */}
                  <div className="row mb-3">
                    {(canAdd || canEdit) && (
                      <>
                        <div className="col-12 col-md-3 mb-2">
                          <button
                            type="button"
                            className="btn btn-success w-100"
                            disabled={
                              calculating ||
                              !form.coId ||
                              !selectedAttainmentCanChange
                            }
                            onClick={
                              handleCalculateSelectedCO
                            }
                          >
                            {calculating
                              ? "Calculating..."
                              : hasSavedAttainment(
                                  form.coId
                                )
                                ? "Recalculate Selected CO"
                                : "Calculate Selected CO"}
                          </button>
                        </div>
                        <div className="col-12 col-md-3 mb-2">
                          <button
                            type="button"
                            className="btn btn-warning w-100"
                            disabled={
                              calculating ||
                              !form.subjectId
                            }
                            onClick={
                              handleCalculateAllCO
                            }
                          >
                            {calculating
                              ? "Calculating..."
                              : "Calculate All COs"}
                          </button>
                        </div>
                      </>
                    )}
                    <div className="col-12 col-md-3 mb-2">
                      <button
                        type="button"
                        className="btn btn-secondary w-100"
                        onClick={resetForm}
                      >
                        Reset
                      </button>
                    </div>
                    <div className="col-12 col-md-3 mb-2">
                      <button
                        type="button"
                        className="btn btn-primary w-100 defineButton"
                        onClick={async () => {
                          await Promise.all([
                            fetchConfigs(),
                            fetchCoMarks(),
                            fetchCoAttainments(),
                          ]);
                        }}
                      >
                        Refresh
                      </button>
                    </div>
                  </div>
                  {!canAdd &&
                    !canEdit && (
                      <div className="alert alert-info">
                        You have view-only access. Student marks and CO attainment calculations cannot be changed.
                      </div>
                    )}
                  {/* Student marks */}
                  <div className="table-responsive mb-4">
                    <table className="table table-bordered table-hover co-student-marks-table">
                      <thead>
                        <tr>
                          <th>Student</th>
                          <th>Roll No.</th>
                          <th>Email</th>
                          <th>Internal Marks</th>
                          <th>External Marks</th>
                          <th>Remarks</th>
                          <th>Permission</th>
                        </tr>
                      </thead>
                      <tbody>
                        {students.length === 0 ? (
                          <tr>
                            <td
                              colSpan="7"
                              className="text-center"
                            >
                              Select college, department, branch, subject and CO to load students
                            </td>
                          </tr>
                        ) : (
                          students.map((student) => {
                            const rowEditable =
                              canChangeStudentMark(
                                student.id
                              );
                            const existing =
                              hasSavedMark(
                                student.id
                              );
                            return (
                              <tr key={student.id}>
                                <td>
                                  {getStudentName(student)}
                                </td>
                                <td>
                                  {getStudentRoll(student) ||
                                    "-"}
                                </td>
                                <td>
                                  {student.email || "-"}
                                </td>
                                <td>
                                  <input
                                    type="number"
                                    min="0"
                                    max={
                                      form.internalMaxMarks ||
                                      undefined
                                    }
                                    className="form-control"
                                    placeholder="Internal"
                                    value={
                                      studentMarks[
                                        student.id
                                      ]?.internalObtained ??
                                      ""
                                    }
                                    disabled={!rowEditable}
                                    onChange={(event) =>
                                      handleStudentMarkChange(
                                        student.id,
                                        "internalObtained",
                                        event.target.value
                                      )
                                    }
                                  />
                                </td>
                                <td>
                                  <input
                                    type="number"
                                    min="0"
                                    max={
                                      form.externalMaxMarks ||
                                      undefined
                                    }
                                    className="form-control"
                                    placeholder="External"
                                    value={
                                      studentMarks[
                                        student.id
                                      ]?.externalObtained ??
                                      ""
                                    }
                                    disabled={!rowEditable}
                                    onChange={(event) =>
                                      handleStudentMarkChange(
                                        student.id,
                                        "externalObtained",
                                        event.target.value
                                      )
                                    }
                                  />
                                </td>
                                <td>
                                  <input
                                    className="form-control"
                                    placeholder="Remarks"
                                    value={
                                      studentMarks[
                                        student.id
                                      ]?.remarks ||
                                      ""
                                    }
                                    disabled={!rowEditable}
                                    onChange={(event) =>
                                      handleStudentMarkChange(
                                        student.id,
                                        "remarks",
                                        event.target.value
                                      )
                                    }
                                  />
                                </td>
                                <td>
                                  <span
                                    className={
                                      rowEditable
                                        ? existing
                                          ? "badge badge-warning"
                                          : "badge badge-success"
                                        : "badge badge-secondary"
                                    }
                                  >
                                    {rowEditable
                                      ? existing
                                        ? "EDIT"
                                        : "ADD"
                                      : "VIEW"}
                                  </span>
                                </td>
                              </tr>
                            );
                          })
                        )}
                      </tbody>
                    </table>
                  </div>
                </form>
                {/* Summary */}
                <div className="row mb-3">
                  <div className="col-6 col-md-2 mb-2">
                    <div className="alert alert-info mb-0">
                      <b>Total:</b>{" "}
                      {stats.total}
                    </div>
                  </div>
                  <div className="col-6 col-md-2 mb-2">
                    <div className="alert alert-success mb-0">
                      <b>Achieved:</b>{" "}
                      {stats.achieved}
                    </div>
                  </div>
                  <div className="col-6 col-md-2 mb-2">
                    <div className="alert alert-warning mb-0">
                      <b>Not Achieved:</b>{" "}
                      {stats.notAchieved}
                    </div>
                  </div>
                  <div className="col-6 col-md-2 mb-2">
                    <div className="alert alert-primary mb-0">
                      <b>Avg Internal:</b>{" "}
                      {stats.avgInternal}%
                    </div>
                  </div>
                  <div className="col-6 col-md-2 mb-2">
                    <div className="alert alert-info mb-0">
                      <b>Avg External:</b>{" "}
                      {stats.avgExternal}%
                    </div>
                  </div>
                  <div className="col-6 col-md-2 mb-2">
                    <div className="alert alert-success mb-0">
                      <b>Avg Final:</b>{" "}
                      {stats.avgFinal}%
                    </div>
                  </div>
                </div>
                {/* Filters */}
                <div className="row mb-3">
                  <div className="col-12 col-md-2 mb-2">
                    {isSuperAdmin ? (
                      <select
                        className="form-control defineDrop"
                        value={filterCollegeId}
                        onChange={handleFilterCollegeChange}
                      >
                        <option value="">
                          All Colleges
                        </option>
                        {colleges.map((college) => (
                          <option
                            key={college.id}
                            value={college.id}
                          >
                            {getCollegeName(college)}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <input
                        className="form-control"
                        value={
                          colleges.find(
                            (college) =>
                              college.id ===
                              filterCollegeId
                          )
                            ? getCollegeName(
                                colleges.find(
                                  (college) =>
                                    college.id ===
                                    filterCollegeId
                                )
                              )
                            : loggedInUser?.collegeName ||
                              "-"
                        }
                        readOnly
                      />
                    )}
                  </div>
                  <div className="col-12 col-md-2 mb-2">
                    <select
                      className="form-control defineDrop"
                      value={filterDepartmentId}
                      onChange={handleFilterDepartmentChange}
                    >
                      <option value="">
                        All Departments
                      </option>
                      {filterDepartments.map(
                        (department) => (
                          <option
                            key={department.id}
                            value={department.id}
                          >
                            {getDepartmentName(department)}
                          </option>
                        )
                      )}
                    </select>
                  </div>
                  <div className="col-12 col-md-2 mb-2">
                    <select
                      className="form-control defineDrop"
                      value={filterBranchId}
                      onChange={handleFilterBranchChange}
                    >
                      <option value="">
                        All Branches
                      </option>
                      {filterBranches.map((branch) => (
                        <option
                          key={branch.id}
                          value={branch.id}
                        >
                          {getBranchName(branch)}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="col-12 col-md-2 mb-2">
                    <select
                      className="form-control defineDrop"
                      value={filterSubjectId}
                      onChange={(event) =>
                        setFilterSubjectId(
                          event.target.value
                        )
                      }
                    >
                      <option value="">
                        All Subjects
                      </option>
                      {filterSubjects.map((subject) => (
                        <option
                          key={subject.id}
                          value={subject.id}
                        >
                          {getSubjectName(subject)}
                          {getSubjectCode(subject)
                            ? ` - ${getSubjectCode(subject)}`
                            : ""}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="col-12 col-md-3 mb-2">
                    <input
                      className="form-control"
                      placeholder="Search subject, CO, status"
                      value={searchText}
                      onChange={(event) =>
                        setSearchText(
                          event.target.value
                        )
                      }
                    />
                  </div>
                  <div className="col-12 col-md-1 mb-2">
                    <button
                      type="button"
                      className="btn btn-primary w-100 defineButton"
                      onClick={() =>
                        fetchCoAttainments()
                      }
                    >
                      ↻
                    </button>
                  </div>
                </div>
                {/* Attainment table */}
                {loading ? (
                  <div className="alert alert-info">
                    Loading CO attainment records...
                  </div>
                ) : (
                  <div className="table-responsive">
                    <table className="table table-bordered table-hover co-attainment-table">
                      <thead>
                        <tr>
                          <th>College</th>
                          <th>Department</th>
                          <th>Branch</th>
                          <th>Subject</th>
                          <th>CO</th>
                          <th>Internal</th>
                          <th>External</th>
                          <th>Final</th>
                          <th>Target</th>
                          <th>Level</th>
                          <th>Students</th>
                          <th>Pass %</th>
                          <th>Status</th>
                          <th>Action</th>
                        </tr>
                      </thead>
                      <tbody>
                        {filteredAttainments.length ===
                        0 ? (
                          <tr>
                            <td
                              colSpan="14"
                              className="text-center"
                            >
                              No CO attainment calculation found
                            </td>
                          </tr>
                        ) : (
                          filteredAttainments.map(
                            (item) => (
                              <tr key={item.id}>
                                <td>
                                  {item.collegeName}
                                </td>
                                <td>
                                  {item.departmentName}
                                </td>
                                <td>
                                  {item.branchName}
                                </td>
                                <td>
                                  {item.subjectName}
                                  <br />
                                  <small>
                                    {item.subjectCode}
                                  </small>
                                </td>
                                <td>
                                  <b>
                                    {item.coCode}
                                  </b>
                                  <br />
                                  <small>
                                    {item.coTitle}
                                  </small>
                                </td>
                                <td>
                                  {item.internalAttainment}
                                  %
                                  <br />
                                  <small>
                                    Wt:{" "}
                                    {item.internalWeight}
                                    %
                                  </small>
                                </td>
                                <td>
                                  {item.externalAttainment}
                                  %
                                  <br />
                                  <small>
                                    Wt:{" "}
                                    {item.externalWeight}
                                    %
                                  </small>
                                </td>
                                <td>
                                  {item.finalAttainment}%
                                </td>
                                <td>
                                  {item.target ||
                                    item.targetPercentage}
                                  %
                                </td>
                                <td>
                                  {item.attainmentLevel}
                                </td>
                                <td>
                                  {item.passedStudents ||
                                    0}
                                  /
                                  {item.totalStudents ||
                                    0}
                                </td>
                                <td>
                                  {item.passPercentage ||
                                    0}
                                  %
                                </td>
                                <td>
                                  {item.status}
                                </td>
                                <td>
                                  {canDelete ? (
                                    <button
                                      type="button"
                                      className="btn btn-sm btn-danger"
                                      disabled={
                                        deletingId ===
                                        item.id
                                      }
                                      onClick={() =>
                                        handleDeleteAttainment(
                                          item
                                        )
                                      }
                                    >
                                      {deletingId ===
                                      item.id
                                        ? "..."
                                        : "🗑"}
                                    </button>
                                  ) : (
                                    <span className="text-muted small">
                                      View only
                                    </span>
                                  )}
                                </td>
                              </tr>
                            )
                          )
                        )}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
      <style>{`
        .co-attainment-calculation-page .table-responsive {
          overflow-x: auto;
          -webkit-overflow-scrolling: touch;
        }
        .co-attainment-calculation-page .co-student-marks-table {
          min-width: 950px;
        }
        .co-attainment-calculation-page .co-attainment-table {
          min-width: 1500px;
        }
        @media (max-width: 767px) {
          .co-attainment-calculation-page .row > [class*="col-"] {
            margin-bottom: 10px;
          }
          .co-attainment-calculation-page .form-control,
          .co-attainment-calculation-page .btn {
            min-width: 0;
          }
          .co-attainment-calculation-page .btn {
            white-space: normal;
          }
          .co-attainment-calculation-page .card-body {
            overflow-wrap: anywhere;
          }
          .co-attainment-calculation-page .text-right {
            text-align: left !important;
          }
        }
      `}</style>
    </div>
  );
};
export default CoAttainmentCalculation;
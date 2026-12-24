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

const BLOOM_LEVELS = [
  "Remember",
  "Understand",
  "Apply",
  "Analyze",
  "Evaluate",
  "Create",
];

const CO_STATUS = ["Active", "Inactive"];

const emptyForm = {
  collegeId: "",
  departmentId: "",
  branchId: "",
  subjectId: "",
  coCode: "",
  coTitle: "",
  coDescription: "",
  bloomLevel: "Understand",
  targetAttainment: "",
  status: "Active",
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
  Array.from(new Set((values || []).filter(Boolean).map(String)));

export const CourseOutcomeManager = () => {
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
     AUTH / SCOPE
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
     ORIGINAL MASTER DATA
  ============================================================ */

  const [colleges, setColleges] = useState([]);
  const [departments, setDepartments] = useState([]);
  const [branches, setBranches] = useState([]);
  const [subjects, setSubjects] = useState([]);
  const [courseOutcomes, setCourseOutcomes] = useState([]);

  const [form, setForm] = useState(emptyForm);
  const [editId, setEditId] = useState(null);

  const [filterCollegeId, setFilterCollegeId] = useState("");
  const [filterDepartmentId, setFilterDepartmentId] = useState("");
  const [filterBranchId, setFilterBranchId] = useState("");
  const [filterSubjectId, setFilterSubjectId] = useState("");
  const [searchText, setSearchText] = useState("");

  const [filterDepartments, setFilterDepartments] = useState([]);
  const [filterBranches, setFilterBranches] = useState([]);
  const [filterSubjects, setFilterSubjects] = useState([]);

  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [deletingId, setDeletingId] = useState("");

  /* ============================================================
     COMMON MASTER HELPERS
  ============================================================ */

  const getCollegeName = (college) =>
    college?.name || college?.collegeName || college?.college_name || "";

  const getDepartmentName = (department) =>
    department?.name || department?.departmentName || "";

  const getBranchName = (branch) =>
    branch?.name || branch?.branchName || "";

  const getSubjectName = (subject) =>
    subject?.subjectName || subject?.name || "";

  const getSubjectCode = (subject) =>
    subject?.subjectCode || subject?.code || "";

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
            "Please login to ERP to access Course Outcome Manager."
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
          console.error("Course Outcome profile load error:", error);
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

  useEffect(() => {
    if (!canEdit && editId) {
      resetForm();
    }

    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canEdit, editId]);

  /* ============================================================
     RESET
  ============================================================ */

  const clearRoleScopedData = () => {
    setColleges([]);
    setDepartments([]);
    setBranches([]);
    setSubjects([]);
    setCourseOutcomes([]);

    setFilterDepartments([]);
    setFilterBranches([]);
    setFilterSubjects([]);

    setScopedCollegeId("");
    setFacultySubjectScope({
      ids: [],
      codes: [],
      departmentIds: [],
      branchIds: [],
    });

    setForm(emptyForm);
    setEditId(null);

    setFilterCollegeId("");
    setFilterDepartmentId("");
    setFilterBranchId("");
    setFilterSubjectId("");
    setSearchText("");

    setDeletingId("");
  };

  const resetForm = () => {
    const collegeForForm = isSuperAdmin ? "" : scopedCollegeId;

    setForm({
      ...emptyForm,
      collegeId: collegeForForm,
    });

    setEditId(null);
    setDepartments([]);
    setBranches([]);
    setSubjects([]);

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
      clean(explicitScopedCollegeId) || clean(scopedCollegeId);

    return Boolean(
      allowedCollegeId &&
        clean(targetCollegeId) === allowedCollegeId
    );
  };

  /* ============================================================
     FACULTY INDIVIDUAL SUBJECT SCOPE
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
      mapping.facultyEmail || mapping.email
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
          subject?.subjectCode || subject?.code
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
      subject.id || subject.subjectId
    );

    const subjectCode = clean(
      subject.subjectCode || subject.code
    ).toLowerCase();

    return Boolean(
      (subjectId && explicitScope.ids.includes(subjectId)) ||
        (subjectCode &&
          explicitScope.codes.includes(subjectCode))
    );
  };

  const coInFacultyScope = (
    co,
    explicitScope = facultySubjectScope
  ) => {
    if (!isFacultyRole) {
      return true;
    }

    if (!co) {
      return false;
    }

    const subjectId = clean(co.subjectId);
    const subjectCode = clean(co.subjectCode).toLowerCase();

    return Boolean(
      (subjectId && explicitScope.ids.includes(subjectId)) ||
        (subjectCode &&
          explicitScope.codes.includes(subjectCode))
    );
  };

  const canAccessCO = (
    co,
    explicitScopedCollegeId = scopedCollegeId,
    explicitSubjectScope = facultySubjectScope
  ) => {
    if (!canView || !co) {
      return false;
    }

    const targetCollegeId =
      clean(co.collegeId) || clean(explicitScopedCollegeId);

    if (
      targetCollegeId &&
      !canAccessCollege(
        targetCollegeId,
        explicitScopedCollegeId
      )
    ) {
      return false;
    }

    if (
      isFacultyRole &&
      !coInFacultyScope(co, explicitSubjectScope)
    ) {
      return false;
    }

    return true;
  };

  /* ============================================================
     ROLE SCOPE INITIALIZATION
  ============================================================ */

  const initializeRoleScope = async () => {
    try {
      setRoleScopeLoading(true);
      setScopeError("");

      if (isSuperAdmin) {
        const snap = await getDocs(collection(db, "colleges"));

        const collegeData = snap.docs
          .map((item) => ({
            id: item.id,
            ...item.data(),
          }))
          .sort((a, b) =>
            getCollegeName(a).localeCompare(getCollegeName(b))
          );

        setColleges(collegeData);
        setScopedCollegeId("");
        setFacultySubjectScope({
          ids: [],
          codes: [],
          departmentIds: [],
          branchIds: [],
        });

        await fetchCourseOutcomes("", {
          ids: [],
          codes: [],
          departmentIds: [],
          branchIds: [],
        });

        return;
      }

      const ownCollege = await resolveOwnCollege(loggedInUser);

      if (!ownCollege) {
        setScopeError(
          "No valid college is assigned to your ERP user account."
        );
        return;
      }

      const subjectScope = await fetchFacultySubjectScope(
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
        fetchCourseOutcomes(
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
          "No active subject mapping was found for the logged-in faculty."
        );
      }
    } catch (error) {
      console.error("Course Outcome role scope error:", error);
      setScopeError(
        error.message ||
          "Unable to prepare Course Outcome access."
      );
    } finally {
      setRoleScopeLoading(false);
    }
  };

  /* ============================================================
     FETCH COLLEGES
  ============================================================ */

  const fetchColleges = async () => {
    if (!canView || !isSuperAdmin) {
      return [];
    }

    try {
      const snap = await getDocs(collection(db, "colleges"));

      const data = snap.docs
        .map((item) => ({
          id: item.id,
          ...item.data(),
        }))
        .sort((a, b) =>
          getCollegeName(a).localeCompare(getCollegeName(b))
        );

      setColleges(data);

      return data;
    } catch (error) {
      console.error("College fetch error:", error);
      alert("Failed to load colleges");
      return [];
    }
  };

  /* ============================================================
     FETCH DEPARTMENTS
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

      const q = query(
        collection(db, "departments"),
        where("collegeId", "==", collegeId)
      );

      const snap = await getDocs(q);

      let data = snap.docs.map((item) => ({
        id: item.id,
        ...item.data(),
      }));

      if (
        isFacultyRole &&
        explicitScope.departmentIds.length
      ) {
        data = data.filter((department) =>
          explicitScope.departmentIds.includes(department.id)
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

  /* ============================================================
     FETCH BRANCHES
  ============================================================ */

  const fetchBranches = async (
    departmentId,
    explicitScope = facultySubjectScope
  ) => {
    try {
      if (!departmentId) {
        setBranches([]);
        return [];
      }

      const q = query(
        collection(db, "branches"),
        where("departmentId", "==", departmentId)
      );

      const snap = await getDocs(q);

      let data = snap.docs.map((item) => ({
        id: item.id,
        ...item.data(),
      }));

      if (
        isFacultyRole &&
        explicitScope.branchIds.length
      ) {
        data = data.filter((branch) =>
          explicitScope.branchIds.includes(branch.id)
        );
      }

      data.sort((a, b) =>
        getBranchName(a).localeCompare(getBranchName(b))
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

  /* ============================================================
     FETCH SUBJECTS
  ============================================================ */

  const fetchSubjects = async (
    branchId,
    explicitScope = facultySubjectScope
  ) => {
    try {
      if (!branchId) {
        setSubjects([]);
        return [];
      }

      const q = query(
        collection(db, "subjects"),
        where("branchId", "==", branchId)
      );

      const snap = await getDocs(q);

      let data = snap.docs.map((item) => ({
        id: item.id,
        ...item.data(),
      }));

      if (isFacultyRole) {
        data = data.filter((subject) =>
          subjectInFacultyScope(subject, explicitScope)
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

  /* ============================================================
     FETCH COURSE OUTCOMES
  ============================================================ */

  const fetchCourseOutcomes = async (
    explicitCollegeId = isSuperAdmin ? "" : scopedCollegeId,
    explicitScope = facultySubjectScope,
    allowedCollegeOverride = ""
  ) => {
    if (!canView) {
      setCourseOutcomes([]);
      return [];
    }

    try {
      setLoading(true);

      let snap;

      if (isSuperAdmin && !explicitCollegeId) {
        snap = await getDocs(collection(db, "course_outcomes"));
      } else {
        if (!explicitCollegeId) {
          setCourseOutcomes([]);
          return [];
        }

        if (
          !canAccessCollege(
            explicitCollegeId,
            allowedCollegeOverride
          )
        ) {
          setCourseOutcomes([]);
          return [];
        }

        snap = await getDocs(
          query(
            collection(db, "course_outcomes"),
            where("collegeId", "==", explicitCollegeId)
          )
        );
      }

      let data = snap.docs.map((item) => ({
        id: item.id,
        ...item.data(),
      }));

      if (isFacultyRole) {
        data = data.filter((co) =>
          coInFacultyScope(co, explicitScope)
        );
      }

      data.sort((a, b) => {
        const subjectCompare = String(
          a.subjectName || ""
        ).localeCompare(String(b.subjectName || ""));

        if (subjectCompare !== 0) {
          return subjectCompare;
        }

        return String(a.coCode || "").localeCompare(
          String(b.coCode || "")
        );
      });

      setCourseOutcomes(data);

      return data;
    } catch (error) {
      console.error("Course outcome fetch error:", error);
      alert("Failed to load course outcomes");
      setCourseOutcomes([]);
      return [];
    } finally {
      setLoading(false);
    }
  };

  /* ============================================================
     FILTER MASTER DATA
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

      const q = query(
        collection(db, "departments"),
        where("collegeId", "==", collegeId)
      );

      const snap = await getDocs(q);

      let data = snap.docs.map((item) => ({
        id: item.id,
        ...item.data(),
      }));

      if (
        isFacultyRole &&
        explicitScope.departmentIds.length
      ) {
        data = data.filter((department) =>
          explicitScope.departmentIds.includes(department.id)
        );
      }

      setFilterDepartments(data);

      return data;
    } catch (error) {
      console.error("Filter department fetch error:", error);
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

      const q = query(
        collection(db, "branches"),
        where("departmentId", "==", departmentId)
      );

      const snap = await getDocs(q);

      let data = snap.docs.map((item) => ({
        id: item.id,
        ...item.data(),
      }));

      if (
        isFacultyRole &&
        explicitScope.branchIds.length
      ) {
        data = data.filter((branch) =>
          explicitScope.branchIds.includes(branch.id)
        );
      }

      setFilterBranches(data);

      return data;
    } catch (error) {
      console.error("Filter branch fetch error:", error);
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

      const q = query(
        collection(db, "subjects"),
        where("branchId", "==", branchId)
      );

      const snap = await getDocs(q);

      let data = snap.docs.map((item) => ({
        id: item.id,
        ...item.data(),
      }));

      if (isFacultyRole) {
        data = data.filter((subject) =>
          subjectInFacultyScope(subject, explicitScope)
        );
      }

      setFilterSubjects(data);

      return data;
    } catch (error) {
      console.error("Filter subject fetch error:", error);
      setFilterSubjects([]);
      return [];
    }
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
    });

    setDepartments([]);
    setBranches([]);
    setSubjects([]);

    await fetchDepartments(collegeId);
  };

  const handleDepartmentChange = async (event) => {
    const departmentId = event.target.value;

    setForm({
      ...form,
      departmentId,
      branchId: "",
      subjectId: "",
    });

    setBranches([]);
    setSubjects([]);

    await fetchBranches(departmentId);
  };

  const handleBranchChange = async (event) => {
    const branchId = event.target.value;

    setForm({
      ...form,
      branchId,
      subjectId: "",
    });

    setSubjects([]);

    await fetchSubjects(branchId);
  };

  /* ============================================================
     FILTER CHAIN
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
     FORM CHANGE
  ============================================================ */

  const handleChange = (event) => {
    setForm({
      ...form,
      [event.target.name]: event.target.value,
    });
  };

  /* ============================================================
     VALIDATION / RECORD ACCESS
  ============================================================ */

  const validateForm = () => {
    if (!form.collegeId) {
      alert("Please select college");
      return false;
    }

    if (!canAccessCollege(form.collegeId)) {
      alert(
        "You cannot manage course outcomes for another college."
      );
      return false;
    }

    if (!form.departmentId) {
      alert("Please select department");
      return false;
    }

    const selectedDepartment = departments.find(
      (department) =>
        department.id === form.departmentId
    );

    if (!selectedDepartment) {
      alert(
        "The selected department is outside your permitted scope."
      );
      return false;
    }

    if (!form.branchId) {
      alert("Please select branch");
      return false;
    }

    const selectedBranch = branches.find(
      (branch) => branch.id === form.branchId
    );

    if (!selectedBranch) {
      alert(
        "The selected branch is outside your permitted scope."
      );
      return false;
    }

    if (!form.subjectId) {
      alert("Please select subject");
      return false;
    }

    const selectedSubject = subjects.find(
      (subject) => subject.id === form.subjectId
    );

    if (!selectedSubject) {
      alert(
        "The selected subject is outside your permitted scope."
      );
      return false;
    }

    if (
      isFacultyRole &&
      !subjectInFacultyScope(selectedSubject)
    ) {
      alert(
        "You can manage CO only for subjects mapped to your Faculty account."
      );
      return false;
    }

    if (!form.coCode.trim()) {
      alert("Please enter CO code");
      return false;
    }

    if (!form.coTitle.trim()) {
      alert("Please enter CO title");
      return false;
    }

    if (!form.coDescription.trim()) {
      alert("Please enter CO description");
      return false;
    }

    if (
      !form.targetAttainment ||
      Number(form.targetAttainment) <= 0
    ) {
      alert("Please enter valid target attainment");
      return false;
    }

    if (Number(form.targetAttainment) > 100) {
      alert("Target attainment cannot be greater than 100");
      return false;
    }

    return true;
  };

  const checkDuplicateCO = async () => {
    const q = query(
      collection(db, "course_outcomes"),
      where("subjectId", "==", form.subjectId),
      where(
        "coCode",
        "==",
        form.coCode.trim().toUpperCase()
      )
    );

    const snap = await getDocs(q);

    const duplicate = snap.docs.find(
      (item) => item.id !== editId
    );

    return Boolean(duplicate);
  };

  /* ============================================================
     ADD
  ============================================================ */

  const handleSubmit = async (event) => {
    event.preventDefault();

    if (!canAdd) {
      alert("You do not have Add permission.");
      return;
    }

    if (!validateForm()) {
      return;
    }

    try {
      setSaving(true);

      const duplicate = await checkDuplicateCO();

      if (duplicate) {
        alert(
          "This CO code already exists for selected subject"
        );
        return;
      }

      const college = colleges.find(
        (item) => item.id === form.collegeId
      );

      const department = departments.find(
        (item) => item.id === form.departmentId
      );

      const branch = branches.find(
        (item) => item.id === form.branchId
      );

      const subject = subjects.find(
        (item) => item.id === form.subjectId
      );

      if (
        isFacultyRole &&
        !subjectInFacultyScope(subject)
      ) {
        alert(
          "The selected subject is not assigned to the logged-in Faculty."
        );
        return;
      }

      await addDoc(collection(db, "course_outcomes"), {
        ...form,
        coCode: form.coCode.trim().toUpperCase(),
        coTitle: form.coTitle.trim(),
        coDescription: form.coDescription.trim(),
        targetAttainment: Number(
          form.targetAttainment || 0
        ),

        collegeName: getCollegeName(college),
        departmentName: getDepartmentName(department),
        branchName: getBranchName(branch),
        subjectName: getSubjectName(subject),
        subjectCode: getSubjectCode(subject),

        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      alert("Course outcome added successfully");

      resetForm();
      await fetchCourseOutcomes();
    } catch (error) {
      console.error("Course outcome add error:", error);
      alert("Failed to add course outcome");
    } finally {
      setSaving(false);
    }
  };

  /* ============================================================
     EDIT
  ============================================================ */

  const handleEdit = async (co) => {
    if (!canEdit) {
      alert("You do not have Edit permission.");
      return;
    }

    if (!canAccessCO(co)) {
      alert("You cannot edit this course outcome.");
      return;
    }

    setEditId(co.id);

    setForm({
      collegeId: co.collegeId || "",
      departmentId: co.departmentId || "",
      branchId: co.branchId || "",
      subjectId: co.subjectId || "",
      coCode: co.coCode || "",
      coTitle: co.coTitle || "",
      coDescription: co.coDescription || "",
      bloomLevel: co.bloomLevel || "Understand",
      targetAttainment: co.targetAttainment || "",
      status: co.status || "Active",
    });

    await fetchDepartments(co.collegeId);
    await fetchBranches(co.departmentId);
    await fetchSubjects(co.branchId);

    window.scrollTo({
      top: 0,
      behavior: "smooth",
    });
  };

  /* ============================================================
     UPDATE
  ============================================================ */

  const handleUpdate = async (event) => {
    event.preventDefault();

    if (!canEdit) {
      alert("You do not have Edit permission.");
      return;
    }

    const oldRecord = courseOutcomes.find(
      (co) => co.id === editId
    );

    if (!oldRecord || !canAccessCO(oldRecord)) {
      alert("You cannot update this course outcome.");
      return;
    }

    if (!validateForm()) {
      return;
    }

    try {
      setSaving(true);

      const duplicate = await checkDuplicateCO();

      if (duplicate) {
        alert(
          "This CO code already exists for selected subject"
        );
        return;
      }

      const college = colleges.find(
        (item) => item.id === form.collegeId
      );

      const department = departments.find(
        (item) => item.id === form.departmentId
      );

      const branch = branches.find(
        (item) => item.id === form.branchId
      );

      const subject = subjects.find(
        (item) => item.id === form.subjectId
      );

      if (
        isFacultyRole &&
        !subjectInFacultyScope(subject)
      ) {
        alert(
          "The selected subject is not assigned to the logged-in Faculty."
        );
        return;
      }

      await updateDoc(
        doc(db, "course_outcomes", editId),
        {
          ...form,
          coCode: form.coCode.trim().toUpperCase(),
          coTitle: form.coTitle.trim(),
          coDescription: form.coDescription.trim(),
          targetAttainment: Number(
            form.targetAttainment || 0
          ),

          collegeName:
            getCollegeName(college) ||
            oldRecord?.collegeName ||
            "",

          departmentName:
            getDepartmentName(department) ||
            oldRecord?.departmentName ||
            "",

          branchName:
            getBranchName(branch) ||
            oldRecord?.branchName ||
            "",

          subjectName:
            getSubjectName(subject) ||
            oldRecord?.subjectName ||
            "",

          subjectCode:
            getSubjectCode(subject) ||
            oldRecord?.subjectCode ||
            "",

          updatedAt: serverTimestamp(),
        }
      );

      alert("Course outcome updated successfully");

      resetForm();
      await fetchCourseOutcomes();
    } catch (error) {
      console.error("Course outcome update error:", error);
      alert("Failed to update course outcome");
    } finally {
      setSaving(false);
    }
  };

  /* ============================================================
     DELETE
  ============================================================ */

  const handleDelete = async (co) => {
    if (!canDelete) {
      alert("You do not have Delete permission.");
      return;
    }

    if (!co || !canAccessCO(co)) {
      alert("You cannot delete this course outcome.");
      return;
    }

    if (!window.confirm("Delete this course outcome?")) {
      return;
    }

    try {
      setDeletingId(co.id);

      await deleteDoc(
        doc(db, "course_outcomes", co.id)
      );

      alert("Course outcome deleted successfully");

      if (editId === co.id) {
        resetForm();
      }

      await fetchCourseOutcomes();
    } catch (error) {
      console.error("Course outcome delete error:", error);
      alert("Failed to delete course outcome");
    } finally {
      setDeletingId("");
    }
  };

  /* ============================================================
     FILTERED DATA
  ============================================================ */

  const filteredCourseOutcomes = useMemo(() => {
    return courseOutcomes.filter((co) => {
      if (!canAccessCO(co)) {
        return false;
      }

      const collegeMatch = filterCollegeId
        ? co.collegeId === filterCollegeId
        : true;

      const departmentMatch = filterDepartmentId
        ? co.departmentId === filterDepartmentId
        : true;

      const branchMatch = filterBranchId
        ? co.branchId === filterBranchId
        : true;

      const subjectMatch = filterSubjectId
        ? co.subjectId === filterSubjectId
        : true;

      const text = `
        ${co.collegeName || ""}
        ${co.departmentName || ""}
        ${co.branchName || ""}
        ${co.subjectName || ""}
        ${co.subjectCode || ""}
        ${co.coCode || ""}
        ${co.coTitle || ""}
        ${co.coDescription || ""}
        ${co.bloomLevel || ""}
        ${co.status || ""}
      `.toLowerCase();

      return (
        collegeMatch &&
        departmentMatch &&
        branchMatch &&
        subjectMatch &&
        text.includes(searchText.toLowerCase())
      );
    });

    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    courseOutcomes,
    filterCollegeId,
    filterDepartmentId,
    filterBranchId,
    filterSubjectId,
    searchText,
    activeRole,
    scopedCollegeId,
    facultySubjectScope,
  ]);

  const stats = useMemo(() => {
    const totalCO = filteredCourseOutcomes.length;

    const activeCO = filteredCourseOutcomes.filter(
      (co) => co.status === "Active"
    ).length;

    const inactiveCO = filteredCourseOutcomes.filter(
      (co) => co.status === "Inactive"
    ).length;

    const subjectCount = new Set(
      filteredCourseOutcomes.map((co) => co.subjectId)
    ).size;

    return {
      totalCO,
      activeCO,
      inactiveCO,
      subjectCount,
    };
  }, [filteredCourseOutcomes]);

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
              Loading Course Outcome Manager...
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
              Course Outcome Manager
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

  /* ============================================================
     UI
  ============================================================ */

  return (
    <div className="container-fluid course-outcome-page">
      <div className="page-header">
        <ol className="breadcrumb">
          <li className="breadcrumb-item">
            OBE Hub
          </li>

          <li className="breadcrumb-item active">
            Course Outcome Manager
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
                      {editId
                        ? "Edit Course Outcome"
                        : "Course Outcome Creation Manager"}
                    </u>
                  </div>

                  <div className="text-right mt-2 mt-md-0">
                    <small className="d-block">
                      Active Role:{" "}
                      <strong>{activeRole || "-"}</strong>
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
                {(canAdd || (canEdit && editId)) ? (
                  <form
                    onSubmit={
                      editId
                        ? handleUpdate
                        : handleSubmit
                    }
                  >
                    <div className="row mb-3">
                      <div className="col-12 col-md-3 mb-2">
                        {isSuperAdmin ? (
                          <select
                            className="form-control defineDrop"
                            name="collegeId"
                            required
                            value={form.collegeId}
                            onChange={handleCollegeChange}
                            disabled={Boolean(editId)}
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
                                  college.id === form.collegeId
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
                          onChange={handleChange}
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

                    <div className="row mb-3">
                      <div className="col-12 col-md-2 mb-2">
                        <input
                          className="form-control"
                          name="coCode"
                          placeholder="CO Code"
                          required
                          value={form.coCode}
                          onChange={handleChange}
                        />
                      </div>

                      <div className="col-12 col-md-4 mb-2">
                        <input
                          className="form-control"
                          name="coTitle"
                          placeholder="CO Title"
                          required
                          value={form.coTitle}
                          onChange={handleChange}
                        />
                      </div>

                      <div className="col-12 col-md-3 mb-2">
                        <select
                          className="form-control defineDrop"
                          name="bloomLevel"
                          value={form.bloomLevel}
                          onChange={handleChange}
                        >
                          {BLOOM_LEVELS.map(
                            (level, index) => (
                              <option
                                key={index}
                                value={level}
                              >
                                {level}
                              </option>
                            )
                          )}
                        </select>
                      </div>

                      <div className="col-12 col-md-3 mb-2">
                        <input
                          type="number"
                          className="form-control"
                          name="targetAttainment"
                          placeholder="Target Attainment %"
                          required
                          min="1"
                          max="100"
                          value={form.targetAttainment}
                          onChange={handleChange}
                        />
                      </div>
                    </div>

                    <div className="row mb-4">
                      <div className="col-12 col-md-6 mb-2">
                        <input
                          className="form-control"
                          name="coDescription"
                          placeholder="Course Outcome Description"
                          required
                          value={form.coDescription}
                          onChange={handleChange}
                        />
                      </div>

                      <div className="col-12 col-md-3 mb-2">
                        <select
                          className="form-control"
                          name="status"
                          value={form.status}
                          onChange={handleChange}
                        >
                          {CO_STATUS.map(
                            (status, index) => (
                              <option
                                key={index}
                                value={status}
                              >
                                {status}
                              </option>
                            )
                          )}
                        </select>
                      </div>

                      <div className="col-12 col-md-3 mb-2">
                        {(editId ? canEdit : canAdd) && (
                          <button
                            className="btn btn-primary w-100 defineButton"
                            disabled={saving}
                          >
                            {saving
                              ? "Saving..."
                              : editId
                                ? "Update CO"
                                : "Add CO"}
                          </button>
                        )}
                      </div>
                    </div>

                    {editId && canEdit && (
                      <div className="row mb-4">
                        <div className="col-12 col-md-3">
                          <button
                            type="button"
                            className="btn btn-secondary w-100"
                            onClick={resetForm}
                          >
                            Cancel Edit
                          </button>
                        </div>
                      </div>
                    )}
                  </form>
                ) : (
                  <div className="alert alert-info">
                    {canEdit
                      ? "Use the Edit action from the table to modify an existing Course Outcome."
                      : "You have view-only access. Course Outcome creation and editing are disabled."}
                  </div>
                )}

                <div className="row mb-3">
                  <div className="col-6 col-md-3 mb-2">
                    <div className="alert alert-info mb-0">
                      <b>Total CO:</b> {stats.totalCO}
                    </div>
                  </div>

                  <div className="col-6 col-md-3 mb-2">
                    <div className="alert alert-success mb-0">
                      <b>Active CO:</b> {stats.activeCO}
                    </div>
                  </div>

                  <div className="col-6 col-md-3 mb-2">
                    <div className="alert alert-warning mb-0">
                      <b>Inactive CO:</b> {stats.inactiveCO}
                    </div>
                  </div>

                  <div className="col-6 col-md-3 mb-2">
                    <div className="alert alert-primary mb-0">
                      <b>Subjects Covered:</b>{" "}
                      {stats.subjectCount}
                    </div>
                  </div>
                </div>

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
                              college.id === filterCollegeId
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
                      placeholder="Search CO, subject, Bloom level"
                      value={searchText}
                      onChange={(event) =>
                        setSearchText(event.target.value)
                      }
                    />
                  </div>

                  <div className="col-12 col-md-1 mb-2">
                    <button
                      type="button"
                      className="btn btn-primary w-100 defineButton"
                      onClick={() => fetchCourseOutcomes()}
                    >
                      ↻
                    </button>
                  </div>
                </div>

                {loading ? (
                  <div className="alert alert-info">
                    Loading course outcomes...
                  </div>
                ) : (
                  <div className="table-responsive">
                    <table className="table table-bordered table-hover course-outcome-table">
                      <thead>
                        <tr>
                          <th>College</th>
                          <th>Department</th>
                          <th>Branch</th>
                          <th>Subject</th>
                          <th>CO Code</th>
                          <th>CO Title</th>
                          <th>Description</th>
                          <th>Bloom Level</th>
                          <th>Target</th>
                          <th>Status</th>
                          <th>Action</th>
                        </tr>
                      </thead>

                      <tbody>
                        {filteredCourseOutcomes.length === 0 ? (
                          <tr>
                            <td
                              colSpan="11"
                              className="text-center"
                            >
                              No course outcome record found
                            </td>
                          </tr>
                        ) : (
                          filteredCourseOutcomes.map((co) => (
                            <tr key={co.id}>
                              <td>{co.collegeName}</td>
                              <td>{co.departmentName}</td>
                              <td>{co.branchName}</td>

                              <td>
                                {co.subjectName}
                                <br />
                                <small>{co.subjectCode}</small>
                              </td>

                              <td>{co.coCode}</td>
                              <td>{co.coTitle}</td>
                              <td>{co.coDescription}</td>
                              <td>{co.bloomLevel}</td>
                              <td>{co.targetAttainment}%</td>
                              <td>{co.status}</td>

                              <td>
                                <div className="d-flex flex-wrap course-outcome-actions">
                                  {canEdit && (
                                    <button
                                      type="button"
                                      className="btn btn-sm btn-warning mr-2 mb-1"
                                      onClick={() =>
                                        handleEdit(co)
                                      }
                                    >
                                      ✏️
                                    </button>
                                  )}

                                  {canDelete && (
                                    <button
                                      type="button"
                                      className="btn btn-sm btn-danger mb-1"
                                      disabled={
                                        deletingId === co.id
                                      }
                                      onClick={() =>
                                        handleDelete(co)
                                      }
                                    >
                                      {deletingId === co.id
                                        ? "..."
                                        : "🗑"}
                                    </button>
                                  )}

                                  {!canEdit && !canDelete && (
                                    <span className="text-muted small">
                                      View only
                                    </span>
                                  )}
                                </div>
                              </td>
                            </tr>
                          ))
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
        .course-outcome-page .table-responsive {
          overflow-x: auto;
          -webkit-overflow-scrolling: touch;
        }

        .course-outcome-page .course-outcome-table {
          min-width: 1350px;
        }

        .course-outcome-page .course-outcome-actions {
          min-width: 110px;
        }

        @media (max-width: 767px) {
          .course-outcome-page .row > [class*="col-"] {
            margin-bottom: 10px;
          }

          .course-outcome-page .form-control,
          .course-outcome-page .btn {
            min-width: 0;
          }

          .course-outcome-page .btn {
            white-space: normal;
          }

          .course-outcome-page .card-body {
            overflow-wrap: anywhere;
          }

          .course-outcome-page .text-right {
            text-align: left !important;
          }
        }
      `}</style>
    </div>
  );
};

export default CourseOutcomeManager;
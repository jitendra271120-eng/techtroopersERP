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
const CONFIG_STATUS = ["Active", "Inactive"];
const emptyForm = {
  collegeId: "",
  departmentId: "",
  branchId: "",
  subjectId: "",
  internalWeight: "40",
  externalWeight: "60",
  targetPercentage: "60",
  level1From: "40",
  level1To: "49",
  level2From: "50",
  level2To: "59",
  level3From: "60",
  level3To: "100",
  minimumPassingPercentage: "40",
  status: "Active",
  remarks: "",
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
export const CoAttainmentConfig = () => {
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
     MASTER DATA / ORIGINAL STATE
  ============================================================ */
  const [colleges, setColleges] = useState([]);
  const [departments, setDepartments] = useState([]);
  const [branches, setBranches] = useState([]);
  const [subjects, setSubjects] = useState([]);
  const [configs, setConfigs] = useState([]);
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
            "Please login to ERP to access CO Attainment Configuration."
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
            "CO Attainment Config profile load error:",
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
    setConfigs([]);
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
    const facultyMappings = snap.docs
      .map((item) => ({
        id: item.id,
        ...item.data(),
      }))
      .filter((mapping) => mapping.isActive !== false)
      .filter(mappingBelongsToCurrentFaculty);
    return buildFacultySubjectScope(facultyMappings);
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
  const configInFacultyScope = (
    config,
    explicitScope = facultySubjectScope
  ) => {
    if (!isFacultyRole) {
      return true;
    }
    if (!config) {
      return false;
    }
    const subjectId = clean(config.subjectId);
    const subjectCode = clean(
      config.subjectCode
    ).toLowerCase();
    return Boolean(
      (subjectId &&
        explicitScope.ids.includes(subjectId)) ||
        (subjectCode &&
          explicitScope.codes.includes(subjectCode))
    );
  };
  const canAccessConfig = (
    config,
    explicitCollegeScope = scopedCollegeId,
    explicitSubjectScope = facultySubjectScope
  ) => {
    if (!canView || !config) {
      return false;
    }
    const targetCollegeId =
      clean(config.collegeId) ||
      clean(explicitCollegeScope);
    if (
      targetCollegeId &&
      !canAccessCollege(
        targetCollegeId,
        explicitCollegeScope
      )
    ) {
      return false;
    }
    if (
      isFacultyRole &&
      !configInFacultyScope(
        config,
        explicitSubjectScope
      )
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
        const snap = await getDocs(
          collection(db, "colleges")
        );
        const collegeData = snap.docs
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
        await fetchConfigs(
          "",
          {
            ids: [],
            codes: [],
            departmentIds: [],
            branchIds: [],
          }
        );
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
        "CO Attainment Config role scope error:",
        error
      );
      setScopeError(
        error.message ||
          "Unable to prepare CO Attainment Configuration access."
      );
    } finally {
      setRoleScopeLoading(false);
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
      console.error(
        "Department fetch error:",
        error
      );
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
     FETCH CONFIGS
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
      setLoading(true);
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
          configInFacultyScope(
            config,
            explicitScope
          )
        );
      }
      data.sort((a, b) =>
        `${a.subjectName || ""} ${a.subjectCode || ""}`.localeCompare(
          `${b.subjectName || ""} ${b.subjectCode || ""}`
        )
      );
      setConfigs(data);
      return data;
    } catch (error) {
      console.error(
        "CO attainment config fetch error:",
        error
      );
      alert(
        "Failed to load CO attainment configuration"
      );
      setConfigs([]);
      return [];
    } finally {
      setLoading(false);
    }
  };
  /* ============================================================
     FORM / FILTER CHAIN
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
  const handleChange = (event) => {
    setForm({
      ...form,
      [event.target.name]: event.target.value,
    });
  };
  /* ============================================================
     VALIDATION
  ============================================================ */
  const validateNumberRange = (
    value,
    fieldName
  ) => {
    const num = Number(value);
    if (Number.isNaN(num)) {
      alert(
        `${fieldName} must be a valid number`
      );
      return false;
    }
    if (num < 0 || num > 100) {
      alert(
        `${fieldName} must be between 0 and 100`
      );
      return false;
    }
    return true;
  };
  const validateForm = () => {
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
        "You cannot manage CO attainment configuration for another college."
      );
      return false;
    }
    if (!form.departmentId) {
      alert("Please select department");
      return false;
    }
    const selectedDepartment = departments.find(
      (department) =>
        department.id ===
        form.departmentId
    );
    if (!selectedDepartment) {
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
        "You cannot manage CO attainment configuration for this department."
      );
      return false;
    }
    if (!form.branchId) {
      alert("Please select branch");
      return false;
    }
    const selectedBranch = branches.find(
      (branch) =>
        branch.id ===
        form.branchId
    );
    if (!selectedBranch) {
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
        "You cannot manage CO attainment configuration for this branch."
      );
      return false;
    }
    if (!form.subjectId) {
      alert("Please select subject");
      return false;
    }
    const selectedSubject = subjects.find(
      (subject) =>
        subject.id ===
        form.subjectId
    );
    if (!selectedSubject) {
      alert(
        "The selected subject is outside your permitted scope."
      );
      return false;
    }
    if (
      isFacultyRole &&
      !subjectInFacultyScope(
        selectedSubject
      )
    ) {
      alert(
        "You can manage configuration only for subjects assigned to your Faculty account."
      );
      return false;
    }
    if (
      !validateNumberRange(
        form.internalWeight,
        "Internal weight"
      )
    ) {
      return false;
    }
    if (
      !validateNumberRange(
        form.externalWeight,
        "External weight"
      )
    ) {
      return false;
    }
    if (
      Number(form.internalWeight) +
        Number(form.externalWeight) !==
      100
    ) {
      alert(
        "Internal weight and external weight total must be 100"
      );
      return false;
    }
    if (
      !validateNumberRange(
        form.targetPercentage,
        "Target percentage"
      )
    ) {
      return false;
    }
    if (
      !validateNumberRange(
        form.minimumPassingPercentage,
        "Minimum passing percentage"
      )
    ) {
      return false;
    }
    if (
      !validateNumberRange(
        form.level1From,
        "Level 1 from"
      )
    ) {
      return false;
    }
    if (
      !validateNumberRange(
        form.level1To,
        "Level 1 to"
      )
    ) {
      return false;
    }
    if (
      !validateNumberRange(
        form.level2From,
        "Level 2 from"
      )
    ) {
      return false;
    }
    if (
      !validateNumberRange(
        form.level2To,
        "Level 2 to"
      )
    ) {
      return false;
    }
    if (
      !validateNumberRange(
        form.level3From,
        "Level 3 from"
      )
    ) {
      return false;
    }
    if (
      !validateNumberRange(
        form.level3To,
        "Level 3 to"
      )
    ) {
      return false;
    }
    if (
      Number(form.level1From) >
      Number(form.level1To)
    ) {
      alert(
        "Level 1 from cannot be greater than Level 1 to"
      );
      return false;
    }
    if (
      Number(form.level2From) >
      Number(form.level2To)
    ) {
      alert(
        "Level 2 from cannot be greater than Level 2 to"
      );
      return false;
    }
    if (
      Number(form.level3From) >
      Number(form.level3To)
    ) {
      alert(
        "Level 3 from cannot be greater than Level 3 to"
      );
      return false;
    }
    return true;
  };
  /* ============================================================
     DUPLICATE
  ============================================================ */
  const checkDuplicateConfig = async () => {
    const snap = await getDocs(
      query(
        collection(
          db,
          "co_attainment_config"
        ),
        where(
          "subjectId",
          "==",
          form.subjectId
        )
      )
    );
    const duplicate = snap.docs.find(
      (item) =>
        item.id !== editId
    );
    return Boolean(duplicate);
  };
  /* ============================================================
     PAYLOAD
  ============================================================ */
  const buildPayload = (
    oldRecord = null
  ) => {
    const college = colleges.find(
      (item) =>
        item.id ===
        form.collegeId
    );
    const department = departments.find(
      (item) =>
        item.id ===
        form.departmentId
    );
    const branch = branches.find(
      (item) =>
        item.id ===
        form.branchId
    );
    const subject = subjects.find(
      (item) =>
        item.id ===
        form.subjectId
    );
    return {
      collegeId: form.collegeId,
      departmentId: form.departmentId,
      branchId: form.branchId,
      subjectId: form.subjectId,
      internalWeight:
        Number(
          form.internalWeight || 0
        ),
      externalWeight:
        Number(
          form.externalWeight || 0
        ),
      targetPercentage:
        Number(
          form.targetPercentage || 0
        ),
      minimumPassingPercentage:
        Number(
          form.minimumPassingPercentage ||
            0
        ),
      attainmentLevels: {
        level1: {
          label: "Level 1",
          from: Number(
            form.level1From || 0
          ),
          to: Number(
            form.level1To || 0
          ),
        },
        level2: {
          label: "Level 2",
          from: Number(
            form.level2From || 0
          ),
          to: Number(
            form.level2To || 0
          ),
        },
        level3: {
          label: "Level 3",
          from: Number(
            form.level3From || 0
          ),
          to: Number(
            form.level3To || 0
          ),
        },
      },
      level1From:
        Number(
          form.level1From || 0
        ),
      level1To:
        Number(
          form.level1To || 0
        ),
      level2From:
        Number(
          form.level2From || 0
        ),
      level2To:
        Number(
          form.level2To || 0
        ),
      level3From:
        Number(
          form.level3From || 0
        ),
      level3To:
        Number(
          form.level3To || 0
        ),
      collegeName:
        getCollegeName(
          college
        ) ||
        oldRecord?.collegeName ||
        "",
      departmentName:
        getDepartmentName(
          department
        ) ||
        oldRecord?.departmentName ||
        "",
      branchName:
        getBranchName(
          branch
        ) ||
        oldRecord?.branchName ||
        "",
      subjectName:
        getSubjectName(
          subject
        ) ||
        oldRecord?.subjectName ||
        "",
      subjectCode:
        getSubjectCode(
          subject
        ) ||
        oldRecord?.subjectCode ||
        "",
      status: form.status,
      remarks:
        form.remarks || "",
      updatedAt:
        serverTimestamp(),
    };
  };
  /* ============================================================
     ADD
  ============================================================ */
  const handleSubmit = async (
    event
  ) => {
    event.preventDefault();
    if (!canAdd) {
      alert(
        "You do not have Add permission."
      );
      return;
    }
    if (!validateForm()) {
      return;
    }
    try {
      setSaving(true);
      const duplicate =
        await checkDuplicateConfig();
      if (duplicate) {
        alert(
          "Configuration already exists for selected subject"
        );
        return;
      }
      await addDoc(
        collection(
          db,
          "co_attainment_config"
        ),
        {
          ...buildPayload(),
          createdAt:
            serverTimestamp(),
        }
      );
      alert(
        "CO attainment configuration added successfully"
      );
      resetForm();
      await fetchConfigs();
    } catch (error) {
      console.error(
        "CO config add error:",
        error
      );
      alert(
        "Failed to add CO attainment configuration"
      );
    } finally {
      setSaving(false);
    }
  };
  /* ============================================================
     EDIT
  ============================================================ */
  const handleEdit = async (
    config
  ) => {
    if (!canEdit) {
      alert(
        "You do not have Edit permission."
      );
      return;
    }
    if (
      !config ||
      !canAccessConfig(
        config
      )
    ) {
      alert(
        "You cannot edit this CO attainment configuration."
      );
      return;
    }
    setEditId(config.id);
    setForm({
      collegeId:
        config.collegeId || "",
      departmentId:
        config.departmentId || "",
      branchId:
        config.branchId || "",
      subjectId:
        config.subjectId || "",
      internalWeight:
        String(
          config.internalWeight ??
            40
        ),
      externalWeight:
        String(
          config.externalWeight ??
            60
        ),
      targetPercentage:
        String(
          config.targetPercentage ??
            60
        ),
      minimumPassingPercentage:
        String(
          config.minimumPassingPercentage ??
            40
        ),
      level1From:
        String(
          config.level1From ??
            config.attainmentLevels
              ?.level1?.from ??
            40
        ),
      level1To:
        String(
          config.level1To ??
            config.attainmentLevels
              ?.level1?.to ??
            49
        ),
      level2From:
        String(
          config.level2From ??
            config.attainmentLevels
              ?.level2?.from ??
            50
        ),
      level2To:
        String(
          config.level2To ??
            config.attainmentLevels
              ?.level2?.to ??
            59
        ),
      level3From:
        String(
          config.level3From ??
            config.attainmentLevels
              ?.level3?.from ??
            60
        ),
      level3To:
        String(
          config.level3To ??
            config.attainmentLevels
              ?.level3?.to ??
            100
        ),
      status:
        config.status ||
        "Active",
      remarks:
        config.remarks || "",
    });
    await fetchDepartments(
      config.collegeId
    );
    await fetchBranches(
      config.departmentId
    );
    await fetchSubjects(
      config.branchId
    );
    window.scrollTo({
      top: 0,
      behavior: "smooth",
    });
  };
  /* ============================================================
     UPDATE
  ============================================================ */
  const handleUpdate = async (
    event
  ) => {
    event.preventDefault();
    if (!canEdit) {
      alert(
        "You do not have Edit permission."
      );
      return;
    }
    const oldRecord =
      configs.find(
        (item) =>
          item.id === editId
      );
    if (
      !oldRecord ||
      !canAccessConfig(
        oldRecord
      )
    ) {
      alert(
        "You cannot update this CO attainment configuration."
      );
      return;
    }
    if (!validateForm()) {
      return;
    }
    try {
      setSaving(true);
      const duplicate =
        await checkDuplicateConfig();
      if (duplicate) {
        alert(
          "Configuration already exists for selected subject"
        );
        return;
      }
      await updateDoc(
        doc(
          db,
          "co_attainment_config",
          editId
        ),
        buildPayload(
          oldRecord
        )
      );
      alert(
        "CO attainment configuration updated successfully"
      );
      resetForm();
      await fetchConfigs();
    } catch (error) {
      console.error(
        "CO config update error:",
        error
      );
      alert(
        "Failed to update CO attainment configuration"
      );
    } finally {
      setSaving(false);
    }
  };
  /* ============================================================
     DELETE
  ============================================================ */
  const handleDelete = async (
    config
  ) => {
    if (!canDelete) {
      alert(
        "You do not have Delete permission."
      );
      return;
    }
    if (
      !config ||
      !canAccessConfig(
        config
      )
    ) {
      alert(
        "You cannot delete this CO attainment configuration."
      );
      return;
    }
    if (
      !window.confirm(
        "Delete this CO attainment configuration?"
      )
    ) {
      return;
    }
    try {
      setDeletingId(
        config.id
      );
      await deleteDoc(
        doc(
          db,
          "co_attainment_config",
          config.id
        )
      );
      alert(
        "Configuration deleted successfully"
      );
      if (
        editId ===
        config.id
      ) {
        resetForm();
      }
      await fetchConfigs();
    } catch (error) {
      console.error(
        "CO config delete error:",
        error
      );
      alert(
        "Failed to delete configuration"
      );
    } finally {
      setDeletingId("");
    }
  };
  /* ============================================================
     FILTERED DATA
  ============================================================ */
  const filteredConfigs =
    useMemo(() => {
      return configs.filter(
        (config) => {
          if (
            !canAccessConfig(
              config
            )
          ) {
            return false;
          }
          const collegeMatch =
            filterCollegeId
              ? config.collegeId ===
                filterCollegeId
              : true;
          const departmentMatch =
            filterDepartmentId
              ? config.departmentId ===
                filterDepartmentId
              : true;
          const branchMatch =
            filterBranchId
              ? config.branchId ===
                filterBranchId
              : true;
          const subjectMatch =
            filterSubjectId
              ? config.subjectId ===
                filterSubjectId
              : true;
          const text = `
            ${config.collegeName || ""}
            ${config.departmentName || ""}
            ${config.branchName || ""}
            ${config.subjectName || ""}
            ${config.subjectCode || ""}
            ${config.internalWeight || ""}
            ${config.externalWeight || ""}
            ${config.targetPercentage || ""}
            ${config.minimumPassingPercentage || ""}
            ${config.status || ""}
            ${config.remarks || ""}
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
        }
      );
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [
      configs,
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
      filteredConfigs.length;
    const active =
      filteredConfigs.filter(
        (config) =>
          config.status ===
          "Active"
      ).length;
    const inactive =
      filteredConfigs.filter(
        (config) =>
          config.status ===
          "Inactive"
      ).length;
    const avgInternal =
      total > 0
        ? (
            filteredConfigs.reduce(
              (sum, config) =>
                sum +
                Number(
                  config.internalWeight ||
                    0
                ),
              0
            ) / total
          ).toFixed(2)
        : 0;
    const avgExternal =
      total > 0
        ? (
            filteredConfigs.reduce(
              (sum, config) =>
                sum +
                Number(
                  config.externalWeight ||
                    0
                ),
              0
            ) / total
          ).toFixed(2)
        : 0;
    const avgTarget =
      total > 0
        ? (
            filteredConfigs.reduce(
              (sum, config) =>
                sum +
                Number(
                  config.targetPercentage ||
                    0
                ),
              0
            ) / total
          ).toFixed(2)
        : 0;
    return {
      total,
      active,
      inactive,
      avgInternal,
      avgExternal,
      avgTarget,
    };
  }, [filteredConfigs]);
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
              Loading CO Attainment Configuration...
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
              CO Attainment Config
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
    <div className="container-fluid co-attainment-config-page">
      <div className="page-header">
        <ol className="breadcrumb">
          <li className="breadcrumb-item">
            OBE Hub
          </li>
          <li className="breadcrumb-item active">
            CO Attainment Config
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
                        ? "Edit CO Attainment Configuration"
                        : "CO Attainment Configuration Manager"}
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
                      <div className="col-12 col-md-3 mb-2">
                        <input
                          type="number"
                          min="0"
                          max="100"
                          className="form-control"
                          name="internalWeight"
                          placeholder="Internal Weight %"
                          required
                          value={form.internalWeight}
                          onChange={handleChange}
                        />
                      </div>
                      <div className="col-12 col-md-3 mb-2">
                        <input
                          type="number"
                          min="0"
                          max="100"
                          className="form-control"
                          name="externalWeight"
                          placeholder="External Weight %"
                          required
                          value={form.externalWeight}
                          onChange={handleChange}
                        />
                      </div>
                      <div className="col-12 col-md-3 mb-2">
                        <input
                          type="number"
                          min="0"
                          max="100"
                          className="form-control"
                          name="targetPercentage"
                          placeholder="Target Percentage %"
                          required
                          value={form.targetPercentage}
                          onChange={handleChange}
                        />
                      </div>
                      <div className="col-12 col-md-3 mb-2">
                        <input
                          type="number"
                          min="0"
                          max="100"
                          className="form-control"
                          name="minimumPassingPercentage"
                          placeholder="Minimum Passing %"
                          required
                          value={form.minimumPassingPercentage}
                          onChange={handleChange}
                        />
                      </div>
                    </div>
                    <div className="row mb-3">
                      <div className="col-6 col-md-2 mb-2">
                        <input
                          type="number"
                          min="0"
                          max="100"
                          className="form-control"
                          name="level1From"
                          placeholder="L1 From"
                          required
                          value={form.level1From}
                          onChange={handleChange}
                        />
                      </div>
                      <div className="col-6 col-md-2 mb-2">
                        <input
                          type="number"
                          min="0"
                          max="100"
                          className="form-control"
                          name="level1To"
                          placeholder="L1 To"
                          required
                          value={form.level1To}
                          onChange={handleChange}
                        />
                      </div>
                      <div className="col-6 col-md-2 mb-2">
                        <input
                          type="number"
                          min="0"
                          max="100"
                          className="form-control"
                          name="level2From"
                          placeholder="L2 From"
                          required
                          value={form.level2From}
                          onChange={handleChange}
                        />
                      </div>
                      <div className="col-6 col-md-2 mb-2">
                        <input
                          type="number"
                          min="0"
                          max="100"
                          className="form-control"
                          name="level2To"
                          placeholder="L2 To"
                          required
                          value={form.level2To}
                          onChange={handleChange}
                        />
                      </div>
                      <div className="col-6 col-md-2 mb-2">
                        <input
                          type="number"
                          min="0"
                          max="100"
                          className="form-control"
                          name="level3From"
                          placeholder="L3 From"
                          required
                          value={form.level3From}
                          onChange={handleChange}
                        />
                      </div>
                      <div className="col-6 col-md-2 mb-2">
                        <input
                          type="number"
                          min="0"
                          max="100"
                          className="form-control"
                          name="level3To"
                          placeholder="L3 To"
                          required
                          value={form.level3To}
                          onChange={handleChange}
                        />
                      </div>
                    </div>
                    <div className="row mb-4">
                      <div className="col-12 col-md-3 mb-2">
                        <select
                          className="form-control"
                          name="status"
                          value={form.status}
                          onChange={handleChange}
                        >
                          {CONFIG_STATUS.map(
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
                      <div className="col-12 col-md-6 mb-2">
                        <input
                          className="form-control"
                          name="remarks"
                          placeholder="Remarks"
                          value={form.remarks}
                          onChange={handleChange}
                        />
                      </div>
                      <div className="col-12 col-md-3 mb-2">
                        {(editId
                          ? canEdit
                          : canAdd) && (
                          <button
                            className="btn btn-primary w-100 defineButton"
                            disabled={saving}
                          >
                            {saving
                              ? "Saving..."
                              : editId
                                ? "Update Config"
                                : "Add Config"}
                          </button>
                        )}
                      </div>
                    </div>
                    {editId && canEdit && (
                      <div className="row mb-4">
                        <div className="col-12 col-md-3 mb-2">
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
                      ? "Use the Edit action from the table to modify an existing CO Attainment configuration."
                      : "You have view-only access. CO Attainment configuration creation and editing are disabled."}
                  </div>
                )}
                {/* =================================================
                    SUMMARY
                ================================================= */}
                <div className="row mb-3">
                  <div className="col-6 col-md-2 mb-2">
                    <div className="alert alert-info mb-0">
                      <b>Total:</b>{" "}
                      {stats.total}
                    </div>
                  </div>
                  <div className="col-6 col-md-2 mb-2">
                    <div className="alert alert-success mb-0">
                      <b>Active:</b>{" "}
                      {stats.active}
                    </div>
                  </div>
                  <div className="col-6 col-md-2 mb-2">
                    <div className="alert alert-warning mb-0">
                      <b>Inactive:</b>{" "}
                      {stats.inactive}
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
                      <b>Avg Target:</b>{" "}
                      {stats.avgTarget}%
                    </div>
                  </div>
                </div>
                {/* =================================================
                    FILTERS
                ================================================= */}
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
                      placeholder="Search subject, code, remarks"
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
                        fetchConfigs()
                      }
                    >
                      ↻
                    </button>
                  </div>
                </div>
                {/* =================================================
                    TABLE
                ================================================= */}
                {loading ? (
                  <div className="alert alert-info">
                    Loading CO attainment configuration...
                  </div>
                ) : (
                  <div className="table-responsive">
                    <table className="table table-bordered table-hover co-attainment-config-table">
                      <thead>
                        <tr>
                          <th>College</th>
                          <th>Department</th>
                          <th>Branch</th>
                          <th>Subject</th>
                          <th>Internal</th>
                          <th>External</th>
                          <th>Target</th>
                          <th>Passing</th>
                          <th>Level 1</th>
                          <th>Level 2</th>
                          <th>Level 3</th>
                          <th>Status</th>
                          <th>Action</th>
                        </tr>
                      </thead>
                      <tbody>
                        {filteredConfigs.length ===
                        0 ? (
                          <tr>
                            <td
                              colSpan="13"
                              className="text-center"
                            >
                              No CO attainment configuration found
                            </td>
                          </tr>
                        ) : (
                          filteredConfigs.map(
                            (config) => (
                              <tr key={config.id}>
                                <td>
                                  {
                                    config.collegeName
                                  }
                                </td>
                                <td>
                                  {
                                    config.departmentName
                                  }
                                </td>
                                <td>
                                  {
                                    config.branchName
                                  }
                                </td>
                                <td>
                                  {
                                    config.subjectName
                                  }
                                  <br />
                                  <small>
                                    {
                                      config.subjectCode
                                    }
                                  </small>
                                </td>
                                <td>
                                  {
                                    config.internalWeight
                                  }
                                  %
                                </td>
                                <td>
                                  {
                                    config.externalWeight
                                  }
                                  %
                                </td>
                                <td>
                                  {
                                    config.targetPercentage
                                  }
                                  %
                                </td>
                                <td>
                                  {
                                    config.minimumPassingPercentage
                                  }
                                  %
                                </td>
                                <td>
                                  {config.level1From ??
                                    config.attainmentLevels
                                      ?.level1
                                      ?.from}
                                  %
                                  {" - "}
                                  {config.level1To ??
                                    config.attainmentLevels
                                      ?.level1
                                      ?.to}
                                  %
                                </td>
                                <td>
                                  {config.level2From ??
                                    config.attainmentLevels
                                      ?.level2
                                      ?.from}
                                  %
                                  {" - "}
                                  {config.level2To ??
                                    config.attainmentLevels
                                      ?.level2
                                      ?.to}
                                  %
                                </td>
                                <td>
                                  {config.level3From ??
                                    config.attainmentLevels
                                      ?.level3
                                      ?.from}
                                  %
                                  {" - "}
                                  {config.level3To ??
                                    config.attainmentLevels
                                      ?.level3
                                      ?.to}
                                  %
                                </td>
                                <td>
                                  {config.status}
                                </td>
                                <td>
                                  <div className="d-flex flex-wrap co-attainment-config-actions">
                                    {canEdit && (
                                      <button
                                        type="button"
                                        className="btn btn-sm btn-warning mr-2 mb-1"
                                        onClick={() =>
                                          handleEdit(
                                            config
                                          )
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
                                          deletingId ===
                                          config.id
                                        }
                                        onClick={() =>
                                          handleDelete(
                                            config
                                          )
                                        }
                                      >
                                        {deletingId ===
                                        config.id
                                          ? "..."
                                          : "🗑"}
                                      </button>
                                    )}
                                    {!canEdit &&
                                      !canDelete && (
                                        <span className="text-muted small">
                                          View only
                                        </span>
                                      )}
                                  </div>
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
        .co-attainment-config-page .table-responsive {
          overflow-x: auto;
          -webkit-overflow-scrolling: touch;
        }
        .co-attainment-config-page .co-attainment-config-table {
          min-width: 1450px;
        }
        .co-attainment-config-page .co-attainment-config-actions {
          min-width: 110px;
        }
        @media (max-width: 767px) {
          .co-attainment-config-page .row > [class*="col-"] {
            margin-bottom: 10px;
          }
          .co-attainment-config-page .form-control,
          .co-attainment-config-page .btn {
            min-width: 0;
          }
          .co-attainment-config-page .btn {
            white-space: normal;
          }
          .co-attainment-config-page .card-body {
            overflow-wrap: anywhere;
          }
          .co-attainment-config-page .text-right {
            text-align: left !important;
          }
        }
      `}</style>
    </div>
  );
};
export default CoAttainmentConfig;
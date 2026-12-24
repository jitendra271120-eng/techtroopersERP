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

const MAPPING_LEVELS = [
  { label: "Low - 1", value: 1 },
  { label: "Medium - 2", value: 2 },
  { label: "High - 3", value: 3 },
];

const MAPPING_STATUS = ["Active", "Inactive"];

const emptyForm = {
  collegeId: "",
  departmentId: "",
  branchId: "",
  subjectId: "",
  coId: "",
  outcomeId: "",
  mappingLevel: "1",
  remarks: "",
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

export const CoPoMapping = () => {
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

  const [colleges, setColleges] = useState([]);
  const [departments, setDepartments] = useState([]);
  const [branches, setBranches] = useState([]);
  const [subjects, setSubjects] = useState([]);

  const [courseOutcomes, setCourseOutcomes] = useState([]);
  const [programOutcomes, setProgramOutcomes] = useState([]);
  const [mappings, setMappings] = useState([]);

  const [form, setForm] = useState(emptyForm);
  const [editId, setEditId] = useState(null);

  const [filterCollegeId, setFilterCollegeId] = useState("");
  const [filterDepartmentId, setFilterDepartmentId] = useState("");
  const [filterBranchId, setFilterBranchId] = useState("");
  const [filterSubjectId, setFilterSubjectId] = useState("");
  const [filterOutcomeType, setFilterOutcomeType] = useState("");
  const [searchText, setSearchText] = useState("");

  const [filterDepartments, setFilterDepartments] = useState([]);
  const [filterBranches, setFilterBranches] = useState([]);
  const [filterSubjects, setFilterSubjects] = useState([]);

  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [deletingId, setDeletingId] = useState("");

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

  const getOutcomeCode = (outcome) =>
    outcome?.outcomeCode ||
    outcome?.poCode ||
    outcome?.psoCode ||
    outcome?.peoCode ||
    "";

  const getOutcomeTitle = (outcome) =>
    outcome?.outcomeTitle ||
    outcome?.poTitle ||
    outcome?.psoTitle ||
    outcome?.peoTitle ||
    "";

  const getOutcomeDescription = (outcome) =>
    outcome?.outcomeDescription ||
    outcome?.poDescription ||
    outcome?.psoDescription ||
    outcome?.peoDescription ||
    "";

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
          setScopeError("Please login to ERP to access CO-PO Mapping.");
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
          console.error("CO-PO Mapping profile load error:", error);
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
    if (permissionLoading || !authReady) return;

    clearRoleScopedData();

    if (!canView || !loggedInUser) return;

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

  const clearRoleScopedData = () => {
    setColleges([]);
    setDepartments([]);
    setBranches([]);
    setSubjects([]);
    setCourseOutcomes([]);
    setProgramOutcomes([]);
    setMappings([]);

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
    setFilterOutcomeType("");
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
    setCourseOutcomes([]);
    setProgramOutcomes([]);

    if (collegeForForm) {
      fetchDepartments(collegeForForm);
    }
  };

  const resolveOwnCollege = async (profile = loggedInUser) => {
    const collegeKey =
      profile?.collegeId ||
      profile?.college?.id ||
      profile?.college?.value ||
      profile?.collegeCode ||
      (typeof profile?.college === "string" ? profile.college : "") ||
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
        console.warn(`College lookup failed for ${field}:`, error);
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
      clean(explicitScopedCollegeId) || clean(scopedCollegeId);

    return Boolean(
      allowedCollegeId &&
        clean(targetCollegeId) === allowedCollegeId
    );
  };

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
    if (!mapping || !isFacultyRole) return true;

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

  const buildFacultySubjectScope = (facultyMappings) => {
    const ids = new Set();
    const codes = new Set();
    const departmentIds = new Set();
    const branchIds = new Set();

    (facultyMappings || []).forEach((mapping) => {
      if (mapping.departmentId) {
        departmentIds.add(String(mapping.departmentId));
      }

      if (mapping.branchId) {
        branchIds.add(String(mapping.branchId));
      }

      const subjectItems = Array.isArray(mapping.subjects)
        ? mapping.subjects
        : [];

      subjectItems.forEach((subject) => {
        const id = clean(
          subject?.id ||
            subject?.subjectId ||
            subject?.value
        );

        const code = clean(
          subject?.subjectCode || subject?.code
        ).toLowerCase();

        if (id) ids.add(id);
        if (code) codes.add(code);
      });

      const singleSubjectId = clean(mapping.subjectId);
      const singleSubjectCode = clean(
        mapping.subjectCode
      ).toLowerCase();

      if (singleSubjectId) ids.add(singleSubjectId);
      if (singleSubjectCode) codes.add(singleSubjectCode);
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
    if (!isFacultyRole) return true;

    return Boolean(
      departmentId &&
        explicitScope.departmentIds.includes(String(departmentId))
    );
  };

  const branchInFacultyScope = (
    branchId,
    explicitScope = facultySubjectScope
  ) => {
    if (!isFacultyRole) return true;

    return Boolean(
      branchId &&
        explicitScope.branchIds.includes(String(branchId))
    );
  };

  const subjectInFacultyScope = (
    subject,
    explicitScope = facultySubjectScope
  ) => {
    if (!isFacultyRole) return true;
    if (!subject) return false;

    const subjectId = clean(subject.id || subject.subjectId);
    const subjectCode = clean(
      subject.subjectCode || subject.code
    ).toLowerCase();

    return Boolean(
      (subjectId && explicitScope.ids.includes(subjectId)) ||
        (subjectCode &&
          explicitScope.codes.includes(subjectCode))
    );
  };

  const mappingInFacultyScope = (
    mapping,
    explicitScope = facultySubjectScope
  ) => {
    if (!isFacultyRole) return true;
    if (!mapping) return false;

    const subjectId = clean(mapping.subjectId);
    const subjectCode = clean(mapping.subjectCode).toLowerCase();

    return Boolean(
      (subjectId && explicitScope.ids.includes(subjectId)) ||
        (subjectCode &&
          explicitScope.codes.includes(subjectCode))
    );
  };

  const canAccessMapping = (
    mapping,
    explicitCollegeScope = scopedCollegeId,
    explicitSubjectScope = facultySubjectScope
  ) => {
    if (!canView || !mapping) return false;

    const targetCollegeId =
      clean(mapping.collegeId) || clean(explicitCollegeScope);

    if (
      targetCollegeId &&
      !canAccessCollege(targetCollegeId, explicitCollegeScope)
    ) {
      return false;
    }

    if (
      isFacultyRole &&
      !mappingInFacultyScope(mapping, explicitSubjectScope)
    ) {
      return false;
    }

    return true;
  };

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

        await fetchMappings(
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
        fetchMappings(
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
      console.error("CO-PO Mapping role scope error:", error);

      setScopeError(
        error.message ||
          "Unable to prepare CO-PO Mapping access."
      );
    } finally {
      setRoleScopeLoading(false);
    }
  };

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
          departmentInFacultyScope(department.id, explicitScope)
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
        !departmentInFacultyScope(departmentId, explicitScope)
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
          branchInFacultyScope(branch.id, explicitScope)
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
        !branchInFacultyScope(branchId, explicitScope)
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

  const fetchCourseOutcomes = async (subjectId) => {
    try {
      if (!subjectId) {
        setCourseOutcomes([]);
        return [];
      }

      const subject = subjects.find(
        (item) => item.id === subjectId
      );

      if (
        !subject ||
        (isFacultyRole && !subjectInFacultyScope(subject))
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

  const fetchProgramOutcomes = async (branchId) => {
    try {
      if (!branchId) {
        setProgramOutcomes([]);
        return [];
      }

      if (
        isFacultyRole &&
        !branchInFacultyScope(branchId)
      ) {
        setProgramOutcomes([]);
        return [];
      }

      const snap = await getDocs(
        query(
          collection(db, "program_outcomes"),
          where("branchId", "==", branchId),
          where("status", "==", "Active")
        )
      );

      const data = snap.docs.map((item) => ({
        id: item.id,
        ...item.data(),
      }));

      setProgramOutcomes(data);
      return data;
    } catch (error) {
      console.error("PO fetch error:", error);
      alert("Failed to load program outcomes");
      setProgramOutcomes([]);
      return [];
    }
  };

  const fetchMappings = async (
    explicitCollegeId = isSuperAdmin ? "" : scopedCollegeId,
    explicitScope = facultySubjectScope,
    allowedCollegeOverride = ""
  ) => {
    if (!canView) {
      setMappings([]);
      return [];
    }

    try {
      setLoading(true);

      let snap;

      if (isSuperAdmin && !explicitCollegeId) {
        snap = await getDocs(collection(db, "co_po_mapping"));
      } else {
        if (!explicitCollegeId) {
          setMappings([]);
          return [];
        }

        if (
          !canAccessCollege(
            explicitCollegeId,
            allowedCollegeOverride
          )
        ) {
          setMappings([]);
          return [];
        }

        snap = await getDocs(
          query(
            collection(db, "co_po_mapping"),
            where("collegeId", "==", explicitCollegeId)
          )
        );
      }

      let data = snap.docs.map((item) => ({
        id: item.id,
        ...item.data(),
      }));

      if (isFacultyRole) {
        data = data.filter((mapping) =>
          mappingInFacultyScope(mapping, explicitScope)
        );
      }

      setMappings(data);
      return data;
    } catch (error) {
      console.error("CO-PO mapping fetch error:", error);
      alert("Failed to load CO-PO mappings");
      setMappings([]);
      return [];
    } finally {
      setLoading(false);
    }
  };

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
          departmentInFacultyScope(department.id, explicitScope)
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

      if (
        isFacultyRole &&
        !departmentInFacultyScope(departmentId, explicitScope)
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
          branchInFacultyScope(branch.id, explicitScope)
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

      if (
        isFacultyRole &&
        !branchInFacultyScope(branchId, explicitScope)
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

  const handleCollegeChange = async (event) => {
    if (!isSuperAdmin) return;

    const collegeId = event.target.value;

    setForm({
      ...form,
      collegeId,
      departmentId: "",
      branchId: "",
      subjectId: "",
      coId: "",
      outcomeId: "",
    });

    setDepartments([]);
    setBranches([]);
    setSubjects([]);
    setCourseOutcomes([]);
    setProgramOutcomes([]);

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
      outcomeId: "",
    });

    setBranches([]);
    setSubjects([]);
    setCourseOutcomes([]);
    setProgramOutcomes([]);

    await fetchBranches(departmentId);
  };

  const handleBranchChange = async (event) => {
    const branchId = event.target.value;

    setForm({
      ...form,
      branchId,
      subjectId: "",
      coId: "",
      outcomeId: "",
    });

    setSubjects([]);
    setCourseOutcomes([]);
    setProgramOutcomes([]);

    await fetchSubjects(branchId);
    await fetchProgramOutcomes(branchId);
  };

  const handleSubjectChange = async (event) => {
    const subjectId = event.target.value;

    setForm({
      ...form,
      subjectId,
      coId: "",
    });

    setCourseOutcomes([]);

    await fetchCourseOutcomes(subjectId);
  };

  const handleFilterCollegeChange = async (event) => {
    if (!isSuperAdmin) return;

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

  const validateForm = () => {
    if (!form.collegeId) {
      alert("Please select college");
      return false;
    }

    if (!canAccessCollege(form.collegeId)) {
      alert(
        "You cannot manage CO-PO mappings for another college."
      );
      return false;
    }

    if (!form.departmentId) {
      alert("Please select department");
      return false;
    }

    const selectedDepartment = departments.find(
      (item) => item.id === form.departmentId
    );

    if (!selectedDepartment) {
      alert(
        "The selected department is outside your permitted scope."
      );
      return false;
    }

    if (
      isFacultyRole &&
      !departmentInFacultyScope(form.departmentId)
    ) {
      alert(
        "You cannot manage mappings for this department."
      );
      return false;
    }

    if (!form.branchId) {
      alert("Please select branch");
      return false;
    }

    const selectedBranch = branches.find(
      (item) => item.id === form.branchId
    );

    if (!selectedBranch) {
      alert(
        "The selected branch is outside your permitted scope."
      );
      return false;
    }

    if (
      isFacultyRole &&
      !branchInFacultyScope(form.branchId)
    ) {
      alert(
        "You cannot manage mappings for this branch."
      );
      return false;
    }

    if (!form.subjectId) {
      alert("Please select subject");
      return false;
    }

    const selectedSubject = subjects.find(
      (item) => item.id === form.subjectId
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
        "You can manage mappings only for subjects assigned to your Faculty account."
      );
      return false;
    }

    if (!form.coId) {
      alert("Please select course outcome");
      return false;
    }

    if (!courseOutcomes.some((co) => co.id === form.coId)) {
      alert("The selected Course Outcome is not available.");
      return false;
    }

    if (!form.outcomeId) {
      alert("Please select program outcome");
      return false;
    }

    if (
      !programOutcomes.some(
        (outcome) => outcome.id === form.outcomeId
      )
    ) {
      alert("The selected Program Outcome is not available.");
      return false;
    }

    const level = Number(form.mappingLevel || 0);

    if (![1, 2, 3].includes(level)) {
      alert("Please select a valid mapping level");
      return false;
    }

    return true;
  };

  const checkDuplicateMapping = async () => {
    const snap = await getDocs(
      query(
        collection(db, "co_po_mapping"),
        where("coId", "==", form.coId),
        where("outcomeId", "==", form.outcomeId)
      )
    );

    return snap.docs.some((item) => item.id !== editId);
  };

  const getSelectedCO = () =>
    courseOutcomes.find((co) => co.id === form.coId);

  const getSelectedOutcome = () =>
    programOutcomes.find((po) => po.id === form.outcomeId);

  const buildMappingPayload = (oldRecord = null) => {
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

    const co = getSelectedCO();
    const outcome = getSelectedOutcome();
    const mappingLevel = Number(form.mappingLevel || 0);

    return {
      ...form,
      mappingLevel,
      weight: mappingLevel,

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

      coCode: co?.coCode || oldRecord?.coCode || "",
      coTitle: co?.coTitle || oldRecord?.coTitle || "",
      coDescription:
        co?.coDescription || oldRecord?.coDescription || "",

      outcomeType:
        outcome?.outcomeType ||
        oldRecord?.outcomeType ||
        "",

      outcomeCode:
        getOutcomeCode(outcome) ||
        oldRecord?.outcomeCode ||
        "",

      outcomeTitle:
        getOutcomeTitle(outcome) ||
        oldRecord?.outcomeTitle ||
        "",

      outcomeDescription:
        getOutcomeDescription(outcome) ||
        oldRecord?.outcomeDescription ||
        "",

      poId:
        outcome?.outcomeType === "PO"
          ? form.outcomeId
          : "",

      psoId:
        outcome?.outcomeType === "PSO"
          ? form.outcomeId
          : "",

      peoId:
        outcome?.outcomeType === "PEO"
          ? form.outcomeId
          : "",

      programOutcomeId: form.outcomeId,

      updatedAt: serverTimestamp(),
    };
  };

  const handleSubmit = async (event) => {
    event.preventDefault();

    if (!canAdd) {
      alert("You do not have Add permission.");
      return;
    }

    if (!validateForm()) return;

    try {
      setSaving(true);

      const duplicate = await checkDuplicateMapping();

      if (duplicate) {
        alert("This CO is already mapped with selected outcome");
        return;
      }

      await addDoc(collection(db, "co_po_mapping"), {
        ...buildMappingPayload(),
        createdAt: serverTimestamp(),
      });

      alert("CO-PO mapping added successfully");

      resetForm();
      await fetchMappings();
    } catch (error) {
      console.error("CO-PO mapping add error:", error);
      alert("Failed to add CO-PO mapping");
    } finally {
      setSaving(false);
    }
  };

  const handleEdit = async (mapping) => {
    if (!canEdit) {
      alert("You do not have Edit permission.");
      return;
    }

    if (!mapping || !canAccessMapping(mapping)) {
      alert("You cannot edit this CO-PO mapping.");
      return;
    }

    setEditId(mapping.id);

    setForm({
      collegeId: mapping.collegeId || "",
      departmentId: mapping.departmentId || "",
      branchId: mapping.branchId || "",
      subjectId: mapping.subjectId || "",
      coId: mapping.coId || "",
      outcomeId:
        mapping.outcomeId ||
        mapping.programOutcomeId ||
        mapping.poId ||
        mapping.psoId ||
        mapping.peoId ||
        "",
      mappingLevel: String(
        mapping.mappingLevel || mapping.weight || "1"
      ),
      remarks: mapping.remarks || "",
      status: mapping.status || "Active",
    });

    await fetchDepartments(mapping.collegeId);
    await fetchBranches(mapping.departmentId);
    await fetchSubjects(mapping.branchId);
    await fetchCourseOutcomes(mapping.subjectId);
    await fetchProgramOutcomes(mapping.branchId);

    window.scrollTo({
      top: 0,
      behavior: "smooth",
    });
  };

  const handleUpdate = async (event) => {
    event.preventDefault();

    if (!canEdit) {
      alert("You do not have Edit permission.");
      return;
    }

    const oldRecord = mappings.find(
      (mapping) => mapping.id === editId
    );

    if (!oldRecord || !canAccessMapping(oldRecord)) {
      alert("You cannot update this CO-PO mapping.");
      return;
    }

    if (!validateForm()) return;

    try {
      setSaving(true);

      const duplicate = await checkDuplicateMapping();

      if (duplicate) {
        alert("This CO is already mapped with selected outcome");
        return;
      }

      await updateDoc(
        doc(db, "co_po_mapping", editId),
        buildMappingPayload(oldRecord)
      );

      alert("CO-PO mapping updated successfully");

      resetForm();
      await fetchMappings();
    } catch (error) {
      console.error("CO-PO mapping update error:", error);
      alert("Failed to update CO-PO mapping");
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (mapping) => {
    if (!canDelete) {
      alert("You do not have Delete permission.");
      return;
    }

    if (!mapping || !canAccessMapping(mapping)) {
      alert("You cannot delete this CO-PO mapping.");
      return;
    }

    if (!window.confirm("Delete this CO-PO mapping?")) {
      return;
    }

    try {
      setDeletingId(mapping.id);

      await deleteDoc(
        doc(db, "co_po_mapping", mapping.id)
      );

      alert("CO-PO mapping deleted successfully");

      if (editId === mapping.id) {
        resetForm();
      }

      await fetchMappings();
    } catch (error) {
      console.error("CO-PO mapping delete error:", error);
      alert("Failed to delete CO-PO mapping");
    } finally {
      setDeletingId("");
    }
  };

  const filteredMappings = useMemo(() => {
    return mappings.filter((mapping) => {
      if (!canAccessMapping(mapping)) return false;

      const collegeMatch = filterCollegeId
        ? mapping.collegeId === filterCollegeId
        : true;

      const departmentMatch = filterDepartmentId
        ? mapping.departmentId === filterDepartmentId
        : true;

      const branchMatch = filterBranchId
        ? mapping.branchId === filterBranchId
        : true;

      const subjectMatch = filterSubjectId
        ? mapping.subjectId === filterSubjectId
        : true;

      const outcomeTypeMatch = filterOutcomeType
        ? mapping.outcomeType === filterOutcomeType
        : true;

      const text = `
        ${mapping.collegeName || ""}
        ${mapping.departmentName || ""}
        ${mapping.branchName || ""}
        ${mapping.subjectName || ""}
        ${mapping.subjectCode || ""}
        ${mapping.coCode || ""}
        ${mapping.coTitle || ""}
        ${mapping.coDescription || ""}
        ${mapping.outcomeType || ""}
        ${mapping.outcomeCode || ""}
        ${mapping.outcomeTitle || ""}
        ${mapping.outcomeDescription || ""}
        ${mapping.status || ""}
      `.toLowerCase();

      return (
        collegeMatch &&
        departmentMatch &&
        branchMatch &&
        subjectMatch &&
        outcomeTypeMatch &&
        text.includes(searchText.toLowerCase())
      );
    });

    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    mappings,
    filterCollegeId,
    filterDepartmentId,
    filterBranchId,
    filterSubjectId,
    filterOutcomeType,
    searchText,
    activeRole,
    scopedCollegeId,
    facultySubjectScope,
  ]);

  const stats = useMemo(() => {
    const total = filteredMappings.length;

    const high = filteredMappings.filter(
      (mapping) =>
        Number(mapping.mappingLevel || mapping.weight || 0) === 3
    ).length;

    const medium = filteredMappings.filter(
      (mapping) =>
        Number(mapping.mappingLevel || mapping.weight || 0) === 2
    ).length;

    const low = filteredMappings.filter(
      (mapping) =>
        Number(mapping.mappingLevel || mapping.weight || 0) === 1
    ).length;

    const mappedCO = new Set(
      filteredMappings.map((mapping) => mapping.coId)
    ).size;

    const mappedOutcomes = new Set(
      filteredMappings.map(
        (mapping) =>
          mapping.outcomeId ||
          mapping.programOutcomeId ||
          mapping.poId ||
          mapping.psoId ||
          mapping.peoId
      )
    ).size;

    return {
      total,
      high,
      medium,
      low,
      mappedCO,
      mappedOutcomes,
    };
  }, [filteredMappings]);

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
              Loading CO-PO Mapping...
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
              CO-PO Mapping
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

  return (

    <div className="container-fluid co-po-mapping-page">

      <div className="page-header">

        <ol className="breadcrumb">

          <li className="breadcrumb-item">OBE Hub</li>

          <li className="breadcrumb-item active">CO-PO Mapping</li>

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
                        ? "Edit CO-PO Mapping"
                        : "CO-PO Mapping Manager"}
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
                  <form onSubmit={editId ? handleUpdate : handleSubmit}>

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
                          <option value="">Select College</option>

                          {colleges.map((college) => (
                            <option key={college.id} value={college.id}>
                              {getCollegeName(college)}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <input
                          className="form-control"
                          value={
                            colleges.find(
                              (college) => college.id === form.collegeId
                            )
                              ? getCollegeName(
                                  colleges.find(
                                    (college) => college.id === form.collegeId
                                  )
                                )
                              : loggedInUser?.collegeName || "-"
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

                        <option value="">Select Department</option>

                        {departments.map((department) => (

                          <option key={department.id} value={department.id}>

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

                        <option value="">Select Branch</option>

                        {branches.map((branch) => (

                          <option key={branch.id} value={branch.id}>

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

                        <option value="">Select Subject</option>

                        {subjects.map((subject) => (

                          <option key={subject.id} value={subject.id}>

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

                      <select

                        className="form-control defineDrop"

                        name="coId"

                        required

                        value={form.coId}

                        onChange={handleChange}

                      >

                        <option value="">Select CO</option>

                        {courseOutcomes.map((co) => (

                          <option key={co.id} value={co.id}>

                            {co.coCode} - {co.coTitle}

                          </option>

                        ))}

                      </select>

                    </div>



                    <div className="col-12 col-md-3 mb-2">

                      <select

                        className="form-control defineDrop"

                        name="outcomeId"

                        required

                        value={form.outcomeId}

                        onChange={handleChange}

                      >

                        <option value="">Select PO / PSO / PEO</option>

                        {programOutcomes.map((outcome) => (

                          <option key={outcome.id} value={outcome.id}>

                            {outcome.outcomeType} - {getOutcomeCode(outcome)} -{" "}

                            {getOutcomeTitle(outcome)}

                          </option>

                        ))}

                      </select>

                    </div>



                    <div className="col-12 col-md-3 mb-2">

                      <select

                        className="form-control defineDrop"

                        name="mappingLevel"

                        required

                        value={form.mappingLevel}

                        onChange={handleChange}

                      >

                        {MAPPING_LEVELS.map((level) => (

                          <option key={level.value} value={level.value}>

                            {level.label}

                          </option>

                        ))}

                      </select>

                    </div>



                    <div className="col-12 col-md-3 mb-2">

                      <select

                        className="form-control"

                        name="status"

                        value={form.status}

                        onChange={handleChange}

                      >

                        {MAPPING_STATUS.map((status, index) => (

                          <option key={index} value={status}>

                            {status}

                          </option>

                        ))}

                      </select>

                    </div>

                  </div>



                  <div className="row mb-4">

                    <div className="col-12 col-md-9 mb-2">

                      <input

                        className="form-control"

                        name="remarks"

                        placeholder="Remarks"

                        value={form.remarks}

                        onChange={handleChange}

                      />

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
                              ? "Update Mapping"
                              : "Add Mapping"}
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
                      ? "Use the Edit action from the table to modify an existing CO-PO mapping."
                      : "You have view-only access. CO-PO mapping creation and editing are disabled."}
                  </div>
                )}



                <div className="row mb-3">

                  <div className="col-6 col-md-2 mb-2">

                    <div className="alert alert-info mb-0">

                      <b>Total:</b> {stats.total}

                    </div>

                  </div>



                  <div className="col-6 col-md-2 mb-2">

                    <div className="alert alert-success mb-0">

                      <b>High:</b> {stats.high}

                    </div>

                  </div>



                  <div className="col-6 col-md-2 mb-2">

                    <div className="alert alert-primary mb-0">

                      <b>Medium:</b> {stats.medium}

                    </div>

                  </div>



                  <div className="col-6 col-md-2 mb-2">

                    <div className="alert alert-warning mb-0">

                      <b>Low:</b> {stats.low}

                    </div>

                  </div>



                  <div className="col-6 col-md-2 mb-2">

                    <div className="alert alert-info mb-0">

                      <b>Mapped CO:</b> {stats.mappedCO}

                    </div>

                  </div>



                  <div className="col-6 col-md-2 mb-2">

                    <div className="alert alert-success mb-0">

                      <b>Mapped Outcomes:</b> {stats.mappedOutcomes}

                    </div>

                  </div>

                </div>



                <div className="row mb-3">

                  <div className="col-6 col-md-2 mb-2">

                    {isSuperAdmin ? (
                      <select
                        className="form-control defineDrop"
                        value={filterCollegeId}
                        onChange={handleFilterCollegeChange}
                      >
                        <option value="">All Colleges</option>

                        {colleges.map((college) => (
                          <option key={college.id} value={college.id}>
                            {getCollegeName(college)}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <input
                        className="form-control"
                        value={
                          colleges.find(
                            (college) => college.id === filterCollegeId
                          )
                            ? getCollegeName(
                                colleges.find(
                                  (college) =>
                                    college.id === filterCollegeId
                                )
                              )
                            : loggedInUser?.collegeName || "-"
                        }
                        readOnly
                      />
                    )}

                  </div>



                  <div className="col-6 col-md-2 mb-2">

                    <select

                      className="form-control defineDrop"

                      value={filterDepartmentId}

                      onChange={handleFilterDepartmentChange}

                    >

                      <option value="">All Departments</option>

                      {filterDepartments.map((department) => (

                        <option key={department.id} value={department.id}>

                          {getDepartmentName(department)}

                        </option>

                      ))}

                    </select>

                  </div>



                  <div className="col-6 col-md-2 mb-2">

                    <select

                      className="form-control defineDrop"

                      value={filterBranchId}

                      onChange={handleFilterBranchChange}

                    >

                      <option value="">All Branches</option>

                      {filterBranches.map((branch) => (

                        <option key={branch.id} value={branch.id}>

                          {getBranchName(branch)}

                        </option>

                      ))}

                    </select>

                  </div>



                  <div className="col-6 col-md-2 mb-2">

                    <select

                      className="form-control defineDrop"

                      value={filterSubjectId}

                      onChange={(e) => setFilterSubjectId(e.target.value)}

                    >

                      <option value="">All Subjects</option>

                      {filterSubjects.map((subject) => (

                        <option key={subject.id} value={subject.id}>

                          {getSubjectName(subject)}

                          {getSubjectCode(subject)

                            ? ` - ${getSubjectCode(subject)}`

                            : ""}

                        </option>

                      ))}

                    </select>

                  </div>



                  <div className="col-6 col-md-2 mb-2">

                    <select

                      className="form-control defineDrop"

                      value={filterOutcomeType}

                      onChange={(e) => setFilterOutcomeType(e.target.value)}

                    >

                      <option value="">All Outcomes</option>

                      <option value="PO">PO</option>

                      <option value="PSO">PSO</option>

                      <option value="PEO">PEO</option>

                    </select>

                  </div>



                  <div className="col-12 col-md-1 mb-2">

                    <input

                      className="form-control"

                      placeholder="Search"

                      value={searchText}

                      onChange={(e) => setSearchText(e.target.value)}

                    />

                  </div>



                  <div className="col-12 col-md-1 mb-2">

                    <button
                      type="button"
                      className="btn btn-primary w-100 defineButton"
                      onClick={() => fetchMappings()}

                    >

                      ↻

                    </button>

                  </div>

                </div>



                {loading ? (

                  <div className="alert alert-info">Loading CO-PO mappings...</div>

                ) : (

                  <div className="table-responsive">

                    <table className="table table-bordered table-hover co-po-mapping-table">

                      <thead>

                        <tr>

                          <th>College</th>

                          <th>Department</th>

                          <th>Branch</th>

                          <th>Subject</th>

                          <th>CO</th>

                          <th>Outcome</th>

                          <th>Type</th>

                          <th>Level</th>

                          <th>Remarks</th>

                          <th>Status</th>

                          <th>Action</th>

                        </tr>

                      </thead>



                      <tbody>

                        {filteredMappings.length === 0 ? (

                          <tr>

                            <td colSpan="11" className="text-center">

                              No CO-PO mapping record found

                            </td>

                          </tr>

                        ) : (

                          filteredMappings.map((mapping) => (

                            <tr key={mapping.id}>

                              <td>{mapping.collegeName}</td>

                              <td>{mapping.departmentName}</td>

                              <td>{mapping.branchName}</td>



                              <td>

                                {mapping.subjectName}

                                <br />

                                <small>{mapping.subjectCode}</small>

                              </td>



                              <td>

                                <b>{mapping.coCode}</b>

                                <br />

                                <small>{mapping.coTitle}</small>

                              </td>



                              <td>

                                <b>{mapping.outcomeCode}</b>

                                <br />

                                <small>{mapping.outcomeTitle}</small>

                              </td>



                              <td>{mapping.outcomeType}</td>

                              <td>{mapping.mappingLevel || mapping.weight}</td>

                              <td>{mapping.remarks || "-"}</td>

                              <td>{mapping.status}</td>



                              <td>
                                <div className="d-flex flex-wrap co-po-mapping-actions">
                                  {canEdit && (
                                    <button
                                      type="button"
                                      className="btn btn-sm btn-warning mr-2 mb-1"
                                      onClick={() => handleEdit(mapping)}
                                    >
                                      ✏️
                                    </button>
                                  )}

                                  {canDelete && (
                                    <button
                                      type="button"
                                      className="btn btn-sm btn-danger mb-1"
                                      disabled={deletingId === mapping.id}
                                      onClick={() => handleDelete(mapping)}
                                    >
                                      {deletingId === mapping.id ? "..." : "🗑"}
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
        .co-po-mapping-page .table-responsive {
          overflow-x: auto;
          -webkit-overflow-scrolling: touch;
        }

        .co-po-mapping-page .co-po-mapping-table {
          min-width: 1400px;
        }

        .co-po-mapping-page .co-po-mapping-actions {
          min-width: 110px;
        }

        @media (max-width: 767px) {
          .co-po-mapping-page .row > [class*="col-"] {
            margin-bottom: 10px;
          }

          .co-po-mapping-page .form-control,
          .co-po-mapping-page .btn {
            min-width: 0;
          }

          .co-po-mapping-page .btn {
            white-space: normal;
          }

          .co-po-mapping-page .card-body {
            overflow-wrap: anywhere;
          }

          .co-po-mapping-page .text-right {
            text-align: left !important;
          }
        }
      `}</style>

    </div>

  );

};
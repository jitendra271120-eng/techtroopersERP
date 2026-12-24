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

const OUTCOME_TYPES = ["PO", "PSO", "PEO"];

const OUTCOME_STATUS = ["Active", "Inactive"];

const emptyForm = {
  collegeId: "",
  departmentId: "",
  branchId: "",
  outcomeType: "PO",
  outcomeCode: "",
  outcomeTitle: "",
  outcomeDescription: "",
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
  Array.from(
    new Set(
      (values || [])
        .filter(Boolean)
        .map((value) => String(value))
    )
  );

export const ProgramOutcomeManager = () => {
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
     LOGIN / ROLE SCOPE
  ============================================================ */

  const [loggedInUser, setLoggedInUser] = useState(null);
  const [authReady, setAuthReady] = useState(false);
  const [roleScopeLoading, setRoleScopeLoading] = useState(false);
  const [scopeError, setScopeError] = useState("");
  const [scopedCollegeId, setScopedCollegeId] = useState("");

  const [facultyAcademicScope, setFacultyAcademicScope] = useState({
    departmentIds: [],
    branchIds: [],
  });

  /* ============================================================
     MASTER DATA
  ============================================================ */

  const [colleges, setColleges] = useState([]);
  const [departments, setDepartments] = useState([]);
  const [branches, setBranches] = useState([]);
  const [programOutcomes, setProgramOutcomes] = useState([]);

  /* ============================================================
     FORM
  ============================================================ */

  const [form, setForm] = useState(emptyForm);
  const [editId, setEditId] = useState(null);

  /* ============================================================
     FILTERS
  ============================================================ */

  const [filterCollegeId, setFilterCollegeId] = useState("");
  const [filterDepartmentId, setFilterDepartmentId] = useState("");
  const [filterBranchId, setFilterBranchId] = useState("");
  const [filterOutcomeType, setFilterOutcomeType] = useState("");
  const [searchText, setSearchText] = useState("");

  const [filterDepartments, setFilterDepartments] = useState([]);
  const [filterBranches, setFilterBranches] = useState([]);

  /* ============================================================
     LOADING
  ============================================================ */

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
            "Please login to ERP to access Program Outcome Manager."
          );

          setAuthReady(true);
          return;
        }

        try {
          let profile = null;

          const directSnap = await getDoc(
            doc(
              db,
              "users",
              firebaseUser.uid
            )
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
                where(
                  "email",
                  "==",
                  firebaseUser.email
                )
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
            "Program Outcome profile load error:",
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
    if (
      permissionLoading ||
      !authReady
    ) {
      return;
    }

    clearRoleScopedData();

    if (
      !canView ||
      !loggedInUser
    ) {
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
     RESET HELPERS
  ============================================================ */

  const clearRoleScopedData = () => {
    setColleges([]);
    setDepartments([]);
    setBranches([]);
    setProgramOutcomes([]);

    setFilterDepartments([]);
    setFilterBranches([]);

    setScopedCollegeId("");

    setFacultyAcademicScope({
      departmentIds: [],
      branchIds: [],
    });

    setForm(emptyForm);
    setEditId(null);

    setFilterCollegeId("");
    setFilterDepartmentId("");
    setFilterBranchId("");
    setFilterOutcomeType("");
    setSearchText("");

    setDeletingId("");
  };

  const resetForm = () => {
    const collegeForForm =
      isSuperAdmin
        ? ""
        : scopedCollegeId;

    setForm({
      ...emptyForm,
      collegeId: collegeForForm,
    });

    setEditId(null);

    setDepartments([]);
    setBranches([]);

    if (collegeForForm) {
      fetchDepartments(
        collegeForForm
      );
    }
  };

  /* ============================================================
     COLLEGE SCOPE
  ============================================================ */

  const resolveOwnCollege = async (
    profile = loggedInUser
  ) => {
    const collegeKey =
      profile?.collegeId ||
      profile?.college?.id ||
      profile?.college?.value ||
      profile?.collegeCode ||
      (
        typeof profile?.college === "string"
          ? profile.college
          : ""
      ) ||
      profile?.collegeName ||
      "";

    if (!collegeKey) {
      return null;
    }

    try {
      const directSnap = await getDoc(
        doc(
          db,
          "colleges",
          String(collegeKey)
        )
      );

      if (directSnap.exists()) {
        return {
          id: directSnap.id,
          ...directSnap.data(),
        };
      }
    } catch (error) {
      console.warn(
        "Direct college lookup failed:",
        error
      );
    }

    for (
      const field of [
        "collegeId",
        "collegeCode",
        "code",
        "name",
        "collegeName",
      ]
    ) {
      try {
        const snap = await getDocs(
          query(
            collection(
              db,
              "colleges"
            ),
            where(
              field,
              "==",
              collegeKey
            )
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
      clean(
        explicitScopedCollegeId
      ) ||
      clean(
        scopedCollegeId
      );

    return Boolean(
      allowedCollegeId &&
      clean(
        targetCollegeId
      ) === allowedCollegeId
    );
  };

  /* ============================================================
     FACULTY ACADEMIC SCOPE
  ============================================================ */

  const currentFacultyIdentifiers = () => {
    const authUid =
      getAuth().currentUser?.uid ||
      "";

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

      email: clean(
        loggedInUser?.email
      ).toLowerCase(),
    };
  };

  const mappingBelongsToCurrentFaculty = (
    mapping
  ) => {
    if (
      !mapping ||
      !isFacultyRole
    ) {
      return true;
    }

    const identifiers =
      currentFacultyIdentifiers();

    const mappingIds = unique([
      mapping.facultyId,
      mapping.userId,
      mapping.uid,
    ]);

    if (
      mappingIds.some((id) =>
        identifiers.ids.includes(
          String(id)
        )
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

  const fetchFacultyAcademicScope = async (
    targetCollegeId
  ) => {
    if (
      !isFacultyRole ||
      !targetCollegeId
    ) {
      return {
        departmentIds: [],
        branchIds: [],
      };
    }

    const snap = await getDocs(
      query(
        collection(
          db,
          "faculty_subject_mapping"
        ),
        where(
          "collegeId",
          "==",
          targetCollegeId
        )
      )
    );

    const mappings = snap.docs
      .map((item) => ({
        id: item.id,
        ...item.data(),
      }))
      .filter(
        (mapping) =>
          mapping.isActive !== false
      )
      .filter(
        mappingBelongsToCurrentFaculty
      );

    const departmentIds =
      new Set();

    const branchIds =
      new Set();

    mappings.forEach(
      (mapping) => {
        if (
          mapping.departmentId
        ) {
          departmentIds.add(
            String(
              mapping.departmentId
            )
          );
        }

        if (
          mapping.branchId
        ) {
          branchIds.add(
            String(
              mapping.branchId
            )
          );
        }
      }
    );

    return {
      departmentIds:
        Array.from(
          departmentIds
        ),

      branchIds:
        Array.from(
          branchIds
        ),
    };
  };

  const departmentInFacultyScope = (
    departmentId,
    explicitScope = facultyAcademicScope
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
    explicitScope = facultyAcademicScope
  ) => {
    if (!isFacultyRole) {
      return true;
    }

    return Boolean(
      branchId &&
      explicitScope.branchIds.includes(
        String(branchId)
      )
    );
  };

  const canAccessOutcome = (
    outcome,
    explicitCollegeScope = scopedCollegeId,
    explicitAcademicScope = facultyAcademicScope
  ) => {
    if (
      !canView ||
      !outcome
    ) {
      return false;
    }

    const targetCollegeId =
      clean(
        outcome.collegeId
      ) ||
      clean(
        explicitCollegeScope
      );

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
      !branchInFacultyScope(
        outcome.branchId,
        explicitAcademicScope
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
      setRoleScopeLoading(
        true
      );

      setScopeError("");

      if (isSuperAdmin) {
        const snap =
          await getDocs(
            collection(
              db,
              "colleges"
            )
          );

        const data =
          snap.docs
            .map((item) => ({
              id: item.id,
              ...item.data(),
            }))
            .sort(
              (a, b) =>
                getCollegeName(a)
                  .localeCompare(
                    getCollegeName(b)
                  )
            );

        setColleges(data);
        setScopedCollegeId("");

        setFacultyAcademicScope({
          departmentIds: [],
          branchIds: [],
        });

        await fetchProgramOutcomes(
          "",
          {
            departmentIds: [],
            branchIds: [],
          }
        );

        return;
      }

      const ownCollege =
        await resolveOwnCollege(
          loggedInUser
        );

      if (!ownCollege) {
        setScopeError(
          "No valid college is assigned to your ERP user account."
        );

        return;
      }

      const academicScope =
        await fetchFacultyAcademicScope(
          ownCollege.id
        );

      setColleges([
        ownCollege
      ]);

      setScopedCollegeId(
        ownCollege.id
      );

      setFacultyAcademicScope(
        academicScope
      );

      setForm({
        ...emptyForm,
        collegeId:
          ownCollege.id,
      });

      setFilterCollegeId(
        ownCollege.id
      );

      await Promise.all([
        fetchDepartments(
          ownCollege.id,
          academicScope,
          ownCollege.id
        ),

        fetchFilterDepartments(
          ownCollege.id,
          academicScope,
          ownCollege.id
        ),

        fetchProgramOutcomes(
          ownCollege.id,
          academicScope,
          ownCollege.id
        ),
      ]);

      if (
        isFacultyRole &&
        academicScope.branchIds.length === 0
      ) {
        setScopeError(
          "No active branch / subject mapping was found for the logged-in Faculty."
        );
      }
    } catch (error) {
      console.error(
        "Program Outcome role scope error:",
        error
      );

      setScopeError(
        error.message ||
          "Unable to prepare Program Outcome access."
      );
    } finally {
      setRoleScopeLoading(
        false
      );
    }
  };

  /* ============================================================
     FETCH COLLEGES
  ============================================================ */

  const fetchColleges = async () => {
    if (
      !canView ||
      !isSuperAdmin
    ) {
      return [];
    }

    try {
      const snap = await getDocs(
        collection(
          db,
          "colleges"
        )
      );

      const data =
        snap.docs
          .map((item) => ({
            id: item.id,
            ...item.data(),
          }))
          .sort(
            (a, b) =>
              getCollegeName(a)
                .localeCompare(
                  getCollegeName(b)
                )
          );

      setColleges(data);

      return data;
    } catch (error) {
      console.error(
        "College fetch error:",
        error
      );

      alert(
        "Failed to load colleges"
      );

      return [];
    }
  };

  /* ============================================================
     FETCH DEPARTMENTS
  ============================================================ */

  const fetchDepartments = async (
    collegeId,
    explicitAcademicScope = facultyAcademicScope,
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
        collection(
          db,
          "departments"
        ),
        where(
          "collegeId",
          "==",
          collegeId
        )
      );

      const snap =
        await getDocs(q);

      let data =
        snap.docs.map(
          (item) => ({
            id: item.id,
            ...item.data(),
          })
        );

      if (isFacultyRole) {
        data = data.filter(
          (department) =>
            departmentInFacultyScope(
              department.id,
              explicitAcademicScope
            )
        );
      }

      data.sort(
        (a, b) =>
          getDepartmentName(a)
            .localeCompare(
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

      alert(
        "Failed to load departments"
      );

      setDepartments([]);

      return [];
    }
  };

  /* ============================================================
     FETCH BRANCHES
  ============================================================ */

  const fetchBranches = async (
    departmentId,
    explicitAcademicScope = facultyAcademicScope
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
          explicitAcademicScope
        )
      ) {
        setBranches([]);
        return [];
      }

      const q = query(
        collection(
          db,
          "branches"
        ),
        where(
          "departmentId",
          "==",
          departmentId
        )
      );

      const snap =
        await getDocs(q);

      let data =
        snap.docs.map(
          (item) => ({
            id: item.id,
            ...item.data(),
          })
        );

      if (isFacultyRole) {
        data = data.filter(
          (branch) =>
            branchInFacultyScope(
              branch.id,
              explicitAcademicScope
            )
        );
      }

      data.sort(
        (a, b) =>
          getBranchName(a)
            .localeCompare(
              getBranchName(b)
            )
      );

      setBranches(data);

      return data;
    } catch (error) {
      console.error(
        "Branch fetch error:",
        error
      );

      alert(
        "Failed to load branches"
      );

      setBranches([]);

      return [];
    }
  };

  /* ============================================================
     FILTER MASTER DATA
  ============================================================ */

  const fetchFilterDepartments = async (
    collegeId,
    explicitAcademicScope = facultyAcademicScope,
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
        collection(
          db,
          "departments"
        ),
        where(
          "collegeId",
          "==",
          collegeId
        )
      );

      const snap =
        await getDocs(q);

      let data =
        snap.docs.map(
          (item) => ({
            id: item.id,
            ...item.data(),
          })
        );

      if (isFacultyRole) {
        data = data.filter(
          (department) =>
            departmentInFacultyScope(
              department.id,
              explicitAcademicScope
            )
        );
      }

      setFilterDepartments(
        data
      );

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
    explicitAcademicScope = facultyAcademicScope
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
          explicitAcademicScope
        )
      ) {
        setFilterBranches([]);
        return [];
      }

      const q = query(
        collection(
          db,
          "branches"
        ),
        where(
          "departmentId",
          "==",
          departmentId
        )
      );

      const snap =
        await getDocs(q);

      let data =
        snap.docs.map(
          (item) => ({
            id: item.id,
            ...item.data(),
          })
        );

      if (isFacultyRole) {
        data = data.filter(
          (branch) =>
            branchInFacultyScope(
              branch.id,
              explicitAcademicScope
            )
        );
      }

      setFilterBranches(
        data
      );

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

  /* ============================================================
     FETCH PROGRAM OUTCOMES
  ============================================================ */

  const fetchProgramOutcomes = async (
    explicitCollegeId =
      isSuperAdmin
        ? ""
        : scopedCollegeId,
    explicitAcademicScope = facultyAcademicScope,
    allowedCollegeOverride = ""
  ) => {
    if (!canView) {
      setProgramOutcomes([]);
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
            "program_outcomes"
          )
        );
      } else {
        if (!explicitCollegeId) {
          setProgramOutcomes([]);
          return [];
        }

        if (
          !canAccessCollege(
            explicitCollegeId,
            allowedCollegeOverride
          )
        ) {
          setProgramOutcomes([]);
          return [];
        }

        snap = await getDocs(
          query(
            collection(
              db,
              "program_outcomes"
            ),
            where(
              "collegeId",
              "==",
              explicitCollegeId
            )
          )
        );
      }

      let data =
        snap.docs.map(
          (item) => ({
            id: item.id,
            ...item.data(),
          })
        );

      if (isFacultyRole) {
        data = data.filter(
          (outcome) =>
            branchInFacultyScope(
              outcome.branchId,
              explicitAcademicScope
            )
        );
      }

      data.sort(
        (a, b) => {
          const typeCompare =
            String(
              a.outcomeType || ""
            ).localeCompare(
              String(
                b.outcomeType || ""
              )
            );

          if (
            typeCompare !== 0
          ) {
            return typeCompare;
          }

          const codeA =
            a.outcomeCode ||
            a.poCode ||
            a.psoCode ||
            a.peoCode ||
            "";

          const codeB =
            b.outcomeCode ||
            b.poCode ||
            b.psoCode ||
            b.peoCode ||
            "";

          return String(
            codeA
          ).localeCompare(
            String(codeB)
          );
        }
      );

      setProgramOutcomes(
        data
      );

      return data;
    } catch (error) {
      console.error(
        "Program outcome fetch error:",
        error
      );

      alert(
        "Failed to load program outcomes"
      );

      setProgramOutcomes([]);

      return [];
    } finally {
      setLoading(false);
    }
  };

  /* ============================================================
     FORM CHAIN
  ============================================================ */

  const handleCollegeChange = async (
    event
  ) => {
    if (!isSuperAdmin) {
      return;
    }

    const collegeId =
      event.target.value;

    setForm({
      ...form,
      collegeId,
      departmentId: "",
      branchId: "",
    });

    setDepartments([]);
    setBranches([]);

    await fetchDepartments(
      collegeId
    );
  };

  const handleDepartmentChange = async (
    event
  ) => {
    const departmentId =
      event.target.value;

    setForm({
      ...form,
      departmentId,
      branchId: "",
    });

    setBranches([]);

    await fetchBranches(
      departmentId
    );
  };

  /* ============================================================
     FILTER CHAIN
  ============================================================ */

  const handleFilterCollegeChange = async (
    event
  ) => {
    if (!isSuperAdmin) {
      return;
    }

    const collegeId =
      event.target.value;

    setFilterCollegeId(
      collegeId
    );

    setFilterDepartmentId("");
    setFilterBranchId("");

    setFilterDepartments([]);
    setFilterBranches([]);

    await fetchFilterDepartments(
      collegeId
    );
  };

  const handleFilterDepartmentChange = async (
    event
  ) => {
    const departmentId =
      event.target.value;

    setFilterDepartmentId(
      departmentId
    );

    setFilterBranchId("");

    setFilterBranches([]);

    await fetchFilterBranches(
      departmentId
    );
  };

  /* ============================================================
     FORM CHANGE
  ============================================================ */

  const handleChange = (
    event
  ) => {
    setForm({
      ...form,
      [event.target.name]:
        event.target.value,
    });
  };

  /* ============================================================
     VALIDATION
  ============================================================ */

  const validateForm = () => {
    if (!form.collegeId) {
      alert(
        "Please select college"
      );

      return false;
    }

    if (
      !canAccessCollege(
        form.collegeId
      )
    ) {
      alert(
        "You cannot manage Program Outcomes for another college."
      );

      return false;
    }

    if (!form.departmentId) {
      alert(
        "Please select department"
      );

      return false;
    }

    const selectedDepartment =
      departments.find(
        (department) =>
          department.id ===
          form.departmentId
      );

    if (!selectedDepartment) {
      alert(
        "The selected department is outside your permitted academic scope."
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
        "You cannot manage Program Outcomes for this department."
      );

      return false;
    }

    if (!form.branchId) {
      alert(
        "Please select branch"
      );

      return false;
    }

    const selectedBranch =
      branches.find(
        (branch) =>
          branch.id ===
          form.branchId
      );

    if (!selectedBranch) {
      alert(
        "The selected branch is outside your permitted academic scope."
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
        "You can manage Program Outcomes only for branches mapped to your Faculty account."
      );

      return false;
    }

    if (!form.outcomeType) {
      alert(
        "Please select outcome type"
      );

      return false;
    }

    if (
      !OUTCOME_TYPES.includes(
        form.outcomeType
      )
    ) {
      alert(
        "Invalid outcome type"
      );

      return false;
    }

    if (
      !form.outcomeCode.trim()
    ) {
      alert(
        "Please enter outcome code"
      );

      return false;
    }

    if (
      !form.outcomeTitle.trim()
    ) {
      alert(
        "Please enter outcome title"
      );

      return false;
    }

    if (
      !form.outcomeDescription.trim()
    ) {
      alert(
        "Please enter outcome description"
      );

      return false;
    }

    return true;
  };

  /* ============================================================
     DUPLICATE CHECK
  ============================================================ */

  const checkDuplicateOutcome = async () => {
    const q = query(
      collection(
        db,
        "program_outcomes"
      ),
      where(
        "branchId",
        "==",
        form.branchId
      ),
      where(
        "outcomeType",
        "==",
        form.outcomeType
      ),
      where(
        "outcomeCode",
        "==",
        form.outcomeCode
          .trim()
          .toUpperCase()
      )
    );

    const snap =
      await getDocs(q);

    const duplicate =
      snap.docs.find(
        (item) =>
          item.id !== editId
      );

    return Boolean(
      duplicate
    );
  };

  /* ============================================================
     PAYLOAD
  ============================================================ */

  const buildOutcomePayload = (
    oldRecord = null
  ) => {
    const college =
      colleges.find(
        (item) =>
          item.id ===
          form.collegeId
      );

    const department =
      departments.find(
        (item) =>
          item.id ===
          form.departmentId
      );

    const branch =
      branches.find(
        (item) =>
          item.id ===
          form.branchId
      );

    const finalCode =
      form.outcomeCode
        .trim()
        .toUpperCase();

    const finalTitle =
      form.outcomeTitle
        .trim();

    const finalDescription =
      form.outcomeDescription
        .trim();

    return {
      ...form,

      outcomeCode:
        finalCode,

      outcomeTitle:
        finalTitle,

      outcomeDescription:
        finalDescription,

      poCode:
        form.outcomeType === "PO"
          ? finalCode
          : "",

      psoCode:
        form.outcomeType === "PSO"
          ? finalCode
          : "",

      peoCode:
        form.outcomeType === "PEO"
          ? finalCode
          : "",

      poTitle:
        form.outcomeType === "PO"
          ? finalTitle
          : "",

      psoTitle:
        form.outcomeType === "PSO"
          ? finalTitle
          : "",

      peoTitle:
        form.outcomeType === "PEO"
          ? finalTitle
          : "",

      poDescription:
        form.outcomeType === "PO"
          ? finalDescription
          : "",

      psoDescription:
        form.outcomeType === "PSO"
          ? finalDescription
          : "",

      peoDescription:
        form.outcomeType === "PEO"
          ? finalDescription
          : "",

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
        await checkDuplicateOutcome();

      if (duplicate) {
        alert(
          "This outcome code already exists for selected branch"
        );

        return;
      }

      await addDoc(
        collection(
          db,
          "program_outcomes"
        ),
        {
          ...buildOutcomePayload(),

          createdAt:
            serverTimestamp(),
        }
      );

      alert(
        "Program outcome added successfully"
      );

      resetForm();

      await fetchProgramOutcomes();
    } catch (error) {
      console.error(
        "Program outcome add error:",
        error
      );

      alert(
        "Failed to add program outcome"
      );
    } finally {
      setSaving(false);
    }
  };

  /* ============================================================
     EDIT
  ============================================================ */

  const handleEdit = async (
    outcome
  ) => {
    if (!canEdit) {
      alert(
        "You do not have Edit permission."
      );

      return;
    }

    if (
      !outcome ||
      !canAccessOutcome(
        outcome
      )
    ) {
      alert(
        "You cannot edit this Program Outcome."
      );

      return;
    }

    setEditId(
      outcome.id
    );

    setForm({
      collegeId:
        outcome.collegeId ||
        "",

      departmentId:
        outcome.departmentId ||
        "",

      branchId:
        outcome.branchId ||
        "",

      outcomeType:
        outcome.outcomeType ||
        "PO",

      outcomeCode:
        outcome.outcomeCode ||
        outcome.poCode ||
        outcome.psoCode ||
        outcome.peoCode ||
        "",

      outcomeTitle:
        outcome.outcomeTitle ||
        outcome.poTitle ||
        outcome.psoTitle ||
        outcome.peoTitle ||
        "",

      outcomeDescription:
        outcome.outcomeDescription ||
        outcome.poDescription ||
        outcome.psoDescription ||
        outcome.peoDescription ||
        "",

      status:
        outcome.status ||
        "Active",
    });

    await fetchDepartments(
      outcome.collegeId
    );

    await fetchBranches(
      outcome.departmentId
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
      programOutcomes.find(
        (item) =>
          item.id === editId
      );

    if (
      !oldRecord ||
      !canAccessOutcome(
        oldRecord
      )
    ) {
      alert(
        "You cannot update this Program Outcome."
      );

      return;
    }

    if (!validateForm()) {
      return;
    }

    try {
      setSaving(true);

      const duplicate =
        await checkDuplicateOutcome();

      if (duplicate) {
        alert(
          "This outcome code already exists for selected branch"
        );

        return;
      }

      await updateDoc(
        doc(
          db,
          "program_outcomes",
          editId
        ),

        buildOutcomePayload(
          oldRecord
        )
      );

      alert(
        "Program outcome updated successfully"
      );

      resetForm();

      await fetchProgramOutcomes();
    } catch (error) {
      console.error(
        "Program outcome update error:",
        error
      );

      alert(
        "Failed to update program outcome"
      );
    } finally {
      setSaving(false);
    }
  };

  /* ============================================================
     DELETE
  ============================================================ */

  const handleDelete = async (
    outcome
  ) => {
    if (!canDelete) {
      alert(
        "You do not have Delete permission."
      );

      return;
    }

    if (
      !outcome ||
      !canAccessOutcome(
        outcome
      )
    ) {
      alert(
        "You cannot delete this Program Outcome."
      );

      return;
    }

    if (
      !window.confirm(
        "Delete this program outcome?"
      )
    ) {
      return;
    }

    try {
      setDeletingId(
        outcome.id
      );

      await deleteDoc(
        doc(
          db,
          "program_outcomes",
          outcome.id
        )
      );

      alert(
        "Program outcome deleted successfully"
      );

      if (
        editId === outcome.id
      ) {
        resetForm();
      }

      await fetchProgramOutcomes();
    } catch (error) {
      console.error(
        "Program outcome delete error:",
        error
      );

      alert(
        "Failed to delete program outcome"
      );
    } finally {
      setDeletingId("");
    }
  };

  /* ============================================================
     FILTERED DATA
  ============================================================ */

  const filteredProgramOutcomes =
    useMemo(() => {
      return programOutcomes.filter(
        (outcome) => {
          if (
            !canAccessOutcome(
              outcome
            )
          ) {
            return false;
          }

          const collegeMatch =
            filterCollegeId
              ? outcome.collegeId ===
                filterCollegeId
              : true;

          const departmentMatch =
            filterDepartmentId
              ? outcome.departmentId ===
                filterDepartmentId
              : true;

          const branchMatch =
            filterBranchId
              ? outcome.branchId ===
                filterBranchId
              : true;

          const typeMatch =
            filterOutcomeType
              ? outcome.outcomeType ===
                filterOutcomeType
              : true;

          const text = `
            ${outcome.collegeName || ""}
            ${outcome.departmentName || ""}
            ${outcome.branchName || ""}
            ${outcome.outcomeType || ""}
            ${outcome.outcomeCode || ""}
            ${outcome.outcomeTitle || ""}
            ${outcome.outcomeDescription || ""}
            ${outcome.poCode || ""}
            ${outcome.psoCode || ""}
            ${outcome.peoCode || ""}
            ${outcome.status || ""}
          `.toLowerCase();

          return (
            collegeMatch &&
            departmentMatch &&
            branchMatch &&
            typeMatch &&
            text.includes(
              searchText.toLowerCase()
            )
          );
        }
      );

      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [
      programOutcomes,
      filterCollegeId,
      filterDepartmentId,
      filterBranchId,
      filterOutcomeType,
      searchText,
      activeRole,
      scopedCollegeId,
      facultyAcademicScope,
    ]);

  /* ============================================================
     STATS
  ============================================================ */

  const stats = useMemo(() => {
    const total =
      filteredProgramOutcomes.length;

    const totalPO =
      filteredProgramOutcomes.filter(
        (item) =>
          item.outcomeType ===
          "PO"
      ).length;

    const totalPSO =
      filteredProgramOutcomes.filter(
        (item) =>
          item.outcomeType ===
          "PSO"
      ).length;

    const totalPEO =
      filteredProgramOutcomes.filter(
        (item) =>
          item.outcomeType ===
          "PEO"
      ).length;

    const active =
      filteredProgramOutcomes.filter(
        (item) =>
          item.status ===
          "Active"
      ).length;

    return {
      total,
      totalPO,
      totalPSO,
      totalPEO,
      active,
    };
  }, [
    filteredProgramOutcomes,
  ]);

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
              Loading Program Outcome Manager...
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
              Program Outcome Manager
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
    <div className="container-fluid program-outcome-page">
      <div className="page-header">
        <ol className="breadcrumb">
          <li className="breadcrumb-item">
            OBE Hub
          </li>

          <li className="breadcrumb-item active">
            Program Outcome Manager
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
                        ? "Edit Program Outcome"
                        : "Program Outcome Creation Manager"}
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
                        Mapped Department / Branch only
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

                            {colleges.map(
                              (college) => (
                                <option
                                  key={college.id}
                                  value={college.id}
                                >
                                  {getCollegeName(
                                    college
                                  )}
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
                          value={
                            form.departmentId
                          }
                          onChange={
                            handleDepartmentChange
                          }
                        >
                          <option value="">
                            Select Department
                          </option>

                          {departments.map(
                            (department) => (
                              <option
                                key={department.id}
                                value={department.id}
                              >
                                {getDepartmentName(
                                  department
                                )}
                              </option>
                            )
                          )}
                        </select>
                      </div>

                      <div className="col-12 col-md-3 mb-2">
                        <select
                          className="form-control defineDrop"
                          name="branchId"
                          required
                          value={
                            form.branchId
                          }
                          onChange={
                            handleChange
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
                                {getBranchName(
                                  branch
                                )}
                              </option>
                            )
                          )}
                        </select>
                      </div>

                      <div className="col-12 col-md-3 mb-2">
                        <select
                          className="form-control defineDrop"
                          name="outcomeType"
                          required
                          value={
                            form.outcomeType
                          }
                          onChange={
                            handleChange
                          }
                        >
                          {OUTCOME_TYPES.map(
                            (type, index) => (
                              <option
                                key={index}
                                value={type}
                              >
                                {type}
                              </option>
                            )
                          )}
                        </select>
                      </div>
                    </div>

                    <div className="row mb-3">
                      <div className="col-12 col-md-2 mb-2">
                        <input
                          className="form-control"
                          name="outcomeCode"
                          placeholder="Code"
                          required
                          value={
                            form.outcomeCode
                          }
                          onChange={
                            handleChange
                          }
                        />
                      </div>

                      <div className="col-12 col-md-4 mb-2">
                        <input
                          className="form-control"
                          name="outcomeTitle"
                          placeholder="Outcome Title"
                          required
                          value={
                            form.outcomeTitle
                          }
                          onChange={
                            handleChange
                          }
                        />
                      </div>

                      <div className="col-12 col-md-3 mb-2">
                        <select
                          className="form-control"
                          name="status"
                          value={
                            form.status
                          }
                          onChange={
                            handleChange
                          }
                        >
                          {OUTCOME_STATUS.map(
                            (
                              status,
                              index
                            ) => (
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
                        {(editId
                          ? canEdit
                          : canAdd) && (
                          <button
                            className="btn btn-primary w-100 defineButton"
                            disabled={
                              saving
                            }
                          >
                            {saving
                              ? "Saving..."
                              : editId
                                ? "Update Outcome"
                                : "Add Outcome"}
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="row mb-4">
                      <div className="col-12 col-md-9 mb-2">
                        <input
                          className="form-control"
                          name="outcomeDescription"
                          placeholder="Outcome Description"
                          required
                          value={
                            form.outcomeDescription
                          }
                          onChange={
                            handleChange
                          }
                        />
                      </div>

                      <div className="col-12 col-md-3 mb-2">
                        <button
                          type="button"
                          className="btn btn-secondary w-100"
                          onClick={
                            resetForm
                          }
                        >
                          {editId
                            ? "Cancel Edit"
                            : "Reset"}
                        </button>
                      </div>
                    </div>
                  </form>
                ) : (
                  <div className="alert alert-info">
                    {canEdit
                      ? "Use the Edit action from the table to modify an existing Program Outcome."
                      : "You have view-only access. Program Outcome creation and editing are disabled."}
                  </div>
                )}

                {/* =================================================
                    SUMMARY
                ================================================= */}

                <div className="row mb-3">
                  <div className="col-6 col-md-3 mb-2">
                    <div className="alert alert-info mb-0">
                      <b>
                        Total Outcomes:
                      </b>{" "}
                      {stats.total}
                    </div>
                  </div>

                  <div className="col-6 col-md-2 mb-2">
                    <div className="alert alert-success mb-0">
                      <b>PO:</b>{" "}
                      {stats.totalPO}
                    </div>
                  </div>

                  <div className="col-6 col-md-2 mb-2">
                    <div className="alert alert-primary mb-0">
                      <b>PSO:</b>{" "}
                      {stats.totalPSO}
                    </div>
                  </div>

                  <div className="col-6 col-md-2 mb-2">
                    <div className="alert alert-warning mb-0">
                      <b>PEO:</b>{" "}
                      {stats.totalPEO}
                    </div>
                  </div>

                  <div className="col-6 col-md-3 mb-2">
                    <div className="alert alert-success mb-0">
                      <b>Active:</b>{" "}
                      {stats.active}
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
                        value={
                          filterCollegeId
                        }
                        onChange={
                          handleFilterCollegeChange
                        }
                      >
                        <option value="">
                          All Colleges
                        </option>

                        {colleges.map(
                          (college) => (
                            <option
                              key={
                                college.id
                              }
                              value={
                                college.id
                              }
                            >
                              {getCollegeName(
                                college
                              )}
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
                      value={
                        filterDepartmentId
                      }
                      onChange={
                        handleFilterDepartmentChange
                      }
                    >
                      <option value="">
                        All Departments
                      </option>

                      {filterDepartments.map(
                        (department) => (
                          <option
                            key={
                              department.id
                            }
                            value={
                              department.id
                            }
                          >
                            {getDepartmentName(
                              department
                            )}
                          </option>
                        )
                      )}
                    </select>
                  </div>

                  <div className="col-12 col-md-2 mb-2">
                    <select
                      className="form-control defineDrop"
                      value={
                        filterBranchId
                      }
                      onChange={
                        (event) =>
                          setFilterBranchId(
                            event.target.value
                          )
                      }
                    >
                      <option value="">
                        All Branches
                      </option>

                      {filterBranches.map(
                        (branch) => (
                          <option
                            key={
                              branch.id
                            }
                            value={
                              branch.id
                            }
                          >
                            {getBranchName(
                              branch
                            )}
                          </option>
                        )
                      )}
                    </select>
                  </div>

                  <div className="col-12 col-md-2 mb-2">
                    <select
                      className="form-control defineDrop"
                      value={
                        filterOutcomeType
                      }
                      onChange={
                        (event) =>
                          setFilterOutcomeType(
                            event.target.value
                          )
                      }
                    >
                      <option value="">
                        All Types
                      </option>

                      {OUTCOME_TYPES.map(
                        (type, index) => (
                          <option
                            key={index}
                            value={type}
                          >
                            {type}
                          </option>
                        )
                      )}
                    </select>
                  </div>

                  <div className="col-12 col-md-3 mb-2">
                    <input
                      className="form-control"
                      placeholder="Search PO, PSO, PEO"
                      value={
                        searchText
                      }
                      onChange={
                        (event) =>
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
                        fetchProgramOutcomes()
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
                    Loading program outcomes...
                  </div>
                ) : (
                  <div className="table-responsive">
                    <table className="table table-bordered table-hover program-outcome-table">
                      <thead>
                        <tr>
                          <th>College</th>
                          <th>Department</th>
                          <th>Branch</th>
                          <th>Type</th>
                          <th>Code</th>
                          <th>Title</th>
                          <th>Description</th>
                          <th>Status</th>
                          <th>Action</th>
                        </tr>
                      </thead>

                      <tbody>
                        {filteredProgramOutcomes.length === 0 ? (
                          <tr>
                            <td
                              colSpan="9"
                              className="text-center"
                            >
                              No program outcome record found
                            </td>
                          </tr>
                        ) : (
                          filteredProgramOutcomes.map(
                            (outcome) => (
                              <tr
                                key={
                                  outcome.id
                                }
                              >
                                <td>
                                  {
                                    outcome.collegeName
                                  }
                                </td>

                                <td>
                                  {
                                    outcome.departmentName
                                  }
                                </td>

                                <td>
                                  {
                                    outcome.branchName
                                  }
                                </td>

                                <td>
                                  {
                                    outcome.outcomeType
                                  }
                                </td>

                                <td>
                                  {
                                    outcome.outcomeCode ||
                                    outcome.poCode ||
                                    outcome.psoCode ||
                                    outcome.peoCode
                                  }
                                </td>

                                <td>
                                  {
                                    outcome.outcomeTitle ||
                                    outcome.poTitle ||
                                    outcome.psoTitle ||
                                    outcome.peoTitle
                                  }
                                </td>

                                <td>
                                  {
                                    outcome.outcomeDescription ||
                                    outcome.poDescription ||
                                    outcome.psoDescription ||
                                    outcome.peoDescription
                                  }
                                </td>

                                <td>
                                  {
                                    outcome.status
                                  }
                                </td>

                                <td>
                                  <div className="d-flex flex-wrap program-outcome-actions">
                                    {canEdit && (
                                      <button
                                        type="button"
                                        className="btn btn-sm btn-warning mr-2 mb-1"
                                        onClick={() =>
                                          handleEdit(
                                            outcome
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
                                          outcome.id
                                        }
                                        onClick={() =>
                                          handleDelete(
                                            outcome
                                          )
                                        }
                                      >
                                        {deletingId ===
                                        outcome.id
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
        .program-outcome-page .table-responsive {
          overflow-x: auto;
          -webkit-overflow-scrolling: touch;
        }

        .program-outcome-page .program-outcome-table {
          min-width: 1100px;
        }

        .program-outcome-page .program-outcome-actions {
          min-width: 110px;
        }

        @media (max-width: 767px) {
          .program-outcome-page .row > [class*="col-"] {
            margin-bottom: 10px;
          }

          .program-outcome-page .form-control,
          .program-outcome-page .btn {
            min-width: 0;
          }

          .program-outcome-page .btn {
            white-space: normal;
          }

          .program-outcome-page .card-body {
            overflow-wrap: anywhere;
          }

          .program-outcome-page .text-right {
            text-align: left !important;
          }
        }
      `}</style>
    </div>
  );
};

export default ProgramOutcomeManager;
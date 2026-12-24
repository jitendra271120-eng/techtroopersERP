import React, { useEffect, useMemo, useState } from "react";

import {
  collection,
  getDocs,
  getDoc,
  query,
  where,
  doc,
  addDoc,
  updateDoc,
  deleteDoc,
  serverTimestamp,
} from "firebase/firestore";

import { onAuthStateChanged } from "firebase/auth";

import { auth, db } from "../firebase/firebase";
import { uid } from "../Login/AuthUser";

import { usePagePermissions } from "../hooks/usePagePermissions";


/* ============================================================
   HELPERS
============================================================ */

const normalizeRole = (value) => {
  return String(value || "")
    .trim()
    .toLowerCase()
    .replace(/[\s_-]/g, "");
};

const closeButtonStyle = {
  border: "none",
  background: "transparent",
  color: "inherit",
  fontSize: "28px",
  fontWeight: "700",
  lineHeight: "1",
  padding: "0 4px",
  cursor: "pointer",
};

const modalOverlayStyle = {
  position: "fixed",
  inset: 0,
  zIndex: 1055,
  background: "rgba(0,0,0,.55)",
  padding: "12px",
  overflow: "hidden",
};

const modalDialogStyle = {
  width: "100%",
  maxWidth: "1140px",
  height: "calc(100vh - 24px)",
  maxHeight: "calc(100dvh - 24px)",
  margin: "0 auto",
  display: "flex",
};

const modalContentStyle = {
  width: "100%",
  height: "100%",
  maxHeight: "100%",
  display: "flex",
  flexDirection: "column",
  overflow: "hidden",
};

const modalHeaderStyle = {
  flex: "0 0 auto",
};

const modalBodyStyle = {
  flex: "1 1 auto",
  minHeight: 0,
  overflowY: "auto",
  overflowX: "hidden",
  WebkitOverflowScrolling: "touch",
};

const modalFooterStyle = {
  flex: "0 0 auto",
  background: "#fff",
  position: "sticky",
  bottom: 0,
  zIndex: 3,
  paddingBottom: "max(12px, env(safe-area-inset-bottom))",
};


/* ============================================================
   COMPONENT
============================================================ */

export const StudentJobs = () => {
  /* ============================================================
     PAGE PERMISSIONS

     IMPORTANT:
     Permissions are based on the role currently selected
     in the top ERP role switcher.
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
    canApprove,
    canReject,
  } = usePagePermissions();

  const isSuperAdmin =
    normalizeRole(activeRole) === "superadmin";

  const isStudent =
    normalizeRole(activeRole) === "student";


  /* ============================================================
     CURRENT ERP USER / COLLEGE SCOPE
  ============================================================ */

  const [currentERPUser, setCurrentERPUser] = useState(null);
  const [currentUserLoading, setCurrentUserLoading] = useState(true);
  const [scopeError, setScopeError] = useState("");

  const currentUserCollegeId =
    currentERPUser?.collegeId ||
    currentERPUser?.college ||
    "";

  const studentProfile =
    isStudent ? currentERPUser : null;


  /* ============================================================
     EMPTY OPPORTUNITY
  ============================================================ */

  const getEmptyJob = () => ({
    collegeId:
      !isSuperAdmin && currentUserCollegeId
        ? currentUserCollegeId
        : "",

    collegeName:
      !isSuperAdmin
        ? (
            currentERPUser?.collegeName ||
            colleges.find(
              (college) =>
                college.id === currentUserCollegeId
            )?.name ||
            ""
          )
        : "",

    departmentId: "",
    departmentName: "",
    branchId: "",
    branchName: "",

    opportunityType: "job",
    title: "",
    companyName: "",
    companyWebsite: "",
    location: "",
    workMode: "onsite",
    jobType: "full_time",

    eligibility: "",
    skillsRequired: "",
    packageOrStipend: "",
    duration: "",
    seats: "",
    lastDate: "",
    interviewDate: "",

    description: "",
    applyLink: "",
    contactPerson: "",
    contactEmail: "",
    contactMobile: "",

    status: "active",
    priority: "normal",

    postedBy:
      auth.currentUser?.uid ||
      uid ||
      "",

    applicants: [],
    createdAt: null,
    updatedAt: null,
  });


  /* ============================================================
     MASTER DATA
  ============================================================ */

  const [colleges, setColleges] = useState([]);

  const [
    filterDepartments,
    setFilterDepartments,
  ] = useState([]);

  const [
    filterBranches,
    setFilterBranches,
  ] = useState([]);

  const [
    formDepartments,
    setFormDepartments,
  ] = useState([]);

  const [
    formBranches,
    setFormBranches,
  ] = useState([]);


  /* ============================================================
     OPPORTUNITIES
  ============================================================ */

  const [jobs, setJobs] = useState([]);

  const [form, setForm] = useState({
    collegeId: "",
    collegeName: "",
    departmentId: "",
    departmentName: "",
    branchId: "",
    branchName: "",
    opportunityType: "job",
    title: "",
    companyName: "",
    companyWebsite: "",
    location: "",
    workMode: "onsite",
    jobType: "full_time",
    eligibility: "",
    skillsRequired: "",
    packageOrStipend: "",
    duration: "",
    seats: "",
    lastDate: "",
    interviewDate: "",
    description: "",
    applyLink: "",
    contactPerson: "",
    contactEmail: "",
    contactMobile: "",
    status: "active",
    priority: "normal",
    postedBy: uid || "",
    applicants: [],
    createdAt: null,
    updatedAt: null,
  });

  const [editId, setEditId] = useState(null);

  const [showModal, setShowModal] = useState(false);
  const [viewJob, setViewJob] = useState(null);

  const [loading, setLoading] = useState(false);
  const [pageLoading, setPageLoading] = useState(false);


  /* ============================================================
     FILTERS
  ============================================================ */

  const [filters, setFilters] = useState({
    collegeId: "",
    departmentId: "",
    branchId: "",
    opportunityType: "",
    status: "",
    workMode: "",
    search: "",
  });


  /* ============================================================
     LOAD CURRENT ERP USER
  ============================================================ */

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(
      auth,
      async (firebaseUser) => {
        setCurrentUserLoading(true);
        setScopeError("");

        if (!firebaseUser) {
          setCurrentERPUser(null);
          setCurrentUserLoading(false);
          return;
        }

        try {
          let userData = null;

          /* First: users/{uid} */
          const directSnapshot = await getDoc(
            doc(
              db,
              "users",
              firebaseUser.uid
            )
          );

          if (directSnapshot.exists()) {
            userData = {
              id: directSnapshot.id,
              ...directSnapshot.data(),
            };
          }

          /* Fallback: search by email */
          if (
            !userData &&
            firebaseUser.email
          ) {
            const userQuery = query(
              collection(db, "users"),
              where(
                "email",
                "==",
                firebaseUser.email
              )
            );

            const userSnapshot =
              await getDocs(userQuery);

            if (!userSnapshot.empty) {
              userData = {
                id: userSnapshot.docs[0].id,
                ...userSnapshot.docs[0].data(),
              };
            }
          }

          setCurrentERPUser(userData);
        } catch (error) {
          console.error(
            "Current ERP user:",
            error
          );

          setCurrentERPUser(null);

          setScopeError(
            "Unable to determine the logged-in user's ERP profile."
          );
        } finally {
          setCurrentUserLoading(false);
        }
      }
    );

    return () => unsubscribe();
  }, []);


  /* ============================================================
     ACTIVE ROLE / COLLEGE SCOPE
  ============================================================ */

  useEffect(() => {
    if (currentUserLoading) {
      return;
    }

    /* Super Admin starts with all colleges */
    if (isSuperAdmin) {
      setScopeError("");

      setFilters((previous) => ({
        ...previous,
        collegeId: "",
        departmentId: "",
        branchId: "",
      }));

      setFilterDepartments([]);
      setFilterBranches([]);

      return;
    }

    /* Every other active role is locked to user's college */
    if (!currentUserCollegeId) {
      setFilters((previous) => ({
        ...previous,
        collegeId: "",
        departmentId: "",
        branchId: "",
      }));

      setFilterDepartments([]);
      setFilterBranches([]);

      setScopeError(
        "No college is assigned to your ERP user account."
      );

      return;
    }

    setScopeError("");

    setFilters((previous) => ({
      ...previous,
      collegeId: currentUserCollegeId,
      departmentId: "",
      branchId: "",
    }));

    setFilterBranches([]);

    fetchDepartments(
      currentUserCollegeId,
      "filter"
    );
  }, [
    activeRole,
    isSuperAdmin,
    currentUserCollegeId,
    currentUserLoading,
  ]);


  /* ============================================================
     INITIAL / ROLE BASED DATA LOAD
  ============================================================ */

  useEffect(() => {
    if (
      permissionLoading ||
      currentUserLoading
    ) {
      return;
    }

    if (!canView) {
      setJobs([]);
      return;
    }

    if (
      !isSuperAdmin &&
      !currentUserCollegeId
    ) {
      setJobs([]);
      setColleges([]);
      return;
    }

    loadPageData();
  }, [
    permissionLoading,
    currentUserLoading,
    canView,
    activeRole,
    isSuperAdmin,
    currentUserCollegeId,
  ]);


  /* ============================================================
     CLOSE ACTION MODALS IF PERMISSION CHANGES
  ============================================================ */

  useEffect(() => {
    if (
      showModal &&
      editId &&
      !canEdit
    ) {
      setShowModal(false);
      setEditId(null);
    }

    if (
      showModal &&
      !editId &&
      !canAdd
    ) {
      setShowModal(false);
    }

    if (
      isStudent &&
      showModal
    ) {
      setShowModal(false);
      setEditId(null);
    }
  }, [
    activeRole,
    canAdd,
    canEdit,
    editId,
    isStudent,
    showModal,
  ]);


  /* ============================================================
     LOAD PAGE DATA
  ============================================================ */

  const loadPageData = async () => {
    try {
      setPageLoading(true);

      await Promise.all([
        fetchColleges(),
        fetchJobs(),
      ]);
    } catch (error) {
      console.error(
        "StudentJobs load error:",
        error
      );
    } finally {
      setPageLoading(false);
    }
  };


  /* ============================================================
     FETCH COLLEGES

     Super Admin:
     All colleges

     Other active roles:
     Own college only
  ============================================================ */

  const fetchColleges = async () => {
    try {
      if (isSuperAdmin) {
        const snap = await getDocs(
          collection(db, "colleges")
        );

        const data = snap.docs.map(
          (document) => ({
            id: document.id,
            ...document.data(),
          })
        );

        data.sort((a, b) =>
          String(a.name || "").localeCompare(
            String(b.name || "")
          )
        );

        setColleges(data);
        return data;
      }

      if (!currentUserCollegeId) {
        setColleges([]);
        return [];
      }

      const collegeSnapshot = await getDoc(
        doc(
          db,
          "colleges",
          currentUserCollegeId
        )
      );

      if (collegeSnapshot.exists()) {
        const data = [
          {
            id: collegeSnapshot.id,
            ...collegeSnapshot.data(),
          },
        ];

        setColleges(data);
        return data;
      }

      /* Fallback for older/custom college references */
      const allSnapshot = await getDocs(
        collection(db, "colleges")
      );

      const match = allSnapshot.docs
        .map((document) => ({
          id: document.id,
          ...document.data(),
        }))
        .find(
          (college) =>
            college.id ===
              currentUserCollegeId ||
            college.code ===
              currentUserCollegeId ||
            college.collegeId ===
              currentUserCollegeId
        );

      const data = match ? [match] : [];

      setColleges(data);

      return data;
    } catch (error) {
      console.error(
        "College loading:",
        error
      );

      setColleges([]);
      return [];
    }
  };


  /* ============================================================
     FETCH DEPARTMENTS
  ============================================================ */

  const fetchDepartments = async (
    collegeId,
    target = "filter"
  ) => {
    try {
      if (!collegeId) {
        if (target === "form") {
          setFormDepartments([]);
        } else {
          setFilterDepartments([]);
        }

        return [];
      }

      if (
        !isSuperAdmin &&
        collegeId !== currentUserCollegeId
      ) {
        if (target === "form") {
          setFormDepartments([]);
        } else {
          setFilterDepartments([]);
        }

        return [];
      }

      const departmentQuery = query(
        collection(db, "departments"),
        where(
          "collegeId",
          "==",
          collegeId
        ),
        where(
          "status",
          "==",
          "active"
        )
      );

      const snap =
        await getDocs(departmentQuery);

      const data = snap.docs.map(
        (document) => ({
          id: document.id,
          ...document.data(),
        })
      );

      data.sort((a, b) =>
        String(a.name || "").localeCompare(
          String(b.name || "")
        )
      );

      if (target === "form") {
        setFormDepartments(data);
      } else {
        setFilterDepartments(data);
      }

      return data;
    } catch (error) {
      console.error(
        "Department Error:",
        error
      );

      if (target === "form") {
        setFormDepartments([]);
      } else {
        setFilterDepartments([]);
      }

      return [];
    }
  };


  /* ============================================================
     FETCH BRANCHES
  ============================================================ */

  const fetchBranches = async (
    departmentId,
    target = "filter"
  ) => {
    try {
      if (!departmentId) {
        if (target === "form") {
          setFormBranches([]);
        } else {
          setFilterBranches([]);
        }

        return [];
      }

      const branchQuery = query(
        collection(db, "branches"),
        where(
          "departmentId",
          "==",
          departmentId
        )
      );

      const snap =
        await getDocs(branchQuery);

      let data = snap.docs.map(
        (document) => ({
          id: document.id,
          ...document.data(),
        })
      );

      /*
       * Extra college protection for
       * non-superAdmin users.
       */
      if (
        !isSuperAdmin &&
        currentUserCollegeId
      ) {
        data = data.filter(
          (branch) =>
            !branch.collegeId ||
            branch.collegeId ===
              currentUserCollegeId
        );
      }

      data.sort((a, b) =>
        String(a.name || "").localeCompare(
          String(b.name || "")
        )
      );

      if (target === "form") {
        setFormBranches(data);
      } else {
        setFilterBranches(data);
      }

      return data;
    } catch (error) {
      console.error(
        "Branch Error:",
        error
      );

      if (target === "form") {
        setFormBranches([]);
      } else {
        setFilterBranches([]);
      }

      return [];
    }
  };


  /* ============================================================
     FETCH OPPORTUNITIES

     Super Admin:
     all opportunities

     Other active roles:
     own college opportunities only
  ============================================================ */

  const fetchJobs = async () => {
    if (!canView) {
      setJobs([]);
      return [];
    }

    try {
      let snapshot;

      if (isSuperAdmin) {
        snapshot = await getDocs(
          collection(db, "studentJobs")
        );
      } else {
        if (!currentUserCollegeId) {
          setJobs([]);
          return [];
        }

        const jobQuery = query(
          collection(db, "studentJobs"),
          where(
            "collegeId",
            "==",
            currentUserCollegeId
          )
        );

        snapshot =
          await getDocs(jobQuery);
      }

      const data = snapshot.docs.map(
        (document) => ({
          id: document.id,
          ...document.data(),
        })
      );

      setJobs(data);

      return data;
    } catch (error) {
      console.error(
        "Opportunity loading:",
        error
      );

      setJobs([]);
      return [];
    }
  };


  /* ============================================================
     LOOKUP HELPERS
  ============================================================ */

  const getCollegeName = (collegeId) => {
    if (!collegeId) {
      return "";
    }

    return (
      colleges.find(
        (college) =>
          college.id === collegeId
      )?.name ||
      (
        collegeId ===
          currentUserCollegeId
          ? currentERPUser?.collegeName
          : ""
      ) ||
      ""
    );
  };


  /* ============================================================
     COLLEGE ACCESS CHECK
  ============================================================ */

  const canAccessCollege = (
    collegeId
  ) => {
    if (isSuperAdmin) {
      return true;
    }

    return (
      Boolean(currentUserCollegeId) &&
      collegeId === currentUserCollegeId
    );
  };

  const canAccessJob = (job) => {
    if (!job) {
      return false;
    }

    return canAccessCollege(
      job.collegeId
    );
  };


  /* ============================================================
     MAIN FILTER CHANGE
  ============================================================ */

  const handleMainFilterChange =
    async (event) => {
      const {
        name,
        value,
      } = event.target;

      /* ================= COLLEGE ================= */

      if (name === "collegeId") {
        if (!isSuperAdmin) {
          return;
        }

        setFilters((previous) => ({
          ...previous,
          collegeId: value,
          departmentId: "",
          branchId: "",
        }));

        setFilterDepartments([]);
        setFilterBranches([]);

        if (value) {
          await fetchDepartments(
            value,
            "filter"
          );
        }

        return;
      }

      /* ================= DEPARTMENT ================= */

      if (name === "departmentId") {
        setFilters((previous) => ({
          ...previous,
          departmentId: value,
          branchId: "",
        }));

        setFilterBranches([]);

        if (value) {
          await fetchBranches(
            value,
            "filter"
          );
        }

        return;
      }

      setFilters((previous) => ({
        ...previous,
        [name]: value,
      }));
    };


  /* ============================================================
     FORM CHANGE
  ============================================================ */

  const handleFormChange =
    async (event) => {
      const {
        name,
        value,
      } = event.target;

      /* ================= COLLEGE ================= */

      if (name === "collegeId") {
        if (!isSuperAdmin) {
          return;
        }

        const college = colleges.find(
          (item) =>
            item.id === value
        );

        setForm((previous) => ({
          ...previous,
          collegeId: value,
          collegeName:
            college?.name || "",
          departmentId: "",
          departmentName: "",
          branchId: "",
          branchName: "",
        }));

        setFormDepartments([]);
        setFormBranches([]);

        if (value) {
          await fetchDepartments(
            value,
            "form"
          );
        }

        return;
      }

      /* ================= DEPARTMENT ================= */

      if (name === "departmentId") {
        const department =
          formDepartments.find(
            (item) =>
              item.id === value
          );

        setForm((previous) => ({
          ...previous,
          departmentId: value,
          departmentName:
            department?.name || "",
          branchId: "",
          branchName: "",
        }));

        setFormBranches([]);

        if (value) {
          await fetchBranches(
            value,
            "form"
          );
        }

        return;
      }

      /* ================= BRANCH ================= */

      if (name === "branchId") {
        const branch =
          formBranches.find(
            (item) =>
              item.id === value
          );

        setForm((previous) => ({
          ...previous,
          branchId: value,
          branchName:
            branch?.name || "",
        }));

        return;
      }

      setForm((previous) => ({
        ...previous,
        [name]: value,
      }));
    };


  /* ============================================================
     FILTERED OPPORTUNITIES
  ============================================================ */

  const filteredJobs = useMemo(() => {
    const text =
      filters.search
        .toLowerCase()
        .trim();

    return jobs
      .filter((job) => {
        /*
         * Non-superAdmin safety:
         * never show another college.
         */
        const collegeScope =
          isSuperAdmin ||
          (
            currentUserCollegeId &&
            job.collegeId ===
              currentUserCollegeId
          );

        /*
         * Student keeps original behavior:
         * opportunities from own college.
         */
        const studentCollegeFilter =
          isStudent
            ? job.collegeId ===
              studentProfile?.collegeId
            : true;

        const adminFilters =
          isStudent
            ? true
            : (
                (
                  !filters.collegeId ||
                  job.collegeId ===
                    filters.collegeId
                ) &&
                (
                  !filters.departmentId ||
                  job.departmentId ===
                    filters.departmentId
                ) &&
                (
                  !filters.branchId ||
                  job.branchId ===
                    filters.branchId
                )
              );

        const otherFilters =
          (
            !filters.opportunityType ||
            job.opportunityType ===
              filters.opportunityType
          ) &&
          (
            !filters.status ||
            job.status ===
              filters.status
          ) &&
          (
            !filters.workMode ||
            job.workMode ===
              filters.workMode
          );

        const searchMatch =
          !text
            ? true
            : [
                job.title,
                job.companyName,
                job.collegeName,
                job.departmentName,
                job.branchName,
                job.location,
                job.skillsRequired,
                job.packageOrStipend,
                job.opportunityType,
                job.status,
              ]
                .filter(Boolean)
                .join(" ")
                .toLowerCase()
                .includes(text);

        return (
          collegeScope &&
          studentCollegeFilter &&
          adminFilters &&
          otherFilters &&
          searchMatch
        );
      })
      .sort((a, b) =>
        String(
          a.title || ""
        ).localeCompare(
          String(
            b.title || ""
          )
        )
      );
  }, [
    jobs,
    filters,
    isSuperAdmin,
    isStudent,
    currentUserCollegeId,
    studentProfile,
  ]);


  /* ============================================================
     CLEAR FILTERS
  ============================================================ */

  const clearFilters = async () => {
    const collegeId =
      isSuperAdmin
        ? ""
        : currentUserCollegeId;

    setFilters({
      collegeId,
      departmentId: "",
      branchId: "",
      opportunityType: "",
      status: "",
      workMode: "",
      search: "",
    });

    setFilterDepartments([]);
    setFilterBranches([]);

    if (
      !isSuperAdmin &&
      collegeId
    ) {
      await fetchDepartments(
        collegeId,
        "filter"
      );
    }
  };


  /* ============================================================
     OPEN ADD MODAL
  ============================================================ */

  const openAddModal = async () => {
    if (!canAdd) {
      alert(
        "You do not have Add permission."
      );
      return;
    }

    if (isStudent) {
      alert(
        "Students cannot post opportunities."
      );
      return;
    }

    if (
      !isSuperAdmin &&
      !currentUserCollegeId
    ) {
      alert(
        "No college is assigned to your ERP account."
      );
      return;
    }

    const empty = getEmptyJob();

    setEditId(null);
    setForm(empty);

    setFormDepartments([]);
    setFormBranches([]);

    if (
      empty.collegeId
    ) {
      await fetchDepartments(
        empty.collegeId,
        "form"
      );
    }

    setShowModal(true);
  };


  /* ============================================================
     OPEN EDIT MODAL
  ============================================================ */

  const openEditModal =
    async (job) => {
      if (!canEdit) {
        alert(
          "You do not have Edit permission."
        );
        return;
      }

      if (isStudent) {
        return;
      }

      if (!canAccessJob(job)) {
        alert(
          "You cannot edit an opportunity from another college."
        );
        return;
      }

      setEditId(job.id);

      setFormDepartments([]);
      setFormBranches([]);

      if (job.collegeId) {
        await fetchDepartments(
          job.collegeId,
          "form"
        );
      }

      if (job.departmentId) {
        await fetchBranches(
          job.departmentId,
          "form"
        );
      }

      setForm({
        ...getEmptyJob(),
        ...job,

        /*
         * College is forced for non-superAdmin.
         */
        collegeId:
          isSuperAdmin
            ? job.collegeId || ""
            : currentUserCollegeId,

        collegeName:
          isSuperAdmin
            ? job.collegeName || ""
            : (
                getCollegeName(
                  currentUserCollegeId
                ) ||
                currentERPUser?.collegeName ||
                ""
              ),
      });

      setShowModal(true);
    };


  /* ============================================================
     SAVE / UPDATE OPPORTUNITY
  ============================================================ */

  const saveJob = async (event) => {
    event.preventDefault();

    const editing =
      Boolean(editId);

    if (
      editing &&
      !canEdit
    ) {
      alert(
        "You do not have Edit permission."
      );
      return;
    }

    if (
      !editing &&
      !canAdd
    ) {
      alert(
        "You do not have Add permission."
      );
      return;
    }

    if (isStudent) {
      alert(
        "Students cannot create or edit opportunities."
      );
      return;
    }

    const effectiveCollegeId =
      isSuperAdmin
        ? form.collegeId
        : currentUserCollegeId;

    if (
      !effectiveCollegeId ||
      !form.title.trim() ||
      !form.companyName.trim() ||
      !form.opportunityType ||
      !form.lastDate
    ) {
      alert(
        "College, title, company/organization, type and last date are required."
      );
      return;
    }

    if (
      !canAccessCollege(
        effectiveCollegeId
      )
    ) {
      alert(
        "You cannot manage opportunities for another college."
      );
      return;
    }

    /*
     * Validate selected department.
     */
    if (form.departmentId) {
      const department =
        formDepartments.find(
          (item) =>
            item.id ===
            form.departmentId
        );

      if (
        !department ||
        department.collegeId !==
          effectiveCollegeId
      ) {
        alert(
          "Invalid department selected."
        );
        return;
      }
    }

    /*
     * Validate selected branch.
     */
    if (form.branchId) {
      const branch =
        formBranches.find(
          (item) =>
            item.id ===
            form.branchId
        );

      if (!branch) {
        alert(
          "Invalid branch selected."
        );
        return;
      }

      if (
        form.departmentId &&
        branch.departmentId &&
        branch.departmentId !==
          form.departmentId
      ) {
        alert(
          "Selected branch does not belong to the selected department."
        );
        return;
      }

      if (
        !isSuperAdmin &&
        branch.collegeId &&
        branch.collegeId !==
          currentUserCollegeId
      ) {
        alert(
          "Selected branch belongs to another college."
        );
        return;
      }
    }

    try {
      setLoading(true);

      const collegeName =
        isSuperAdmin
          ? (
              colleges.find(
                (college) =>
                  college.id ===
                  effectiveCollegeId
              )?.name ||
              form.collegeName ||
              ""
            )
          : (
              getCollegeName(
                currentUserCollegeId
              ) ||
              currentERPUser?.collegeName ||
              ""
            );

      const payload = {
        ...form,

        collegeId:
          effectiveCollegeId,

        collegeName,

        seats:
          Number(
            form.seats || 0
          ),

        postedBy:
          form.postedBy ||
          auth.currentUser?.uid ||
          uid ||
          "",

        updatedAt:
          serverTimestamp(),
      };

      if (editing) {
        await updateDoc(
          doc(
            db,
            "studentJobs",
            editId
          ),
          payload
        );

        alert(
          "Opportunity updated successfully ✅"
        );
      } else {
        await addDoc(
          collection(
            db,
            "studentJobs"
          ),
          {
            ...payload,
            applicants: [],
            createdAt:
              serverTimestamp(),
          }
        );

        alert(
          "Opportunity posted successfully ✅"
        );
      }

      setShowModal(false);
      setEditId(null);
      setForm(getEmptyJob());

      await fetchJobs();
    } catch (error) {
      console.error(
        "Save opportunity:",
        error
      );

      alert(
        error.message ||
        "Unable to save opportunity."
      );
    } finally {
      setLoading(false);
    }
  };


  /* ============================================================
     DELETE OPPORTUNITY
  ============================================================ */

  const deleteJob = async (job) => {
    if (!canDelete) {
      alert(
        "You do not have Delete permission."
      );
      return;
    }

    if (isStudent) {
      return;
    }

    if (!canAccessJob(job)) {
      alert(
        "You cannot delete an opportunity from another college."
      );
      return;
    }

    if (
      !window.confirm(
        "Are you sure you want to delete this opportunity?"
      )
    ) {
      return;
    }

    try {
      await deleteDoc(
        doc(
          db,
          "studentJobs",
          job.id
        )
      );

      await fetchJobs();

      alert(
        "Opportunity deleted successfully."
      );
    } catch (error) {
      console.error(
        "Delete opportunity:",
        error
      );

      alert(
        error.message ||
        "Unable to delete opportunity."
      );
    }
  };


  /* ============================================================
     APPLY FOR OPPORTUNITY

     This is a student self-service action.
     It requires:
     - active student role
     - page View permission
     - own college opportunity
  ============================================================ */

  const applyForJob = async (job) => {
    if (!canView) {
      alert(
        "You do not have access to this page."
      );
      return;
    }

    if (!isStudent) {
      alert(
        "Only students can apply."
      );
      return;
    }

    if (!studentProfile) {
      alert(
        "Student profile not found."
      );
      return;
    }

    if (
      !currentUserCollegeId ||
      job.collegeId !==
        currentUserCollegeId
    ) {
      alert(
        "You cannot apply for an opportunity from another college."
      );
      return;
    }

    const existingApplicants =
      Array.isArray(
        job.applicants
      )
        ? job.applicants
        : [];

    const alreadyApplied =
      existingApplicants.some(
        (applicant) =>
          applicant.studentId ===
          studentProfile.id
      );

    if (alreadyApplied) {
      alert(
        "You already applied for this opportunity."
      );
      return;
    }

    try {
      setLoading(true);

      const applicant = {
        studentId:
          studentProfile.id,

        uid:
          studentProfile.uid ||
          auth.currentUser?.uid ||
          uid ||
          "",

        name:
          studentProfile.name || "",

        rollNumber:
          studentProfile.rollNumber ||
          "",

        registrationCode:
          studentProfile.registrationCode ||
          "",

        email:
          studentProfile.email || "",

        mobile:
          studentProfile.mobile || "",

        collegeId:
          studentProfile.collegeId || "",

        collegeName:
          studentProfile.collegeName ||
          getCollegeName(
            studentProfile.collegeId
          ) ||
          "",

        departmentId:
          studentProfile.departmentId ||
          "",

        departmentName:
          studentProfile.departmentName ||
          "",

        branchId:
          studentProfile.branchId ||
          "",

        branchName:
          studentProfile.branchName ||
          "",

        session:
          studentProfile.session || "",

        semesterOrYear:
          studentProfile.semesterOrYear ||
          "",

        section:
          studentProfile.section || "",

        status: "applied",

        appliedAt:
          new Date().toISOString(),
      };

      await updateDoc(
        doc(
          db,
          "studentJobs",
          job.id
        ),
        {
          applicants: [
            ...existingApplicants,
            applicant,
          ],

          updatedAt:
            serverTimestamp(),
        }
      );

      alert(
        "Applied successfully ✅"
      );

      await fetchJobs();
    } catch (error) {
      console.error(
        "Apply opportunity:",
        error
      );

      alert(
        error.message ||
        "Unable to apply."
      );
    } finally {
      setLoading(false);
    }
  };


  /* ============================================================
     APPLICANT STATUS

     shortlisted / selected => Approve permission
     rejected               => Reject permission
     applied                => Edit permission
  ============================================================ */

  const changeApplicantStatus =
    async (
      job,
      applicantIndex,
      status
    ) => {
      if (isStudent) {
        return;
      }

      if (!canAccessJob(job)) {
        alert(
          "You cannot manage applicants from another college."
        );
        return;
      }

      if (
        (
          status ===
            "shortlisted" ||
          status ===
            "selected"
        ) &&
        !canApprove
      ) {
        alert(
          "You do not have Approve permission."
        );
        return;
      }

      if (
        status ===
          "rejected" &&
        !canReject
      ) {
        alert(
          "You do not have Reject permission."
        );
        return;
      }

      if (
        status ===
          "applied" &&
        !canEdit
      ) {
        alert(
          "You do not have Edit permission."
        );
        return;
      }

      try {
        const applicants =
          Array.isArray(
            job.applicants
          )
            ? job.applicants
            : [];

        const updatedApplicants =
          applicants.map(
            (
              applicant,
              index
            ) =>
              index ===
              applicantIndex
                ? {
                    ...applicant,
                    status,
                    statusUpdatedAt:
                      new Date().toISOString(),
                  }
                : applicant
          );

        await updateDoc(
          doc(
            db,
            "studentJobs",
            job.id
          ),
          {
            applicants:
              updatedApplicants,

            updatedAt:
              serverTimestamp(),
          }
        );

        alert(
          "Applicant status updated ✅"
        );

        const updatedJob = {
          ...job,
          applicants:
            updatedApplicants,
        };

        setViewJob(updatedJob);

        await fetchJobs();
      } catch (error) {
        console.error(
          "Applicant status:",
          error
        );

        alert(
          error.message ||
          "Unable to update applicant status."
        );
      }
    };


  /* ============================================================
     STUDENT APPLICATION STATUS
  ============================================================ */

  const getStudentApplicationStatus =
    (job) => {
      if (
        !isStudent ||
        !studentProfile
      ) {
        return null;
      }

      return (
        job.applicants || []
      ).find(
        (applicant) =>
          applicant.studentId ===
          studentProfile.id
      );
    };


  /* ============================================================
     BADGE
  ============================================================ */

  const getStatusBadge =
    (status) => {
      if (status === "active") {
        return "badge bg-success";
      }

      if (status === "closed") {
        return "badge bg-danger";
      }

      if (status === "draft") {
        return "badge bg-secondary";
      }

      if (status === "applied") {
        return "badge bg-primary";
      }

      if (status === "shortlisted") {
        return "badge bg-info";
      }

      if (status === "selected") {
        return "badge bg-success";
      }

      if (status === "rejected") {
        return "badge bg-danger";
      }

      return "badge bg-secondary";
    };


  /* ============================================================
     COLLEGE DISPLAY NAME
  ============================================================ */

  const currentCollegeName =
    useMemo(() => {
      if (isSuperAdmin) {
        return "All Colleges";
      }

      return (
        colleges.find(
          (college) =>
            college.id ===
            currentUserCollegeId
        )?.name ||
        currentERPUser?.collegeName ||
        "-"
      );
    }, [
      colleges,
      currentUserCollegeId,
      currentERPUser,
      isSuperAdmin,
    ]);


  /* ============================================================
     LOADING
  ============================================================ */

  if (
    permissionLoading ||
    currentUserLoading
  ) {
    return (
      <div className="container-fluid">
        <div className="page-header">
          <ol className="breadcrumb">
            <li className="breadcrumb-item">
              Student Hub
            </li>

            <li className="breadcrumb-item active">
              Student Jobs
            </li>
          </ol>
        </div>

        <div className="content-wrapper">
          <div className="row gutters">
            <div className="col-12">
              <div className="card">
                <div className="card-body text-center p-4">
                  <div
                    className="spinner-border text-primary"
                    role="status"
                  />

                  <div className="text-muted mt-2">
                    Loading permissions and college scope...
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }


  /* ============================================================
     VIEW DENIED
  ============================================================ */

  if (!canView) {
    return (
      <div className="container-fluid">
        <div className="page-header">
          <ol className="breadcrumb">
            <li className="breadcrumb-item">
              Student Hub
            </li>

            <li className="breadcrumb-item active">
              Student Jobs
            </li>
          </ol>
        </div>

        <div className="content-wrapper">
          <div className="row gutters">
            <div className="col-12">
              <div className="card">
                <div className="card-header">
                  <div className="card-title">
                    <u>Access Restricted</u>
                  </div>
                </div>

                <div className="card-body">
                  <div className="alert alert-danger">
                    You do not have View permission for this page.
                  </div>

                  <small className="d-block">
                    Active Role:{" "}
                    <strong>
                      {activeRole}
                    </strong>
                  </small>

                  <small className="d-block">
                    Page:{" "}
                    <strong>
                      {pagePath}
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
        </div>
      </div>
    );
  }


  /* ============================================================
     UI
  ============================================================ */

  return (
    <div className="container-fluid">
      {/* ========================================================
          PAGE HEADER
      ======================================================== */}

      <div className="page-header">
        <ol className="breadcrumb">
          <li className="breadcrumb-item">
            Student Hub
          </li>

          <li className="breadcrumb-item active">
            Student Jobs
          </li>
        </ol>
      </div>


      <div className="content-wrapper">
        {/* ======================================================
            COLLEGE SCOPE MESSAGE
        ====================================================== */}

        {!isSuperAdmin &&
          currentUserCollegeId && (
            <div className="row gutters">
              <div className="col-12">
                <div className="alert alert-info">
                  Showing opportunities only for{" "}
                  <strong>
                    {currentCollegeName}
                  </strong>
                  .
                </div>
              </div>
            </div>
          )}


        {scopeError && (
          <div className="row gutters">
            <div className="col-12">
              <div className="alert alert-danger">
                {scopeError}
              </div>
            </div>
          </div>
        )}


        <div className="row gutters">
          <div className="col-xl-12 col-lg-12 col-md-12 col-sm-12 col-12">
            <div className="card mb-3">
              {/* =================================================
                  PAGE CARD HEADER
              ================================================= */}

              <div className="card-header">
                <div className="row align-items-center w-100">
                  <div className="col-lg-8 col-md-7 col-sm-12 mb-2 mb-md-0">
                    <div className="card-title mb-0">
                      <u>
                        Jobs / Internships / Workshops
                      </u>
                    </div>
                  </div>

                  <div className="col-lg-4 col-md-5 col-sm-12 text-md-right">
                    {!isStudent &&
                      canAdd && (
                        <button
                          type="button"
                          className="btn btn-success btn-sm w-100"
                          style={{
                            maxWidth:
                              "220px",
                          }}
                          onClick={
                            openAddModal
                          }
                        >
                          + Post Opportunity
                        </button>
                      )}
                  </div>
                </div>
              </div>


              <div className="card-body">
                {/* =================================================
                    ADMIN FILTERS
                ================================================= */}

                {!isStudent && (
                  <div className="card mb-3">
                    <div className="card-header">
                      <div className="d-flex justify-content-between align-items-center flex-wrap">
                        <b className="mb-2 mb-md-0">
                          Search / Filter Opportunities
                        </b>

                        <button
                          type="button"
                          className="btn btn-outline-secondary btn-sm"
                          onClick={
                            clearFilters
                          }
                        >
                          Clear Filters
                        </button>
                      </div>
                    </div>

                    <div className="card-body">
                      <div className="row">
                        {/* COLLEGE */}

                        <div className="col-xl-3 col-lg-3 col-md-6 col-sm-12 mb-2">
                          <label>
                            College
                          </label>

                          {isSuperAdmin ? (
                            <select
                              className="form-control"
                              name="collegeId"
                              value={
                                filters.collegeId
                              }
                              onChange={
                                handleMainFilterChange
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
                                    {
                                      college.name
                                    }
                                  </option>
                                )
                              )}
                            </select>
                          ) : (
                            <input
                              type="text"
                              className="form-control"
                              value={
                                currentCollegeName
                              }
                              readOnly
                            />
                          )}
                        </div>


                        {/* DEPARTMENT */}

                        <div className="col-xl-3 col-lg-3 col-md-6 col-sm-12 mb-2">
                          <label>
                            Department
                          </label>

                          <select
                            className="form-control"
                            name="departmentId"
                            value={
                              filters.departmentId
                            }
                            onChange={
                              handleMainFilterChange
                            }
                            disabled={
                              !filters.collegeId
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
                                  {
                                    department.name
                                  }
                                </option>
                              )
                            )}
                          </select>
                        </div>


                        {/* BRANCH */}

                        <div className="col-xl-3 col-lg-3 col-md-6 col-sm-12 mb-2">
                          <label>
                            Branch
                          </label>

                          <select
                            className="form-control"
                            name="branchId"
                            value={
                              filters.branchId
                            }
                            onChange={
                              handleMainFilterChange
                            }
                            disabled={
                              !filters.departmentId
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
                                  {
                                    branch.name
                                  }
                                </option>
                              )
                            )}
                          </select>
                        </div>


                        {/* TYPE */}

                        <div className="col-xl-3 col-lg-3 col-md-6 col-sm-12 mb-2">
                          <label>
                            Opportunity Type
                          </label>

                          <select
                            className="form-control"
                            name="opportunityType"
                            value={
                              filters.opportunityType
                            }
                            onChange={
                              handleMainFilterChange
                            }
                          >
                            <option value="">
                              All Types
                            </option>

                            <option value="job">
                              Job
                            </option>

                            <option value="internship">
                              Internship
                            </option>

                            <option value="workshop">
                              Workshop
                            </option>

                            <option value="training">
                              Training
                            </option>

                            <option value="placement_drive">
                              Placement Drive
                            </option>

                            <option value="campus_drive">
                              Campus Drive
                            </option>

                            <option value="hackathon">
                              Hackathon
                            </option>

                            <option value="seminar">
                              Seminar
                            </option>
                          </select>
                        </div>


                        {/* STATUS */}

                        <div className="col-xl-3 col-lg-3 col-md-6 col-sm-12 mb-2">
                          <label>
                            Status
                          </label>

                          <select
                            className="form-control"
                            name="status"
                            value={
                              filters.status
                            }
                            onChange={
                              handleMainFilterChange
                            }
                          >
                            <option value="">
                              All Status
                            </option>

                            <option value="active">
                              Active
                            </option>

                            <option value="closed">
                              Closed
                            </option>

                            <option value="draft">
                              Draft
                            </option>
                          </select>
                        </div>


                        {/* WORK MODE */}

                        <div className="col-xl-3 col-lg-3 col-md-6 col-sm-12 mb-2">
                          <label>
                            Work Mode
                          </label>

                          <select
                            className="form-control"
                            name="workMode"
                            value={
                              filters.workMode
                            }
                            onChange={
                              handleMainFilterChange
                            }
                          >
                            <option value="">
                              All Work Mode
                            </option>

                            <option value="onsite">
                              On-site
                            </option>

                            <option value="remote">
                              Remote
                            </option>

                            <option value="hybrid">
                              Hybrid
                            </option>
                          </select>
                        </div>


                        {/* SEARCH */}

                        <div className="col-xl-6 col-lg-6 col-md-12 col-sm-12 mb-2">
                          <label>
                            Search
                          </label>

                          <input
                            className="form-control"
                            placeholder="Search by title, company, skills, location..."
                            value={
                              filters.search
                            }
                            onChange={(
                              event
                            ) =>
                              setFilters(
                                (
                                  previous
                                ) => ({
                                  ...previous,
                                  search:
                                    event.target.value,
                                })
                              )
                            }
                          />
                        </div>
                      </div>
                    </div>
                  </div>
                )}


                {/* =================================================
                    STUDENT SEARCH
                ================================================= */}

                {isStudent && (
                  <input
                    className="form-control mb-3"
                    placeholder="Search jobs, internships, workshops..."
                    value={
                      filters.search
                    }
                    onChange={(
                      event
                    ) =>
                      setFilters(
                        (
                          previous
                        ) => ({
                          ...previous,
                          search:
                            event.target.value,
                        })
                      )
                    }
                  />
                )}


                {/* =================================================
                    OPPORTUNITY TABLE
                ================================================= */}

                <div className="card">
                  <div className="card-header">
                    <div className="d-flex justify-content-between align-items-center flex-wrap">
                      <b>
                        Opportunity Records
                      </b>

                      <span
                        className="badge bg-info"
                        style={{
                          color: "#fff",
                        }}
                      >
                        Total:{" "}
                        {
                          filteredJobs.length
                        }
                      </span>
                    </div>
                  </div>

                  <div className="card-body p-0">
                    {pageLoading ? (
                      <div className="text-center p-5">
                        <div
                          className="spinner-border text-primary"
                          role="status"
                        />

                        <div className="text-muted mt-2">
                          Loading opportunities...
                        </div>
                      </div>
                    ) : (
                      <div
                        className="table-responsive"
                        style={{
                          overflowX:
                            "auto",
                        }}
                      >
                        <table
                          className="table table-bordered table-hover mb-0"
                          style={{
                            minWidth:
                              "1350px",
                          }}
                        >
                          <thead>
                            <tr>
                              <th>
                                Type
                              </th>

                              <th>
                                Title
                              </th>

                              <th>
                                Company / Org.
                              </th>

                              <th>
                                College
                              </th>

                              <th>
                                Department
                              </th>

                              <th>
                                Branch
                              </th>

                              <th>
                                Work Mode
                              </th>

                              <th>
                                Package / Stipend
                              </th>

                              <th>
                                Last Date
                              </th>

                              <th>
                                Applicants
                              </th>

                              <th>
                                Status
                              </th>

                              <th
                                style={{
                                  minWidth:
                                    "220px",
                                }}
                              >
                                Action
                              </th>
                            </tr>
                          </thead>

                          <tbody>
                            {filteredJobs.map(
                              (job) => {
                                const applied =
                                  getStudentApplicationStatus(
                                    job
                                  );

                                return (
                                  <tr
                                    key={
                                      job.id
                                    }
                                  >
                                    <td>
                                      {
                                        job.opportunityType
                                      }
                                    </td>

                                    <td>
                                      <strong>
                                        {
                                          job.title
                                        }
                                      </strong>
                                    </td>

                                    <td>
                                      {
                                        job.companyName
                                      }
                                    </td>

                                    <td>
                                      {
                                        job.collegeName ||
                                        getCollegeName(
                                          job.collegeId
                                        ) ||
                                        "-"
                                      }
                                    </td>

                                    <td>
                                      {
                                        job.departmentName ||
                                        "All Departments"
                                      }
                                    </td>

                                    <td>
                                      {
                                        job.branchName ||
                                        "All Branches"
                                      }
                                    </td>

                                    <td>
                                      {
                                        job.workMode
                                      }
                                    </td>

                                    <td>
                                      {
                                        job.packageOrStipend ||
                                        "-"
                                      }
                                    </td>

                                    <td>
                                      {
                                        job.lastDate ||
                                        "-"
                                      }
                                    </td>

                                    <td>
                                      {
                                        job.applicants
                                          ?.length ||
                                        0
                                      }
                                    </td>

                                    <td>
                                      <span
                                        className={
                                          getStatusBadge(
                                            job.status
                                          )
                                        }
                                      >
                                        {
                                          job.status
                                        }
                                      </span>
                                    </td>

                                    <td>
                                      <div className="d-flex flex-wrap">
                                        <button
                                          type="button"
                                          className="btn btn-info btn-sm mr-1 mb-1"
                                          onClick={() =>
                                            setViewJob(
                                              job
                                            )
                                          }
                                        >
                                          View
                                        </button>

                                        {!isStudent && (
                                          <>
                                            {canEdit && (
                                              <button
                                                type="button"
                                                className="btn btn-warning btn-sm mr-1 mb-1"
                                                onClick={() =>
                                                  openEditModal(
                                                    job
                                                  )
                                                }
                                              >
                                                Edit
                                              </button>
                                            )}

                                            {canDelete && (
                                              <button
                                                type="button"
                                                className="btn btn-danger btn-sm mb-1"
                                                onClick={() =>
                                                  deleteJob(
                                                    job
                                                  )
                                                }
                                              >
                                                Delete
                                              </button>
                                            )}
                                          </>
                                        )}

                                        {isStudent && (
                                          <>
                                            {applied ? (
                                              <span
                                                className={
                                                  getStatusBadge(
                                                    applied.status
                                                  )
                                                }
                                              >
                                                {
                                                  applied.status
                                                }
                                              </span>
                                            ) : job.status ===
                                              "active" ? (
                                              <button
                                                type="button"
                                                className="btn btn-success btn-sm"
                                                disabled={
                                                  loading
                                                }
                                                onClick={() =>
                                                  applyForJob(
                                                    job
                                                  )
                                                }
                                              >
                                                Apply
                                              </button>
                                            ) : (
                                              <span className="badge bg-secondary">
                                                Closed
                                              </span>
                                            )}
                                          </>
                                        )}
                                      </div>
                                    </td>
                                  </tr>
                                );
                              }
                            )}

                            {filteredJobs.length ===
                              0 && (
                              <tr>
                                <td
                                  colSpan="12"
                                  className="text-center p-4"
                                >
                                  No opportunities found
                                </td>
                              </tr>
                            )}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </div>


            {/* =================================================
                ADD / EDIT MODAL

                MOBILE RULE:
                header + footer remain visible.
                only body scrolls.
            ================================================= */}

            {showModal &&
              !isStudent && (
                <div
                  className="modal fade show d-block"
                  style={
                    modalOverlayStyle
                  }
                >
                  <div
                    className="modal-dialog modal-xl"
                    style={
                      modalDialogStyle
                    }
                  >
                    <form
                      className="modal-content"
                      style={
                        modalContentStyle
                      }
                      onSubmit={
                        saveJob
                      }
                    >
                      {/* HEADER */}

                      <div
                        className="modal-header"
                        style={
                          modalHeaderStyle
                        }
                      >
                        <h5 className="modal-title">
                          {editId
                            ? "Edit Opportunity"
                            : "Post New Opportunity"}
                        </h5>

                        <button
                          type="button"
                          aria-label="Close"
                          style={
                            closeButtonStyle
                          }
                          onClick={() => {
                            setShowModal(
                              false
                            );

                            setEditId(
                              null
                            );
                          }}
                        >
                          ×
                        </button>
                      </div>


                      {/* BODY */}

                      <div
                        className="modal-body"
                        style={
                          modalBodyStyle
                        }
                      >
                        <h5>
                          Target Academic Details
                        </h5>

                        <div className="row">
                          {/* COLLEGE */}

                          <div className="col-xl-4 col-lg-4 col-md-6 col-sm-12 mb-2">
                            <label>
                              College
                            </label>

                            {isSuperAdmin ? (
                              <select
                                className="form-control"
                                name="collegeId"
                                value={
                                  form.collegeId
                                }
                                onChange={
                                  handleFormChange
                                }
                              >
                                <option value="">
                                  Select College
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
                                      {
                                        college.name
                                      }
                                    </option>
                                  )
                                )}
                              </select>
                            ) : (
                              <input
                                type="text"
                                className="form-control"
                                value={
                                  currentCollegeName
                                }
                                readOnly
                              />
                            )}
                          </div>


                          {/* DEPARTMENT */}

                          <div className="col-xl-4 col-lg-4 col-md-6 col-sm-12 mb-2">
                            <label>
                              Department
                            </label>

                            <select
                              className="form-control"
                              name="departmentId"
                              value={
                                form.departmentId
                              }
                              onChange={
                                handleFormChange
                              }
                              disabled={
                                !form.collegeId
                              }
                            >
                              <option value="">
                                All Departments
                              </option>

                              {formDepartments.map(
                                (department) => (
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
                          </div>


                          {/* BRANCH */}

                          <div className="col-xl-4 col-lg-4 col-md-6 col-sm-12 mb-2">
                            <label>
                              Branch
                            </label>

                            <select
                              className="form-control"
                              name="branchId"
                              value={
                                form.branchId
                              }
                              onChange={
                                handleFormChange
                              }
                              disabled={
                                !form.departmentId
                              }
                            >
                              <option value="">
                                All Branches
                              </option>

                              {formBranches.map(
                                (branch) => (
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
                          </div>
                        </div>


                        <hr />


                        <h5>
                          Opportunity Details
                        </h5>

                        <div className="row">
                          <div className="col-xl-3 col-lg-3 col-md-6 col-sm-12 mb-2">
                            <label>
                              Opportunity Type
                            </label>

                            <select
                              className="form-control"
                              name="opportunityType"
                              value={
                                form.opportunityType
                              }
                              onChange={
                                handleFormChange
                              }
                            >
                              <option value="job">
                                Job
                              </option>

                              <option value="internship">
                                Internship
                              </option>

                              <option value="workshop">
                                Workshop
                              </option>

                              <option value="training">
                                Training
                              </option>

                              <option value="placement_drive">
                                Placement Drive
                              </option>

                              <option value="campus_drive">
                                Campus Drive
                              </option>

                              <option value="hackathon">
                                Hackathon
                              </option>

                              <option value="seminar">
                                Seminar
                              </option>
                            </select>
                          </div>


                          <div className="col-xl-5 col-lg-5 col-md-6 col-sm-12 mb-2">
                            <label>
                              Opportunity Title
                            </label>

                            <input
                              className="form-control"
                              name="title"
                              placeholder="Opportunity Title"
                              value={
                                form.title
                              }
                              onChange={
                                handleFormChange
                              }
                            />
                          </div>


                          <div className="col-xl-4 col-lg-4 col-md-6 col-sm-12 mb-2">
                            <label>
                              Company / Organization
                            </label>

                            <input
                              className="form-control"
                              name="companyName"
                              placeholder="Company / Organization"
                              value={
                                form.companyName
                              }
                              onChange={
                                handleFormChange
                              }
                            />
                          </div>


                          <div className="col-xl-4 col-lg-4 col-md-6 col-sm-12 mb-2">
                            <label>
                              Company Website
                            </label>

                            <input
                              className="form-control"
                              name="companyWebsite"
                              placeholder="Company Website"
                              value={
                                form.companyWebsite
                              }
                              onChange={
                                handleFormChange
                              }
                            />
                          </div>


                          <div className="col-xl-4 col-lg-4 col-md-6 col-sm-12 mb-2">
                            <label>
                              Location
                            </label>

                            <input
                              className="form-control"
                              name="location"
                              placeholder="Location"
                              value={
                                form.location
                              }
                              onChange={
                                handleFormChange
                              }
                            />
                          </div>


                          <div className="col-xl-4 col-lg-4 col-md-6 col-sm-12 mb-2">
                            <label>
                              Work Mode
                            </label>

                            <select
                              className="form-control"
                              name="workMode"
                              value={
                                form.workMode
                              }
                              onChange={
                                handleFormChange
                              }
                            >
                              <option value="onsite">
                                On-site
                              </option>

                              <option value="remote">
                                Remote
                              </option>

                              <option value="hybrid">
                                Hybrid
                              </option>
                            </select>
                          </div>


                          <div className="col-xl-4 col-lg-4 col-md-6 col-sm-12 mb-2">
                            <label>
                              Job Type
                            </label>

                            <select
                              className="form-control"
                              name="jobType"
                              value={
                                form.jobType
                              }
                              onChange={
                                handleFormChange
                              }
                            >
                              <option value="full_time">
                                Full Time
                              </option>

                              <option value="part_time">
                                Part Time
                              </option>

                              <option value="contract">
                                Contract
                              </option>

                              <option value="internship">
                                Internship
                              </option>

                              <option value="workshop">
                                Workshop
                              </option>
                            </select>
                          </div>


                          <div className="col-xl-4 col-lg-4 col-md-6 col-sm-12 mb-2">
                            <label>
                              Package / Stipend
                            </label>

                            <input
                              className="form-control"
                              name="packageOrStipend"
                              placeholder="Package / Stipend"
                              value={
                                form.packageOrStipend
                              }
                              onChange={
                                handleFormChange
                              }
                            />
                          </div>


                          <div className="col-xl-4 col-lg-4 col-md-6 col-sm-12 mb-2">
                            <label>
                              Duration
                            </label>

                            <input
                              className="form-control"
                              name="duration"
                              placeholder="Duration"
                              value={
                                form.duration
                              }
                              onChange={
                                handleFormChange
                              }
                            />
                          </div>


                          <div className="col-xl-4 col-lg-4 col-md-6 col-sm-12 mb-2">
                            <label>
                              Seats / Openings
                            </label>

                            <input
                              type="number"
                              min="0"
                              className="form-control"
                              name="seats"
                              placeholder="Seats / Openings"
                              value={
                                form.seats
                              }
                              onChange={
                                handleFormChange
                              }
                            />
                          </div>


                          <div className="col-xl-4 col-lg-4 col-md-6 col-sm-12 mb-2">
                            <label>
                              Last Date
                            </label>

                            <input
                              type="date"
                              className="form-control"
                              name="lastDate"
                              value={
                                form.lastDate
                              }
                              onChange={
                                handleFormChange
                              }
                            />
                          </div>


                          <div className="col-xl-4 col-lg-4 col-md-6 col-sm-12 mb-2">
                            <label>
                              Interview Date
                            </label>

                            <input
                              type="date"
                              className="form-control"
                              name="interviewDate"
                              value={
                                form.interviewDate
                              }
                              onChange={
                                handleFormChange
                              }
                            />
                          </div>


                          <div className="col-xl-4 col-lg-4 col-md-6 col-sm-12 mb-2">
                            <label>
                              Priority
                            </label>

                            <select
                              className="form-control"
                              name="priority"
                              value={
                                form.priority
                              }
                              onChange={
                                handleFormChange
                              }
                            >
                              <option value="normal">
                                Normal Priority
                              </option>

                              <option value="high">
                                High Priority
                              </option>

                              <option value="urgent">
                                Urgent
                              </option>
                            </select>
                          </div>


                          <div className="col-xl-4 col-lg-4 col-md-6 col-sm-12 mb-2">
                            <label>
                              Status
                            </label>

                            <select
                              className="form-control"
                              name="status"
                              value={
                                form.status
                              }
                              onChange={
                                handleFormChange
                              }
                            >
                              <option value="active">
                                Active
                              </option>

                              <option value="closed">
                                Closed
                              </option>

                              <option value="draft">
                                Draft
                              </option>
                            </select>
                          </div>


                          <div className="col-12 mb-2">
                            <label>
                              Eligibility Criteria
                            </label>

                            <textarea
                              className="form-control"
                              name="eligibility"
                              placeholder="Eligibility Criteria"
                              rows="3"
                              value={
                                form.eligibility
                              }
                              onChange={
                                handleFormChange
                              }
                            />
                          </div>


                          <div className="col-12 mb-2">
                            <label>
                              Skills Required
                            </label>

                            <textarea
                              className="form-control"
                              name="skillsRequired"
                              placeholder="Skills Required"
                              rows="3"
                              value={
                                form.skillsRequired
                              }
                              onChange={
                                handleFormChange
                              }
                            />
                          </div>


                          <div className="col-12 mb-2">
                            <label>
                              Detailed Description
                            </label>

                            <textarea
                              className="form-control"
                              name="description"
                              placeholder="Detailed Description"
                              rows="4"
                              value={
                                form.description
                              }
                              onChange={
                                handleFormChange
                              }
                            />
                          </div>


                          <div className="col-xl-6 col-lg-6 col-md-6 col-sm-12 mb-2">
                            <label>
                              External Apply Link
                            </label>

                            <input
                              className="form-control"
                              name="applyLink"
                              placeholder="External Apply Link"
                              value={
                                form.applyLink
                              }
                              onChange={
                                handleFormChange
                              }
                            />
                          </div>


                          <div className="col-xl-6 col-lg-6 col-md-6 col-sm-12 mb-2">
                            <label>
                              Contact Person
                            </label>

                            <input
                              className="form-control"
                              name="contactPerson"
                              placeholder="Contact Person"
                              value={
                                form.contactPerson
                              }
                              onChange={
                                handleFormChange
                              }
                            />
                          </div>


                          <div className="col-xl-6 col-lg-6 col-md-6 col-sm-12 mb-2">
                            <label>
                              Contact Email
                            </label>

                            <input
                              type="email"
                              className="form-control"
                              name="contactEmail"
                              placeholder="Contact Email"
                              value={
                                form.contactEmail
                              }
                              onChange={
                                handleFormChange
                              }
                            />
                          </div>


                          <div className="col-xl-6 col-lg-6 col-md-6 col-sm-12 mb-2">
                            <label>
                              Contact Mobile
                            </label>

                            <input
                              className="form-control"
                              name="contactMobile"
                              placeholder="Contact Mobile"
                              value={
                                form.contactMobile
                              }
                              onChange={
                                handleFormChange
                              }
                            />
                          </div>
                        </div>
                      </div>


                      {/* FOOTER - ALWAYS VISIBLE */}

                      <div
                        className="modal-footer"
                        style={
                          modalFooterStyle
                        }
                      >
                        <div className="d-flex flex-wrap justify-content-end w-100">
                          <button
                            type="button"
                            className="btn btn-secondary mr-2 mb-1"
                            onClick={() => {
                              setShowModal(
                                false
                              );

                              setEditId(
                                null
                              );
                            }}
                          >
                            Cancel
                          </button>

                          <button
                            type="submit"
                            className="btn btn-primary mb-1"
                            disabled={
                              loading
                            }
                          >
                            {loading
                              ? "Saving..."
                              : editId
                              ? "Update Opportunity"
                              : "Post Opportunity"}
                          </button>
                        </div>
                      </div>
                    </form>
                  </div>
                </div>
              )}


            {/* =================================================
                VIEW OPPORTUNITY MODAL

                MOBILE RULE:
                header + footer stay visible.
                tables scroll inside body.
            ================================================= */}

            {viewJob && (
              <div
                className="modal fade show d-block"
                style={
                  modalOverlayStyle
                }
              >
                <div
                  className="modal-dialog modal-xl"
                  style={
                    modalDialogStyle
                  }
                >
                  <div
                    className="modal-content"
                    style={
                      modalContentStyle
                    }
                  >
                    {/* HEADER */}

                    <div
                      className="modal-header"
                      style={
                        modalHeaderStyle
                      }
                    >
                      <h5 className="modal-title">
                        Opportunity Details -{" "}
                        {
                          viewJob.title
                        }
                      </h5>

                      <button
                        type="button"
                        aria-label="Close"
                        style={
                          closeButtonStyle
                        }
                        onClick={() =>
                          setViewJob(
                            null
                          )
                        }
                      >
                        ×
                      </button>
                    </div>


                    {/* BODY */}

                    <div
                      className="modal-body"
                      style={
                        modalBodyStyle
                      }
                    >
                      <div
                        className="table-responsive"
                        style={{
                          overflowX:
                            "auto",
                        }}
                      >
                        <table
                          className="table table-bordered"
                          style={{
                            minWidth:
                              "850px",
                          }}
                        >
                          <tbody>
                            <tr>
                              <th>
                                Type
                              </th>

                              <td>
                                {
                                  viewJob.opportunityType
                                }
                              </td>

                              <th>
                                Status
                              </th>

                              <td>
                                <span
                                  className={
                                    getStatusBadge(
                                      viewJob.status
                                    )
                                  }
                                >
                                  {
                                    viewJob.status
                                  }
                                </span>
                              </td>
                            </tr>

                            <tr>
                              <th>
                                Title
                              </th>

                              <td>
                                {
                                  viewJob.title
                                }
                              </td>

                              <th>
                                Company / Org.
                              </th>

                              <td>
                                {
                                  viewJob.companyName
                                }
                              </td>
                            </tr>

                            <tr>
                              <th>
                                College
                              </th>

                              <td>
                                {
                                  viewJob.collegeName ||
                                  getCollegeName(
                                    viewJob.collegeId
                                  ) ||
                                  "-"
                                }
                              </td>

                              <th>
                                Department
                              </th>

                              <td>
                                {
                                  viewJob.departmentName ||
                                  "All Departments"
                                }
                              </td>
                            </tr>

                            <tr>
                              <th>
                                Branch
                              </th>

                              <td>
                                {
                                  viewJob.branchName ||
                                  "All Branches"
                                }
                              </td>

                              <th>
                                Location
                              </th>

                              <td>
                                {
                                  viewJob.location ||
                                  "-"
                                }
                              </td>
                            </tr>

                            <tr>
                              <th>
                                Work Mode
                              </th>

                              <td>
                                {
                                  viewJob.workMode
                                }
                              </td>

                              <th>
                                Job Type
                              </th>

                              <td>
                                {
                                  viewJob.jobType
                                }
                              </td>
                            </tr>

                            <tr>
                              <th>
                                Package / Stipend
                              </th>

                              <td>
                                {
                                  viewJob.packageOrStipend ||
                                  "-"
                                }
                              </td>

                              <th>
                                Duration
                              </th>

                              <td>
                                {
                                  viewJob.duration ||
                                  "-"
                                }
                              </td>
                            </tr>

                            <tr>
                              <th>
                                Seats
                              </th>

                              <td>
                                {
                                  viewJob.seats ||
                                  0
                                }
                              </td>

                              <th>
                                Last Date
                              </th>

                              <td>
                                {
                                  viewJob.lastDate ||
                                  "-"
                                }
                              </td>
                            </tr>

                            <tr>
                              <th>
                                Interview Date
                              </th>

                              <td>
                                {
                                  viewJob.interviewDate ||
                                  "-"
                                }
                              </td>

                              <th>
                                Priority
                              </th>

                              <td>
                                {
                                  viewJob.priority
                                }
                              </td>
                            </tr>

                            <tr>
                              <th>
                                Eligibility
                              </th>

                              <td colSpan="3">
                                {
                                  viewJob.eligibility ||
                                  "-"
                                }
                              </td>
                            </tr>

                            <tr>
                              <th>
                                Skills Required
                              </th>

                              <td colSpan="3">
                                {
                                  viewJob.skillsRequired ||
                                  "-"
                                }
                              </td>
                            </tr>

                            <tr>
                              <th>
                                Description
                              </th>

                              <td colSpan="3">
                                {
                                  viewJob.description ||
                                  "-"
                                }
                              </td>
                            </tr>

                            <tr>
                              <th>
                                Apply Link
                              </th>

                              <td colSpan="3">
                                {viewJob.applyLink ? (
                                  <a
                                    href={
                                      viewJob.applyLink
                                    }
                                    target="_blank"
                                    rel="noreferrer"
                                  >
                                    Open Link
                                  </a>
                                ) : (
                                  "-"
                                )}
                              </td>
                            </tr>

                            <tr>
                              <th>
                                Contact Person
                              </th>

                              <td>
                                {
                                  viewJob.contactPerson ||
                                  "-"
                                }
                              </td>

                              <th>
                                Contact Email
                              </th>

                              <td>
                                {
                                  viewJob.contactEmail ||
                                  "-"
                                }
                              </td>
                            </tr>

                            <tr>
                              <th>
                                Contact Mobile
                              </th>

                              <td>
                                {
                                  viewJob.contactMobile ||
                                  "-"
                                }
                              </td>

                              <th>
                                Applicants
                              </th>

                              <td>
                                {
                                  viewJob.applicants
                                    ?.length ||
                                  0
                                }
                              </td>
                            </tr>
                          </tbody>
                        </table>
                      </div>


                      {/* ==========================================
                          APPLICANTS
                      ========================================== */}

                      {!isStudent && (
                        <>
                          <h5 className="mt-3">
                            Applicants
                          </h5>

                          <div
                            className="table-responsive"
                            style={{
                              overflowX:
                                "auto",
                            }}
                          >
                            <table
                              className="table table-bordered"
                              style={{
                                minWidth:
                                  "1050px",
                              }}
                            >
                              <thead>
                                <tr>
                                  <th>
                                    Roll No
                                  </th>

                                  <th>
                                    Name
                                  </th>

                                  <th>
                                    Email
                                  </th>

                                  <th>
                                    Branch
                                  </th>

                                  <th>
                                    Semester / Year
                                  </th>

                                  <th>
                                    Section
                                  </th>

                                  <th>
                                    Status
                                  </th>

                                  <th>
                                    Applied At
                                  </th>

                                  <th>
                                    Action
                                  </th>
                                </tr>
                              </thead>

                              <tbody>
                                {viewJob
                                  .applicants
                                  ?.length ? (
                                  viewJob.applicants.map(
                                    (
                                      applicant,
                                      index
                                    ) => (
                                      <tr
                                        key={
                                          index
                                        }
                                      >
                                        <td>
                                          {
                                            applicant.rollNumber
                                          }
                                        </td>

                                        <td>
                                          {
                                            applicant.name
                                          }
                                        </td>

                                        <td>
                                          {
                                            applicant.email
                                          }
                                        </td>

                                        <td>
                                          {
                                            applicant.branchName
                                          }
                                        </td>

                                        <td>
                                          {
                                            applicant.semesterOrYear
                                          }
                                        </td>

                                        <td>
                                          {
                                            applicant.section
                                          }
                                        </td>

                                        <td>
                                          <span
                                            className={
                                              getStatusBadge(
                                                applicant.status
                                              )
                                            }
                                          >
                                            {
                                              applicant.status
                                            }
                                          </span>
                                        </td>

                                        <td>
                                          {applicant.appliedAt
                                            ? new Date(
                                                applicant.appliedAt
                                              ).toLocaleString()
                                            : "-"}
                                        </td>

                                        <td>
                                          {canEdit ||
                                          canApprove ||
                                          canReject ? (
                                            <select
                                              className="form-control"
                                              value={
                                                applicant.status
                                              }
                                              onChange={(
                                                event
                                              ) =>
                                                changeApplicantStatus(
                                                  viewJob,
                                                  index,
                                                  event.target.value
                                                )
                                              }
                                            >
                                              <option
                                                value="applied"
                                                disabled={
                                                  !canEdit &&
                                                  applicant.status !==
                                                    "applied"
                                                }
                                              >
                                                Applied
                                              </option>

                                              <option
                                                value="shortlisted"
                                                disabled={
                                                  !canApprove
                                                }
                                              >
                                                Shortlisted
                                              </option>

                                              <option
                                                value="selected"
                                                disabled={
                                                  !canApprove
                                                }
                                              >
                                                Selected
                                              </option>

                                              <option
                                                value="rejected"
                                                disabled={
                                                  !canReject
                                                }
                                              >
                                                Rejected
                                              </option>
                                            </select>
                                          ) : (
                                            <span className="text-muted">
                                              No permission
                                            </span>
                                          )}
                                        </td>
                                      </tr>
                                    )
                                  )
                                ) : (
                                  <tr>
                                    <td
                                      colSpan="9"
                                      className="text-center"
                                    >
                                      No applicants yet
                                    </td>
                                  </tr>
                                )}
                              </tbody>
                            </table>
                          </div>
                        </>
                      )}
                    </div>


                    {/* FOOTER - ALWAYS VISIBLE */}

                    <div
                      className="modal-footer"
                      style={
                        modalFooterStyle
                      }
                    >
                      <div className="d-flex flex-wrap justify-content-end align-items-center w-100">
                        {isStudent && (
                          <div className="mr-auto mb-1">
                            {getStudentApplicationStatus(
                              viewJob
                            ) ? (
                              <span
                                className={
                                  getStatusBadge(
                                    getStudentApplicationStatus(
                                      viewJob
                                    )?.status
                                  )
                                }
                              >
                                Application Status:{" "}
                                {
                                  getStudentApplicationStatus(
                                    viewJob
                                  )?.status
                                }
                              </span>
                            ) : viewJob.status ===
                              "active" ? (
                              <button
                                type="button"
                                className="btn btn-success"
                                disabled={
                                  loading
                                }
                                onClick={() =>
                                  applyForJob(
                                    viewJob
                                  )
                                }
                              >
                                Apply Now
                              </button>
                            ) : null}
                          </div>
                        )}

                        <button
                          type="button"
                          className="btn btn-secondary mb-1"
                          onClick={() =>
                            setViewJob(
                              null
                            )
                          }
                        >
                          Close
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};


export default StudentJobs;

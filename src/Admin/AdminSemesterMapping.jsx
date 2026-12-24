import React, { useEffect, useMemo, useState } from "react";

import {
  collection,
  getDocs,
  query,
  where,
  doc,
  getDoc,
  writeBatch,
  serverTimestamp
} from "firebase/firestore";

import { onAuthStateChanged } from "firebase/auth";

import { auth, db } from "../firebase/firebase";

import * as XLSX from "xlsx";

import {
  usePagePermissions
} from "../hooks/usePagePermissions";


const normalizeRole = value =>
  String(value || "")
    .trim()
    .toLowerCase()
    .replace(/[\s_-]/g, "");


const AdminSemesterMapping = () => {

  /* =========================================================
     PAGE PERMISSIONS
  ========================================================= */

  const {
    activeRole,
    pagePath,
    loading: permissionLoading,
    error: permissionError,
    canView,
    canEdit,
    canExport
  } = usePagePermissions();


  const isSuperAdmin =
    normalizeRole(activeRole) === "superadmin";


  /* =========================================================
     CURRENT ERP USER / COLLEGE SCOPE
  ========================================================= */

  const [currentERPUser, setCurrentERPUser] = useState(null);
  const [currentUserLoading, setCurrentUserLoading] = useState(true);
  const [scopeError, setScopeError] = useState("");


  const currentUserCollegeId =
    currentERPUser?.collegeId ||
    currentERPUser?.college ||
    "";

  /* =========================================================
     STATES
  ========================================================= */

  const [colleges, setColleges] = useState([]);
  const [departments, setDepartments] = useState([]);
  const [branches, setBranches] = useState([]);
  const [sessions, setSessions] = useState([]);
  const [sections, setSections] = useState([]);

  const [students, setStudents] = useState([]);

  const [academicUnits, setAcademicUnits] = useState([]);

  const [moveTo, setMoveTo] = useState("");

  const [loadingStudents, setLoadingStudents] = useState(false);

  const [promoting, setPromoting] = useState(false);

  const [hasLoadedStudents, setHasLoadedStudents] = useState(false);

  const [semesterStudentCount, setSemesterStudentCount] = useState(0);


  /* =========================================================
     SEARCH
  ========================================================= */

  const [searchText, setSearchText] = useState("");


  /* =========================================================
     FILTERS
  ========================================================= */

  const [filters, setFilters] = useState({
    collegeId: "",
    departmentId: "",
    branchId: "",
    session: "",
    section: "",
    semesterOrYear: ""
  });


  /* =========================================================
     SELECTED STUDENTS
  ========================================================= */

  const [selected, setSelected] = useState([]);


  /* =========================================================
     EXPORT
  ========================================================= */

  const [showExportModal, setShowExportModal] = useState(false);


  const exportableColumns = [

    {
      key: "registrationCode",
      label: "Registration Code"
    },

    {
      key: "rollNumber",
      label: "Roll Number"
    },

    {
      key: "name",
      label: "Student Name"
    },

    {
      key: "email",
      label: "Email"
    },

    {
      key: "mobile",
      label: "Mobile"
    },

    {
      key: "guardianMobile",
      label: "Guardian Mobile"
    },

    {
      key: "college",
      label: "College"
    },

    {
      key: "department",
      label: "Department"
    },

    {
      key: "branch",
      label: "Branch"
    },

    {
      key: "session",
      label: "Session"
    },

    {
      key: "academicMode",
      label: "Academic Mode"
    },

    {
      key: "semesterOrYear",
      label: "Semester / Year"
    },

    {
      key: "section",
      label: "Section"
    },

    {
      key: "status",
      label: "Status"
    },

    {
      key: "education",
      label: "Education Details"
    },

    {
      key: "currentAddress",
      label: "Current Address"
    },

    {
      key: "permanentAddress",
      label: "Permanent Address"
    },

    {
      key: "lastPromotedOn",
      label: "Last Promoted"
    }

  ];


  const [exportColumns, setExportColumns] = useState(
    exportableColumns.map(item => item.key)
  );


  /* =========================================================
     LOAD CURRENT LOGGED-IN ERP USER
  ========================================================= */

  useEffect(() => {

    const unsubscribe =
      onAuthStateChanged(
        auth,
        async firebaseUser => {

          setCurrentUserLoading(true);
          setScopeError("");

          if (!firebaseUser) {

            setCurrentERPUser(null);
            setCurrentUserLoading(false);

            return;
          }


          try {

            let userData = null;


            const directSnapshot =
              await getDoc(
                doc(
                  db,
                  "users",
                  firebaseUser.uid
                )
              );


            if (directSnapshot.exists()) {

              userData = {
                id: directSnapshot.id,
                ...directSnapshot.data()
              };
            }


            if (
              !userData &&
              firebaseUser.email
            ) {

              const userQuery =
                query(
                  collection(
                    db,
                    "users"
                  ),
                  where(
                    "email",
                    "==",
                    firebaseUser.email
                  )
                );


              const userSnapshot =
                await getDocs(
                  userQuery
                );


              if (!userSnapshot.empty) {

                userData = {
                  id:
                    userSnapshot.docs[0].id,
                  ...userSnapshot.docs[0].data()
                };
              }
            }


            setCurrentERPUser(
              userData
            );

          } catch (error) {

            console.error(
              "Current ERP User Error:",
              error
            );


            setCurrentERPUser(null);

            setScopeError(
              "Unable to determine the logged-in user's college."
            );

          } finally {

            setCurrentUserLoading(false);
          }
        }
      );


    return () => {
      unsubscribe();
    };

  }, []);


  /* =========================================================
     LOAD COLLEGE MASTER WHEN ROLE CHANGES
  ========================================================= */

  useEffect(() => {

    if (
      permissionLoading ||
      currentUserLoading ||
      !canView
    ) {

      return;
    }


    fetchColleges();

  }, [
    permissionLoading,
    currentUserLoading,
    canView,
    activeRole,
    isSuperAdmin,
    currentUserCollegeId
  ]);


  /* =========================================================
     APPLY COLLEGE SCOPE

     superAdmin:
     College remains selectable.

     Every other active role:
     College is automatically fixed to the logged-in
     ERP user's assigned college.
  ========================================================= */

  useEffect(() => {

    if (
      permissionLoading ||
      currentUserLoading ||
      !canView
    ) {

      return;
    }


    if (isSuperAdmin) {

      setScopeError("");

      return;
    }


    if (!currentUserCollegeId) {

      setScopeError(
        "No college is assigned to your ERP user account."
      );

      setFilters({
        collegeId: "",
        departmentId: "",
        branchId: "",
        session: "",
        section: "",
        semesterOrYear: ""
      });

      setDepartments([]);
      setBranches([]);
      setSessions([]);
      setSections([]);
      setAcademicUnits([]);
      setStudents([]);
      setSelected([]);
      setMoveTo("");
      setSemesterStudentCount(0);
      setHasLoadedStudents(false);

      return;
    }


    setScopeError("");


    setFilters(prev => {

      if (
        prev.collegeId ===
        currentUserCollegeId
      ) {

        return prev;
      }


      return {
        collegeId:
          currentUserCollegeId,
        departmentId: "",
        branchId: "",
        session: "",
        section: "",
        semesterOrYear: ""
      };
    });


    fetchDepartments(
      currentUserCollegeId
    );


    setBranches([]);
    setSessions([]);
    setSections([]);
    setAcademicUnits([]);
    setStudents([]);
    setSelected([]);
    setMoveTo("");
    setSemesterStudentCount(0);
    setHasLoadedStudents(false);
    setSearchText("");

  }, [
    permissionLoading,
    currentUserLoading,
    canView,
    isSuperAdmin,
    currentUserCollegeId
  ]);


  /* =========================================================
     CLOSE ACTION UI IF PERMISSION CHANGES
  ========================================================= */

  useEffect(() => {

    if (!canExport) {
      setShowExportModal(false);
    }


    if (!canEdit) {
      setSelected([]);
      setMoveTo("");
    }

  }, [
    canExport,
    canEdit,
    activeRole
  ]);


  /* =========================================================
     FETCH COLLEGES
  ========================================================= */

  const fetchColleges = async () => {

    try {

      if (!canView) {

        setColleges([]);

        return [];
      }


      if (isSuperAdmin) {

        const snap =
          await getDocs(
            collection(
              db,
              "colleges"
            )
          );


        const data =
          snap.docs.map(d => ({
            id: d.id,
            ...d.data()
          }));


        data.sort(
          (a, b) =>
            String(
              a.name || ""
            ).localeCompare(
              String(
                b.name || ""
              )
            )
        );


        setColleges(data);

        return data;
      }


      if (!currentUserCollegeId) {

        setColleges([]);

        return [];
      }


      const directSnapshot =
        await getDoc(
          doc(
            db,
            "colleges",
            currentUserCollegeId
          )
        );


      if (directSnapshot.exists()) {

        const ownCollege = {
          id:
            directSnapshot.id,
          ...directSnapshot.data()
        };


        setColleges([
          ownCollege
        ]);


        return [
          ownCollege
        ];
      }


      /*
       * Fallback in case the ERP user stores
       * a college code/custom identifier instead
       * of the Firestore document ID.
       */

      const snap =
        await getDocs(
          collection(
            db,
            "colleges"
          )
        );


      const matchedCollege =
        snap.docs
          .map(d => ({
            id: d.id,
            ...d.data()
          }))
          .find(
            college =>
              college.id ===
                currentUserCollegeId ||
              college.collegeId ===
                currentUserCollegeId ||
              college.code ===
                currentUserCollegeId
          );


      if (matchedCollege) {

        setColleges([
          matchedCollege
        ]);

        return [
          matchedCollege
        ];
      }


      setColleges([]);

      setScopeError(
        "Your assigned college could not be found."
      );


      return [];

    } catch (error) {

      console.error(
        "College Error:",
        error
      );


      setColleges([]);

      return [];
    }
  };


  /* =========================================================
     FETCH DEPARTMENTS
  ========================================================= */

  const fetchDepartments = async collegeId => {

    try {

      if (!collegeId) {

        setDepartments([]);

        return [];

      }


      if (
        !isSuperAdmin &&
        collegeId !==
        currentUserCollegeId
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
        ),

        where(
          "status",
          "==",
          "active"
        )

      );


      const snap = await getDocs(q);


      const data = snap.docs.map(d => ({
        id: d.id,
        ...d.data()
      }));


      data.sort(
        (a, b) =>
          String(
            a.name || ""
          ).localeCompare(
            String(
              b.name || ""
            )
          )
      );


      setDepartments(data);

      return data;

    } catch (error) {

      console.error(
        "Department Error:",
        error
      );


      setDepartments([]);

      return [];

    }

  };


  /* =========================================================
     FETCH BRANCHES
  ========================================================= */

  const fetchBranches = async departmentId => {

    try {

      if (!departmentId) {

        setBranches([]);

        return [];

      }


      const selectedDepartment =
        departments.find(
          item =>
            item.id ===
            departmentId
        );


      if (
        !selectedDepartment ||
        (
          !isSuperAdmin &&
          selectedDepartment.collegeId !==
            currentUserCollegeId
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


      const snap = await getDocs(q);


      const data = snap.docs.map(d => ({
        id: d.id,
        ...d.data()
      }));


      data.sort(
        (a, b) =>
          String(
            a.name || ""
          ).localeCompare(
            String(
              b.name || ""
            )
          )
      );


      setBranches(data);

      return data;

    } catch (error) {

      console.error(
        "Branch Error:",
        error
      );


      setBranches([]);

      return [];

    }

  };


  /* =========================================================
     FETCH SESSIONS
  ========================================================= */

  const fetchSessions = async branchId => {

    try {

      if (!branchId) {

        setSessions([]);
        setSections([]);

        return [];

      }


      const selectedBranch =
        branches.find(
          item =>
            item.id ===
            branchId
        );


      if (
        !selectedBranch ||
        (
          !isSuperAdmin &&
          selectedBranch.collegeId &&
          selectedBranch.collegeId !==
            currentUserCollegeId
        )
      ) {

        setSessions([]);
        setSections([]);

        return [];

      }


      const q = query(

        collection(
          db,
          "sessions"
        ),

        where(
          "branchId",
          "==",
          branchId
        )

      );


      const snap = await getDocs(q);


      const data = snap.docs.map(d => ({
        id: d.id,
        ...d.data()
      }));


      setSessions(data);

      setSections([]);

      return data;

    } catch (error) {

      console.error(
        "Session Error:",
        error
      );


      setSessions([]);
      setSections([]);

      return [];

    }

  };


  /* =========================================================
     VALIDATE FILTERS BEFORE LOAD
  ========================================================= */

  const validateLoadFilters = () => {

    if (!filters.collegeId) {

      alert("Please select College");

      return false;

    }


    if (
      !isSuperAdmin &&
      filters.collegeId !==
      currentUserCollegeId
    ) {

      alert(
        "You can load students only from your assigned college."
      );

      return false;
    }


    if (!filters.departmentId) {

      alert("Please select Department");

      return false;

    }


    if (!filters.branchId) {

      alert("Please select Branch");

      return false;

    }


    if (!filters.session) {

      alert("Please select Session");

      return false;

    }


    if (!filters.semesterOrYear) {

      alert("Please select Semester / Year");

      return false;

    }


    return true;

  };


  /* =========================================================
     FETCH STUDENTS
  ========================================================= */

  const fetchStudents = async () => {

    if (!canView) {

      alert(
        "You do not have View permission."
      );

      return;
    }


    if (!validateLoadFilters()) {
      return;
    }


    try {

      setLoadingStudents(true);

      setHasLoadedStudents(false);

      setStudents([]);

      setSelected([]);

      setSemesterStudentCount(0);

      setSearchText("");


      /*
       * Load all active students from selected Semester / Year.
       *
       * Section is filtered locally so that we can still
       * show Total Students in Semester separately.
       */

      const studentQuery = query(

        collection(
          db,
          "users"
        ),

        where(
          "role",
          "==",
          "student"
        ),

        where(
          "collegeId",
          "==",
          filters.collegeId
        ),

        where(
          "departmentId",
          "==",
          filters.departmentId
        ),

        where(
          "branchId",
          "==",
          filters.branchId
        ),

        where(
          "session",
          "==",
          filters.session
        ),

        where(
          "semesterOrYear",
          "==",
          filters.semesterOrYear
        ),

        where(
          "status",
          "==",
          "active"
        )

      );


      const snap = await getDocs(
        studentQuery
      );


      const semesterStudents =
        snap.docs.map(d => ({
          id: d.id,
          ...d.data()
        }));


      /*
       * Total students in semester,
       * irrespective of Section
       */

      setSemesterStudentCount(
        semesterStudents.length
      );


      /*
       * Apply Section filter
       */

      const displayedStudents =
        filters.section

          ? semesterStudents.filter(
              student =>
                student.section ===
                filters.section
            )

          : semesterStudents;


      displayedStudents.sort(
        (a, b) =>
          String(
            a.name || ""
          ).localeCompare(
            String(
              b.name || ""
            )
          )
      );


      setStudents(
        displayedStudents
      );


      setSelected([]);

      setHasLoadedStudents(true);

    } catch (error) {

      console.error(
        "Student Load Error:",
        error
      );


      alert(
        error.message ||
        "Unable to load students"
      );

    } finally {

      setLoadingStudents(false);

    }

  };


  /* =========================================================
     FILTER HANDLER
  ========================================================= */

  const handleFilter = async (
    name,
    value
  ) => {

    /*
     * Any academic change clears currently loaded data.
     */

    setStudents([]);

    setSelected([]);

    setSemesterStudentCount(0);

    setHasLoadedStudents(false);

    setMoveTo("");

    setSearchText("");


    /* ================= COLLEGE ================= */

    if (
      name ===
      "collegeId"
    ) {

      if (!isSuperAdmin) {

        return;
      }


      setFilters({

        collegeId:
          value,

        departmentId:
          "",

        branchId:
          "",

        session:
          "",

        section:
          "",

        semesterOrYear:
          ""

      });


      setDepartments([]);
      setBranches([]);
      setSessions([]);
      setSections([]);
      setAcademicUnits([]);


      if (value) {

        await fetchDepartments(
          value
        );

      }


      return;

    }


    /* ================= DEPARTMENT ================= */

    if (
      name ===
      "departmentId"
    ) {

      const department =
        departments.find(
          item =>
            item.id === value
        );


      setFilters(prev => ({

        ...prev,

        departmentId:
          value,

        branchId:
          "",

        session:
          "",

        section:
          "",

        semesterOrYear:
          ""

      }));


      setBranches([]);

      setSessions([]);

      setSections([]);


      setAcademicUnits(

        Array.isArray(
          department?.schemeValues
        )
          ? department.schemeValues
          : []

      );


      if (value) {

        await fetchBranches(
          value
        );

      }


      return;

    }


    /* ================= BRANCH ================= */

    if (
      name ===
      "branchId"
    ) {

      setFilters(prev => ({

        ...prev,

        branchId:
          value,

        session:
          "",

        section:
          "",

        semesterOrYear:
          ""

      }));


      setSessions([]);

      setSections([]);


      if (value) {

        await fetchSessions(
          value
        );

      }


      return;

    }


    /* ================= SESSION ================= */

    if (
      name ===
      "session"
    ) {

      const sessionDocument =
        sessions.find(
          item =>
            item.session ===
            value
        );


      setFilters(prev => ({

        ...prev,

        session:
          value,

        section:
          "",

        semesterOrYear:
          ""

      }));


      setSections(

        Array.isArray(
          sessionDocument?.sections
        )
          ? sessionDocument.sections
          : []

      );


      return;

    }


    /* ================= SEMESTER / YEAR ================= */

    if (
      name ===
      "semesterOrYear"
    ) {

      setFilters(prev => ({

        ...prev,

        semesterOrYear:
          value

      }));


      return;

    }


    /* ================= SECTION ================= */

    if (
      name ===
      "section"
    ) {

      setFilters(prev => ({

        ...prev,

        section:
          value

      }));


      return;

    }

  };


  /* =========================================================
     RESET FILTERS
  ========================================================= */

  const resetFilters = async () => {

    const fixedCollegeId =
      isSuperAdmin
        ? ""
        : currentUserCollegeId;


    setFilters({

      collegeId:
        fixedCollegeId,

      departmentId: "",

      branchId: "",

      session: "",

      section: "",

      semesterOrYear: ""

    });


    setDepartments([]);

    setBranches([]);

    setSessions([]);

    setSections([]);

    setAcademicUnits([]);

    setStudents([]);

    setSelected([]);

    setMoveTo("");

    setSemesterStudentCount(0);

    setHasLoadedStudents(false);

    setSearchText("");


    if (
      !isSuperAdmin &&
      fixedCollegeId
    ) {

      await fetchDepartments(
        fixedCollegeId
      );
    }

  };


  /* =========================================================
     DATE FORMATTER
  ========================================================= */

  const formatDateValue = value => {

    if (!value) {

      return "-";

    }


    if (
      value?.seconds
    ) {

      return new Date(
        value.seconds * 1000
      ).toLocaleDateString(
        "en-GB"
      );

    }


    if (
      typeof value?.toDate ===
      "function"
    ) {

      return value
        .toDate()
        .toLocaleDateString(
          "en-GB"
        );

    }


    if (
      value instanceof Date
    ) {

      return value.toLocaleDateString(
        "en-GB"
      );

    }


    return String(
      value
    );

  };


  /* =========================================================
     FORMAT EDUCATION
  ========================================================= */

  const formatEducation = education => {

    if (!education) {

      return "-";

    }


    if (
      typeof education ===
      "string"
    ) {

      return education ||
        "-";

    }


    /*
     * Single object
     */

    if (
      !Array.isArray(
        education
      )
    ) {

      if (
        typeof education ===
        "object"
      ) {

        const exam =
          education.exam ||
          education.qualification ||
          education.degree ||
          education.course ||
          "";


        const board =
          education.board ||
          education.university ||
          education.institute ||
          education.school ||
          "";


        let result =
          education.percentage ||
          education.cgpa ||
          education.result ||
          education.marks ||
          "";


        if (
          result &&
          education.percentage &&
          !String(
            result
          ).includes("%")
        ) {

          result =
            `${result}%`;

        }


        const year =
          education.year ||
          education.passingYear ||
          "";


        const parts = [

          exam,

          board,

          result,

          year
            ? `Year: ${year}`
            : ""

        ].filter(Boolean);


        return (
          parts.join(
            " - "
          ) ||
          "-"
        );

      }


      return String(
        education
      );

    }


    /*
     * Array of education objects
     */

    const formatted =
      education

        .map(
          (
            item,
            index
          ) => {

            if (!item) {

              return "";

            }


            if (
              typeof item !==
              "object"
            ) {

              return String(
                item
              );

            }


            const exam =
              item.exam ||
              item.qualification ||
              item.degree ||
              item.course ||
              "";


            const board =
              item.board ||
              item.university ||
              item.institute ||
              item.school ||
              "";


            let result =
              item.percentage ||
              item.cgpa ||
              item.result ||
              item.marks ||
              "";


            if (
              result &&
              item.percentage &&
              !String(
                result
              ).includes("%")
            ) {

              result =
                `${result}%`;

            }


            const year =
              item.year ||
              item.passingYear ||
              "";


            const parts = [

              exam,

              board,

              result,

              year
                ? `Year: ${year}`
                : ""

            ].filter(Boolean);


            if (
              parts.length ===
              0
            ) {

              return `Education ${index + 1}`;

            }


            return parts.join(
              " - "
            );

          }
        )

        .filter(Boolean);


    return formatted.length

      ? formatted.join(
          " | "
        )

      : "-";

  };


  /* =========================================================
     FORMAT DOCUMENTS
  ========================================================= */

  const formatDocuments = documents => {

    if (
      !Array.isArray(
        documents
      )
    ) {

      return "-";

    }


    if (
      documents.length ===
      0
    ) {

      return "No Documents";

    }


    return documents

      .map(
        documentItem => {

          if (
            typeof documentItem ===
            "string"
          ) {

            return documentItem;

          }


          return (
            documentItem?.title ||
            documentItem?.type ||
            documentItem?.fileName ||
            "Document"
          );

        }
      )

      .join(", ");

  };


  /* =========================================================
     FORMAT GENERIC VALUE
  ========================================================= */

  const formatStudentValue = (
    column,
    value
  ) => {

    if (
      column ===
      "education"
    ) {

      return formatEducation(
        value
      );

    }


    if (
      column ===
      "documents"
    ) {

      return formatDocuments(
        value
      );

    }


    if (
      value?.seconds ||
      typeof value?.toDate ===
        "function"
    ) {

      return formatDateValue(
        value
      );

    }


    if (
      Array.isArray(
        value
      )
    ) {

      return value

        .map(item => {

          if (
            item &&
            typeof item ===
            "object"
          ) {

            return Object.entries(
              item
            )

              .map(
                ([key, val]) =>
                  `${key}: ${val}`
              )

              .join(", ");

          }


          return String(
            item
          );

        })

        .join(" | ");

    }


    if (
      value &&
      typeof value ===
      "object"
    ) {

      return Object.entries(
        value
      )

        .map(
          ([key, val]) =>
            `${key}: ${val}`
        )

        .join(", ");

    }


    return String(
      value ?? "-"
    );

  };


  /* =========================================================
     SEARCH / FILTER LOADED STUDENTS
  ========================================================= */

  const filteredStudents =
    useMemo(() => {

      const search =
        searchText
          .trim()
          .toLowerCase();


      const visibleStudents =
        students.filter(
          student =>
            isSuperAdmin ||
            (
              currentUserCollegeId &&
              student.collegeId ===
              currentUserCollegeId
            )
        );


      if (!search) {

        return visibleStudents;

      }


      return visibleStudents.filter(
        student => {

          const educationText =
            formatEducation(
              student.education
            );


          const documentText =
            formatDocuments(
              student.documents
            );


          const searchableContent = [

            student.registrationCode,

            student.rollNumber,

            student.name,

            student.email,

            student.mobile,

            student.guardianMobile,

            student.collegeName,

            student.departmentName,

            student.branchName,

            student.session,

            student.academicMode,

            student.semesterOrYear,

            student.section,

            student.status,

            student.currentAddress,

            student.permanentAddress,

            educationText,

            documentText

          ]

            .filter(
              value =>
                value !== null &&
                value !== undefined
            )

            .join(" ")

            .toLowerCase();


          return searchableContent.includes(
            search
          );

        }
      );

    }, [
      students,
      searchText,
      isSuperAdmin,
      currentUserCollegeId
    ]);


  /* =========================================================
     SELECT ALL VISIBLE STUDENTS
  ========================================================= */

  const toggleSelectAll = checked => {

    if (!canEdit) {

      return;
    }


    if (!checked) {

      /*
       * Remove only currently visible/search results
       * from selected list.
       */

      const visibleIds =
        filteredStudents.map(
          student =>
            student.id
        );


      setSelected(prev =>
        prev.filter(
          id =>
            !visibleIds.includes(
              id
            )
        )
      );


      return;

    }


    /*
     * Add all visible students without duplicates
     */

    setSelected(prev => {

      const selectedSet =
        new Set(prev);


      filteredStudents.forEach(
        student =>
          selectedSet.add(
            student.id
          )
      );


      return Array.from(
        selectedSet
      );

    });

  };


  /* =========================================================
     CHECK IF ALL SEARCHED/VISIBLE STUDENTS ARE SELECTED
  ========================================================= */

  const allVisibleSelected =
    filteredStudents.length > 0 &&

    filteredStudents.every(
      student =>
        selected.includes(
          student.id
        )
    );


  /* =========================================================
     TOGGLE SINGLE STUDENT
  ========================================================= */

  const toggleSelectOne = id => {

    if (!canEdit) {

      return;
    }


    setSelected(prev =>

      prev.includes(id)

        ? prev.filter(
            item =>
              item !== id
          )

        : [
            ...prev,
            id
          ]

    );

  };


  /* =========================================================
     PROMOTE STUDENTS
  ========================================================= */

  const promoteStudents = async () => {

    if (!canEdit) {

      alert(
        "You do not have Edit permission to promote students."
      );

      return;
    }


    if (
      !isSuperAdmin &&
      filters.collegeId !==
      currentUserCollegeId
    ) {

      alert(
        "You can promote students only from your assigned college."
      );

      return;
    }


    const selectedStudentRecords =
      students.filter(
        student =>
          selected.includes(
            student.id
          )
      );


    if (
      !isSuperAdmin &&
      selectedStudentRecords.some(
        student =>
          student.collegeId !==
          currentUserCollegeId
      )
    ) {

      alert(
        "The selected list contains a student from another college."
      );

      return;
    }


    if (!moveTo) {

      alert(
        "Please select target Semester / Year"
      );

      return;

    }


    if (
      selected.length ===
      0
    ) {

      alert(
        "Please select at least one student"
      );

      return;

    }


    if (
      moveTo ===
      filters.semesterOrYear
    ) {

      alert(
        "Target Semester / Year cannot be same as current Semester / Year"
      );

      return;

    }


    const confirmation =
      window.confirm(

        `Promote ${selected.length} selected student(s) from ${filters.semesterOrYear} to ${moveTo}?`

      );


    if (!confirmation) {

      return;

    }


    try {

      setPromoting(true);


      const selectedIds =
        [...selected];


      /*
       * Firestore batch max 500.
       * Keep buffer at 450.
       */

      const chunkSize =
        450;


      for (
        let start = 0;
        start < selectedIds.length;
        start += chunkSize
      ) {

        const chunk =
          selectedIds.slice(
            start,
            start + chunkSize
          );


        const batch =
          writeBatch(db);


        chunk.forEach(id => {

          batch.update(

            doc(
              db,
              "users",
              id
            ),

            {

              semesterOrYear:
                moveTo,

              lastPromotedFrom:
                filters.semesterOrYear,

              lastPromotedTo:
                moveTo,

              lastPromotedOn:
                serverTimestamp()

            }

          );

        });


        await batch.commit();

      }


      alert(
        `${selected.length} student(s) promoted successfully`
      );


      setMoveTo("");

      setSelected([]);

      setSearchText("");


      await fetchStudents();

    } catch (error) {

      console.error(
        "Promotion Error:",
        error
      );


      alert(
        error.message ||
        "Unable to promote students"
      );

    } finally {

      setPromoting(false);

    }

  };


  /* =========================================================
     LOOKUP MAPS
  ========================================================= */

  const collegeMap =
    Object.fromEntries(

      colleges.map(
        college => [
          college.id,
          college.name
        ]
      )

    );


  const departmentMap =
    Object.fromEntries(

      departments.map(
        department => [
          department.id,
          department.name
        ]
      )

    );


  const branchMap =
    Object.fromEntries(

      branches.map(
        branch => [
          branch.id,
          branch.name
        ]
      )

    );


  /* =========================================================
     GET FILTER NAMES
  ========================================================= */

  const selectedCollegeName =
    collegeMap[
      filters.collegeId
    ] || "";


  const selectedDepartmentName =
    departmentMap[
      filters.departmentId
    ] || "";


  const selectedBranchName =
    branchMap[
      filters.branchId
    ] || "";


  /* =========================================================
     COLUMN CONTROL
  ========================================================= */

  const HIDDEN_COLUMNS = [

    "id",

    "uid",

    "role",

    "roles",

    "password",

    "collegeId",

    "departmentId",

    "branchId",

    "collegeName",

    "departmentName",

    "branchName",

    "section",

    "lastPromotedOn"

  ];


  const studentColumns =
    useMemo(() => {

      if (
        students.length ===
        0
      ) {

        return [];

      }


      const allKeys =
        new Set();


      students.forEach(
        student => {

          Object.keys(
            student
          ).forEach(
            key =>
              allKeys.add(
                key
              )
          );

        }
      );


      return Array.from(
        allKeys
      ).filter(
        key =>
          !HIDDEN_COLUMNS.includes(
            key
          )
      );

    }, [students]);


  /* =========================================================
     COLUMN LABEL
  ========================================================= */

  const formatColumnLabel =
    column => {

      const specialLabels = {

        registrationCode:
          "Registration Code",

        rollNumber:
          "Roll Number",

        guardianMobile:
          "Guardian Mobile",

        academicMode:
          "Academic Mode",

        semesterOrYear:
          "Semester / Year",

        currentAddress:
          "Current Address",

        permanentAddress:
          "Permanent Address",

        createdAt:
          "Created At",

        updatedAt:
          "Updated At",

        education:
          "Education Details",

        documents:
          "Documents"

      };


      if (
        specialLabels[
          column
        ]
      ) {

        return specialLabels[
          column
        ];

      }


      return column

        .replace(
          /([A-Z])/g,
          " $1"
        )

        .replace(
          /^./,
          char =>
            char.toUpperCase()
        );

    };


  /* =========================================================
     EXPORT COLUMN TOGGLE
  ========================================================= */

  const toggleExportColumn =
    key => {

      if (!canExport) {

        return;
      }


      setExportColumns(
        previous => {

          if (
            previous.includes(
              key
            )
          ) {

            return previous.filter(
              item =>
                item !== key
            );

          }


          return [
            ...previous,
            key
          ];

        }
      );

    };


  /* =========================================================
     GET EXPORT VALUE
  ========================================================= */

  const getExportValue = (
    student,
    key
  ) => {

    switch (key) {

      case "college":

        return (
          collegeMap[
            student.collegeId
          ] ||
          student.collegeName ||
          ""
        );


      case "department":

        return (
          departmentMap[
            student.departmentId
          ] ||
          student.departmentName ||
          ""
        );


      case "branch":

        return (
          branchMap[
            student.branchId
          ] ||
          student.branchName ||
          ""
        );


      case "education":

        return formatEducation(
          student.education
        );


      case "lastPromotedOn":

        return formatDateValue(
          student.lastPromotedOn
        );


      default:

        return formatStudentValue(
          key,
          student[
            key
          ]
        );

    }

  };


  /* =========================================================
     EXPORT ROWS
     IMPORTANT:
     EXPORTS SEARCHED / VISIBLE STUDENTS ONLY
  ========================================================= */

  const getExportRows = () => {

    return filteredStudents.map(
      (
        student,
        index
      ) => {

        const row = {

          "S.No.":
            index + 1

        };


        exportColumns.forEach(
          key => {

            const column =
              exportableColumns.find(
                item =>
                  item.key === key
              );


            if (!column) {

              return;

            }


            row[
              column.label
            ] =
              getExportValue(
                student,
                key
              );

          }
        );


        return row;

      }
    );

  };


  /* =========================================================
     EXPORT EXCEL
  ========================================================= */

  const exportToExcel = () => {

    if (!canExport) {

      alert(
        "You do not have Export permission."
      );

      return;
    }


    if (
      filteredStudents.length ===
      0
    ) {

      alert(
        "No students available to export"
      );

      return;

    }


    if (
      exportColumns.length ===
      0
    ) {

      alert(
        "Please select at least one field"
      );

      return;

    }


    const rows =
      getExportRows();


    const worksheet =
      XLSX.utils.json_to_sheet(
        rows
      );


    const headers =
      Object.keys(
        rows[0] || {}
      );


    worksheet["!cols"] =
      headers.map(
        header => {

          if (
            header ===
            "Education Details"
          ) {

            return {
              wch: 55
            };

          }


          if (
            header.includes(
              "Address"
            )
          ) {

            return {
              wch: 40
            };

          }


          return {

            wch: Math.max(
              15,
              header.length + 3
            )

          };

        }
      );


    const workbook =
      XLSX.utils.book_new();


    XLSX.utils.book_append_sheet(

      workbook,

      worksheet,

      "Students"

    );


    const safeCollege =
      (
        selectedCollegeName ||
        "College"
      ).replace(
        /[^a-zA-Z0-9]/g,
        "_"
      );


    const safeBranch =
      (
        selectedBranchName ||
        "Branch"
      ).replace(
        /[^a-zA-Z0-9]/g,
        "_"
      );


    const safeSemester =
      (
        filters.semesterOrYear ||
        "Semester"
      ).replace(
        /[^a-zA-Z0-9]/g,
        "_"
      );


    const safeSection =
      filters.section

        ? `_Section_${String(
            filters.section
          ).replace(
            /[^a-zA-Z0-9]/g,
            "_"
          )}`

        : "";


    const searchSuffix =
      searchText.trim()
        ? "_Filtered"
        : "";


    XLSX.writeFile(

      workbook,

      `${safeCollege}_${safeBranch}_${safeSemester}${safeSection}${searchSuffix}_Students.xlsx`

    );

  };


  /* =========================================================
     ESCAPE HTML
  ========================================================= */

  const escapeHtml =
    value => {

      return String(
        value ?? ""
      )

        .replace(
          /&/g,
          "&amp;"
        )

        .replace(
          /</g,
          "&lt;"
        )

        .replace(
          />/g,
          "&gt;"
        )

        .replace(
          /"/g,
          "&quot;"
        )

        .replace(
          /'/g,
          "&#039;"
        );

    };


  /* =========================================================
     EXPORT PDF
  ========================================================= */

  const exportToPDF = () => {

    if (!canExport) {

      alert(
        "You do not have Export permission."
      );

      return;
    }


    if (
      filteredStudents.length ===
      0
    ) {

      alert(
        "No students available to export"
      );

      return;

    }


    if (
      exportColumns.length ===
      0
    ) {

      alert(
        "Please select at least one field"
      );

      return;

    }


    const rows =
      getExportRows();


    let html = `

      <html>

      <head>

        <title>
          Semester Students
        </title>

        <style>

          @page {
            size: landscape;
            margin: 8mm;
          }

          body {
            font-family: Arial, sans-serif;
            padding: 10px;
          }

          h3 {
            text-align: center;
            margin-bottom: 5px;
          }

          .summary {
            text-align: center;
            font-size: 11px;
            margin-bottom: 15px;
          }

          table {
            width: 100%;
            border-collapse: collapse;
            font-size: 9px;
          }

          th,
          td {
            border: 1px solid #333;
            padding: 4px;
            text-align: left;
            vertical-align: top;
          }

          th {
            background: #eeeeee;
          }

        </style>

      </head>

      <body>

        <h3>
          Semester Student Report
        </h3>

        <div class="summary">

          ${escapeHtml(
            selectedCollegeName
          )}

          |

          ${escapeHtml(
            selectedDepartmentName
          )}

          |

          ${escapeHtml(
            selectedBranchName
          )}

          |

          Session:
          ${escapeHtml(
            filters.session
          )}

          |

          Semester / Year:
          ${escapeHtml(
            filters.semesterOrYear
          )}

          ${
            filters.section
              ? ` | Section: ${escapeHtml(filters.section)}`
              : ""
          }

          ${
            searchText
              ? ` | Search: ${escapeHtml(searchText)}`
              : ""
          }

          <br/>

          Total Students in Semester:
          ${semesterStudentCount}

          |

          Loaded:
          ${students.length}

          |

          Exported:
          ${filteredStudents.length}

        </div>

        <table>

          <thead>

            <tr>

    `;


    Object.keys(
      rows[0] || {}
    ).forEach(
      header => {

        html +=
          `<th>${escapeHtml(
            header
          )}</th>`;

      }
    );


    html += `

            </tr>

          </thead>

          <tbody>

    `;


    rows.forEach(
      row => {

        html +=
          "<tr>";


        Object.values(
          row
        ).forEach(
          value => {

            html +=
              `<td>${escapeHtml(
                value
              )}</td>`;

          }
        );


        html +=
          "</tr>";

      }
    );


    html += `

          </tbody>

        </table>

      </body>

      </html>

    `;


    const printWindow =
      window.open(
        "",
        "_blank"
      );


    if (!printWindow) {

      alert(
        "Please allow pop-ups for PDF export"
      );

      return;

    }


    printWindow.document.write(
      html
    );


    printWindow.document.close();


    setTimeout(
      () =>
        printWindow.print(),
      300
    );

  };


  /* =========================================================
     CURRENT COLLEGE NAME
  ========================================================= */

  const currentCollegeName =
    colleges.find(
      college =>
        college.id ===
        currentUserCollegeId
    )?.name ||
    currentERPUser?.collegeName ||
    "-";


  /* =========================================================
     PERMISSION / USER LOADING
  ========================================================= */

  if (
    permissionLoading ||
    currentUserLoading
  ) {

    return (

      <div className="container-fluid">

        <div className="page-header">

          <ol className="breadcrumb">

            <li className="breadcrumb-item">
              Student Management
            </li>

            <li className="breadcrumb-item active">
              Semester Mapping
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


  /* =========================================================
     VIEW DENIED
  ========================================================= */

  if (!canView) {

    return (

      <div className="container-fluid">

        <div className="page-header">

          <ol className="breadcrumb">

            <li className="breadcrumb-item">
              Student Management
            </li>

            <li className="breadcrumb-item active">
              Semester Mapping
            </li>

          </ol>

        </div>


        <div className="content-wrapper">

          <div className="row gutters">

            <div className="col-12">

              <div className="card">

                <div className="card-header">

                  <div className="card-title">

                    <u>
                      Access Restricted
                    </u>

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


  /* =========================================================
     UI
  ========================================================= */

  return (

    <div className="container-fluid">


      {/* =====================================================
          PAGE HEADER
      ===================================================== */}

      <div className="page-header">

        <ol className="breadcrumb">

          <li className="breadcrumb-item">
            Student Management
          </li>

          <li className="breadcrumb-item active">
            Semester Mapping
          </li>

        </ol>

      </div>


      <div className="content-wrapper">


        {!isSuperAdmin &&
          currentUserCollegeId && (

          <div className="row gutters">

            <div className="col-12">

              <div className="alert alert-info">

                Showing semester mapping data only for{" "}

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

          <div className="col-xl-12 col-lg-12 col-md-12 col-sm-12">


            {/* =================================================
                MAIN CARD
            ================================================= */}

            <div className="card mb-3">


              {/* ================= HEADER ================= */}

              <div className="card-header">

                <div className="d-flex justify-content-between align-items-center flex-wrap">

                  <div className="card-title mb-0">

                    <u>
                      Admin Semester / Year Mapping
                    </u>

                  </div>


                  <div
                    className="d-flex align-items-center flex-wrap"
                    style={{
                      gap:
                        "7px"
                    }}
                  >

                    {canExport && (

                      <button
                        type="button"
                        className="btn btn-success btn-sm"
                        disabled={
                          filteredStudents.length ===
                          0
                        }
                        onClick={() =>
                          setShowExportModal(
                            true
                          )
                        }
                      >
                        Export Students
                      </button>

                    )}


                    {hasLoadedStudents && (

                      <span
                        className="badge bg-info"
                        style={{
                          padding:
                            "8px 12px"
                        }}
                      >

                        Semester Students:{" "}

                        {
                          semesterStudentCount
                        }

                      </span>

                    )}

                  </div>

                </div>

              </div>


              <div className="card-body">


                {/* =================================================
                    FILTER PANEL
                ================================================= */}

                <div
                  className="mb-3"
                  style={{
                    border:
                      "1px solid #e5e8ed",

                    borderRadius:
                      "6px",

                    background:
                      "#f8f9fb",

                    padding:
                      "15px"
                  }}
                >


                  <div
                    className="d-flex justify-content-between align-items-center mb-3"
                    style={{
                      borderBottom:
                        "1px solid #e5e8ed",

                      paddingBottom:
                        "10px"
                    }}
                  >

                    <h6
                      className="mb-0"
                      style={{
                        fontWeight:
                          "600",

                        fontSize:
                          "14px"
                      }}
                    >
                      Select Semester / Year
                    </h6>


                    <button
                      type="button"
                      className="btn btn-outline-secondary btn-sm"
                      onClick={
                        resetFilters
                      }
                    >
                      Clear
                    </button>

                  </div>


                  <div className="row gutters align-items-end">


                    {/* ================= COLLEGE ================= */}

                    <div className="col-xl-3 col-lg-3 col-md-6 col-sm-12">

                      <div className="form-group mb-2">

                        <label
                          style={{
                            fontSize:
                              "12px",

                            fontWeight:
                              "600"
                          }}
                        >
                          College
                        </label>


                        {isSuperAdmin ? (

                          <select
                            className="form-control"
                            value={
                              filters.collegeId
                            }
                            onChange={
                              e =>
                                handleFilter(
                                  "collegeId",
                                  e.target.value
                                )
                            }
                          >

                            <option value="">
                              Select College
                            </option>


                            {colleges.map(
                              college => (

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

                    </div>


                    {/* ================= DEPARTMENT ================= */}

                    <div className="col-xl-3 col-lg-3 col-md-6 col-sm-12">

                      <div className="form-group mb-2">

                        <label
                          style={{
                            fontSize:
                              "12px",

                            fontWeight:
                              "600"
                          }}
                        >
                          Department
                        </label>


                        <select
                          className="form-control"
                          disabled={
                            !filters.collegeId
                          }
                          value={
                            filters.departmentId
                          }
                          onChange={
                            e =>
                              handleFilter(
                                "departmentId",
                                e.target.value
                              )
                          }
                        >

                          <option value="">
                            Select Department
                          </option>


                          {departments.map(
                            department => (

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

                    </div>


                    {/* ================= BRANCH ================= */}

                    <div className="col-xl-3 col-lg-3 col-md-6 col-sm-12">

                      <div className="form-group mb-2">

                        <label
                          style={{
                            fontSize:
                              "12px",

                            fontWeight:
                              "600"
                          }}
                        >
                          Branch
                        </label>


                        <select
                          className="form-control"
                          disabled={
                            !filters.departmentId
                          }
                          value={
                            filters.branchId
                          }
                          onChange={
                            e =>
                              handleFilter(
                                "branchId",
                                e.target.value
                              )
                          }
                        >

                          <option value="">
                            Select Branch
                          </option>


                          {branches.map(
                            branch => (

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


                    {/* ================= SESSION ================= */}

                    <div className="col-xl-3 col-lg-3 col-md-6 col-sm-12">

                      <div className="form-group mb-2">

                        <label
                          style={{
                            fontSize:
                              "12px",

                            fontWeight:
                              "600"
                          }}
                        >
                          Session
                        </label>


                        <select
                          className="form-control"
                          disabled={
                            !filters.branchId
                          }
                          value={
                            filters.session
                          }
                          onChange={
                            e =>
                              handleFilter(
                                "session",
                                e.target.value
                              )
                          }
                        >

                          <option value="">
                            Select Session
                          </option>


                          {sessions.map(
                            session => (

                              <option
                                key={
                                  session.id
                                }
                                value={
                                  session.session
                                }
                              >

                                {
                                  session.session
                                }

                              </option>

                            )
                          )}

                        </select>

                      </div>

                    </div>


                    {/* ================= SEMESTER ================= */}

                    <div className="col-xl-3 col-lg-3 col-md-6 col-sm-12">

                      <div className="form-group mb-2">

                        <label
                          style={{
                            fontSize:
                              "12px",

                            fontWeight:
                              "600"
                          }}
                        >
                          Semester / Year
                        </label>


                        <select
                          className="form-control"
                          disabled={
                            !filters.session
                          }
                          value={
                            filters.semesterOrYear
                          }
                          onChange={
                            e =>
                              handleFilter(
                                "semesterOrYear",
                                e.target.value
                              )
                          }
                        >

                          <option value="">
                            Select Semester / Year
                          </option>


                          {academicUnits.map(
                            (
                              unit,
                              index
                            ) => (

                              <option
                                key={
                                  index
                                }
                                value={
                                  unit
                                }
                              >

                                {
                                  unit
                                }

                              </option>

                            )
                          )}

                        </select>

                      </div>

                    </div>


                    {/* ================= SECTION ================= */}

                    <div className="col-xl-3 col-lg-3 col-md-6 col-sm-12">

                      <div className="form-group mb-2">

                        <label
                          style={{
                            fontSize:
                              "12px",

                            fontWeight:
                              "600"
                          }}
                        >
                          Section
                        </label>


                        <select
                          className="form-control"
                          disabled={
                            !filters.session
                          }
                          value={
                            filters.section
                          }
                          onChange={
                            e =>
                              handleFilter(
                                "section",
                                e.target.value
                              )
                          }
                        >

                          <option value="">
                            All Sections
                          </option>


                          {sections.map(
                            (
                              section,
                              index
                            ) => (

                              <option
                                key={
                                  index
                                }
                                value={
                                  section
                                }
                              >

                                {
                                  section
                                }

                              </option>

                            )
                          )}

                        </select>

                      </div>

                    </div>


                    {/* ================= LOAD STUDENTS ================= */}

                    <div className="col-xl-3 col-lg-3 col-md-6 col-sm-12">

                      <div className="form-group mb-2">

                        <label
                          style={{
                            fontSize:
                              "12px",

                            fontWeight:
                              "600"
                          }}
                        >
                          Load Students
                        </label>


                        <button
                          type="button"
                          className="btn btn-success w-100"
                          style={{
                            height:
                              "38px"
                          }}
                          disabled={
                            loadingStudents
                          }
                          onClick={
                            fetchStudents
                          }
                        >

                          {loadingStudents
                            ? "Loading..."
                            : "Load Students"
                          }

                        </button>

                      </div>

                    </div>


                    {/* ================= EXPORT ================= */}

                    <div className="col-xl-3 col-lg-3 col-md-6 col-sm-12">

                      <div className="form-group mb-2">

                        <label
                          style={{
                            fontSize:
                              "12px",

                            fontWeight:
                              "600"
                          }}
                        >
                          Export
                        </label>


                        {canExport ? (

                          <button
                            type="button"
                            className="btn btn-primary w-100"
                            style={{
                              height:
                                "38px"
                            }}
                            disabled={
                              filteredStudents.length ===
                              0
                            }
                            onClick={() =>
                              setShowExportModal(
                                true
                              )
                            }
                          >
                            Export Options
                          </button>

                        ) : (

                          <button
                            type="button"
                            className="btn btn-secondary w-100"
                            style={{
                              height:
                                "38px"
                            }}
                            disabled
                          >
                            Export Disabled
                          </button>

                        )}

                      </div>

                    </div>

                  </div>


                  {/* =================================================
                      SEARCH BOX
                  ================================================= */}

                  {hasLoadedStudents &&
                    students.length >
                      0 && (

                    <div
                      className="mt-3 pt-3"
                      style={{
                        borderTop:
                          "1px solid #e5e8ed"
                      }}
                    >

                      <div className="row">

                        <div className="col-xl-6 col-lg-6 col-md-8 col-sm-12">

                          <div className="form-group mb-0">

                            <label
                              style={{
                                fontSize:
                                  "12px",

                                fontWeight:
                                  "600"
                              }}
                            >
                              Search Student
                            </label>


                            <div className="input-group">

                              <div className="input-group-prepend">

                                <span
                                  className="input-group-text"
                                  style={{
                                    height:
                                      "38px"
                                  }}
                                >
                                  🔍
                                </span>

                              </div>


                              <input
                                type="text"
                                className="form-control"
                                style={{
                                  height:
                                    "38px"
                                }}
                                placeholder="Search by name, roll no, registration code, email, mobile..."
                                value={
                                  searchText
                                }
                                onChange={
                                  e =>
                                    setSearchText(
                                      e.target.value
                                    )
                                }
                              />


                              {searchText && (

                                <div className="input-group-append">

                                  <button
                                    type="button"
                                    className="btn btn-outline-secondary"
                                    style={{
                                      height:
                                        "38px"
                                    }}
                                    onClick={() =>
                                      setSearchText(
                                        ""
                                      )
                                    }
                                  >
                                    Clear
                                  </button>

                                </div>

                              )}

                            </div>

                          </div>

                        </div>


                        <div className="col-xl-6 col-lg-6 col-md-4 col-sm-12">

                          <div
                            className="d-flex align-items-end justify-content-md-end h-100"
                            style={{
                              gap:
                                "6px"
                            }}
                          >

                            <span
                              className="badge bg-primary"
                              style={{
                                padding:
                                  "8px 12px"
                              }}
                            >
                              Loaded:{" "}
                              {
                                students.length
                              }
                            </span>


                            {searchText && (

                              <span
                                className="badge bg-warning text-dark"
                                style={{
                                  padding:
                                    "8px 12px"
                                }}
                              >
                                Search Result:{" "}
                                {
                                  filteredStudents.length
                                }
                              </span>

                            )}

                          </div>

                        </div>

                      </div>

                    </div>

                  )}

                </div>


                {/* =================================================
                    SEMESTER SUMMARY
                ================================================= */}

                {hasLoadedStudents && (

                  <div className="row gutters mb-3">


                    <div className="col-xl-4 col-lg-4 col-md-6 col-sm-12">

                      <div className="alert alert-primary mb-2">

                        <strong>
                          Total Students in{" "}
                          {
                            filters.semesterOrYear
                          }:
                        </strong>{" "}

                        <span
                          style={{
                            fontSize:
                              "18px",

                            fontWeight:
                              "700"
                          }}
                        >
                          {
                            semesterStudentCount
                          }
                        </span>

                      </div>

                    </div>


                    <div className="col-xl-4 col-lg-4 col-md-6 col-sm-12">

                      <div className="alert alert-success mb-2">

                        <strong>
                          Students Loaded:
                        </strong>{" "}

                        <span
                          style={{
                            fontSize:
                              "18px",

                            fontWeight:
                              "700"
                          }}
                        >
                          {
                            students.length
                          }
                        </span>


                        {filters.section && (

                          <small>

                            {" "}in Section{" "}

                            {
                              filters.section
                            }

                          </small>

                        )}

                      </div>

                    </div>


                    <div className="col-xl-4 col-lg-4 col-md-12 col-sm-12">

                      <div className="alert alert-info mb-2">

                        <strong>
                          Selected for Promotion:
                        </strong>{" "}

                        <span
                          style={{
                            fontSize:
                              "18px",

                            fontWeight:
                              "700"
                          }}
                        >
                          {
                            selected.length
                          }
                        </span>

                      </div>

                    </div>

                  </div>

                )}


                {hasLoadedStudents &&
                  students.length ===
                    0 && (

                  <div className="alert alert-warning">

                    No active students found for the selected Semester / Year

                    {filters.section
                      ? ` and Section ${filters.section}`
                      : ""
                    }.

                  </div>

                )}

              </div>

            </div>


            {/* =================================================
                STUDENTS TABLE
            ================================================= */}

            {students.length >
              0 && (

              <div className="card mb-3">


                {/* ================= TABLE HEADER ================= */}

                <div className="card-header">

                  <div className="d-flex justify-content-between align-items-center flex-wrap">

                    <div className="card-title mb-0">

                      <u>
                        Students -{" "}
                        {
                          filters.semesterOrYear
                        }
                      </u>

                    </div>


                    <div
                      className="d-flex"
                      style={{
                        gap:
                          "5px"
                      }}
                    >

                      <span className="badge bg-success">

                        Loaded:{" "}
                        {
                          students.length
                        }

                      </span>


                      <span className="badge bg-primary">

                        Showing:{" "}
                        {
                          filteredStudents.length
                        }

                      </span>


                      <span className="badge bg-info">

                        Selected:{" "}
                        {
                          selected.length
                        }

                      </span>

                    </div>

                  </div>

                </div>


                <div className="card-body">


                  {/* =================================================
                      SEARCH AGAIN ABOVE TABLE
                  ================================================= */}

                  <div
                    className="row mb-3"
                  >

                    <div className="col-md-6">

                      <div className="input-group">

                        <div className="input-group-prepend">

                          <span className="input-group-text">
                            🔍
                          </span>

                        </div>


                        <input
                          type="text"
                          className="form-control"
                          placeholder="Quick search student..."
                          value={
                            searchText
                          }
                          onChange={
                            e =>
                              setSearchText(
                                e.target.value
                              )
                          }
                        />


                        {searchText && (

                          <div className="input-group-append">

                            <button
                              type="button"
                              className="btn btn-outline-secondary"
                              onClick={() =>
                                setSearchText(
                                  ""
                                )
                              }
                            >
                              Clear
                            </button>

                          </div>

                        )}

                      </div>

                    </div>


                    <div className="col-md-6 text-md-end mt-2 mt-md-0">

                      {canExport && (

                        <button
                          type="button"
                          className="btn btn-success btn-sm"
                          disabled={
                            filteredStudents.length ===
                            0
                          }
                          onClick={() =>
                            setShowExportModal(
                              true
                            )
                          }
                        >
                          Export Current List
                        </button>

                      )}

                    </div>

                  </div>


                  {/* =================================================
                      SEARCH RESULT INFO
                  ================================================= */}

                  {searchText && (

                    <div className="alert alert-light border py-2">

                      Search results for{" "}

                      <strong>
                        "{searchText}"
                      </strong>

                      :{" "}

                      <strong>
                        {
                          filteredStudents.length
                        }
                      </strong>

                      {" "}student(s) found.

                    </div>

                  )}


                  {/* =================================================
                      TABLE
                  ================================================= */}

                  <div
                    className="table-responsive"
                    style={{
                      overflowX:
                        "auto"
                    }}
                  >

                    <table
                      className="table table-bordered table-striped table-sm table-hover mb-0"
                      style={{
                        minWidth:
                          "1200px"
                      }}
                    >

                      <thead>

                        <tr>

                          <th
                            style={{
                              minWidth:
                                "50px",

                              textAlign:
                                "center"
                            }}
                          >

                            <input
                              type="checkbox"
                              checked={
                                allVisibleSelected
                              }
                              disabled={
                                !canEdit
                              }
                              onChange={
                                e =>
                                  toggleSelectAll(
                                    e.target.checked
                                  )
                              }
                            />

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
                            Section
                          </th>


                          {studentColumns.map(
                            column => (

                              <th
                                key={
                                  column
                                }
                                style={{
                                  minWidth:
                                    column ===
                                    "education"
                                      ? "300px"
                                      : "120px"
                                }}
                              >

                                {
                                  formatColumnLabel(
                                    column
                                  )
                                }

                              </th>

                            )
                          )}


                          <th
                            style={{
                              minWidth:
                                "120px"
                            }}
                          >
                            Last Promoted
                          </th>

                        </tr>

                      </thead>


                      <tbody>


                        {filteredStudents.map(
                          student => (

                            <tr
                              key={
                                student.id
                              }
                            >


                              <td className="text-center">

                                <input
                                  type="checkbox"
                                  checked={
                                    selected.includes(
                                      student.id
                                    )
                                  }
                                  disabled={
                                    !canEdit
                                  }
                                  onChange={() =>
                                    toggleSelectOne(
                                      student.id
                                    )
                                  }
                                />

                              </td>


                              <td>

                                {
                                  collegeMap[
                                    student.collegeId
                                  ] ||
                                  student.collegeName ||
                                  "-"
                                }

                              </td>


                              <td>

                                {
                                  departmentMap[
                                    student.departmentId
                                  ] ||
                                  student.departmentName ||
                                  "-"
                                }

                              </td>


                              <td>

                                {
                                  branchMap[
                                    student.branchId
                                  ] ||
                                  student.branchName ||
                                  "-"
                                }

                              </td>


                              <td>

                                {
                                  student.section ||
                                  "-"
                                }

                              </td>


                              {studentColumns.map(
                                column => (

                                  <td
                                    key={
                                      column
                                    }
                                    style={{

                                      whiteSpace:
                                        column ===
                                        "education"
                                          ? "normal"
                                          : "nowrap",

                                      minWidth:
                                        column ===
                                        "education"
                                          ? "300px"
                                          : "auto"

                                    }}
                                  >

                                    {
                                      formatStudentValue(
                                        column,
                                        student[
                                          column
                                        ]
                                      )
                                    }

                                  </td>

                                )
                              )}


                              <td>

                                {
                                  formatDateValue(
                                    student.lastPromotedOn
                                  )
                                }

                              </td>

                            </tr>

                          )
                        )}


                        {filteredStudents.length ===
                          0 && (

                          <tr>

                            <td
                              colSpan={
                                studentColumns.length +
                                6
                              }
                              className="text-center py-4"
                            >

                              No student found matching{" "}

                              <strong>
                                "{searchText}"
                              </strong>

                            </td>

                          </tr>

                        )}

                      </tbody>

                    </table>

                  </div>


                  {/* =================================================
                      PROMOTION
                  ================================================= */}

                  <div
                    className="mt-3 p-3"
                    style={{
                      border:
                        "1px solid #e5e8ed",

                      borderRadius:
                        "5px",

                      background:
                        "#f8f9fb"
                    }}
                  >

                    <div className="row align-items-end">


                      <div className="col-md-4">

                        <div className="form-group mb-2">

                          <label
                            style={{
                              fontWeight:
                                "600"
                            }}
                          >
                            Move Selected Students To
                          </label>


                          <select
                            className="form-control"
                            value={
                              moveTo
                            }
                            disabled={
                              !canEdit
                            }
                            onChange={
                              e =>
                                setMoveTo(
                                  e.target.value
                                )
                            }
                          >

                            <option value="">
                              Select Target Semester / Year
                            </option>


                            {academicUnits

                              .filter(
                                unit =>
                                  unit !==
                                  filters.semesterOrYear
                              )

                              .map(
                                (
                                  unit,
                                  index
                                ) => (

                                  <option
                                    key={
                                      index
                                    }
                                    value={
                                      unit
                                    }
                                  >

                                    {
                                      unit
                                    }

                                  </option>

                                )
                              )}

                          </select>

                        </div>

                      </div>


                      <div className="col-md-4">

                        <div className="form-group mb-2">

                          <button
                            type="button"
                            className="btn btn-primary w-100"
                            style={{
                              height:
                                "38px"
                            }}
                            disabled={
                              !canEdit ||
                              promoting ||
                              !moveTo ||
                              selected.length ===
                                0
                            }
                            onClick={
                              promoteStudents
                            }
                          >

                            {promoting
                              ? "Promoting..."
                              : `Promote Selected (${selected.length})`
                            }

                          </button>

                        </div>

                      </div>


                      <div className="col-md-4">

                        <div className="form-group mb-2">

                          <button
                            type="button"
                            className="btn btn-outline-primary w-100"
                            style={{
                              height:
                                "38px"
                            }}
                            disabled={
                              !canEdit ||
                              filteredStudents.length ===
                              0
                            }
                            onClick={() =>
                              toggleSelectAll(
                                !allVisibleSelected
                              )
                            }
                          >

                            {allVisibleSelected
                              ? `Unselect Visible (${filteredStudents.length})`
                              : `Select Visible (${filteredStudents.length})`
                            }

                          </button>

                        </div>

                      </div>

                    </div>

                  </div>

                </div>

              </div>

            )}


            {/* =================================================
                EXPORT MODAL
            ================================================= */}

            {showExportModal && canExport && (

              <div
                className="modal fade show d-block"
                style={{
                  background:
                    "#00000080",
                  overflowY:
                    "auto",
                  padding:
                    "12px"
                }}
              >

                <div className="modal-dialog modal-lg modal-dialog-scrollable">

                  <div className="modal-content">


                    {/* ================= HEADER ================= */}

                    <div className="modal-header">

                      <div>

                        <h5 className="modal-title mb-1">

                          Export Semester Students

                        </h5>


                        <small className="text-muted">

                          {
                            selectedCollegeName
                          }

                          {" | "}

                          {
                            selectedDepartmentName
                          }

                          {" | "}

                          {
                            selectedBranchName
                          }

                          {" | "}

                          {
                            filters.session
                          }

                          {" | "}

                          {
                            filters.semesterOrYear
                          }

                          {filters.section
                            ? ` | Section ${filters.section}`
                            : ""
                          }

                        </small>

                      </div>


                      <button
                        type="button"
                        className="btn-close"
                        onClick={() =>
                          setShowExportModal(
                            false
                          )
                        }
                      />

                    </div>


                    {/* ================= BODY ================= */}

                    <div className="modal-body">


                      <div className="row gutters mb-3">


                        <div className="col-md-4">

                          <div className="alert alert-primary mb-0">

                            <strong>
                              Total in Semester:
                            </strong>{" "}

                            {
                              semesterStudentCount
                            }

                          </div>

                        </div>


                        <div className="col-md-4">

                          <div className="alert alert-success mb-0">

                            <strong>
                              Loaded:
                            </strong>{" "}

                            {
                              students.length
                            }

                          </div>

                        </div>


                        <div className="col-md-4">

                          <div className="alert alert-info mb-0">

                            <strong>
                              To Export:
                            </strong>{" "}

                            {
                              filteredStudents.length
                            }

                          </div>

                        </div>

                      </div>


                      {searchText && (

                        <div className="alert alert-warning py-2">

                          Export will include only students matching:

                          {" "}

                          <strong>
                            "{searchText}"
                          </strong>

                        </div>

                      )}


                      <h6>
                        Select Fields to Export
                      </h6>


                      <div className="row">

                        {exportableColumns.map(
                          column => (

                            <div
                              className="col-md-4 mb-2"
                              key={
                                column.key
                              }
                            >

                              <div className="form-check">

                                <input
                                  type="checkbox"
                                  className="form-check-input"
                                  id={`export-${column.key}`}
                                  checked={
                                    exportColumns.includes(
                                      column.key
                                    )
                                  }
                                  onChange={() =>
                                    toggleExportColumn(
                                      column.key
                                    )
                                  }
                                />


                                <label
                                  className="form-check-label"
                                  htmlFor={`export-${column.key}`}
                                >

                                  {
                                    column.label
                                  }

                                </label>

                              </div>

                            </div>

                          )
                        )}

                      </div>


                      <hr />


                      <div className="d-flex justify-content-between align-items-center">

                        <div>

                          <button
                            type="button"
                            className="btn btn-outline-primary btn-sm me-2"
                            onClick={() =>
                              setExportColumns(

                                exportableColumns.map(
                                  item =>
                                    item.key
                                )

                              )
                            }
                          >
                            Select All
                          </button>


                          <button
                            type="button"
                            className="btn btn-outline-secondary btn-sm"
                            onClick={() =>
                              setExportColumns(
                                []
                              )
                            }
                          >
                            Clear All
                          </button>

                        </div>


                        <small className="text-muted">

                          {
                            exportColumns.length
                          } field(s) selected

                        </small>

                      </div>

                    </div>


                    {/* ================= FOOTER ================= */}

                    <div className="modal-footer">

                      <button
                        type="button"
                        className="btn btn-secondary"
                        onClick={() =>
                          setShowExportModal(
                            false
                          )
                        }
                      >
                        Cancel
                      </button>


                      <button
                        type="button"
                        className="btn btn-success"
                        disabled={
                          exportColumns.length ===
                            0 ||
                          filteredStudents.length ===
                            0
                        }
                        onClick={() => {

                          exportToExcel();

                          setShowExportModal(
                            false
                          );

                        }}
                      >
                        Export Excel
                      </button>


                      <button
                        type="button"
                        className="btn btn-danger"
                        disabled={
                          exportColumns.length ===
                            0 ||
                          filteredStudents.length ===
                            0
                        }
                        onClick={() => {

                          exportToPDF();

                          setShowExportModal(
                            false
                          );

                        }}
                      >
                        Export PDF
                      </button>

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


export default AdminSemesterMapping;
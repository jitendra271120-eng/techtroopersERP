import React, {
  useEffect,
  useMemo,
  useRef,
  useState
} from "react";

import {
  collection,
  getDocs,
  getDoc,
  deleteDoc,
  updateDoc,
  doc,
  serverTimestamp,
  query,
  where,
  writeBatch
} from "firebase/firestore";

import { onAuthStateChanged } from "firebase/auth";

import { auth, db } from "../firebase/firebase";

import * as XLSX from "xlsx";

import {
  usePagePermissions
} from "../hooks/usePagePermissions";


/* =========================================================
   SUBJECT TYPES
========================================================= */

const SUBJECT_TYPES = [
  "Theory",
  "Laboratory",
  "Tutorial",
  "Project",
  "Seminar",
  "Elective",
  "Open Elective",
  "Professional Elective",
  "Minor",
  "Major",
  "Internship",
  "Industrial Training",
  "MOOC",
  "Value Added Course"
];


/* =========================================================
   EMPTY FORM
========================================================= */

const emptyForm = {

  collegeId: "",

  departmentId: "",

  branchId: "",

  session: "",

  schemeValue: "",

  section: "",

  subjectName: "",

  subjectCode: "",

  subjectType: "Theory",

  credits: "",

  status: "Active"

};


const normalizeRole = value => {

  return String(
    value || ""
  )
    .trim()
    .toLowerCase()
    .replace(
      /[\\s_-]/g,
      ""
    );

};


const modalOverlayStyle = {

  position: "fixed",

  inset: 0,

  zIndex: 1055,

  background:
    "rgba(0,0,0,0.55)",

  padding: "12px",

  overflow: "hidden"

};


const modalDialogStyle = {

  width: "100%",

  height:
    "calc(100vh - 24px)",

  maxHeight:
    "calc(100dvh - 24px)",

  margin: "0 auto",

  display: "flex"

};


const modalContentStyle = {

  width: "100%",

  height: "100%",

  maxHeight: "100%",

  display: "flex",

  flexDirection:
    "column",

  overflow: "hidden"

};


const modalHeaderStyle = {

  flex: "0 0 auto"

};


const modalBodyStyle = {

  flex: "1 1 auto",

  minHeight: 0,

  overflowY: "auto",

  overflowX: "hidden",

  WebkitOverflowScrolling:
    "touch"

};


const modalFooterStyle = {

  flex: "0 0 auto",

  position: "sticky",

  bottom: 0,

  zIndex: 3,

  background: "#fff",

  display: "flex",

  flexWrap: "wrap",

  gap: "6px",

  paddingBottom:
    "max(12px, env(safe-area-inset-bottom))"

};


const closeButtonStyle = {

  border: "none",

  background:
    "transparent",

  color: "inherit",

  fontSize: "28px",

  fontWeight: "700",

  lineHeight: "1",

  padding: "0 4px",

  cursor: "pointer"

};


const AdminSubjectCreationPage = () => {

  /* =========================================================
     PAGE PERMISSIONS
  ========================================================= */

  const {

    activeRole,

    pagePath,

    loading:
      permissionLoading,

    error:
      permissionError,

    canView,

    canAdd,

    canEdit,

    canDelete,

    canImport,

    canExport,

    canDownload

  } = usePagePermissions();


  const isSuperAdmin =
    normalizeRole(
      activeRole
    ) ===
    "superadmin";


  /* =========================================================
     CURRENT ERP USER / COLLEGE SCOPE
  ========================================================= */

  const [
    currentERPUser,
    setCurrentERPUser
  ] = useState(null);


  const [
    currentUserLoading,
    setCurrentUserLoading
  ] = useState(true);


  const [
    scopeError,
    setScopeError
  ] = useState("");


  const currentUserCollegeId =

    currentERPUser?.collegeId ||

    currentERPUser?.college ||

    "";

  /* =========================================================
     MASTER DATA
  ========================================================= */

  const [colleges, setColleges] = useState([]);

  const [departments, setDepartments] = useState([]);

  const [branches, setBranches] = useState([]);

  const [sessions, setSessions] = useState([]);

  const [sections, setSections] = useState([]);

  const [subjects, setSubjects] = useState([]);


  /* =========================================================
     SCHEME
  ========================================================= */

  const [schemeType, setSchemeType] = useState("");

  const [schemeValues, setSchemeValues] = useState([]);


  /* =========================================================
     FORM
  ========================================================= */

  const [form, setForm] = useState(emptyForm);

  const [editId, setEditId] = useState(null);

  const [
    originalEditSubject,
    setOriginalEditSubject
  ] = useState(null);

  const [loading, setLoading] = useState(false);


  /* =========================================================
     SEARCH
  ========================================================= */

  const [searchText, setSearchText] = useState("");


  /* =========================================================
     EXPORT
  ========================================================= */

  const [
    showExportModal,
    setShowExportModal
  ] = useState(false);


  const exportableColumns = [

    {
      key: "collegeName",
      label: "College"
    },

    {
      key: "departmentName",
      label: "Department"
    },

    {
      key: "branchName",
      label: "Branch"
    },

    {
      key: "session",
      label: "Session"
    },

    {
      key: "schemeType",
      label: "Academic Mode"
    },

    {
      key: "schemeValue",
      label: "Semester / Year"
    },

    {
      key: "sectionDisplay",
      label: "Section"
    },

    {
      key: "subjectName",
      label: "Subject Name"
    },

    {
      key: "subjectCode",
      label: "Subject Code"
    },

    {
      key: "subjectType",
      label: "Subject Type"
    },

    {
      key: "credits",
      label: "Credits"
    },

    {
      key: "status",
      label: "Status"
    }

  ];


  const [
    exportColumns,
    setExportColumns
  ] = useState(
    exportableColumns.map(
      item => item.key
    )
  );


  /* =========================================================
     EXCEL IMPORT
  ========================================================= */

  const excelFileRef = useRef(null);

  const [
    showImportModal,
    setShowImportModal
  ] = useState(false);

  const [
    importFileName,
    setImportFileName
  ] = useState("");

  const [
    importRows,
    setImportRows
  ] = useState([]);

  const [
    importing,
    setImporting
  ] = useState(false);

  const [
    importProgress,
    setImportProgress
  ] = useState({
    current: 0,
    total: 0
  });


  /* =========================================================
     CURRENT ERP USER
  ========================================================= */

  useEffect(() => {

    const unsubscribe =
      onAuthStateChanged(

        auth,

        async firebaseUser => {

          setCurrentUserLoading(
            true
          );

          setScopeError("");

          if (!firebaseUser) {

            setCurrentERPUser(
              null
            );

            setCurrentUserLoading(
              false
            );

            return;

          }


          try {

            let userData =
              null;


            const directSnapshot =
              await getDoc(

                doc(
                  db,
                  "users",
                  firebaseUser.uid
                )

              );


            if (
              directSnapshot.exists()
            ) {

              userData = {

                id:
                  directSnapshot.id,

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


              if (
                !userSnapshot.empty
              ) {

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


            setCurrentERPUser(
              null
            );


            setScopeError(
              "Unable to determine the logged-in user's college."
            );

          } finally {

            setCurrentUserLoading(
              false
            );

          }

        }

      );


    return () => {

      unsubscribe();

    };

  }, []);


  /* =========================================================
     ROLE / COLLEGE SCOPED INITIAL LOAD
  ========================================================= */

  useEffect(() => {

    if (
      permissionLoading ||
      currentUserLoading
    ) {

      return;

    }


    if (!canView) {

      setColleges([]);

      setSubjects([]);

      return;

    }


    if (
      !isSuperAdmin &&
      !currentUserCollegeId
    ) {

      setScopeError(
        "No college is assigned to your ERP user account."
      );

      setColleges([]);

      setSubjects([]);

      return;

    }


    const loadPageData =
      async () => {

        try {

          setLoading(true);

          setScopeError("");


          await Promise.all([

            fetchColleges(),

            fetchSubjects()

          ]);


          if (
            !isSuperAdmin
          ) {

            setForm(prev => ({

              ...prev,

              collegeId:
                currentUserCollegeId,

              departmentId: "",

              branchId: "",

              session: "",

              schemeValue: "",

              section: ""

            }));


            setDepartments([]);

            setBranches([]);

            setSessions([]);

            setSections([]);

            setSchemeType("");

            setSchemeValues([]);

            setSearchText("");

            setEditId(null);

            setOriginalEditSubject(
              null
            );


            await fetchDepartments(
              currentUserCollegeId
            );

          } else {

            setForm(
              emptyForm
            );

            setDepartments([]);

            setBranches([]);

            setSessions([]);

            setSections([]);

            setSchemeType("");

            setSchemeValues([]);

            setSearchText("");

            setEditId(null);

            setOriginalEditSubject(
              null
            );

          }

        } catch (error) {

          console.error(
            "Subject page load error:",
            error
          );

        } finally {

          setLoading(false);

        }

      };


    loadPageData();

  }, [

    permissionLoading,

    currentUserLoading,

    canView,

    activeRole,

    isSuperAdmin,

    currentUserCollegeId

  ]);


  /* =========================================================
     CLOSE MODALS / EDIT MODE IF PERMISSIONS CHANGE
  ========================================================= */

  useEffect(() => {

    if (!canEdit && editId) {

      clearSubjectFields();

    }


    if (!canExport) {

      setShowExportModal(
        false
      );

    }


    if (!canImport) {

      setShowImportModal(
        false
      );

    }

  }, [

    activeRole,

    canEdit,

    canExport,

    canImport

  ]);


  /* =========================================================
     HELPERS
  ========================================================= */

  const normalizeText = value => {

    return String(
      value ?? ""
    )
      .trim()
      .toLowerCase();

  };


  const getSchemeLabel = type => {

    return normalizeText(type) === "year"
      ? "Year"
      : "Semester";

  };


  /* =========================================================
     FETCH COLLEGES
  ========================================================= */

  const fetchColleges = async () => {

    try {

      let data = [];


      if (
        isSuperAdmin
      ) {

        const snap =
          await getDocs(

            collection(
              db,
              "colleges"
            )

          );


        data =
          snap.docs.map(d => ({

            id: d.id,

            ...d.data()

          }));

      } else {

        if (
          !currentUserCollegeId
        ) {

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


        if (
          directSnapshot.exists()
        ) {

          data = [

            {

              id:
                directSnapshot.id,

              ...directSnapshot.data()

            }

          ];

        } else {

          const fallbackQuery =
            query(

              collection(
                db,
                "colleges"
              ),

              where(
                "code",
                "==",
                currentUserCollegeId
              )

            );


          const fallbackSnapshot =
            await getDocs(
              fallbackQuery
            );


          data =
            fallbackSnapshot.docs.map(
              d => ({

                id: d.id,

                ...d.data()

              })
            );

        }

      }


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


    try {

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

    if (!departmentId) {

      setBranches([]);

      return [];

    }


    try {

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

    if (!branchId) {

      setSessions([]);

      setSections([]);

      return [];

    }


    try {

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


      data.sort(
        (a, b) =>
          String(
            a.session || ""
          ).localeCompare(
            String(
              b.session || ""
            )
          )
      );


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
     FETCH SUBJECTS
  ========================================================= */

  const fetchSubjects = async () => {

    try {

      let snap;


      if (
        isSuperAdmin
      ) {

        snap =
          await getDocs(

            collection(
              db,
              "subjects"
            )

          );

      } else {

        if (
          !currentUserCollegeId
        ) {

          setSubjects([]);

          return [];

        }


        const subjectQuery =
          query(

            collection(
              db,
              "subjects"
            ),

            where(
              "collegeId",
              "==",
              currentUserCollegeId
            )

          );


        snap =
          await getDocs(
            subjectQuery
          );

      }


      const data =
        snap.docs.map(d => ({

          id: d.id,

          ...d.data()

        }));


      setSubjects(data);


      return data;

    } catch (error) {

      console.error(
        "Subject Error:",
        error
      );


      setSubjects([]);


      return [];

    }

  };


  /* =========================================================
     NORMALIZE SECTIONS
  ========================================================= */

  const normalizeSections = sectionData => {

    if (
      !Array.isArray(
        sectionData
      )
    ) {

      return [];

    }


    const values =
      sectionData

        .map(section => {

          if (
            typeof section === "string" ||
            typeof section === "number"
          ) {

            return String(
              section
            ).trim();

          }


          if (
            section &&
            typeof section === "object"
          ) {

            return String(

              section.name ||

              section.section ||

              section.value ||

              section.label ||

              ""

            ).trim();

          }


          return "";

        })

        .filter(Boolean);


    return [
      ...new Set(values)
    ];

  };


  /* =========================================================
     GET SECTIONS
  ========================================================= */

  const getSectionsFromSession = (
    sessionDocument,
    selectedSchemeValue = ""
  ) => {

    if (!sessionDocument) {

      return [];

    }


    if (
      selectedSchemeValue &&
      sessionDocument.sectionsByScheme &&
      Array.isArray(
        sessionDocument.sectionsByScheme[
          selectedSchemeValue
        ]
      )
    ) {

      return normalizeSections(

        sessionDocument.sectionsByScheme[
          selectedSchemeValue
        ]

      );

    }


    if (
      selectedSchemeValue &&
      sessionDocument.schemeSections &&
      Array.isArray(
        sessionDocument.schemeSections[
          selectedSchemeValue
        ]
      )
    ) {

      return normalizeSections(

        sessionDocument.schemeSections[
          selectedSchemeValue
        ]

      );

    }


    if (
      Array.isArray(
        sessionDocument.sections
      )
    ) {

      return normalizeSections(
        sessionDocument.sections
      );

    }


    return [];

  };


  /* =========================================================
     COLLEGE CHANGE
  ========================================================= */

  const handleCollegeChange = async e => {

    if (
      !isSuperAdmin
    ) {

      return;

    }


    const collegeId =
      e.target.value;


    setForm(prev => ({

      ...prev,

      collegeId,

      departmentId: "",

      branchId: "",

      session: "",

      schemeValue: "",

      section: ""

    }));


    setDepartments([]);

    setBranches([]);

    setSessions([]);

    setSections([]);

    setSchemeType("");

    setSchemeValues([]);

    setSearchText("");

    setEditId(null);

    setOriginalEditSubject(null);


    if (collegeId) {

      await fetchDepartments(
        collegeId
      );

    }

  };


  /* =========================================================
     DEPARTMENT CHANGE
  ========================================================= */

  const handleDepartmentChange = async e => {

    const departmentId =
      e.target.value;


    const department =
      departments.find(
        item =>
          item.id ===
          departmentId
      );


    setSchemeType(
      department?.schemeType ||
      ""
    );


    setSchemeValues(

      Array.isArray(
        department?.schemeValues
      )
        ? department.schemeValues
        : []

    );


    setForm(prev => ({

      ...prev,

      departmentId,

      branchId: "",

      session: "",

      schemeValue: "",

      section: ""

    }));


    setBranches([]);

    setSessions([]);

    setSections([]);

    setSearchText("");

    setEditId(null);

    setOriginalEditSubject(null);


    if (departmentId) {

      await fetchBranches(
        departmentId
      );

    }

  };


  /* =========================================================
     BRANCH CHANGE
  ========================================================= */

  const handleBranchChange = async e => {

    const branchId =
      e.target.value;


    setForm(prev => ({

      ...prev,

      branchId,

      session: "",

      schemeValue: "",

      section: ""

    }));


    setSessions([]);

    setSections([]);

    setSearchText("");

    setEditId(null);

    setOriginalEditSubject(null);


    if (branchId) {

      await fetchSessions(
        branchId
      );

    }

  };


  /* =========================================================
     SESSION CHANGE
  ========================================================= */

  const handleSessionChange = e => {

    const sessionValue =
      e.target.value;


    const selectedSession =
      sessions.find(
        item =>
          normalizeText(
            item.session
          ) ===
          normalizeText(
            sessionValue
          )
      );


    setSections(
      getSectionsFromSession(
        selectedSession
      )
    );


    setForm(prev => ({

      ...prev,

      session:
        sessionValue,

      schemeValue: "",

      section: ""

    }));


    setSearchText("");

    setEditId(null);

    setOriginalEditSubject(null);

  };


  /* =========================================================
     SEMESTER / YEAR CHANGE
  ========================================================= */

  const handleSchemeValueChange = e => {

    const schemeValue =
      e.target.value;


    const selectedSession =
      sessions.find(
        item =>
          normalizeText(
            item.session
          ) ===
          normalizeText(
            form.session
          )
      );


    setSections(

      getSectionsFromSession(
        selectedSession,
        schemeValue
      )

    );


    setForm(prev => ({

      ...prev,

      schemeValue,

      section: ""

    }));


    setSearchText("");

    setEditId(null);

    setOriginalEditSubject(null);

  };


  /* =========================================================
     SECTION CHANGE
  ========================================================= */

  const handleSectionChange = e => {

    setForm(prev => ({

      ...prev,

      section:
        e.target.value

    }));


    setSearchText("");

  };


  /* =========================================================
     NORMAL FORM CHANGE
  ========================================================= */

  const handleChange = e => {

    const {
      name,
      value
    } = e.target;


    setForm(prev => ({

      ...prev,

      [name]:
        value

    }));

  };


  /* =========================================================
     RESET
  ========================================================= */

  const resetForm = () => {

    setForm({

      ...emptyForm,

      collegeId:
        isSuperAdmin
          ? ""
          : currentUserCollegeId

    });


    setDepartments([]);

    setBranches([]);

    setSessions([]);

    setSections([]);

    setSchemeType("");

    setSchemeValues([]);

    setEditId(null);

    setOriginalEditSubject(null);

    setSearchText("");


    if (
      !isSuperAdmin &&
      currentUserCollegeId
    ) {

      fetchDepartments(
        currentUserCollegeId
      );

    }

  };


  /* =========================================================
     CLEAR SUBJECT FIELDS ONLY
  ========================================================= */

  const clearSubjectFields = () => {

    setForm(prev => ({

      ...prev,

      subjectName: "",

      subjectCode: "",

      subjectType: "Theory",

      credits: "",

      status: "Active"

    }));


    setEditId(null);

    setOriginalEditSubject(null);

  };


  /* =========================================================
     ACADEMIC SELECTION
  ========================================================= */

  const academicSelectionComplete =
    Boolean(

      form.collegeId &&

      form.departmentId &&

      form.branchId &&

      form.session &&

      form.schemeValue &&

      form.section

    );


  /* =========================================================
     TARGET SECTIONS
  ========================================================= */

  const getTargetSections = sectionValue => {

    if (!sectionValue) {

      return [];

    }


    if (
      sectionValue === "ALL"
    ) {

      return [
        ...sections
      ];

    }


    return [
      sectionValue
    ];

  };


  /* =========================================================
     VALIDATE FORM
  ========================================================= */

  const validateForm = () => {

    if (
      !isSuperAdmin &&
      form.collegeId !==
        currentUserCollegeId
    ) {

      alert(
        "You cannot manage subjects for another college"
      );

      return false;

    }


    if (!form.collegeId) {

      alert(
        "Please select College"
      );

      return false;

    }


    if (!form.departmentId) {

      alert(
        "Please select Department"
      );

      return false;

    }


    if (!form.branchId) {

      alert(
        "Please select Branch"
      );

      return false;

    }


    if (!form.session) {

      alert(
        "Please select Session"
      );

      return false;

    }


    if (!form.schemeValue) {

      alert(
        `Please select ${getSchemeLabel(
          schemeType
        )}`
      );

      return false;

    }


    if (!form.section) {

      alert(
        "Please select Section"
      );

      return false;

    }


    if (
      form.section === "ALL" &&
      sections.length === 0
    ) {

      alert(
        "No sections available"
      );

      return false;

    }


    if (
      !form.subjectName.trim()
    ) {

      alert(
        "Please enter Subject Name"
      );

      return false;

    }


    if (
      !form.subjectCode.trim()
    ) {

      alert(
        "Please enter Subject Code"
      );

      return false;

    }


    if (
      form.credits === "" ||
      Number.isNaN(
        Number(
          form.credits
        )
      ) ||
      Number(
        form.credits
      ) < 0
    ) {

      alert(
        "Please enter valid Credits"
      );

      return false;

    }


    return true;

  };


  /* =========================================================
     DUPLICATE CHECK
  ========================================================= */

  const subjectAlreadyExists = (
    sectionValue,
    ignoreIds = []
  ) => {

    return subjects.some(
      subject => {

        if (
          ignoreIds.includes(
            subject.id
          )
        ) {

          return false;

        }


        return (

          subject.collegeId ===
            form.collegeId &&

          subject.departmentId ===
            form.departmentId &&

          subject.branchId ===
            form.branchId &&

          normalizeText(
            subject.session
          ) ===
            normalizeText(
              form.session
            ) &&

          normalizeText(
            subject.schemeValue
          ) ===
            normalizeText(
              form.schemeValue
            ) &&

          normalizeText(
            subject.section
          ) ===
            normalizeText(
              sectionValue
            ) &&

          normalizeText(
            subject.subjectCode
          ) ===
            normalizeText(
              form.subjectCode
            )

        );

      }
    );

  };


  /* =========================================================
     ADD SUBJECT
  ========================================================= */

  const handleSubmit = async e => {

    e.preventDefault();


    if (!canAdd) {

      alert(
        "You do not have Add permission."
      );

      return;

    }


    if (
      !validateForm()
    ) {

      return;

    }


    try {

      setLoading(true);


      const college =
        colleges.find(
          item =>
            item.id ===
            form.collegeId
        );


      const department =
        departments.find(
          item =>
            item.id ===
            form.departmentId
        );


      const branch =
        branches.find(
          item =>
            item.id ===
            form.branchId
        );


      const targetSections =
        getTargetSections(
          form.section
        );


      const duplicateSections =
        targetSections.filter(
          section =>
            subjectAlreadyExists(
              section
            )
        );


      if (
        duplicateSections.length
      ) {

        alert(

          `Subject Code "${form.subjectCode}" already exists in Section(s): ${duplicateSections.join(
            ", "
          )}`

        );


        return;

      }


      const batch =
        writeBatch(db);


      targetSections.forEach(
        sectionValue => {

          const subjectRef =
            doc(
              collection(
                db,
                "subjects"
              )
            );


          batch.set(
            subjectRef,
            {

              collegeId:
                form.collegeId,

              collegeName:
                college?.name || "",

              departmentId:
                form.departmentId,

              departmentName:
                department?.name || "",

              branchId:
                form.branchId,

              branchName:
                branch?.name || "",

              session:
                form.session,

              schemeType,

              schemeValue:
                form.schemeValue,

              section:
                sectionValue,

              subjectName:
                form.subjectName.trim(),

              subjectCode:
                form.subjectCode.trim(),

              subjectType:
                form.subjectType,

              credits:
                Number(
                  form.credits
                ),

              status:
                form.status,

              createdAt:
                serverTimestamp(),

              updatedAt:
                serverTimestamp()

            }
          );

        }
      );


      await batch.commit();


      if (
        form.section === "ALL"
      ) {

        alert(

          `Subject added successfully in Sections: ${targetSections.join(
            ", "
          )}`

        );

      } else {

        alert(
          `Subject added successfully in Section ${form.section}`
        );

      }


      clearSubjectFields();


      await fetchSubjects();

    } catch (error) {

      console.error(
        "Add Subject Error:",
        error
      );


      alert(
        error.message ||
        "Unable to add subject"
      );

    } finally {

      setLoading(false);

    }

  };


  /* =========================================================
     GET ORIGINAL SUBJECT GROUP
  ========================================================= */

  const getOriginalSubjectGroup = () => {

    if (
      !originalEditSubject
    ) {

      return [];

    }


    return subjects.filter(
      subject =>

        subject.collegeId ===
          originalEditSubject.collegeId &&

        subject.departmentId ===
          originalEditSubject.departmentId &&

        subject.branchId ===
          originalEditSubject.branchId &&

        normalizeText(
          subject.session
        ) ===
          normalizeText(
            originalEditSubject.session
          ) &&

        normalizeText(
          subject.schemeValue
        ) ===
          normalizeText(
            originalEditSubject.schemeValue
          ) &&

        normalizeText(
          subject.subjectCode
        ) ===
          normalizeText(
            originalEditSubject.subjectCode
          )

    );

  };


  /* =========================================================
     EDIT SUBJECT

     groupSections comes from grouped table.
  ========================================================= */

  const handleEdit = async (
    subject,
    groupSections = []
  ) => {

    if (!canEdit) {

      alert(
        "You do not have Edit permission."
      );

      return;

    }


    if (
      !isSuperAdmin &&
      subject?.collegeId !==
        currentUserCollegeId
    ) {

      alert(
        "You cannot edit a subject from another college."
      );

      return;

    }


    try {

      setLoading(true);


      const departmentList =
        await fetchDepartments(
          subject.collegeId
        );


      const selectedDepartment =
        departmentList.find(
          item =>
            item.id ===
            subject.departmentId
        );


      setSchemeType(

        selectedDepartment?.schemeType ||

        subject.schemeType ||

        ""

      );


      setSchemeValues(

        Array.isArray(
          selectedDepartment?.schemeValues
        )
          ? selectedDepartment.schemeValues
          : []

      );


      await fetchBranches(
        subject.departmentId
      );


      const sessionList =
        await fetchSessions(
          subject.branchId
        );


      const selectedSession =
        sessionList.find(
          item =>
            normalizeText(
              item.session
            ) ===
            normalizeText(
              subject.session
            )
        );


      let availableSections =
        getSectionsFromSession(
          selectedSession,
          subject.schemeValue
        );


      if (
        subject.section &&
        !availableSections.some(
          item =>
            normalizeText(
              item
            ) ===
            normalizeText(
              subject.section
            )
        )
      ) {

        availableSections.push(
          subject.section
        );

      }


      availableSections = [
        ...new Set(
          availableSections
        )
      ];


      setSections(
        availableSections
      );


      /*
       * If grouped row contains every available section,
       * automatically select All Sections during Edit.
       */

      const coversAllSections =

        groupSections.length > 1 &&

        availableSections.length > 0 &&

        availableSections.every(
          section =>
            groupSections.some(
              groupedSection =>
                normalizeText(
                  groupedSection
                ) ===
                normalizeText(
                  section
                )
            )
        );


      setForm({

        collegeId:
          subject.collegeId || "",

        departmentId:
          subject.departmentId || "",

        branchId:
          subject.branchId || "",

        session:
          subject.session || "",

        schemeValue:
          subject.schemeValue || "",

        section:
          coversAllSections
            ? "ALL"
            : subject.section || "",

        subjectName:
          subject.subjectName || "",

        subjectCode:
          subject.subjectCode || "",

        subjectType:
          subject.subjectType || "Theory",

        credits:
          subject.credits ?? "",

        status:
          subject.status || "Active"

      });


      setOriginalEditSubject({
        ...subject
      });


      setEditId(
        subject.id
      );


      setSearchText("");


      window.scrollTo({
        top: 0,
        behavior: "smooth"
      });

    } catch (error) {

      console.error(
        "Edit Error:",
        error
      );


      alert(
        "Unable to load subject"
      );

    } finally {

      setLoading(false);

    }

  };


  /* =========================================================
     UPDATE SUBJECT
  ========================================================= */

  const handleUpdate = async e => {

    e.preventDefault();


    if (!canEdit) {

      alert(
        "You do not have Edit permission."
      );

      return;

    }


    if (
      !validateForm()
    ) {

      return;

    }


    if (
      !editId ||
      !originalEditSubject
    ) {

      return;

    }


    try {

      setLoading(true);


      const college =
        colleges.find(
          item =>
            item.id ===
            form.collegeId
        );


      const department =
        departments.find(
          item =>
            item.id ===
            form.departmentId
        );


      const branch =
        branches.find(
          item =>
            item.id ===
            form.branchId
        );


      /* =====================================================
         UPDATE ALL SECTIONS
      ===================================================== */

      if (
        form.section === "ALL"
      ) {

        const targetSections =
          [...sections];


        if (
          targetSections.length === 0
        ) {

          alert(
            "No sections available"
          );

          return;

        }


        const originalGroup =
          getOriginalSubjectGroup();


        const originalGroupIds =
          originalGroup.map(
            item =>
              item.id
          );


        const conflictingSections =
          targetSections.filter(
            section =>
              subjectAlreadyExists(
                section,
                originalGroupIds
              )
          );


        if (
          conflictingSections.length
        ) {

          alert(

            `Subject Code "${form.subjectCode}" already belongs to another subject in Section(s): ${conflictingSections.join(
              ", "
            )}`

          );


          return;

        }


        if (
          !window.confirm(

            `Update subject in all sections?\n\n${targetSections.join(
              ", "
            )}`

          )
        ) {

          return;

        }


        const batch =
          writeBatch(db);


        targetSections.forEach(
          sectionValue => {

            const existingRecord =
              originalGroup.find(
                subject =>
                  normalizeText(
                    subject.section
                  ) ===
                  normalizeText(
                    sectionValue
                  )
              );


            const updateData = {

              collegeId:
                form.collegeId,

              collegeName:
                college?.name || "",

              departmentId:
                form.departmentId,

              departmentName:
                department?.name || "",

              branchId:
                form.branchId,

              branchName:
                branch?.name || "",

              session:
                form.session,

              schemeType,

              schemeValue:
                form.schemeValue,

              section:
                sectionValue,

              subjectName:
                form.subjectName.trim(),

              subjectCode:
                form.subjectCode.trim(),

              subjectType:
                form.subjectType,

              credits:
                Number(
                  form.credits
                ),

              status:
                form.status,

              updatedAt:
                serverTimestamp()

            };


            if (
              existingRecord
            ) {

              batch.update(

                doc(
                  db,
                  "subjects",
                  existingRecord.id
                ),

                updateData

              );

            } else {

              const newRef =
                doc(
                  collection(
                    db,
                    "subjects"
                  )
                );


              batch.set(
                newRef,
                {

                  ...updateData,

                  createdAt:
                    serverTimestamp()

                }
              );

            }

          }
        );


        await batch.commit();


        alert(

          `Subject updated successfully in Sections: ${targetSections.join(
            ", "
          )}`

        );


        setForm(prev => ({

          ...prev,

          section: "ALL",

          subjectName: "",

          subjectCode: "",

          subjectType: "Theory",

          credits: "",

          status: "Active"

        }));


        setEditId(null);

        setOriginalEditSubject(null);

        setSearchText("");


        await fetchSubjects();


        return;

      }


      /* =====================================================
         UPDATE SINGLE SECTION
      ===================================================== */

      if (
        subjectAlreadyExists(
          form.section,
          [editId]
        )
      ) {

        alert(

          `Subject Code "${form.subjectCode}" already exists in Section ${form.section}`

        );


        return;

      }


      await updateDoc(

        doc(
          db,
          "subjects",
          editId
        ),

        {

          collegeId:
            form.collegeId,

          collegeName:
            college?.name || "",

          departmentId:
            form.departmentId,

          departmentName:
            department?.name || "",

          branchId:
            form.branchId,

          branchName:
            branch?.name || "",

          session:
            form.session,

          schemeType,

          schemeValue:
            form.schemeValue,

          section:
            form.section,

          subjectName:
            form.subjectName.trim(),

          subjectCode:
            form.subjectCode.trim(),

          subjectType:
            form.subjectType,

          credits:
            Number(
              form.credits
            ),

          status:
            form.status,

          updatedAt:
            serverTimestamp()

        }

      );


      alert(
        `Subject updated successfully in Section ${form.section}`
      );


      clearSubjectFields();


      await fetchSubjects();

    } catch (error) {

      console.error(
        "Update Error:",
        error
      );


      alert(
        error.message ||
        "Unable to update subject"
      );

    } finally {

      setLoading(false);

    }

  };


  /* =========================================================
     DELETE SUBJECT
  ========================================================= */

  const handleDelete = async id => {

    if (!canDelete) {

      alert(
        "You do not have Delete permission."
      );

      return;

    }


    const subjectToDelete =
      subjects.find(
        subject =>
          subject.id === id
      );


    if (
      !isSuperAdmin &&
      subjectToDelete?.collegeId !==
        currentUserCollegeId
    ) {

      alert(
        "You cannot delete a subject from another college."
      );

      return;

    }


    if (
      !window.confirm(
        "Delete this subject?"
      )
    ) {

      return;

    }


    try {

      await deleteDoc(

        doc(
          db,
          "subjects",
          id
        )

      );


      if (
        editId === id
      ) {

        clearSubjectFields();

      }


      await fetchSubjects();


      alert(
        "Subject deleted successfully"
      );

    } catch (error) {

      console.error(
        "Delete Error:",
        error
      );


      alert(
        error.message ||
        "Unable to delete subject"
      );

    }

  };


  /* =========================================================
     FILTER RAW SUBJECT RECORDS
  ========================================================= */

  const academicFilteredSubjects =
    useMemo(() => {

      if (
        !academicSelectionComplete
      ) {

        return [];

      }


      return subjects.filter(
        subject => {

          const sectionMatch =

            form.section === "ALL"

              ? true

              : normalizeText(
                  subject.section
                ) ===
                normalizeText(
                  form.section
                );


          return (

            subject.collegeId ===
              form.collegeId &&

            subject.departmentId ===
              form.departmentId &&

            subject.branchId ===
              form.branchId &&

            normalizeText(
              subject.session
            ) ===
              normalizeText(
                form.session
              ) &&

            normalizeText(
              subject.schemeValue
            ) ===
              normalizeText(
                form.schemeValue
              ) &&

            sectionMatch

          );

        }
      );

    }, [

      subjects,

      academicSelectionComplete,

      form.collegeId,

      form.departmentId,

      form.branchId,

      form.session,

      form.schemeValue,

      form.section

    ]);


  /* =========================================================
     GROUP IDENTICAL SUBJECTS ACROSS SECTIONS

     This fixes the awkward display.

     Example:

     A  Programming in C
     B  Programming in C

     becomes:

     A, B  Programming in C
  ========================================================= */

  const groupedSubjects =
    useMemo(() => {

      /*
       * For individual Section A/B/C,
       * no grouping is necessary.
       */

      if (
        form.section !== "ALL"
      ) {

        return academicFilteredSubjects.map(
          subject => ({

            ...subject,

            representative:
              subject,

            sectionList: [
              subject.section
            ],

            sectionDisplay:
              subject.section || "-",

            recordIds: [
              subject.id
            ]

          })
        );

      }


      const groups = {};


      academicFilteredSubjects.forEach(
        subject => {

          /*
           * Include all important subject fields.
           *
           * Therefore rows are merged only when
           * they are actually identical.
           */

          const key = [

            normalizeText(
              subject.subjectCode
            ),

            normalizeText(
              subject.subjectName
            ),

            normalizeText(
              subject.subjectType
            ),

            String(
              subject.credits ?? ""
            ),

            normalizeText(
              subject.status
            )

          ].join("||");


          if (
            !groups[
              key
            ]
          ) {

            groups[
              key
            ] = {

              ...subject,

              representative:
                subject,

              sectionList: [],

              recordIds: []

            };

          }


          if (
            subject.section &&
            !groups[
              key
            ].sectionList.some(
              section =>
                normalizeText(
                  section
                ) ===
                normalizeText(
                  subject.section
                )
            )
          ) {

            groups[
              key
            ].sectionList.push(
              subject.section
            );

          }


          groups[
            key
          ].recordIds.push(
            subject.id
          );

        }
      );


      return Object.values(
        groups
      ).map(
        group => {

          /*
           * Keep Section order according to
           * master Section list.
           */

          const orderedSections =
            [...group.sectionList].sort(
              (a, b) => {

                const indexA =
                  sections.findIndex(
                    section =>
                      normalizeText(
                        section
                      ) ===
                      normalizeText(
                        a
                      )
                  );


                const indexB =
                  sections.findIndex(
                    section =>
                      normalizeText(
                        section
                      ) ===
                      normalizeText(
                        b
                      )
                  );


                if (
                  indexA !== -1 &&
                  indexB !== -1
                ) {

                  return indexA - indexB;

                }


                return String(a)
                  .localeCompare(
                    String(b)
                  );

              }
            );


          return {

            ...group,

            sectionList:
              orderedSections,

            sectionDisplay:
              orderedSections.join(
                ", "
              )

          };

        }
      );

    }, [
      academicFilteredSubjects,
      form.section,
      sections
    ]);


  /* =========================================================
     SEARCH GROUPED SUBJECTS
  ========================================================= */

  const filteredSubjects =
    useMemo(() => {

      if (
        !academicSelectionComplete
      ) {

        return [];

      }


      const search =
        normalizeText(
          searchText
        );


      let result =
        [...groupedSubjects];


      if (
        search
      ) {

        result =
          result.filter(
            subject => {

              const content = [

                subject.collegeName,

                subject.departmentName,

                subject.branchName,

                subject.session,

                subject.schemeType,

                subject.schemeValue,

                subject.sectionDisplay,

                subject.subjectName,

                subject.subjectCode,

                subject.subjectType,

                subject.credits,

                subject.status

              ]
                .filter(
                  value =>
                    value !== null &&
                    value !== undefined
                )
                .join(" ")
                .toLowerCase();


              return content.includes(
                search
              );

            }
          );

      }


      result.sort(
        (a, b) => {

          const nameCompare =
            String(
              a.subjectName || ""
            ).localeCompare(
              String(
                b.subjectName || ""
              )
            );


          if (
            nameCompare !== 0
          ) {

            return nameCompare;

          }


          return String(
            a.subjectCode || ""
          ).localeCompare(
            String(
              b.subjectCode || ""
            )
          );

        }
      );


      return result;

    }, [
      groupedSubjects,
      searchText,
      academicSelectionComplete
    ]);


  /* =========================================================
     EXPORT COLUMN TOGGLE
  ========================================================= */

  const toggleExportColumn = key => {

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
     EXPORT ROWS

     Export uses grouped display too.
  ========================================================= */

  const getExportRows = () => {

    return filteredSubjects.map(
      (
        subject,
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
                  item.key ===
                  key
              );


            if (!column) {

              return;

            }


            let value =
              subject[
                key
              ] ?? "";


            if (
              key === "schemeType"
            ) {

              value =
                getSchemeLabel(
                  subject.schemeType
                );

            }


            row[
              column.label
            ] = value;

          }
        );


        return row;

      }
    );

  };


  /* =========================================================
     EXCEL EXPORT
  ========================================================= */

  const exportToExcel = () => {

    if (!canExport) {

      alert(
        "You do not have Export permission."
      );

      return;

    }


    if (
      filteredSubjects.length === 0
    ) {

      alert(
        "No subjects available to export"
      );

      return;

    }


    if (
      exportColumns.length === 0
    ) {

      alert(
        "Select at least one field"
      );

      return;

    }


    const rows =
      getExportRows();


    const worksheet =
      XLSX.utils.json_to_sheet(
        rows
      );


    worksheet["!cols"] =
      Object.keys(
        rows[0]
      ).map(
        heading => ({
          wch:
            Math.max(
              15,
              heading.length + 3
            )
        })
      );


    const workbook =
      XLSX.utils.book_new();


    XLSX.utils.book_append_sheet(
      workbook,
      worksheet,
      "Subjects"
    );


    const fileName = [

      form.session,

      form.schemeValue,

      form.section === "ALL"
        ? "All_Sections"
        : `Section_${form.section}`,

      "Subjects"

    ]
      .filter(Boolean)
      .join("_")
      .replace(
        /[^a-zA-Z0-9_-]/g,
        "_"
      );


    XLSX.writeFile(
      workbook,
      `${fileName}.xlsx`
    );

  };


  /* =========================================================
     HTML ESCAPE
  ========================================================= */

  const escapeHtml = value => {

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
     PDF EXPORT
  ========================================================= */

  const exportToPDF = () => {

    if (!canExport) {

      alert(
        "You do not have Export permission."
      );

      return;

    }


    if (
      filteredSubjects.length === 0
    ) {

      alert(
        "No subjects available to export"
      );

      return;

    }


    if (
      exportColumns.length === 0
    ) {

      alert(
        "Select at least one field"
      );

      return;

    }


    const rows =
      getExportRows();


    const selectedCollege =
      colleges.find(
        item =>
          item.id ===
          form.collegeId
      );


    const selectedDepartment =
      departments.find(
        item =>
          item.id ===
          form.departmentId
      );


    const selectedBranch =
      branches.find(
        item =>
          item.id ===
          form.branchId
      );


    let html = `

      <html>

      <head>

        <title>Subject Report</title>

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
            padding: 5px;
            text-align: left;
          }

          th {
            background: #eee;
          }

        </style>

      </head>

      <body>

        <h3>
          Subject Report
        </h3>

        <div class="summary">

          ${escapeHtml(
            selectedCollege?.name || ""
          )}

          |

          ${escapeHtml(
            selectedDepartment?.name || ""
          )}

          |

          ${escapeHtml(
            selectedBranch?.name || ""
          )}

          |

          Session:
          ${escapeHtml(
            form.session
          )}

          |

          ${escapeHtml(
            form.schemeValue
          )}

          |

          Section:
          ${escapeHtml(
            form.section === "ALL"
              ? "All Sections"
              : form.section
          )}

          <br/>

          Total Subjects:
          ${filteredSubjects.length}

        </div>

        <table>

          <thead>

            <tr>

    `;


    Object.keys(
      rows[0]
    ).forEach(
      heading => {

        html +=
          `<th>${escapeHtml(
            heading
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

        html += "<tr>";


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


        html += "</tr>";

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
        "Please allow pop-ups"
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
     EXCEL MASTER DATA
  ========================================================= */

  const fetchExcelMasterData = async () => {

    /* =====================================================
       SUPER ADMIN:
       complete master data
    ===================================================== */

    if (
      isSuperAdmin
    ) {

      const [
        collegeSnap,
        departmentSnap,
        branchSnap,
        sessionSnap
      ] = await Promise.all([

        getDocs(
          collection(
            db,
            "colleges"
          )
        ),

        getDocs(
          collection(
            db,
            "departments"
          )
        ),

        getDocs(
          collection(
            db,
            "branches"
          )
        ),

        getDocs(
          collection(
            db,
            "sessions"
          )
        )

      ]);


      return {

        colleges:
          collegeSnap.docs.map(d => ({
            id: d.id,
            ...d.data()
          })),

        departments:
          departmentSnap.docs.map(d => ({
            id: d.id,
            ...d.data()
          })),

        branches:
          branchSnap.docs.map(d => ({
            id: d.id,
            ...d.data()
          })),

        sessions:
          sessionSnap.docs.map(d => ({
            id: d.id,
            ...d.data()
          }))

      };

    }


    /* =====================================================
       NON SUPER ADMIN:
       master data restricted to assigned college
    ===================================================== */

    if (
      !currentUserCollegeId
    ) {

      return {

        colleges: [],

        departments: [],

        branches: [],

        sessions: []

      };

    }


    const ownColleges =
      await fetchColleges();


    const departmentQuery =
      query(

        collection(
          db,
          "departments"
        ),

        where(
          "collegeId",
          "==",
          currentUserCollegeId
        )

      );


    const departmentSnap =
      await getDocs(
        departmentQuery
      );


    const departmentList =
      departmentSnap.docs.map(
        d => ({

          id: d.id,

          ...d.data()

        })
      );


    const branchGroups =
      await Promise.all(

        departmentList.map(
          async department => {

            const branchQuery =
              query(

                collection(
                  db,
                  "branches"
                ),

                where(
                  "departmentId",
                  "==",
                  department.id
                )

              );


            const branchSnap =
              await getDocs(
                branchQuery
              );


            return branchSnap.docs.map(
              d => ({

                id: d.id,

                ...d.data()

              })
            );

          }
        )

      );


    const branchList =
      branchGroups.flat();


    const sessionGroups =
      await Promise.all(

        branchList.map(
          async branch => {

            const sessionQuery =
              query(

                collection(
                  db,
                  "sessions"
                ),

                where(
                  "branchId",
                  "==",
                  branch.id
                )

              );


            const sessionSnap =
              await getDocs(
                sessionQuery
              );


            return sessionSnap.docs.map(
              d => ({

                id: d.id,

                ...d.data()

              })
            );

          }
        )

      );


    return {

      colleges:
        ownColleges,

      departments:
        departmentList,

      branches:
        branchList,

      sessions:
        sessionGroups.flat()

    };

  };


  /* =========================================================
     DOWNLOAD EXCEL SAMPLE
  ========================================================= */

  const downloadExcelSample = async () => {

    if (!canDownload) {

      alert(
        "You do not have Download permission."
      );

      return;

    }


    try {

      setLoading(true);


      const master =
        await fetchExcelMasterData();


      const sampleCollege =
        master.colleges[0];


      const sampleDepartment =
        master.departments.find(
          item =>
            item.collegeId ===
            sampleCollege?.id
        );


      const sampleBranch =
        master.branches.find(
          item =>
            item.departmentId ===
            sampleDepartment?.id
        );


      const sampleSession =
        master.sessions.find(
          item =>
            item.branchId ===
            sampleBranch?.id
        );


      const sampleScheme =
        Array.isArray(
          sampleDepartment?.schemeValues
        )
          ? sampleDepartment.schemeValues[0] || ""
          : "";


      const availableSections =
        getSectionsFromSession(
          sampleSession,
          sampleScheme
        );


      const sampleRows = [

        {

          College:
            sampleCollege?.name ||
            "College Name",

          Department:
            sampleDepartment?.name ||
            "Department Name",

          Branch:
            sampleBranch?.name ||
            "Branch Name",

          Session:
            sampleSession?.session ||
            "2026-27",

          "Semester / Year":
            sampleScheme ||
            "Semester 1",

          Section:
            availableSections[0] ||
            "A",

          "Subject Name":
            "Programming in C",

          "Subject Code":
            "BCA101",

          "Subject Type":
            "Theory",

          Credits:
            4,

          Status:
            "Active"

        },

        {

          College:
            sampleCollege?.name ||
            "College Name",

          Department:
            sampleDepartment?.name ||
            "Department Name",

          Branch:
            sampleBranch?.name ||
            "Branch Name",

          Session:
            sampleSession?.session ||
            "2026-27",

          "Semester / Year":
            sampleScheme ||
            "Semester 1",

          Section:
            "All Sections",

          "Subject Name":
            "Environmental Studies",

          "Subject Code":
            "BCA102",

          "Subject Type":
            "Theory",

          Credits:
            2,

          Status:
            "Active"

        }

      ];


      const sampleSheet =
        XLSX.utils.json_to_sheet(
          sampleRows
        );


      sampleSheet["!cols"] = [
        { wch: 30 },
        { wch: 30 },
        { wch: 30 },
        { wch: 15 },
        { wch: 20 },
        { wch: 18 },
        { wch: 30 },
        { wch: 18 },
        { wch: 25 },
        { wch: 12 },
        { wch: 15 }
      ];


      /* ================= ACADEMIC REFERENCE ================= */

      const referenceRows = [];


      master.colleges.forEach(
        college => {

          master.departments

            .filter(
              department =>
                department.collegeId ===
                college.id
            )

            .forEach(
              department => {

                const units =
                  Array.isArray(
                    department.schemeValues
                  )
                    ? department.schemeValues
                    : [];


                master.branches

                  .filter(
                    branch =>
                      branch.departmentId ===
                        department.id
                  )

                  .forEach(
                    branch => {

                      master.sessions

                        .filter(
                          session =>
                            session.branchId ===
                              branch.id
                        )

                        .forEach(
                          session => {

                            units.forEach(
                              unit => {

                                getSectionsFromSession(
                                  session,
                                  unit
                                ).forEach(
                                  section => {

                                    referenceRows.push({

                                      College:
                                        college.name || "",

                                      Department:
                                        department.name || "",

                                      Branch:
                                        branch.name || "",

                                      Session:
                                        session.session || "",

                                      "Academic Mode":
                                        department.schemeType || "",

                                      "Semester / Year":
                                        unit,

                                      Section:
                                        section

                                    });

                                  }
                                );

                              }
                            );

                          }
                        );

                    }
                  );

              }
            );

        }
      );


      const referenceSheet =
        XLSX.utils.json_to_sheet(
          referenceRows
        );


      referenceSheet["!cols"] = [
        { wch: 30 },
        { wch: 30 },
        { wch: 30 },
        { wch: 15 },
        { wch: 18 },
        { wch: 20 },
        { wch: 15 }
      ];


      const typeSheet =
        XLSX.utils.json_to_sheet(

          SUBJECT_TYPES.map(
            type => ({
              "Valid Subject Types":
                type
            })
          )

        );


      const instructionSheet =
        XLSX.utils.aoa_to_sheet([

          [
            "SUBJECT IMPORT INSTRUCTIONS"
          ],

          [""],

          [
            "1.",
            "Do not change Excel column headings."
          ],

          [
            "2.",
            "Use exact College, Department, Branch, Session and Semester/Year values."
          ],

          [
            "3.",
            "Use A, B, C etc. for individual Section."
          ],

          [
            "4.",
            'Use "All Sections" to create the subject in every available section.'
          ],

          [
            "5.",
            "Duplicate Subject Code is not allowed in the same section."
          ],

          [
            "6.",
            "Credits must be numeric."
          ],

          [
            "7.",
            "Status must be Active or Inactive."
          ]

        ]);


      instructionSheet["!cols"] = [
        { wch: 8 },
        { wch: 100 }
      ];


      const workbook =
        XLSX.utils.book_new();


      XLSX.utils.book_append_sheet(
        workbook,
        sampleSheet,
        "Subjects_Sample"
      );


      XLSX.utils.book_append_sheet(
        workbook,
        referenceSheet,
        "Academic_Reference"
      );


      XLSX.utils.book_append_sheet(
        workbook,
        typeSheet,
        "Subject_Types"
      );


      XLSX.utils.book_append_sheet(
        workbook,
        instructionSheet,
        "Instructions"
      );


      XLSX.writeFile(
        workbook,
        "Subject_Bulk_Upload_Sample.xlsx"
      );

    } catch (error) {

      console.error(
        error
      );


      alert(
        "Unable to create Excel sample"
      );

    } finally {

      setLoading(false);

    }

  };


  /* =========================================================
     EXCEL HELPERS
  ========================================================= */

  const normalizeHeader = value => {

    return String(
      value || ""
    )
      .toLowerCase()
      .replace(
        /[^a-z0-9]/g,
        ""
      );

  };


  const getExcelCell = (
    row,
    headers
  ) => {

    const keys =
      Object.keys(
        row
      );


    for (
      const header of headers
    ) {

      const key =
        keys.find(
          item =>
            normalizeHeader(
              item
            ) ===
            normalizeHeader(
              header
            )
        );


      if (
        key !== undefined
      ) {

        return String(
          row[key] ?? ""
        ).trim();

      }

    }


    return "";

  };


  const findCollegeByName = (
    value,
    master
  ) => {

    return master.colleges.find(
      item =>
        normalizeText(
          item.name
        ) ===
        normalizeText(
          value
        )
    );

  };


  const findDepartmentByName = (
    value,
    collegeId,
    master
  ) => {

    return master.departments.find(
      item =>

        item.collegeId ===
          collegeId &&

        normalizeText(
          item.name
        ) ===
          normalizeText(
            value
          )

    );

  };


  const findBranchByName = (
    value,
    departmentId,
    master
  ) => {

    return master.branches.find(
      item =>

        item.departmentId ===
          departmentId &&

        (
          normalizeText(
            item.name
          ) ===
            normalizeText(
              value
            ) ||

          normalizeText(
            item.code
          ) ===
            normalizeText(
              value
            )
        )

    );

  };


  /* =========================================================
     READ EXCEL
  ========================================================= */

  const handleExcelFile = async e => {

    if (!canImport) {

      alert(
        "You do not have Import permission."
      );

      e.target.value = "";

      return;

    }


    const file =
      e.target.files?.[0];


    e.target.value = "";


    if (!file) {

      return;

    }


    if (
      !file.name
        .toLowerCase()
        .endsWith(".xlsx") &&
      !file.name
        .toLowerCase()
        .endsWith(".xls")
    ) {

      alert(
        "Please select Excel file"
      );

      return;

    }


    try {

      setLoading(true);


      const master =
        await fetchExcelMasterData();


      let subjectSnap;


      if (
        isSuperAdmin
      ) {

        subjectSnap =
          await getDocs(
            collection(
              db,
              "subjects"
            )
          );

      } else {

        const scopedSubjectQuery =
          query(

            collection(
              db,
              "subjects"
            ),

            where(
              "collegeId",
              "==",
              currentUserCollegeId
            )

          );


        subjectSnap =
          await getDocs(
            scopedSubjectQuery
          );

      }


      const currentSubjects =
        subjectSnap.docs.map(
          d => ({
            id: d.id,
            ...d.data()
          })
        );


      const buffer =
        await file.arrayBuffer();


      const workbook =
        XLSX.read(
          buffer,
          {
            type: "array"
          }
        );


      const sheetName =
        workbook.SheetNames.includes(
          "Subjects_Sample"
        )
          ? "Subjects_Sample"
          : workbook.SheetNames[0];


      const rawRows =
        XLSX.utils.sheet_to_json(

          workbook.Sheets[
            sheetName
          ],

          {
            defval: "",
            raw: false
          }

        );


      const validated =
        validateImportRows(
          rawRows,
          master,
          currentSubjects
        );


      setImportFileName(
        file.name
      );


      setImportRows(
        validated
      );


      setImportProgress({

        current: 0,

        total:
          validated.filter(
            row =>
              !row.errors.length
          ).length

      });


      setShowImportModal(
        true
      );

    } catch (error) {

      console.error(
        "Excel Error:",
        error
      );


      alert(
        "Unable to read Excel file"
      );

    } finally {

      setLoading(false);

    }

  };


  /* =========================================================
     VALIDATE IMPORT
  ========================================================= */

  const validateImportRows = (
    rawRows,
    master,
    currentSubjects
  ) => {

    const excelDuplicateKeys =
      new Set();


    return rawRows.map(
      (
        row,
        index
      ) => {

        const errors = [];


        const collegeName =
          getExcelCell(
            row,
            [
              "College",
              "College Name"
            ]
          );


        const departmentName =
          getExcelCell(
            row,
            [
              "Department",
              "Department Name"
            ]
          );


        const branchName =
          getExcelCell(
            row,
            [
              "Branch",
              "Branch Name"
            ]
          );


        const session =
          getExcelCell(
            row,
            [
              "Session"
            ]
          );


        const schemeValue =
          getExcelCell(
            row,
            [
              "Semester / Year",
              "Semester",
              "Year"
            ]
          );


        const sectionInput =
          getExcelCell(
            row,
            [
              "Section"
            ]
          );


        const subjectName =
          getExcelCell(
            row,
            [
              "Subject Name",
              "Subject"
            ]
          );


        const subjectCode =
          getExcelCell(
            row,
            [
              "Subject Code",
              "Code"
            ]
          );


        const subjectTypeInput =
          getExcelCell(
            row,
            [
              "Subject Type",
              "Type"
            ]
          );


        const creditsInput =
          getExcelCell(
            row,
            [
              "Credits"
            ]
          );


        const statusInput =
          getExcelCell(
            row,
            [
              "Status"
            ]
          ) || "Active";


        if (!collegeName)
          errors.push("College required");

        if (!departmentName)
          errors.push("Department required");

        if (!branchName)
          errors.push("Branch required");

        if (!session)
          errors.push("Session required");

        if (!schemeValue)
          errors.push("Semester / Year required");

        if (!sectionInput)
          errors.push("Section required");

        if (!subjectName)
          errors.push("Subject Name required");

        if (!subjectCode)
          errors.push("Subject Code required");

        if (!subjectTypeInput)
          errors.push("Subject Type required");

        if (creditsInput === "")
          errors.push("Credits required");


        const college =
          findCollegeByName(
            collegeName,
            master
          );


        if (
          collegeName &&
          !college
        ) {

          errors.push(
            `College not found: ${collegeName}`
          );

        }


        const department =
          college
            ? findDepartmentByName(
                departmentName,
                college.id,
                master
              )
            : null;


        if (
          college &&
          !department
        ) {

          errors.push(
            `Department not found: ${departmentName}`
          );

        }


        const branch =
          department
            ? findBranchByName(
                branchName,
                department.id,
                master
              )
            : null;


        if (
          department &&
          !branch
        ) {

          errors.push(
            `Branch not found: ${branchName}`
          );

        }


        const sessionDocument =
          branch
            ? master.sessions.find(
                item =>

                  item.branchId ===
                    branch.id &&

                  normalizeText(
                    item.session
                  ) ===
                    normalizeText(
                      session
                    )
              )
            : null;


        if (
          branch &&
          !sessionDocument
        ) {

          errors.push(
            `Session not found: ${session}`
          );

        }


        const schemeValues =
          Array.isArray(
            department?.schemeValues
          )
            ? department.schemeValues
            : [];


        const canonicalScheme =
          schemeValues.find(
            value =>
              normalizeText(
                value
              ) ===
              normalizeText(
                schemeValue
              )
          );


        if (
          department &&
          schemeValues.length &&
          !canonicalScheme
        ) {

          errors.push(
            `Invalid Semester / Year: ${schemeValue}`
          );

        }


        const finalSchemeValue =
          canonicalScheme ||
          schemeValue;


        const availableSections =
          getSectionsFromSession(
            sessionDocument,
            finalSchemeValue
          );


        const isAllSections =
          [
            "all",
            "all section",
            "all sections",
            "*"
          ].includes(
            normalizeText(
              sectionInput
            )
          );


        let targetSections = [];


        if (
          isAllSections
        ) {

          targetSections =
            [...availableSections];


          if (
            !targetSections.length
          ) {

            errors.push(
              "No Sections available"
            );

          }

        } else {

          const section =
            availableSections.find(
              item =>
                normalizeText(
                  item
                ) ===
                normalizeText(
                  sectionInput
                )
            );


          if (!section) {

            errors.push(
              `Invalid Section: ${sectionInput}`
            );

          } else {

            targetSections = [
              section
            ];

          }

        }


        const subjectType =
          SUBJECT_TYPES.find(
            type =>
              normalizeText(
                type
              ) ===
              normalizeText(
                subjectTypeInput
              )
          );


        if (!subjectType) {

          errors.push(
            `Invalid Subject Type: ${subjectTypeInput}`
          );

        }


        const credits =
          Number(
            creditsInput
          );


        if (
          Number.isNaN(
            credits
          ) ||
          credits < 0
        ) {

          errors.push(
            `Invalid Credits: ${creditsInput}`
          );

        }


        let status = "";


        if (
          normalizeText(
            statusInput
          ) === "active"
        ) {

          status = "Active";

        } else if (
          normalizeText(
            statusInput
          ) === "inactive"
        ) {

          status = "Inactive";

        } else {

          errors.push(
            `Invalid Status: ${statusInput}`
          );

        }


        if (
          college &&
          department &&
          branch &&
          subjectCode
        ) {

          targetSections.forEach(
            targetSection => {

              const existing =
                currentSubjects.some(
                  subject =>

                    subject.collegeId ===
                      college.id &&

                    subject.departmentId ===
                      department.id &&

                    subject.branchId ===
                      branch.id &&

                    normalizeText(
                      subject.session
                    ) ===
                      normalizeText(
                        session
                      ) &&

                    normalizeText(
                      subject.schemeValue
                    ) ===
                      normalizeText(
                        finalSchemeValue
                      ) &&

                    normalizeText(
                      subject.section
                    ) ===
                      normalizeText(
                        targetSection
                      ) &&

                    normalizeText(
                      subject.subjectCode
                    ) ===
                      normalizeText(
                        subjectCode
                      )

                );


              if (existing) {

                errors.push(

                  `Subject Code already exists in Section ${targetSection}`

                );

              }


              const duplicateKey = [

                college.id,

                department.id,

                branch.id,

                normalizeText(
                  session
                ),

                normalizeText(
                  finalSchemeValue
                ),

                normalizeText(
                  targetSection
                ),

                normalizeText(
                  subjectCode
                )

              ].join("|");


              if (
                excelDuplicateKeys.has(
                  duplicateKey
                )
              ) {

                errors.push(

                  `Duplicate Excel row for Section ${targetSection}`

                );

              } else {

                excelDuplicateKeys.add(
                  duplicateKey
                );

              }

            }
          );

        }


        return {

          rowNumber:
            index + 2,

          data: {

            collegeId:
              college?.id || "",

            collegeName:
              college?.name ||
              collegeName,

            departmentId:
              department?.id || "",

            departmentName:
              department?.name ||
              departmentName,

            branchId:
              branch?.id || "",

            branchName:
              branch?.name ||
              branchName,

            session:

              sessionDocument?.session ||

              session,

            schemeType:
              department?.schemeType ||
              "",

            schemeValue:
              finalSchemeValue,

            sectionInput,

            targetSections,

            subjectName,

            subjectCode,

            subjectType:
              subjectType ||
              subjectTypeInput,

            credits,

            status

          },

          errors:
            [...new Set(errors)],

          importStatus:
            "pending",

          importMessage:
            ""

        };

      }
    );

  };


  /* =========================================================
     IMPORT COUNTS
  ========================================================= */

  const validImportRows =
    useMemo(
      () =>
        importRows.filter(
          row =>
            !row.errors.length
        ),
      [importRows]
    );


  const invalidImportRows =
    useMemo(
      () =>
        importRows.filter(
          row =>
            row.errors.length
        ),
      [importRows]
    );


  /* =========================================================
     IMPORT SUBJECTS
  ========================================================= */

  const importSubjects = async () => {

    if (!canImport) {

      alert(
        "You do not have Import permission."
      );

      return;

    }


    const rowsToImport =
      importRows.filter(
        row =>

          !row.errors.length &&

          row.importStatus !==
            "success"

      );


    if (
      !rowsToImport.length
    ) {

      alert(
        "No valid rows available"
      );

      return;

    }


    if (
      !window.confirm(
        `Import ${rowsToImport.length} valid row(s)?`
      )
    ) {

      return;

    }


    try {

      setImporting(true);


      setImportProgress({
        current: 0,
        total:
          rowsToImport.length
      });


      const updatedRows =
        importRows.map(
          row => ({
            ...row
          })
        );


      let completed = 0;


      for (
        let i = 0;
        i < updatedRows.length;
        i++
      ) {

        const importRow =
          updatedRows[i];


        if (
          importRow.errors.length ||
          importRow.importStatus ===
            "success"
        ) {

          continue;

        }


        try {

          const data =
            importRow.data;


          if (
            !isSuperAdmin &&
            data.collegeId !==
              currentUserCollegeId
          ) {

            throw new Error(
              "This row belongs to another college."
            );

          }


          const batch =
            writeBatch(db);


          data.targetSections.forEach(
            section => {

              const ref =
                doc(
                  collection(
                    db,
                    "subjects"
                  )
                );


              batch.set(
                ref,
                {

                  collegeId:
                    data.collegeId,

                  collegeName:
                    data.collegeName,

                  departmentId:
                    data.departmentId,

                  departmentName:
                    data.departmentName,

                  branchId:
                    data.branchId,

                  branchName:
                    data.branchName,

                  session:
                    data.session,

                  schemeType:
                    data.schemeType,

                  schemeValue:
                    data.schemeValue,

                  section,

                  subjectName:
                    data.subjectName.trim(),

                  subjectCode:
                    data.subjectCode.trim(),

                  subjectType:
                    data.subjectType,

                  credits:
                    Number(
                      data.credits
                    ),

                  status:
                    data.status,

                  createdAt:
                    serverTimestamp(),

                  updatedAt:
                    serverTimestamp()

                }
              );

            }
          );


          await batch.commit();


          updatedRows[i] = {

            ...importRow,

            importStatus:
              "success",

            importMessage:
              data.targetSections.length > 1
                ? `Imported in ${data.targetSections.join(", ")}`
                : "Imported successfully"

          };

        } catch (error) {

          updatedRows[i] = {

            ...importRow,

            importStatus:
              "failed",

            importMessage:
              error.message ||
              "Import failed"

          };

        }


        completed++;


        setImportRows(
          [...updatedRows]
        );


        setImportProgress({
          current:
            completed,
          total:
            rowsToImport.length
        });

      }


      setImportRows(
        [...updatedRows]
      );


      await fetchSubjects();


      alert(
        "Subject import completed"
      );

    } catch (error) {

      console.error(
        error
      );


      alert(
        "Import failed"
      );

    } finally {

      setImporting(false);

    }

  };




  /* =========================================================
     CURRENT COLLEGE NAME
  ========================================================= */

  const currentCollegeName =
    useMemo(
      () => {

        if (
          isSuperAdmin
        ) {

          return "All Colleges";

        }


        return (

          colleges.find(
            college =>
              college.id ===
              currentUserCollegeId
          )?.name ||

          currentERPUser?.collegeName ||

          "-"

        );

      },
      [

        colleges,

        currentUserCollegeId,

        currentERPUser,

        isSuperAdmin

      ]
    );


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
              Subject Hub
            </li>

            <li className="breadcrumb-item active">
              Subject Creation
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

  if (
    !canView
  ) {

    return (

      <div className="container-fluid">

        <div className="page-header">

          <ol className="breadcrumb">

            <li className="breadcrumb-item">
              Subject Hub
            </li>

            <li className="breadcrumb-item active">
              Subject Creation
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


      {/* ================= PAGE HEADER ================= */}

      <div className="page-header">

        <ol className="breadcrumb">

          <li className="breadcrumb-item">
            Subject Hub
          </li>

          <li className="breadcrumb-item active">
            Subject Creation
          </li>

        </ol>

      </div>


      <div className="content-wrapper">

        {!isSuperAdmin &&
          currentUserCollegeId && (

          <div className="row gutters">

            <div className="col-12">

              <div className="alert alert-info">

                Showing subject data only for{" "}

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

          <div className="col-xl-12">

            <div className="card">


              {/* ================= HEADER ================= */}

              <div className="card-header">

                <div className="d-flex justify-content-between align-items-center flex-wrap">

                  <div className="card-title mb-0">

                    <u>
                      Subject Creation Manager
                    </u>

                  </div>


                  <div
                    className="d-flex flex-wrap align-items-center"
                    style={{
                      gap: "6px"
                    }}
                  >

                    {canDownload && (

                      <button
                        type="button"
                        className="btn btn-info btn-sm"
                        disabled={loading}
                        onClick={
                          downloadExcelSample
                        }
                      >
                        Download Excel Sample
                      </button>

                    )}


                    {canImport && (

                      <>

                        <button
                          type="button"
                          className="btn btn-warning btn-sm"
                          disabled={loading}
                          onClick={() =>
                            excelFileRef.current?.click()
                          }
                        >
                          Upload Subjects Excel
                        </button>


                        <input
                          ref={excelFileRef}
                          type="file"
                          accept=".xlsx,.xls"
                          style={{
                            display: "none"
                          }}
                          onChange={
                            handleExcelFile
                          }
                        />

                      </>

                    )}


                    {canExport &&
                      academicSelectionComplete && (

                      <button
                        type="button"
                        className="btn btn-success btn-sm"
                        disabled={
                          !filteredSubjects.length
                        }
                        onClick={() =>
                          setShowExportModal(
                            true
                          )
                        }
                      >
                        Export
                      </button>

                    )}


                    {academicSelectionComplete && (

                      <span
                        className="badge bg-primary"
                        style={{
                          padding:
                            "7px 12px"
                        }}
                      >

                        Subjects:{" "}

                        {
                          filteredSubjects.length
                        }

                      </span>

                    )}


                    {editId && (

                      <span
                        className="badge bg-warning text-dark"
                        style={{
                          padding:
                            "7px 12px"
                        }}
                      >
                        Editing
                      </span>

                    )}

                  </div>

                </div>

              </div>


              <div className="card-body">


                {/* =================================================
                    FORM
                ================================================= */}

                <form
                  onSubmit={
                    editId
                      ? handleUpdate
                      : handleSubmit
                  }
                >

                  <div
                    className="mb-3"
                    style={{
                      border:
                        "1px solid #e5e8ed",
                      borderRadius:
                        "6px",
                      padding:
                        "15px",
                      background:
                        "#f8f9fb"
                    }}
                  >

                    <h6 className="mb-3">
                      Academic Details
                    </h6>


                    {/* ================= ROW 1 ================= */}

                    <div className="row mb-3">


                      <div className="col-md-3 col-sm-12 mb-3">

                        <label>
                          College *
                        </label>


                        {isSuperAdmin ? (

                          <select
                            className="form-control"
                            value={
                              form.collegeId
                            }
                            onChange={
                              handleCollegeChange
                            }
                            required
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


                      <div className="col-md-3 col-sm-12 mb-3">

                        <label>
                          Department *
                        </label>


                        <select
                          className="form-control"
                          disabled={
                            !form.collegeId
                          }
                          value={
                            form.departmentId
                          }
                          onChange={
                            handleDepartmentChange
                          }
                          required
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


                      <div className="col-md-3 col-sm-12 mb-3">

                        <label>
                          Branch *
                        </label>


                        <select
                          className="form-control"
                          disabled={
                            !form.departmentId
                          }
                          value={
                            form.branchId
                          }
                          onChange={
                            handleBranchChange
                          }
                          required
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


                      <div className="col-md-3 col-sm-12 mb-3">

                        <label>
                          Session *
                        </label>


                        <select
                          className="form-control"
                          disabled={
                            !form.branchId
                          }
                          value={
                            form.session
                          }
                          onChange={
                            handleSessionChange
                          }
                          required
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


                    {/* ================= ROW 2 ================= */}

                    <div className="row">


                      <div className="col-md-3 col-sm-12 mb-3">

                        <label>

                          {
                            getSchemeLabel(
                              schemeType
                            )
                          } *

                        </label>


                        <select
                          className="form-control"
                          disabled={
                            !form.session
                          }
                          value={
                            form.schemeValue
                          }
                          onChange={
                            handleSchemeValueChange
                          }
                          required
                        >

                          <option value="">

                            Select{" "}

                            {
                              getSchemeLabel(
                                schemeType
                              )
                            }

                          </option>


                          {schemeValues.map(
                            (
                              value,
                              index
                            ) => (

                              <option
                                key={
                                  index
                                }
                                value={
                                  value
                                }
                              >
                                {
                                  value
                                }
                              </option>

                            )
                          )}

                        </select>

                      </div>


                      {/* ================= SECTION ================= */}

                      <div className="col-md-3 col-sm-12 mb-3">

                        <label>
                          Section *
                        </label>


                        <select
                          className="form-control"
                          disabled={
                            !form.schemeValue
                          }
                          value={
                            form.section
                          }
                          onChange={
                            handleSectionChange
                          }
                          required
                        >

                          <option value="">
                            Select Section
                          </option>


                          {sections.map(
                            (
                              section,
                              index
                            ) => (

                              <option
                                key={
                                  `${section}-${index}`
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


                          {sections.length >
                            1 && (

                            <option value="ALL">
                              All Sections
                            </option>

                          )}

                        </select>


                        {form.section ===
                          "ALL" && (

                          <small className="text-success">

                            Sections:{" "}

                            <strong>
                              {
                                sections.join(
                                  ", "
                                )
                              }
                            </strong>

                          </small>

                        )}

                      </div>


                      <div className="col-md-3 col-sm-12 mb-3">

                        <label>
                          Subject Name *
                        </label>


                        <input
                          type="text"
                          className="form-control"
                          name="subjectName"
                          value={
                            form.subjectName
                          }
                          placeholder="Subject Name"
                          onChange={
                            handleChange
                          }
                          required
                        />

                      </div>


                      <div className="col-md-3 col-sm-12 mb-3">

                        <label>
                          Subject Code *
                        </label>


                        <input
                          type="text"
                          className="form-control"
                          name="subjectCode"
                          value={
                            form.subjectCode
                          }
                          placeholder="Subject Code"
                          onChange={
                            handleChange
                          }
                          required
                        />

                      </div>

                    </div>

                  </div>


                  {/* ================= SUBJECT DETAILS ================= */}

                  <div
                    className="mb-4"
                    style={{
                      border:
                        "1px solid #e5e8ed",
                      borderRadius:
                        "6px",
                      padding:
                        "15px"
                    }}
                  >

                    <div className="row align-items-end">


                      <div className="col-md-3 col-sm-12 mb-3">

                        <label>
                          Subject Type
                        </label>


                        <select
                          className="form-control"
                          name="subjectType"
                          value={
                            form.subjectType
                          }
                          onChange={
                            handleChange
                          }
                        >

                          {SUBJECT_TYPES.map(
                            (
                              type,
                              index
                            ) => (

                              <option
                                key={
                                  index
                                }
                                value={
                                  type
                                }
                              >
                                {
                                  type
                                }
                              </option>

                            )
                          )}

                        </select>

                      </div>


                      <div className="col-md-3 col-sm-12 mb-3">

                        <label>
                          Credits *
                        </label>


                        <input
                          type="number"
                          min="0"
                          step="0.5"
                          className="form-control"
                          name="credits"
                          value={
                            form.credits
                          }
                          onChange={
                            handleChange
                          }
                          required
                        />

                      </div>


                      <div className="col-md-3 col-sm-12 mb-3">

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
                            handleChange
                          }
                        >

                          <option value="Active">
                            Active
                          </option>

                          <option value="Inactive">
                            Inactive
                          </option>

                        </select>

                      </div>


                      <div className="col-md-3 col-sm-12 mb-3">

                        {(
                          editId
                            ? canEdit
                            : canAdd
                        ) ? (

                          <button
                            type="submit"
                            className={
                              editId
                                ? "btn btn-warning w-100"
                                : "btn btn-primary w-100"
                            }
                            disabled={
                              loading
                            }
                          >

                            {loading

                              ? "Please Wait..."

                              : editId

                                ? form.section ===
                                  "ALL"

                                  ? `Update All ${sections.length} Sections`

                                  : "Update Subject"

                                : form.section ===
                                  "ALL"

                                  ? `Add to All ${sections.length} Sections`

                                  : "Add Subject"

                            }

                          </button>

                        ) : (

                          <div className="alert alert-light border mb-0 py-2 text-center">

                            {
                              editId
                                ? "Edit permission disabled"
                                : "Add permission disabled"
                            }

                          </div>

                        )}

                      </div>

                    </div>


                    {editId && (

                      <div className="text-end mt-2">

                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          onClick={
                            resetForm
                          }
                        >
                          Cancel Edit
                        </button>

                      </div>

                    )}

                  </div>

                </form>


                {/* =================================================
                    DON'T SHOW TABLE BEFORE FILTER SELECTION
                ================================================= */}

                {!academicSelectionComplete ? (

                  <div className="alert alert-info mb-0">

                    Select{" "}

                    <strong>

                      College → Department → Branch → Session →{" "}

                      {
                        getSchemeLabel(
                          schemeType
                        )
                      }

                      {" "}→ Section

                    </strong>

                    {" "}to view subjects.

                  </div>

                ) : (

                  <>


                    {/* =================================================
                        SEARCH / EXPORT
                    ================================================= */}

                    <div
                      className="mb-3"
                      style={{
                        border:
                          "1px solid #e5e8ed",
                        borderRadius:
                          "6px",
                        padding:
                          "15px",
                        background:
                          "#f8f9fb"
                      }}
                    >

                      <div className="row align-items-end">


                        <div className="col-md-7 col-sm-12 mb-3">

                          <label
                            style={{
                              fontSize:
                                "12px",
                              fontWeight:
                                "600"
                            }}
                          >
                            Search Subject
                          </label>


                          <div className="input-group">

                            <span className="input-group-text">
                              🔍
                            </span>


                            <input
                              type="text"
                              className="form-control"
                              placeholder="Search subject name, code, type..."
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

                            )}

                          </div>

                        </div>


                        <div className="col-md-3 col-sm-12 mb-3">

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
                              className="btn btn-success w-100"
                              disabled={
                                !filteredSubjects.length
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
                              disabled
                            >
                              Export Disabled
                            </button>

                          )}

                        </div>


                        <div className="col-md-2 col-sm-12 mb-2">

                          <label
                            style={{
                              fontSize:
                                "12px",
                              fontWeight:
                                "600"
                            }}
                          >
                            Subjects
                          </label>


                          <div
                            className="form-control text-center"
                            style={{
                              fontWeight:
                                "700"
                            }}
                          >
                            {
                              filteredSubjects.length
                            }
                          </div>

                        </div>

                      </div>

                    </div>


                    {/* =================================================
                        TABLE
                    ================================================= */}

                    <div className="table-responsive">

                      <table
                        className="table table-bordered table-hover align-middle"
                        style={{
                          minWidth: "900px"
                        }}
                      >

                        <thead>

                          <tr>

                            <th>
                              #
                            </th>

                            <th>
                              Section
                            </th>

                            <th>
                              Subject
                            </th>

                            <th>
                              Code
                            </th>

                            <th>
                              Type
                            </th>

                            <th>
                              Credits
                            </th>

                            <th>
                              Status
                            </th>

                            <th>
                              Action
                            </th>

                          </tr>

                        </thead>


                        <tbody>

                          {filteredSubjects.length >
                          0 ? (

                            filteredSubjects.map(
                              (
                                subject,
                                index
                              ) => (

                                <tr
                                  key={
                                    subject.recordIds.join(
                                      "-"
                                    )
                                  }
                                >

                                  <td>
                                    {
                                      index + 1
                                    }
                                  </td>


                                  {/* ==========================
                                      GROUPED SECTION DISPLAY
                                  ========================== */}

                                  <td
                                    style={{
                                      minWidth:
                                        "110px"
                                    }}
                                  >

                                    <span
                                      className="badge bg-info"
                                      style={{
                                        fontSize:
                                          "12px",
                                        padding:
                                          "6px 10px"
                                      }}
                                    >
                                      {
                                        subject.sectionDisplay
                                      }
                                    </span>

                                  </td>


                                  <td>

                                    <strong>
                                      {
                                        subject.subjectName ||
                                        "-"
                                      }
                                    </strong>

                                  </td>


                                  <td>
                                    {
                                      subject.subjectCode ||
                                      "-"
                                    }
                                  </td>


                                  <td>
                                    {
                                      subject.subjectType ||
                                      "-"
                                    }
                                  </td>


                                  <td>
                                    {
                                      subject.credits ??
                                      "-"
                                    }
                                  </td>


                                  <td>

                                    {subject.status ===
                                    "Active" ? (

                                      <span className="badge bg-success">
                                        Active
                                      </span>

                                    ) : (

                                      <span className="badge bg-danger">
                                        Inactive
                                      </span>

                                    )}

                                  </td>


                                  <td
                                    style={{
                                      whiteSpace:
                                        "nowrap"
                                    }}
                                  >

                                    <div className="d-flex flex-wrap">

                                      {canEdit && (

                                        <button
                                          type="button"
                                          className="btn btn-sm btn-warning me-2 mb-1"
                                          onClick={() =>
                                            handleEdit(

                                              subject.representative,

                                              subject.sectionList

                                            )
                                          }
                                        >
                                          ✏️ Edit
                                        </button>

                                      )}


                                      {canDelete && (

                                        <button
                                          type="button"
                                          className="btn btn-sm btn-danger mb-1"
                                          onClick={() =>
                                            handleDelete(
                                              subject.representative.id
                                            )
                                          }
                                        >
                                          🗑
                                        </button>

                                      )}


                                      {!canEdit &&
                                        !canDelete && (

                                        <span className="text-muted">

                                          No actions

                                        </span>

                                      )}

                                    </div>

                                  </td>

                                </tr>

                              )
                            )

                          ) : (

                            <tr>

                              <td
                                colSpan="8"
                                className="text-center py-4"
                              >

                                {searchText
                                  ? `No subject found matching "${searchText}"`
                                  : "No subjects found."
                                }

                              </td>

                            </tr>

                          )}

                        </tbody>

                      </table>

                    </div>

                  </>

                )}

              </div>

            </div>


            {/* =================================================
                EXPORT MODAL
            ================================================= */}

            {showExportModal &&
              canExport && (

              <div
                className="modal fade show d-block"
                style={
                  modalOverlayStyle
                }
              >

                <div
                  className="modal-dialog modal-lg"
                  style={{
                    ...modalDialogStyle,
                    maxWidth: "900px"
                  }}
                >

                  <div
                    className="modal-content"
                    style={
                      modalContentStyle
                    }
                  >


                    <div
                      className="modal-header"
                      style={
                        modalHeaderStyle
                      }
                    >

                      <div>

                        <h5 className="modal-title">
                          Export Subjects
                        </h5>

                        <small className="text-muted">

                          {
                            filteredSubjects.length
                          } subject(s)

                        </small>

                      </div>


                      <button
                        type="button"
                        aria-label="Close"
                        style={
                          closeButtonStyle
                        }
                        onClick={() =>
                          setShowExportModal(
                            false
                          )
                        }
                      >
                        ×
                      </button>

                    </div>


                    <div
                      className="modal-body"
                      style={
                        modalBodyStyle
                      }
                    >

                      <h6>
                        Select Fields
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
                                  className="form-check-input"
                                  type="checkbox"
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
                        Clear
                      </button>

                    </div>


                    <div
                      className="modal-footer"
                      style={
                        modalFooterStyle
                      }
                    >

                      <button
                        type="button"
                        className="btn btn-secondary"
                        onClick={() =>
                          setShowExportModal(
                            false
                          )
                        }
                      >
                        Close
                      </button>


                      <button
                        type="button"
                        className="btn btn-success"
                        disabled={
                          !exportColumns.length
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
                          !exportColumns.length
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


            {/* =================================================
                IMPORT MODAL
            ================================================= */}

            {showImportModal &&
              canImport && (

              <div
                className="modal fade show d-block"
                style={
                  modalOverlayStyle
                }
              >

                <div
                  className="modal-dialog modal-xl"
                  style={{
                    ...modalDialogStyle,
                    maxWidth: "1250px"
                  }}
                >

                  <div
                    className="modal-content"
                    style={
                      modalContentStyle
                    }
                  >


                    <div
                      className="modal-header"
                      style={
                        modalHeaderStyle
                      }
                    >

                      <div>

                        <h5 className="modal-title">
                          Subject Excel Import
                        </h5>

                        <small className="text-muted">
                          {
                            importFileName
                          }
                        </small>

                      </div>


                      <button
                        type="button"
                        aria-label="Close"
                        style={
                          closeButtonStyle
                        }
                        disabled={
                          importing
                        }
                        onClick={() =>
                          setShowImportModal(
                            false
                          )
                        }
                      >
                        ×
                      </button>

                    </div>


                    <div
                      className="modal-body"
                      style={
                        modalBodyStyle
                      }
                    >

                      <div className="row mb-3">

                        <div className="col-md-4 col-sm-12 mb-2">

                          <div className="alert alert-primary mb-0">

                            Total Rows:{" "}

                            <strong>
                              {
                                importRows.length
                              }
                            </strong>

                          </div>

                        </div>


                        <div className="col-md-4 col-sm-12 mb-2">

                          <div className="alert alert-success mb-0">

                            Valid:{" "}

                            <strong>
                              {
                                validImportRows.length
                              }
                            </strong>

                          </div>

                        </div>


                        <div className="col-md-4 col-sm-12 mb-2">

                          <div className="alert alert-danger mb-0">

                            Invalid:{" "}

                            <strong>
                              {
                                invalidImportRows.length
                              }
                            </strong>

                          </div>

                        </div>

                      </div>


                      {importing && (

                        <div className="mb-3">

                          <div className="progress">

                            <div
                              className="progress-bar progress-bar-striped progress-bar-animated"
                              style={{
                                width:
                                  `${
                                    importProgress.total
                                      ? (
                                        importProgress.current /
                                        importProgress.total
                                      ) * 100
                                      : 0
                                  }%`
                              }}
                            />

                          </div>


                          <small>

                            {
                              importProgress.current
                            }

                            {" / "}

                            {
                              importProgress.total
                            }

                          </small>

                        </div>

                      )}


                      <div className="table-responsive">

                        <table
                          className="table table-bordered table-sm"
                          style={{
                            minWidth: "1300px"
                          }}
                        >

                          <thead>

                            <tr>

                              <th>
                                Row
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
                                Session
                              </th>

                              <th>
                                Semester/Year
                              </th>

                              <th>
                                Section
                              </th>

                              <th>
                                Subject
                              </th>

                              <th>
                                Code
                              </th>

                              <th>
                                Type
                              </th>

                              <th>
                                Credits
                              </th>

                              <th>
                                Validation
                              </th>

                            </tr>

                          </thead>


                          <tbody>

                            {importRows.map(
                              (
                                row,
                                index
                              ) => (

                                <tr
                                  key={
                                    index
                                  }
                                >

                                  <td>
                                    {
                                      row.rowNumber
                                    }
                                  </td>

                                  <td>
                                    {
                                      row.data.collegeName
                                    }
                                  </td>

                                  <td>
                                    {
                                      row.data.departmentName
                                    }
                                  </td>

                                  <td>
                                    {
                                      row.data.branchName
                                    }
                                  </td>

                                  <td>
                                    {
                                      row.data.session
                                    }
                                  </td>

                                  <td>
                                    {
                                      row.data.schemeValue
                                    }
                                  </td>

                                  <td>

                                    {row.data.targetSections.length >
                                    1
                                      ? row.data.targetSections.join(
                                          ", "
                                        )
                                      : row.data.targetSections[0] ||
                                        row.data.sectionInput
                                    }

                                  </td>

                                  <td>
                                    {
                                      row.data.subjectName
                                    }
                                  </td>

                                  <td>
                                    {
                                      row.data.subjectCode
                                    }
                                  </td>

                                  <td>
                                    {
                                      row.data.subjectType
                                    }
                                  </td>

                                  <td>
                                    {
                                      row.data.credits
                                    }
                                  </td>


                                  <td
                                    style={{
                                      minWidth:
                                        "250px"
                                    }}
                                  >

                                    {row.importStatus ===
                                    "success" ? (

                                      <span className="text-success">

                                        ✓ {
                                          row.importMessage
                                        }

                                      </span>

                                    ) : row.importStatus ===
                                      "failed" ? (

                                      <span className="text-danger">

                                        ✕ {
                                          row.importMessage
                                        }

                                      </span>

                                    ) : row.errors.length ? (

                                      <ul className="text-danger mb-0">

                                        {row.errors.map(
                                          (
                                            error,
                                            errorIndex
                                          ) => (

                                            <li
                                              key={
                                                errorIndex
                                              }
                                            >
                                              {
                                                error
                                              }
                                            </li>

                                          )
                                        )}

                                      </ul>

                                    ) : (

                                      <span className="text-success">
                                        ✓ Ready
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


                    <div
                      className="modal-footer"
                      style={
                        modalFooterStyle
                      }
                    >

                      <button
                        type="button"
                        className="btn btn-secondary"
                        disabled={
                          importing
                        }
                        onClick={() =>
                          setShowImportModal(
                            false
                          )
                        }
                      >
                        Close
                      </button>


                      {canDownload && (

                        <button
                          type="button"
                          className="btn btn-info"
                          disabled={
                            importing
                          }
                          onClick={
                            downloadExcelSample
                          }
                        >
                          Download Sample
                        </button>

                      )}


                      <button
                        type="button"
                        className="btn btn-success"
                        disabled={
                          importing ||
                          !validImportRows.length
                        }
                        onClick={
                          importSubjects
                        }
                      >

                        {importing
                          ? "Importing..."
                          : `Import Valid (${validImportRows.length})`
                        }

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


export default AdminSubjectCreationPage;
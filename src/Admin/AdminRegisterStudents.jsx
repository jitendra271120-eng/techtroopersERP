import React, {
  useEffect,
  useMemo,
  useRef,
  useState
} from "react";

import {
  collection,
  getDoc,
  getDocs,
  query,
  where,
  serverTimestamp,
  doc,
  deleteDoc,
  setDoc
} from "firebase/firestore";

import {
  createUserWithEmailAndPassword,
  getAuth,
  onAuthStateChanged,
  signOut,
  deleteUser as deleteAuthUser
} from "firebase/auth";

import {
  getApp,
  getApps,
  initializeApp
} from "firebase/app";

import {
  ref,
  uploadBytesResumable,
  getDownloadURL
} from "firebase/storage";

import * as XLSX from "xlsx";

import {
  auth,
  db,
  storage
} from "../firebase/firebase";

import {
  usePagePermissions
} from "../hooks/usePagePermissions";


const normalizeRole = value =>

  String(
    value || ""
  )
    .trim()
    .toLowerCase()
    .replace(
      /[\s_-]/g,
      ""
    );


const AdminRegisterStudentsPage = () => {

  /* =========================================================
     PAGE PERMISSIONS
     activeRole = currently selected role from top navbar.
  ========================================================= */

  const {
    activeRole,
    pagePath,
    loading: permissionLoading,
    error: permissionError,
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
     LOGGED-IN ERP USER / COLLEGE SCOPE
  ========================================================= */

  const [currentERPUser, setCurrentERPUser] = useState(null);

  const [currentUserLoading, setCurrentUserLoading] = useState(true);

  const [scopeError, setScopeError] = useState("");

  const [scopedCollegeId, setScopedCollegeId] = useState("");


  const currentUserCollegeKey =
    currentERPUser?.collegeId ||
    currentERPUser?.college?.id ||
    currentERPUser?.college?.value ||
    currentERPUser?.college ||
    currentERPUser?.collegeCode ||
    "";

  /* =========================================================
     EMPTY FORM
  ========================================================= */

  const emptyForm = {

    rollNumber: "",
    name: "",
    registrationCode: "",

    email: "",
    password: "",

    collegeId: "",
    collegeName: "",

    departmentId: "",
    departmentName: "",

    branchId: "",
    branchName: "",

    session: "",

    section: "",

    academicMode: "",

    semesterOrYear: "",

    role: "student",

    roles: ["student"],

    mobile: "",

    guardianMobile: "",

    currentAddress: "",

    permanentAddress: "",

    education: [
      {
        exam: "10th",
        board: "",
        percentage: ""
      }
    ],

    documents: [],

    status: "active"
  };


  /* =========================================================
     BASIC STATES
  ========================================================= */

  const [viewStudent, setViewStudent] = useState(null);

  const [form, setForm] = useState(emptyForm);

  const [editId, setEditId] = useState(null);

  const [showModal, setShowModal] = useState(false);


  /* =========================================================
     MASTER DATA
  ========================================================= */

  const [colleges, setColleges] = useState([]);

  const [allDepartments, setAllDepartments] = useState([]);

  const [allBranches, setAllBranches] = useState([]);

  const [allSessions, setAllSessions] = useState([]);


  /* =========================================================
     STUDENTS
  ========================================================= */

  const [students, setStudents] = useState([]);

  const [loading, setLoading] = useState(false);

  const [pageLoading, setPageLoading] = useState(false);

  const [uploadProgress, setUploadProgress] = useState({});


  /* =========================================================
     SEARCH / FILTER
  ========================================================= */

  const [searchText, setSearchText] = useState("");

  const [filterCollegeId, setFilterCollegeId] = useState("");

  const [filterDepartmentId, setFilterDepartmentId] = useState("");

  const [filterBranchId, setFilterBranchId] = useState("");

  const [filterSession, setFilterSession] = useState("");

  const [
    filterSemesterOrYear,
    setFilterSemesterOrYear
  ] = useState("");

  const [filterSection, setFilterSection] = useState("");

  const [filterStatus, setFilterStatus] = useState("");


  /* =========================================================
     EXCEL IMPORT
  ========================================================= */

  const excelFileRef = useRef(null);

  const [showImportModal, setShowImportModal] = useState(false);

  const [importFileName, setImportFileName] = useState("");

  const [importRows, setImportRows] = useState([]);

  const [importing, setImporting] = useState(false);

  const [importProgress, setImportProgress] = useState({
    current: 0,
    total: 0
  });


  /* =========================================================
     EXPORT COLUMNS
  ========================================================= */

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
      label: "Name"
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
      key: "currentAddress",
      label: "Current Address"
    },

    {
      key: "permanentAddress",
      label: "Permanent Address"
    },

    {
      key: "educationDetails",
      label: "Education Details"
    },

    {
      key: "studentStatus",
      label: "Student Status"
    }

  ];


  const [exportColumns, setExportColumns] = useState(
    exportableColumns.map(column => column.key)
  );


  /* =========================================================
     LOAD LOGGED-IN ERP USER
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
            setScopedCollegeId("");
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

            if (!userData && firebaseUser.email) {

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
                  id: userSnapshot.docs[0].id,
                  ...userSnapshot.docs[0].data()
                };

              }

            }

            setCurrentERPUser(
              userData
            );

          } catch (error) {

            console.error(
              "Unable to load logged-in ERP user:",
              error
            );

            setCurrentERPUser(null);
            setScopedCollegeId("");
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
     LOAD DATA

     Super Admin -> all colleges / all students
     Other roles -> only logged-in user's college
  ========================================================= */

  useEffect(() => {

    if (
      permissionLoading ||
      currentUserLoading ||
      !canView
    ) {
      return;
    }

    loadInitialData();

  }, [
    permissionLoading,
    currentUserLoading,
    canView,
    activeRole,
    isSuperAdmin,
    currentUserCollegeKey
  ]);


  const loadInitialData = async () => {

    try {

      setPageLoading(true);
      setScopeError("");

      /* ================= COLLEGES ================= */

      const collegeSnap =
        await getDocs(
          collection(
            db,
            "colleges"
          )
        );

      const allCollegeData =
        collegeSnap.docs.map(d => ({
          id: d.id,
          ...d.data()
        }));

      allCollegeData.sort(
        (a, b) =>
          String(
            a.name || ""
          ).localeCompare(
            String(
              b.name || ""
            )
          )
      );

      let allowedCollegeId = "";
      let visibleColleges = allCollegeData;

      if (!isSuperAdmin) {

        const key =
          String(
            currentUserCollegeKey ||
            currentERPUser?.collegeName ||
            currentERPUser?.college?.name ||
            ""
          ).trim();

        const assignedCollege =
          allCollegeData.find(college =>
            college.id === key ||
            String(college.collegeId || "") === key ||
            String(college.code || "") === key ||
            (
              currentERPUser?.collegeName &&
              normalizeText(college.name) ===
              normalizeText(currentERPUser.collegeName)
            )
          );

        if (!assignedCollege) {

          setScopedCollegeId("");
          setColleges([]);
          setAllDepartments([]);
          setAllBranches([]);
          setAllSessions([]);
          setStudents([]);
          setFilterCollegeId("");
          setScopeError(
            "No valid college is assigned to your ERP user account."
          );
          return;

        }

        allowedCollegeId =
          assignedCollege.id;

        visibleColleges =
          [assignedCollege];

      }

      setScopedCollegeId(
        allowedCollegeId
      );

      setColleges(
        visibleColleges
      );

      if (!isSuperAdmin) {

        setFilterCollegeId(
          allowedCollegeId
        );

      } else {

        setFilterCollegeId(
          ""
        );

      }

      setFilterDepartmentId("");
      setFilterBranchId("");
      setFilterSession("");
      setFilterSemesterOrYear("");
      setFilterSection("");

      /* ================= DEPARTMENTS ================= */

      let departmentSnap;

      if (isSuperAdmin) {

        departmentSnap =
          await getDocs(
            collection(
              db,
              "departments"
            )
          );

      } else {

        departmentSnap =
          await getDocs(
            query(
              collection(
                db,
                "departments"
              ),
              where(
                "collegeId",
                "==",
                allowedCollegeId
              )
            )
          );

      }

      const departmentData =
        departmentSnap.docs.map(d => ({
          id: d.id,
          ...d.data()
        }));

      setAllDepartments(
        departmentData
      );

      /* ================= BRANCHES ================= */

      let branchSnap;

      if (isSuperAdmin) {

        branchSnap =
          await getDocs(
            collection(
              db,
              "branches"
            )
          );

      } else {

        branchSnap =
          await getDocs(
            query(
              collection(
                db,
                "branches"
              ),
              where(
                "collegeId",
                "==",
                allowedCollegeId
              )
            )
          );

      }

      const branchData =
        branchSnap.docs.map(d => ({
          id: d.id,
          ...d.data()
        }));

      setAllBranches(
        branchData
      );

      /* ================= SESSIONS ================= */

      const sessionSnap =
        await getDocs(
          collection(
            db,
            "sessions"
          )
        );

      const visibleBranchIds =
        new Set(
          branchData.map(
            branch => branch.id
          )
        );

      const sessionData =
        sessionSnap.docs
          .map(d => ({
            id: d.id,
            ...d.data()
          }))
          .filter(session =>
            isSuperAdmin ||
            visibleBranchIds.has(
              session.branchId
            )
          );

      setAllSessions(
        sessionData
      );

      /* ================= STUDENTS ================= */

      let studentSnap;

      if (isSuperAdmin) {

        studentSnap =
          await getDocs(
            query(
              collection(
                db,
                "users"
              ),
              where(
                "role",
                "==",
                "student"
              )
            )
          );

      } else {

        studentSnap =
          await getDocs(
            query(
              collection(
                db,
                "users"
              ),
              where(
                "collegeId",
                "==",
                allowedCollegeId
              )
            )
          );

      }

      const studentData =
        studentSnap.docs
          .map(d => ({
            id: d.id,
            ...d.data()
          }))
          .filter(student =>
            student.role === "student" ||
            (
              Array.isArray(student.roles) &&
              student.roles.includes("student")
            )
          )
          .filter(student =>
            isSuperAdmin ||
            student.collegeId ===
              allowedCollegeId
          );

      setStudents(
        studentData
      );

    } catch (error) {

      console.error(
        "Error loading student data:",
        error
      );

      setScopeError(
        error.message ||
        "Unable to load student data."
      );

    } finally {

      setPageLoading(false);

    }

  };


  /* =========================================================
     FETCH STUDENTS AGAIN
  ========================================================= */

  const fetchStudents = async () => {

    try {

      let snap;

      if (isSuperAdmin) {

        snap =
          await getDocs(
            query(
              collection(
                db,
                "users"
              ),
              where(
                "role",
                "==",
                "student"
              )
            )
          );

      } else {

        if (!scopedCollegeId) {
          setStudents([]);
          return;
        }

        snap =
          await getDocs(
            query(
              collection(
                db,
                "users"
              ),
              where(
                "collegeId",
                "==",
                scopedCollegeId
              )
            )
          );

      }

      const list =
        snap.docs
          .map(d => ({
            id: d.id,
            ...d.data()
          }))
          .filter(student =>
            student.role === "student" ||
            (
              Array.isArray(student.roles) &&
              student.roles.includes("student")
            )
          )
          .filter(student =>
            isSuperAdmin ||
            student.collegeId ===
              scopedCollegeId
          );

      setStudents(
        list
      );

    } catch (error) {

      console.error(
        "Unable to refresh students:",
        error
      );

    }

  };


  const canAccessCollege = targetCollegeId => {

    if (isSuperAdmin) {
      return true;
    }

    return Boolean(
      scopedCollegeId
    ) &&
    targetCollegeId ===
      scopedCollegeId;

  };


  const canAccessStudent = student => {

    if (isSuperAdmin) {
      return true;
    }

    return Boolean(student) &&
      canAccessCollege(
        student.collegeId
      );

  };


  /* =========================================================
     SECONDARY AUTH
     IMPORTANT:
     Prevents Admin logout while creating Student accounts
  ========================================================= */

  const getStudentCreatorAuth = () => {

    const appName =
      "studentAccountCreator";


    let secondaryApp =
      getApps().find(
        app =>
          app.name === appName
      );


    if (!secondaryApp) {

      secondaryApp =
        initializeApp(
          getApp().options,
          appName
        );

    }


    return getAuth(
      secondaryApp
    );

  };


  /* =========================================================
     HELPERS
  ========================================================= */

  const normalizeText = value =>

    String(
      value ?? ""
    )
      .trim()
      .toLowerCase();


  const getCollegeName = id =>

    colleges.find(
      item =>
        item.id === id
    )?.name || "";


  const getDepartmentName = id =>

    allDepartments.find(
      item =>
        item.id === id
    )?.name || "";


  const getBranchName = id =>

    allBranches.find(
      item =>
        item.id === id
    )?.name || "";


  /* =========================================================
     FORM OPTIONS
  ========================================================= */

  const formDepartments = useMemo(() => {

    if (!form.collegeId) {
      return [];
    }


    return allDepartments.filter(
      department =>
        department.collegeId ===
        form.collegeId
    );

  }, [
    form.collegeId,
    allDepartments
  ]);


  const formBranches = useMemo(() => {

    if (!form.departmentId) {
      return [];
    }


    return allBranches.filter(
      branch =>
        branch.departmentId ===
        form.departmentId
    );

  }, [
    form.departmentId,
    allBranches
  ]);


  const formSessions = useMemo(() => {

    if (!form.branchId) {
      return [];
    }


    return allSessions.filter(
      session =>
        session.branchId ===
        form.branchId
    );

  }, [
    form.branchId,
    allSessions
  ]);


  const formAcademicUnits = useMemo(() => {

    const department =
      allDepartments.find(
        d =>
          d.id ===
          form.departmentId
      );


    return Array.isArray(
      department?.schemeValues
    )
      ? department.schemeValues
      : [];

  }, [
    form.departmentId,
    allDepartments
  ]);


  const formSections = useMemo(() => {

    const selectedSession =
      formSessions.find(
        item =>
          item.session ===
          form.session
      );


    return Array.isArray(
      selectedSession?.sections
    )
      ? selectedSession.sections
      : [];

  }, [
    formSessions,
    form.session
  ]);


  /* =========================================================
     FILTER OPTIONS
  ========================================================= */

  const filterDepartments = useMemo(() => {

    if (!filterCollegeId) {
      return [];
    }


    return allDepartments.filter(
      department =>
        department.collegeId ===
        filterCollegeId
    );

  }, [
    filterCollegeId,
    allDepartments
  ]);


  const filterBranches = useMemo(() => {

    if (!filterDepartmentId) {
      return [];
    }


    return allBranches.filter(
      branch =>
        branch.departmentId ===
        filterDepartmentId
    );

  }, [
    filterDepartmentId,
    allBranches
  ]);


  const filterSessions = useMemo(() => {

    if (!filterBranchId) {
      return [];
    }


    return allSessions.filter(
      session =>
        session.branchId ===
        filterBranchId
    );

  }, [
    filterBranchId,
    allSessions
  ]);


  const filterAcademicUnits = useMemo(() => {

    if (!filterDepartmentId) {
      return [];
    }


    const department =
      allDepartments.find(
        d =>
          d.id ===
          filterDepartmentId
      );


    return Array.isArray(
      department?.schemeValues
    )
      ? department.schemeValues
      : [];

  }, [
    filterDepartmentId,
    allDepartments
  ]);


  const filterSections = useMemo(() => {

    const session =
      filterSessions.find(
        item =>
          item.session ===
          filterSession
      );


    return Array.isArray(
      session?.sections
    )
      ? session.sections
      : [];

  }, [
    filterSessions,
    filterSession
  ]);


  /* =========================================================
     FORM CHANGE
  ========================================================= */

  const handleChange = e => {

    const {
      name,
      value
    } = e.target;


    /* ================= COLLEGE ================= */

    if (
      name ===
      "collegeId"
    ) {

      if (!isSuperAdmin) {
        return;
      }

      const college =
        colleges.find(
          c =>
            c.id === value
        );


      setForm(prev => ({

        ...prev,

        collegeId:
          value,

        collegeName:
          college?.name || "",

        departmentId:
          "",

        departmentName:
          "",

        branchId:
          "",

        branchName:
          "",

        session:
          "",

        academicMode:
          "",

        semesterOrYear:
          "",

        section:
          ""

      }));


      return;

    }


    /* ================= DEPARTMENT ================= */

    if (
      name ===
      "departmentId"
    ) {

      const department =
        allDepartments.find(
          d =>
            d.id === value
        );


      setForm(prev => ({

        ...prev,

        departmentId:
          value,

        departmentName:
          department?.name || "",

        academicMode:
          department?.schemeType || "",

        branchId:
          "",

        branchName:
          "",

        session:
          "",

        semesterOrYear:
          "",

        section:
          ""

      }));


      return;

    }


    /* ================= BRANCH ================= */

    if (
      name ===
      "branchId"
    ) {

      const branch =
        allBranches.find(
          b =>
            b.id === value
        );


      setForm(prev => ({

        ...prev,

        branchId:
          value,

        branchName:
          branch?.name || "",

        session:
          "",

        semesterOrYear:
          "",

        section:
          ""

      }));


      return;

    }


    /* ================= SESSION ================= */

    if (
      name ===
      "session"
    ) {

      setForm(prev => ({

        ...prev,

        session:
          value,

        semesterOrYear:
          "",

        section:
          ""

      }));


      return;

    }


    /* ================= SEMESTER / YEAR ================= */

    if (
      name ===
      "semesterOrYear"
    ) {

      setForm(prev => ({

        ...prev,

        semesterOrYear:
          value,

        section:
          ""

      }));


      return;

    }


    setForm(prev => ({

      ...prev,

      [name]:
        value

    }));

  };


  /* =========================================================
     EDUCATION
  ========================================================= */

  const handleEducationChange = (
    index,
    field,
    value
  ) => {

    const updated =
      [...form.education];


    updated[index] = {

      ...updated[index],

      [field]:
        value

    };


    setForm(prev => ({

      ...prev,

      education:
        updated

    }));

  };


  const addEducation = () => {

    setForm(prev => ({

      ...prev,

      education: [

        ...prev.education,

        {
          exam: "",
          board: "",
          percentage: ""
        }

      ]

    }));

  };


  const removeEducation = index => {

    const updated =
      form.education.filter(
        (_, i) =>
          i !== index
      );


    setForm(prev => ({

      ...prev,

      education:
        updated

    }));

  };


  /* =========================================================
     DOCUMENTS
  ========================================================= */

  const addDocumentRow = () => {

    setForm(prev => ({

      ...prev,

      documents: [

        ...(prev.documents || []),

        {
          title: "",
          type: "",
          remarks: "",
          file: null,
          fileName: "",
          fileUrl: "",
          uploadedAt: null
        }

      ]

    }));

  };


  const updateDocumentRow = (
    index,
    field,
    value
  ) => {

    const updated =
      [...(form.documents || [])];


    updated[index] = {

      ...updated[index],

      [field]:
        value

    };


    if (
      field ===
      "file"
    ) {

      updated[index].fileName =
        value?.name || "";

    }


    setForm(prev => ({

      ...prev,

      documents:
        updated

    }));

  };


  const removeDocumentRow = index => {

    const updated =
      (form.documents || []).filter(
        (_, i) =>
          i !== index
      );


    setForm(prev => ({

      ...prev,

      documents:
        updated

    }));

  };


  /* =========================================================
     UPLOAD DOCUMENTS
  ========================================================= */

  const uploadStudentDocuments =
    async studentId => {

      const uploadedDocs = [];


      for (
        let i = 0;
        i <
        (form.documents || []).length;
        i++
      ) {

        const documentData =
          form.documents[i];


        if (
          documentData.file
        ) {

          const filePath =
            `student_documents/${studentId}/${Date.now()}_${documentData.file.name}`;


          const storageRef =
            ref(
              storage,
              filePath
            );


          const uploadTask =
            uploadBytesResumable(
              storageRef,
              documentData.file
            );


          const fileUrl =
            await new Promise(
              (
                resolve,
                reject
              ) => {

                uploadTask.on(

                  "state_changed",

                  snapshot => {

                    const progress =
                      Math.round(
                        (
                          snapshot.bytesTransferred /
                          snapshot.totalBytes
                        ) * 100
                      );


                    setUploadProgress(
                      prev => ({
                        ...prev,
                        [i]:
                          progress
                      })
                    );

                  },

                  error =>
                    reject(
                      error
                    ),

                  async () => {

                    const url =
                      await getDownloadURL(
                        uploadTask.snapshot.ref
                      );


                    resolve(
                      url
                    );

                  }

                );

              }
            );


          uploadedDocs.push({

            title:
              documentData.title,

            type:
              documentData.type,

            remarks:
              documentData.remarks,

            fileName:
              documentData.file.name,

            fileUrl,

            storagePath:
              filePath,

            uploadedAt:
              new Date().toISOString()

          });

        } else {

          uploadedDocs.push({

            title:
              documentData.title,

            type:
              documentData.type,

            remarks:
              documentData.remarks,

            fileName:
              documentData.fileName || "",

            fileUrl:
              documentData.fileUrl || "",

            storagePath:
              documentData.storagePath || "",

            uploadedAt:
              documentData.uploadedAt || null

          });

        }

      }


      return uploadedDocs;

    };


  /* =========================================================
     SINGLE STUDENT SUBMIT
  ========================================================= */

  const submitStudent = async e => {

    e.preventDefault();


    if (editId && !canEdit) {

      alert(
        "You do not have Edit permission."
      );

      return;

    }


    if (!editId && !canAdd) {

      alert(
        "You do not have Add permission."
      );

      return;

    }


    if (!canAccessCollege(form.collegeId)) {

      alert(
        "You cannot manage students from another college."
      );

      return;

    }


    const requiredFields = [

      form.rollNumber,

      form.name,

      form.email,

      form.registrationCode,

      form.collegeId,

      form.departmentId,

      form.branchId,

      form.session,

      form.semesterOrYear,

      form.section

    ];


    if (
      !editId &&
      !form.password
    ) {

      alert(
        "Password is required"
      );

      return;

    }


    if (
      !editId &&
      form.password.length < 6
    ) {

      alert(
        "Password must contain at least 6 characters"
      );

      return;

    }


    if (
      requiredFields.some(
        value =>
          !String(
            value || ""
          ).trim()
      )
    ) {

      alert(
        "All required fields are required"
      );

      return;

    }


    let createdAuthUser = null;

    const secondaryAuth =
      getStudentCreatorAuth();


    try {

      setLoading(true);


      /* ================= DUPLICATE ROLL ================= */

      const rollQ =
        query(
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
            "rollNumber",
            "==",
            form.rollNumber
          )
        );


      const rollSnap =
        await getDocs(
          rollQ
        );


      if (
        !rollSnap.empty
      ) {

        const conflict =
          rollSnap.docs.some(
            d =>
              d.id !== editId
          );


        if (
          conflict
        ) {

          alert(
            "Roll Number already exists"
          );

          return;

        }

      }


      /* ================= REGISTRATION CODE DUPLICATE ================= */

      const regQ =
        query(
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
            "registrationCode",
            "==",
            form.registrationCode
          )
        );


      const regSnap =
        await getDocs(
          regQ
        );


      if (
        !regSnap.empty
      ) {

        const conflict =
          regSnap.docs.some(
            d =>
              d.id !== editId
          );


        if (
          conflict
        ) {

          alert(
            "Registration Code already exists"
          );

          return;

        }

      }


      let studentId =
        editId;


      /* ================= NEW ACCOUNT ================= */

      if (
        !editId
      ) {

        const userCredential =
          await createUserWithEmailAndPassword(
            secondaryAuth,
            form.email.trim(),
            form.password
          );


        createdAuthUser =
          userCredential.user;


        studentId =
          userCredential.user.uid;

      }


      const uploadedDocuments =
        await uploadStudentDocuments(
          studentId
        );


      const {
        password,
        ...formWithoutPassword
      } = form;


      const studentData = {

        ...formWithoutPassword,

        email:
          form.email.trim().toLowerCase(),

        documents:
          uploadedDocuments,

        role:
          "student",

        roles:
          ["student"],

        uid:
          studentId,

        updatedAt:
          serverTimestamp()

      };


      if (
        editId
      ) {

        await setDoc(

          doc(
            db,
            "users",
            editId
          ),

          studentData,

          {
            merge: true
          }

        );

      } else {

        await setDoc(

          doc(
            db,
            "users",
            studentId
          ),

          {

            ...studentData,

            createdAt:
              serverTimestamp()

          }

        );

      }


      try {

        await signOut(
          secondaryAuth
        );

      } catch {
        // Ignore secondary auth logout issue
      }


      setShowModal(false);

      setForm(
        emptyForm
      );

      setEditId(null);

      setUploadProgress({});


      await fetchStudents();


      alert(
        editId
          ? "Student updated successfully"
          : "Student added successfully"
      );

    } catch (error) {

      console.error(
        error
      );


      /*
        If Auth account was created
        but Firestore/document operation failed,
        try rolling back the Auth account.
      */

      if (
        createdAuthUser &&
        !editId
      ) {

        try {

          await deleteAuthUser(
            createdAuthUser
          );

        } catch (
          rollbackError
        ) {

          console.error(
            "Unable to rollback Auth user:",
            rollbackError
          );

        }

      }


      alert(
        error.message ||
        "Unable to save student"
      );

    } finally {

      try {

        await signOut(
          secondaryAuth
        );

      } catch {
        // Ignore
      }


      setLoading(false);

    }

  };


  /* =========================================================
     EDIT
  ========================================================= */

  const handleEdit = student => {

    if (!canEdit) {

      alert(
        "You do not have Edit permission."
      );

      return;

    }


    if (!canAccessStudent(student)) {

      alert(
        "You cannot edit a student from another college."
      );

      return;

    }


    setEditId(
      student.id
    );


    setForm({

      ...emptyForm,

      ...student,

      collegeId:
        isSuperAdmin
          ? student.collegeId || ""
          : scopedCollegeId,

      collegeName:
        isSuperAdmin
          ? student.collegeName ||
            getCollegeName(student.collegeId)
          : getCollegeName(scopedCollegeId) ||
            student.collegeName ||
            currentERPUser?.collegeName ||
            "",

      password:
        "",

      roles:
        ["student"],

      education:
        student.education?.length
          ? student.education
          : [
              {
                exam: "10th",
                board: "",
                percentage: ""
              }
            ],

      documents:
        student.documents || []

    });


    setShowModal(true);

  };


  /* =========================================================
     DELETE
  ========================================================= */

  const handleDeleteStudent =
    async student => {

      if (!canDelete) {

        alert(
          "You do not have Delete permission."
        );

        return;

      }


      if (!canAccessStudent(student)) {

        alert(
          "You cannot delete a student from another college."
        );

        return;

      }


      if (
        !window.confirm(
          `Are you sure you want to delete ${student.name || "this student"}?`
        )
      ) {

        return;

      }


      try {

        await deleteDoc(
          doc(
            db,
            "users",
            student.id
          )
        );


        await fetchStudents();


        alert(
          "Student record deleted"
        );

      } catch (error) {

        alert(
          error.message
        );

      }

    };


  /* =========================================================
     FILTER HANDLERS
  ========================================================= */

  const handleFilterCollege =
    e => {

      if (!isSuperAdmin) {

        setFilterCollegeId(
          scopedCollegeId
        );

        return;

      }


      setFilterCollegeId(
        e.target.value
      );


      setFilterDepartmentId("");

      setFilterBranchId("");

      setFilterSession("");

      setFilterSemesterOrYear("");

      setFilterSection("");

    };


  const handleFilterDepartment =
    e => {

      setFilterDepartmentId(
        e.target.value
      );


      setFilterBranchId("");

      setFilterSession("");

      setFilterSemesterOrYear("");

      setFilterSection("");

    };


  const handleFilterBranch =
    e => {

      setFilterBranchId(
        e.target.value
      );


      setFilterSession("");

      setFilterSemesterOrYear("");

      setFilterSection("");

    };


  const handleFilterSession =
    e => {

      setFilterSession(
        e.target.value
      );


      setFilterSemesterOrYear("");

      setFilterSection("");

    };


  const clearFilters = () => {

    setSearchText("");

    setFilterCollegeId(
      isSuperAdmin
        ? ""
        : scopedCollegeId
    );

    setFilterDepartmentId("");

    setFilterBranchId("");

    setFilterSession("");

    setFilterSemesterOrYear("");

    setFilterSection("");

    setFilterStatus("");

  };


  /* =========================================================
     FILTERED STUDENTS
  ========================================================= */

  const filteredStudents =
    useMemo(() => {

      let result =
        [...students];


      if (!isSuperAdmin) {

        result =
          result.filter(
            student =>
              student.collegeId ===
              scopedCollegeId
          );

      }


      /* ================= COLLEGE ================= */

      if (
        filterCollegeId
      ) {

        result =
          result.filter(
            student =>
              student.collegeId ===
              filterCollegeId
          );

      }


      /* ================= DEPARTMENT ================= */

      if (
        filterDepartmentId
      ) {

        result =
          result.filter(
            student =>
              student.departmentId ===
              filterDepartmentId
          );

      }


      /* ================= BRANCH ================= */

      if (
        filterBranchId
      ) {

        result =
          result.filter(
            student =>
              student.branchId ===
              filterBranchId
          );

      }


      /* ================= SESSION ================= */

      if (
        filterSession
      ) {

        result =
          result.filter(
            student =>
              student.session ===
              filterSession
          );

      }


      /* ================= SEMESTER / YEAR ================= */

      if (
        filterSemesterOrYear
      ) {

        result =
          result.filter(
            student =>
              student.semesterOrYear ===
              filterSemesterOrYear
          );

      }


      /* ================= SECTION ================= */

      if (
        filterSection
      ) {

        result =
          result.filter(
            student =>
              student.section ===
              filterSection
          );

      }


      /* ================= STATUS ================= */

      if (
        filterStatus
      ) {

        result =
          result.filter(
            student =>
              student.status ===
              filterStatus
          );

      }


      /* ================= SEARCH ================= */

      const text =
        normalizeText(
          searchText
        );


      if (
        text
      ) {

        result =
          result.filter(
            student => {

              const educationText =
                (student.education || [])
                  .map(
                    edu =>
                      `${edu.exam || ""} ${edu.board || ""} ${edu.percentage || ""}`
                  )
                  .join(" ");


              const searchData = [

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

                educationText

              ]
                .join(" ")
                .toLowerCase();


              return searchData.includes(
                text
              );

            }
          );

      }


      result.sort(
        (a, b) =>
          String(
            a.name || ""
          ).localeCompare(
            String(
              b.name || ""
            )
          )
      );


      return result;

    }, [

      students,

      searchText,

      filterCollegeId,

      filterDepartmentId,

      filterBranchId,

      filterSession,

      filterSemesterOrYear,

      filterSection,

      filterStatus,

      isSuperAdmin,

      scopedCollegeId

    ]);


  /* =========================================================
     EXPORT DATA
  ========================================================= */

  const getEducationText =
    education => {

      if (
        !education?.length
      ) {

        return "";

      }


      return education
        .map(
          item =>
            `${item.exam || ""} | ${item.board || ""} | ${item.percentage || ""}%`
        )
        .join("; ");

    };


  const getExportRows = () => {

    return filteredStudents.map(
      student => ({

        registrationCode:
          student.registrationCode || "",

        rollNumber:
          student.rollNumber || "",

        name:
          student.name || "",

        email:
          student.email || "",

        mobile:
          student.mobile || "",

        guardianMobile:
          student.guardianMobile || "",

        collegeName:
          student.collegeName || "",

        departmentName:
          student.departmentName || "",

        branchName:
          student.branchName || "",

        session:
          student.session || "",

        academicMode:
          student.academicMode || "",

        semesterOrYear:
          student.semesterOrYear || "",

        section:
          student.section || "",

        currentAddress:
          student.currentAddress || "",

        permanentAddress:
          student.permanentAddress || "",

        educationDetails:
          getEducationText(
            student.education
          ),

        studentStatus:
          student.status || ""

      })
    );

  };


  /* =========================================================
     EXPORT TO EXCEL
  ========================================================= */

  const exportToExcel = () => {

    if (!canExport) {

      alert(
        "You do not have Export permission."
      );

      return;

    }


    if (
      exportColumns.length ===
      0
    ) {

      alert(
        "Select at least one export field"
      );

      return;

    }


    if (
      filteredStudents.length ===
      0
    ) {

      alert(
        "No student data to export"
      );

      return;

    }


    const rows =
      getExportRows();


    const exportData =
      rows.map(row => {

        const result = {};


        exportColumns.forEach(
          columnKey => {

            const column =
              exportableColumns.find(
                item =>
                  item.key ===
                  columnKey
              );


            result[
              column?.label ||
              columnKey
            ] =
              row[
                columnKey
              ] || "";

          }
        );


        return result;

      });


    const worksheet =
      XLSX.utils.json_to_sheet(
        exportData
      );


    worksheet["!cols"] =
      exportColumns.map(
        columnKey => {

          const column =
            exportableColumns.find(
              item =>
                item.key ===
                columnKey
            );


          return {
            wch:
              columnKey.includes(
                "Address"
              ) ||
              columnKey ===
                "educationDetails"
                ? 35
                : Math.max(
                    15,
                    (
                      column?.label ||
                      ""
                    ).length + 3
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


    XLSX.writeFile(
      workbook,
      "Students_Export.xlsx"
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
      exportColumns.length ===
      0
    ) {

      alert(
        "Select at least one export field"
      );

      return;

    }


    if (
      filteredStudents.length ===
      0
    ) {

      alert(
        "No student data to export"
      );

      return;

    }


    const rows =
      getExportRows();


    let html = `

      <html>

      <head>

        <title>
          Students Report
        </title>

        <style>

          body {
            font-family: Arial, sans-serif;
            padding: 15px;
          }

          h3 {
            text-align: center;
          }

          table {
            width: 100%;
            border-collapse: collapse;
            font-size: 10px;
          }

          th,
          td {
            border: 1px solid #444;
            padding: 5px;
            text-align: left;
            vertical-align: top;
          }

          th {
            background: #f2f2f2;
          }

        </style>

      </head>

      <body>

        <h3>
          Students Report
        </h3>

        <p>
          Total Records:
          ${filteredStudents.length}
        </p>

        <table>

          <thead>

            <tr>

    `;


    exportColumns.forEach(
      columnKey => {

        const column =
          exportableColumns.find(
            item =>
              item.key ===
              columnKey
          );


        html +=
          `<th>
            ${escapeHtml(
              column?.label ||
              columnKey
            )}
          </th>`;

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


        exportColumns.forEach(
          columnKey => {

            html +=
              `<td>
                ${escapeHtml(
                  row[columnKey] || ""
                )}
              </td>`;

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


    if (
      !printWindow
    ) {

      alert(
        "Please allow pop-ups to export PDF."
      );

      return;

    }


    printWindow.document.write(
      html
    );


    printWindow.document.close();


    setTimeout(
      () => {

        printWindow.print();

      },
      300
    );

  };


  /* =========================================================
     EXPORT FIELD CHANGE
  ========================================================= */

  const toggleExportColumn =
    columnKey => {

      if (!canExport) {
        return;
      }

      setExportColumns(
        previous => {

          if (
            previous.includes(
              columnKey
            )
          ) {

            return previous.filter(
              item =>
                item !==
                columnKey
            );

          }


          return [

            ...previous,

            columnKey

          ];

        }
      );

    };


  /* =========================================================
     DOWNLOAD EXCEL SAMPLE
  ========================================================= */

  const downloadExcelSample = () => {

    if (!canDownload) {

      alert(
        "You do not have Download permission."
      );

      return;

    }

    /*
      Find one valid academic chain so sample contains
      actual names from Firestore when possible.
    */

    const sampleCollege =
      colleges[0];


    const sampleDepartment =
      allDepartments.find(
        department =>
          department.collegeId ===
          sampleCollege?.id
      );


    const sampleBranch =
      allBranches.find(
        branch =>
          branch.departmentId ===
          sampleDepartment?.id
      );


    const sampleSession =
      allSessions.find(
        session =>
          session.branchId ===
          sampleBranch?.id
      );


    const sampleAcademicUnit =
      Array.isArray(
        sampleDepartment?.schemeValues
      )
        ? (
            sampleDepartment
              .schemeValues[0] ||
            ""
          )
        : "";


    const sampleSection =
      Array.isArray(
        sampleSession?.sections
      )
        ? (
            sampleSession
              .sections[0] ||
            ""
          )
        : "";


    const sampleData = [

      {

        "Registration Code":
          "REG-2026-001",

        "Roll Number":
          "20260001",

        "Name":
          "Sample Student",

        "Email":
          "sample.student@example.com",

        "Password":
          "Student@123",

        "Mobile":
          "9876543210",

        "Guardian Mobile":
          "9876543211",

        "Current Address":
          "Varanasi, Uttar Pradesh",

        "Permanent Address":
          "Varanasi, Uttar Pradesh",

        "College":
          sampleCollege?.name ||
          "Enter exact college name",

        "Department":
          sampleDepartment?.name ||
          "Enter exact department name",

        "Branch":
          sampleBranch?.name ||
          "Enter exact branch name",

        "Session":
          sampleSession?.session ||
          "2026-27",

        "Semester / Year":
          sampleAcademicUnit ||
          "Semester 1",

        "Section":
          sampleSection ||
          "A",

        "Status":
          "active",

        "Education 1 Exam":
          "10th",

        "Education 1 Board":
          "CBSE",

        "Education 1 Percentage":
          "85",

        "Education 2 Exam":
          "12th",

        "Education 2 Board":
          "CBSE",

        "Education 2 Percentage":
          "82",

        "Education 3 Exam":
          "",

        "Education 3 Board":
          "",

        "Education 3 Percentage":
          "",

        "Education 4 Exam":
          "",

        "Education 4 Board":
          "",

        "Education 4 Percentage":
          "",

        "Education 5 Exam":
          "",

        "Education 5 Board":
          "",

        "Education 5 Percentage":
          ""

      }

    ];


    const studentSheet =
      XLSX.utils.json_to_sheet(
        sampleData
      );


    studentSheet["!cols"] =
      Object.keys(
        sampleData[0]
      ).map(key => ({

        wch:
          key.includes(
            "Address"
          )
            ? 30
            : Math.max(
                16,
                key.length + 3
              )

      }));


    /* =====================================================
       ACADEMIC REFERENCE SHEET
    ===================================================== */

    const referenceRows = [];


    colleges.forEach(
      college => {

        const collegeDepartments =
          allDepartments.filter(
            department =>
              department.collegeId ===
              college.id
          );


        collegeDepartments.forEach(
          department => {

            const departmentBranches =
              allBranches.filter(
                branch =>
                  branch.departmentId ===
                  department.id
              );


            departmentBranches.forEach(
              branch => {

                const branchSessions =
                  allSessions.filter(
                    session =>
                      session.branchId ===
                      branch.id
                  );


                const academicUnits =
                  Array.isArray(
                    department.schemeValues
                  ) &&
                  department.schemeValues.length
                    ? department.schemeValues
                    : [""];


                if (
                  branchSessions.length ===
                  0
                ) {

                  academicUnits.forEach(
                    academicUnit => {

                      referenceRows.push({

                        College:
                          college.name || "",

                        Department:
                          department.name || "",

                        Branch:
                          branch.name || "",

                        Session:
                          "",

                        "Academic Mode":
                          department.schemeType || "",

                        "Semester / Year":
                          academicUnit,

                        Section:
                          ""

                      });

                    }
                  );

                } else {

                  branchSessions.forEach(
                    session => {

                      const sections =
                        Array.isArray(
                          session.sections
                        ) &&
                        session.sections.length
                          ? session.sections
                          : [""];


                      academicUnits.forEach(
                        academicUnit => {

                          sections.forEach(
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
                                  academicUnit,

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

              }
            );

          }
        );

      }
    );


    const referenceSheet =
      XLSX.utils.json_to_sheet(
        referenceRows.length
          ? referenceRows
          : [
              {
                College: "",
                Department: "",
                Branch: "",
                Session: "",
                "Academic Mode": "",
                "Semester / Year": "",
                Section: ""
              }
            ]
      );


    referenceSheet["!cols"] = [

      { wch: 30 },

      { wch: 30 },

      { wch: 30 },

      { wch: 15 },

      { wch: 18 },

      { wch: 20 },

      { wch: 12 }

    ];


    /* =====================================================
       INSTRUCTION SHEET
    ===================================================== */

    const instructionData = [

      [
        "STUDENT BULK UPLOAD INSTRUCTIONS"
      ],

      [""],

      [
        "1.",
        "Do not change column headings in Students_Sample sheet."
      ],

      [
        "2.",
        "Registration Code, Roll Number, Name, Email, Password, College, Department, Branch, Session, Semester / Year and Section are mandatory."
      ],

      [
        "3.",
        "Password must contain at least 6 characters."
      ],

      [
        "4.",
        "College, Department, Branch, Session, Semester / Year and Section must match your ERP master data."
      ],

      [
        "5.",
        "Use Academic_Reference sheet to check valid College/Department/Branch/Session combinations."
      ],

      [
        "6.",
        "Status values: active, inactive, passed_out, dropout, blocked."
      ],

      [
        "7.",
        "You can provide up to 5 education qualifications."
      ],

      [
        "8.",
        "Education percentage can contain decimal values, for example 82.50."
      ],

      [
        "9.",
        "One row represents one student."
      ],

      [
        "10.",
        "Email, Roll Number and Registration Code should be unique."
      ],

      [
        "11.",
        "Do not upload student documents through this Excel file. Documents can be added later from Edit Student."
      ]

    ];


    const instructionSheet =
      XLSX.utils.aoa_to_sheet(
        instructionData
      );


    instructionSheet["!cols"] = [

      { wch: 8 },

      { wch: 110 }

    ];


    /* =====================================================
       WORKBOOK
    ===================================================== */

    const workbook =
      XLSX.utils.book_new();


    XLSX.utils.book_append_sheet(
      workbook,
      studentSheet,
      "Students_Sample"
    );


    XLSX.utils.book_append_sheet(
      workbook,
      referenceSheet,
      "Academic_Reference"
    );


    XLSX.utils.book_append_sheet(
      workbook,
      instructionSheet,
      "Instructions"
    );


    XLSX.writeFile(
      workbook,
      "Student_Bulk_Upload_Sample.xlsx"
    );

  };


  /* =========================================================
     NORMALIZE EXCEL HEADER
  ========================================================= */

  const normalizeHeader =
    value =>

      String(
        value || ""
      )
        .toLowerCase()
        .replace(
          /[^a-z0-9]/g,
          ""
        );


  /* =========================================================
     GET EXCEL CELL VALUE
  ========================================================= */

  const getExcelCell = (
    row,
    possibleHeaders
  ) => {

    const keys =
      Object.keys(
        row
      );


    for (
      const header of possibleHeaders
    ) {

      const normalizedHeader =
        normalizeHeader(
          header
        );


      const foundKey =
        keys.find(
          key =>
            normalizeHeader(
              key
            ) ===
            normalizedHeader
        );


      if (
        foundKey !==
        undefined
      ) {

        return String(
          row[foundKey] ?? ""
        ).trim();

      }

    }


    return "";

  };


  /* =========================================================
     FIND MASTER DATA BY NAME
  ========================================================= */

  const findCollegeByName =
    name => {

      const normalized =
        normalizeText(
          name
        );


      return colleges.find(
        college =>
          normalizeText(
            college.name
          ) ===
          normalized
      );

    };


  const findDepartmentByName =
    (
      name,
      collegeId
    ) => {

      const normalized =
        normalizeText(
          name
        );


      return allDepartments.find(
        department =>
          department.collegeId ===
            collegeId &&
          normalizeText(
            department.name
          ) ===
            normalized
      );

    };


  const findBranchByName =
    (
      name,
      departmentId
    ) => {

      const normalized =
        normalizeText(
          name
        );


      return allBranches.find(
        branch => {

          const sameDepartment =
            branch.departmentId ===
            departmentId;


          const sameName =
            normalizeText(
              branch.name
            ) ===
            normalized;


          const sameCode =
            normalizeText(
              branch.code
            ) ===
            normalized;


          return (
            sameDepartment &&
            (
              sameName ||
              sameCode
            )
          );

        }
      );

    };


  /* =========================================================
     EXCEL FILE SELECT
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


    /*
      Allow uploading same file again
    */

    e.target.value = "";


    if (
      !file
    ) {

      return;

    }


    const validExtensions = [
      ".xlsx",
      ".xls"
    ];


    const lowerName =
      file.name.toLowerCase();


    if (
      !validExtensions.some(
        extension =>
          lowerName.endsWith(
            extension
          )
      )
    ) {

      alert(
        "Please select an Excel file (.xlsx or .xls)"
      );

      return;

    }


    try {

      const arrayBuffer =
        await file.arrayBuffer();


      const workbook =
        XLSX.read(
          arrayBuffer,
          {
            type: "array"
          }
        );


      if (
        !workbook.SheetNames.length
      ) {

        alert(
          "Excel file contains no worksheet"
        );

        return;

      }


      const firstSheetName =
        workbook.SheetNames[0];


      const worksheet =
        workbook.Sheets[
          firstSheetName
        ];


      const rawRows =
        XLSX.utils.sheet_to_json(
          worksheet,
          {
            defval: "",
            raw: false
          }
        );


      if (
        !rawRows.length
      ) {

        alert(
          "No student data found in Excel"
        );

        return;

      }


      const parsedRows =
        validateExcelRows(
          rawRows
        );


      setImportFileName(
        file.name
      );


      setImportRows(
        parsedRows
      );


      setImportProgress({
        current: 0,
        total:
          parsedRows.filter(
            row =>
              row.errors.length ===
              0
          ).length
      });


      setShowImportModal(true);

    } catch (error) {

      console.error(
        error
      );


      alert(
        "Unable to read Excel file"
      );

    }

  };


  /* =========================================================
     VALIDATE EXCEL
  ========================================================= */

  const validateExcelRows =
    rawRows => {

      const existingRollNumbers =
        new Set(
          students
            .map(
              student =>
                normalizeText(
                  student.rollNumber
                )
            )
            .filter(Boolean)
        );


      const existingRegistrationCodes =
        new Set(
          students
            .map(
              student =>
                normalizeText(
                  student.registrationCode
                )
            )
            .filter(Boolean)
        );


      const existingEmails =
        new Set(
          students
            .map(
              student =>
                normalizeText(
                  student.email
                )
            )
            .filter(Boolean)
        );


      const batchRollNumbers =
        new Set();


      const batchRegistrationCodes =
        new Set();


      const batchEmails =
        new Set();


      return rawRows.map(
        (
          row,
          index
        ) => {

          const errors = [];


          /* ================= BASIC ================= */

          const registrationCode =
            getExcelCell(
              row,
              [
                "Registration Code",
                "registrationCode"
              ]
            );


          const rollNumber =
            getExcelCell(
              row,
              [
                "Roll Number",
                "Roll No",
                "rollNumber"
              ]
            );


          const name =
            getExcelCell(
              row,
              [
                "Name",
                "Student Name"
              ]
            );


          const email =
            getExcelCell(
              row,
              [
                "Email",
                "Email Address"
              ]
            )
              .toLowerCase();


          const password =
            getExcelCell(
              row,
              [
                "Password"
              ]
            );


          const mobile =
            getExcelCell(
              row,
              [
                "Mobile",
                "Mobile Number"
              ]
            );


          const guardianMobile =
            getExcelCell(
              row,
              [
                "Guardian Mobile",
                "Guardian Mobile Number"
              ]
            );


          const currentAddress =
            getExcelCell(
              row,
              [
                "Current Address"
              ]
            );


          const permanentAddress =
            getExcelCell(
              row,
              [
                "Permanent Address"
              ]
            );


          /* ================= ACADEMIC ================= */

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


          const semesterOrYear =
            getExcelCell(
              row,
              [
                "Semester / Year",
                "Semester",
                "Year",
                "semesterOrYear"
              ]
            );


          const section =
            getExcelCell(
              row,
              [
                "Section"
              ]
            );


          const status =
            (
              getExcelCell(
                row,
                [
                  "Status"
                ]
              ) ||
              "active"
            )
              .toLowerCase();


          /* ================= REQUIRED ================= */

          if (
            !registrationCode
          ) {

            errors.push(
              "Registration Code required"
            );

          }


          if (
            !rollNumber
          ) {

            errors.push(
              "Roll Number required"
            );

          }


          if (
            !name
          ) {

            errors.push(
              "Name required"
            );

          }


          if (
            !email
          ) {

            errors.push(
              "Email required"
            );

          }


          if (
            !password
          ) {

            errors.push(
              "Password required"
            );

          }


          if (
            password &&
            password.length < 6
          ) {

            errors.push(
              "Password must have minimum 6 characters"
            );

          }


          const emailPattern =
            /^[^\s@]+@[^\s@]+\.[^\s@]+$/;


          if (
            email &&
            !emailPattern.test(
              email
            )
          ) {

            errors.push(
              "Invalid Email"
            );

          }


          /* ================= DUPLICATE ROLL ================= */

          const normalizedRoll =
            normalizeText(
              rollNumber
            );


          if (
            normalizedRoll
          ) {

            if (
              existingRollNumbers.has(
                normalizedRoll
              )
            ) {

              errors.push(
                "Roll Number already exists"
              );

            }


            if (
              batchRollNumbers.has(
                normalizedRoll
              )
            ) {

              errors.push(
                "Duplicate Roll Number in Excel"
              );

            }


            batchRollNumbers.add(
              normalizedRoll
            );

          }


          /* ================= DUPLICATE REGISTRATION ================= */

          const normalizedReg =
            normalizeText(
              registrationCode
            );


          if (
            normalizedReg
          ) {

            if (
              existingRegistrationCodes.has(
                normalizedReg
              )
            ) {

              errors.push(
                "Registration Code already exists"
              );

            }


            if (
              batchRegistrationCodes.has(
                normalizedReg
              )
            ) {

              errors.push(
                "Duplicate Registration Code in Excel"
              );

            }


            batchRegistrationCodes.add(
              normalizedReg
            );

          }


          /* ================= DUPLICATE EMAIL ================= */

          const normalizedEmail =
            normalizeText(
              email
            );


          if (
            normalizedEmail
          ) {

            if (
              existingEmails.has(
                normalizedEmail
              )
            ) {

              errors.push(
                "Email already exists"
              );

            }


            if (
              batchEmails.has(
                normalizedEmail
              )
            ) {

              errors.push(
                "Duplicate Email in Excel"
              );

            }


            batchEmails.add(
              normalizedEmail
            );

          }


          /* ================= COLLEGE ================= */

          let college = null;


          if (
            !collegeName
          ) {

            errors.push(
              "College required"
            );

          } else {

            college =
              findCollegeByName(
                collegeName
              );


            if (
              !college
            ) {

              errors.push(
                `College not found: ${collegeName}`
              );

            }

          }


          /* ================= DEPARTMENT ================= */

          let department = null;


          if (
            !departmentName
          ) {

            errors.push(
              "Department required"
            );

          } else if (
            college
          ) {

            department =
              findDepartmentByName(
                departmentName,
                college.id
              );


            if (
              !department
            ) {

              errors.push(
                `Department "${departmentName}" not found under selected College`
              );

            }

          }


          /* ================= BRANCH ================= */

          let branch = null;


          if (
            !branchName
          ) {

            errors.push(
              "Branch required"
            );

          } else if (
            department
          ) {

            branch =
              findBranchByName(
                branchName,
                department.id
              );


            if (
              !branch
            ) {

              errors.push(
                `Branch "${branchName}" not found under selected Department`
              );

            }

          }


          /* ================= SESSION ================= */

          let sessionDocument = null;


          if (
            !session
          ) {

            errors.push(
              "Session required"
            );

          } else if (
            branch
          ) {

            sessionDocument =
              allSessions.find(
                item =>
                  item.branchId ===
                    branch.id &&
                  normalizeText(
                    item.session
                  ) ===
                    normalizeText(
                      session
                    )
              );


            if (
              !sessionDocument
            ) {

              errors.push(
                `Session "${session}" not found under selected Branch`
              );

            }

          }


          /* ================= SEMESTER / YEAR ================= */

          if (
            !semesterOrYear
          ) {

            errors.push(
              "Semester / Year required"
            );

          } else if (
            department
          ) {

            const academicUnits =
              Array.isArray(
                department.schemeValues
              )
                ? department.schemeValues
                : [];


            const academicFound =
              academicUnits.some(
                academicUnit =>
                  normalizeText(
                    academicUnit
                  ) ===
                  normalizeText(
                    semesterOrYear
                  )
              );


            if (
              academicUnits.length &&
              !academicFound
            ) {

              errors.push(
                `Invalid Semester / Year: ${semesterOrYear}`
              );

            }

          }


          /* ================= SECTION ================= */

          if (
            !section
          ) {

            errors.push(
              "Section required"
            );

          } else if (
            sessionDocument
          ) {

            const sectionFound =
              Array.isArray(
                sessionDocument.sections
              )
                ? sessionDocument.sections.some(
                    item =>
                      normalizeText(
                        item
                      ) ===
                      normalizeText(
                        section
                      )
                  )
                : false;


            if (
              !sectionFound
            ) {

              errors.push(
                `Invalid Section: ${section}`
              );

            }

          }


          /* ================= STATUS ================= */

          const validStatuses = [

            "active",

            "inactive",

            "passed_out",

            "dropout",

            "blocked"

          ];


          if (
            !validStatuses.includes(
              status
            )
          ) {

            errors.push(
              `Invalid Status: ${status}`
            );

          }


          /* ================= EDUCATION ================= */

          const education = [];


          for (
            let educationIndex = 1;
            educationIndex <= 5;
            educationIndex++
          ) {

            const exam =
              getExcelCell(
                row,
                [
                  `Education ${educationIndex} Exam`
                ]
              );


            const board =
              getExcelCell(
                row,
                [
                  `Education ${educationIndex} Board`
                ]
              );


            const percentage =
              getExcelCell(
                row,
                [
                  `Education ${educationIndex} Percentage`
                ]
              );


            /*
              Ignore completely blank education row
            */

            if (
              !exam &&
              !board &&
              !percentage
            ) {

              continue;

            }


            if (
              !exam
            ) {

              errors.push(
                `Education ${educationIndex}: Exam required`
              );

            }


            education.push({

              exam,

              board,

              percentage

            });

          }


          const studentData = {

            registrationCode,

            rollNumber,

            name,

            email,

            password,

            mobile,

            guardianMobile,

            currentAddress,

            permanentAddress,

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

            session,

            academicMode:
              department?.schemeType || "",

            semesterOrYear,

            section,

            education,

            documents: [],

            role:
              "student",

            roles:
              ["student"],

            status

          };


          return {

            rowNumber:
              index + 2,

            data:
              studentData,

            errors,

            importStatus:
              "pending",

            importMessage:
              ""

          };

        }
      );

    };


  /* =========================================================
     VALID IMPORT COUNT
  ========================================================= */

  const validImportRows =
    useMemo(
      () =>
        importRows.filter(
          row =>
            row.errors.length ===
            0
        ),
      [importRows]
    );


  const invalidImportRows =
    useMemo(
      () =>
        importRows.filter(
          row =>
            row.errors.length >
            0
        ),
      [importRows]
    );


  /* =========================================================
     IMPORT STUDENTS
  ========================================================= */

  const importStudentsFromExcel =
    async () => {

      if (!canImport) {

        alert(
          "You do not have Import permission."
        );

        return;

      }


      const validRows =
        importRows.filter(
          row =>
            row.errors.length ===
              0 &&
            row.importStatus !==
              "success"
        );


      if (
        validRows.length ===
        0
      ) {

        alert(
          "No valid students available for import"
        );

        return;

      }


      if (
        !window.confirm(
          `Import ${validRows.length} valid student(s)?`
        )
      ) {

        return;

      }


      setImporting(true);


      setImportProgress({
        current: 0,
        total:
          validRows.length
      });


      const updatedRows =
        importRows.map(
          row => ({
            ...row
          })
        );


      const secondaryAuth =
        getStudentCreatorAuth();


      let completed = 0;


      for (
        let index = 0;
        index <
        updatedRows.length;
        index++
      ) {

        const row =
          updatedRows[index];


        if (
          row.errors.length >
            0 ||
          row.importStatus ===
            "success"
        ) {

          continue;

        }


        let createdUser = null;


        try {

          const student =
            row.data;


          /* ================= CREATE AUTH USER ================= */

          const userCredential =
            await createUserWithEmailAndPassword(

              secondaryAuth,

              student.email,

              student.password

            );


          createdUser =
            userCredential.user;


          const uid =
            userCredential.user.uid;


          const {
            password,
            ...studentWithoutPassword
          } = student;


          /* ================= SAVE FIRESTORE ================= */

          await setDoc(

            doc(
              db,
              "users",
              uid
            ),

            {

              ...studentWithoutPassword,

              uid,

              role:
                "student",

              roles:
                ["student"],

              createdAt:
                serverTimestamp(),

              updatedAt:
                serverTimestamp()

            }

          );


          updatedRows[index] = {

            ...row,

            importStatus:
              "success",

            importMessage:
              "Imported successfully"

          };


          try {

            await signOut(
              secondaryAuth
            );

          } catch {
            // Ignore logout errors
          }

        } catch (error) {

          console.error(
            `Excel import row ${row.rowNumber}:`,
            error
          );


          /*
            Rollback Auth user when Firestore
            operation fails after Auth creation
          */

          if (
            createdUser
          ) {

            try {

              await deleteAuthUser(
                createdUser
              );

            } catch (
              rollbackError
            ) {

              console.error(
                "Unable to rollback Auth user:",
                rollbackError
              );

            }

          }


          let message =
            error.message ||
            "Unable to import";


          if (
            error.code ===
            "auth/email-already-in-use"
          ) {

            message =
              "Email already exists in Firebase Authentication";

          }


          if (
            error.code ===
            "auth/invalid-email"
          ) {

            message =
              "Invalid email";

          }


          if (
            error.code ===
            "auth/weak-password"
          ) {

            message =
              "Weak password";

          }


          updatedRows[index] = {

            ...row,

            importStatus:
              "failed",

            importMessage:
              message

          };


          try {

            await signOut(
              secondaryAuth
            );

          } catch {
            // Ignore
          }

        }


        completed++;


        setImportRows(
          [...updatedRows]
        );


        setImportProgress({
          current:
            completed,
          total:
            validRows.length
        });

      }


      try {

        await signOut(
          secondaryAuth
        );

      } catch {
        // Ignore
      }


      setImportRows(
        [...updatedRows]
      );


      await fetchStudents();


      setImporting(false);


      const successCount =
        updatedRows.filter(
          row =>
            row.importStatus ===
            "success"
        ).length;


      const failedCount =
        updatedRows.filter(
          row =>
            row.importStatus ===
            "failed"
        ).length;


      alert(
        `Import completed.\nSuccessful: ${successCount}\nFailed: ${failedCount}`
      );

    };


  /* =========================================================
     OPEN ADD STUDENT
  ========================================================= */

  const openAddStudent = () => {

    if (!canAdd) {

      alert(
        "You do not have Add permission."
      );

      return;

    }


    if (!isSuperAdmin && !scopedCollegeId) {

      alert(
        "No college is assigned to your ERP user account."
      );

      return;

    }


    const ownCollegeName =
      getCollegeName(
        scopedCollegeId
      ) ||
      currentERPUser?.collegeName ||
      currentERPUser?.college?.name ||
      "";


    setForm({

      ...emptyForm,

      collegeId:
        isSuperAdmin
          ? ""
          : scopedCollegeId,

      collegeName:
        isSuperAdmin
          ? ""
          : ownCollegeName

    });


    setEditId(null);

    setUploadProgress({});

    setShowModal(true);

  };


  /* =========================================================
     CLOSE STALE MODALS WHEN ACTIVE ROLE CHANGES
  ========================================================= */

  useEffect(() => {

    setShowModal(false);
    setViewStudent(null);
    setShowImportModal(false);
    setEditId(null);
    setUploadProgress({});

  }, [activeRole]);


  /* =========================================================
     ALSO CLOSE WHEN A REQUIRED ACTION PERMISSION IS REMOVED
  ========================================================= */

  useEffect(() => {

    if (showModal) {

      if (editId && !canEdit) {
        setShowModal(false);
      }

      if (!editId && !canAdd) {
        setShowModal(false);
      }

    }

    if (!canImport) {
      setShowImportModal(false);
    }

    if (!canView) {
      setViewStudent(null);
    }

  }, [
    canAdd,
    canEdit,
    canImport,
    canView,
    editId,
    showModal
  ]);


  /* =========================================================
     UI
  ========================================================= */

  if (
    permissionLoading ||
    currentUserLoading
  ) {

    return (
      <div className="container-fluid">
        <div className="page-header">
          <ol className="breadcrumb">
            <li className="breadcrumb-item">Student Hub</li>
            <li className="breadcrumb-item active">Register Students</li>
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


  if (!canView) {

    return (
      <div className="container-fluid">
        <div className="page-header">
          <ol className="breadcrumb">
            <li className="breadcrumb-item">Student Hub</li>
            <li className="breadcrumb-item active">Register Students</li>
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
                    Active Role: <strong>{activeRole}</strong>
                  </small>

                  <small className="d-block">
                    Page: <strong>{pagePath}</strong>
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


  return (

    <div className="container-fluid">


      {/* =====================================================
          PAGE HEADER
      ===================================================== */}

      <div className="page-header">

        <ol className="breadcrumb">

          <li className="breadcrumb-item">
            Student Hub
          </li>

          <li className="breadcrumb-item active">
            Register Students
          </li>

        </ol>

      </div>


      <div className="content-wrapper">

        {!isSuperAdmin && scopedCollegeId && (
          <div className="row gutters">
            <div className="col-12">
              <div className="alert alert-info">
                Showing student data only for <strong>{getCollegeName(scopedCollegeId) || currentERPUser?.collegeName || currentERPUser?.college?.name || "your assigned college"}</strong>.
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


            <div className="card mb-3">


              {/* =================================================
                  MAIN HEADER
              ================================================= */}

              <div className="card-header">

                <div
                  className="d-flex justify-content-between align-items-center flex-wrap"
                  style={{
                    gap: "10px"
                  }}
                >

                  <div className="card-title mb-0">

                    <u>
                      Register Students
                    </u>

                  </div>


                  <div
                    className="d-flex flex-wrap"
                    style={{
                      gap: "7px"
                    }}
                  >

                    {/* ================= SAMPLE ================= */}

                    {canDownload && (
                      <button
                        type="button"
                        className="btn btn-info btn-sm"
                        onClick={
                          downloadExcelSample
                        }
                      >
                        Download Excel Sample
                      </button>
                    )}


                    {/* ================= UPLOAD EXCEL ================= */}

                    {canImport && (
                      <button
                        type="button"
                        className="btn btn-warning btn-sm"
                        onClick={() =>
                          excelFileRef.current?.click()
                        }
                      >
                        Upload Students Excel
                      </button>
                    )}


                    <input
                      ref={
                        excelFileRef
                      }
                      type="file"
                      accept=".xlsx,.xls"
                      style={{
                        display: "none"
                      }}
                      onChange={
                        handleExcelFile
                      }
                    />


                    {/* ================= ADD ================= */}

                    {canAdd && (
                      <button
                        type="button"
                        className="btn btn-success btn-sm"
                        onClick={
                          openAddStudent
                        }
                      >
                        + Add Student
                      </button>
                    )}


                    <span
                      className="badge bg-primary d-flex align-items-center"
                      style={{
                        padding:
                          "7px 12px"
                      }}
                    >
                      Total:{" "}
                      {
                        filteredStudents.length
                      }
                    </span>

                  </div>

                </div>

              </div>


              <div className="card-body">


                {/* =================================================
                    SEARCH / FILTER / EXPORT PANEL
                ================================================= */}

                <div
                  className="mb-4"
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


                  {/* ================= TITLE ================= */}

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
                      Search, Filter & Export
                    </h6>


                    {(searchText ||
                      filterCollegeId ||
                      filterDepartmentId ||
                      filterBranchId ||
                      filterSession ||
                      filterSemesterOrYear ||
                      filterSection ||
                      filterStatus) && (

                      <button
                        type="button"
                        className="btn btn-sm btn-outline-danger"
                        onClick={
                          clearFilters
                        }
                      >
                        Clear Filters
                      </button>

                    )}

                  </div>


                  {/* =================================================
                      FIRST FILTER ROW
                  ================================================= */}

                  <div className="row gutters align-items-end">


                    {/* ================= SEARCH ================= */}

                    <div className="col-xl-4 col-lg-4 col-md-6 col-sm-12">

                      <div className="form-group mb-2">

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
                            placeholder="Name, roll no, email, mobile..."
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

                        </div>

                      </div>

                    </div>


                    {/* ================= COLLEGE ================= */}

                    <div className="col-xl-2 col-lg-2 col-md-3 col-sm-6">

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
                            style={{
                              height:
                                "38px"
                            }}
                            value={
                              filterCollegeId
                            }
                            onChange={
                              handleFilterCollege
                            }
                          >

                            <option value="">
                              All Colleges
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
                            style={{
                              height:
                                "38px"
                            }}
                            value={
                              getCollegeName(
                                scopedCollegeId
                              ) ||
                              currentERPUser?.collegeName ||
                              ""
                            }
                            readOnly
                          />

                        )}

                      </div>

                    </div>


                    {/* ================= DEPARTMENT ================= */}

                    <div className="col-xl-2 col-lg-2 col-md-3 col-sm-6">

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
                          style={{
                            height:
                              "38px"
                          }}
                          value={
                            filterDepartmentId
                          }
                          disabled={
                            !filterCollegeId
                          }
                          onChange={
                            handleFilterDepartment
                          }
                        >

                          <option value="">
                            All Departments
                          </option>


                          {filterDepartments.map(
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

                    <div className="col-xl-2 col-lg-2 col-md-3 col-sm-6">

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
                          style={{
                            height:
                              "38px"
                          }}
                          value={
                            filterBranchId
                          }
                          disabled={
                            !filterDepartmentId
                          }
                          onChange={
                            handleFilterBranch
                          }
                        >

                          <option value="">
                            All Branches
                          </option>


                          {filterBranches.map(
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


                    {/* ================= STATUS ================= */}

                    <div className="col-xl-2 col-lg-2 col-md-3 col-sm-6">

                      <div className="form-group mb-2">

                        <label
                          style={{
                            fontSize:
                              "12px",
                            fontWeight:
                              "600"
                          }}
                        >
                          Status
                        </label>


                        <select
                          className="form-control"
                          style={{
                            height:
                              "38px"
                          }}
                          value={
                            filterStatus
                          }
                          onChange={
                            e =>
                              setFilterStatus(
                                e.target.value
                              )
                          }
                        >

                          <option value="">
                            All Status
                          </option>

                          <option value="active">
                            Active
                          </option>

                          <option value="inactive">
                            Inactive
                          </option>

                          <option value="passed_out">
                            Passed Out
                          </option>

                          <option value="dropout">
                            Dropout
                          </option>

                          <option value="blocked">
                            Blocked
                          </option>

                        </select>

                      </div>

                    </div>

                  </div>


                  {/* =================================================
                      SECOND FILTER ROW
                  ================================================= */}

                  <div className="row gutters align-items-end">


                    {/* ================= SESSION ================= */}

                    <div className="col-xl-3 col-lg-3 col-md-4 col-sm-6">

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
                          style={{
                            height:
                              "38px"
                          }}
                          value={
                            filterSession
                          }
                          disabled={
                            !filterBranchId
                          }
                          onChange={
                            handleFilterSession
                          }
                        >

                          <option value="">
                            All Sessions
                          </option>


                          {filterSessions.map(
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


                    {/* ================= SEMESTER / YEAR ================= */}

                    <div className="col-xl-3 col-lg-3 col-md-4 col-sm-6">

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
                          style={{
                            height:
                              "38px"
                          }}
                          value={
                            filterSemesterOrYear
                          }
                          disabled={
                            !filterDepartmentId
                          }
                          onChange={
                            e => {

                              setFilterSemesterOrYear(
                                e.target.value
                              );

                              setFilterSection("");

                            }
                          }
                        >

                          <option value="">
                            All
                          </option>


                          {filterAcademicUnits.map(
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

                    <div className="col-xl-2 col-lg-2 col-md-4 col-sm-6">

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
                          style={{
                            height:
                              "38px"
                          }}
                          value={
                            filterSection
                          }
                          disabled={
                            !filterSession
                          }
                          onChange={
                            e =>
                              setFilterSection(
                                e.target.value
                              )
                          }
                        >

                          <option value="">
                            All Sections
                          </option>


                          {filterSections.map(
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


                    {/* ================= EXPORT ================= */}

                    <div
                      className="col-xl-4 col-lg-4 col-md-12 col-sm-6"
                      style={{
                        display: canExport ? "block" : "none"
                      }}
                    >

                      <div className="form-group mb-2">

                        <label
                          style={{
                            fontSize:
                              "12px",
                            fontWeight:
                              "600"
                          }}
                        >
                          Export Student Records
                        </label>


                        <div className="dropdown">

                          <button
                            type="button"
                            className="btn btn-success dropdown-toggle w-100"
                            data-bs-toggle="dropdown"
                            data-toggle="dropdown"
                            data-bs-auto-close="outside"
                            style={{
                              height:
                                "38px"
                            }}
                          >
                            Export Options
                          </button>


                          <div
                            className="dropdown-menu dropdown-menu-end p-3"
                            style={{
                              minWidth:
                                "320px",
                              maxHeight:
                                "500px",
                              overflowY:
                                "auto"
                            }}
                          >

                            <div
                              className="mb-2"
                              style={{
                                fontWeight:
                                  "600"
                              }}
                            >
                              Select Fields
                            </div>


                            <div className="d-flex justify-content-between mb-2">

                              <button
                                type="button"
                                className="btn btn-sm btn-outline-primary"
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
                                className="btn btn-sm btn-outline-secondary"
                                onClick={() =>
                                  setExportColumns(
                                    []
                                  )
                                }
                              >
                                Clear
                              </button>

                            </div>


                            <hr className="my-2" />


                            {exportableColumns.map(
                              column => (

                                <div
                                  className="form-check mb-2"
                                  key={
                                    column.key
                                  }
                                >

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

                              )
                            )}


                            <hr />


                            <small className="text-muted d-block mb-2">

                              {
                                exportColumns.length
                              } fields selected

                              {" | "}

                              {
                                filteredStudents.length
                              } records

                            </small>


                            <div className="row gutters">

                              <div className="col-6">

                                <button
                                  type="button"
                                  className="btn btn-success btn-sm w-100"
                                  onClick={
                                    exportToExcel
                                  }
                                >
                                  Excel
                                </button>

                              </div>


                              <div className="col-6">

                                <button
                                  type="button"
                                  className="btn btn-danger btn-sm w-100"
                                  onClick={
                                    exportToPDF
                                  }
                                >
                                  PDF
                                </button>

                              </div>

                            </div>

                          </div>

                        </div>

                      </div>

                    </div>

                  </div>


                  {/* =================================================
                      ACTIVE FILTERS
                  ================================================= */}

                  {(filterCollegeId ||
                    filterDepartmentId ||
                    filterBranchId ||
                    filterSession ||
                    filterSemesterOrYear ||
                    filterSection ||
                    filterStatus ||
                    searchText) && (

                    <div
                      className="mt-2 pt-2 d-flex flex-wrap"
                      style={{
                        borderTop:
                          "1px solid #e5e8ed",
                        gap:
                          "5px"
                      }}
                    >

                      <small
                        className="text-muted"
                        style={{
                          lineHeight:
                            "25px",
                          fontWeight:
                            "600"
                        }}
                      >
                        Active Filters:
                      </small>


                      {filterCollegeId && (

                        <span className="badge bg-warning">
                          College:{" "}
                          {
                            getCollegeName(
                              filterCollegeId
                            )
                          }
                        </span>

                      )}


                      {filterDepartmentId && (

                        <span className="badge bg-info">
                          Department:{" "}
                          {
                            getDepartmentName(
                              filterDepartmentId
                            )
                          }
                        </span>

                      )}


                      {filterBranchId && (

                        <span className="badge bg-danger">
                          Branch:{" "}
                          {
                            getBranchName(
                              filterBranchId
                            )
                          }
                        </span>

                      )}


                      {filterSession && (

                        <span className="badge bg-info">
                          Session:{" "}
                          {
                            filterSession
                          }
                        </span>

                      )}


                      {filterSemesterOrYear && (

                        <span className="badge bg-warning">
                          {
                            filterSemesterOrYear
                          }
                        </span>

                      )}


                      {filterSection && (

                        <span className="badge bg-success">
                          Section:{" "}
                          {
                            filterSection
                          }
                        </span>

                      )}


                      {filterStatus && (

                        <span className="badge bg-warning text-dark">
                          Status:{" "}
                          {
                            filterStatus
                          }
                        </span>

                      )}


                      {searchText && (

                        <span className="badge bg-secondary">
                          Search:{" "}
                          {
                            searchText
                          }
                        </span>

                      )}

                    </div>

                  )}

                </div>


                {/* =================================================
                    STUDENT TABLE
                ================================================= */}

                <div
                  className="table-responsive"
                  style={{ overflowX: "auto" }}
                >

                  <table
                    className="table table-bordered table-hover align-middle"
                    style={{
                      minWidth: "1250px"
                    }}
                  >

                    <thead>

                      <tr>

                        <th>
                          #
                        </th>

                        <th>
                          Registration Code
                        </th>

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
                          Semester / Year
                        </th>

                        <th>
                          Section
                        </th>

                        <th>
                          Status
                        </th>

                        <th
                          style={{
                            minWidth:
                              "190px"
                          }}
                        >
                          Action
                        </th>

                      </tr>

                    </thead>


                    <tbody>

                      {pageLoading ? (

                        <tr>

                          <td
                            colSpan="13"
                            className="text-center py-4"
                          >
                            Loading student records...
                          </td>

                        </tr>

                      ) : filteredStudents.length >
                        0 ? (

                        filteredStudents.map(
                          (
                            student,
                            index
                          ) => (

                            <tr
                              key={
                                student.id
                              }
                            >

                              <td>
                                {
                                  index + 1
                                }
                              </td>


                              <td>
                                {
                                  student.registrationCode ||
                                  "-"
                                }
                              </td>


                              <td>
                                {
                                  student.rollNumber ||
                                  "-"
                                }
                              </td>


                              <td>

                                <strong>
                                  {
                                    student.name ||
                                    "-"
                                  }
                                </strong>

                              </td>


                              <td>
                                {
                                  student.email ||
                                  "-"
                                }
                              </td>


                              <td>
                                {
                                  student.collegeName ||
                                  "-"
                                }
                              </td>


                              <td>
                                {
                                  student.departmentName ||
                                  "-"
                                }
                              </td>


                              <td>
                                {
                                  student.branchName ||
                                  "-"
                                }
                              </td>


                              <td>
                                {
                                  student.session ||
                                  "-"
                                }
                              </td>


                              <td>

                                {
                                  student.academicMode
                                }

                                {
                                  student.academicMode &&
                                  student.semesterOrYear
                                    ? " - "
                                    : ""
                                }

                                {
                                  student.semesterOrYear ||
                                  "-"
                                }

                              </td>


                              <td>
                                {
                                  student.section ||
                                  "-"
                                }
                              </td>


                              <td>

                                {student.status ===
                                "active" ? (

                                  <span className="badge bg-success">
                                    Active
                                  </span>

                                ) : student.status ===
                                  "inactive" ? (

                                  <span className="badge bg-secondary">
                                    Inactive
                                  </span>

                                ) : student.status ===
                                  "passed_out" ? (

                                  <span className="badge bg-info">
                                    Passed Out
                                  </span>

                                ) : student.status ===
                                  "dropout" ? (

                                  <span className="badge bg-warning text-dark">
                                    Dropout
                                  </span>

                                ) : (

                                  <span className="badge bg-danger">
                                    {
                                      student.status ||
                                      "Blocked"
                                    }
                                  </span>

                                )}

                              </td>


                              <td>

                                <button
                                  type="button"
                                  className="btn btn-info btn-sm me-1 mb-1"
                                  onClick={() =>
                                    setViewStudent(
                                      student
                                    )
                                  }
                                >
                                  View
                                </button>


                                {canEdit && (
                                  <button
                                    type="button"
                                    className="btn btn-warning btn-sm me-1 mb-1"
                                    onClick={() =>
                                      handleEdit(
                                        student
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
                                      handleDeleteStudent(
                                        student
                                      )
                                    }
                                  >
                                    Delete
                                  </button>
                                )}

                              </td>

                            </tr>

                          )
                        )

                      ) : (

                        <tr>

                          <td
                            colSpan="13"
                            className="text-center py-4 text-muted"
                          >
                            No students found
                          </td>

                        </tr>

                      )}

                    </tbody>

                  </table>

                </div>


                <div className="mt-2">

                  <small className="text-muted">

                    Showing{" "}

                    <strong>
                      {
                        filteredStudents.length
                      }
                    </strong>

                    {" "}of{" "}

                    <strong>
                      {
                        students.length
                      }
                    </strong>

                    {" "}student records

                  </small>

                </div>

              </div>

            </div>


            {/* =================================================
                ADD / EDIT STUDENT MODAL
            ================================================= */}

            {showModal && ((editId && canEdit) || (!editId && canAdd)) && (

              <div
                className="modal fade show d-block"
                style={{
                  background:
                    "#00000080"
                }}
              >

                <div
                  className="modal-dialog modal-xl"
                  style={{
                    width: "calc(100% - 20px)",
                    maxWidth: "1140px",
                    maxHeight: "95vh",
                    margin: "10px auto"
                  }}
                >

                  <form
                    className="modal-content"
                    onSubmit={
                      submitStudent
                    }
                  >

                    <div className="modal-header">

                      <h5 className="modal-title">

                        {editId
                          ? "Edit Student"
                          : "Add New Student"
                        }

                      </h5>


                      <button
                        type="button"
                        className="btn-close"
                        onClick={() =>
                          setShowModal(
                            false
                          )
                        }
                      />

                    </div>


                    <div
                      className="modal-body"
                      style={{
                        maxHeight: "72vh",
                        overflowY: "auto",
                        overflowX: "auto"
                      }}
                    >


                      {/* ================= BASIC ================= */}

                      <h5>
                        Basic Details
                      </h5>


                      <div className="row">

                        <div className="col-md-4 mb-2">

                          <label>
                            Registration Code *
                          </label>

                          <input
                            className="form-control"
                            placeholder="Registration Code"
                            value={
                              form.registrationCode
                            }
                            onChange={
                              e =>
                                setForm({
                                  ...form,
                                  registrationCode:
                                    e.target.value
                                })
                            }
                          />

                        </div>


                        <div className="col-md-4 mb-2">

                          <label>
                            Roll Number *
                          </label>

                          <input
                            className="form-control"
                            placeholder="Roll Number"
                            value={
                              form.rollNumber
                            }
                            onChange={
                              e =>
                                setForm({
                                  ...form,
                                  rollNumber:
                                    e.target.value
                                })
                            }
                          />

                        </div>


                        <div className="col-md-4 mb-2">

                          <label>
                            Student Name *
                          </label>

                          <input
                            className="form-control"
                            placeholder="Student Name"
                            value={
                              form.name
                            }
                            onChange={
                              e =>
                                setForm({
                                  ...form,
                                  name:
                                    e.target.value
                                })
                            }
                          />

                        </div>


                        <div className="col-md-4 mb-2">

                          <label>
                            Email *
                          </label>

                          <input
                            type="email"
                            className="form-control"
                            placeholder="Email"
                            value={
                              form.email
                            }
                            disabled={
                              !!editId
                            }
                            onChange={
                              e =>
                                setForm({
                                  ...form,
                                  email:
                                    e.target.value
                                })
                            }
                          />

                        </div>


                        {!editId && (

                          <div className="col-md-4 mb-2">

                            <label>
                              Password *
                            </label>

                            <input
                              type="password"
                              className="form-control"
                              placeholder="Minimum 6 characters"
                              value={
                                form.password
                              }
                              onChange={
                                e =>
                                  setForm({
                                    ...form,
                                    password:
                                      e.target.value
                                  })
                              }
                            />

                          </div>

                        )}


                        <div className="col-md-4 mb-2">

                          <label>
                            Mobile
                          </label>

                          <input
                            className="form-control"
                            placeholder="Mobile Number"
                            value={
                              form.mobile
                            }
                            onChange={
                              e =>
                                setForm({
                                  ...form,
                                  mobile:
                                    e.target.value
                                })
                            }
                          />

                        </div>


                        <div className="col-md-4 mb-2">

                          <label>
                            Guardian Mobile
                          </label>

                          <input
                            className="form-control"
                            placeholder="Guardian Mobile Number"
                            value={
                              form.guardianMobile
                            }
                            onChange={
                              e =>
                                setForm({
                                  ...form,
                                  guardianMobile:
                                    e.target.value
                                })
                            }
                          />

                        </div>


                        <div className="col-md-4 mb-2">

                          <label>
                            Status
                          </label>

                          <select
                            className="form-control"
                            value={
                              form.status
                            }
                            onChange={
                              e =>
                                setForm({
                                  ...form,
                                  status:
                                    e.target.value
                                })
                            }
                          >

                            <option value="active">
                              Active
                            </option>

                            <option value="inactive">
                              Inactive
                            </option>

                            <option value="passed_out">
                              Passed Out
                            </option>

                            <option value="dropout">
                              Dropout
                            </option>

                            <option value="blocked">
                              Blocked
                            </option>

                          </select>

                        </div>

                      </div>


                      <div className="row">

                        <div className="col-md-6 mb-2">

                          <label>
                            Current Address
                          </label>

                          <textarea
                            className="form-control"
                            placeholder="Current Address"
                            value={
                              form.currentAddress
                            }
                            onChange={
                              e =>
                                setForm({
                                  ...form,
                                  currentAddress:
                                    e.target.value
                                })
                            }
                          />

                        </div>


                        <div className="col-md-6 mb-2">

                          <label>
                            Permanent Address
                          </label>

                          <textarea
                            className="form-control"
                            placeholder="Permanent Address"
                            value={
                              form.permanentAddress
                            }
                            onChange={
                              e =>
                                setForm({
                                  ...form,
                                  permanentAddress:
                                    e.target.value
                                })
                            }
                          />

                        </div>

                      </div>


                      <hr />


                      {/* ================= ACADEMIC ================= */}

                      <h5>
                        Academic Details
                      </h5>


                      <div className="row">


                        <div className="col-md-4 mb-2">

                          <label>
                            College *
                          </label>

                          {isSuperAdmin ? (

                            <select
                              className="form-control"
                              name="collegeId"
                              value={
                                form.collegeId
                              }
                              onChange={
                                handleChange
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
                                form.collegeName ||
                                getCollegeName(
                                  scopedCollegeId
                                ) ||
                                currentERPUser?.collegeName ||
                                currentERPUser?.college?.name ||
                                ""
                              }
                              readOnly
                            />

                          )}

                        </div>


                        <div className="col-md-4 mb-2">

                          <label>
                            Department *
                          </label>

                          <select
                            className="form-control"
                            name="departmentId"
                            disabled={
                              !form.collegeId
                            }
                            value={
                              form.departmentId
                            }
                            onChange={
                              handleChange
                            }
                          >

                            <option value="">
                              Select Department
                            </option>


                            {formDepartments.map(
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


                        <div className="col-md-4 mb-2">

                          <label>
                            Branch *
                          </label>

                          <select
                            className="form-control"
                            name="branchId"
                            disabled={
                              !form.departmentId
                            }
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


                            {formBranches.map(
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


                        <div className="col-md-4 mb-2">

                          <label>
                            Session *
                          </label>

                          <select
                            className="form-control"
                            name="session"
                            disabled={
                              !form.branchId
                            }
                            value={
                              form.session
                            }
                            onChange={
                              handleChange
                            }
                          >

                            <option value="">
                              Select Session
                            </option>


                            {formSessions.map(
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


                        <div className="col-md-4 mb-2">

                          <label>
                            {
                              form.academicMode ||
                              "Semester / Year"
                            } *
                          </label>

                          <select
                            className="form-control"
                            name="semesterOrYear"
                            disabled={
                              !form.session
                            }
                            value={
                              form.semesterOrYear
                            }
                            onChange={
                              handleChange
                            }
                          >

                            <option value="">
                              Select{" "}
                              {
                                form.academicMode ||
                                "Semester / Year"
                              }
                            </option>


                            {formAcademicUnits.map(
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


                        <div className="col-md-4 mb-2">

                          <label>
                            Section *
                          </label>

                          <select
                            className="form-control"
                            name="section"
                            disabled={
                              !form.semesterOrYear
                            }
                            value={
                              form.section
                            }
                            onChange={
                              handleChange
                            }
                          >

                            <option value="">
                              Select Section
                            </option>


                            {formSections.map(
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


                      <hr />


                      {/* ================= EDUCATION ================= */}

                      <h5>
                        Education Qualification
                      </h5>


                      {form.education.map(
                        (
                          education,
                          index
                        ) => (

                          <div
                            key={
                              index
                            }
                            className="border p-2 mb-2"
                          >

                            <div className="row">

                              <div className="col-md-4 mb-1">

                                <label>
                                  Exam
                                </label>

                                <input
                                  className="form-control"
                                  placeholder="10th / 12th / Diploma / Graduation"
                                  value={
                                    education.exam
                                  }
                                  onChange={
                                    e =>
                                      handleEducationChange(
                                        index,
                                        "exam",
                                        e.target.value
                                      )
                                  }
                                />

                              </div>


                              <div className="col-md-4 mb-1">

                                <label>
                                  Board / University
                                </label>

                                <input
                                  className="form-control"
                                  placeholder="Board / University"
                                  value={
                                    education.board
                                  }
                                  onChange={
                                    e =>
                                      handleEducationChange(
                                        index,
                                        "board",
                                        e.target.value
                                      )
                                  }
                                />

                              </div>


                              <div className="col-md-3 mb-1">

                                <label>
                                  Percentage
                                </label>

                                <input
                                  className="form-control"
                                  placeholder="Percentage"
                                  value={
                                    education.percentage
                                  }
                                  onChange={
                                    e =>
                                      handleEducationChange(
                                        index,
                                        "percentage",
                                        e.target.value
                                      )
                                  }
                                />

                              </div>


                              <div className="col-md-1">

                                <label>
                                  &nbsp;
                                </label>

                                {index >
                                  0 && (

                                  <button
                                    type="button"
                                    className="btn btn-danger btn-sm d-block"
                                    onClick={() =>
                                      removeEducation(
                                        index
                                      )
                                    }
                                  >
                                    X
                                  </button>

                                )}

                              </div>

                            </div>

                          </div>

                        )
                      )}


                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        onClick={
                          addEducation
                        }
                      >
                        + Add Education
                      </button>


                      <hr />


                      {/* ================= DOCUMENTS ================= */}

                      <h5>
                        Student Documents
                      </h5>


                      {(form.documents || []).map(
                        (
                          documentData,
                          index
                        ) => (

                          <div
                            key={
                              index
                            }
                            className="border p-2 mb-2"
                          >

                            <div className="row">


                              <div className="col-md-3 mb-2">

                                <input
                                  className="form-control"
                                  placeholder="Document Title"
                                  value={
                                    documentData.title
                                  }
                                  onChange={
                                    e =>
                                      updateDocumentRow(
                                        index,
                                        "title",
                                        e.target.value
                                      )
                                  }
                                />

                              </div>


                              <div className="col-md-3 mb-2">

                                <select
                                  className="form-control"
                                  value={
                                    documentData.type
                                  }
                                  onChange={
                                    e =>
                                      updateDocumentRow(
                                        index,
                                        "type",
                                        e.target.value
                                      )
                                  }
                                >

                                  <option value="">
                                    Document Type
                                  </option>

                                  <option value="aadhaar">
                                    Aadhaar Card
                                  </option>

                                  <option value="pan">
                                    PAN Card
                                  </option>

                                  <option value="marksheet_10">
                                    10th Marksheet
                                  </option>

                                  <option value="marksheet_12">
                                    12th Marksheet
                                  </option>

                                  <option value="tc">
                                    Transfer Certificate
                                  </option>

                                  <option value="migration">
                                    Migration Certificate
                                  </option>

                                  <option value="fee_receipt">
                                    Fee Receipt
                                  </option>

                                  <option value="photo">
                                    Photo
                                  </option>

                                  <option value="signature">
                                    Signature
                                  </option>

                                  <option value="other">
                                    Other
                                  </option>

                                </select>

                              </div>


                              <div className="col-md-3 mb-2">

                                <input
                                  type="file"
                                  className="form-control"
                                  onChange={
                                    e =>
                                      updateDocumentRow(
                                        index,
                                        "file",
                                        e.target.files?.[0] ||
                                        null
                                      )
                                  }
                                />

                              </div>


                              <div className="col-md-2 mb-2">

                                <input
                                  className="form-control"
                                  placeholder="Remarks"
                                  value={
                                    documentData.remarks
                                  }
                                  onChange={
                                    e =>
                                      updateDocumentRow(
                                        index,
                                        "remarks",
                                        e.target.value
                                      )
                                  }
                                />

                              </div>


                              <div className="col-md-1 mb-2">

                                <button
                                  type="button"
                                  className="btn btn-danger btn-sm"
                                  onClick={() =>
                                    removeDocumentRow(
                                      index
                                    )
                                  }
                                >
                                  X
                                </button>

                              </div>

                            </div>


                            {documentData.fileUrl && (

                              <a
                                href={
                                  documentData.fileUrl
                                }
                                target="_blank"
                                rel="noreferrer"
                              >
                                View Existing Document
                              </a>

                            )}


                            {uploadProgress[index] >
                              0 && (

                              <div className="progress mt-2">

                                <div
                                  className="progress-bar"
                                  style={{
                                    width:
                                      `${uploadProgress[index]}%`
                                  }}
                                >
                                  {
                                    uploadProgress[index]
                                  }%
                                </div>

                              </div>

                            )}

                          </div>

                        )
                      )}


                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        onClick={
                          addDocumentRow
                        }
                      >
                        + Add Document
                      </button>

                    </div>


                    <div className="modal-footer">

                      <button
                        type="button"
                        className="btn btn-secondary"
                        onClick={() =>
                          setShowModal(
                            false
                          )
                        }
                      >
                        Cancel
                      </button>


                      <button
                        type="submit"
                        className="btn btn-primary"
                        disabled={
                          loading
                        }
                      >

                        {loading
                          ? "Saving..."
                          : editId
                            ? "Update Student"
                            : "Save Student"
                        }

                      </button>

                    </div>

                  </form>

                </div>

              </div>

            )}


            {/* =================================================
                VIEW STUDENT
            ================================================= */}

            {viewStudent && (

              <div
                className="modal fade show d-block"
                style={{
                  background:
                    "#00000080"
                }}
              >

                <div
                  className="modal-dialog modal-lg"
                  style={{
                    width: "calc(100% - 20px)",
                    maxWidth: "950px",
                    margin: "10px auto"
                  }}
                >

                  <div className="modal-content">

                    <div className="modal-header">

                      <h5 className="modal-title">
                        Student Details
                      </h5>


                      <button
                        type="button"
                        className="btn-close"
                        onClick={() =>
                          setViewStudent(
                            null
                          )
                        }
                      />

                    </div>


                    <div
                      className="modal-body"
                      style={{
                        maxHeight: "75vh",
                        overflowY: "auto",
                        overflowX: "auto"
                      }}
                    >

                      <table className="table table-bordered">

                        <tbody>

                          <tr>
                            <th>
                              Registration Code
                            </th>
                            <td>
                              {
                                viewStudent.registrationCode
                              }
                            </td>
                          </tr>

                          <tr>
                            <th>
                              Roll Number
                            </th>
                            <td>
                              {
                                viewStudent.rollNumber
                              }
                            </td>
                          </tr>

                          <tr>
                            <th>
                              Name
                            </th>
                            <td>
                              {
                                viewStudent.name
                              }
                            </td>
                          </tr>

                          <tr>
                            <th>
                              Email
                            </th>
                            <td>
                              {
                                viewStudent.email
                              }
                            </td>
                          </tr>

                          <tr>
                            <th>
                              Mobile
                            </th>
                            <td>
                              {
                                viewStudent.mobile
                              }
                            </td>
                          </tr>

                          <tr>
                            <th>
                              Guardian Mobile
                            </th>
                            <td>
                              {
                                viewStudent.guardianMobile
                              }
                            </td>
                          </tr>

                          <tr>
                            <th>
                              College
                            </th>
                            <td>
                              {
                                viewStudent.collegeName
                              }
                            </td>
                          </tr>

                          <tr>
                            <th>
                              Department
                            </th>
                            <td>
                              {
                                viewStudent.departmentName
                              }
                            </td>
                          </tr>

                          <tr>
                            <th>
                              Branch
                            </th>
                            <td>
                              {
                                viewStudent.branchName
                              }
                            </td>
                          </tr>

                          <tr>
                            <th>
                              Session
                            </th>
                            <td>
                              {
                                viewStudent.session
                              }
                            </td>
                          </tr>

                          <tr>
                            <th>
                              Semester / Year
                            </th>
                            <td>

                              {
                                viewStudent.academicMode
                              }

                              {
                                viewStudent.academicMode &&
                                viewStudent.semesterOrYear
                                  ? " - "
                                  : ""
                              }

                              {
                                viewStudent.semesterOrYear
                              }

                            </td>
                          </tr>

                          <tr>
                            <th>
                              Section
                            </th>
                            <td>
                              {
                                viewStudent.section
                              }
                            </td>
                          </tr>

                          <tr>
                            <th>
                              Status
                            </th>
                            <td>
                              {
                                viewStudent.status
                              }
                            </td>
                          </tr>

                          <tr>
                            <th>
                              Current Address
                            </th>
                            <td>
                              {
                                viewStudent.currentAddress
                              }
                            </td>
                          </tr>

                          <tr>
                            <th>
                              Permanent Address
                            </th>
                            <td>
                              {
                                viewStudent.permanentAddress
                              }
                            </td>
                          </tr>

                        </tbody>

                      </table>


                      <h5>
                        Education Details
                      </h5>


                      <table className="table table-bordered">

                        <thead>

                          <tr>

                            <th>
                              Exam
                            </th>

                            <th>
                              Board / University
                            </th>

                            <th>
                              Percentage
                            </th>

                          </tr>

                        </thead>


                        <tbody>

                          {viewStudent.education?.length ? (

                            viewStudent.education.map(
                              (
                                education,
                                index
                              ) => (

                                <tr
                                  key={
                                    index
                                  }
                                >

                                  <td>
                                    {
                                      education.exam
                                    }
                                  </td>

                                  <td>
                                    {
                                      education.board
                                    }
                                  </td>

                                  <td>

                                    {
                                      education.percentage
                                    }

                                    {
                                      education.percentage
                                        ? "%"
                                        : ""
                                    }

                                  </td>

                                </tr>

                              )
                            )

                          ) : (

                            <tr>

                              <td
                                colSpan="3"
                                className="text-center"
                              >
                                No education details
                              </td>

                            </tr>

                          )}

                        </tbody>

                      </table>


                      <h5>
                        Documents
                      </h5>


                      <table className="table table-bordered">

                        <thead>

                          <tr>

                            <th>
                              Title
                            </th>

                            <th>
                              Type
                            </th>

                            <th>
                              File
                            </th>

                            <th>
                              Remarks
                            </th>

                          </tr>

                        </thead>


                        <tbody>

                          {viewStudent.documents?.length ? (

                            viewStudent.documents.map(
                              (
                                documentData,
                                index
                              ) => (

                                <tr
                                  key={
                                    index
                                  }
                                >

                                  <td>
                                    {
                                      documentData.title
                                    }
                                  </td>

                                  <td>
                                    {
                                      documentData.type
                                    }
                                  </td>

                                  <td>

                                    {documentData.fileUrl ? (

                                      <a
                                        href={
                                          documentData.fileUrl
                                        }
                                        target="_blank"
                                        rel="noreferrer"
                                      >
                                        View Document
                                      </a>

                                    ) : (

                                      "No file"

                                    )}

                                  </td>

                                  <td>
                                    {
                                      documentData.remarks
                                    }
                                  </td>

                                </tr>

                              )
                            )

                          ) : (

                            <tr>

                              <td
                                colSpan="4"
                                className="text-center"
                              >
                                No documents uploaded
                              </td>

                            </tr>

                          )}

                        </tbody>

                      </table>

                    </div>


                    <div className="modal-footer">

                      <button
                        type="button"
                        className="btn btn-secondary"
                        onClick={() =>
                          setViewStudent(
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

            )}


            {/* =================================================
                EXCEL IMPORT PREVIEW
            ================================================= */}

            {showImportModal && canImport && (

              <div
                className="modal fade show d-block"
                style={{
                  background:
                    "#00000080"
                }}
              >

                <div
                  className="modal-dialog modal-xl"
                  style={{
                    width: "calc(100% - 20px)",
                    maxWidth: "1250px",
                    margin: "10px auto"
                  }}
                >

                  <div className="modal-content">


                    <div className="modal-header">

                      <div>

                        <h5 className="modal-title">
                          Excel Student Import
                        </h5>

                        <small className="text-muted">
                          {
                            importFileName
                          }
                        </small>

                      </div>


                      <button
                        type="button"
                        className="btn-close"
                        disabled={
                          importing
                        }
                        onClick={() =>
                          setShowImportModal(
                            false
                          )
                        }
                      />

                    </div>


                    <div
                      className="modal-body"
                      style={{
                        maxHeight: "70vh",
                        overflowY: "auto",
                        overflowX: "auto"
                      }}
                    >


                      {/* ================= SUMMARY ================= */}

                      <div className="row gutters mb-3">

                        <div className="col-md-4">

                          <div className="alert alert-primary mb-0">

                            <strong>
                              Total Rows:
                            </strong>{" "}
                            {
                              importRows.length
                            }

                          </div>

                        </div>


                        <div className="col-md-4">

                          <div className="alert alert-success mb-0">

                            <strong>
                              Valid:
                            </strong>{" "}
                            {
                              validImportRows.length
                            }

                          </div>

                        </div>


                        <div className="col-md-4">

                          <div className="alert alert-danger mb-0">

                            <strong>
                              Invalid:
                            </strong>{" "}
                            {
                              invalidImportRows.length
                            }

                          </div>

                        </div>

                      </div>


                      {/* ================= IMPORT PROGRESS ================= */}

                      {importing && (

                        <div className="mb-3">

                          <div className="d-flex justify-content-between">

                            <small>
                              Importing Students...
                            </small>

                            <small>

                              {
                                importProgress.current
                              }

                              /

                              {
                                importProgress.total
                              }

                            </small>

                          </div>


                          <div className="progress">

                            <div
                              className="progress-bar progress-bar-striped progress-bar-animated"
                              style={{
                                width:
                                  `${
                                    importProgress.total
                                      ? Math.round(
                                          (
                                            importProgress.current /
                                            importProgress.total
                                          ) * 100
                                        )
                                      : 0
                                  }%`
                              }}
                            />

                          </div>

                        </div>

                      )}


                      {/* ================= PREVIEW TABLE ================= */}

                      <div className="table-responsive">

                        <table
                          className="table table-bordered table-sm"
                          style={{ minWidth: "1200px" }}
                        >

                          <thead>

                            <tr>

                              <th>
                                Excel Row
                              </th>

                              <th>
                                Registration Code
                              </th>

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
                                Semester / Year
                              </th>

                              <th>
                                Section
                              </th>

                              <th>
                                Validation / Import Status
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
                                      row.data.registrationCode
                                    }
                                  </td>

                                  <td>
                                    {
                                      row.data.rollNumber
                                    }
                                  </td>

                                  <td>
                                    {
                                      row.data.name
                                    }
                                  </td>

                                  <td>
                                    {
                                      row.data.email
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
                                      row.data.academicMode
                                    }

                                    {
                                      row.data.academicMode &&
                                      row.data.semesterOrYear
                                        ? " - "
                                        : ""
                                    }

                                    {
                                      row.data.semesterOrYear
                                    }
                                  </td>

                                  <td>
                                    {
                                      row.data.section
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
                                        ✓ Imported successfully
                                      </span>

                                    ) : row.importStatus ===
                                      "failed" ? (

                                      <span className="text-danger">

                                        ✕{" "}

                                        {
                                          row.importMessage
                                        }

                                      </span>

                                    ) : row.errors.length ? (

                                      <ul
                                        className="mb-0 ps-3 text-danger"
                                        style={{
                                          fontSize:
                                            "11px"
                                        }}
                                      >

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
                                        ✓ Ready to import
                                      </span>

                                    )}

                                  </td>

                                </tr>

                              )
                            )}

                          </tbody>

                        </table>

                      </div>


                      {invalidImportRows.length >
                        0 && (

                        <div className="alert alert-warning mt-3 mb-0">

                          Invalid rows will not be imported.
                          Correct them in Excel and upload the file again.

                        </div>

                      )}

                    </div>


                    <div className="modal-footer">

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
                          Download Sample Again
                        </button>
                      )}


                      <button
                        type="button"
                        className="btn btn-success"
                        disabled={
                          importing ||
                          validImportRows.length ===
                            0
                        }
                        onClick={
                          importStudentsFromExcel
                        }
                      >

                        {importing
                          ? "Importing..."
                          : `Import Valid Students (${validImportRows.length})`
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


export default AdminRegisterStudentsPage;